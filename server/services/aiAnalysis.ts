import { GoogleGenAI } from '@google/genai';
import { GEMINI_API_KEY, GEMINI_MODEL } from '../config';
import { NewsItem, AlertDigest } from '../../src/types';
import { computeThreatMetrics, forecastTrajectory } from './scoring';

/**
 * Real AI analytical synthesis (Gemini) with a deterministic, context-aware fallback.
 *
 * Previously the "AI agents" endpoint returned fully canned strings with a fake
 * 98.9% confidence. This module attempts a genuine Gemini call grounded in the
 * current live intelligence corpus, and only falls back to a (clearly labelled,
 * data-derived) deterministic report when no API key is configured or the call fails.
 */

let client: GoogleGenAI | null = null;
function getClient(): GoogleGenAI | null {
  if (!GEMINI_API_KEY) return null;
  if (!client) {
    try {
      client = new GoogleGenAI({ apiKey: GEMINI_API_KEY });
    } catch (e) {
      console.warn('[aiAnalysis] Failed to init Gemini client:', e);
      return null;
    }
  }
  return client;
}

// Simple sliding-window rate limiter: max 10 Gemini calls per 60 seconds.
const GEMINI_WINDOW_MS = 60_000;
const GEMINI_MAX_CALLS = 10;
const _callTs: number[] = [];
let _geminiQueue: Promise<any> = Promise.resolve();

function canCallGemini(): boolean {
  const now = Date.now();
  while (_callTs.length && _callTs[0] < now - GEMINI_WINDOW_MS) _callTs.shift();
  return _callTs.length < GEMINI_MAX_CALLS;
}

function recordGeminiCall(): void {
  _callTs.push(Date.now());
}

// Serialize all Gemini calls through a single queue (no concurrent calls).
function enqueueGemini<T>(fn: () => Promise<T>): Promise<T> {
  const next = _geminiQueue.then(() => {
    if (!canCallGemini()) {
      throw new Error('Gemini rate limit: too many calls in the last 60 s');
    }
    recordGeminiCall();
    return fn();
  });
  _geminiQueue = next.catch(() => {}); // keep queue alive on errors
  return next;
}

function topHeadlines(news: NewsItem[], n = 12): NewsItem[] {
  return [...news]
    .map(i => ({ i, s: computeThreatMetrics(i, news).significance }))
    .sort((a, b) => b.s - a.s)
    .slice(0, n)
    .map(x => x.i);
}

/** Build a compact, grounded context block for the model. */
function buildContextBlock(news: NewsItem[], alerts: AlertDigest[]): string {
  const heads = topHeadlines(news, 12).map((i, idx) =>
    `${idx + 1}. [${i.tier}] ${i.source}: ${i.title}`
  ).join('\n');
  const alertLines = alerts.slice(0, 4).map(a =>
    `- ${a.title} (угроза ${a.threatScore}%, вероятность ${a.probability}%, регион ${a.region || 'н/д'})`
  ).join('\n');
  const fc = forecastTrajectory(news);
  return `АКТУАЛЬНЫЕ ЗАГОЛОВКИ (ранжированы по значимости):\n${heads || 'нет данных'}\n\nАКТИВНЫЕ ИНЦИДЕНТЫ:\n${alertLines || 'нет'}\n\nТРАЕКТОРИЯ ФОНА: ${fc.horizonText} (окно: ${fc.sampleSize} событий).`;
}

/**
 * Generate a short executive summary for the daily briefing. Returns null when
 * AI is unavailable (caller keeps the deterministic briefing only).
 */
export async function generateExecutiveSummary(news: NewsItem[], alerts: AlertDigest[]): Promise<string | null> {
  const ai = getClient();
  if (!ai || news.length === 0) return null;

  const context = buildContextBlock(news, alerts);
  const prompt = `Ты — старший аналитик разведывательной платформы. На основе контекста ниже напиши executive summary на 4–6 предложений: ` +
    `главные угрозы дня, региональные акценты и прогноз. Только факты из контекста, без выдуманной статистики.\n\n${context}`;

  try {
    const response = await enqueueGemini(() => ai.models.generateContent({ model: GEMINI_MODEL, contents: prompt }));
    const text = (response.text || '').trim();
    return text.length > 40 ? text : null;
  } catch (err: any) {
    console.warn('[aiAnalysis] Gemini executive summary failed:', err?.message || err);
    return null;
  }
}
