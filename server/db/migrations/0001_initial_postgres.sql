-- THEATIS PostgreSQL initial schema
-- Derived from the current SQLite runtime schemas. Existing data is not copied.
-- Keep integer flags and JSON-encoded text columns compatible with current application contracts.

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

CREATE TABLE IF NOT EXISTS users (
        email         TEXT PRIMARY KEY,
        password_hash TEXT NOT NULL,
        channels      TEXT NOT NULL DEFAULT '[]',
        registered_at TEXT NOT NULL,
        is_premium    INTEGER NOT NULL DEFAULT 0,
        plan          TEXT NOT NULL DEFAULT 'free',
        email_verified INTEGER NOT NULL DEFAULT 0
      );

CREATE TABLE IF NOT EXISTS pending_payments (
        order_id    TEXT PRIMARY KEY,
        email       TEXT NOT NULL,
        plan_tier   TEXT NOT NULL,
        created_at  TEXT NOT NULL
      );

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
