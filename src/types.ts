export interface SystemStatus {
  telegram: SingleStatus;
  rss: SingleStatus;
  reddit: SingleStatus;
  x?: SingleStatus;
  sync: SingleStatus;
  email: SingleStatus;
  system: SingleStatus;
}

export interface SingleStatus {
  status: 'active_request' | 'wait' | 'inactive';
  text: string;
  details: string;
}

export interface NewsItem {
  key: string;
  id?: string;
  title: string;
  summary: string;
  description?: string;
  content?: string;
  source: string;
  sourceUrl: string;
  tier: string;
  publishedAt: string;
  time?: string;
  isTelegram: boolean;
  telegramChannel?: string;
  /** First image found on the source item (RSS enclosure/media:content, or a
      Telegram post's photo). Absent when the source had none — never fabricated. */
  imageUrl?: string;
  region?: string;
  threatScore?: number;
  criteria?: string[];
  importance?: 'low' | 'medium' | 'high' | 'critical' | string;
  riskLevel?: 'low' | 'medium' | 'high' | 'critical' | string;
  category?: string;
  aiTags?: string[];
  aiSummary?: string;
  _date?: number;
  _translated?: boolean;
}

export interface DailyReport {
  date: string;
  reportHtml: string;
}

export interface AlertDigest {
  id: string;
  title: string;
  summary: string;
  publishedAt: string;
  threatScore: number;
  probability: number;
  cascadeEffect: number;
  confidence: number;
  scaleScore: number;
  sourceCount: number;
  timestamp: number;
  coordinates?: string;
  region?: string;
  source?: string;
  sourceUrl?: string;
  hasImage?: boolean;
  imagePath?: string;
}

export interface SourceInfo {
  name: string;
  tier: 'S' | 'S+' | 'A' | 'B' | 'Telegram channels' | 'X' | 'Reddit';
  url?: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// THEATIS INTELLIGENCE MONITORING — shared types (server + client).
// The Monitor layer is a SENSORY layer over the existing corpus (globalNews):
// it matches normalized NewsItems against persistent monitor queries and
// produces structured intelligence signals. It never duplicates the existing
// NewsItem/Event model — signals reference the original item by `itemKey`.
// ─────────────────────────────────────────────────────────────────────────────

export type MonitorStatus = 'ACTIVE' | 'PAUSED' | 'ARCHIVED';
export type SignificanceLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type SentimentLabel = 'POSITIVE' | 'NEUTRAL' | 'NEGATIVE';
export type SourceClass =
  | 'NEWS' | 'RSS' | 'TELEGRAM' | 'REDDIT' | 'OSINT' | 'WEB'
  | 'OFFICIAL' | 'GOVERNMENT' | 'BUSINESS' | 'REGIONAL' | 'CYBER' | 'SOCIAL';

export interface MonitorQuery {
  keywords: string[];
  excludedKeywords: string[];
  additionalTerms: string[];
  entities: string[];
  topics: string[];
  sources: SourceClass[];
  languages: string[];
  countries: string[];
  regions: string[];
  timeWindow: string; // '1h' | '6h' | '24h' | '7d' | '30d'
  severityThreshold: string; // 'ALL' | 'MEDIUM' | 'HIGH' | 'CRITICAL'
  confidenceThreshold: number; // 0..100
}

export interface Monitor {
  id: string;
  ownerEmail: string | null;
  name: string;
  description: string;
  query: MonitorQuery;
  status: MonitorStatus;
  createdAt: string;
  updatedAt: string;
  lastTriggeredAt: string | null;
  // live (computed) counts, absent when not requested
  signalCount?: number;
  observationCount?: number;
  baselineEstablished?: boolean;
}

export interface MonitorSignal {
  id: string;
  monitorId: string;
  itemKey: string;
  title: string;
  summary: string;
  source: string;
  sourceUrl: string;
  sourceType: SourceClass;
  tier: string;
  publishedAt: string;
  date: number;
  isTelegram: boolean;
  language: string;
  countries: string[];
  region: string | null;
  entities: string[];
  topics: string[];
  sentiment: SentimentLabel;
  significance: number; // 0..100 composite, explainable
  significanceLevel: SignificanceLevel;
  confidence: number; // 0..100 analytical confidence
  sourceQuality: number; // 0..100
  independentConfirmations: number; // distinct non-derivative sources
  totalMentions: number;
  clusterId: string | null;
  isCanonical: boolean;
  matchedTerms: string[];
  firstSeen: string;
  lastSeen: string;
}

export interface MonitorAlert {
  id: string;
  monitorId: string;
  monitorName: string;
  type: string; // 'VOLUME_SPIKE' | 'SIGNIFICANCE' | 'NEW_ENTITY' | 'NEW_COUNTRY' | 'NEW_CONFIRMATION' | 'SENTIMENT_SHIFT' | 'NARRATIVE_SHIFT' | 'SOURCE_QUALITY' | 'CRITICAL_IOC' | 'FORECAST_CHANGE'
  severity: 'INFO' | 'WARNING' | 'HIGH' | 'CRITICAL';
  title: string;
  body: string;
  confidence: number;
  volume: number;
  independent: number;
  sourcesCount: number;
  firstDetected: string;
  createdAt: string;
  status: 'OPEN' | 'ACK' | 'RESOLVED';
}

export interface MonitorNarrative {
  id: string;
  monitorId: string;
  label: string;
  volume: number;
  changePct: number;
  sentiment: SentimentLabel;
  confidence: number;
  firstSeen: string;
  lastSeen: string;
  countries: string[];
  entities: string[];
  sources: string[];
  isEmerging: boolean;
  isShift: boolean;
}

export interface SourceProfile {
  sourceId: string;
  sourceName: string;
  sourceType: SourceClass;
  country: string;
  language: string;
  quality: number;
  historicalReliability: number;
  firstSeen: string;
  lastSeen: string;
  articleCount: number;
  uniqueEvents: number;
  confirmationRate: number;
}

export interface MonitorBaseline {
  monitorId: string;
  windowDays: number;
  avgVolume: number;
  medianVolume: number;
  stdDev: number;
  peak: number;
  low: number;
  trend: 'UP' | 'DOWN' | 'FLAT';
  computedAt: string;
}

export interface MonitorAnomaly {
  id: string;
  monitorId: string;
  metric: string; // 'VOLUME'
  currentValue: number;
  baselineValue: number;
  delta: number;
  pctChange: number;
  severity: 'ELEVATED' | 'ANOMALY' | 'HIGH';
  window: string;
  detectedAt: string;
  resolved: boolean;
}

export interface MonitorAnalytics {
  monitor: Monitor;
  empty: boolean; // true when no observations yet -> drive empty states
  baselineEstablished: boolean;
  totals: { signals: number; significant: number; anomalies: number; narratives: number; sources: number };
  timeline: { t: string; volume: number; significance: number; anomalies: number }[];
  anomalies: MonitorAnomaly[];
  narratives: MonitorNarrative[];
  sources: SourceProfile[];
  geography: { country: string; events: number; mentions: number }[];
  significanceDist: { level: SignificanceLevel; count: number }[];
  confidenceDist: { band: string; count: number }[];
  shareOfVoice: { label: string; pct: number }[];
  topics: { topic: string; volume: number }[];
}
