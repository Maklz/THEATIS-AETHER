import { SMTP_USER, PUBLIC_BASE_URL } from '../config';
import { sendMail, transportMode, transportDescription } from './emailTransport';
import { emailQueue, emailSubscribers, systemStatus } from '../state';
import { signUnsubToken } from '../auth';
import { translateBatch } from './translation';
import {
  formatDigestEmail,
  formatCriticalAlertEmail,
  priorityOf,
  EmailSignal,
  RenderedEmail,
} from '../../src/utils/emailFormatter';
import { NewsItem } from '../../src/types';

export async function withVpnOff<T>(fn: () => Promise<T>): Promise<T> {
  // Proxy & VPN network isolation handled via Outbound Proxy Agent
  return await fn();
}

/**
 * Critical alerts bypass the digest schedule, so they need their own gate.
 * Without it a burst of high-scoring items would each trigger an immediate send.
 */
const CRITICAL_GATE_MS = 60 * 60 * 1000;
let lastCriticalSentAt = 0;
const criticalSentKeys = new Set<string>();

function reliabilityOf(tier?: string): string {
  if (tier === 'S+' || tier === 'S') return 'A1';
  if (tier === 'A') return 'B2';
  return 'C3';
}

/** NewsItem carries a 0..99 threatScore; the email surface speaks in 0..10. */
function toSignal(item: NewsItem): EmailSignal {
  const raw = item.threatScore ?? 50;
  const score = raw > 10 ? raw / 10 : raw;
  return {
    title: item.title,
    summary: (item.summary || item.title || '').trim(),
    source: item.source || 'OSINT',
    score,
    reliability: reliabilityOf(item.tier),
    region: item.region,
    sourceUrl: item.sourceUrl,
    platformUrl: PUBLIC_BASE_URL,
    // No real cascade-effect model feeds the email digest yet; leaving this unset
    // renders the formatter's honest "Оценивается" fallback instead of a canned
    // score-threshold string standing in for an assessment that was never made.
  };
}

/** Titles and summaries reach the queue in mixed languages; the digest ships in Russian. */
async function translateSignals(signals: EmailSignal[]): Promise<EmailSignal[]> {
  const pending: string[] = [];
  const slots: { i: number; field: 'title' | 'summary' }[] = [];

  signals.forEach((s, i) => {
    if (s.title && !/[а-яё]/i.test(s.title)) { pending.push(s.title); slots.push({ i, field: 'title' }); }
    if (s.summary && !/[а-яё]/i.test(s.summary)) { pending.push(s.summary); slots.push({ i, field: 'summary' }); }
  });

  if (pending.length === 0) return signals;

  try {
    const done = await translateBatch(pending);
    const out = signals.map(s => ({ ...s }));
    slots.forEach((slot, k) => {
      const t = done[k];
      if (t) out[slot.i][slot.field] = t;
    });
    return out;
  } catch (err) {
    console.warn('[Email] Перевод не удался, отправляю как есть:', err);
    return signals;
  }
}

async function deliver(rendered: RenderedEmail, label: string): Promise<number> {
  const recipients = [...new Set(emailSubscribers.map(s => s.email))];
  if (recipients.length === 0) return 0;

  const subject = rendered.subject.replace(/[\r\n\t]/g, ' ').slice(0, 120);
  let ok = 0;

  for (const email of recipients) {
    // Every recipient gets a token bound to their own address — a shared link
    // would let one unsubscribe request remove somebody else.
    const token = signUnsubToken(email);
    const unsubUrl = `${PUBLIC_BASE_URL}/api/unsubscribe?t=${encodeURIComponent(token)}`;
    const html = rendered.html.split('__UNSUB_URL__').join(unsubUrl);
    const text = rendered.text.split('__UNSUB_URL__').join(unsubUrl);

    try {
      await sendMail({
        to: email,
        subject,
        text,
        html,
        headers: {
          // Required by Gmail and Yahoo for bulk senders since Feb 2024.
          // Without these the message is filtered regardless of content quality.
          'List-Unsubscribe': `<${unsubUrl}>, <mailto:${SMTP_USER}?subject=unsubscribe>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
          'List-Id': `Aether Flow Intelligence <intel.aetherflow>`,
          'X-Mailer': 'Aether-Flow-Intelligence',
        },
      });
      ok++;
    } catch (mailErr: any) {
      const msg = mailErr?.message || String(mailErr);
      if (msg.includes('554') || msg.includes('SPAM')) {
        console.log(`[Mail] ${email}: отклонено антиспамом провайдера (554).`);
      } else {
        console.log(`[Mail] ${email}: доставка не удалась — ${msg}`);
      }
    }
  }

  console.log(`[Mail:${transportMode()}] ${label}: доставлено ${ok}/${recipients.length}.`);
  return ok;
}

function preflight(): boolean {
  if (transportMode() === 'none') {
    systemStatus.email = { status: 'inactive', text: 'No transport', details: 'Транспорт почты не настроен в .env' };
    return false;
  }
  if (emailSubscribers.length === 0) {
    systemStatus.email = { status: 'wait', text: 'No Subs', details: 'Нет активных подписчиков' };
    return false;
  }
  return true;
}

/**
 * Digest send. Drains everything accumulated in emailQueue into ONE message.
 *
 * Replaces the previous behaviour, where this function shipped a single queue item
 * per invocation while being polled on a 10-second interval — up to 360 separate
 * emails per subscriber per hour.
 */
export async function sendDigest(): Promise<void> {
  if (!preflight()) return;

  if (emailQueue.length === 0) {
    systemStatus.email = { status: 'wait', text: 'Queue Empty', details: 'Нет новых материалов для сводки' };
    console.log('[SMTP] Сводка пропущена: очередь пуста.');
    return;
  }

  systemStatus.email = { status: 'active_request', text: 'Mailing', details: 'Формирование сводки...' };

  try {
    // Drain first: a failure mid-send must not replay the same batch on the next tick.
    const batch = emailQueue.splice(0, emailQueue.length);
    const signals = await translateSignals(batch.map(toSignal));

    const rendered = formatDigestEmail(signals, {
      baseUrl: PUBLIC_BASE_URL,
      unsubscribeUrl: '__UNSUB_URL__',
      periodLabel: 'Сводка за период',
    });

    await withVpnOff(() => deliver(rendered, `сводка (${signals.length} сигн.)`));
    systemStatus.email = { status: 'wait', text: 'Sent', details: `Сводка из ${signals.length} материалов · ${transportDescription()}` };
  } catch (err: any) {
    console.error('[SMTP]', err.message);
    systemStatus.email = { status: 'wait', text: 'Error', details: err.message };
  }
}

/**
 * Immediate single-signal alert. Fires only for SEVERE (score >= 8.5) and at most
 * once per hour, so a cluster of severe items cannot turn into a burst of email.
 */
export async function sendCriticalAlert(candidates: NewsItem[]): Promise<void> {
  if (!preflight()) return;

  const now = Date.now();
  if (now - lastCriticalSentAt < CRITICAL_GATE_MS) return;

  const worst = candidates
    .map(toSignal)
    .filter(s => priorityOf(s.score) === 'SEVERE')
    .sort((a, b) => b.score - a.score)[0];

  if (!worst) return;

  const key = worst.title.slice(0, 120);
  if (criticalSentKeys.has(key)) return;

  try {
    const [translated] = await translateSignals([worst]);
    const rendered = formatCriticalAlertEmail(translated, {
      baseUrl: PUBLIC_BASE_URL,
      unsubscribeUrl: '__UNSUB_URL__',
    });

    await withVpnOff(() => deliver(rendered, `критический алерт (${worst.score.toFixed(1)})`));

    lastCriticalSentAt = now;
    criticalSentKeys.add(key);
    if (criticalSentKeys.size > 500) {
      criticalSentKeys.delete(criticalSentKeys.values().next().value as string);
    }
    systemStatus.email = { status: 'wait', text: 'Alert Sent', details: `Критический алерт отправлен (${worst.score.toFixed(1)}).` };
  } catch (err: any) {
    console.error('[SMTP critical]', err.message);
  }
}

/** @deprecated Kept so existing call sites keep compiling; routes to the digest. */
export async function processEmailQueue(): Promise<void> {
  return sendDigest();
}

/**
 * Sends a real account-verification email after registration. Non-fatal: a
 * transport failure is logged but must not break the registration response —
 * the account already exists and can be verified later from /api/auth/me.
 */
export async function sendVerificationEmail(email: string, verifyUrl: string): Promise<void> {
  if (transportMode() === 'none') {
    console.log(`[Mail] Верификация НЕ отправлена (транспорт не настроен): ${email}`);
    return;
  }
  const subject = 'Aether Flow — подтвердите ваш Email';
  const text =
    `Добро пожаловать в Aether Flow.\n\n` +
    `Подтвердите адрес ${email}, перейдя по ссылке:\n${verifyUrl}\n\n` +
    `Если вы не регистрировались — просто проигнорируйте это письмо.`;
  const html = `<!doctype html><html lang="ru"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1"><title>Aether Flow</title></head>` +
    `<body style="margin:0;background:#F0EEE9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#191B1F;">` +
    `<div style="max-width:520px;margin:14vh auto;padding:34px;background:#fff;border:1px solid #E3E0D8;">` +
    `<div style="height:4px;background:#7C4DD6;margin:-34px -34px 26px;"></div>` +
    `<h1 style="font-size:20px;margin:0 0 14px;">Подтвердите Email</h1>` +
    `<p style="font-size:14px;line-height:1.6;color:#3A3A3A;">Добро пожаловать в Aether Flow. Мы получили запрос на регистрацию для <strong>${email}</strong>.</p>` +
    `<a href="${verifyUrl}" style="display:inline-block;margin:18px 0;padding:12px 22px;background:#7C4DD6;color:#fff;border-radius:8px;text-decoration:none;font-size:14px;font-weight:600;">Подтвердить Email</a>` +
    `<p style="font-size:12px;color:#7A7F86;line-height:1.5;">Если кнопка не работает, скопируйте ссылку в браузер:<br>${verifyUrl}</p>` +
    `<p style="margin-top:22px;font-size:13px;color:#7A7F86;">Aether Flow · Continuous Intelligence</p>` +
    `</div></body></html>`;
  try {
    await sendMail({ to: email, subject, text, html });
    console.log(`[Mail] Письмо верификации отправлено: ${email}`);
  } catch (err: any) {
    console.warn(`[Mail] Не удалось отправить верификацию ${email}:`, err?.message || err);
  }
}
