/**
 * Source Registry — PHASE 1 of the Intelligence Workstation refactor.
 *
 * Builds ONE unified catalogue of every existing THEATIS source (RSS feeds,
 * Telegram channels, Reddit subs, and the 4 API collectors) WITHOUT modifying
 * or removing any source. The original config arrays in `server/config.ts`
 * (`RSS_SOURCES`, `CONSTANT_CHANNELS`, `REDDIT_SUBS`) remain the source of
 * truth and are never mutated here.
 *
 * It also maintains a lightweight, in-memory Source Health store that the
 * harvest pipeline records into (see `recordSourceHealth`). Nothing here
 * changes the ingestion flow or the dedup contract — it only observes it.
 */

import {
  RSS_SOURCES,
  TECH_RSS_SOURCES,
  CONSTANT_CHANNELS,
  REDDIT_SUBS,
} from '../config';

export type SourceType =
  | 'NEWS'
  | 'RSS'
  | 'TELEGRAM'
  | 'REDDIT'
  | 'OSINT'
  | 'WEB'
  | 'OFFICIAL'
  | 'GOVERNMENT'
  | 'BUSINESS'
  | 'REGIONAL'
  | 'CYBER'
  | 'SOCIAL';

export type SourceStatus = 'LIVE' | 'DELAYED' | 'DEGRADED' | 'ERROR' | 'IDLE';

export interface SourceRecord {
  id: string;
  name: string;
  type: SourceType;
  url?: string;
  language: string;
  country: string;
  category: string;
  /** Manual baseline reliability 0-100 (PHASE 5 will evolve this to historical). */
  reliability: number;
  active: boolean;
  last_success: string | null;
  last_error: string | null;
  update_frequency: string;
  parser_type: string;
}

export interface SourceHealth {
  source_id: string;
  status: SourceStatus;
  last_success: string | null;
  last_error: string | null;
  items_last_fetch: number;
  items_hour: number;
  items_day: number;
  latency_ms: number | null;
  error_message: string | null;
}

// ── ID helpers (shared with the harvest pipeline so health keys line up) ──
export function rssSourceId(name: string): string {
  return 'rss:' + slug(name);
}
export function telegramSourceId(channel: string): string {
  return 'tg:' + channel.replace(/^@/, '');
}
export function redditSourceId(sub: string): string {
  return 'reddit:' + sub;
}

export function slug(s: string): string {
  return s
    .toLowerCase()
    .replace(/^@/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function reliabilityFromTier(tier: string): number {
  switch (tier) {
    case 'S':
    case 'S+':
      return 82;
    case 'A':
      return 72;
    case 'B':
      return 58;
    default:
      return 60;
  }
}

function inferCategory(text: string): string {
  const n = text.toLowerCase();
  if (/(cyber|security|hacker|malware|threat|infosec|nis|cert|zero|breach|dark\s*web)/.test(n))
    return 'CYBER';
  if (/(defen|military|war|army|naval|forces|weapon|conflict|osint|geoconfirmed)/.test(n))
    return 'MILITARY';
  if (/(econ|financ|bank|market|trade|oil|energy|gdp|fed|ecb|currency|bloomberg)/.test(n))
    return 'ECONOMY';
  if (/(diplom|foreign|affairs|policy|geopolit|international|world|global|nato|eu)/.test(n))
    return 'INTERNATIONAL';
  if (/(nuclear|arms|disaster|humanitarian|rights|aid)/.test(n)) return 'SECURITY';
  if (/(reddit|social|twitter|x\.?com)/.test(n)) return 'SOCIAL';
  return 'GENERAL';
}

// The 4 API collectors are defined per-file, not as a single config array,
// so we describe them here as registry metadata. Their health is recorded
// from within each collector's fetch path.
const COLLECTOR_SOURCES: SourceRecord[] = [
  {
    id: 'osint:nasa-firms',
    name: 'NASA FIRMS (thermal anomalies)',
    type: 'OSINT',
    url: 'https://firms.modaps.eosdis.nasa.gov',
    language: 'en',
    country: 'INT',
    category: 'DISASTER',
    reliability: 86,
    active: true,
    last_success: null,
    last_error: null,
    update_frequency: '10m',
    parser_type: 'collector-api',
  },
  {
    id: 'osint:acled',
    name: 'ACLED (conflict events)',
    type: 'OSINT',
    url: 'https://api.acled.com',
    language: 'en',
    country: 'INT',
    category: 'MILITARY',
    reliability: 88,
    active: true,
    last_success: null,
    last_error: null,
    update_frequency: '15m',
    parser_type: 'collector-api',
  },
  {
    id: 'osint:adsb',
    name: 'OpenSky ADS-B (recon flights)',
    type: 'OSINT',
    url: 'https://opensky-network.org',
    language: 'en',
    country: 'INT',
    category: 'MILITARY',
    reliability: 76,
    active: true,
    last_success: null,
    last_error: null,
    update_frequency: '2m',
    parser_type: 'collector-api',
  },
  {
    id: 'osint:feodo',
    name: 'Feodo Tracker C2 (abuse.ch)',
    type: 'CYBER',
    url: 'https://feodotracker.abuse.ch',
    language: 'en',
    country: 'INT',
    category: 'CYBER',
    reliability: 90,
    active: true,
    last_success: null,
    last_error: null,
    update_frequency: '5m',
    parser_type: 'collector-api',
  },
  {
    id: 'osint:threatfox',
    name: 'ThreatFox (abuse.ch IOC)',
    type: 'CYBER',
    url: 'https://threatfox.abuse.ch',
    language: 'en',
    country: 'INT',
    category: 'CYBER',
    reliability: 88,
    active: true,
    last_success: null,
    last_error: null,
    update_frequency: '10m',
    parser_type: 'collector-api',
  },
  {
    id: 'osint:malwarebazaar',
    name: 'MalwareBazaar (abuse.ch samples)',
    type: 'CYBER',
    url: 'https://bazaar.abuse.ch',
    language: 'en',
    country: 'INT',
    category: 'CYBER',
    reliability: 88,
    active: true,
    last_success: null,
    last_error: null,
    update_frequency: '10m',
    parser_type: 'collector-api',
  },
  {
    id: 'osint:otx',
    name: 'AlienVault OTX Pulses',
    type: 'CYBER',
    url: 'https://otx.alienvault.com',
    language: 'en',
    country: 'INT',
    category: 'CYBER',
    reliability: 84,
    active: true,
    last_success: null,
    last_error: null,
    update_frequency: '10m',
    parser_type: 'collector-api',
  },
  {
    id: 'osint:urlscan',
    name: 'urlscan.io Scans',
    type: 'CYBER',
    url: 'https://urlscan.io',
    language: 'en',
    country: 'INT',
    category: 'CYBER',
    reliability: 80,
    active: true,
    last_success: null,
    last_error: null,
    update_frequency: '10m',
    parser_type: 'collector-api',
  },
];

let registryCache: SourceRecord[] | null = null;

export function getSourceRegistry(): SourceRecord[] {
  if (registryCache) return registryCache;
  const recs: SourceRecord[] = [];

  for (const s of [...RSS_SOURCES, ...TECH_RSS_SOURCES]) {
    recs.push({
      id: rssSourceId(s.name),
      name: s.name,
      type: s.tier === 'X' ? 'SOCIAL' : 'RSS',
      url: s.url,
      language: 'en',
      country: 'INT',
      category: s.category || inferCategory(s.name),
      reliability: reliabilityFromTier(s.tier),
      active: true,
      last_success: null,
      last_error: null,
      update_frequency: '5m',
      parser_type: s.tier === 'X' ? 'twitter-api/nitter' : 'rss',
    });
  }

  for (const ch of CONSTANT_CHANNELS) {
    recs.push({
      id: telegramSourceId(ch),
      name: '@' + ch,
      type: 'TELEGRAM',
      url: 'https://t.me/' + ch,
      language: 'ru',
      country: 'RU',
      category: 'OSINT',
      reliability: 60,
      active: true,
      last_success: null,
      last_error: null,
      update_frequency: '5m',
      parser_type: 'telegram-html',
    });
  }

  for (const sub of REDDIT_SUBS) {
    recs.push({
      id: redditSourceId(sub),
      name: 'r/' + sub,
      type: 'REDDIT',
      url: 'https://reddit.com/r/' + sub,
      language: 'en',
      country: 'INT',
      category: inferCategory(sub),
      reliability: 50,
      active: true,
      last_success: null,
      last_error: null,
      update_frequency: '5m',
      parser_type: 'reddit',
    });
  }

  recs.push(...COLLECTOR_SOURCES);
  registryCache = recs;
  return recs;
}

export function getSourceById(id: string): SourceRecord | undefined {
  return getSourceRegistry().find((s) => s.id === id);
}

// ── Source Health store ────────────────────────────────────────────────────
interface HealthInternal {
  status: SourceStatus;
  last_success: string | null;
  last_error: string | null;
  error_message: string | null;
  items_total: number;
  last_items: number;
  timestamps: number[];
  latencies: number[];
}

const healthMap = new Map<string, HealthInternal>();

/**
 * Record the outcome of a single source fetch. Safe to call anywhere — never
 * throws, so it can be sprinkled into the harvest pipeline without risk.
 */
export function recordSourceHealth(
  id: string,
  ok: boolean,
  items: number,
  latencyMs: number | null,
  errorMsg: string | null,
): void {
  try {
    let h = healthMap.get(id);
    if (!h) {
      h = {
        status: 'IDLE',
        last_success: null,
        last_error: null,
        error_message: null,
        items_total: 0,
        last_items: 0,
        timestamps: [],
        latencies: [],
      };
    }
    const now = Date.now();
    if (ok) {
      h.status = 'LIVE';
      h.last_success = new Date(now).toISOString();
      h.last_error = null;
      h.error_message = null;
      h.items_total += items;
      h.last_items = items;
      h.timestamps.push(now);
      if (h.timestamps.length > 500) h.timestamps.shift();
      if (latencyMs != null) {
        h.latencies.push(latencyMs);
        if (h.latencies.length > 20) h.latencies.shift();
      }
    } else {
      h.status = 'ERROR';
      h.last_error = new Date(now).toISOString();
      h.error_message = errorMsg;
    }
    healthMap.set(id, h);
  } catch {
    /* never break the pipeline */
  }
}

export function getSourceHealth(id: string): SourceHealth {
  const h = healthMap.get(id);
  const now = Date.now();
  if (!h) {
    return {
      source_id: id,
      status: 'IDLE',
      last_success: null,
      last_error: null,
      items_last_fetch: 0,
      items_hour: 0,
      items_day: 0,
      latency_ms: null,
      error_message: null,
    };
  }
  const hour = h.timestamps.filter((t) => now - t <= 3_600_000).length;
  const day = h.timestamps.filter((t) => now - t <= 86_400_000).length;
  const lat = h.latencies.length
    ? Math.round(h.latencies.reduce((a, b) => a + b, 0) / h.latencies.length)
    : null;
  return {
    source_id: id,
    status: h.status,
    last_success: h.last_success,
    last_error: h.last_error,
    items_last_fetch: h.last_items,
    items_hour: hour,
    items_day: day,
    latency_ms: lat,
    error_message: h.error_message,
  };
}

export function getAllSourceHealth(): SourceHealth[] {
  return getSourceRegistry().map((s) => getSourceHealth(s.id));
}
