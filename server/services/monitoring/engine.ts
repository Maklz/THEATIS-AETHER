// THEATIS Intelligence Monitoring — analysis engine (core).
// Sensory layer over the existing corpus: matches normalized NewsItems
// against persistent monitor queries and produces structured signals that
// reference the original item by item_key. Reuses computeThreatMetrics so the
// Monitor layer stays explainable and consistent with the rest of THEATIS.
// Pipeline (driven by node-cron in server.ts, never synchronously in request):
//   MATCH -> DEDUP/CLUSTER -> ENRICH -> BASELINE -> ANOMALY -> NARRATIVE
import { NewsItem, globalNews } from '../../state';
import { computeThreatMetrics } from '../../services/scoring';
import { getSourceRegistry, SourceRecord } from '../../sources/registry';
import { monitoringDb, jsonParse } from '../../db/monitoringdb';

function norm(t: string): string {
  return (t || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function titleClusterKey(title: string): string {
  const words = norm(title).split(' ').filter(Boolean).slice(0, 12).join(' ');
  return words || norm(title).slice(0, 80);
}

const COUNTRY_KEYWORDS: { re: RegExp; code: string; label: string }[] = [
  { re: /\b(россия|russia|российск|moscow|россии|русск|putin|путин)\b/i, code: 'RU', label: 'Россия' },
  { re: /\b(украин|ukraine|ukrainian|kyiv|kiev|kharkiv|donetsk|зеленск|zelensky)\b/i, code: 'UA', label: 'Украина' },
  { re: /\b(сша|usa|united states|washington|pentagon|байден|biden|america)\b/i, code: 'US', label: 'США' },
  { re: /\b(еуро|eu|european union|брюссель|brussels|nato|нато|germany|герман|france|франц|uk|британ|london)\b/i, code: 'EU', label: 'Европа' },
  { re: /\b(китай|china|chinese|beijing|пекин|taiwan|тайван|xi jinping|синьцзян)\b/i, code: 'CN', label: 'Китай' },
  { re: /\b(израил|israel|gaza|gaz|iran|iranian|tehran|hezbollah|хезболла|lebanon|ливан)\b/i, code: 'ME', label: 'Ближний Восток' },
  { re: /\b(индия|india|new delhi)\b/i, code: 'IN', label: 'Индия' },
  { re: /\b(япон|japan|tokyo)\b/i, code: 'JP', label: 'Япония' },
  { re: /\b(коре|korea|seoul|pyongyang|пхеньян)\b/i, code: 'KP', label: 'Корейский п-ов' },
  { re: /\b(турц|turkey|ankara|erdogan)\b/i, code: 'TR', label: 'Турция' },
  { re: /\b(беларусь|belarus|minsk)\b/i, code: 'BY', label: 'Беларусь' },
  { re: /\b(грузия|georgia|tbilisi)\b/i, code: 'GE', label: 'Грузия' },
  { re: /\b(казахстан|kazakhstan|astana)\b/i, code: 'KZ', label: 'Казахстан' },
  { re: /\b(сирия|syria|damascus)\b/i, code: 'SY', label: 'Сирия' },
  { re: /\b(black sea|чёрное море|черное море)\b/i, code: 'BS', label: 'Чёрное море' },
  { re: /\b(baltic|балти|estonia|латви|литв)\b/i, code: 'BA', label: 'Балтика' },
];

function detectCountries(text: string): string[] {
  const out = new Set<string>();
  for (const c of COUNTRY_KEYWORDS) if (c.re.test(text)) out.add(c.code);
  return [...out];
}

function detectLanguage(text: string): string {
  if (/[а-яё]/i.test(text)) return 'ru';
  if (/[一-鿿]/.test(text)) return 'zh';
  if (/\b(укр|україн)/i.test(text)) return 'uk';
  if (/[äöüß]/i.test(text)) return 'de';
  return 'en';
}

const POS_WORDS = /(рост|усил|улучш|успех|стабил|договор|соглаш|прогресс|support|growth|gain|stable|agreement|success|improve|win|cooperat)/i;
const NEG_WORDS = /(войн|удар|атак|обстрел|санкц|кризис|угроз|эскалац|взрыв|смерт|потер|упал|сниз|ракет|strike|attack|war|missile|threat|sanction|crisis|escalat|explosion|death|loss|down|fall|breach|hack)/i;
function detectSentiment(text: string): 'POSITIVE' | 'NEUTRAL' | 'NEGATIVE' {
  const pos = (text.match(POS_WORDS) || []).length;
  const neg = (text.match(NEG_WORDS) || []).length;
  if (neg > pos) return 'NEGATIVE';
  if (pos > neg) return 'POSITIVE';
  return 'NEUTRAL';
}

let _registryMap: Map<string, SourceRecord> | null = null;
function registryMap(): Map<string, SourceRecord> {
  if (_registryMap) return _registryMap;
  const m = new Map<string, SourceRecord>();
  for (const r of getSourceRegistry()) m.set(r.name.toLowerCase(), r);
  _registryMap = m;
  return m;
}

function itemSourceClass(item: NewsItem): { cls: any; rec: SourceRecord | undefined; country: string } {
  const rec = registryMap().get((item.source || '').toLowerCase());
  if (rec) return { cls: rec.type, rec, country: rec.country };
  if (item.isTelegram) return { cls: 'TELEGRAM', rec: undefined, country: 'RU' };
  if (item.tier === 'X') return { cls: 'SOCIAL', rec: undefined, country: 'INT' };
  if (item.tier === 'Reddit') return { cls: 'REDDIT', rec: undefined, country: 'INT' };
  return { cls: 'NEWS', rec: undefined, country: 'INT' };
}

const SIG_RANK: Record<string, number> = { LOW: 0, MEDIUM: 1, HIGH: 2, CRITICAL: 3 };
function sigLevel(score: number): 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' {
  if (score >= 80) return 'CRITICAL';
  if (score >= 60) return 'HIGH';
  if (score >= 35) return 'MEDIUM';
  return 'LOW';
}

function termsHit(text: string, terms: string[]): string[] {
  const hit: string[] = [];
  for (const t of terms) {
    const tt = norm(t);
    if (tt && text.includes(tt)) hit.push(t);
  }
  return hit;
}

function matchMonitor(item: NewsItem, m: any): { ok: boolean; matched: string[] } {
  const q = m.query || {};
  const text = norm(`${item.title} ${item.summary || ''} ${item.source || ''}`);
  const what = [...(q.keywords || []), ...(q.entities || []), ...(q.topics || [])];
  const and = q.additionalTerms || [];
  const not = q.excludedKeywords || [];

  if (not.length && termsHit(text, not).length) return { ok: false, matched: [] };

  let matched: string[] = [];
  if (what.length) {
    matched = termsHit(text, what);
    if (matched.length === 0) return { ok: false, matched: [] };
  }
  if (and.length) {
    const andHit = termsHit(text, and);
    if (andHit.length < and.length) return { ok: false, matched: [] };
    matched = [...matched, ...andHit];
  }

  const sources: string[] = q.sources || [];
  if (sources.length) {
    const { cls, rec } = itemSourceClass(item);
    const okSrc =
      sources.includes(cls) ||
      (rec && (sources.includes(rec.type) || (rec.category && sources.includes(rec.category as any))));
    if (!okSrc) return { ok: false, matched };
  }

  const langs: string[] = q.languages || [];
  if (langs.length && !langs.includes('All') && !langs.includes('ALL')) {
    const lang = detectLanguage(text);
    if (!langs.includes(lang)) return { ok: false, matched };
  }

  const countries: string[] = q.countries || [];
  const regions: string[] = q.regions || [];
  if (countries.length || regions.length) {
    const detected = detectCountries(text);
    const itemReg = (item.region || '').toUpperCase();
    const geoOk =
      detected.some((c) => countries.includes(c) || regions.includes(c)) ||
      regions.some((r) => itemReg.includes(r.toUpperCase())) ||
      countries.some((c) => itemReg.includes(c));
    if (!geoOk) return { ok: false, matched };
  }

  return { ok: true, matched };
}

export class MonitoringEngine {
  private seen = new Set<string>();
  private lastScanAt = 0;

  scan(): { processed: number; matched: number } {
    const monitors = monitoringDb.listMonitors().filter((m) => m.status === 'ACTIVE');
    if (monitors.length === 0) return { processed: 0, matched: 0 };
    const corpus = [...globalNews].sort((a, b) => (b._date || 0) - (a._date || 0)).slice(0, 2000);
    let processed = 0;
    let matched = 0;
    for (const item of globalNews) {
      const key = item.key;
      if (!key) continue;
      for (const m of monitors) {
        const pk = `${key}:${m.id}`;
        if (this.seen.has(pk)) continue;
        this.seen.add(pk);
        processed++;
        const { ok, matched: terms } = matchMonitor(item, m);
        if (!ok) continue;
        matched++;
        this.ingestSignal(item, m, terms, corpus);
      }
    }
    this.lastScanAt = Date.now();
    if (matched > 0) this.recompute();
    return { processed, matched };
  }

  private ingestSignal(item: NewsItem, m: any, matchedTerms: string[], corpus: NewsItem[]): void {
    const text = `${item.title} ${item.summary || ''}`;
    const metrics = computeThreatMetrics(item, corpus);
    const significance = Math.round(metrics.significance);
    const significanceLevel = sigLevel(significance);
    const confidence = Math.round(metrics.confidence);
    const sentiment = detectSentiment(text);
    const countries = detectCountries(text);
    const { cls, rec, country } = itemSourceClass(item);
    const sourceQuality = rec
      ? rec.reliability
      : ({ S: 80, 'S+': 85, A: 70, B: 55, X: 55, Reddit: 45 } as any)[item.tier] || 55;
    const language = detectLanguage(text);
    const entities = [...new Set([...matchedTerms, ...this.extractEntities(text)])].slice(0, 12);
    const topics = (m.query?.topics || []).filter((t: string) => norm(text).includes(norm(t)));
    const clusterKey = titleClusterKey(item.title);
    const date = item._date || Date.now();
    const publishedAt = item.publishedAt || new Date(date).toISOString();
    const ts = new Date().toISOString();

    const canonical = this.findCanonical(m.id, clusterKey);
    if (canonical && canonical.source !== item.source) {
      monitoringDb.attachToCluster(m.id, item.key, canonical.clusterId || canonical.id, canonical.source);
      monitoringDb.touchMonitor(m.id);
      return;
    }

    const sig = {
      id: `sig_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      monitorId: m.id,
      itemKey: item.key,
      title: item.title,
      summary: item.summary || '',
      source: item.source,
      sourceUrl: item.sourceUrl,
      sourceType: cls,
      tier: item.tier || 'B',
      publishedAt,
      date,
      isTelegram: !!item.isTelegram,
      language,
      countries,
      region: item.region || country || null,
      entities,
      topics,
      sentiment,
      significance,
      significanceLevel,
      confidence,
      sourceQuality,
      independentConfirmations: 1,
      totalMentions: 1,
      clusterId: canonical?.clusterId || `cl_${m.id}_${clusterKey}`,
      isCanonical: true,
      matchedTerms,
      firstSeen: ts,
      lastSeen: ts,
    };
    monitoringDb.upsertSignal(sig);
    monitoringDb.touchMonitor(m.id);
    monitoringDb.upsertSourceProfile({
      sourceId: item.source || cls,
      sourceName: item.source,
      sourceType: cls,
      country,
      language,
      quality: sourceQuality,
      historicalReliability: sourceQuality,
      deltaArticles: 1,
      deltaEvents: 1,
    });
  }

  private findCanonical(monitorId: string, clusterKey: string): any | null {
    const inst: any = monitoringDb as any;
    const db = inst.getDb ? inst.getDb() : null;
    if (!db) return null;
    const rows = db
      .prepare('SELECT id, cluster_id, source FROM monitor_signals WHERE monitor_id = ? AND cluster_id = ? LIMIT 5')
      .all(monitorId, `cl_${monitorId}_${clusterKey}`) as any[];
    return rows && rows.length ? { id: rows[0].id, clusterId: rows[0].cluster_id, source: rows[0].source } : null;
  }

  private extractEntities(text: string): string[] {
    const out = new Set<string>();
    const caps = text.match(/[A-ZА-Я][A-ZА-Яa-zа-я]+(?:\s[A-ZА-Я][A-ZА-Яa-zа-я]+){0,2}/g) || [];
    for (const c of caps) if (c.length > 3 && !/^(THE|AND|FOR|WITH|FROM|THIS|THAT)$/i.test(c)) out.add(c.trim());
    return [...out].slice(0, 8);
  }

  recompute(monitorId?: string): void {
    const monitors = monitorId
      ? monitoringDb.listMonitors().filter((m) => m.id === monitorId)
      : monitoringDb.listMonitors();
    for (const m of monitors) this.recomputeMonitor(m.id);
  }

  private recomputeMonitor(monitorId: string): void {
    const inst: any = monitoringDb as any;
    const db = inst.getDb ? inst.getDb() : null;
    if (!db) return;
    const signals = db.prepare('SELECT * FROM monitor_signals WHERE monitor_id = ?').all(monitorId) as any[];
    if (signals.length === 0) return;

    const byCluster = new Map<string, Set<string>>();
    for (const s of signals) {
      const cid = s.cluster_id || s.id;
      if (!byCluster.has(cid)) byCluster.set(cid, new Set());
      byCluster.get(cid)!.add(s.source);
    }
    const independent = new Map<string, number>();
    for (const [cid, set] of byCluster) independent.set(cid, set.size);
    for (const s of signals) {
      const cid = s.cluster_id || s.id;
      const ind = independent.get(cid) || 1;
      db.prepare('UPDATE monitor_signals SET independent_confirmations = ? WHERE id = ?').run(ind, s.id);
    }

    for (const win of [7, 30]) {
      const buckets = this.dailyBuckets(signals, win);
      const vals = [...buckets.values()].sort((a, b) => a - b);
      const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
      const median = vals.length ? vals[Math.floor(vals.length / 2)] : 0;
      const variance = vals.length ? vals.reduce((a, b) => a + (b - avg) ** 2, 0) / vals.length : 0;
      const std = Math.sqrt(variance);
      const peak = vals.length ? Math.max(...vals) : 0;
      const low = vals.length ? Math.min(...vals) : 0;
      const recent3 = buckets.size >= 2 ? [...buckets.values()].slice(-3).reduce((a, b) => a + b, 0) / 3 : avg;
      const prev = buckets.size >= 5 ? [...buckets.values()].slice(-6, -3).reduce((a, b) => a + b, 0) / 3 : avg;
      const trend = recent3 > prev * 1.15 ? 'UP' : recent3 < prev * 0.85 ? 'DOWN' : 'FLAT';
      monitoringDb.setBaseline(monitorId, win, {
        avgVolume: Math.round(avg),
        medianVolume: median,
        stdDev: Math.round(std),
        peak,
        low,
        trend,
      });
    }

    const last24 = signals.filter((s) => Date.now() - s.date < 86_400_000).length;
    const base = monitoringDb.getBaseline(monitorId, 7);
    if (base && base.avg_volume > 0) {
      const ratio = last24 / base.avg_volume;
      if (ratio >= 1.5 || last24 - base.avg_volume >= base.std_dev * 3) {
        const pct = Math.round(((last24 - base.avg_volume) / base.avg_volume) * 100);
        const severity = ratio >= 3 ? 'HIGH' : ratio >= 2 ? 'ANOMALY' : 'ELEVATED';
        monitoringDb.createAnomaly({
          monitorId,
          metric: 'VOLUME',
          currentValue: last24,
          baselineValue: base.avg_volume,
          delta: last24 - base.avg_volume,
          pctChange: pct,
          severity,
          window: '24h',
        });
      }
    }

    this.recomputeNarratives(monitorId, signals);
    this.recomputeTopics(monitorId, signals);
  }

  private dailyBuckets(signals: any[], winDays: number): Map<string, number> {
    const map = new Map<string, number>();
    const cutoff = Date.now() - winDays * 86_400_000;
    for (const s of signals) {
      if (s.date < cutoff) continue;
      const d = new Date(s.date).toISOString().slice(0, 10);
      map.set(d, (map.get(d) || 0) + 1);
    }
    return map;
  }

  private recomputeNarratives(monitorId: string, signals: any[]): void {
    const TAXONOMY: { label: string; re: RegExp }[] = [
      { label: 'Эскалация / подготовка', re: /(эскалац|наступлен|мобилиз|удар|offensive|escalat|mobiliz|strike)/i },
      { label: 'Дипломатия / переговоры', re: /(переговор|саммит|соглашен|перемир|summit|ceasefire|talks|treaty)/i },
      { label: 'Кибероперации', re: /(кибер|хакер|взлом|apt|ransomware|cyber|hack|breach|malware|zero-day)/i },
      { label: 'Энергетика / санкции', re: /(санкц|нефт|газ|эмбарго|sanction|oil|gas|embargo|pipeline|энергет)/i },
      { label: 'Военная активность НАТО', re: /(нато|nato|войск|troops|exercise|manoeuvr)/i },
      { label: 'Морская безопасность', re: /(флот|корабл|пролив|naval|vessel|strait|cable|shipping)/i },
      { label: 'Ядерная / стратегическая', re: /(ядерн|nuclear|ракет|missile|arsenal|стратегич)/i },
    ];
    const now = Date.now();
    const priorCut = now - 7 * 86_400_000;
    const midCut = now - 3 * 86_400_000;
    const out: any[] = [];
    for (const t of TAXONOMY) {
      const inTax = signals.filter((s) => t.re.test(`${s.title} ${s.summary}`));
      if (inTax.length === 0) continue;
      const recent = inTax.filter((s) => s.date >= midCut).length;
      const prior = inTax.filter((s) => s.date >= priorCut && s.date < midCut).length;
      const changePct = prior > 0 ? Math.round(((recent - prior) / prior) * 100) : 100;
      const sentiment = this.majoritySentiment(inTax);
      const countries = this.collectField(inTax, 'countries');
      const entities = this.collectField(inTax, 'entities');
      const sources = [...new Set(inTax.map((s) => s.source))];
      const firstSeen = inTax.reduce((a, b) => (a < b.first_seen ? a : b.first_seen), inTax[0].first_seen);
      const lastSeen = inTax.reduce((a, b) => (a > b.last_seen ? a : b.last_seen), inTax[0].last_seen);
      const isEmerging = recent > 0 && prior === 0;
      const isShift = !isEmerging && Math.abs(changePct) >= 50;
      out.push({
        monitorId, label: t.label, volume: inTax.length, changePct, sentiment,
        confidence: Math.min(95, 50 + Math.min(40, inTax.length * 3)),
        firstSeen, lastSeen, countries: countries.slice(0, 6), entities: entities.slice(0, 8),
        sources: sources.slice(0, 8), isEmerging, isShift,
      });
    }
    monitoringDb.replaceNarratives(monitorId, out);
  }

  private recomputeTopics(monitorId: string, signals: any[]): void {
    const map = new Map<string, { vol: number; sent: Record<string, number> }>();
    for (const s of signals) {
      const ts = jsonParse(s.topics, []) as string[];
      const sent = s.sentiment || 'NEUTRAL';
      for (const t of ts.length ? ts : ['UNCLASSIFIED']) {
        if (!map.has(t)) map.set(t, { vol: 0, sent: { POSITIVE: 0, NEUTRAL: 0, NEGATIVE: 0 } });
        const e = map.get(t)!;
        e.vol++;
        e.sent[sent] = (e.sent[sent] || 0) + 1;
      }
    }
    const topics = [...map.entries()].map(([topic, v]) => {
      const dom = (['POSITIVE', 'NEUTRAL', 'NEGATIVE'] as const).reduce((a, b) => (v.sent[b] > v.sent[a] ? b : a), 'NEUTRAL' as any);
      const first = signals.find((s) => (jsonParse(s.topics, []).includes(topic)))?.first_seen || new Date().toISOString();
      const last = signals.filter((s) => jsonParse(s.topics, []).includes(topic)).reduce((a, b) => (a > b.last_seen ? a : b.last_seen), new Date().toISOString());
      return { topic, volume: v.vol, sentiment: dom, firstSeen: first, lastSeen: last };
    });
    monitoringDb.replaceTopicMetrics(monitorId, topics);
  }

  private majoritySentiment(sigs: any[]): 'POSITIVE' | 'NEUTRAL' | 'NEGATIVE' {
    const c = { POSITIVE: 0, NEUTRAL: 0, NEGATIVE: 0 };
    for (const s of sigs) c[s.sentiment || 'NEUTRAL']++;
    return (['POSITIVE', 'NEUTRAL', 'NEGATIVE'] as const).reduce((a, b) => (c[b] > c[a] ? b : a), 'NEUTRAL');
  }
  private collectField(sigs: any[], field: string): string[] {
    const set = new Set<string>();
    for (const s of sigs) for (const v of jsonParse(s[field], [])) set.add(v);
    return [...set];
  }

  // ── queries ─────────────────────────────────────────────────────────────
  getMonitors(owner?: string | null): any[] {
    return monitoringDb.listMonitors(owner).map((m) => this.withCounts(m));
  }
  private withCounts(m: any): any {
    const total = monitoringDb.countSignals(m.id);
    const obs = monitoringDb.countSignals(m.id, 30 * 86_400_000);
    const base = monitoringDb.getBaseline(m.id, 7);
    return {
      ...m,
      query: jsonParse(m.query, {}),
      signalCount: total,
      observationCount: obs,
      baselineEstablished: !!base && base.avg_volume > 0,
    };
  }

  getMonitor(id: string): any | null {
    const m = monitoringDb.getMonitor(id);
    return m ? this.withCounts(m) : null;
  }

  getFeed(
    monitorId: string,
    opts: {
      limit?: number; offset?: number; topic?: string; country?: string; entity?: string;
      sentiment?: string; significance?: string; confidenceMin?: number; source?: string; sinceMs?: number;
    } = {},
  ): { total: number; items: any[] } {
    const inst: any = monitoringDb as any;
    const db = inst.getDb ? inst.getDb() : null;
    if (!db) return { total: 0, items: [] };
    let rows = db.prepare('SELECT * FROM monitor_signals WHERE monitor_id = ? ORDER BY date DESC').all(monitorId) as any[];
    if (opts.sinceMs) rows = rows.filter((r: any) => r.date >= Date.now() - opts.sinceMs);
    if (opts.topic) rows = rows.filter((r: any) => (jsonParse(r.topics, []) as string[]).some((t) => norm(t).includes(norm(opts.topic!))));
    if (opts.country) rows = rows.filter((r: any) => (jsonParse(r.countries, []) as string[]).includes(opts.country!));
    if (opts.entity) rows = rows.filter((r: any) => (jsonParse(r.entities, []) as string[]).some((e) => norm(e).includes(norm(opts.entity!))));
    if (opts.sentiment) rows = rows.filter((r: any) => r.sentiment === opts.sentiment);
    if (opts.significance) rows = rows.filter((r: any) => SIG_RANK[r.significance_level] >= SIG_RANK[opts.significance!]);
    if (opts.confidenceMin != null) rows = rows.filter((r: any) => r.confidence >= opts.confidenceMin!);
    if (opts.source) rows = rows.filter((r: any) => norm(r.source).includes(norm(opts.source!)));
    const total = rows.length;
    const limit = opts.limit ?? 50;
    const offset = opts.offset ?? 0;
    const page = rows.slice(offset, offset + limit);
    return { total, items: page.map((r: any) => this.rowToSignal(r)) };
  }

  /** Union feed across all monitors (the global Intelligence Feed). */
  getGlobalFeed(opts: { limit?: number; offset?: number; monitorId?: string; significance?: string; sinceMs?: number } = {}): { total: number; items: any[] } {
    const inst: any = monitoringDb as any;
    const db = inst.getDb ? inst.getDb() : null;
    if (!db) return { total: 0, items: [] };
    let rows = db.prepare('SELECT * FROM monitor_signals ORDER BY date DESC').all() as any[];
    if (opts.monitorId) rows = rows.filter((r: any) => r.monitor_id === opts.monitorId);
    if (opts.sinceMs) rows = rows.filter((r: any) => r.date >= Date.now() - opts.sinceMs);
    if (opts.significance) rows = rows.filter((r: any) => SIG_RANK[r.significance_level] >= SIG_RANK[opts.significance!]);
    const total = rows.length;
    const limit = opts.limit ?? 50;
    const offset = opts.offset ?? 0;
    return { total, items: rows.slice(offset, offset + limit).map((r: any) => this.rowToSignal(r)) };
  }

  private rowToSignal(r: any): any {
    return {
      id: r.id,
      monitorId: r.monitor_id,
      itemKey: r.item_key,
      title: r.title,
      summary: r.summary,
      source: r.source,
      sourceUrl: r.source_url,
      sourceType: r.source_type,
      tier: r.tier,
      publishedAt: r.published_at,
      date: r.date,
      isTelegram: !!r.is_telegram,
      language: r.language,
      countries: jsonParse(r.countries, []),
      region: r.region,
      entities: jsonParse(r.entities, []),
      topics: jsonParse(r.topics, []),
      sentiment: r.sentiment,
      significance: r.significance,
      significanceLevel: r.significance_level,
      confidence: r.confidence,
      sourceQuality: r.source_quality,
      independentConfirmations: r.independent_confirmations,
      totalMentions: r.total_mentions,
      clusterId: r.cluster_id,
      isCanonical: !!r.is_canonical,
      matchedTerms: jsonParse(r.matched_terms, []),
      firstSeen: r.first_seen,
      lastSeen: r.last_seen,
    };
  }

  getAnalytics(monitorId: string): any {
    const inst: any = monitoringDb as any;
    const db = inst.getDb ? inst.getDb() : null;
    const monitor = this.getMonitor(monitorId);
    if (!monitor) return null;
    if (!db) return { monitor, empty: true, baselineEstablished: false };
    const rows = db.prepare('SELECT * FROM monitor_signals WHERE monitor_id = ?').all(monitorId) as any[];
    if (rows.length === 0) {
      return {
        monitor, empty: true, baselineEstablished: false,
        totals: { signals: 0, significant: 0, anomalies: 0, narratives: 0, sources: 0 },
        timeline: [], anomalies: [], narratives: [], sources: [], geography: [],
        significanceDist: [], confidenceDist: [], shareOfVoice: [], topics: [],
      };
    }
    const timeline = this.buildTimeline(rows);
    const anomalies = monitoringDb.listAnomalies(monitorId, 20).map((a: any) => ({
      id: a.id, metric: a.metric, currentValue: a.current_value, baselineValue: a.baseline_value,
      delta: a.delta, pctChange: a.pct_change, severity: a.severity, window: a.window, detectedAt: a.detected_at, resolved: !!a.resolved,
    }));
    const narratives = db.prepare('SELECT * FROM monitor_narratives WHERE monitor_id = ?').all(monitorId).map((n: any) => ({
      id: n.id, monitorId: n.monitor_id, label: n.label, volume: n.volume, changePct: n.change_pct,
      sentiment: n.sentiment, confidence: n.confidence, firstSeen: n.first_seen, lastSeen: n.last_seen,
      countries: jsonParse(n.countries, []), entities: jsonParse(n.entities, []), sources: jsonParse(n.sources, []),
      isEmerging: !!n.is_emerging, isShift: !!n.is_shift,
    }));
    const sources = db.prepare('SELECT * FROM monitor_source_profiles').all().map((p: any) => ({
      sourceId: p.source_id, sourceName: p.source_name, sourceType: p.source_type, country: p.country,
      language: p.language, quality: p.quality, historicalReliability: p.historical_reliability,
      firstSeen: p.first_seen, lastSeen: p.last_seen, articleCount: p.article_count,
      uniqueEvents: p.unique_events, confirmationRate: p.confirmation_rate,
    }));
    const geography = this.buildGeography(rows);
    const significanceDist = this.buildDist(rows, 'significance_level');
    const confidenceDist = this.buildConfidenceDist(rows);
    const shareOfVoice = this.buildShareOfVoice(sources);
    const topics = db.prepare('SELECT * FROM monitor_topic_metrics WHERE monitor_id = ?').all(monitorId).map((t: any) => ({
      topic: t.topic, volume: t.volume, sentiment: t.sentiment, firstSeen: t.first_seen, lastSeen: t.last_seen,
    }));
    const significant = rows.filter((r: any) => SIG_RANK[r.significance_level] >= 2).length;
    return {
      monitor, empty: false, baselineEstablished: !!monitor.baselineEstablished,
      totals: { signals: rows.length, significant, anomalies: anomalies.length, narratives: narratives.length, sources: sources.length },
      timeline, anomalies, narratives, sources, geography,
      significanceDist, confidenceDist, shareOfVoice, topics,
    };
  }

  private buildTimeline(rows: any[]): { t: string; volume: number; significance: number; anomalies: number }[] {
    const map = new Map<string, { vol: number; sig: number }>();
    for (const r of rows) {
      const d = new Date(r.date).toISOString().slice(0, 10);
      if (!map.has(d)) map.set(d, { vol: 0, sig: 0 });
      const e = map.get(d)!;
      e.vol++;
      e.sig += r.significance || 0;
    }
    return [...map.entries()]
      .sort()
      .map(([t, v]) => ({ t, volume: v.vol, significance: v.vol ? Math.round(v.sig / v.vol) : 0, anomalies: 0 }));
  }

  private buildGeography(rows: any[]): { country: string; events: number; mentions: number }[] {
    const map = new Map<string, { events: number; mentions: number }>();
    for (const r of rows) {
      const cs: string[] = jsonParse(r.countries, []);
      const ms = r.total_mentions || 1;
      for (const c of cs.length ? cs : ['UNKNOWN']) {
        if (!map.has(c)) map.set(c, { events: 0, mentions: 0 });
        map.get(c)!.events++;
        map.get(c)!.mentions += ms;
      }
    }
    return [...map.entries()]
      .map(([country, v]) => ({ country, events: v.events, mentions: v.mentions }))
      .sort((a, b) => b.events - a.events);
  }

  private buildDist(rows: any[], field: string): { level: string; count: number }[] {
    const map = new Map<string, number>();
    for (const r of rows) {
      const k = r[field] || 'LOW';
      map.set(k, (map.get(k) || 0) + 1);
    }
    return [...map.entries()].map(([level, count]) => ({ level, count }));
  }

  private buildConfidenceDist(rows: any[]): { band: string; count: number }[] {
    const bands = { '<50%': 0, '50-70%': 0, '70-90%': 0, '90%+': 0 };
    for (const r of rows) {
      const c = r.confidence || 0;
      if (c < 50) bands['<50%']++;
      else if (c < 70) bands['50-70%']++;
      else if (c < 90) bands['70-90%']++;
      else bands['90%+']++;
    }
    return Object.entries(bands).map(([band, count]) => ({ band, count }));
  }

  private buildShareOfVoice(sources: any[]): { label: string; pct: number }[] {
    const bloc: Record<string, number> = { 'Western': 0, 'Russia-aligned': 0, 'Asian': 0, 'Independent/OSINT': 0 };
    for (const s of sources) {
      const c = (s.country || 'INT').toUpperCase();
      const art = s.articleCount || 0;
      if (['RU', 'BY'].includes(c)) bloc['Russia-aligned'] += art;
      else if (['US', 'EU', 'UK', 'DE', 'FR'].includes(c)) bloc['Western'] += art;
      else if (['CN', 'KP', 'IN'].includes(c)) bloc['Asian'] += art;
      else bloc['Independent/OSINT'] += art;
    }
    const total = Object.values(bloc).reduce((a, b) => a + b, 0) || 1;
    return Object.entries(bloc).map(([label, v]) => ({ label, pct: Math.round((v / total) * 100) }));
  }

  getAlerts(monitorId?: string, limit = 50): any[] {
    return monitoringDb.listAlerts(monitorId, limit).map((a: any) => ({
      id: a.id, monitorId: a.monitor_id, monitorName: a.monitor_name, type: a.type, severity: a.severity,
      title: a.title, body: a.body, confidence: a.confidence, volume: a.volume, independent: a.independent,
      sourcesCount: a.sources_count, firstDetected: a.first_detected, createdAt: a.created_at, status: a.status,
    }));
  }

  createMonitor(ownerEmail: string | null, name: string, description: string, query: any): any {
    const row = monitoringDb.createMonitor(ownerEmail, name, description, query);
    return this.getMonitor(row.id);
  }
  updateMonitor(id: string, patch: any): any | null {
    const r = monitoringDb.updateMonitor(id, patch);
    return r ? this.getMonitor(id) : null;
  }
  deleteMonitor(id: string): void {
    monitoringDb.deleteMonitor(id);
  }
  setStatus(id: string, status: string): any | null {
    return this.updateMonitor(id, { status });
  }
}

export const monitoringEngine = new MonitoringEngine();
