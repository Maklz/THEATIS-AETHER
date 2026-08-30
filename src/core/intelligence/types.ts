export interface ProbabilityMetrics {
  currentProbability: number; // 0-100
  confidence: number; // 0-100
  evidenceQuality: number; // 0-100
  uncertainty: number; // 0-100
  likelihoodTrend: 'RISING' | 'STABLE' | 'FALLING';
  predictability: 'HIGH' | 'MEDIUM' | 'LOW';
}

export interface CausalityEdge {
  id: string;
  sourceId: string;
  targetId: string;
  relationType: 'causes' | 'amplifies' | 'reduces' | 'is_consequence_of';
  weight: number; // 0.1 - 1.0
  confidence: number; // 0-100
  direction: 'forward' | 'reverse' | 'bidirectional';
  sources: string[];
  updatedAt: string;
}

export interface Scenario {
  id: string;
  name: string;
  probability: number; // 0-100
  confidence: number; // 0-100
  timeline: string; // e.g. "1-3 дня", "2-4 недели"
  indicators: string[];
  narrative: string;
}

export interface ForecastHorizon {
  horizon: '24h' | '3d' | '7d' | '30d' | '90d';
  probabilityRange: [number, number]; // [min, max]
  uncertaintyLevel: 'HIGH' | 'MEDIUM' | 'LOW';
  keyFactors: string[];
}

export interface IntelligenceRecommendation {
  id: string;
  priority: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  action: string;
  explanation: string;
  category: 'WATCHLIST' | 'ALERT' | 'MONITORING' | 'EXECUTIVE_REPORT' | 'EXPORT_PDF';
}

export interface EvidenceItem {
  id: string;
  source: string;
  reliability: number; // 0-100
  recency: number; // 0-100
  contradictionScore: number; // 0-100
  type: 'TELEGRAM' | 'RSS' | 'SATELLITE' | 'OFFICIAL' | 'OTHER';
}

export interface EarlyWarningIndicator {
  id: string;
  name: string;
  triggerEvent: string;
  probabilityImpactPercent: number; // e.g. +15%
  isTriggered: boolean;
  loggedAt?: string;
}

export interface WhatIfFactor {
  id: string;
  name: string;
  currentValue: number; // 0-100
  simulatedValue: number; // 0-100
  category: 'Sanctions' | 'CyberAttack' | 'MilitaryDeployment' | 'OilPrice' | 'CivilUnrest';
}

export interface Watchlist {
  countries: string[];
  companies: string[];
  persons: string[];
  threatActors: string[];
  technologies: string[];
  infrastructure: string[];
}

export interface AuditTrailLog {
  id: string;
  timestamp: string;
  newsId?: string;
  metricChanged: string;
  oldValue: string;
  newValue: string;
  userChanged?: boolean;
}

export interface StrategicIntelligenceDossier {
  newsId: string;
  probability: ProbabilityMetrics;
  causality: CausalityEdge[];
  scenarios: Scenario[];
  forecasts: ForecastHorizon[];
  recommendations: IntelligenceRecommendation[];
  evidenceScore: number; // 0-100
  indicators: EarlyWarningIndicator[];
  explainableAI: {
    reasons: string[];
    influentialFactors: string[];
    missingData: string[];
    whatRaises: string[];
    whatLowers: string[];
  };
  metrics: {
    strategicImpact: number;
    economicImpact: number;
    militaryImpact: number;
    politicalImpact: number;
    cyberImpact: number;
    escalationRisk: number;
    cascadeRisk: number;
    novelty: number;
    informationCompleteness: number;
    volatility: number;
    monitoringPriority: 'URGENT' | 'HIGH' | 'ROUTINE';
  };
}
