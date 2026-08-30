import { escapeHtml } from './telegramFormatter';

/**
 * Aether Flow outbound email templates.
 *
 * Two templates, not one:
 *   - digest        — the default, several signals batched into one message
 *   - criticalAlert — a single SEVERE signal, sent immediately
 *
 * Email-client constraints these templates are built around:
 *   - Gmail strips <body> and its styles, so the page background cannot be relied on.
 *     Everything visual lives inside the 600px table; the design is light-first.
 *   - Outlook renders through Word: no border-radius, no box-shadow, no flex/grid.
 *     Priority is shown with a 4px background-coloured table cell instead of a rounded chip.
 *   - Colour never carries meaning alone — every priority also shows its numeric score.
 */

export type Priority = 'LOW' | 'MEDIUM' | 'HIGH' | 'SEVERE';

export interface EmailSignal {
  title: string;
  summary: string;
  source: string;
  /** 0..10 */
  score: number;
  /** source reliability grade, e.g. "A1" */
  reliability: string;
  region?: string;
  /** link to the original article */
  sourceUrl?: string;
  /** link into the platform */
  platformUrl?: string;
  cascadeRisk?: string;
  sourceCount?: number;
}

export interface EmailOptions {
  /** absolute origin, e.g. https://aetherflow.io */
  baseUrl: string;
  /** absolute one-click unsubscribe URL carrying the recipient token */
  unsubscribeUrl: string;
}

export interface RenderedEmail {
  subject: string;
  preheader: string;
  html: string;
  text: string;
}

const FONT = `-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif`;
const MONO = `ui-monospace,Menlo,Consolas,monospace`;

const INK = '#191B1F';
const BODY_TX = '#43474D';
const MUTED = '#5A5F66';
const FOOT_TX = '#7A7F86';
const RULE = '#EDEAE3';
const EDGE = '#E3E0D8';
const WASH = '#F7F5F0';
const AMBER = '#8A6410';

const PRIORITY_COLOR: Record<Priority, string> = {
  SEVERE: '#A3231F',
  HIGH: '#9A5B12',
  MEDIUM: '#3A62B8',
  LOW: '#5B6570',
};

const PRIORITY_RU: Record<Priority, string> = {
  SEVERE: 'КРИТИЧНО',
  HIGH: 'ВЫСОКИЙ',
  MEDIUM: 'СРЕДНИЙ',
  LOW: 'НИЗКИЙ',
};

export function priorityOf(score: number): Priority {
  if (score >= 8.5) return 'SEVERE';
  if (score >= 7.0) return 'HIGH';
  if (score >= 4.0) return 'MEDIUM';
  return 'LOW';
}

const fmtScore = (n: number): string => (Math.round(n * 10) / 10).toFixed(1);

/** Hidden preview line. Without the padding the client pulls header markup into the snippet. */
function preheaderBlock(text: string): string {
  const pad = '&zwnj;&nbsp;'.repeat(90);
  return `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:#FFFFFF;opacity:0;">${escapeHtml(text)}${pad}</div>`;
}

function shell(inner: string, preheader: string): string {
  return `<!DOCTYPE html>
<html lang="ru"><head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light only">
<title>Aether Flow</title>
</head>
<body style="margin:0;padding:0;background-color:#F0EEE9;">
${preheaderBlock(preheader)}
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#F0EEE9;">
<tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;background-color:#FFFFFF;border:1px solid ${EDGE};text-align:left;font-family:${FONT};color:${INK};">
${inner}
</table>
</td></tr></table>
</body></html>`;
}

function footer(unsubscribeUrl: string, baseUrl: string, note: string, unsubLabel: string): string {
  const u = escapeHtml(unsubscribeUrl);
  const b = escapeHtml(baseUrl);
  return `<tr><td style="padding:16px 26px;background-color:${WASH};border-top:1px solid ${RULE};font-size:11.5px;line-height:1.65;color:${FOOT_TX};font-family:${FONT};">
${escapeHtml(note)}<br>
<a href="${u}" style="color:${FOOT_TX};text-decoration:underline;">${escapeHtml(unsubLabel)}</a> &middot;
<a href="${b}/settings/notifications" style="color:${FOOT_TX};text-decoration:underline;">Настроить частоту</a>
</td></tr>`;
}

/** Solid rectangular button — Outlook ignores border-radius, so none is used. */
function button(href: string, label: string, bg: string): string {
  return `<table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr><td style="background-color:${bg};">
<a href="${escapeHtml(href)}" style="display:inline-block;padding:12px 26px;color:#FFFFFF;font-size:13.5px;font-weight:650;text-decoration:none;font-family:${FONT};">${escapeHtml(label)} &rarr;</a>
</td></tr></table>`;
}

function signalRow(s: EmailSignal, isLast: boolean): string {
  const p = priorityOf(s.score);
  const color = PRIORITY_COLOR[p];
  const href = escapeHtml(s.platformUrl || s.sourceUrl || '#');
  const border = isLast ? '' : `border-bottom:1px solid ${RULE};`;
  const meta = [PRIORITY_RU[p], fmtScore(s.score), s.source, `надёжность ${s.reliability}`]
    .map(escapeHtml).join(' &middot; ');
  return `<tr><td style="padding:0 26px;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="${border}">
<tr><td style="padding:17px 0;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr>
<td width="4" style="width:4px;background-color:${color};font-size:0;line-height:0;">&nbsp;</td>
<td style="padding-left:13px;">
<div style="font-family:${MONO};font-size:10px;font-weight:700;letter-spacing:.08em;color:${color};margin-bottom:5px;">${meta}</div>
<div style="font-size:15px;font-weight:650;line-height:1.4;margin-bottom:5px;"><a href="${href}" style="color:${INK};text-decoration:none;">${escapeHtml(s.title)}</a></div>
<div style="font-size:13.5px;line-height:1.55;color:${MUTED};">${escapeHtml(s.summary)}</div>
</td></tr></table>
</td></tr></table>
</td></tr>`;
}

/* ------------------------------------------------------------------ digest */

export function formatDigestEmail(
  signals: EmailSignal[],
  opts: EmailOptions & { headline?: string; periodLabel?: string; shownLimit?: number }
): RenderedEmail {
  const limit = opts.shownLimit ?? 5;
  const ranked = [...signals].sort((a, b) => b.score - a.score);
  const shown = ranked.slice(0, limit);
  const restCount = Math.max(0, ranked.length - shown.length);
  const severeCount = ranked.filter(s => priorityOf(s.score) === 'SEVERE').length;

  const now = new Date();
  const time = now.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  const date = now.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });

  const subject = severeCount > 0
    ? `Сводка ${time} — ${ranked.length} ${plural(ranked.length, 'сигнал', 'сигнала', 'сигналов')}, ${severeCount} ${plural(severeCount, 'критический', 'критических', 'критических')}`
    : `Сводка ${time} — ${ranked.length} ${plural(ranked.length, 'сигнал', 'сигнала', 'сигналов')}`;

  const preheader = shown.slice(0, 3).map(s => s.title).join(' · ') || 'Новых сигналов нет';
  const headline = opts.headline
    || (shown[0] ? `Наиболее значимый сигнал периода — ${shown[0].source}, оценка ${fmtScore(shown[0].score)}.` : '');

  const restLine = restCount > 0
    ? `<tr><td style="padding:15px 26px 20px;"><div style="font-size:13px;color:${MUTED};line-height:1.6;">Ещё <strong style="color:${INK};">${restCount} ${plural(restCount, 'сигнал', 'сигнала', 'сигналов')}</strong> среднего и низкого уровня — в полной сводке.</div></td></tr>`
    : '';

  const inner = `
<tr><td style="height:4px;background-color:${AMBER};font-size:0;line-height:0;">&nbsp;</td></tr>
<tr><td style="padding:22px 26px 16px;border-bottom:1px solid ${RULE};">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr>
<td style="vertical-align:middle;">
<div style="font-size:17px;font-weight:700;letter-spacing:-.2px;color:${INK};">Aether Flow</div>
<div style="font-size:12px;color:#6E7379;margin-top:3px;">${escapeHtml(opts.periodLabel || 'Сводка за 6 часов')}</div>
</td>
<td align="right" style="vertical-align:middle;font-family:${MONO};">
<div style="font-size:12px;color:#6E7379;">${escapeHtml(date)}, ${escapeHtml(time)}</div>
<div style="font-size:11px;color:${AMBER};font-weight:700;margin-top:4px;">${ranked.length} ${plural(ranked.length, 'СИГНАЛ', 'СИГНАЛА', 'СИГНАЛОВ')}</div>
</td></tr></table>
</td></tr>
${headline ? `<tr><td style="padding:16px 26px;background-color:#FCF7EC;border-bottom:1px solid ${RULE};">
<div style="font-size:11px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:${AMBER};margin-bottom:7px;">Главное за период</div>
<div style="font-size:14px;line-height:1.6;color:#33363B;">${escapeHtml(headline)}</div>
</td></tr>` : ''}
${shown.map((s, i) => signalRow(s, i === shown.length - 1 && restCount === 0)).join('')}
${restLine}
<tr><td style="padding:${restCount > 0 ? '0' : '20px'} 26px 26px;">${button(opts.baseUrl, 'Открыть полную сводку', INK)}</td></tr>
${footer(opts.unsubscribeUrl, opts.baseUrl, 'Вы получаете это письмо, потому что подписаны на сводки Aether Flow.', 'Отписаться')}`;

  const text = [
    `AETHER FLOW — СВОДКА ${time}, ${date}`,
    `${ranked.length} ${plural(ranked.length, 'сигнал', 'сигнала', 'сигналов')}${severeCount ? `, из них критических: ${severeCount}` : ''}`,
    '',
    headline,
    '',
    ...shown.map((s, i) =>
      `${i + 1}. [${PRIORITY_RU[priorityOf(s.score)]} ${fmtScore(s.score)}] ${s.title}\n` +
      `   ${s.summary}\n` +
      `   Источник: ${s.source} (надёжность ${s.reliability})${s.sourceUrl ? `\n   ${s.sourceUrl}` : ''}`
    ),
    restCount > 0 ? `\nЕщё ${restCount} ${plural(restCount, 'сигнал', 'сигнала', 'сигналов')} — в полной сводке.` : '',
    '',
    `Полная сводка: ${opts.baseUrl}`,
    `Отписаться: ${opts.unsubscribeUrl}`,
  ].filter(Boolean).join('\n');

  return { subject, preheader, html: shell(inner, preheader), text };
}

/* ---------------------------------------------------------- critical alert */

export function formatCriticalAlertEmail(s: EmailSignal, opts: EmailOptions): RenderedEmail {
  const color = PRIORITY_COLOR.SEVERE;
  const score = fmtScore(s.score);
  const now = new Date();
  const time = now.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  const date = now.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });

  const subject = `⚠ Критический сигнал — ${s.region || s.source}`;
  const preheader = `Оценка угрозы ${score}/10. ${s.sourceCount && s.sourceCount > 1 ? `${s.sourceCount} независимых источника. ` : ''}${s.title}`;

  const cell = (label: string, value: string, rightBorder: boolean, bottomBorder: boolean) =>
    `<td style="padding:12px 15px;width:50%;${rightBorder ? `border-right:1px solid ${RULE};` : ''}${bottomBorder ? `border-bottom:1px solid ${RULE};` : ''}">
<div style="font-family:${MONO};font-size:9.5px;letter-spacing:.1em;color:${FOOT_TX};text-transform:uppercase;">${escapeHtml(label)}</div>
<div style="font-size:13.5px;font-weight:600;margin-top:4px;color:${INK};">${escapeHtml(value)}</div></td>`;

  const inner = `
<tr><td style="height:4px;background-color:${color};font-size:0;line-height:0;">&nbsp;</td></tr>
<tr><td style="padding:20px 26px;background-color:#FDF3F2;border-bottom:1px solid #F2DDDB;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr>
<td style="vertical-align:middle;">
<div style="font-family:${MONO};font-size:11px;font-weight:700;letter-spacing:.12em;color:${color};">КРИТИЧЕСКИЙ СИГНАЛ</div>
<div style="font-size:12px;color:#6E7379;margin-top:4px;">Aether Flow &middot; ${escapeHtml(date)}, ${escapeHtml(time)}</div>
</td>
<td align="right" style="vertical-align:middle;">
<div style="font-family:${MONO};font-size:27px;font-weight:700;color:${color};line-height:1;">${score}</div>
<div style="font-family:${MONO};font-size:10px;color:#8A5350;margin-top:3px;">из 10</div>
</td></tr></table>
</td></tr>
<tr><td style="padding:24px 26px 18px;">
<div style="font-size:20px;font-weight:700;line-height:1.32;letter-spacing:-.2px;margin-bottom:11px;color:${INK};">${escapeHtml(s.title)}</div>
<div style="font-size:14.5px;line-height:1.62;color:${BODY_TX};">${escapeHtml(s.summary)}</div>
</td></tr>
<tr><td style="padding:0 26px 20px;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border:1px solid ${RULE};">
<tr>${cell('Каскадный риск', s.cascadeRisk || 'Оценивается', true, true)}${cell('Подтверждений', `${s.sourceCount ?? 1} ${plural(s.sourceCount ?? 1, 'источник', 'источника', 'источников')}`, false, true)}</tr>
<tr>${cell('Регион', s.region || 'Не определён', true, false)}${cell('Надёжность', `${s.reliability} · ${s.source}`, false, false)}</tr>
</table>
</td></tr>
<tr><td style="padding:0 26px 24px;">
<table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr>
<td style="background-color:${color};"><a href="${escapeHtml(s.platformUrl || opts.baseUrl)}" style="display:inline-block;padding:12px 26px;color:#FFFFFF;font-size:13.5px;font-weight:650;text-decoration:none;font-family:${FONT};">Открыть разбор &rarr;</a></td>
${s.sourceUrl ? `<td style="padding-left:10px;"><a href="${escapeHtml(s.sourceUrl)}" style="display:inline-block;padding:12px 20px;color:${BODY_TX};font-size:13.5px;font-weight:600;text-decoration:none;border:1px solid #DEDAD1;font-family:${FONT};">Первоисточник</a></td>` : ''}
</tr></table>
</td></tr>
${footer(opts.unsubscribeUrl, opts.baseUrl, 'Срочные алерты приходят только при оценке угрозы 8.5 и выше, не чаще одного в час.', 'Отписаться')}`;

  const text = [
    `AETHER FLOW — КРИТИЧЕСКИЙ СИГНАЛ`,
    `Оценка угрозы: ${score} из 10 · ${date}, ${time}`,
    '='.repeat(50),
    '',
    s.title,
    '',
    s.summary,
    '',
    `Каскадный риск:  ${s.cascadeRisk || 'оценивается'}`,
    `Подтверждений:   ${s.sourceCount ?? 1}`,
    `Регион:          ${s.region || 'не определён'}`,
    `Источник:        ${s.source} (надёжность ${s.reliability})`,
    '',
    `Разбор: ${s.platformUrl || opts.baseUrl}`,
    s.sourceUrl ? `Первоисточник: ${s.sourceUrl}` : '',
    `Отписаться: ${opts.unsubscribeUrl}`,
  ].filter(Boolean).join('\n');

  return { subject, preheader, html: shell(inner, preheader), text };
}

/* ----------------------------------------------------- forwarded message */

/**
 * Single Telegram post forwarded privately to a paying user.
 * Delivered at most once per 8-minute window (see server/services/forwarding.ts).
 */
export function formatForwardEmail(
  s: EmailSignal,
  opts: EmailOptions & { channel?: string }
): RenderedEmail {
  const p = priorityOf(s.score);
  const color = PRIORITY_COLOR[p];
  const score = fmtScore(s.score);
  const channel = (opts.channel || s.source || 'telegram').replace(/^@/, '');
  const now = new Date();
  const time = now.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  const date = now.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });

  const subject = `@${channel}: ${s.title.slice(0, 80)}${s.title.length > 80 ? '…' : ''}`;
  const preheader = `${s.title} — переслано из Telegram-канала @${channel}.`;

  const cell = (
    label: string,
    value: string,
    rightBorder: boolean,
    bottomBorder: boolean
  ) =>
    `<td style="padding:12px 15px;width:50%;${rightBorder ? `border-right:1px solid ${RULE};` : ''}${bottomBorder ? `border-bottom:1px solid ${RULE};` : ''}">
<div style="font-family:${MONO};font-size:9.5px;letter-spacing:.1em;color:${FOOT_TX};text-transform:uppercase;">${escapeHtml(label)}</div>
<div style="font-size:13.5px;font-weight:600;margin-top:4px;color:${INK};">${escapeHtml(value)}</div></td>`;

  const inner = `
<tr><td style="height:4px;background-color:${AMBER};font-size:0;line-height:0;">&nbsp;</td></tr>
<tr><td style="padding:20px 26px;background-color:${WASH};border-bottom:1px solid ${RULE};">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr>
<td style="vertical-align:middle;">
<div style="font-family:${MONO};font-size:11px;font-weight:700;letter-spacing:.12em;color:${AMBER};">ПЕРЕСЫЛКА ИЗ TELEGRAM</div>
<div style="font-size:12px;color:#6E7379;margin-top:4px;">Aether Flow &middot; ${escapeHtml(date)}, ${escapeHtml(time)}</div>
</td>
<td align="right" style="vertical-align:middle;">
<div style="font-family:${MONO};font-size:14px;font-weight:700;color:${INK};line-height:1;">@${escapeHtml(channel)}</div>
<div style="font-family:${MONO};font-size:10px;color:${AMBER};margin-top:3px;">оценка ${score} / 10</div>
</td></tr></table>
</td></tr>
<tr><td style="padding:24px 26px 18px;">
<div style="font-size:20px;font-weight:700;line-height:1.32;letter-spacing:-.2px;margin-bottom:11px;color:${INK};">${escapeHtml(s.title)}</div>
<div style="font-size:14.5px;line-height:1.62;color:${BODY_TX};white-space:pre-wrap;">${escapeHtml(s.summary)}</div>
</td></tr>
<tr><td style="padding:0 26px 20px;">
<table role="presentation" width="100%" cellspacing="0" border="0" style="border:1px solid ${RULE};">
<tr>${cell('Приоритет', `${PRIORITY_RU[p]} · ${score}`, true, true)}${cell('Надёжность', `${s.reliability} · ${s.source.replace('@', '')}`, false, true)}</tr>
<tr>${cell('Регион', s.region || 'Не определён', true, false)}${cell('Канал', `@${channel}`, false, false)}</tr>
</table>
</td></tr>
<tr><td style="padding:0 26px 24px;">
<table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr>
${s.sourceUrl ? `<td style="background-color:${INK};"><a href="${escapeHtml(s.sourceUrl)}" style="display:inline-block;padding:12px 26px;color:#FFFFFF;font-size:13.5px;font-weight:650;text-decoration:none;font-family:${FONT};">Открыть в Telegram &rarr;</a></td>` : ''}
<td style="${s.sourceUrl ? 'padding-left:10px;' : ''}"><a href="${escapeHtml(opts.baseUrl)}" style="display:inline-block;padding:12px 20px;color:${BODY_TX};font-size:13.5px;font-weight:600;text-decoration:none;border:1px solid #DEDAD1;font-family:${FONT};">Кабинет Aether Flow</a></td>
</tr></table>
</td></tr>
${footer(opts.unsubscribeUrl, opts.baseUrl, 'Вы получаете пересылку сообщений из ваших Telegram-каналов (1 письмо каждые 8 минут) по вашей платной подписке. Отключить можно в кабинете.', 'Отписаться')}`;

  const text = [
    `AETHER FLOW — ПЕРЕСЫЛКА ИЗ TELEGRAM @${channel}`,
    `Оценка: ${score} из 10 · ${date}, ${time}`,
    '='.repeat(50),
    '',
    s.title,
    '',
    s.summary,
    '',
    `Приоритет:     ${PRIORITY_RU[p]} (${score}/10)`,
    `Надёжность:    ${s.reliability}`,
    `Регион:        ${s.region || 'не определён'}`,
    `Канал:         @${channel}`,
    s.sourceUrl ? `Оригинал: ${s.sourceUrl}` : '',
    `Кабинет: ${opts.baseUrl}`,
    `Отписаться: ${opts.unsubscribeUrl}`,
  ].filter(Boolean).join('\n');

  return { subject, preheader, html: shell(inner, preheader), text };
}

/** Russian plural agreement: 1 сигнал / 2 сигнала / 5 сигналов */
function plural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}
