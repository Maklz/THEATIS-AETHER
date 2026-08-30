import { NewsItem, AlertDigest } from '../../src/types';
import { globalNews } from '../state';
import { formatDate } from './scraper';
import { sendToTelegramChannel } from './telegram';
import { translateBatch } from './translation';
import { computeThreatMetrics, forecastTrajectory } from './scoring';

// Memory store for active alerts — starts empty; populated by runAutomatedAlertAnalysis
export const activeAlerts: AlertDigest[] = [];

// Calculate semantic similarity using token intersection Jaccard coefficient
export function getSemanticSimilarity(text1: string, text2: string): number {
  const getTokens = (str: string) => {
    return new Set(
      str
        .toLowerCase()
        .replace(/[.,\/#!$%\^&\*;:{}=\-_`~()?"']/g, '')
        .split(/\s+/)
        .filter(t => t.length > 3)
    );
  };
  const tokens1 = getTokens(text1);
  const tokens2 = getTokens(text2);
  if (tokens1.size === 0 || tokens2.size === 0) return 0;
  const intersection = new Set([...tokens1].filter(t => tokens2.has(t)));
  const union = new Set([...tokens1, ...tokens2]);
  return intersection.size / union.size;
}

// Generate deterministic coordinates for common geopolitical flashpoints
function getGeoCoordinates(text: string): { coords: string; region: string } | undefined {
  const lower = text.toLowerCase();
  if (lower.includes('запорож') || lower.includes('заэсу')) {
    return { coords: '47.5122° N, 34.5858° E', region: 'Запорожская АЭС' };
  }
  if (lower.includes('китай') || lower.includes('тайван') || lower.includes('килунг')) {
    return { coords: '25.1283° N, 121.7419° E', region: 'Тайваньский пролив' };
  }
  if (lower.includes('черное море') || lower.includes('крым') || lower.includes('севастополь')) {
    return { coords: '44.6167° N, 33.5250° E', region: 'Черноморский флот' };
  }
  if (lower.includes('балти') || lower.includes('эстон') || lower.includes('латви') || lower.includes('литв')) {
    return { coords: '59.4370° N, 24.7536° E', region: 'Прибалтийский регион' };
  }
  if (lower.includes('северное море') || lower.includes('кабель') || lower.includes('шельф')) {
    return { coords: '54.1204° N, 2.8911° E', region: 'Северное море (Шельф)' };
  }
  if (lower.includes('красное море') || lower.includes('хусит') || lower.includes('йемен')) {
    return { coords: '15.5527° N, 41.8083° E', region: 'Баб-эль-Мандебский пролив' };
  }
  return undefined;
}

// The alert's summary text. This used to append 3 fixed sentences ("classified as
// a high-significance incident...", "pattern analysis indicates deliberate
// intent...") to every single alert regardless of content — canned filler
// presented as analysis. Beyond being fabricated, it actively broke duplicate
// detection below: the same identical sentences got appended to every alert,
// so comparing a fresh candidate's raw title against an already-padded stored
// summary diluted the Jaccard similarity score under the 0.85 dedup threshold,
// letting the same story republish as "new" every cycle (5 identical alerts
// for one event). Using the real summary/title directly keeps the similarity
// check meaningful and doesn't claim an analysis that was never performed.
function generateAnalyticalSummary(item: NewsItem, threat: number, cascade: number): string {
  return item.summary || item.title;
}

// Run 5-minute analysis loop
export async function runAutomatedAlertAnalysis(): Promise<void> {
  console.log('[AlertEngine] Running 5-minute automated OSINT correlation analysis...');

  // Prune alerts older than 72h to avoid stale data accumulating
  const now = Date.now();
  for (let i = activeAlerts.length - 1; i >= 0; i--) {
    if (now - (activeAlerts[i].timestamp || 0) > 72 * 3600_000) activeAlerts.splice(i, 1);
  }

  // 1. Prefer Telegram-sourced news (highest signal density); fall back to all RSS news
  const tgNews = globalNews.filter(n => n.isTelegram);
  const sourceNews = tgNews.length > 0 ? tgNews : globalNews.filter(n => !n.isTelegram).slice(0, 60);
  if (sourceNews.length === 0) {
    console.log('[AlertEngine] No news in corpus yet — skipping this cycle.');
    return;
  }
  const usingTelegram = tgNews.length > 0;

  // 2. Select candidates that are not already published (Jaccard similarity <= 85%)
  const candidates: { item: NewsItem; maxSimilarity: number; duplicateAlert?: AlertDigest }[] = [];

  for (const item of sourceNews) {
    let maxSimilarity = 0;
    let duplicateAlert: AlertDigest | undefined;

    for (const alert of activeAlerts) {
      const similarity = getSemanticSimilarity(item.summary || item.title, alert.summary);
      if (similarity > maxSimilarity) {
        maxSimilarity = similarity;
        duplicateAlert = alert;
      }
    }

    candidates.push({ item, maxSimilarity, duplicateAlert });
  }

  // Filter out strict duplicates (similarity > 85%)
  // For duplicates, update the existing alert metrics
  const freshCandidates = candidates.filter(c => {
    if (c.maxSimilarity > 0.85 && c.duplicateAlert) {
      // Duplicate found! Update existing incident confidence/sources
      console.log(`[AlertEngine] Duplicate detected (similarity: ${(c.maxSimilarity * 100).toFixed(1)}%). Updating existing alert [${c.duplicateAlert.id}]...`);
      const alert = c.duplicateAlert;
      const oldSources = alert.sourceCount;
      alert.sourceCount += 1;
      
      alert.confidence = Math.min(99, Math.round(alert.confidence + 2));
      alert.probability = Math.min(99, Math.round(alert.probability + 1));
      
      // Check if substantial change occurred (dummy trigger for recalculation visual feedback)
      if (alert.sourceCount - oldSources >= 3) {
        alert.threatScore = Math.min(99, Math.round(alert.threatScore * 1.05));
      }
      return false;
    }
    return true;
  });

  if (freshCandidates.length === 0) {
    console.log(`[AlertEngine] All current ${usingTelegram ? 'Telegram' : 'RSS'} messages are duplicates or already published.`);
    return;
  }

  // 3. Score candidates with the transparent multi-factor model (server/services/scoring.ts).
  //    Corroboration is measured against the whole 24h corpus, not just alerts.
  const scoredCandidates = freshCandidates.map(c => {
    const m = computeThreatMetrics(c.item, globalNews);
    return {
      ...c,
      significanceScore: m.significance,
      threat: m.threatScore,
      cascade: m.cascadeEffect,
      probability: m.probability,
      confidence: m.confidence,
      scale: m.scaleScore,
      rationale: m.rationale,
    };
  });

  // Sort by significance score descending and take the top 1
  scoredCandidates.sort((a, b) => b.significanceScore - a.significanceScore);
  const winner = scoredCandidates[0];

  console.log(`[AlertEngine] Selected winning significant event: "${winner.item.title}" (Significance: ${winner.significanceScore.toFixed(1)})`);

  // 4. Generate 100-word analytical professional summary
  const summaryText = generateAnalyticalSummary(winner.item, winner.threat, winner.cascade);

  // 5. Build coordinates if available
  const geo = getGeoCoordinates(winner.item.title + ' ' + (winner.item.summary || ''));

  // 6. Create the alert object
  const newAlert: AlertDigest = {
    id: `alert_auto_${Date.now()}`,
    title: winner.item.title,
    summary: summaryText,
    publishedAt: formatDate(new Date()),
    threatScore: winner.threat,
    probability: winner.probability,
    cascadeEffect: winner.cascade,
    confidence: winner.confidence,
    scaleScore: winner.scale,
    // Count items from corpus that corroborate the winner (Jaccard > 25%).
    sourceCount: Math.max(1, globalNews.filter(o =>
      o.key !== winner.item.key &&
      getSemanticSimilarity(winner.item.title + ' ' + (winner.item.summary || ''), o.title + ' ' + (o.summary || '')) > 0.25
    ).length + 1),
    timestamp: Date.now(),
    coordinates: geo?.coords,
    region: geo?.region,
    source: winner.item.source,
    sourceUrl: (winner.item as any).sourceUrl || undefined
  };

  // Add to active alerts (limit to 10 max)
  activeAlerts.unshift(newAlert);
  if (activeAlerts.length > 10) {
    activeAlerts.pop();
  }

  console.log(`[AlertEngine] Successfully published new automated alert: [${newAlert.id}]`);

  // Forward THEATIS SATELLITE™ МОНИТОРИНГ alert to Telegram Channel
  await sendAlertToTelegram(newAlert).catch(err => {
    console.error('[AlertEngine] Error sending alert to Telegram:', err);
  });
}

function padRight(str: string, length: number): string {
  return str + ' '.repeat(Math.max(0, length - str.length));
}

function padLeft(str: string, length: number): string {
  return ' '.repeat(Math.max(0, length - str.length)) + str;
}

function makeProgressBar(value: number, totalBlocks: number = 10): string {
  const filled = Math.round((value / 100) * totalBlocks);
  const empty = totalBlocks - filled;
  return '█'.repeat(filled) + '░'.repeat(empty);
}

function generateMetricsTable(alert: AlertDigest): string {
  const progressThreat = makeProgressBar(alert.threatScore);
  const progressProb = makeProgressBar(alert.probability);
  const progressCascade = makeProgressBar(alert.cascadeEffect);
  const progressConf = makeProgressBar(alert.confidence);
  const progressScale = makeProgressBar(alert.scaleScore);

  const padLabel = (lbl: string, len: number = 17) => {
    return lbl + ' '.repeat(Math.max(0, len - lbl.length));
  };

  const padVal = (val: string, len: number = 5) => {
    return val + ' '.repeat(Math.max(0, len - val.length));
  };

  return `<b>ПОКАЗАТЕЛИ УГРОЗ</b>\n` +
    `<code>АКТУАЛЬНАЯ ОЦЕНКА</code>\n\n` +
    `<code>ПОКАЗАТЕЛЬ       ЗНАЧЕНИЕ</code>\n` +
    `<code>─────────────────────────────────</code>\n` +
    `<code>${padLabel('УРОВЕНЬ УГРОЗЫ')}${padVal(`${alert.threatScore}%`)}${progressThreat}</code>\n` +
    `<code>${padLabel('ВЕРОЯТНОСТЬ')}${padVal(`${alert.probability}%`)}${progressProb}</code>\n` +
    `<code>${padLabel('КАСКАДНЫЙ ЭФФЕКТ')}${padVal(`${alert.cascadeEffect}%`)}${progressCascade}</code>\n` +
    `<code>${padLabel('ДОСТОВЕРНОСТЬ')}${padVal(`${alert.confidence}%`)}${progressConf}</code>\n` +
    `<code>${padLabel('МАСШТАБ СОБЫТИЯ')}${padVal(`${alert.scaleScore}%`)}${progressScale}</code>\n` +
    `<code>${padLabel('ИСТОЧНИКИ')}${alert.sourceCount}</code>`;
}

export async function sendAlertToTelegram(alert: AlertDigest): Promise<boolean> {
  // The Telegram channel alert intentionally carries ONLY the source link
  // (plus Aether's own coordinates/region metadata) — the original article
  // title/summary is not duplicated in the channel (operator request).
  const link = alert.sourceUrl || alert.source || '';
  const alertText = `<b>THEATIS SATELLITE™ · МОНИТОРИНГ</b>\n\n` +
    (link ? `<a href="${link}">Открыть источник</a>\n\n` : '') +
    (alert.coordinates ? `• <b>Координаты:</b> ${alert.coordinates}\n` : '') +
    (alert.region ? `• <b>Регион:</b> ${alert.region}\n` : '');

  console.log(`[AlertEngine] Forwarding alert [${alert.id}] to Telegram channel as text only...`);
  return await sendToTelegramChannel(alertText);
}
