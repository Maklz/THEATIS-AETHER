import type { NewsItem, SystemStatus, DailyReport } from '../src/types';
export type { NewsItem, SystemStatus, DailyReport };
import { CONSTANT_CHANNELS, DEFAULT_EMAIL, TELEGRAM_BOT_TOKEN, TELEGRAM_CHANNEL_ID, SMTP_USER, SMTP_PASS, RESUBSCRIBE_EMAILS } from './config';

// How many news items to keep in memory. 5000 ≈ ~5 MB — safe on any modern server.
export const MAX_NEWS = 5000;
const MAX_SENT_CACHE = 50_000; // dedup sets: evict oldest half when full

export const globalNews: NewsItem[] = [];
export const emailSubscribers: { email: string; channel: string }[] = [];
export const registeredUsers: { email: string; passwordHash: string; channels: string[]; registeredAt: string; isPremium: boolean; plan: string; emailVerified?: boolean }[] = [];

/**
 * orderId -> email, set when a subscription payment is initiated and consumed when its
 * gateway webhook verifies. This is what lets the webhook credit the right account —
 * before this existed, nothing on the server ever set a user premium at all; the
 * "Активировать подписку" button just flipped client-side React state.
 */
export const pendingPayments = new Map<string, { email: string; planTier: string }>();
export const sentMessagesCache = new Set<string>();
export const telegramSentCache = new Set<string>();
export const telegramQueue: { key: string; text: string; item?: NewsItem }[] = [];
export const emailQueue: NewsItem[] = [];
export const dailyReports: DailyReport[] = [];
export const targetChannels = new Set<string>(CONSTANT_CHANNELS);

/**
 * Per-user Telegram → Email forwarding.
 *
 * Each paying user may monitor up to MAX_USER_CHANNELS of their own Telegram
 * channels; new posts from those channels are forwarded to the user's email at
 * a fixed cadence of one message every FORWARD_INTERVAL_MS (8 minutes).
 *
 * Channels are PRIVATE: they are never added to the global `targetChannels`
 * feed or to the public `emailSubscribers` digest. They are harvested only by
 * the forwarding service (server/services/forwarding.ts) so one user's
 * monitored channels never leak into another user's feed or the global corpus.
 */
export const MAX_USER_CHANNELS = 50;

export interface ForwardQueue {
  /** Pending items, newest pushed last (so we pop the newest first). */
  queue: NewsItem[];
  /** Every key already delivered or queued for this user — prevents re-sends. */
  seenKeys: Set<string>;
  lastHarvestAt: number;
  lastSentAt: number;
}

export const userForwardQueues = new Map<string, ForwardQueue>();

const MAX_FORWARD_QUEUE = 80;

export function ensureForwardQueue(email: string): ForwardQueue {
  let q = userForwardQueues.get(email);
  if (!q) {
    q = { queue: [], seenKeys: new Set(), lastHarvestAt: 0, lastSentAt: 0 };
    userForwardQueues.set(email, q);
  }
  return q;
}

/** Enqueue a freshly harvested item for a user, de-duplicating by key. */
export function enqueueForwardItem(email: string, item: NewsItem): void {
  const q = ensureForwardQueue(email);
  if (q.seenKeys.has(item.key)) return;
  q.seenKeys.add(item.key);
  q.queue.push(item);
  if (q.queue.length > MAX_FORWARD_QUEUE) {
    const dropped = q.queue.shift();
    if (dropped) q.seenKeys.delete(dropped.key);
  }
}

/**
 * Cumulative count of raw items fetched from all sources (RSS/Telegram/Reddit) since
 * server start, before dedup against the existing corpus. This is the real basis for
 * the pipeline's "raw messages" stage — see addNewsItems below, which is the single
 * place every harvest path funnels its pre-dedup batch through.
 */
export const harvestStats = { totalRawSeen: 0 };

// Initialize default email if set
if (DEFAULT_EMAIL) {
  CONSTANT_CHANNELS.forEach(ch => {
    emailSubscribers.push({ email: DEFAULT_EMAIL, channel: ch });
  });
}

// Auto-subscribe any emails configured via RESUBSCRIBE_EMAILS (comma-separated in .env) to all constant channels.
// Previously this was a hardcoded list of personal addresses committed to source — now opt-in via env only.
RESUBSCRIBE_EMAILS.forEach(email => {
  CONSTANT_CHANNELS.forEach(ch => {
    if (!emailSubscribers.some(s => s.email === email && s.channel === ch)) {
      emailSubscribers.push({ email, channel: ch });
    }
  });
});

export const systemStatus: SystemStatus = {
  telegram: TELEGRAM_BOT_TOKEN
    ? { status: 'wait', text: 'Active', details: `Бот настроен. Канал: ${TELEGRAM_CHANNEL_ID}` }
    : { status: 'inactive', text: 'No Token', details: 'Бот не настроен (TELEGRAM_BOT_TOKEN отсутствует в .env)' },
  rss: { status: 'inactive', text: 'Idle', details: 'Ожидание RSS' },
  reddit: { status: 'inactive', text: 'Idle', details: 'Ожидание Reddit' },
  x: { status: 'inactive', text: 'Idle', details: 'Ожидание X' },
  sync: { status: 'inactive', text: 'Ready', details: 'Конвейер работает' },
  email: (SMTP_USER && SMTP_PASS)
    ? { status: 'wait', text: 'Active', details: `SMTP настроен для <${SMTP_USER}>` }
    : { status: 'inactive', text: 'No SMTP', details: 'SMTP не настроен (SMTP_USER/SMTP_PASS отсутствуют в .env)' },
  system: { status: 'wait', text: 'OK', details: 'Aether Flow Continuous Intelligence System' },
};

// Evict the oldest half of a Set when it exceeds max size (Sets preserve insertion order).
function capSet(set: Set<string>, max: number): void {
  if (set.size <= max) return;
  const evict = Math.floor(max / 2);
  let i = 0;
  for (const key of set) {
    if (i++ >= evict) break;
    set.delete(key);
  }
}

export function cleanOldNews(): void {
  const now = Date.now();
  const filtered = globalNews.filter(item => item._date && (now - item._date) < 86400000);
  globalNews.length = 0;
  globalNews.push(...filtered);

  if (globalNews.length > MAX_NEWS) {
    const trimmed = globalNews.slice(0, MAX_NEWS);
    globalNews.length = 0;
    globalNews.push(...trimmed);
  }

  // Keep dedup caches from growing unbounded over long uptimes.
  capSet(sentMessagesCache, MAX_SENT_CACHE);
  capSet(telegramSentCache, MAX_SENT_CACHE);
}

function escapeHtml(text: string): string {
  if (!text) return '';
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export async function addNewsItems(items: NewsItem[]): Promise<number> {
  harvestStats.totalRawSeen += items.length;
  let added = 0;
  for (const item of items) {
    const alreadySent = sentMessagesCache.has(item.key);
    const alreadyInGlobal = globalNews.some(g => g.key === item.key);

    if (!alreadySent && !alreadyInGlobal) {
      globalNews.unshift(item);
      sentMessagesCache.add(item.key);

      if (item.isTelegram) {
        emailQueue.push(item);
      }

      // Mirror all site news to Telegram channel
      telegramQueue.push({ key: item.key, text: item.summary || item.title, item });

      added++;
    }
  }

  // Sort descending by date
  globalNews.sort((a, b) => (b._date || 0) - (a._date || 0));

  if (globalNews.length > MAX_NEWS) {
    const trimmed = globalNews.slice(0, MAX_NEWS);
    globalNews.length = 0;
    globalNews.push(...trimmed);
  }

  return added;
}
