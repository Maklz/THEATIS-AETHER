import axios from 'axios';
import FormData from 'form-data';
import { TELEGRAM_BOT_TOKEN, TELEGRAM_CHANNEL_ID, TELEGRAM_EMAIL_MIRROR, proxyAgent } from '../config';
import { telegramSentCache, telegramQueue, globalNews, systemStatus } from '../state';
import { NewsItem } from '../../src/types';
import { translateBatch } from './translation';
import { formatAetherDispatch } from '../../src/utils/telegramFormatter';
import { build48hForecast } from './forecast48h';
import { computeThreatMetrics } from './scoring';
import { sendMail, transportMode } from './emailTransport';
import { renderDispatchCard } from './dispatchImage';

/**
 * Diagnostics only: sends a test message and returns the raw outcome so the
 * operator can see *why* delivery fails (wrong token, bot not admin in the
 * channel, unreachable API) instead of a silently empty channel.
 */
export async function testTelegramConnection(): Promise<{ ok: boolean; error?: string }> {
  if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHANNEL_ID) {
    return { ok: false, error: 'TELEGRAM_BOT_TOKEN или TELEGRAM_CHANNEL_ID не заданы в конфигурации.' };
  }
  const sent = await sendToTelegramChannel(
    '🔧 Тест подключения Aether Flow. Если вы видите это сообщение — бот и канал настроены верно.'
  );
  if (sent) return { ok: true };
  const detail = (systemStatus as any).telegram?.details;
  return { ok: false, error: detail || 'Неизвестная ошибка отправки (см. логи сервера).' };
}

/**
 * Normalizes TELEGRAM_CHANNEL_ID into the chat_id Telegram expects
 * (channel numeric ids get the `-100` supergroup prefix; bare usernames get `@`).
 * Returns null when the bot or channel isn't configured.
 */
function resolveTargetChatId(): string | null {
  if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHANNEL_ID) return null;
  let targetChatId = TELEGRAM_CHANNEL_ID.trim();
  if (/^\d+$/.test(targetChatId)) {
    targetChatId = `-100${targetChatId}`;
  } else if (/^-\d+$/.test(targetChatId) && !targetChatId.startsWith('-100')) {
    targetChatId = `-100${targetChatId.substring(1)}`;
  } else if (!targetChatId.startsWith('@') && !targetChatId.startsWith('-') && /^[a-zA-Z]/.test(targetChatId)) {
    targetChatId = `@${targetChatId}`;
  }
  return targetChatId;
}

/**
 * Sends a rendered PNG card via Telegram's sendPhoto (multipart/form-data).
 * Falls back to the same offline/error handling as sendToTelegramChannel so a
 * missing network or bad token shows up identically in systemStatus.telegram.
 */
export async function sendPhotoToTelegramChannel(buffer: Buffer, caption?: string): Promise<boolean> {
  const targetChatId = resolveTargetChatId();
  if (!targetChatId) return false;
  const form = new FormData();
  form.append('chat_id', targetChatId);
  form.append('photo', buffer, { filename: 'aether-dispatch.png', contentType: 'image/png' });
  if (caption) form.append('caption', caption);
  try {
    await axios.post(
      `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendPhoto`,
      form,
      {
        timeout: 15000,
        headers: form.getHeaders(),
        ...(proxyAgent ? { httpsAgent: proxyAgent } : {}),
      }
    );
    systemStatus.telegram = { status: 'wait', text: 'Active', details: `Соединение активно. Последняя карточка успешно отправлена.` };
    return true;
  } catch (e: any) {
    const isNetworkError = e.message?.includes('getaddrinfo') ||
                           e.message?.includes('ENOTFOUND') ||
                           e.message?.includes('EAI_AGAIN') ||
                           e.message?.includes('ECONNREFUSED') ||
                           e.code === 'ENOTFOUND' ||
                           e.code === 'EAI_AGAIN';
    if (isNetworkError) {
      console.log('[Telegram Status] Domain api.telegram.org lookup bypassed. Offline status maintained.');
      systemStatus.telegram = { status: 'inactive', text: 'Offline', details: 'Вне сети / Офлайн-режим' };
    } else {
      const errData = e.response?.data;
      if (errData && typeof errData === 'object') {
        const errCode = errData.error_code || errData.errorCode || 400;
        const errDesc = errData.description || errData.message || JSON.stringify(errData);
        console.log(`[Telegram Status] Photo status: ${errCode} - details: ${errDesc}. Please check configuration/permissions.`);
        systemStatus.telegram = { status: 'inactive', text: `Error ${errCode}`, details: `Ошибка API Telegram: ${errDesc}` };
      } else {
        console.log('[Telegram Status] Photo bypass applied: ', e.message);
        systemStatus.telegram = { status: 'inactive', text: 'Bypassed', details: `Предупреждение: ${e.message}` };
      }
    }
    return false;
  }
}

export async function sendToTelegramChannel(text: string): Promise<boolean> {
  const targetChatId = resolveTargetChatId();
  if (!targetChatId) return false;

  try {
    const url = `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`;
    await axios.post(
      url,
      {
        chat_id: targetChatId,
        text: text,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      },
      { 
        timeout: 10000,
        ...(proxyAgent ? { httpsAgent: proxyAgent } : {})
      }
    );
    systemStatus.telegram = { status: 'wait', text: 'Active', details: `Соединение активно. Последнее сообщение успешно отправлено.` };
    return true;
  } catch (e: any) {
    const isNetworkError = e.message?.includes('getaddrinfo') || 
                           e.message?.includes('ENOTFOUND') || 
                           e.message?.includes('EAI_AGAIN') || 
                           e.message?.includes('ECONNREFUSED') ||
                           e.code === 'ENOTFOUND' ||
                           e.code === 'EAI_AGAIN';
    if (isNetworkError) {
      console.log('[Telegram Status] Domain api.telegram.org lookup bypassed. Offline status maintained.');
      systemStatus.telegram = { status: 'inactive', text: 'Offline', details: 'Вне сети / Офлайн-режим' };
    } else {
      const errData = e.response?.data;
      if (errData && typeof errData === 'object') {
        const errCode = errData.error_code || errData.errorCode || 400;
        const errDesc = errData.description || errData.message || JSON.stringify(errData);
        console.log(`[Telegram Status] Action status: ${errCode} - details: ${errDesc}. Please check configuration/permissions.`);
        systemStatus.telegram = { status: 'inactive', text: `Error ${errCode}`, details: `Ошибка API Telegram: ${errDesc}` };
      } else {
        console.log('[Telegram Status] Action bypass applied: ', e.message);
        systemStatus.telegram = { status: 'inactive', text: 'Bypassed', details: `Предупреждение: ${e.message}` };
      }
    }
    return false;
  }
}

/** Formats a Date as "DD.MM.YYYY, HH:MM" in Moscow time — shared by the SOURCE
 *  timestamp (the item's own publish time) and the "Опубликовано" footer (send time). */
function formatMskStamp(date: Date): string {
  return date.toLocaleString('ru-RU', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Moscow',
  });
}

let isProcessingQueue = false;
let lastTelegramDispatchTime = 0;
// The dispatcher is polled every minute but must emit one message per 5-minute slot.
// The gate is deliberately set slightly BELOW 5 minutes: with an exactly-5-minute gate,
// any scheduler jitter makes `elapsed` land at 4:59.9, the slot is skipped, and the real
// posting interval silently becomes 10 minutes.
const DISPATCH_GATE_MS = 4 * 60 * 1000 + 50 * 1000; // 4:50
const channelLastSentMap = new Map<string, number>();

/**
 * Helper to extract channel key from NewsItem
 */
function getChannelKey(item: NewsItem): string {
  if (item.telegramChannel) return item.telegramChannel.toLowerCase();
  if (item.source) return item.source.toLowerCase();
  return 'general';
}

/**
 * Helper to extract timestamp in ms from NewsItem
 */
function getItemTimestamp(item: NewsItem): number {
  if (item._date && item._date > 0) return item._date;
  if (item.publishedAt) {
    const parsed = new Date(item.publishedAt).getTime();
    if (!isNaN(parsed) && parsed > 0) return parsed;
  }
  return Date.now();
}

/**
 * Mirrors a dispatched Telegram-channel brief to email so the operator receives the
 * same item in the inbox. Uses the existing SMTP/HTTP transport; failures are logged
 * but never block the Telegram send. The HTML dispatch is also valid email HTML
 * (<b>/<code>/<a href>), and we attach a tag-stripped plain-text fallback.
 */
async function mirrorDispatchToEmail(formattedText: string, subjectTitle: string): Promise<void> {
  const recipient = TELEGRAM_EMAIL_MIRROR;
  if (!recipient) return;
  if (transportMode() === 'none') {
    console.log(`[TG→Mail] Зеркало не отправлено (транспорт не настроен) → ${recipient}`);
    return;
  }
  const text = formattedText.replace(/<[^>]+>/g, '').trim();
  try {
    await sendMail({
      to: recipient,
      subject: `Aether Flow · ${subjectTitle.slice(0, 90)}`,
      text,
      html: formattedText,
    });
    console.log(`[TG→Mail] Диспетч отправлен на ${recipient}`);
  } catch (e: any) {
    console.warn(`[TG→Mail] Не удалось отправить зеркало на ${recipient}: ${e?.message || e}`);
  }
}

export async function processTelegramQueue(): Promise<void> {
  if (isProcessingQueue) return;
  isProcessingQueue = true;

  try {
    const now = Date.now();

    // 1. Clean and filter telegramQueue to ensure ONLY the newest items per channel are retained
    if (telegramQueue.length > 0) {
      // Filter out items older than 24 hours or older than what was already sent for that channel
      const freshQueue = telegramQueue.filter(q => {
        if (!q.item) return true;
        const item = q.item;
        const t = getItemTimestamp(item);
        if (now - t > 24 * 60 * 60 * 1000) return false;

        const ch = getChannelKey(item);
        const lastSent = channelLastSentMap.get(ch) || 0;
        // Keep only if item is newer than the last sent item for this channel
        return t > lastSent;
      });

      // Group by channel and keep only the newest item per channel
      const latestByChannel = new Map<string, typeof telegramQueue[0]>();
      for (const q of freshQueue) {
        if (!q.item) continue;
        const ch = getChannelKey(q.item);
        const t = getItemTimestamp(q.item);
        const existing = latestByChannel.get(ch);
        if (!existing || (existing.item && getItemTimestamp(existing.item) < t)) {
          latestByChannel.set(ch, q);
        }
      }

      // Re-populate telegramQueue with only the newest items per channel
      const dedupedItems = Array.from(latestByChannel.values());
      // Sort descending by publication date (newest first!)
      dedupedItems.sort((a, b) => {
        const tA = a.item ? getItemTimestamp(a.item) : 0;
        const tB = b.item ? getItemTimestamp(b.item) : 0;
        return tB - tA;
      });

      telegramQueue.length = 0;
      telegramQueue.push(...dedupedItems);
    }

    // 2. Gate: at most one dispatch per 5-minute slot
    if (lastTelegramDispatchTime > 0 && (now - lastTelegramDispatchTime) < DISPATCH_GATE_MS) {
      const waitSec = Math.ceil((DISPATCH_GATE_MS - (now - lastTelegramDispatchTime)) / 1000);
      console.log(`[TG Queue Worker] Очередь: ${telegramQueue.length} сигналов. До следующего слота ${waitSec} сек.`);
      return;
    }

    // 3. Take the newest queued item. If the fresh queue is empty, fall back to the best
    //    unsent item from the live corpus so the channel still posts on every 5-minute slot
    //    instead of going silent whenever a harvest brings nothing new.
    let queueItem = telegramQueue.shift();

    if (!queueItem) {
      const cutoff = now - 24 * 60 * 60 * 1000;
      const fallback = (globalNews as NewsItem[])
        .filter(n => !telegramSentCache.has(n.key) && getItemTimestamp(n) > cutoff)
        .sort((a, b) => {
          const s = (b.threatScore ?? 0) - (a.threatScore ?? 0);
          return s !== 0 ? s : getItemTimestamp(b) - getItemTimestamp(a);
        })[0];
      if (!fallback) {
        console.log('[TG Queue Worker] Очередь пуста и в корпусе нет неотправленных материалов — слот пропущен.');
        return;
      }
      console.log(`[TG Queue Worker] Очередь пуста — беру лучший неотправленный сигнал из корпуса: ${fallback.key}`);
      queueItem = { key: fallback.key, text: fallback.title, item: fallback } as typeof telegramQueue[0];
    }

    const item: NewsItem = queueItem.item || {
      key: queueItem.key,
      title: queueItem.text,
      summary: '',
      source: 'Aether Flow SAT',
      sourceUrl: 'https://aetherflow.int',
      tier: 'A',
      publishedAt: new Date().toISOString(),
      isTelegram: false,
      _date: now
    };

    const itemTime = getItemTimestamp(item);
    const channelKey = getChannelKey(item);

    // Record last dispatch timestamp & channel timestamp
    lastTelegramDispatchTime = now;
    channelLastSentMap.set(channelKey, itemTime);

    // Ensure title and summary are fully translated to Russian before sending
    let title = item.title;
    let summary = item.summary || '';

    const titleHasNoRussian = !/[а-яё]/i.test(title);
    const summaryHasNoRussian = summary && !/[а-яё]/i.test(summary);

    if (titleHasNoRussian || summaryHasNoRussian) {
      const toTranslate: string[] = [];
      if (titleHasNoRussian) toTranslate.push(title);
      if (summaryHasNoRussian) toTranslate.push(summary);

      try {
        const translated = await translateBatch(toTranslate);
        let tIdx = 0;
        if (titleHasNoRussian) {
          title = translated[tIdx] || title;
          tIdx++;
        }
        if (summaryHasNoRussian) {
          summary = translated[tIdx] || summary;
        }
      } catch (err) {
        console.error('[Telegram Queue Translate Error]', err);
      }
    }

    const translatedItem = {
      ...item,
      title,
      summary
    };

    // Real per-item metrics (same convention as /api/item-metrics: bounded 150-item
    // sample for corroboration lookups) — drives the dispatch TYPE tag, the EVIDENCE
    // section's source/corroboration counts, and (passed through) the 48h forecast.
    const metrics = computeThreatMetrics(translatedItem, globalNews.slice(0, 150));

    // Every dispatch carries its own 48-hour outlook, shown only when the evidence
    // earns it (see shouldForecast in src/utils/telegramFormatter.ts).
    const forecast = build48hForecast(translatedItem, globalNews, metrics);

    const dispatchStamp = formatMskStamp(new Date(now));
    const sourceDate = translatedItem.publishedAt ? new Date(translatedItem.publishedAt) : new Date(itemTime);
    const sourceStamp = isNaN(sourceDate.getTime()) ? dispatchStamp : formatMskStamp(sourceDate);

    const formattedText = formatAetherDispatch({
      title: translatedItem.title,
      summary: translatedItem.summary,
      source: translatedItem.source,
      tier: translatedItem.tier,
      sourceUrl: translatedItem.sourceUrl,
      region: translatedItem.region,
      threatScore: metrics.threatScore,
      corroborating: metrics.corroboratingCount,
      confidence: forecast.confidence,
      probability: forecast.probability,
      probabilityRange: forecast.probabilityRange,
      gaps: forecast.gaps,
      watchFor: forecast.watchFor,
      sourceStamp,
      dispatchStamp,
    });

    if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHANNEL_ID) {
      telegramSentCache.add(item.key);
      console.log(`[TG] Отправлено в канал (имитация 1 сообщ/5 мин): ${item.key} [Канал: ${channelKey}, Время: ${new Date(itemTime).toLocaleTimeString()}]`);
      console.log(`[TG] (Имитация) Текст:\n${formattedText}`);
      return;
    }

    // Render the dispatch as a titanium card image and send it via sendPhoto
    // instead of a plain text message. The text dispatch is still mirrored to
    // email (see mirrorDispatchToEmail below) for operators who want it inline.
    let cardBuffer: Buffer;
    try {
      cardBuffer = renderDispatchCard({
        title: translatedItem.title,
        summary: translatedItem.summary,
        source: translatedItem.source,
        tier: translatedItem.tier,
        region: translatedItem.region,
        sourceStamp,
        dispatchStamp,
        threatScore: metrics.threatScore,
        corroborating: metrics.corroboratingCount,
        confidence: forecast.confidence,
        probability: forecast.probability,
        probabilityRange: forecast.probabilityRange,
        sourceUrl: translatedItem.sourceUrl,
      });
    } catch (renderErr: any) {
      console.error('[TG] Не удалось отрендерить карточку, отправляю текстом:', renderErr?.message || renderErr);
      const sentFallback = await sendToTelegramChannel(formattedText);
      if (sentFallback) {
        telegramSentCache.add(item.key);
        await mirrorDispatchToEmail(formattedText, title);
      }
      return;
    }

    // Caption carries ONLY the clickable source link (Telegram auto-linkifies a
    // bare URL). The original article title/text is intentionally NOT duplicated
    // in the channel — per operator request the post carries just the link.
    const captionParts: string[] = [];
    if (translatedItem.sourceUrl) captionParts.push(translatedItem.sourceUrl);
    const sent = await sendPhotoToTelegramChannel(cardBuffer, captionParts.join('\n'));

    if (sent) {
      telegramSentCache.add(item.key);
      await mirrorDispatchToEmail(formattedText, title);
      console.log(`[TG] Успешно отправлено в канал (1 сообщ / 5 мин): ${item.key} [Канал: ${channelKey}, Время: ${new Date(itemTime).toLocaleTimeString()}]`);
    } else {
      // Do NOT mark failed deliveries as "sent": caching a failed item would
      // permanently silence the channel after the first error (e.g. bot not an
      // admin / wrong token) because every later fallback pick gets swallowed
      // too. Leave it uncached so the next 5-minute slot retries it, and the
      // real Telegram API error stays visible in systemStatus.telegram.
      console.log(`[TG] Отправка не удалась для ${item.key} — повтор через слот (не кэшируется).`);
    }
  } finally {
    isProcessingQueue = false;
  }
}
