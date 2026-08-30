// THEATIS Intelligence Monitoring — HTTP API.
// Mounted at /api/monitoring. All routes require a valid Bearer JWT (analyst console).
import express from 'express';
import { requireAuth } from '../../auth';
import { monitoringEngine } from './engine';
import { evaluateAlerts } from './alerts';
import { monitoringDb } from '../../db/monitoringdb';

export const monitoringRouter = express.Router();

// All routes require authentication.
monitoringRouter.use(requireAuth);

// ── Monitors CRUD ───────────────────────────────────────────────────────────
monitoringRouter.get('/monitors', (req: any, res: any) => {
  const owner = req.user?.email || null;
  // Admins see all; regular users see their own. Keeps the analyst console shared
  // but scoped so one user cannot read another's private monitor queries.
  const isAdmin = !!req.user?.isAdmin;
  const list = monitoringEngine.getMonitors(isAdmin ? null : owner);
  res.json({ status: 'ok', monitors: list });
});

monitoringRouter.post('/monitors', (req: any, res: any) => {
  const { name, description, query } = req.body || {};
  if (!name || !query) {
    return res.status(400).json({ error: 'name и query обязательны' });
  }
  const owner = req.user?.email || null;
  const monitor = monitoringEngine.createMonitor(owner, name, description || '', query);
  res.status(201).json({ status: 'ok', monitor });
});

monitoringRouter.get('/monitors/:id', (req: any, res: any) => {
  const m = monitoringEngine.getMonitor(req.params.id);
  if (!m) return res.status(404).json({ error: 'Монитор не найден' });
  res.json({ status: 'ok', monitor: m });
});

monitoringRouter.put('/monitors/:id', (req: any, res: any) => {
  const patch = req.body || {};
  const allowed: any = {};
  if (patch.name !== undefined) allowed.name = patch.name;
  if (patch.description !== undefined) allowed.description = patch.description;
  if (patch.query !== undefined) allowed.query = patch.query;
  if (patch.status !== undefined) allowed.status = patch.status;
  const m = monitoringEngine.updateMonitor(req.params.id, allowed);
  if (!m) return res.status(404).json({ error: 'Монитор не найден' });
  res.json({ status: 'ok', monitor: m });
});

monitoringRouter.delete('/monitors/:id', (req: any, res: any) => {
  monitoringEngine.deleteMonitor(req.params.id);
  res.json({ status: 'ok' });
});

monitoringRouter.post('/monitors/:id/status', (req: any, res: any) => {
  const { status } = req.body || {};
  if (!['ACTIVE', 'PAUSED', 'ARCHIVED'].includes(status)) {
    return res.status(400).json({ error: 'недопустимый статус' });
  }
  const m = monitoringEngine.setStatus(req.params.id, status);
  if (!m) return res.status(404).json({ error: 'Монитор не найден' });
  res.json({ status: 'ok', monitor: m });
});

// ── Scan / recompute / evaluate ──────────────────────────────────────────────
// Triggers the full sensory pipeline for one monitor (and global alert evaluation).
monitoringRouter.post('/monitors/:id/scan', (req: any, res: any) => {
  try {
    const result = monitoringEngine.scan();
    const alerts = evaluateAlerts();
    res.json({ status: 'ok', ...result, alertsCreated: alerts });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || String(err) });
  }
});

// Run the whole pipeline once (all monitors) + alert evaluation.
monitoringRouter.post('/scan', (req: any, res: any) => {
  try {
    const result = monitoringEngine.scan();
    const alerts = evaluateAlerts();
    res.json({ status: 'ok', ...result, alertsCreated: alerts });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || String(err) });
  }
});

// ── Feed ─────────────────────────────────────────────────────────────────────
monitoringRouter.get('/monitors/:id/feed', (req: any, res: any) => {
  const opts = {
    limit: req.query.limit ? parseInt(req.query.limit, 10) : 50,
    offset: req.query.offset ? parseInt(req.query.offset, 10) : 0,
    topic: req.query.topic as string | undefined,
    country: req.query.country as string | undefined,
    entity: req.query.entity as string | undefined,
    sentiment: req.query.sentiment as string | undefined,
    significance: req.query.significance as string | undefined,
    confidenceMin: req.query.confidenceMin ? parseFloat(req.query.confidenceMin) : undefined,
    source: req.query.source as string | undefined,
    sinceMs: req.query.sinceMs ? parseInt(req.query.sinceMs, 10) : undefined,
  };
  const feed = monitoringEngine.getFeed(req.params.id, opts);
  res.json({ status: 'ok', monitorId: req.params.id, ...feed });
});

monitoringRouter.get('/monitors/:id/analytics', (req: any, res: any) => {
  const analytics = monitoringEngine.getAnalytics(req.params.id);
  if (!analytics) return res.status(404).json({ error: 'Монитор не найден' });
  res.json({ status: 'ok', ...analytics });
});

monitoringRouter.get('/monitors/:id/alerts', (req: any, res: any) => {
  const limit = req.query.limit ? parseInt(req.query.limit, 10) : 50;
  res.json({ status: 'ok', alerts: monitoringEngine.getAlerts(req.params.id, limit) });
});

monitoringRouter.post('/monitors/:id/alerts/:alertId/resolve', (req: any, res: any) => {
  const a = monitoringDb.updateAlert(req.params.alertId, { status: 'RESOLVED' });
  if (!a) return res.status(404).json({ error: 'Алерт не найден' });
  res.json({ status: 'ok', alert: a });
});

// ── Global views ───────────────────────────────────────────────────────────
// Union intelligence feed across all monitors.
monitoringRouter.get('/feed', (req: any, res: any) => {
  const opts = {
    limit: req.query.limit ? parseInt(req.query.limit, 10) : 50,
    offset: req.query.offset ? parseInt(req.query.offset, 10) : 0,
    monitorId: req.query.monitorId as string | undefined,
    significance: req.query.significance as string | undefined,
    sinceMs: req.query.sinceMs ? parseInt(req.query.sinceMs, 10) : undefined,
  };
  const feed = monitoringEngine.getGlobalFeed(opts);
  res.json({ status: 'ok', ...feed });
});

monitoringRouter.get('/alerts', (req: any, res: any) => {
  const limit = req.query.limit ? parseInt(req.query.limit, 10) : 50;
  res.json({ status: 'ok', alerts: monitoringEngine.getAlerts(undefined, limit) });
});
