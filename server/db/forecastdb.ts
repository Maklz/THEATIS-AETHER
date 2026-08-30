// Forecast persistence via Node.js built-in SQLite (node:sqlite), mirroring the
// pattern in server/db/userdb.ts. Separate database file — forecasts are a
// distinct, independently-growing dataset from user accounts, and keeping them
// apart means neither schema migration risks the other's data.
//
// This is what makes Probability History (§8), Forecast Revision (§9) and,
// eventually, Outcome/Scoring (§17-18) possible at all. Before this file
// existed, `/api/item-metrics` recomputed a probability fresh on every request
// with nothing recorded anywhere — so the same story could show a different
// number five minutes later with no trace of what changed or why.
import fs from 'fs';
import path from 'path';
import { createRequire } from 'node:module';
import { Assessment, ProvenanceSource } from '../services/forecast/assessment';

const require = createRequire(import.meta.url);

export type ForecastStatus = 'ACTIVE' | 'EXPIRED' | 'EVALUATION' | 'OUTCOME';
export type ForecastOutcome = 'CONFIRMED' | 'PARTIALLY_CONFIRMED' | 'NOT_CONFIRMED' | 'INCONCLUSIVE';

export interface ForecastRecord {
  id: string;
  itemKey: string;
  targetStatement: string;
  targetHorizonHours: number;
  targetRegion: string | null;
  targetCategory: string | null;

  probability: number;
  probabilityLower: number;
  probabilityUpper: number;
  probabilityFactors: Assessment['probabilityFactors'];

  confidenceScore: number | null;
  confidenceComponents: Assessment['confidenceComponents'];

  baselineProbability: number;
  baselineSource: ProvenanceSource;

  independentSourceCount: number;
  totalMentionCount: number;

  modelVersion: string;
  assessmentVersion: string;

  status: ForecastStatus;
  createdAt: string;
  expiresAt: string;
  updatedAt: string;

  outcome: ForecastOutcome | null;
  outcomeReason: string | null;
  outcomeAt: string | null;
}

export interface ForecastRevisionRecord {
  id: string;
  forecastId: string;
  previousProbability: number;
  newProbability: number;
  delta: number;
  reason: string;
  createdAt: string;
}

interface ForecastRow {
  id: string; item_key: string;
  target_statement: string; target_horizon_hours: number; target_region: string | null; target_category: string | null;
  probability: number; probability_lower: number; probability_upper: number; probability_factors: string;
  confidence_score: number | null; confidence_components: string;
  baseline_probability: number; baseline_source: string;
  independent_source_count: number; total_mention_count: number;
  model_version: string; assessment_version: string;
  status: string; created_at: string; expires_at: string; updated_at: string;
  outcome: string | null; outcome_reason: string | null; outcome_at: string | null;
}

interface RevisionRow {
  id: string; forecast_id: string;
  previous_probability: number; new_probability: number; delta: number;
  reason: string; created_at: string;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
const DB_PATH = path.join(DATA_DIR, 'forecasts.sqlite');

let db: any = null;

function openDb(): any {
  try {
    const { DatabaseSync } = require('node:sqlite');
    const instance = new DatabaseSync(DB_PATH);
    instance.exec(`
      CREATE TABLE IF NOT EXISTS forecasts (
        id                       TEXT PRIMARY KEY,
        item_key                 TEXT NOT NULL,
        target_statement         TEXT NOT NULL,
        target_horizon_hours     INTEGER NOT NULL,
        target_region            TEXT,
        target_category          TEXT,
        probability              INTEGER NOT NULL,
        probability_lower        INTEGER NOT NULL,
        probability_upper        INTEGER NOT NULL,
        probability_factors      TEXT NOT NULL DEFAULT '[]',
        confidence_score         INTEGER,
        confidence_components    TEXT NOT NULL DEFAULT '[]',
        baseline_probability     INTEGER NOT NULL,
        baseline_source          TEXT NOT NULL,
        independent_source_count INTEGER NOT NULL DEFAULT 0,
        total_mention_count      INTEGER NOT NULL DEFAULT 0,
        model_version            TEXT NOT NULL,
        assessment_version       TEXT NOT NULL,
        status                   TEXT NOT NULL DEFAULT 'ACTIVE',
        created_at                TEXT NOT NULL,
        expires_at                TEXT NOT NULL,
        updated_at                TEXT NOT NULL,
        outcome                   TEXT,
        outcome_reason            TEXT,
        outcome_at                TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_forecasts_item_key ON forecasts(item_key);
      CREATE INDEX IF NOT EXISTS idx_forecasts_status ON forecasts(status);

      CREATE TABLE IF NOT EXISTS forecast_revisions (
        id                   TEXT PRIMARY KEY,
        forecast_id          TEXT NOT NULL,
        previous_probability INTEGER NOT NULL,
        new_probability      INTEGER NOT NULL,
        delta                INTEGER NOT NULL,
        reason               TEXT NOT NULL,
        created_at           TEXT NOT NULL,
        FOREIGN KEY (forecast_id) REFERENCES forecasts(id)
      );
      CREATE INDEX IF NOT EXISTS idx_revisions_forecast_id ON forecast_revisions(forecast_id);
    `);
    return instance;
  } catch (err) {
    console.warn('[ForecastDB] node:sqlite unavailable, forecasts will not persist:', (err as Error).message);
    return null;
  }
}

function getDb(): any {
  if (db === null) db = openDb();
  return db;
}

function rowToForecast(row: ForecastRow): ForecastRecord {
  return {
    id: row.id,
    itemKey: row.item_key,
    targetStatement: row.target_statement,
    targetHorizonHours: row.target_horizon_hours,
    targetRegion: row.target_region,
    targetCategory: row.target_category,
    probability: row.probability,
    probabilityLower: row.probability_lower,
    probabilityUpper: row.probability_upper,
    probabilityFactors: JSON.parse(row.probability_factors || '[]'),
    confidenceScore: row.confidence_score,
    confidenceComponents: JSON.parse(row.confidence_components || '[]'),
    baselineProbability: row.baseline_probability,
    baselineSource: row.baseline_source as ProvenanceSource,
    independentSourceCount: row.independent_source_count,
    totalMentionCount: row.total_mention_count,
    modelVersion: row.model_version,
    assessmentVersion: row.assessment_version,
    status: row.status as ForecastStatus,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    updatedAt: row.updated_at,
    outcome: row.outcome as ForecastOutcome | null,
    outcomeReason: row.outcome_reason,
    outcomeAt: row.outcome_at,
  };
}

function rowToRevision(row: RevisionRow): ForecastRevisionRecord {
  return {
    id: row.id,
    forecastId: row.forecast_id,
    previousProbability: row.previous_probability,
    newProbability: row.new_probability,
    delta: row.delta,
    reason: row.reason,
    createdAt: row.created_at,
  };
}

function newId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export const forecastDb = {
  isAvailable(): boolean {
    return getDb() !== null;
  },

  findActiveByItemKey(itemKey: string): ForecastRecord | null {
    const instance = getDb();
    if (!instance) return null;
    const row = instance.prepare(
      "SELECT * FROM forecasts WHERE item_key = ? AND status IN ('ACTIVE', 'EXPIRED') ORDER BY created_at DESC LIMIT 1"
    ).get(itemKey) as ForecastRow | undefined;
    return row ? rowToForecast(row) : null;
  },

  findById(id: string): ForecastRecord | null {
    const instance = getDb();
    if (!instance) return null;
    const row = instance.prepare('SELECT * FROM forecasts WHERE id = ?').get(id) as ForecastRow | undefined;
    return row ? rowToForecast(row) : null;
  },

  /** Creates a brand-new forecast for an item that has no active forecast yet. */
  create(itemKey: string, a: Assessment): ForecastRecord {
    const instance = getDb();
    const id = newId('fc');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + a.target.horizonHours * 3600_000).toISOString();
    if (instance) {
      instance.prepare(`
        INSERT INTO forecasts (
          id, item_key, target_statement, target_horizon_hours, target_region, target_category,
          probability, probability_lower, probability_upper, probability_factors,
          confidence_score, confidence_components,
          baseline_probability, baseline_source,
          independent_source_count, total_mention_count,
          model_version, assessment_version,
          status, created_at, expires_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?, ?)
      `).run(
        id, itemKey, a.target.statement, a.target.horizonHours, a.target.region, a.target.category,
        a.probability, a.probabilityLower, a.probabilityUpper, JSON.stringify(a.probabilityFactors),
        a.confidenceScore, JSON.stringify(a.confidenceComponents),
        a.baselineProbability, a.baselineSource,
        a.independentSourceCount, a.totalMentionCount,
        a.modelVersion, a.assessmentVersion,
        now.toISOString(), expiresAt, now.toISOString(),
      );
    }
    return {
      id, itemKey,
      targetStatement: a.target.statement, targetHorizonHours: a.target.horizonHours,
      targetRegion: a.target.region, targetCategory: a.target.category,
      probability: a.probability, probabilityLower: a.probabilityLower, probabilityUpper: a.probabilityUpper,
      probabilityFactors: a.probabilityFactors,
      confidenceScore: a.confidenceScore, confidenceComponents: a.confidenceComponents,
      baselineProbability: a.baselineProbability, baselineSource: a.baselineSource,
      independentSourceCount: a.independentSourceCount, totalMentionCount: a.totalMentionCount,
      modelVersion: a.modelVersion, assessmentVersion: a.assessmentVersion,
      status: 'ACTIVE', createdAt: now.toISOString(), expiresAt, updatedAt: now.toISOString(),
      outcome: null, outcomeReason: null, outcomeAt: null,
    };
  },

  /**
   * Applies a re-assessment to an existing forecast: updates the live row AND
   * writes an immutable revision record with the OLD value preserved. Never
   * overwrites probability in place without a paired revision row — that is
   * the whole point of §9 ("не перезаписывать 49%").
   */
  applyRevision(forecast: ForecastRecord, a: Assessment, reason: string): { forecast: ForecastRecord; revision: ForecastRevisionRecord } {
    const instance = getDb();
    const now = new Date().toISOString();
    const revision: ForecastRevisionRecord = {
      id: newId('rev'),
      forecastId: forecast.id,
      previousProbability: forecast.probability,
      newProbability: a.probability,
      delta: a.probability - forecast.probability,
      reason,
      createdAt: now,
    };
    if (instance) {
      instance.prepare(`
        INSERT INTO forecast_revisions (id, forecast_id, previous_probability, new_probability, delta, reason, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(revision.id, revision.forecastId, revision.previousProbability, revision.newProbability, revision.delta, revision.reason, revision.createdAt);

      instance.prepare(`
        UPDATE forecasts SET
          probability = ?, probability_lower = ?, probability_upper = ?, probability_factors = ?,
          confidence_score = ?, confidence_components = ?,
          independent_source_count = ?, total_mention_count = ?,
          updated_at = ?
        WHERE id = ?
      `).run(
        a.probability, a.probabilityLower, a.probabilityUpper, JSON.stringify(a.probabilityFactors),
        a.confidenceScore, JSON.stringify(a.confidenceComponents),
        a.independentSourceCount, a.totalMentionCount,
        now, forecast.id,
      );
    }
    const updated: ForecastRecord = {
      ...forecast,
      probability: a.probability, probabilityLower: a.probabilityLower, probabilityUpper: a.probabilityUpper,
      probabilityFactors: a.probabilityFactors,
      confidenceScore: a.confidenceScore, confidenceComponents: a.confidenceComponents,
      independentSourceCount: a.independentSourceCount, totalMentionCount: a.totalMentionCount,
      updatedAt: now,
    };
    return { forecast: updated, revision };
  },

  listRevisions(forecastId: string): ForecastRevisionRecord[] {
    const instance = getDb();
    if (!instance) return [];
    return (instance.prepare(
      'SELECT * FROM forecast_revisions WHERE forecast_id = ? ORDER BY created_at ASC'
    ).all(forecastId) as RevisionRow[]).map(rowToRevision);
  },

  /** Flips ACTIVE -> EXPIRED once the horizon has passed. Idempotent. */
  expireIfDue(forecast: ForecastRecord): ForecastRecord {
    if (forecast.status !== 'ACTIVE') return forecast;
    if (new Date(forecast.expiresAt).getTime() > Date.now()) return forecast;
    const instance = getDb();
    if (instance) {
      instance.prepare("UPDATE forecasts SET status = 'EXPIRED', updated_at = ? WHERE id = ?")
        .run(new Date().toISOString(), forecast.id);
    }
    return { ...forecast, status: 'EXPIRED' };
  },

  /**
   * Real historical base rate for a category, computed from resolved (OUTCOME
   * status) forecasts only. Returns null until Phase 7 (outcome evaluation)
   * exists and enough forecasts have resolved — callers must treat null as
   * "no historical baseline available", never substitute a guess.
   */
  getCategoryBaseRate(category: string): { probability: number; sampleSize: number } | null {
    const instance = getDb();
    if (!instance) return null;
    const rows = instance.prepare(
      "SELECT probability, outcome FROM forecasts WHERE target_category = ? AND status = 'OUTCOME' AND outcome IS NOT NULL"
    ).all(category) as { probability: number; outcome: string }[];
    if (rows.length === 0) return null;
    const confirmed = rows.filter(r => r.outcome === 'CONFIRMED' || r.outcome === 'PARTIALLY_CONFIRMED').length;
    return { probability: Math.round((confirmed / rows.length) * 100), sampleSize: rows.length };
  },
};
