import { parseSingleTelegram } from './scraper';
import {
  registeredUsers,
  ensureForwardQueue,
  enqueueForwardItem,
  MAX_USER_CHANNELS,
  systemStatus,
} from '../state';
import { sendMail, transportMode, transportDescription } from './emailTransport';
import { signUnsubToken } from '../auth';
import { PUBLIC_BASE_URL, SMTP_USER } from '../config';
import { formatForwardEmail, EmailSignal } from '../../src/utils/emailFormatter';
import { NewsItem } from '../../src/types';

/**
 * Cadence: at most ONE forwarded email per user every 8 minutes.
 * This is the product promise — "одно сообщение раз в 8 минут".
 */
export const FORWARD_INTERVAL_MS = 8 * 60 * 1000;

/** Re-harvest a user's private channels at most this often (keeps load bounded). */
const HARVEST_INTERVAL_MS = 4 * 60 * 1000 + 30 * 1000; // ~4.5 min

/** Drop forwarded items older than this — a 6h-old post is not "news" anymore. */
const FORWARD_LOOKBACK_MS = 6 * 60 * 60 * 1000;

/** Bounds parallel channel fetches so a busy multi-user instance stays polite. */
const MAX_CONCURRENT_HARVEST = 3;

/** Maps a NewsItem to the email signal shape the formatter expects (0..10 score). */
function toForwardSignal(item: NewsItem): EmailSignal {
  const raw = item.threatScore ?? 50;
  const score = raw > 10 ? raw / 10 : raw;
  const tier = item.tier || '';
  const reliability =
    tier === 'S+' || tier === 'S' ? 'A1' : tier === 'A' ? 'B2' : 'C3';
  return {
    title: item.title,
    summary: (item.summary || item.title || '').trim(),
    source: item.source || `@${item.telegramChannel || 'telegram'}`,
    score,
    reliability,
    region: item.region,
    sourceUrl: item.sourceUrl,
    platformUrl: PUBLIC_BASE_URL,
  };
}

/** Only paying users with at least one monitored channel get forwarding. */
function premiumForwardingUsers() {
  return registeredUsers.filter(
    (u) => u.isPremium && Array.isArray(u.channels) && u.channels.length > 0
  );
}

let harvesting = false;

/**
 * Main entry point, polled every minute by the scheduler.
 *  - Harvest phase (throttled per user) refills each user's private queue.
 *  - Send phase emits at most one email per user per 8-minute window.
 */
export async function processForwarding(): Promise<void> {
  if (transportMode() === 'none') {
    systemStatus.email = {
      status: 'inactive',
      text: 'No transport',
      details: 'Транспорт почты не настроен в .env',
    };
    return;
  }

  const now = Date.now();
  const users = premiumForwardingUsers();

  if (users.length > 0 && !harvesting) {
    harvesting = true;
    // Fire-and-forget: harvesting must not block the send phase this tick.
    harvestForUsers(users, now).catch((err) =>
      console.error('[Forwarding harvest]', err)
    );
  }

  let sentThisTick = 0;
  for (const user of users) {
    const q = ensureForwardQueue(user.email);

    // Prune items that aged out of the lookback window.
    if (q.queue.length) {
      q.queue = q.queue.filter(
        (it) => !it._date || now - it._date < FORWARD_LOOKBACK_MS
      );
    }

    if (now - q.lastSentAt < FORWARD_INTERVAL_MS) continue;
    if (q.queue.length === 0) continue;

    // Pop the newest queued item.
    const item = q.queue.pop()!;
    q.lastSentAt = now;

    const signal = toForwardSignal(item);
    try {
      const rendered = formatForwardEmail(signal, {
        baseUrl: PUBLIC_BASE_URL,
        unsubscribeUrl: '__UNSUB_URL__',
        channel: item.telegramChannel || signal.source.replace('@', ''),
      });

      const token = signUnsubToken(user.email);
      const unsubUrl = `${PUBLIC_BASE_URL}/api/unsubscribe?t=${encodeURIComponent(token)}`;
      const html = rendered.html.split('__UNSUB_URL__').join(unsubUrl);
      const text = rendered.text.split('__UNSUB_URL__').join(unsubUrl);

      await sendMail({
        to: user.email,
        subject: rendered.subject,
        text,
        html,
        headers: {
          // Gmail/Yahoo bulk-sender requirements (Feb 2024).
          'List-Unsubscribe': `<${unsubUrl}>, <mailto:${SMTP_USER}?subject=unsubscribe>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
          'List-Id': `Aether Flow Intel <intel.aetherflow>`,
          'X-Mailer': 'Aether-Flow-Intel',
        },
      });
      sentThisTick++;
      console.log(
        `[Forwarding] ${user.email}: переслано сообщение из @${item.telegramChannel || '?'} (в очереди: ${q.queue.length})`
      );
    } catch (err: any) {
      // Requeue and wait a full interval before retrying — never burst on failure.
      q.queue.push(item);
      console.warn(
        `[Forwarding] ${user.email}: ошибка отправки — ${err?.message || err}`
      );
    }
  }

  if (sentThisTick > 0 || users.length > 0) {
    systemStatus.email = {
      status: 'wait',
      text: 'Forwarding',
      details: `Пересылка: ${users.length} активн. подписок · ${transportDescription()}`,
    };
  }
}

/**
 * Privately harvests each premium user's monitored channels and enqueues any
 * posts not seen before. Channels are NOT added to the global corpus/feed — the
 * forward is strictly per-user and private.
 */
async function harvestForUsers(
  users: { email: string; channels: string[] }[],
  now: number
): Promise<void> {
  try {
    let active = 0;
    for (const user of users) {
      const q = ensureForwardQueue(user.email);
      if (now - q.lastHarvestAt < HARVEST_INTERVAL_MS) continue;
      q.lastHarvestAt = now;

      const channels = user.channels.slice(0, MAX_USER_CHANNELS);
      // Run channel fetches with a small fixed concurrency.
      for (let i = 0; i < channels.length; i += MAX_CONCURRENT_HARVEST) {
        const batch = channels.slice(i, i + MAX_CONCURRENT_HARVEST);
        await Promise.all(
          batch.map(async (ch) => {
            try {
              const items = await parseSingleTelegram(ch);
              for (const it of items) {
                if (!it._date || now - it._date < FORWARD_LOOKBACK_MS) {
                  enqueueForwardItem(user.email, it);
                }
              }
            } catch {
              /* a single dead channel must not abort the whole user's harvest */
            }
          })
        );
        await new Promise((r) => setTimeout(r, 400 + Math.random() * 300));
      }
      active++;
    }
    if (active > 0) {
      console.log(`[Forwarding] Приватный сбор выполнен для ${active} подписок.`);
    }
  } finally {
    harvesting = false;
  }
}
