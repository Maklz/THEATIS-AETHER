import { computeThreatMetrics } from './scoring';

const HOUR = 3600_000;
const clamp = (n: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, n));
const pct = (now: number, before: number) => (before <= 0 ? 0 : Math.max(-100, Math.min(100, Math.round(((now - before) / before) * 100))));

export type EType = 'PERSON' | 'ORG' | 'LOCATION' | 'COUNTRY' | 'CONCEPT' | 'EVENT';

interface Def {
  canonical: string;
  type: EType;
  keywords: string[];
  aliases: string[];
}

// Corpus-driven extraction dictionary (RU + EN). This is the same pattern already
// used across the app (server /api/entities, client EntitiesView). Real mentions only.
const DEFS: Def[] = [
  { canonical: 'UNITED STATES', type: 'COUNTRY', aliases: ['США', 'Соединённые Штаты', 'Соединенные Штаты'], keywords: ['usa', 'u.s.', 'u.s.a', 'united states', 'америк', 'сша', 'вашингтон', 'washington', 'пентагон', 'pentagon'] },
  { canonical: 'RUSSIA', type: 'COUNTRY', aliases: ['РФ'], keywords: ['russia', 'росси', 'российск', 'kremlin', 'кремль', 'москв', 'moscow', 'fsb', 'фсб', 'svr', 'свр', 'gru', 'гру'] },
  { canonical: 'UKRAINE', type: 'COUNTRY', aliases: [], keywords: ['ukraine', 'украин', 'киев', 'kiev', 'kyiv', 'donbas', 'донбасс', 'donetsk', 'донецк', 'luhansk', 'луганск', 'crimea', 'крым'] },
  { canonical: 'CHINA', type: 'COUNTRY', aliases: ['КНР'], keywords: ['china', 'китай', 'chinese', 'beijing', 'пекин', 'pla', 'ноак', 'huawei', 'хуавей', 'taiwan', 'тайвань'] },
  { canonical: 'IRAN', type: 'COUNTRY', aliases: [], keywords: ['iran', 'иран', 'tehran', 'тегеран', 'irgc', 'кси', 'khamenei', 'хаменеи'] },
  { canonical: 'ISRAEL', type: 'COUNTRY', aliases: [], keywords: ['israel', 'израил', 'jerusalem', 'иерусалим', 'tel aviv', 'тель-авив'] },
  { canonical: 'TURKEY', type: 'COUNTRY', aliases: ['Турция'], keywords: ['turkey', 'турц', 'ankara', 'анкара', 'erdogan', 'эрдоган'] },
  { canonical: 'NATO', type: 'ORG', aliases: ['НАТО'], keywords: ['nato', 'нато'] },
  { canonical: 'UN', type: 'ORG', aliases: ['ООН', 'United Nations'], keywords: ['united nations', 'оон', 'ooh'] },
  { canonical: 'EU', type: 'ORG', aliases: ['ЕС', 'European Union'], keywords: ['european union', 'евросоюз', 'брюссель', 'brussels', 'eu '] },
  { canonical: 'WAGNER', type: 'ORG', aliases: ['ЧВК Вагнера'], keywords: ['wagner', 'вагнер', 'pmc', 'чвк'] },
  { canonical: 'GAZPROM', type: 'ORG', aliases: [], keywords: ['gazprom', 'газпром'] },
  { canonical: 'CISCO', type: 'ORG', aliases: [], keywords: ['cisco'] },
  { canonical: 'TELEGRAM', type: 'ORG', aliases: [], keywords: ['telegram', 'телеграм'] },
  { canonical: 'PENTAGON', type: 'ORG', aliases: ['Минобороны США'], keywords: ['pentagon', 'пентагон', 'us dod', 'cybercom', 'darpa', 'defense department'] },
  { canonical: 'BLACK SEA', type: 'LOCATION', aliases: ['Чёрное море'], keywords: ['black sea', 'чёрное море', 'черное море'] },
  { canonical: 'BALTIC SEA', type: 'LOCATION', aliases: ['Балтийское море'], keywords: ['baltic', 'балтик', 'балтийск', 'balticconnector', 'nord stream', 'северный поток'] },
  { canonical: 'RED SEA', type: 'LOCATION', aliases: ['Красное море'], keywords: ['red sea', 'красное море'] },
  { canonical: 'HORMUZ', type: 'LOCATION', aliases: ['Ормузский пролив'], keywords: ['hormuz', 'ормуз'] },
  { canonical: 'TAIWAN STRAIT', type: 'LOCATION', aliases: [], keywords: ['taiwan strait', 'тайваньский пролив'] },
  { canonical: 'KALININGRAD', type: 'LOCATION', aliases: ['Калининград'], keywords: ['kaliningrad', 'калининград'] },
  { canonical: 'SOLEIMANI', type: 'PERSON', aliases: [], keywords: ['soleimani', 'сулеймани'] },
  { canonical: 'PUTIN', type: 'PERSON', aliases: ['Путин'], keywords: ['putin', 'путин'] },
  { canonical: 'ZELENSKYY', type: 'PERSON', aliases: ['Зеленский'], keywords: ['zelensky', 'зеленск'] },
  { canonical: 'RANSOMWARE', type: 'CONCEPT', aliases: ['Шифровальщик'], keywords: ['ransomware', 'шифровальщик', 'lockbit', 'blackcat', 'conti', 'вымогател'] },
  { canonical: 'DDOS', type: 'CONCEPT', aliases: [], keywords: ['ddos', 'отказ в обслуживании'] },
  { canonical: 'CVE', type: 'CONCEPT', aliases: ['Уязвимость'], keywords: ['cve-', 'zero-day', 'нулевой день', 'уязвимость', 'vulnerability', 'exploit'] },
  { canonical: 'SCADA', type: 'CONCEPT', aliases: ['АСУ ТП'], keywords: ['scada', 'ics', 'асу тп', 'siemens', 'industrial control'] },
  { canonical: 'DEEPFAKE', type: 'CONCEPT', aliases: [], keywords: ['deepfake', 'дипфейк'] },
];

const GENERIC = new Set([
  'russia', 'россия', 'europe', 'европа', 'world', 'мир', 'global', 'глобальн', 'today', 'сегодня',
  'yesterday', 'вчера', 'earth', 'земля', 'international', 'международн',
]);

const ALIAS_MAP: Record<string, string> = {};
for (const d of DEFS) {
  ALIAS_MAP[d.canonical.toLowerCase()] = d.canonical;
  d.aliases.forEach((a) => (ALIAS_MAP[a.toLowerCase()] = d.canonical));
  d.keywords.forEach((k) => (ALIAS_MAP[k.toLowerCase()] = d.canonical));
}

function dateOf(n: any): number {
  return n._date || new Date(n.pubDate || n.publishedAt || 0).getTime();
}
function dedupKey(title: string): string {
  const t = (title || '').toLowerCase().replace(/[^a-zа-я0-9 ]/g, ' ');
  return t.split(/\s+/).filter(Boolean).slice(0, 5).join(' ');
}
function isPrimary(tier: string | undefined): boolean {
  return tier === 'S+' || tier === 'S';
}
function tierImpact(tier: string | undefined): number {
  switch (tier) {
    case 'S+': return 95; case 'S': return 88; case 'A': return 74; case 'B': return 60;
    case 'Telegram channels': return 52; default: return 50;
  }
}

const RISK_DOMAINS: { id: string; label: string; labelRU: string; keywords: string[] }[] = [
  { id: 'infrastructure', label: 'Infrastructure', labelRU: 'Инфраструктура', keywords: ['pipeline', 'grid', 'power', 'energy', 'трубопровод', 'энерг', 'электросет', 'порт', 'port', 'railway', 'железнодорож', 'bridge', 'мост', 'substation', 'подстанц'] },
  { id: 'geopolitics', label: 'Geopolitics', labelRU: 'Геополитика', keywords: ['sanction', 'санкц', 'diploma', 'дипломат', 'nato', 'нато', 'summit', 'саммит', 'treaty', 'договор', 'border', 'границ'] },
  { id: 'cybersecurity', label: 'Cybersecurity', labelRU: 'Кибербезопасность', keywords: ['cyber', 'кибер', 'hack', 'взлом', 'malware', 'малварь', 'ransomware', 'шифровальщик', 'ddos', 'cve', 'уязвим'] },
  { id: 'economy', label: 'Economy', labelRU: 'Экономика', keywords: ['inflation', 'инфляц', 'gdp', 'ввп', 'market', 'рынок', 'bank', 'банк', 'tariff', 'тариф', 'debt', 'долг', 'budget', 'бюджет'] },
  { id: 'military', label: 'Military', labelRU: 'Военное', keywords: ['missile', 'ракет', 'troops', 'войск', 'offensive', 'наступ', 'strike', 'удар', 'drone', 'бпла', 'battalion', 'батальон'] },
];

export function buildEntityIntel(news: any[], lang: 'RU' | 'EN' = 'RU') {
  const items = (news as any[]).slice();
  // 1. Collect raw mentions per canonical entity
  const raw = new Map<string, { type: EType; items: any[] }>();
  for (const it of items) {
    const text = `${it.title || ''} ${it.summary || ''} ${it.region || ''}`.toLowerCase();
    const matched = new Set<string>();
    for (const d of DEFS) {
      if (matched.has(d.canonical)) continue;
      if (d.keywords.some((k) => text.includes(k.toLowerCase()))) matched.add(d.canonical);
    }
    for (const canonical of matched) {
      const d = DEFS.find((x) => x.canonical === canonical)!;
      const entry = raw.get(canonical) || raw.set(canonical, { type: d.type, items: [] }).get(canonical)!;
      entry.items.push(it);
    }
  }

  const now = Date.now();
  // Determine time windows from corpus spread
  const allDates = items.map(dateOf).filter((d) => d > 0).sort((a, b) => a - b);
  const span = allDates.length ? now - allDates[0] : 0;
  const recentMs = span > 72 * HOUR ? 24 * HOUR : Math.max(6 * HOUR, Math.floor(span / 2)) || 24 * HOUR;
  const recentCut = now - recentMs;
  const priorCut = now - 2 * recentMs;

  const lowDataThreshold = 3;

  // 2. Aggregate + metrics per entity
  const entities = Array.from(raw.entries()).map(([canonical, { type, items: ents }]) => {
    const dates = ents.map(dateOf).filter((d) => d > 0);
    const recentItems = ents.filter((i) => dateOf(i) >= recentCut);
    const priorItems = ents.filter((i) => dateOf(i) < recentCut && dateOf(i) >= priorCut);
    const mentions = ents.length;
    const recentMentions = recentItems.length;
    const priorMentions = priorItems.length;

    const distinctSources = new Set(ents.map((i) => i.source)).size;
    const primarySourceCount = ents.filter((i) => isPrimary(i.tier)).length;
    const indepRecent = new Set(recentItems.map((i) => dedupKey(i.title))).size;

    // baseline = prior-window mentions; current = recent-window mentions
    const baseline = priorMentions;
    const current = recentMentions;
    const velocity = baseline > 0 ? pct(current, baseline) : null;

    const generic = GENERIC.has(canonical.toLowerCase());

    // impact: average of tier-weighted + scorer threat on a bounded sample
    let impact = 0;
    const sample = ents.slice(0, 24);
    if (sample.length) {
      const scored = sample.map((i) => Math.max(tierImpact(i.tier), computeThreatMetrics(i, items).threatScore));
      impact = Math.round(scored.reduce((s, v) => s + v, 0) / scored.length);
    }

    // confidence (entity resolution): corroboration across sources + alias spread + time spread
    const timeSpreadDays = dates.length ? Math.max(1, (now - Math.min(...dates)) / (24 * HOUR)) : 1;
    const confRaw = 35 + Math.min(40, distinctSources * 7) + Math.min(15, timeSpreadDays * 2) + (mentions >= lowDataThreshold ? 10 : 0);
    const confidence = clamp(Math.round(confRaw));
    const confidenceLevel = confidence >= 80 ? 'HIGH' : confidence >= 55 ? 'MEDIUM' : 'LOW';

    // risk domains from co-mentioned keywords
    const blob = ents.map((i) => `${i.title || ''} ${i.summary || ''}`.toLowerCase()).join(' ');
    const riskDomains = RISK_DOMAINS.filter((r) => r.keywords.some((k) => blob.includes(k))).map((r) => r.id);

    // significance sub-scores (0-100)
    const velocityScore = velocity !== null ? clamp(Math.round(Math.abs(velocity) / 3)) : mentions < lowDataThreshold ? 0 : 25;
    const indepScore = clamp(indepRecent * 6);
    const sourceDivScore = clamp(distinctSources * 9);
    const impactScore = impact;
    const noveltyScore = baseline === 0 && current >= 1 ? 100 : velocity !== null ? clamp(Math.round(Math.abs(velocity) / 4)) : 20;
    const threatAssocScore = clamp(riskDomains.length * 25);
    const riskAssocScore = clamp(riskDomains.length * 20);

    let significance = Math.round(
      0.20 * velocityScore +
      0.15 * indepScore +
      0.15 * sourceDivScore +
      0.15 * impactScore +
      0.10 * noveltyScore +
      0.15 * threatAssocScore +
      0.10 * riskAssocScore
    );
    if (generic) significance = Math.min(significance, 45);
    significance = clamp(significance);

    const sigLevel = generic
      ? 'CONTEXT'
      : significance >= 80 ? 'CRITICAL' : significance >= 60 ? 'HIGH' : significance >= 35 ? 'MEDIUM' : 'LOW';

    const emerging = baseline === 0 && current >= 2;
    const trending = velocity !== null && velocity >= 100;
    const highImpact = impact >= 70;

    // whyNow (generated from real metrics)
    let whyNow = '';
    if (emerging) {
      whyNow = lang === 'RU'
        ? `Новый объект: ранее практически не встречался, появился в ${current} событиях за последние ${Math.round(recentMs / HOUR)}ч.`
        : `Emerging object: rarely seen before, appeared in ${current} events over the last ${Math.round(recentMs / HOUR)}h.`;
    } else if (velocity !== null && velocity >= 30) {
      whyNow = lang === 'RU'
        ? `Упоминания выросли на +${velocity}% относительно baseline (${baseline} → ${current} за ${Math.round(recentMs / HOUR)}ч).`
        : `Mentions rose +${velocity}% versus baseline (${baseline} → ${current} over ${Math.round(recentMs / HOUR)}h).`;
    } else if (velocity !== null && velocity <= -20) {
      whyNow = lang === 'RU'
        ? `Внимание снизилось на ${velocity}% относительно baseline (${baseline} → ${current}).`
        : `Attention dropped ${velocity}% versus baseline (${baseline} → ${current}).`;
    } else {
      whyNow = lang === 'RU'
        ? `Стабильный уровень упоминаний: ${current} за последние ${Math.round(recentMs / HOUR)}ч (baseline ${baseline}).`
        : `Stable mention level: ${current} over the last ${Math.round(recentMs / HOUR)}h (baseline ${baseline}).`;
    }

    const trajectoryContribution =
      significance >= 80 ? 'CRITICAL' : significance >= 60 ? 'HIGH' : significance >= 35 ? 'MEDIUM' : 'LOW';

    return {
      id: canonical,
      canonicalName: canonical,
      type,
      aliases: DEFS.find((d) => d.canonical === canonical)!.aliases,
      mentions,
      mentionsDelta: velocity,
      baseline: baseline > 0 ? baseline : null,
      velocity,
      independentEventCount: indepRecent,
      sourceCount: distinctSources,
      primarySourceCount,
      significance,
      significanceLevel: sigLevel,
      confidence,
      confidenceLevel,
      impact,
      riskContribution: riskDomains,
      trajectoryContribution,
      whyNow,
      generic,
      emerging,
      trending,
      highImpact,
      relatedEntityIds: [] as string[],
      eventIds: [] as string[],
      threatIds: [] as string[],
      riskIds: riskDomains,
      createdAt: dates.length ? new Date(Math.min(...dates)).toISOString() : new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      _items: ents,
    };
  });

  // 3. Related entities via co-occurrence (top shared items)
  const byId = new Map(entities.map((e) => [e.id, e]));
  for (const e of entities) {
    const eItems = new Set(e._items);
    const scores = new Map<string, number>();
    for (const other of entities) {
      if (other.id === e.id) continue;
      let shared = 0;
      for (const it of other._items) if (eItems.has(it)) shared++;
      if (shared > 0) scores.set(other.id, shared);
    }
    const top = Array.from(scores.entries()).sort((a, b) => b[1] - a[1]).slice(0, 5);
    e.relatedEntityIds = top.map(([id]) => id);
    (e as any).relatedStrength = top.map(([id, s]) => ({ id, strength: Math.min(0.99, 0.4 + s * 0.12) }));
  }

  // strip internal _items before returning
  const clean = entities.map(({ _items, ...rest }) => rest);

  return {
    entities: clean,
    computedAt: new Date().toISOString(),
    corpusSize: items.length,
    windowHours: Math.round(recentMs / HOUR),
  };
}
