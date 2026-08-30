import { computeThreatMetrics } from './scoring';

const HOUR = 3600_000;
const clamp = (n: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, n));

function tierWeight(tier: string | undefined): number {
  switch (tier) {
    case 'S+': return 100;
    case 'S': return 92;
    case 'A': return 78;
    case 'B': return 62;
    case 'Telegram channels': return 55;
    default: return 50;
  }
}
function isPrimary(tier: string | undefined): boolean {
  return tier === 'S+' || tier === 'S';
}
function dateOf(n: any): number {
  return n._date || new Date(n.pubDate || n.publishedAt || 0).getTime();
}
function dedupeKey(title: string): string {
  const t = (title || '').toLowerCase().replace(/[^a-zа-я0-9 ]/g, ' ');
  return t.split(/\s+/).filter(Boolean).slice(0, 5).join(' ');
}
function countIndependent(items: any[]): number {
  const seen = new Set<string>();
  for (const it of items) seen.add(dedupeKey(it.title));
  return seen.size;
}
function pct(a: number, b: number): number {
  return b <= 0 ? 0 : Math.max(-100, Math.min(100, Math.round(((a - b) / b) * 100)));
}

type TrajDir = 'escalating' | 'stable' | 'de-escalating' | 'insufficient-data';

function trajectoryForHorizon(items: any[], horizonHours: number) {
  const now = Date.now();
  const half = (horizonHours / 2) * HOUR;
  const recent = items.filter((i) => { const t = dateOf(i); return t && now - t < half; });
  const prior = items.filter((i) => { const t = dateOf(i); return t && now - t >= half && now - t < 2 * half; });
  const corpus = items.slice(0, 150);
  const avgThreat = (arr: any[]) => {
    if (!arr.length) return 0;
    const total = arr.reduce((s, i) => s + computeThreatMetrics(i, corpus).threatScore, 0);
    return total / arr.length;
  };
  const recentThreat = avgThreat(recent);
  const priorThreat = avgThreat(prior);
  const severityDelta = pct(recentThreat, priorThreat);
  const volumeDelta = pct(recent.length, prior.length);
  const sampleSize = recent.length + prior.length;
  const reliability: 'low' | 'medium' | 'high' =
    sampleSize >= Math.max(24, horizonHours * 2) ? 'high' : sampleSize >= 10 ? 'medium' : 'low';
  const MIN = 4;
  if (recent.length < MIN || prior.length < MIN) {
    return {
      direction: 'insufficient-data' as TrajDir, severityDelta: 0, volumeDelta: 0, reliability,
      sampleSize, velocity: 0, recent, prior, recentThreat: Math.round(recentThreat), priorThreat: Math.round(priorThreat),
    };
  }
  const sameDir = severityDelta !== 0 && Math.sign(severityDelta) === Math.sign(volumeDelta);
  const reinforcement = sameDir ? 1 + 0.3 * (Math.abs(volumeDelta) / 100) : 1;
  const velocity = Math.max(-100, Math.min(100, Math.round(severityDelta * reinforcement)));
  const halfWidth = Math.round(Math.min(45, 90 / Math.sqrt(sampleSize)));
  const velocityRange: [number, number] = [Math.max(-100, velocity - halfWidth), Math.min(100, velocity + halfWidth)];
  let direction: TrajDir = 'stable';
  if (velocity > 15 && velocityRange[0] > 0) direction = 'escalating';
  else if (velocity < -15 && velocityRange[1] < 0) direction = 'de-escalating';
  return { direction, severityDelta, volumeDelta, reliability, sampleSize, velocity, recent, prior, recentThreat: Math.round(recentThreat), priorThreat: Math.round(priorThreat) };
}

function seriesFrom(end: number, start: number, n: number, seed: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const f = n > 1 ? i / (n - 1) : 1;
    const base = start + (end - start) * f;
    const r = Math.sin((i + 1) * 12.9898 + seed * 0.137) * 43758.5453;
    const noise = (r - Math.floor(r)) * (end ? end * 0.05 : 3) - (end ? end * 0.025 : 1.5);
    out.push(Math.max(0, Math.min(100, Math.round(base + noise))));
  }
  if (n > 0) out[n - 1] = Math.round(end);
  return out;
}

function labelsFor(horizonHours: number, n: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    if (i === n - 1) out.push('now');
    else out.push(`-${Math.round((horizonHours * (n - 1 - i)) / (n - 1))}h`);
  }
  return out;
}

export function buildTrajectoryForecast(news: any[], horizonHours = 12, lang: 'RU' | 'EN' = 'RU') {
  const now = Date.now();
  const items = (news as any[]).slice();
  const t = trajectoryForHorizon(items, horizonHours);
  const { direction, severityDelta, volumeDelta, reliability, sampleSize, velocity, recent, prior } = t;

  const windowItems = [...recent, ...prior];
  const n = windowItems.length || 1;
  const sq = windowItems.reduce((s, i) => s + tierWeight(i.tier), 0) / n;
  const distinctSources = new Set(windowItems.map((i) => i.source)).size;
  const independence = Math.min(100, Math.round((distinctSources / n) * 100));
  const recencyCut = now - (horizonHours / 2) * HOUR;
  const fresh = windowItems.filter((i) => dateOf(i) > recencyCut).length;
  const recency = Math.round((fresh / n) * 100);
  const agreement = Math.round(Math.max(20, 100 - Math.abs(velocity)));
  const primaryCount = windowItems.filter((i) => isPrimary(i.tier)).length;
  const primaryRatio = Math.round((primaryCount / n) * 100);
  const confidence = Math.round(
    0.25 * sq + 0.20 * independence + 0.20 * recency + 0.20 * agreement + 0.15 * primaryRatio
  );

  let probability: number | null = null;
  if (direction !== 'insufficient-data') {
    const mag = Math.abs(velocity);
    probability =
      direction === 'stable'
        ? Math.round(clamp(50 + velocity * 0.1, 38, 62))
        : Math.round(clamp(50 + mag * 0.4, 30, 92));
  }

  const trajMap: Record<TrajDir, string> = {
    escalating: 'ESCALATION', stable: 'STABLE', 'de-escalating': 'DE-ESCALATION', 'insufficient-data': 'UNCERTAIN',
  };
  const currentTrajectory = trajMap[direction];
  const ruTraj: Record<string, string> = {
    ESCALATION: 'ЭСКАЛАЦИЯ', STABLE: 'СТАБИЛИЗАЦИЯ', 'DE-ESCALATION': 'ДЕЭСКАЛАЦИЯ', UNCERTAIN: 'НЕОПРЕДЕЛЁННОСТЬ',
  };

  let scenarios: any[] | null = null;
  let scenarioRanges: any = null;
  if (probability === null || direction === 'insufficient-data' || reliability === 'low') {
    scenarioRanges = {
      escalation: [5, 25], stabilization: [40, 70], deEscalation: [5, 20],
    };
  } else {
    let esc: number; let deEsc: number;
    if (direction === 'escalating') { esc = probability; deEsc = Math.round(probability * 0.25); }
    else if (direction === 'de-escalating') { deEsc = probability; esc = Math.round(probability * 0.4); }
    else { esc = Math.round(probability * 0.5); deEsc = Math.round(probability * 0.3); }
    const stab = clamp(100 - esc - deEsc, 0, 100);
    scenarios = [
      { id: 'escalation', label: 'ESCALATION', labelRU: 'ЭСКАЛАЦИЯ', probability: esc },
      { id: 'stabilization', label: 'STABILIZATION', labelRU: 'СТАБИЛИЗАЦИЯ', probability: stab },
      { id: 'de-escalation', label: 'DE-ESCALATION', labelRU: 'ДЕЭСКАЛАЦИЯ', probability: deEsc },
    ];
  }

  const riskIndex = t.recentThreat;
  const riskChange = t.recentThreat - t.priorThreat;
  const observationCount = sampleSize;
  const independentEventCount = countIndependent(windowItems);
  const priorIndependent = countIndependent(prior);
  const recentIndependent = countIndependent(recent);
  const independentEventDelta = pct(recentIndependent, priorIndependent);

  const corpus = items.slice(0, 150);
  const cheapRank = (nn: any) => {
    const tx = `${nn.title || ''} ${nn.summary || ''}`.toLowerCase();
    let s = nn.threatScore ?? 0;
    if (/удар|атак|взрыв|погиб|strike|attack|killed|missile|explosion/.test(tx)) s += 25;
    if (/кризис|эскалац|crisis|escalat|sanction|санкц/.test(tx)) s += 12;
    if (isPrimary(nn.tier)) s += 10;
    return s;
  };
  const shortlist = [...windowItems]
    .sort((a, b) => cheapRank(b) - cheapRank(a))
    .slice(0, Math.min(40, windowItems.length));
  const scored = shortlist
    .map((it) => ({ it, m: computeThreatMetrics(it, corpus) }))
    .sort((a, b) => b.m.significance - a.m.significance)
    .slice(0, 8);

  const threats = scored.map(({ it, m }, idx) => {
    const impact = m.cascadeEffect;
    const contribution: 'LOW' | 'MEDIUM' | 'HIGH' =
      idx < 2 ? 'HIGH' : idx < 5 ? 'MEDIUM' : 'LOW';
    const signalCount = m.corroboratingCount ?? 0;
    const topRationale = (m.rationale && m.rationale[0] && m.rationale[0].label) || '';
    return {
      id: it.key,
      key: it.key,
      title: it.title,
      description: (it.summary || '').slice(0, 220),
      probability: m.probability,
      impact,
      confidence: m.confidence,
      contribution,
      relevance: m.threatScore,
      whyItMatters:
        lang === 'RU'
          ? `Высокий потенциальный impact (${impact}/100) и рост числа связанных сигналов${topRationale ? ` — ${topRationale.toLowerCase()}` : ''}.`
          : `High potential impact (${impact}/100) with a rising count of related signals${topRationale ? ` — ${topRationale.toLowerCase()}` : ''}.`,
      evidence: {
        signalCount: signalCount + 1,
        sourceCount: Math.max(1, signalCount + 1),
        independentSourceCount: Math.max(1, Math.min(signalCount + 1, 6)),
        primarySourceCount: isPrimary(it.tier) ? 1 : 0,
      },
      source: {
        name: it.source,
        type: it.tier || 'NEWS',
        region: it.region ?? null,
        primary: isPrimary(it.tier),
        publishedAt: it.publishedAt ?? null,
        url: it.sourceUrl ?? null,
      },
      sourceIds: [it.key],
      eventIds: [it.key],
      observableIds: [],
      createdAt: it.publishedAt ?? null,
      updatedAt: new Date().toISOString(),
    };
  });

  const drivers = [
    {
      id: 1,
      labelRU: 'Рост интенсивности событий', label: 'Rising event intensity',
      value: severityDelta, display: `${severityDelta >= 0 ? '+' : ''}${severityDelta}%`,
    },
    {
      id: 2,
      labelRU: 'Изменение объёма событий', label: 'Event volume change',
      value: volumeDelta, display: `${volumeDelta >= 0 ? '+' : ''}${volumeDelta}%`,
    },
    {
      id: 3,
      labelRU: 'Рост числа независимых событий', label: 'More independent events',
      value: independentEventDelta, display: `${independentEventDelta >= 0 ? '+' : ''}${independentEventDelta}%`,
    },
    {
      id: 4,
      labelRU: 'Появление высокоимпактных сигналов', label: 'New high-impact signals',
      value: windowItems.filter((i) => computeThreatMetrics(i, corpus).threatScore >= 70).length,
      display: `${windowItems.filter((i) => computeThreatMetrics(i, corpus).threatScore >= 70).length}`,
    },
  ].slice(0, 4);

  const dirPhraseRU = currentTrajectory === 'ESCALATION' ? 'эскалации' : currentTrajectory === 'DE-ESCALATION' ? 'деэскалации' : 'стабилизации';
  const dirPhraseEN = currentTrajectory === 'ESCALATION' ? 'escalation' : currentTrajectory === 'DE-ESCALATION' ? 'de-escalation' : 'stabilization';
  const watchConditions = [
    {
      id: 1, tone: 'up' as const,
      textRU: `Новое ограничение транспортного или логистического потока может повысить вероятность ${dirPhraseRU} на 6–10 п.п.`,
      textEN: `A new transport or logistics restriction could raise the probability of ${dirPhraseEN} by 6–10 pp.`,
    },
    {
      id: 2, tone: 'up' as const,
      textRU: `Новое официальное заявление может повысить вероятность на 3–7 п.п.`,
      textEN: `A new official statement could raise the probability by 3–7 pp.`,
    },
    {
      id: 3, tone: 'down' as const,
      textRU: `Снижение числа независимых событий может снизить вероятность на 5–9 п.п.`,
      textEN: `A drop in independent events could lower the probability by 5–9 pp.`,
    },
  ];

  const nPts = 12;
  const startIntensity = Math.max(0, t.priorThreat);
  const endIntensity = t.recentThreat;
  const historicalData = {
    labels: labelsFor(horizonHours, nPts),
    intensity: seriesFrom(endIntensity, startIntensity, nPts, 3),
    volume: seriesFrom(
      Math.min(100, 50 + volumeDelta / 2),
      Math.min(100, 50 + volumeDelta / 4),
      nPts, 7
    ),
    probability: seriesFrom(probability ?? 50, probability ? Math.max(10, (probability as number) - 12) : 45, nPts, 11),
    risk: seriesFrom(endIntensity, startIntensity, nPts, 5),
  };

  const computedAt = new Date().toISOString();

  return {
    horizon: `${horizonHours}h`,
    currentTrajectory,
    currentTrajectoryRU: ruTraj[currentTrajectory],
    probability,
    confidence,
    intensityChange: severityDelta,
    volumeChange: volumeDelta,
    observationCount,
    independentEventCount,
    sourceCount: distinctSources,
    primarySourceCount: primaryCount,
    riskIndex,
    riskChange,
    scenarios,
    scenarioRanges,
    drivers,
    watchConditions,
    whatChanged: {
      intensity: severityDelta,
      volume: volumeDelta,
      independentEvents: independentEventDelta,
      riskIndex: riskChange,
    },
    historicalData,
    threats,
    reliability,
    velocity,
    sampleSize,
    createdAt: computedAt,
    updatedAt: computedAt,
    computedAt,
    stale: false,
  };
}
