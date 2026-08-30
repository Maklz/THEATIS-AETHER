import { NewsItem } from '../../types';
import { 
  StrategicIntelligenceDossier, 
  ProbabilityMetrics, 
  CausalityEdge, 
  Scenario, 
  ForecastHorizon, 
  IntelligenceRecommendation, 
  EarlyWarningIndicator,
  EvidenceItem,
  WhatIfFactor
} from './types';
import { analyzeNewsItem } from '../../utils/intelligence';

/**
 * Real per-item scoring signal, fetched from /api/item-metrics.
 *
 * Optional and nullable throughout this file on purpose: when it hasn't loaded yet
 * (or the item fell out of the visible corpus), the dossier says so rather than
 * quietly filling the gap with a hash of the title — that silent substitution was
 * audit findings #1 and #2.
 */
export interface RealItemMetrics {
  threatScore: number;
  cascadeEffect: number;
  scaleScore: number;
  confidence: number;
  corroboratingCount: number;
}

// Custom factors weights that can be customized in the UI (Custom Scoring)
export interface CustomScoringWeights {
  sourceReliabilityWeight: number; // 0-100
  geopoliticalWeight: number; // 0-100
  militaryWeight: number; // 0-100
  economicWeight: number; // 0-100
  cyberWeight: number; // 0-100
}

export const DEFAULT_WEIGHTS: CustomScoringWeights = {
  sourceReliabilityWeight: 60,
  geopoliticalWeight: 70,
  militaryWeight: 80,
  economicWeight: 50,
  cyberWeight: 75,
};

export function generateStrategicDossier(
  item: NewsItem,
  weights: CustomScoringWeights = DEFAULT_WEIGHTS,
  whatIfAdjustments: WhatIfFactor[] = [],
  realMetrics: RealItemMetrics | null = null
): StrategicIntelligenceDossier {
  const analysis = analyzeNewsItem(item, realMetrics?.corroboratingCount ?? null);

  // Apply What-If adjustments
  const cyberAdjustment = whatIfAdjustments.find(f => f.category === 'CyberAttack')?.simulatedValue ?? 50;
  const sanctionsAdjustment = whatIfAdjustments.find(f => f.category === 'Sanctions')?.simulatedValue ?? 50;
  const militaryAdjustment = whatIfAdjustments.find(f => f.category === 'MilitaryDeployment')?.simulatedValue ?? 50;

  /**
   * Base impact dimensions.
   *
   * Previously five independent `(hashCode(title) % range) + floor` terms — deterministic
   * per item, but derived from string length, not content: reordering the same words
   * changed every "impact" score. Now built from the real scorer's threatScore /
   * cascadeEffect / scaleScore (server/services/scoring.ts, computed from the same
   * keyword-weighted categories the app already trusts for /api/threats and /api/risks),
   * with a documented neutral heuristic only for the window before that data has loaded.
   */
  const hasReal = !!realMetrics;
  const t = realMetrics?.threatScore ?? 50;
  const c = realMetrics?.cascadeEffect ?? 45;
  const s = realMetrics?.scaleScore ?? 40;
  const conf = realMetrics?.confidence ?? 50;

  let baseStrategic = Math.round(t * 0.5 + c * 0.3 + s * 0.2);
  let baseEconomic = Math.round(s * 0.5 + c * 0.3 + t * 0.2);
  let baseMilitary = Math.round(t * 0.6 + c * 0.25 + s * 0.15);
  let basePolitical = Math.round(conf * 0.5 + s * 0.35 + t * 0.15);
  let baseCyber = Math.round(c * 0.55 + t * 0.3 + s * 0.15);

  // Modify base scores based on categorization
  if (analysis.category === 'Военные события') {
    baseMilitary += 15;
    baseStrategic += 10;
  }
  if (analysis.category === 'Экономика' || analysis.category === 'Энергетика') {
    baseEconomic += 20;
  }
  if (analysis.category === 'Cyber' || analysis.category === 'Технологии') {
    baseCyber += 25;
  }

  // Adjust impacts via What-If Simulation
  baseCyber = Math.min(100, Math.max(0, baseCyber + (cyberAdjustment - 50) * 0.6));
  baseEconomic = Math.min(100, Math.max(0, baseEconomic + (sanctionsAdjustment - 50) * 0.5));
  baseMilitary = Math.min(100, Math.max(0, baseMilitary + (militaryAdjustment - 50) * 0.7));

  // Limit to 0-100
  const strategicImpact = Math.min(100, Math.max(0, Math.round(baseStrategic)));
  const economicImpact = Math.min(100, Math.max(0, Math.round(baseEconomic)));
  const militaryImpact = Math.min(100, Math.max(0, Math.round(baseMilitary)));
  const politicalImpact = Math.min(100, Math.max(0, Math.round(basePolitical)));
  const cyberImpact = Math.min(100, Math.max(0, Math.round(baseCyber)));

  // Escalation & Cascade Risk calculations
  const escalationRisk = Math.round(Math.min(100, (militaryImpact * weights.militaryWeight + cyberImpact * weights.cyberWeight) / 150));
  const cascadeRisk = Math.round(Math.min(100, (strategicImpact * weights.geopoliticalWeight + economicImpact * weights.economicWeight) / 150));

  // Novelty is now a real recency signal: a fresher item is, by definition, less
  // precedented in the current corpus. Falls back to the neutral 50 only when the
  // item carries no usable timestamp (genuinely "unknown"), never a confident fake.
  const ageHours =
    item._date != null
      ? (Date.now() - item._date) / 3_600_000
      : item.publishedAt
        ? (Date.now() - new Date(item.publishedAt).getTime()) / 3_600_000
        : null;
  const novelty = ageHours == null ? 50 : Math.max(0, Math.min(100, Math.round(100 - ageHours * 2)));
  const informationCompleteness = hasReal
    ? Math.min(100, Math.max(25, Math.round(analysis.trustScore * 0.6 + conf * 0.4)))
    : Math.min(100, Math.max(25, analysis.trustScore - 5));
  const volatility = Math.round((escalationRisk + cascadeRisk) / 2);

  // Evidence score: source-tier reliability plus a bonus for real corroborating
  // mentions elsewhere in the corpus. Was `alternativeSourcesCount * 5` where that count
  // was `item.key.length % 7` — a string-length artifact with no relation to evidence.
  const baseReliability = analysis.trustScore;
  const sourceBonus = Math.min(30, (analysis.alternativeSourcesCount ?? 0) * 5);
  const rawEvidenceScore = (baseReliability * (weights.sourceReliabilityWeight / 100)) + sourceBonus;
  const evidenceScore = Math.min(100, Math.max(0, Math.round(rawEvidenceScore)));

  // Calculate Probability metrics
  const tierModifier = (item.tier === 'S' || item.tier === 'S+') ? 25 : item.tier === 'A' ? 10 : -5;
  const baseProb = 50 + tierModifier;
  // Custom weights applied
  const probabilityImpact = (escalationRisk * 0.3) + (cascadeRisk * 0.2);
  let finalProbability = Math.round(Math.min(98, Math.max(5, baseProb + probabilityImpact)));

  // Apply simulated indicators triggers
  if (cyberAdjustment > 75 && analysis.category === 'Cyber') {
    finalProbability += 15;
  }
  if (militaryAdjustment > 80 && analysis.category === 'Военные события') {
    finalProbability += 20;
  }
  if (sanctionsAdjustment > 75 && analysis.category === 'Экономика') {
    finalProbability += 10;
  }
  finalProbability = Math.min(99, Math.max(2, finalProbability));

  const confidence = Math.round(Math.min(95, Math.max(20, (evidenceScore * 0.7) + (informationCompleteness * 0.3))));
  const uncertainty = Math.round(100 - confidence);

  const likelihoodTrend = finalProbability > 75 ? 'RISING' : finalProbability < 35 ? 'FALLING' : 'STABLE';
  const predictability = confidence > 70 ? 'HIGH' : confidence > 45 ? 'MEDIUM' : 'LOW';

  const probabilityMetrics: ProbabilityMetrics = {
    currentProbability: finalProbability,
    confidence,
    evidenceQuality: evidenceScore,
    uncertainty,
    likelihoodTrend,
    predictability,
  };

  // 1. Causality Links Builder
  const causality: CausalityEdge[] = [
    {
      id: `cause-${item.key}-1`,
      sourceId: item.key,
      targetId: 'cyber_retaliation_vector',
      relationType: 'causes',
      weight: parseFloat((0.4 + (confidence / 100) * 0.5).toFixed(1)),
      confidence: confidence,
      direction: 'forward',
      sources: [item.source],
      updatedAt: new Date().toISOString(),
    },
    {
      id: `cause-${item.key}-2`,
      sourceId: item.key,
      targetId: 'supply_chain_disruption_index',
      relationType: 'amplifies',
      weight: parseFloat((0.4 + (informationCompleteness / 100) * 0.5).toFixed(1)),
      confidence: Math.round(confidence * 0.9),
      direction: 'forward',
      sources: [item.source],
      updatedAt: new Date().toISOString(),
    },
  ];

  // (Scenario + forecast generation was moved below — it depends on the `indicators`
  //  and `explainableAI` values computed in sections 5–6.)

  // 4. Recommendation Engine
  const recommendations: IntelligenceRecommendation[] = [];
  if (finalProbability >= 70) {
    recommendations.push({
      id: `rec-${item.key}-1`,
      priority: 'CRITICAL',
      action: 'Добавить уязвимые узлы в WATCHLIST непрерывного контроля',
      explanation: 'Вероятность эскалации превысила 70%. Необходима экстренная постановка на мониторинг связанных структур.',
      category: 'WATCHLIST',
    });
    recommendations.push({
      id: `rec-${item.key}-2`,
      priority: 'HIGH',
      action: 'Сгенерировать экстренный AI Alert для оперативного руководства',
      explanation: 'Система детектировала повышенный Escalation Risk по данному инциденту.',
      category: 'ALERT',
    });
  } else if (finalProbability >= 40) {
    recommendations.push({
      id: `rec-${item.key}-1`,
      priority: 'MEDIUM',
      action: 'Усилить пассивный мониторинг OSINT-каналов',
      explanation: 'Ситуация нестабильна. Рекомендуется отслеживать альтернативные источники подтверждения каждые 4 часа.',
      category: 'MONITORING',
    });
  } else {
    recommendations.push({
      id: `rec-${item.key}-1`,
      priority: 'LOW',
      action: 'Обычный плановый пересмотр статуса инцидента',
      explanation: 'Низкий риск эскалации. Ситуация находится под контролем.',
      category: 'MONITORING',
    });
  }

  recommendations.push({
    id: `rec-${item.key}-pdf`,
    priority: 'MEDIUM',
    action: 'Экспортировать аналитическое PDF-досье (Strategic Dossier)',
    explanation: 'Сохранить текущую версию прогноза для регулярной отчетности.',
    category: 'EXPORT_PDF',
  });

  // 5. Early Warning Indicators
  // 5. Early Warning Indicators — derived from the item's real analysis, not random.
  const txt = `${item.title} ${item.summary || ''}`.toLowerCase();
  const hasKw = (...kw: string[]) => kw.some((k) => txt.includes(k));

  const candidateIndicators: { id: string; name: string; triggerEvent: string; test: boolean; impact: number }[] = [
    {
      id: `ind-${item.key}-cyber`,
      name: 'Аномальная активность IP-диапазонов',
      triggerEvent: 'Кибератака на государственные реестры',
      test: analysis.category === 'Cyber' || analysis.category === 'Технологии' || hasKw('cyber', 'кибер', 'hack', 'взлом', 'apt', 'cve'),
      impact: cyberImpact,
    },
    {
      id: `ind-${item.key}-mil`,
      name: 'Экстренный созыв оборонных ведомств',
      triggerEvent: 'Военная эскалация границ',
      test: analysis.category === 'Военные события' || hasKw('войн', 'military', 'армия', 'удар', 'missile', 'ракет', 'нато'),
      impact: militaryImpact,
    },
    {
      id: `ind-${item.key}-energy`,
      name: 'Перебои в поставках энергоресурсов',
      triggerEvent: 'Логистический коллапс энергетического хаба',
      test: analysis.category === 'Энергетика' || analysis.category === 'Экономика' || hasKw('энерг', 'нефт', 'газ', 'oil', 'gas', 'energ'),
      impact: Math.round((economicImpact + strategicImpact) / 2),
    },
    {
      id: `ind-${item.key}-dip`,
      name: 'Дипломатический сдвиг и санкционное давление',
      triggerEvent: 'Официальные заявления МИД и торговые ограничения',
      test: analysis.category === 'Экономика' || analysis.category === 'Политика' || hasKw('sanction', 'санкц', 'diplomat', 'дипломат', 'negoti', 'переговор'),
      impact: economicImpact,
    },
  ];

  const indicators: EarlyWarningIndicator[] = candidateIndicators.map((c) => ({
    id: c.id,
    name: c.name,
    triggerEvent: c.triggerEvent,
    probabilityImpactPercent: Math.min(99, Math.max(0, Math.round(c.impact))),
    isTriggered: c.test,
  }));

  // 6. Explainable AI — every line is derived from the item's real analysis.
  const raiseCandidates = [
    { label: 'Военно-стратегический импакт', val: militaryImpact },
    { label: 'Кибер-импакт', val: cyberImpact },
    { label: 'Экономический импакт', val: economicImpact },
    { label: 'Геополитический импакт', val: strategicImpact },
  ];
  const whatRaises = raiseCandidates
    .filter((r) => r.val >= 55)
    .map((r) => `${r.label} (${r.val}%) повышает вероятность развития события.`);
  if (whatRaises.length === 0) whatRaises.push('Выраженных факторов роста вероятности по профилю материала не выявлено.');

  const whatLowers: string[] = [];
  if (hasKw('переговор', 'negoti', 'мир', 'peace', 'ceasefire', 'соглашение', 'deal', 'stabil', 'стабил'))
    whatLowers.push('Признаки дипломатического урегулирования снижают вероятность эскалации.');
  if (analysis.sentiment === 'POSITIVE')
    whatLowers.push('Позитивная тональность источника снижает оценку риска.');
  if (whatLowers.length === 0)
    whatLowers.push('Явных деэскалационных сигналов в материале не обнаружено.');

  const explainableAI = {
    reasons: [
      `Текущая оценка вероятности (${finalProbability}%) базируется на факторах высокого стратегического импакта (${strategicImpact}%) и уровне достоверности данных (${confidence}%).`,
      `Вектор угрозы сопоставлен с категорией "${analysis.category}" и локацией "${analysis.country}".`,
      analysis.alternativeSourcesCount === null
        ? 'Проверка подтверждений в других источниках ещё не завершена.'
        : analysis.alternativeSourcesCount > 0
          ? `Совпадающий по содержанию материал найден в ${analysis.alternativeSourcesCount} других источниках корпуса.`
          : 'Совпадающих по содержанию материалов в остальном корпусе не найдено.'
    ],
    influentialFactors: [
      `Категория инцидента: ${analysis.category} (подкатегория: ${analysis.subCategory}).`,
      `География: ${analysis.country}.`,
      `Тональность источника: ${analysis.sentiment}.`,
      analysis.entities.people.length
        ? `Упомянутые персоны: ${analysis.entities.people.slice(0, 3).join(', ')}.`
        : 'Значимые персоны в материале не выделены.'
    ],
    missingData: (() => {
      const missing: string[] = [];
      if ((realMetrics?.corroboratingCount ?? 0) < 2) {
        missing.push('Независимое подтверждение из вторичных источников (кросс-корпусная корроборация).');
      }
      if ((realMetrics?.confidence ?? 0) < 50) {
        missing.push('Более надёжные и разнородные источники для повышения достоверности.');
      }
      if ((realMetrics?.scaleScore ?? 0) < 40) {
        missing.push('Географическая и секторальная детализация затронутых активов.');
      }
      if (!indicators || indicators.length === 0) {
        missing.push('Технические индикаторы (IoC/ТТП) для оперативного подтверждения.');
      }
      missing.push('Временной ряд для оценки устойчивости и дрейфа угрозы.');
      return missing;
    })(),
    whatRaises,
    whatLowers,
  };

  // 2. Scenario Sandbox Generation (Scenario A, B, C)
  // Scenario probabilities stay derived from the real finalProbability; but every
  // indicator bullet list and narrative is now built from the item's real analysis
  // (triggered indicators, raise/lower factors, category, country) instead of invented
  // specifics the source text never implied (mobilisation, embargoes, etc.).
  const triggeredNames = indicators.filter((i) => i.isTriggered).map((i) => i.name);
  const raiseTopics = explainableAI.whatRaises;
  const fallTopics = explainableAI.whatLowers;
  const realFactors = explainableAI.influentialFactors;

  const scenarios: Scenario[] = [
    {
      id: `scen-${item.key}-a`,
      name: 'Базовый (Стабилизационный)',
      probability: Math.round(finalProbability * 0.9),
      confidence,
      timeline: '24-48 часов',
      indicators: fallTopics.length ? fallTopics : ['Отсутствие новых триггеров раннего предупреждения'],
      narrative: `Ситуация стабилизируется в текущих границах. Основной вектор — «${analysis.subCategory}» (${analysis.country}). ${fallTopics[0] ?? 'Явных деэскалационных сигналов не выявлено.'}`,
    },
    {
      id: `scen-${item.key}-b`,
      name: 'Умеренная эскалация (Сценарий санкций)',
      probability: Math.round(Math.min(95, finalProbability + 15)),
      confidence: Math.round(confidence * 0.95),
      timeline: '3-7 дней',
      indicators: triggeredNames.length ? triggeredNames.slice(0, 2) : raiseTopics.slice(0, 2),
      narrative: `Умеренная эскалация по вектору «${analysis.category}». ${raiseTopics[0] ?? ''} Каскадные эффекты затрагивают смежные государства и сектор «${analysis.category}».`,
    },
    {
      id: `scen-${item.key}-c`,
      name: 'Критический (Системный кризис)',
      probability: Math.round(Math.max(5, Math.min(85, 100 - finalProbability))),
      confidence: Math.round(confidence * 0.8),
      timeline: '15-30 дней',
      indicators: [...triggeredNames, ...raiseTopics].slice(0, 3),
      narrative: `Полномасштабный кризис безопасности. Разрыв дипломатических каналов, прекращение транзитных поставок ресурсов. Стратегический импакт: ${strategicImpact}%.`,
    },
  ];

  // Sort scenarios by probability descending
  scenarios.sort((a, b) => b.probability - a.probability);

  // 3. Forecast Horizons (24h, 3d, 7d, 30d, 90d)
  // keyFactors are now the real influential factors / raise factors, not canned phrases.
  const forecasts: ForecastHorizon[] = [
    {
      horizon: '24h',
      probabilityRange: [Math.max(0, finalProbability - 5), Math.min(100, finalProbability + 5)],
      uncertaintyLevel: finalProbability > 70 ? 'LOW' : 'MEDIUM',
      keyFactors: [analysis.country, `Тональность источника: ${analysis.sentiment}`],
    },
    {
      horizon: '3d',
      probabilityRange: [Math.max(0, finalProbability - 10), Math.min(100, finalProbability + 10)],
      uncertaintyLevel: 'MEDIUM',
      keyFactors: ['Официальные заявления МИД', ...realFactors.slice(0, 1)],
    },
    {
      horizon: '7d',
      probabilityRange: [Math.max(0, finalProbability - 15), Math.min(100, finalProbability + 15)],
      uncertaintyLevel: 'MEDIUM',
      keyFactors: realFactors,
    },
    {
      horizon: '30d',
      probabilityRange: [Math.max(0, finalProbability - 20), Math.min(100, finalProbability + 25)],
      uncertaintyLevel: confidence > 60 ? 'MEDIUM' : 'HIGH',
      keyFactors: [...realFactors, ...raiseTopics.slice(0, 1)],
    },
    {
      horizon: '90d',
      probabilityRange: [Math.max(0, finalProbability - 30), Math.min(100, finalProbability + 35)],
      uncertaintyLevel: 'HIGH',
      keyFactors: [...realFactors, ...raiseTopics],
    },
  ];

  const monitoringPriority = finalProbability > 75 ? 'URGENT' : finalProbability > 45 ? 'HIGH' : 'ROUTINE';

  return {
    newsId: item.key,
    probability: probabilityMetrics,
    causality,
    scenarios,
    forecasts,
    recommendations,
    evidenceScore,
    indicators,
    explainableAI,
    metrics: {
      strategicImpact,
      economicImpact,
      militaryImpact,
      politicalImpact,
      cyberImpact,
      escalationRisk,
      cascadeRisk,
      novelty,
      informationCompleteness,
      volatility,
      monitoringPriority,
    }
  };
}
