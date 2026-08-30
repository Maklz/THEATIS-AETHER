import { NewsItem } from '../../src/types';

/**
 * Transparent, deterministic multi-factor threat scoring.
 *
 * Replaces the previous `50 + (text.length % 30)` pseudo-metrics with an
 * explainable model. Every score is the sum of named, inspectable factors
 * (see `ThreatMetrics.rationale`) rather than an opaque number.
 */

export interface ScoreFactor {
  label: string;
  value: number;
}

export interface ThreatMetrics {
  threatScore: number;    // Severity of the event itself (0-99)
  probability: number;    // Likelihood the event is real / will materialise (0-99)
  cascadeEffect: number;  // Potential for knock-on / systemic effects (0-99)
  confidence: number;     // Analytical confidence given corroboration & source quality (0-99)
  scaleScore: number;     // Geographic / strategic scale (0-99)
  significance: number;   // Composite ranking score
  rationale: ScoreFactor[]; // Human-readable breakdown of what drove the threat score
  /**
   * Real count of other corpus items whose text is similar enough (tokenSimilarity > 0.30)
   * to count as an independent mention of the same event. Exposed as its own field — not
   * just folded into `rationale` — so callers can show "confirmed by N sources" as a fact
   * rather than re-deriving or, worse, fabricating it (see the audit finding this replaces:
   * src/utils/intelligence.ts used to synthesize this from `item.key.length % 7`).
   */
  corroboratingCount: number;
}

// Weighted keyword categories. Higher weight = more severe / more cascading.
// Exported so the forecast assessment layer (server/services/forecast/) can
// detect the same category/region a forecast target refers to, instead of
// duplicating this keyword list — see server/services/forecast/assessment.ts.
export interface Category {
  name: string;
  keywords: string[];
  threat: number;
  cascade: number;
  scale: number;
}

export const CATEGORIES: Category[] = [
  { name: 'Ядерная безопасность', keywords: ['ядерн', 'радиац', 'аэс', 'реактор', 'nuclear', 'radiation', 'reactor'], threat: 40, cascade: 38, scale: 30 },
  { name: 'Кинетический удар', keywords: ['обстрел', 'взрыв', 'ракет', 'удар', 'атак', 'дрон', 'бпла', 'missile', 'strike', 'shelling', 'drone', 'explosion'], threat: 24, cascade: 16, scale: 14 },
  { name: 'Кибероперация', keywords: ['кибер', 'хакер', 'взлом', 'apt', 'ransomware', 'вредонос', 'утечк', 'cyber', 'hack', 'breach', 'malware', 'zero-day'], threat: 18, cascade: 26, scale: 18 },
  { name: 'Энергетика', keywords: ['нпз', 'нефть', 'газ', 'трубопровод', 'lng', 'pipeline', 'oil', 'gas', 'refinery', 'энергет', 'power grid', 'энергосист'], threat: 16, cascade: 24, scale: 20 },
  { name: 'Морская безопасность', keywords: ['флот', 'корабл', 'судно', 'пролив', 'кабель', 'naval', 'vessel', 'strait', 'undersea cable', 'shipping'], threat: 14, cascade: 20, scale: 22 },
  { name: 'Экономика/санкции', keywords: ['санкци', 'эмбарго', 'дефолт', 'обвал', 'sanction', 'embargo', 'default', 'crash', 'crisis', 'инфляц'], threat: 12, cascade: 22, scale: 24 },
  { name: 'Эскалация конфликта', keywords: ['мобилизац', 'наступлен', 'вторжен', 'войск', 'offensive', 'invasion', 'mobiliz', 'troops', 'escalat'], threat: 22, cascade: 18, scale: 20 },
  { name: 'Дипломатия', keywords: ['переговоры', 'саммит', 'соглашение', 'перемирие', 'summit', 'ceasefire', 'treaty', 'talks'], threat: -8, cascade: -4, scale: 10 },
];

// Rough strategic volatility index by region keyword.
export const REGION_VOLATILITY: { keywords: string[]; label: string; value: number }[] = [
  { keywords: ['украин', 'ukraine', 'донец', 'запорож', 'kyiv', 'kharkiv'], label: 'Украина', value: 24 },
  { keywords: ['тайван', 'taiwan', 'южно-кит', 'south china sea'], label: 'Тайвань/ЮКМ', value: 22 },
  { keywords: ['израил', 'газа', 'ливан', 'иран', 'israel', 'gaza', 'lebanon', 'iran', 'hezbollah', 'hamas'], label: 'Ближний Восток', value: 22 },
  { keywords: ['красное море', 'йемен', 'хусит', 'red sea', 'yemen', 'houthi'], label: 'Красное море', value: 18 },
  { keywords: ['балти', 'эстон', 'латви', 'литв', 'baltic', 'estonia', 'latvia'], label: 'Балтика', value: 14 },
  { keywords: ['корей', 'korea', 'пхеньян', 'pyongyang'], label: 'Корейский п-ов', value: 16 },
];

const TIER_WEIGHT: Record<string, number> = { 'S+': 14, 'S': 11, 'A': 6, 'B': 3, 'X': 4, 'Reddit': 2 };

function clamp(n: number, lo = 5, hi = 99): number {
  return Math.round(Math.max(lo, Math.min(hi, n)));
}

// Lightweight Jaccard token similarity (kept local to avoid circular imports).
/**
 * Tokenisation cache.
 *
 * Corroboration scoring compares one item against the whole corpus, so the same strings
 * were being re-tokenised hundreds of times per request — that alone put /api/threats and
 * /api/risks at ~4 s. Caching by string collapses it to one tokenisation per distinct text.
 * Bounded so a long-running process cannot grow it without limit.
 */
const TOKEN_CACHE = new Map<string, Set<string>>();
const TOKEN_CACHE_MAX = 4000;

function tokensOf(s: string): Set<string> {
  const hit = TOKEN_CACHE.get(s);
  if (hit) return hit;
  const set = new Set(
    s.toLowerCase().replace(/[.,\/#!$%\^&\*;:{}=\-_`~()?"']/g, '').split(/\s+/).filter(t => t.length > 3)
  );
  if (TOKEN_CACHE.size >= TOKEN_CACHE_MAX) {
    // drop the oldest half; insertion order is preserved by Map
    let n = TOKEN_CACHE_MAX / 2;
    for (const k of TOKEN_CACHE.keys()) {
      TOKEN_CACHE.delete(k);
      if (--n <= 0) break;
    }
  }
  TOKEN_CACHE.set(s, set);
  return set;
}

export function tokenSimilarity(a: string, b: string): number {
  const t1 = tokensOf(a), t2 = tokensOf(b);
  if (t1.size === 0 || t2.size === 0) return 0;
  // iterate the smaller set and derive the union arithmetically — building a third
  // Set per comparison was pure overhead in the hot path
  const [small, large] = t1.size <= t2.size ? [t1, t2] : [t2, t1];
  let inter = 0;
  for (const t of small) if (large.has(t)) inter++;
  const union = t1.size + t2.size - inter;
  return union === 0 ? 0 : inter / union;
}

/**
 * Compute explainable threat metrics for a single item, given the surrounding
 * corpus (used for cross-source corroboration).
 */
export function computeThreatMetrics(item: NewsItem, corpus: NewsItem[] = []): ThreatMetrics {
  const text = `${item.title} ${item.summary || ''}`.toLowerCase();
  const rationale: ScoreFactor[] = [];

  // Base level
  let threat = 28, cascade = 22, scale = 20;
  rationale.push({ label: 'Базовый уровень', value: 28 });

  // Category contributions
  for (const cat of CATEGORIES) {
    if (cat.keywords.some(k => text.includes(k))) {
      threat += cat.threat;
      cascade += cat.cascade;
      scale += cat.scale;
      rationale.push({ label: `Категория: ${cat.name}`, value: cat.threat });
    }
  }

  // Source tier quality
  const tierW = TIER_WEIGHT[item.tier] ?? 3;
  threat += Math.round(tierW / 2);
  rationale.push({ label: `Класс источника (${item.tier || '?'})`, value: tierW });

  // Region volatility
  let regionVol = 0;
  for (const r of REGION_VOLATILITY) {
    if (r.keywords.some(k => text.includes(k))) {
      regionVol = Math.max(regionVol, r.value);
    }
  }
  if (regionVol > 0) {
    scale += regionVol;
    threat += Math.round(regionVol / 3);
    rationale.push({ label: 'Волатильность региона', value: regionVol });
  }

  // Cross-source corroboration: how many other items describe the same event
  const corroborating = corpus.filter(o =>
    o.key !== item.key && tokenSimilarity(text, `${o.title} ${o.summary || ''}`) > 0.30
  ).length;
  const corroborationBonus = Math.min(30, corroborating * 8);
  if (corroborating > 0) {
    rationale.push({ label: `Подтверждений из др. источников: ${corroborating}`, value: corroborationBonus });
  }

  // Recency (immediacy)
  const ageMs = item._date ? Date.now() - item._date : 6 * 3600 * 1000;
  let recency = 0;
  if (ageMs < 3600 * 1000) recency = 8;
  else if (ageMs < 6 * 3600 * 1000) recency = 4;
  else if (ageMs < 24 * 3600 * 1000) recency = 1;
  if (recency) rationale.push({ label: 'Свежесть события', value: recency });
  threat += recency;

  // Derived metrics
  const threatScore = clamp(threat);
  const cascadeEffect = clamp(cascade + Math.round(regionVol / 2));
  const scaleScore = clamp(scale);
  // Probability rises with corroboration, source quality and (already-assigned) threatScore.
  const probability = clamp(45 + corroborationBonus + tierW + recency);
  // Confidence rises mostly with corroboration + tier quality.
  const confidence = clamp(50 + corroborationBonus + tierW);

  const significance = threatScore * 1.5 + cascadeEffect * 1.2 + probability * 1.0 + confidence * 0.4;

  return { threatScore, probability, cascadeEffect, confidence, scaleScore, significance, rationale, corroboratingCount: corroborating };
}

export type TrajectoryDirection = 'escalating' | 'stable' | 'de-escalating' | 'insufficient-data';

export interface ForecastTrajectory {
  direction: TrajectoryDirection;
  velocity: number;         // -100..100, signed rate of change (severity-driven)
  severityDelta: number;    // -100..100, change in AVERAGE threat per event
  volumeDelta: number;      // -100..100, change in NUMBER of events
  recentThreat: number;     // avg threat of recent window
  priorThreat: number;      // avg threat of prior window
  recentCount: number;
  priorCount: number;
  sampleSize: number;
  reliability: 'low' | 'medium' | 'high';
  /** Heuristic uncertainty band around `velocity`, widened on small samples. NOT a statistical CI. */
  velocityRange: [number, number];
  horizonText: string;      // short forecast statement
}

/** Below this many events per window the comparison is noise, not a trend. */
const MIN_WINDOW_SAMPLE = 3;

/**
 * Estimate a short-horizon trajectory for a set of items by comparing the
 * average threat of the most-recent 6h window against the previous 6h window.
 */
export function forecastTrajectory(items: NewsItem[], lang: 'RU' | 'EN' = 'RU'): ForecastTrajectory {
  const now = Date.now();
  const H6 = 6 * 3600 * 1000;
  const recent = items.filter(i => i._date && now - i._date < H6);
  const prior = items.filter(i => i._date && now - i._date >= H6 && now - i._date < 2 * H6);

  const avgThreat = (arr: NewsItem[]) => {
    if (arr.length === 0) return 0;
    const total = arr.reduce((s, i) => s + computeThreatMetrics(i, items).threatScore, 0);
    return total / arr.length;
  };

  // Severity and volume are measured SEPARATELY and never multiplied together.
  // The previous version used avgThreat * log2(2 + count), which merged the two:
  // a quiet period that merely got more press coverage read as an escalation,
  // while a genuine rise in severity at constant volume barely moved the number.
  const recentThreat = avgThreat(recent);
  const priorThreat = avgThreat(prior);
  const recentCount = recent.length;
  const priorCount = prior.length;

  const pct = (now: number, before: number): number => {
    if (before <= 0) return 0;
    return Math.max(-100, Math.min(100, Math.round(((now - before) / before) * 100)));
  };

  const severityDelta = pct(recentThreat, priorThreat);
  const volumeDelta = pct(recentCount, priorCount);

  const sampleSize = recentCount + priorCount;
  const reliability: 'low' | 'medium' | 'high' =
    sampleSize >= 24 ? 'high' : sampleSize >= 10 ? 'medium' : 'low';

  // Guard: with an empty or near-empty prior window there is nothing to compare against.
  // The old code returned +100 % ESCALATING here, so every server restart — and every
  // quiet night — produced a false escalation warning.
  if (recentCount < MIN_WINDOW_SAMPLE || priorCount < MIN_WINDOW_SAMPLE) {
    const txt = lang === 'EN'
      ? `Trajectory: INSUFFICIENT DATA (${recentCount} recent / ${priorCount} prior events, minimum ${MIN_WINDOW_SAMPLE} per window). No trend claim is made.`
      : `Траектория: НЕДОСТАТОЧНО ДАННЫХ (${recentCount} событий в текущем окне, ${priorCount} в предыдущем; нужно минимум ${MIN_WINDOW_SAMPLE}). Вывод о тренде не делается.`;
    return {
      direction: 'insufficient-data',
      velocity: 0, severityDelta: 0, volumeDelta: 0,
      recentThreat: Math.round(recentThreat), priorThreat: Math.round(priorThreat),
      recentCount, priorCount, sampleSize, reliability: 'low',
      velocityRange: [0, 0],
      horizonText: txt,
    };
  }

  // Direction is driven by severity. Volume is a MULTIPLIER on an existing severity move,
  // never an additive term — otherwise a pure coverage surge at flat severity (say +6 %
  // severity, +100 % volume) still adds up past the escalation threshold on its own.
  // With a multiplier, near-zero severity keeps velocity near zero no matter the volume.
  const sameDirection = severityDelta !== 0 && Math.sign(severityDelta) === Math.sign(volumeDelta);
  const reinforcement = sameDirection ? 1 + 0.3 * (Math.abs(volumeDelta) / 100) : 1;
  const velocity = Math.max(-100, Math.min(100, Math.round(severityDelta * reinforcement)));

  // Heuristic band, not a statistical interval: small samples get a wider spread.
  const halfWidth = Math.round(Math.min(45, 90 / Math.sqrt(sampleSize)));
  const velocityRange: [number, number] = [
    Math.max(-100, velocity - halfWidth),
    Math.min(100, velocity + halfWidth),
  ];

  // A move is only called when it clears its own uncertainty band.
  let direction: TrajectoryDirection = 'stable';
  if (velocity > 15 && velocityRange[0] > 0) direction = 'escalating';
  else if (velocity < -15 && velocityRange[1] < 0) direction = 'de-escalating';

  const sgn = (n: number) => `${n >= 0 ? '+' : ''}${n}%`;
  const relRU = { low: 'низкая', medium: 'средняя', high: 'высокая' }[reliability];
  const band = `${sgn(velocityRange[0])}…${sgn(velocityRange[1])}`;

  // A coverage surge at flat severity no longer drives the direction, but it is still
  // information — say so explicitly rather than letting it vanish into "stable".
  const volumeOnlySurge = direction === 'stable' && Math.abs(volumeDelta) >= 50;
  const noteRU = volumeOnlySurge
    ? volumeDelta > 0
      ? ` Объём сообщений вырос на ${sgn(volumeDelta)} без сопоставимого роста тяжести — вероятно, усиление освещения, а не обстановки.`
      : ` Объём сообщений упал на ${sgn(volumeDelta)} при неизменной тяжести — вероятно, спад освещения, а не улучшение обстановки.`
    : '';
  const noteEN = volumeOnlySurge
    ? volumeDelta > 0
      ? ` Message volume rose ${sgn(volumeDelta)} without a matching severity change — likely a coverage surge rather than a real shift.`
      : ` Message volume fell ${sgn(volumeDelta)} at unchanged severity — likely reduced coverage rather than an improving situation.`
    : '';

  const horizonRU: Record<TrajectoryDirection, string> = {
    escalating: `Траектория: ЭСКАЛАЦИЯ. Тяжесть ${sgn(severityDelta)}, объём ${sgn(volumeDelta)} (диапазон оценки ${band}, достоверность ${relRU}, ${sampleSize} событий). Рекомендуется повышенная готовность.`,
    stable: `Траектория: СТАБИЛЬНО. Тяжесть ${sgn(severityDelta)}, объём ${sgn(volumeDelta)} (диапазон ${band}, достоверность ${relRU}, ${sampleSize} событий).${noteRU} Сохраняется штатный мониторинг.`,
    'de-escalating': `Траектория: ДЕЭСКАЛАЦИЯ. Тяжесть ${sgn(severityDelta)}, объём ${sgn(volumeDelta)} (диапазон ${band}, достоверность ${relRU}, ${sampleSize} событий). Риск резкого разворота сохраняется.`,
    'insufficient-data': '',
  };
  const horizonEN: Record<TrajectoryDirection, string> = {
    escalating: `Trajectory: ESCALATING. Severity ${sgn(severityDelta)}, volume ${sgn(volumeDelta)} (range ${band}, reliability ${reliability}, ${sampleSize} events). Elevated readiness advised.`,
    stable: `Trajectory: STABLE. Severity ${sgn(severityDelta)}, volume ${sgn(volumeDelta)} (range ${band}, reliability ${reliability}, ${sampleSize} events).${noteEN} Routine monitoring maintained.`,
    'de-escalating': `Trajectory: DE-ESCALATING. Severity ${sgn(severityDelta)}, volume ${sgn(volumeDelta)} (range ${band}, reliability ${reliability}, ${sampleSize} events). Risk of sharp reversal remains.`,
    'insufficient-data': '',
  };

  return {
    direction,
    velocity,
    severityDelta,
    volumeDelta,
    recentThreat: Math.round(recentThreat),
    priorThreat: Math.round(priorThreat),
    recentCount,
    priorCount,
    sampleSize,
    reliability,
    velocityRange,
    horizonText: (lang === 'EN' ? horizonEN : horizonRU)[direction],
  };
}
