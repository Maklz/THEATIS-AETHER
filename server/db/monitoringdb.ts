// THEATIS Intelligence Monitoring — persistence layer.
//
// Mirrors the node:sqlite pattern from server/db/forecastdb.ts (separate DB
// file under data/, JSON-serialised complex columns, graceful no-op when
// node:sqlite is unavailable). Holds the Monitor layer's own entities:
//   monitors, monitor_signals, monitor_alerts, monitor_narratives,
//   monitor_source_profiles, monitor_baselines, monitor_anomalies,
//   monitor_topic_metrics.
//
// This is NOT a second event/source model: monitor_signals reference the
// original corpus item by `item_key` and the existing THEATIS Event/Sources
// remain the system of record. The Monitor layer is a sensory/index layer.
import fs from 'fs';
import path from 'path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

export const MONITOR_STATUSES = ['ACTIVE', 'PAUSED', 'ARCHIVED'] as const;

function nowIso(): string {
  return new Date().toISOString();
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
const DB_PATH = path.join(DATA_DIR, 'monitoring.sqlite');

let db: any = null;

function openDb(): any {
  try {
    const { DatabaseSync } = require('node:sqlite');
    const instance = new DatabaseSync(DB_PATH);
    instance.exec(`
      CREATE TABLE IF NOT EXISTS monitors (
        id                       TEXT PRIMARY KEY,
        owner_email              TEXT,
        name                     TEXT NOT NULL,
        description              TEXT NOT NULL DEFAULT '',
        query                    TEXT NOT NULL DEFAULT '{}',
        status                   TEXT NOT NULL DEFAULT 'ACTIVE',
        created_at               TEXT NOT NULL,
        updated_at               TEXT NOT NULL,
        last_triggered_at        TEXT
      );

      CREATE TABLE IF NOT EXISTS monitor_signals (
        id                  TEXT PRIMARY KEY,
        monitor_id          TEXT NOT NULL,
        item_key            TEXT NOT NULL,
        title               TEXT NOT NULL,
        summary             TEXT NOT NULL DEFAULT '',
        source              TEXT NOT NULL,
        source_url          TEXT NOT NULL DEFAULT '',
        source_type         TEXT NOT NULL DEFAULT 'NEWS',
        tier                TEXT NOT NULL DEFAULT 'B',
        published_at        TEXT NOT NULL,
        date                INTEGER NOT NULL,
        is_telegram         INTEGER NOT NULL DEFAULT 0,
        language            TEXT NOT NULL DEFAULT 'en',
        countries           TEXT NOT NULL DEFAULT '[]',
        region              TEXT,
        entities            TEXT NOT NULL DEFAULT '[]',
        topics              TEXT NOT NULL DEFAULT '[]',
        sentiment           TEXT NOT NULL DEFAULT 'NEUTRAL',
        significance        INTEGER NOT NULL DEFAULT 0,
        significance_level  TEXT NOT NULL DEFAULT 'LOW',
        confidence          INTEGER NOT NULL DEFAULT 0,
        source_quality      INTEGER NOT NULL DEFAULT 50,
        independent_confirmations INTEGER NOT NULL DEFAULT 0,
        total_mentions      INTEGER NOT NULL DEFAULT 1,
        cluster_id          TEXT,
        is_canonical        INTEGER NOT NULL DEFAULT 1,
        matched_terms       TEXT NOT NULL DEFAULT '[]',
        first_seen          TEXT NOT NULL,
        last_seen           TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_sig_monitor ON monitor_signals(monitor_id);
      CREATE INDEX IF NOT EXISTS idx_sig_date ON monitor_signals(date);
      CREATE INDEX IF NOT EXISTS idx_sig_cluster ON monitor_signals(cluster_id);
      CREATE INDEX IF NOT EXISTS idx_sig_item ON monitor_signals(item_key);

      CREATE TABLE IF NOT EXISTS monitor_alerts (
        id            TEXT PRIMARY KEY,
        monitor_id    TEXT NOT NULL,
        monitor_name  TEXT NOT NULL DEFAULT '',
        type          TEXT NOT NULL,
        severity      TEXT NOT NULL DEFAULT 'INFO',
        title         TEXT NOT NULL,
        body          TEXT NOT NULL DEFAULT '',
        confidence    INTEGER NOT NULL DEFAULT 0,
        volume        INTEGER NOT NULL DEFAULT 0,
        independent   INTEGER NOT NULL DEFAULT 0,
        sources_count INTEGER NOT NULL DEFAULT 0,
        first_detected TEXT NOT NULL,
        created_at    TEXT NOT NULL,
        status        TEXT NOT NULL DEFAULT 'OPEN'
      );
      CREATE INDEX IF NOT EXISTS idx_alert_monitor ON monitor_alerts(monitor_id);
      CREATE INDEX IF NOT EXISTS idx_alert_created ON monitor_alerts(created_at);

      CREATE TABLE IF NOT EXISTS monitor_narratives (
        id            TEXT PRIMARY KEY,
        monitor_id    TEXT NOT NULL,
        label         TEXT NOT NULL,
        volume        INTEGER NOT NULL DEFAULT 0,
        change_pct    INTEGER NOT NULL DEFAULT 0,
        sentiment     TEXT NOT NULL DEFAULT 'NEUTRAL',
        confidence    INTEGER NOT NULL DEFAULT 0,
        first_seen    TEXT NOT NULL,
        last_seen     TEXT NOT NULL,
        countries     TEXT NOT NULL DEFAULT '[]',
        entities      TEXT NOT NULL DEFAULT '[]',
        sources       TEXT NOT NULL DEFAULT '[]',
        is_emerging   INTEGER NOT NULL DEFAULT 0,
        is_shift      INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_narr_monitor ON monitor_narratives(monitor_id);

      CREATE TABLE IF NOT EXISTS monitor_source_profiles (
        source_id            TEXT PRIMARY KEY,
        source_name          TEXT NOT NULL,
        source_type          TEXT NOT NULL DEFAULT 'NEWS',
        country              TEXT NOT NULL DEFAULT 'INT',
        language             TEXT NOT NULL DEFAULT 'en',
        quality              INTEGER NOT NULL DEFAULT 50,
        historical_reliability INTEGER NOT NULL DEFAULT 50,
        first_seen           TEXT NOT NULL,
        last_seen            TEXT NOT NULL,
        article_count        INTEGER NOT NULL DEFAULT 0,
        unique_events        INTEGER NOT NULL DEFAULT 0,
        confirmation_rate    INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS monitor_baselines (
        monitor_id   TEXT NOT NULL,
        window_days  INTEGER NOT NULL,
        avg_volume   REAL NOT NULL DEFAULT 0,
        median_volume REAL NOT NULL DEFAULT 0,
        std_dev      REAL NOT NULL DEFAULT 0,
        peak         INTEGER NOT NULL DEFAULT 0,
        low          INTEGER NOT NULL DEFAULT 0,
        trend        TEXT NOT NULL DEFAULT 'FLAT',
        computed_at  TEXT NOT NULL,
        PRIMARY KEY (monitor_id, window_days)
      );

      CREATE TABLE IF NOT EXISTS monitor_anomalies (
        id            TEXT PRIMARY KEY,
        monitor_id    TEXT NOT NULL,
        metric        TEXT NOT NULL DEFAULT 'VOLUME',
        current_value INTEGER NOT NULL DEFAULT 0,
        baseline_value INTEGER NOT NULL DEFAULT 0,
        delta         INTEGER NOT NULL DEFAULT 0,
        pct_change    INTEGER NOT NULL DEFAULT 0,
        severity      TEXT NOT NULL DEFAULT 'ANOMALY',
        window        TEXT NOT NULL DEFAULT '24h',
        detected_at   TEXT NOT NULL,
        resolved      INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_anom_monitor ON monitor_anomalies(monitor_id);

      CREATE TABLE IF NOT EXISTS monitor_topic_metrics (
        id            TEXT PRIMARY KEY,
        monitor_id    TEXT NOT NULL,
        topic         TEXT NOT NULL,
        volume        INTEGER NOT NULL DEFAULT 0,
        sentiment     TEXT NOT NULL DEFAULT 'NEUTRAL',
        first_seen    TEXT NOT NULL,
        last_seen     TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_topic_monitor ON monitor_topic_metrics(monitor_id);
    `);
    return instance;
  } catch (err) {
    console.warn('[MonitoringDB] node:sqlite unavailable, monitoring will not persist:', (err as Error).message);
    return null;
  }
}

function getDb(): any {
  if (db === null) db = openDb();
  return db;
}

function newId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function j(v: any): string {
  return JSON.stringify(v ?? []);
}
function pj(v: any, fallback: any = []): any {
  try {
    return typeof v === 'string' ? JSON.parse(v) : v;
  } catch {
    return fallback;
  }
}

export interface MonitorRow {
  id: string;
  owner_email: string | null;
  name: string;
  description: string;
  query: string;
  status: string;
  created_at: string;
  updated_at: string;
  last_triggered_at: string | null;
}

export const monitoringDb = {
  isAvailable(): boolean {
    return getDb() !== null;
  },

  /** Raw sqlite instance (or null). Used by the engine for ad-hoc read queries. */
  getDb(): any {
    return getDb();
  },

  // ── Monitors ──────────────────────────────────────────────────────────
  createMonitor(
    ownerEmail: string | null,
    name: string,
    description: string,
    query: any,
  ): MonitorRow {
    const instance = getDb();
    const id = newId('mon');
    const ts = nowIso();
    const row: MonitorRow = {
      id,
      owner_email: ownerEmail,
      name,
      description: description || '',
      query: j(query),
      status: 'ACTIVE',
      created_at: ts,
      updated_at: ts,
      last_triggered_at: null,
    };
    if (instance) {
      instance.prepare(
        `INSERT INTO monitors (id, owner_email, name, description, query, status, created_at, updated_at, last_triggered_at)
         VALUES (?, ?, ?, ?, ?, 'ACTIVE', ?, ?, NULL)`,
      ).run(id, ownerEmail, name, description || '', j(query), ts, ts);
    }
    return row;
  },

  updateMonitor(id: string, patch: { name?: string; description?: string; query?: any; status?: string }): MonitorRow | null {
    const instance = getDb();
    const existing = this.getMonitor(id);
    if (!existing) return null;
    const name = patch.name ?? existing.name;
    const description = patch.description !== undefined ? patch.description : existing.description;
    const query = patch.query !== undefined ? j(patch.query) : existing.query;
    const status = patch.status ?? existing.status;
    const ts = nowIso();
    if (instance) {
      instance.prepare(
        `UPDATE monitors SET name = ?, description = ?, query = ?, status = ?, updated_at = ? WHERE id = ?`,
      ).run(name, description, query, status, ts, id);
    }
    return { ...existing, name, description, query: query, status, updated_at: ts };
  },

  getMonitor(id: string): MonitorRow | null {
    const instance = getDb();
    if (!instance) return null;
    const row = instance.prepare('SELECT * FROM monitors WHERE id = ?').get(id) as MonitorRow | undefined;
    return row ? row : null;
  },

  listMonitors(ownerEmail?: string | null): MonitorRow[] {
    const instance = getDb();
    if (!instance) return [];
    const rows = ownerEmail
      ? (instance.prepare('SELECT * FROM monitors WHERE owner_email = ? ORDER BY created_at DESC').all(ownerEmail) as MonitorRow[])
      : (instance.prepare('SELECT * FROM monitors ORDER BY created_at DESC').all() as MonitorRow[]);
    return rows;
  },

  deleteMonitor(id: string): void {
    const instance = getDb();
    if (!instance) return;
    instance.prepare('DELETE FROM monitors WHERE id = ?').run(id);
    instance.prepare('DELETE FROM monitor_signals WHERE monitor_id = ?').run(id);
    instance.prepare('DELETE FROM monitor_alerts WHERE monitor_id = ?').run(id);
    instance.prepare('DELETE FROM monitor_narratives WHERE monitor_id = ?').run(id);
    instance.prepare('DELETE FROM monitor_baselines WHERE monitor_id = ?').run(id);
    instance.prepare('DELETE FROM monitor_anomalies WHERE monitor_id = ?').run(id);
    instance.prepare('DELETE FROM monitor_topic_metrics WHERE monitor_id = ?').run(id);
  },

  touchMonitor(id: string): void {
    const instance = getDb();
    if (!instance) return;
    instance.prepare('UPDATE monitors SET last_triggered_at = ? WHERE id = ?').run(nowIso(), id);
  },

  // ── Signals ────────────────────────────────────────────────────────────
  upsertSignal(sig: any): void {
    const instance = getDb();
    if (!instance) return;
    const existing = instance.prepare(
      'SELECT id, cluster_id, is_canonical, independent_confirmations, total_mentions, first_seen FROM monitor_signals WHERE monitor_id = ? AND item_key = ?',
    ).get(sig.monitorId, sig.itemKey) as any;
    if (existing) {
      const total = (existing.total_mentions || 1) + 1;
      instance.prepare(
        `UPDATE monitor_signals SET last_seen = ?, total_mentions = ?, significance = ?, confidence = ?,
           source_quality = ?, sentiment = ?, countries = ?, entities = ?, topics = ?, matched_terms = ?,
           is_canonical = ?, cluster_id = ?, source_type = ?, tier = ?, title = ?, summary = ?
         WHERE id = ?`,
      ).run(
        sig.lastSeen, total, sig.significance, sig.confidence, sig.sourceQuality, sig.sentiment,
        j(sig.countries), j(sig.entities), j(sig.topics), j(sig.matchedTerms),
        sig.isCanonical ? 1 : 0, sig.clusterId, sig.sourceType, sig.tier, sig.title, sig.summary,
        existing.id,
      );
    } else {
      instance.prepare(
        `INSERT INTO monitor_signals
          (id, monitor_id, item_key, title, summary, source, source_url, source_type, tier, published_at, date,
           is_telegram, language, countries, region, entities, topics, sentiment, significance, significance_level,
           confidence, source_quality, independent_confirmations, total_mentions, cluster_id, is_canonical,
           matched_terms, first_seen, last_seen)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        sig.id, sig.monitorId, sig.itemKey, sig.title, sig.summary, sig.source, sig.sourceUrl, sig.sourceType,
        sig.tier, sig.publishedAt, sig.date, sig.isTelegram ? 1 : 0, sig.language, j(sig.countries), sig.region,
        j(sig.entities), j(sig.topics), sig.sentiment, sig.significance, sig.significanceLevel, sig.confidence,
        sig.sourceQuality, sig.independentConfirmations, sig.totalMentions, sig.clusterId, sig.isCanonical ? 1 : 0,
        j(sig.matchedTerms), sig.firstSeen, sig.lastSeen,
      );
    }
  },

  /** Merge a duplicate mention into an existing canonical cluster. */
  attachToCluster(monitorId: string, itemKey: string, clusterId: string, canonicalSource: string): void {
    const instance = getDb();
    if (!instance) return;
    const existing = instance.prepare(
      'SELECT id, total_mentions FROM monitor_signals WHERE monitor_id = ? AND item_key = ?',
    ).get(monitorId, itemKey) as any;
    if (existing) {
      instance.prepare('UPDATE monitor_signals SET total_mentions = total_mentions + 1, last_seen = ?, cluster_id = ?, is_canonical = 0 WHERE id = ?')
        .run(nowIso(), clusterId, existing.id);
    } else {
      instance.prepare(
        `INSERT INTO monitor_signals
          (id, monitor_id, item_key, title, summary, source, source_url, source_type, tier, published_at, date,
           is_telegram, language, countries, region, entities, topics, sentiment, significance, significance_level,
           confidence, source_quality, independent_confirmations, total_mentions, cluster_id, is_canonical,
           matched_terms, first_seen, last_seen)
         SELECT ?, ?, ?, title, summary, ?, source_url, source_type, tier, published_at, date,
           is_telegram, language, countries, region, entities, topics, sentiment, significance, significance_level,
           confidence, source_quality, independent_confirmations, 1, ?, 0, matched_terms, ?, ?
         FROM monitor_signals WHERE id = ?`,
      ).run(newId('sig'), monitorId, itemKey, canonicalSource, clusterId, nowIso(), nowIso(), canonicalSource);
    }
  },

  getSignal(id: string): any | null {
    const instance = getDb();
    if (!instance) return null;
    return instance.prepare('SELECT * FROM monitor_signals WHERE id = ?').get(id) as any;
  },

  countSignals(monitorId: string, sinceMs?: number): number {
    const instance = getDb();
    if (!instance) return 0;
    if (sinceMs) {
      const cutoff = Date.now() - sinceMs;
      return (instance.prepare('SELECT COUNT(*) AS c FROM monitor_signals WHERE monitor_id = ? AND date >= ?').get(monitorId, cutoff) as any).c;
    }
    return (instance.prepare('SELECT COUNT(*) AS c FROM monitor_signals WHERE monitor_id = ?').get(monitorId) as any).c;
  },

  // ── Alerts ─────────────────────────────────────────────────────────────
  createAlert(a: any): any {
    const instance = getDb();
    const id = newId('alr');
    const ts = nowIso();
    const row = { ...a, id, createdAt: ts, status: 'OPEN' };
    if (instance) {
      instance.prepare(
        `INSERT INTO monitor_alerts (id, monitor_id, monitor_name, type, severity, title, body, confidence, volume, independent, sources_count, first_detected, created_at, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN')`,
      ).run(id, a.monitorId, a.monitorName, a.type, a.severity, a.title, a.body, a.confidence, a.volume, a.independent, a.sourcesCount, a.firstDetected, ts);
    }
    return row;
  },

  listAlerts(monitorId?: string, limit = 50): any[] {
    const instance = getDb();
    if (!instance) return [];
    const rows = monitorId
      ? (instance.prepare('SELECT * FROM monitor_alerts WHERE monitor_id = ? ORDER BY created_at DESC LIMIT ?').all(monitorId, limit) as any[])
      : (instance.prepare('SELECT * FROM monitor_alerts ORDER BY created_at DESC LIMIT ?').all(limit) as any[]);
    return rows;
  },

  getAlert(id: string): any | null {
    const instance = getDb();
    if (!instance) return null;
    return instance.prepare('SELECT * FROM monitor_alerts WHERE id = ?').get(id) as any;
  },

  updateAlert(id: string, patch: { status?: string }): any | null {
    const instance = getDb();
    const existing = this.getAlert(id);
    if (!existing) return null;
    const status = patch.status ?? existing.status;
    if (instance) {
      instance.prepare('UPDATE monitor_alerts SET status = ? WHERE id = ?').run(status, id);
    }
    return { ...existing, status };
  },

  /** Returns true if a similar alert fired within the cooldown window (ms). */
  recentAlertExists(monitorId: string, cooldownKey: string, cooldownMs: number): boolean {
    const instance = getDb();
    if (!instance) return false;
    const rows = instance.prepare(
      `SELECT 1 FROM monitor_alerts WHERE monitor_id = ? AND type = ? AND created_at >= ? LIMIT 1`,
    ).all(monitorId, cooldownKey, new Date(Date.now() - cooldownMs).toISOString()) as any[];
    return rows.length > 0;
  },

  // ── Narratives ─────────────────────────────────────────────────────────
  replaceNarratives(monitorId: string, narratives: any[]): void {
    const instance = getDb();
    if (!instance) return;
    instance.prepare('DELETE FROM monitor_narratives WHERE monitor_id = ?').run(monitorId);
    for (const n of narratives) {
      instance.prepare(
        `INSERT INTO monitor_narratives (id, monitor_id, label, volume, change_pct, sentiment, confidence, first_seen, last_seen, countries, entities, sources, is_emerging, is_shift)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        newId('nar'), monitorId, n.label, n.volume, n.changePct, n.sentiment, n.confidence, n.firstSeen, n.lastSeen,
        j(n.countries), j(n.entities), j(n.sources), n.isEmerging ? 1 : 0, n.isShift ? 1 : 0,
      );
    }
  },

  // ── Source profiles ────────────────────────────────────────────────────
  upsertSourceProfile(p: any): void {
    const instance = getDb();
    if (!instance) return;
    const existing = instance.prepare('SELECT * FROM monitor_source_profiles WHERE source_id = ?').get(p.sourceId) as any;
    if (existing) {
      const articleCount = (existing.article_count || 0) + (p.deltaArticles || 0);
      const uniqueEvents = (existing.unique_events || 0) + (p.deltaEvents || 0);
      const conf = existing.confirmation_rate || 0;
      instance.prepare(
        `UPDATE monitor_source_profiles SET source_name = ?, source_type = ?, country = ?, language = ?, quality = ?,
           historical_reliability = ?, last_seen = ?, article_count = ?, unique_events = ?, confirmation_rate = ?
         WHERE source_id = ?`,
      ).run(p.sourceName, p.sourceType, p.country, p.language, p.quality, p.historicalReliability, nowIso(), articleCount, uniqueEvents, conf, p.sourceId);
    } else {
      instance.prepare(
        `INSERT INTO monitor_source_profiles (source_id, source_name, source_type, country, language, quality, historical_reliability, first_seen, last_seen, article_count, unique_events, confirmation_rate)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(p.sourceId, p.sourceName, p.sourceType, p.country, p.language, p.quality, p.historicalReliability, nowIso(), nowIso(), p.deltaArticles || 0, p.deltaEvents || 0, 0);
    }
  },

  // ── Baselines ──────────────────────────────────────────────────────────
  setBaseline(monitorId: string, windowDays: number, b: any): void {
    const instance = getDb();
    if (!instance) return;
    instance.prepare(
      `INSERT INTO monitor_baselines (monitor_id, window_days, avg_volume, median_volume, std_dev, peak, low, trend, computed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(monitor_id, window_days) DO UPDATE SET
         avg_volume = excluded.avg_volume, median_volume = excluded.median_volume, std_dev = excluded.std_dev,
         peak = excluded.peak, low = excluded.low, trend = excluded.trend, computed_at = excluded.computed_at`,
    ).run(monitorId, windowDays, b.avgVolume, b.medianVolume, b.stdDev, b.peak, b.low, b.trend, nowIso());
  },

  getBaseline(monitorId: string, windowDays: number): any | null {
    const instance = getDb();
    if (!instance) return null;
    return instance.prepare('SELECT * FROM monitor_baselines WHERE monitor_id = ? AND window_days = ?').get(monitorId, windowDays) as any;
  },

  // ── Anomalies ──────────────────────────────────────────────────────────
  createAnomaly(a: any): any {
    const instance = getDb();
    const id = newId('ano');
    const row = { ...a, id, detectedAt: nowIso(), resolved: false };
    if (instance) {
      instance.prepare(
        `INSERT INTO monitor_anomalies (id, monitor_id, metric, current_value, baseline_value, delta, pct_change, severity, window, detected_at, resolved)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
      ).run(id, a.monitorId, a.metric, a.currentValue, a.baselineValue, a.delta, a.pctChange, a.severity, a.window, row.detectedAt);
    }
    return row;
  },

  listAnomalies(monitorId?: string, limit = 50): any[] {
    const instance = getDb();
    if (!instance) return [];
    const rows = monitorId
      ? (instance.prepare('SELECT * FROM monitor_anomalies WHERE monitor_id = ? AND resolved = 0 ORDER BY detected_at DESC LIMIT ?').all(monitorId, limit) as any[])
      : (instance.prepare('SELECT * FROM monitor_anomalies WHERE resolved = 0 ORDER BY detected_at DESC LIMIT ?').all(limit) as any[]);
    return rows;
  },

  // ── Topic metrics ──────────────────────────────────────────────────────
  replaceTopicMetrics(monitorId: string, topics: any[]): void {
    const instance = getDb();
    if (!instance) return;
    instance.prepare('DELETE FROM monitor_topic_metrics WHERE monitor_id = ?').run(monitorId);
    for (const t of topics) {
      instance.prepare(
        `INSERT INTO monitor_topic_metrics (id, monitor_id, topic, volume, sentiment, first_seen, last_seen)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).run(newId('top'), monitorId, t.topic, t.volume, t.sentiment, t.firstSeen, t.lastSeen);
    }
  },
};

export const jsonParse = pj;
