import { NewsItem } from '../../state';
import { proxyManager } from '../proxyManager';

/**
 * Open / free Threat-Intelligence collectors, modelled on the existing
 * abuse.ch / OSINT collectors already in this folder.
 *
 * Each collector turns a real upstream feed into NewsItem-shaped objects so
 * they flow through the same pipeline as RSS/Telegram: the unified feed,
 * Timeline, Probabilities, Source Registry (health) and the Telegram channel.
 * This mirrors how aggregation platforms (MISP / OpenCTI) normalise every
 * source into one observable corpus — here the normalised shape is NewsItem.
 *
 * Honesty rules (same as the rest of the codebase):
 *  - On failure or missing credentials we return [] — never fabricated IOCs.
 *  - abuse.ch feeds (ThreatFox, MalwareBazaar) REQUIRE a free API key
 *    (ABUSECH_API_KEY) sent as the `Auth-Key` header; skipped when absent.
 *  - OTX and urlscan need a free key; they are skipped when absent.
 */

import { ABUSECH_API_KEY } from '../../config';

const REFRESH_MS = 10 * 60 * 1000; // be polite to upstreams

function ttlCache<T>(fn: () => Promise<T[]>, ms = REFRESH_MS) {
  let cache: T[] = [];
  let fetchedAt = 0;
  let inFlight: Promise<T[]> | null = null;
  return async (): Promise<T[]> => {
    const stale = Date.now() - fetchedAt > ms;
    if (stale && !inFlight) {
      inFlight = fn()
        .then((r) => { cache = r; fetchedAt = Date.now(); return r; })
        .finally(() => { inFlight = null; });
    }
    if (cache.length === 0 && inFlight) return inFlight;
    return cache;
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// ThreatFox — abuse.ch. POST get_iocs, needs `Auth-Key` header (ABUSECH_API_KEY).
// ─────────────────────────────────────────────────────────────────────────────
class ThreatFoxCollector {
  private apiKey = ABUSECH_API_KEY;

  private get = ttlCache<NewsItem>(async () => {
    if (!this.apiKey) {
      console.warn('[ThreatFox] ABUSECH_API_KEY not set — skipping (no data emitted).');
      return [];
    }
    try {
      const res = await proxyManager.fetchWithFallback('https://threatfox-api.abuse.ch/api/v1/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Auth-Key': this.apiKey },
        body: JSON.stringify({ query: 'get_iocs', days: 1 }),
      });
      if (!res.ok) { console.warn(`[ThreatFox] HTTP ${res.status} — skip`); return []; }
      const data: any = await res.json();
      if (data?.query_status !== 'ok' || !Array.isArray(data.data)) return [];
      return data.data.slice(0, 40).map((e: any): NewsItem => {
        const conf = Number(e.confidence_level) || 0;
        const ioc = e.ioc || '';
        const iocType = e.ioc_type || 'ioc';
        const malware = e.malware_printable || e.malware || 'Unknown';
        const tags = Array.isArray(e.tags) ? e.tags.join(', ') : '';
        return {
          key: `threatfox_${e.id || ioc}`,
          title: `[ThreatFox] ${malware} — ${iocType} ${ioc}`,
          summary:
            `Вредоносная активность: ${malware} (${e.threat_type || 'N/A'}). ` +
            `Индикатор: ${iocType} ${ioc}. Уверенность: ${conf}%. ${tags ? 'Теги: ' + tags + '.' : ''}`,
          source: 'ThreatFox (abuse.ch)',
          sourceUrl: `https://threatfox.abuse.ch/ioc/${e.id}/`,
          tier: conf >= 90 ? 'A' : 'B',
          publishedAt: e.first_seen_utc || new Date().toISOString(),
          isTelegram: false,
          region: undefined,
          threatScore: Math.min(9.5, conf / 10),
          category: 'CYBER',
          _date: e.first_seen_utc ? Date.parse(e.first_seen_utc) : Date.now(),
        };
      });
    } catch (err: any) {
      console.warn('[ThreatFox] fetch failed — skip:', err?.message || err);
      return [];
    }
  });

  public getItems(): Promise<NewsItem[]> { return this.get(); }
}
export const threatFoxCollector = new ThreatFoxCollector();

// ─────────────────────────────────────────────────────────────────────────────
// MalwareBazaar — abuse.ch. POST get_recent, needs `Auth-Key` header (ABUSECH_API_KEY).
// ─────────────────────────────────────────────────────────────────────────────
class MalwareBazaarCollector {
  private apiKey = ABUSECH_API_KEY;

  private get = ttlCache<NewsItem>(async () => {
    if (!this.apiKey) {
      console.warn('[MalwareBazaar] ABUSECH_API_KEY not set — skipping (no data emitted).');
      return [];
    }
    try {
      const res = await proxyManager.fetchWithFallback('https://mb-api.abuse.ch/api/v1/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Auth-Key': this.apiKey },
        body: JSON.stringify({ query: 'get_recent', selector: 'time' }),
      });
      if (!res.ok) { console.warn(`[MalwareBazaar] HTTP ${res.status} — skip`); return []; }
      const data: any = await res.json();
      if (data?.query_status !== 'ok' || !Array.isArray(data.data)) return [];
      return data.data.slice(0, 40).map((e: any): NewsItem => {
        const sha = e.sha256_hash || '';
        const name = e.malware_printable || e.threat_name || 'Sample';
        const file = e.file_name || 'unknown';
        const ftype = e.file_type_guess || '';
        const tags = Array.isArray(e.tags) ? e.tags.join(', ') : '';
        return {
          key: `mbbazaar_${sha || file}`,
          title: `[MalwareBazaar] ${name}: ${file}${ftype ? ' (' + ftype + ')' : ''}`,
          summary:
            `Новый образец вредоноса: ${name}. Тип файла: ${ftype || 'N/A'}. ` +
            `Автор публикации: ${e.reporter || 'N/A'}. ${tags ? 'Теги: ' + tags + '.' : ''}` +
            (sha ? ` SHA256: ${sha}.` : ''),
          source: 'MalwareBazaar (abuse.ch)',
          sourceUrl: `https://bazaar.abuse.ch/sample/${sha}/`,
          tier: 'B',
          publishedAt: e.first_seen || new Date().toISOString(),
          isTelegram: false,
          region: undefined,
          threatScore: 6.5,
          category: 'CYBER',
          _date: e.first_seen ? Date.parse(e.first_seen) : Date.now(),
        };
      });
    } catch (err: any) {
      console.warn('[MalwareBazaar] fetch failed — skip:', err?.message || err);
      return [];
    }
  });

  public getItems(): Promise<NewsItem[]> { return this.get(); }
}
export const malwareBazaarCollector = new MalwareBazaarCollector();

// ─────────────────────────────────────────────────────────────────────────────
// AlienVault OTX — GET subscribed pulses. Needs a FREE OTX_API_KEY.
// ─────────────────────────────────────────────────────────────────────────────
class OtxCollector {
  private apiKey = process.env.OTX_API_KEY;

  private get = ttlCache<NewsItem>(async () => {
    if (!this.apiKey) {
      console.warn('[OTX] OTX_API_KEY not set — skipping (no data emitted).');
      return [];
    }
    try {
      const res = await proxyManager.fetchWithFallback(
        'https://otx.alienvault.com/api/v1/pulses/subscribed/?limit=20',
        { headers: { 'X-OTX-API-KEY': this.apiKey } },
      );
      if (!res.ok) { console.warn(`[OTX] HTTP ${res.status} — skip`); return []; }
      const data: any = await res.json();
      const pulses: any[] = Array.isArray(data?.results) ? data.results : [];
      return pulses.slice(0, 25).map((p: any): NewsItem => {
        const id = p.id || p.indicator || p.name;
        const desc = (p.description || '').replace(/<[^>]*>/g, '').slice(0, 400);
        const indicators = Array.isArray(p.indicators) ? p.indicators.length : (p.indicator_count || 0);
        return {
          key: `otx_${id}`,
          title: `[OTX] ${p.name || 'Pulse'}`,
          summary:
            `Автор: ${p.author_name || 'N/A'}. ${desc}` +
            (indicators ? ` Индикаторов: ${indicators}.` : ''),
          source: 'AlienVault OTX',
          sourceUrl: `https://otx.alienvault.com/pulse/${id}/`,
          tier: 'A',
          publishedAt: p.created || new Date().toISOString(),
          isTelegram: false,
          region: undefined,
          threatScore: 6.0,
          category: 'CYBER',
          _date: p.created ? Date.parse(p.created) : Date.now(),
        };
      });
    } catch (err: any) {
      console.warn('[OTX] fetch failed — skip:', err?.message || err);
      return [];
    }
  });

  public getItems(): Promise<NewsItem[]> { return this.get(); }
}
export const otxCollector = new OtxCollector();

// ─────────────────────────────────────────────────────────────────────────────
// urlscan.io — recent scans. Needs a FREE URLSCAN_API_KEY; skipped if absent.
// ─────────────────────────────────────────────────────────────────────────────
class UrlscanCollector {
  private apiKey = process.env.URLSCAN_API_KEY;

  private get = ttlCache<NewsItem>(async () => {
    if (!this.apiKey) {
      console.warn('[urlscan] URLSCAN_API_KEY not set — skipping (no data emitted).');
      return [];
    }
    try {
      const q = encodeURIComponent('(task.method:GET) AND NOT is_phishing:false');
      const res = await proxyManager.fetchWithFallback(
        `https://urlscan.io/api/v1/search/?q=${q}&size=20`,
        { headers: { 'API-Key': this.apiKey } },
      );
      if (!res.ok) { console.warn(`[urlscan] HTTP ${res.status} — skip`); return []; }
      const data: any = await res.json();
      const results: any[] = Array.isArray(data?.results) ? data.results : [];
      return results.slice(0, 20).map((r: any): NewsItem => {
        const task = r.task || {};
        const id = r._id || task.url;
        return {
          key: `urlscan_${id}`,
          title: `[urlscan] Скан: ${task.url || 'unknown'}`,
          summary:
            `Домен: ${task.domain || 'N/A'}. ` +
            (r.verdicts?.overall?.malicious ? 'Помечен как вредоносный. ' : '') +
            `Результат сканирования доступен по ссылке.`,
          source: 'urlscan.io',
          sourceUrl: `https://urlscan.io/result/${id}/`,
          tier: 'B',
          publishedAt: r.task?.time ? new Date(r.task.time).toISOString() : new Date().toISOString(),
          isTelegram: false,
          region: undefined,
          threatScore: r.verdicts?.overall?.malicious ? 7.0 : 4.5,
          category: 'CYBER',
          _date: r.task?.time ? Date.parse(r.task.time) : Date.now(),
        };
      });
    } catch (err: any) {
      console.warn('[urlscan] fetch failed — skip:', err?.message || err);
      return [];
    }
  });

  public getItems(): Promise<NewsItem[]> { return this.get(); }
}
export const urlscanCollector = new UrlscanCollector();
