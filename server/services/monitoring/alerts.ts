// THEATIS Intelligence Monitoring — Alert engine.
//
// Translates monitor state into analyst-facing intelligence alerts. Deliberately
// does NOT fire on every matched signal: conditions + cooldown keep alert fatigue
// low. Reuses the existing Telegram sender (server/services/telegram.ts) so the
// Telegram integration is never duplicated or broken.
import { monitoringDb } from '../../db/monitoringdb';
import { sendToTelegramChannel } from '../../services/telegram';

const COOLDOWN_MS = 6 * 60 * 60 * 1000; // 6h per (monitor, type)

function parseJson(s: string | null, fallback: any = []): any {
  if (!s) return fallback;
  try { return JSON.parse(s); } catch { return fallback; }
}

function buildBrief(a: any, monitorName: string): string {
  const sig = a.severity === 'CRITICAL' ? '🔴' : a.severity === 'HIGH' ? '🟠' : '🔵';
  const conf = a.confidence ? ` | Confidence ${a.confidence}%` : '';
  return (
    `${sig} MONITOR ALERT — ${monitorName}\n` +
    `${a.title}\n\n` +
    `SIGNIFICANCE: ${a.severity}${conf}\n` +
    `EVIDENCE: ${a.independent} independent / ${a.sourcesCount} sources / ${a.volume} mentions\n\n` +
    `${a.body}\n\n` +
    `WATCH: monitor «${monitorName}» in THEATIS`
  );
}

/**
 * Evaluate every active monitor and emit alerts for conditions that are currently
 * satisfied, respecting the per-type cooldown. HIGH/CRITICAL alerts are also pushed
 * to the Telegram channel as a compact intelligence brief.
 */
export function evaluateAlerts(): number {
  const db = monitoringDb.getDb();
  if (!db) return 0;
  const monitors = monitoringDb.listMonitors().filter((m) => m.status === 'ACTIVE');
  let created = 0;

  for (const m of monitors) {
    created += evaluateForMonitor(m.id, m.name, db);
  }
  if (created > 0) console.log(`[Monitor Alerts] ${created} новых алерта(ов).`);
  return created;
}

function evaluateForMonitor(monitorId: string, monitorName: string, db: any): number {
  let created = 0;
  const now = Date.now();

  const make = (type: string, severity: string, title: string, body: string, extra: any = {}): void => {
    if (monitoringDb.recentAlertExists(monitorId, type, COOLDOWN_MS)) return;
    const alert = monitoringDb.createAlert({
      monitorId,
      monitorName,
      type,
      severity,
      title,
      body,
      confidence: extra.confidence ?? 0,
      volume: extra.volume ?? 0,
      independent: extra.independent ?? 0,
      sourcesCount: extra.sourcesCount ?? 0,
      firstDetected: new Date().toISOString(),
    });
    created++;
    if (severity === 'HIGH' || severity === 'CRITICAL') {
      sendToTelegramChannel(buildBrief(alert, monitorName)).catch((e) => console.error('[Monitor Alert TG]', e));
    }
  };

  const signals = db.prepare('SELECT * FROM monitor_signals WHERE monitor_id = ?').all(monitorId) as any[];
  if (signals.length === 0) return 0;

  const recent = signals.filter((s: any) => now - (s.date || 0) < 6 * 3600_000);
  const recent24 = signals.filter((s: any) => now - (s.date || 0) < 24 * 3600_000);
  const prior = signals.filter((s: any) => {
    const d = now - (s.date || 0);
    return d >= 24 * 3600_000 && d < 72 * 3600_000;
  });

  // 1. Volume spike (anomaly row)
  const anomaly = monitoringDb.listAnomalies(monitorId, 1)[0];
  if (anomaly) {
    make('VOLUME_SPIKE', anomaly.severity === 'HIGH' ? 'HIGH' : anomaly.severity === 'CRITICAL' ? 'CRITICAL' : 'WARNING',
      `Аномалия объёма сигналов: +${anomaly.pctChange}%`,
      `Текущий 24ч объём ${anomaly.currentValue} против базового ${anomaly.baselineValue} (окно ${anomaly.window}).`,
      { volume: anomaly.currentValue, sourcesCount: 0, independent: 0 });
  }

  // 2. High-significance new signal
  const high = recent.find((s: any) => s.significance_level === 'HIGH' || s.significance_level === 'CRITICAL');
  if (high) {
    make('SIGNIFICANCE', high.significance_level === 'CRITICAL' ? 'CRITICAL' : 'HIGH',
      `Высокая значимость: ${high.title}`,
      `Significance ${high.significance}, confidence ${high.confidence}%. Источник: ${high.source}.`,
      { confidence: high.confidence, volume: high.total_mentions, sourcesCount: 1, independent: high.independent_confirmations });
  }

  // 3. Narrative shift
  const narrativeRows = db.prepare('SELECT * FROM monitor_narratives WHERE monitor_id = ? AND is_shift = 1').all(monitorId) as any[];
  const shift = narrativeRows.find((n: any) => n.last_seen && now - new Date(n.last_seen).getTime() < 24 * 3600_000);
  if (shift) {
    make('NARRATIVE_SHIFT', 'WARNING',
      `Сдвиг нарратива: ${shift.label}`,
      `Смена тона/фокуса нарратива (изменение ${shift.change_pct ?? 0}%). Тон: ${shift.sentiment || '—'}.`,
      { confidence: shift.confidence, volume: shift.volume, sourcesCount: parseJson(shift.sources, []).length });
  }

  // 4. New entity
  const recentEntities = new Set(recent24.flatMap((s: any) => parseJson(s.entities, [])));
  const priorEntities = new Set(prior.flatMap((s: any) => parseJson(s.entities, [])));
  const newEntities = [...recentEntities].filter((e) => !priorEntities.has(e)).slice(0, 6);
  if (newEntities.length) {
    make('NEW_ENTITY', 'WARNING',
      `Новый субъект в поле зрения: ${newEntities[0]}${newEntities.length > 1 ? ` (+${newEntities.length - 1})` : ''}`,
      `Впервые зафиксированные субъекты: ${newEntities.join(', ')}.`,
      { sourcesCount: newEntities.length });
  }

  // 5. New country / theatre
  const recentCountries = new Set(recent24.flatMap((s: any) => parseJson(s.countries, [])));
  const priorCountries = new Set(prior.flatMap((s: any) => parseJson(s.countries, [])));
  const newCountries = [...recentCountries].filter((c) => !priorCountries.has(c)).slice(0, 6);
  if (newCountries.length) {
    make('NEW_COUNTRY', 'WARNING',
      `Новый театр: ${newCountries.join(', ')}`,
      `География монитора расширилась на: ${newCountries.join(', ')}.`,
      { sourcesCount: newCountries.length });
  }

  // 6. Tier-A / high-reliability source corroboration
  const a1 = recent.find((s: any) => (s.source_quality || 0) >= 80);
  if (a1) {
    make('SOURCE_QUALITY', 'INFO',
      `Корроборация источником высокой надёжности: ${a1.source}`,
      `Сигнал подтверждён источником с рейтингом надёжности ≥80 (${a1.source_quality}).`,
      { confidence: a1.confidence, sourcesCount: 1, independent: a1.independent_confirmations });
  }

  return created;
}

/** Force an immediate evaluation (used by the "run now" API + initial bootstrap). */
export function runAlertEvaluation(): number {
  return evaluateAlerts();
}
