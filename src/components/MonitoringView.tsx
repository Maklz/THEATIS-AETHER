import React, { useState, useEffect, useCallback } from 'react';
import { authFetch } from '../utils/api';
import {
  Radar, Plus, Trash2, RefreshCw, Bell, Activity, Globe2, BarChart3,
  List, TrendingUp, AlertTriangle, Crosshair, Target, Filter, X, FileDown,
} from 'lucide-react';

const SOURCE_TYPES = ['NEWS', 'TELEGRAM', 'SOCIAL', 'REDDIT'];
const LANGUAGES = ['All', 'ru', 'en', 'zh', 'uk', 'de'];
const COUNTRY_CODES = ['RU', 'UA', 'US', 'EU', 'CN', 'ME', 'IN', 'JP', 'KP', 'TR', 'BY', 'GE', 'KZ', 'SY'];
const SIGNIFICANCE = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

function splitList(s: string): string[] {
  return s.split(',').map((x) => x.trim()).filter(Boolean);
}

const SEV_COLOR: Record<string, string> = {
  INFO: 'text-sky-400 border-sky-400/40 bg-sky-400/10',
  WARNING: 'text-amber-400 border-amber-400/40 bg-amber-400/10',
  HIGH: 'text-orange-400 border-orange-400/40 bg-orange-400/10',
  CRITICAL: 'text-red-400 border-red-400/40 bg-red-400/10',
};
const SIG_COLOR: Record<string, string> = {
  LOW: 'bg-slate-500', MEDIUM: 'bg-yellow-500', HIGH: 'bg-orange-500', CRITICAL: 'bg-red-500',
};

function StatCard({ label, value, sub }: { label: string; value: any; sub?: string }) {
  return (
    <div className="bg-panel/60 border border-border rounded-xl p-3 flex flex-col gap-1">
      <div className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground">{label}</div>
      <div className="text-2xl font-serif font-semibold text-foreground">{value}</div>
      {sub && <div className="text-[10px] font-mono text-muted-foreground/70">{sub}</div>}
    </div>
  );
}

function BarRow({ label, value, max, color = 'bg-primary' }: { label: string; value: number; max: number; color?: string }) {
  const pct = max > 0 ? Math.round((value / max) * 100) : 0;
  return (
    <div className="flex items-center gap-2 text-xs">
      <div className="w-28 shrink-0 truncate text-muted-foreground font-mono" title={label}>{label}</div>
      <div className="flex-1 h-2 bg-panel rounded overflow-hidden">
        <div className={`h-full ${color}`} style={{ width: `${pct}%` }} />
      </div>
      <div className="w-10 text-right font-mono text-foreground">{value}</div>
    </div>
  );
}

interface Monitor {
  id: string; name: string; description: string; query: any; status: string;
  signalCount: number; observationCount: number; baselineEstablished: boolean;
  createdAt: string; lastTriggeredAt: string | null;
}

export const MonitoringView: React.FC<{ lang: 'RU' | 'EN'; user: any }> = ({ lang }) => {
  const RU = lang === 'RU';
  const [monitors, setMonitors] = useState<Monitor[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tab, setTab] = useState<'analytics' | 'feed' | 'alerts'>('analytics');
  const [feedOpts, setFeedOpts] = useState<Record<string, any>>({});
  const [live, setLive] = useState(true);

  const [analytics, setAnalytics] = useState<any>(null);
  const [feed, setFeed] = useState<{ total: number; items: any[] }>({ total: 0, items: [] });
  const [alerts, setAlerts] = useState<any[]>([]);

  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);

  const loadMonitors = useCallback(async () => {
    setLoading(true);
    try {
      const r = await authFetch('/api/monitoring/monitors');
      const data = await r.json();
      if (data.status === 'ok') {
        setMonitors(data.monitors);
        if (!selectedId && data.monitors.length) setSelectedId(data.monitors[0].id);
      } else setError(data.error || 'Ошибка загрузки');
    } catch (e: any) {
      setError(e?.message || 'network error');
    } finally {
      setLoading(false);
    }
  }, [selectedId]);

  const loadAnalytics = useCallback(async (id: string) => {
    try {
      const r = await authFetch(`/api/monitoring/monitors/${id}/analytics`);
      const data = await r.json();
      setAnalytics(data.status === 'ok' ? data : null);
    } catch { setAnalytics(null); }
  }, []);

  const loadFeed = useCallback(async (id: string, opts: Record<string, any> = {}) => {
    const qs = new URLSearchParams();
    Object.entries(opts).forEach(([k, v]) => { if (v !== undefined && v !== '') qs.set(k, String(v)); });
    try {
      const r = await authFetch(`/api/monitoring/monitors/${id}/feed?${qs.toString()}`);
      const data = await r.json();
      if (data.status === 'ok') setFeed({ total: data.total, items: data.items });
    } catch { /* ignore */ }
  }, []);

  const loadAlerts = useCallback(async (id: string) => {
    try {
      const r = await authFetch(`/api/monitoring/monitors/${id}/alerts?limit=100`);
      const data = await r.json();
      setAlerts(data.status === 'ok' ? data.alerts : []);
    } catch { setAlerts([]); }
  }, []);

  useEffect(() => { loadMonitors(); }, [loadMonitors]);

  // Reload the active view whenever the selection, tab, or feed filters change.
  const refresh = useCallback(() => {
    if (!selectedId) return;
    if (tab === 'analytics') loadAnalytics(selectedId);
    else if (tab === 'feed') loadFeed(selectedId, feedOpts);
    else if (tab === 'alerts') loadAlerts(selectedId);
  }, [selectedId, tab, feedOpts, loadAnalytics, loadFeed, loadAlerts]);

  useEffect(() => { refresh(); }, [refresh]);

  // Continuous-intelligence loop: re-poll the active view so the console tracks
  // the per-minute corpus scan. Paused when the operator turns LIVE off.
  useEffect(() => {
    if (!selectedId || !live) return;
    const id = setInterval(() => refresh(), 30000);
    return () => clearInterval(id);
  }, [selectedId, live, refresh]);

  // Keep the monitor list (signal/observation counts) fresh too.
  useEffect(() => {
    if (!live) return;
    const id = setInterval(() => loadMonitors(), 60000);
    return () => clearInterval(id);
  }, [live, loadMonitors]);

  const selectMonitor = (id: string) => { setSelectedId(id); setTab('analytics'); };

  const runScan = async () => {
    if (!selectedId) return;
    setBusy(true);
    try {
      await authFetch(`/api/monitoring/monitors/${selectedId}/scan`, { method: 'POST' });
      await loadMonitors();
      await loadAnalytics(selectedId);
    } finally { setBusy(false); }
  };

  const deleteMonitor = async (id: string) => {
    if (!confirm(RU ? 'Удалить монитор?' : 'Delete monitor?')) return;
    await authFetch(`/api/monitoring/monitors/${id}`, { method: 'DELETE' });
    setSelectedId(null);
    await loadMonitors();
  };

  const resolveAlert = async (alertId: string) => {
    await authFetch(`/api/monitoring/monitors/${selectedId}/alerts/${alertId}/resolve`, { method: 'POST' });
    if (selectedId) loadAlerts(selectedId);
  };

  const selected = monitors.find((m) => m.id === selectedId) || null;

  return (
    <div className="flex-1 bg-card border border-border rounded-xl h-full overflow-hidden flex flex-col text-foreground shadow-none">
      <div className="flex items-center justify-between px-4 py-3 border-b border-border">
        <div className="flex items-center gap-2">
          <Radar className="w-5 h-5 text-primary" />
          <h1 className="font-serif text-lg font-semibold uppercase tracking-tight">
            {RU ? 'Мониторы' : 'Monitors'}
          </h1>
          <span className="text-[10px] font-mono text-muted-foreground uppercase tracking-widest">
            {RU ? 'СЕНСОРНЫЙ СЛОЙ' : 'SENSORY LAYER'}
          </span>
        </div>
        <button
          onClick={() => setShowForm(true)}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-foreground text-background text-xs font-medium uppercase tracking-widest hover:bg-foreground/85 transition cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" /> {RU ? 'Новый' : 'New'}
        </button>
      </div>

      {error && (
        <div className="px-4 py-2 text-xs font-mono text-red-400 border-b border-border">{error}</div>
      )}

      <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
        {/* Monitor list */}
        <div className="w-full lg:w-64 lg:shrink-0 border-b lg:border-b-0 lg:border-r border-border overflow-y-auto scrollbar-thin p-2 flex flex-col gap-1.5 max-h-[38vh] lg:max-h-none">
          {loading && <div className="text-[10px] font-mono text-muted-foreground p-2">…</div>}
          {!loading && monitors.length === 0 && (
            <div className="text-[10px] font-mono text-muted-foreground p-3 leading-relaxed">
              {RU ? 'Нет мониторов. Создайте первый.' : 'No monitors yet. Create one.'}
            </div>
          )}
          {monitors.map((m) => (
            <button
              key={m.id}
              onClick={() => selectMonitor(m.id)}
              className={`w-full text-left p-2.5 rounded-lg border transition cursor-pointer ${
                selectedId === m.id ? 'bg-primary/10 border-primary/50' : 'bg-panel/40 border-border hover:border-primary/30'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium truncate">{m.name}</span>
                <span className={`text-[9px] font-mono px-1.5 py-0.5 rounded-full border ${
                  m.status === 'ACTIVE' ? 'text-emerald-400 border-emerald-400/40 bg-emerald-400/10'
                    : m.status === 'PAUSED' ? 'text-amber-400 border-amber-400/40 bg-amber-400/10'
                    : 'text-muted-foreground border-border'
                }`}>{m.status}</span>
              </div>
              <div className="flex items-center gap-3 mt-1 text-[10px] font-mono text-muted-foreground">
                <span title="signals">◈ {m.signalCount}</span>
                <span title="observations 30d">⊙ {m.observationCount}</span>
                {m.baselineEstablished
                  ? <span className="text-emerald-400/80">baseline</span>
                  : <span>no baseline</span>}
              </div>
            </button>
          ))}
        </div>

        {/* Detail */}
        <div className="flex-1 min-w-0 flex flex-col">
          {!selected && (
            <div className="flex-1 flex flex-col items-center justify-center text-center font-mono text-[11px] text-muted-foreground uppercase tracking-widest gap-2">
              <Radar className="w-10 h-10 animate-pulse" />
              {RU ? 'Выберите или создайте монитор' : 'Select or create a monitor'}
            </div>
          )}

          {selected && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-border">
                <div className="min-w-0">
                  <div className="text-sm font-medium truncate">{selected.name}</div>
                  <div className="text-[10px] font-mono text-muted-foreground truncate">{selected.description || '—'}</div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => setLive((v) => !v)}
                    title={RU ? 'Авто-обновление' : 'Auto-refresh'}
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-mono uppercase tracking-wider transition cursor-pointer ${
                      live ? 'border-emerald-400/40 text-emerald-400 bg-emerald-400/10' : 'border-border text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${live ? 'bg-emerald-400 animate-pulse' : 'bg-muted-foreground'}`} />
                    {RU ? 'LIVE' : 'LIVE'}
                  </button>
                  <button
                    onClick={runScan}
                    disabled={busy}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-border bg-panel hover:bg-panel-alt text-xs font-mono uppercase tracking-wider transition cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
                    {RU ? 'Сканировать' : 'Scan'}
                  </button>
                  <button
                    onClick={() => deleteMonitor(selected.id)}
                    className="p-1.5 rounded-lg border border-border hover:border-red-400/40 text-muted-foreground hover:text-red-400 transition cursor-pointer"
                    title={RU ? 'Удалить' : 'Delete'}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-1 px-4 pt-2 border-b border-border text-xs font-mono uppercase tracking-wider">
                {([['analytics', RU ? 'Аналитика' : 'Analytics', BarChart3],
                  ['feed', RU ? 'Лента' : 'Feed', List],
                  ['alerts', RU ? 'Алерты' : 'Alerts', Bell]] as const).map(([k, lbl, Icon]) => (
                  <button
                    key={k}
                    onClick={() => setTab(k)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-t-lg border-b-2 transition ${
                      tab === k ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {React.createElement(Icon, { className: 'w-3.5 h-3.5' })} {lbl}
                  </button>
                ))}
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto scrollbar-thin p-4">
                {tab === 'analytics' && <AnalyticsPanel analytics={analytics} RU={RU} />}
                {tab === 'feed' && (
                  <FeedPanel
                    feed={feed}
                    RU={RU}
                    onFilter={(opts) => setFeedOpts(opts)}
                  />
                )}
                {tab === 'alerts' && (
                  <AlertsPanel alerts={alerts} RU={RU} onResolve={resolveAlert} />
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {showForm && (
        <MonitorForm
          RU={RU}
          onClose={() => setShowForm(false)}
          onCreated={async () => { setShowForm(false); await loadMonitors(); }}
        />
      )}
    </div>
  );
};

function AnalyticsPanel({ analytics, RU }: { analytics: any; RU: boolean }) {
  if (!analytics) return <div className="font-mono text-xs text-muted-foreground">…</div>;
  if (analytics.empty) {
    return (
      <div className="flex flex-col items-center justify-center py-16 font-mono text-[11px] text-muted-foreground uppercase tracking-widest gap-2 text-center">
        <Activity className="w-9 h-9" />
        {RU ? 'Пока нет сигналов. Запустите сканирование корпуса.' : 'No signals yet. Run a corpus scan.'}
      </div>
    );
  }
  const t = analytics.totals || {};
  const timeline = analytics.timeline || [];
  const maxVol = Math.max(1, ...timeline.map((d: any) => d.volume));
  return (
    <div className="flex flex-col gap-5 max-w-5xl mx-auto">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <StatCard label={RU ? 'Сигналы' : 'Signals'} value={t.signals} />
        <StatCard label={RU ? 'Значимые' : 'Significant'} value={t.significant} />
        <StatCard label={RU ? 'Аномалии' : 'Anomalies'} value={t.anomalies} />
        <StatCard label={RU ? 'Нарративы' : 'Narratives'} value={t.narratives} />
      </div>

      <Section title={RU ? 'Динамика сигналов' : 'Signal Timeline'} icon={TrendingUp}>
        <div className="flex items-end gap-1 h-32 overflow-x-auto scrollbar-thin">
          {timeline.map((d: any) => (
            <div key={d.t} className="flex flex-col items-center gap-1 shrink-0" style={{ width: 14 }} title={`${d.t}: ${d.volume}`}>
              <div className="w-full bg-primary/70 rounded-t" style={{ height: `${Math.max(4, (d.volume / maxVol) * 110)}px` }} />
              <div className="text-[8px] font-mono text-muted-foreground rotate-0">{d.t.slice(5)}</div>
            </div>
          ))}
        </div>
      </Section>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Section title={RU ? 'География' : 'Geography'} icon={Globe2}>
          {(analytics.geography || []).slice(0, 10).map((g: any) => (
            <BarRow key={g.country} label={g.country} value={g.events} max={Math.max(1, ...(analytics.geography || []).map((x: any) => x.events))} />
          ))}
        </Section>

        <Section title={RU ? 'Share of Voice' : 'Share of Voice'} icon={Crosshair}>
          {(analytics.shareOfVoice || []).map((s: any) => (
            <BarRow key={s.label} label={s.label} value={s.pct} max={100} color="bg-fuchsia-500" />
          ))}
        </Section>

        <Section title={RU ? 'Уровень значимости' : 'Significance'} icon={AlertTriangle}>
          {(analytics.significanceDist || []).map((s: any) => (
            <BarRow key={s.level} label={s.level} value={s.count} max={Math.max(1, ...(analytics.significanceDist || []).map((x: any) => x.count))}
              color={SIG_COLOR[s.level] || 'bg-primary'} />
          ))}
        </Section>

        <Section title={RU ? 'Уверенность' : 'Confidence'} icon={Target}>
          {(analytics.confidenceDist || []).map((c: any) => (
            <BarRow key={c.band} label={c.band} value={c.count} max={Math.max(1, ...(analytics.confidenceDist || []).map((x: any) => x.count))} />
          ))}
        </Section>
      </div>

      <Section title={RU ? 'Нарративы' : 'Narratives'} icon={Activity}>
        {(analytics.narratives || []).length === 0 && <div className="text-[10px] font-mono text-muted-foreground">—</div>}
        <div className="flex flex-col gap-2">
          {(analytics.narratives || []).map((n: any) => (
            <div key={n.id} className="bg-panel/50 border border-border rounded-lg p-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium truncate">{n.label}</span>
                <div className="flex items-center gap-2 text-[10px] font-mono">
                  <span className="text-muted-foreground">vol {n.volume}</span>
                  {n.isEmerging && <span className="text-emerald-400 border border-emerald-400/40 bg-emerald-400/10 px-1.5 py-0.5 rounded-full">NEW</span>}
                  {n.isShift && <span className="text-amber-400 border border-amber-400/40 bg-amber-400/10 px-1.5 py-0.5 rounded-full">SHIFT</span>}
                </div>
              </div>
              <div className="text-[10px] font-mono text-muted-foreground mt-1">
                sentiment: {n.sentiment || '—'} · conf {n.confidence ?? '—'} · Δ {n.changePct ?? 0}%
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section title={RU ? 'Профили источников' : 'Source Profiles'} icon={List}>
        <div className="overflow-x-auto scrollbar-thin">
          <table className="w-full text-xs">
            <thead className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="text-left p-1.5">Source</th>
                <th className="text-left p-1.5">Type</th>
                <th className="text-left p-1.5">Country</th>
                <th className="text-right p-1.5">Articles</th>
                <th className="text-right p-1.5">Quality</th>
              </tr>
            </thead>
            <tbody>
              {(analytics.sources || []).slice(0, 20).map((s: any) => (
                <tr key={s.sourceId} className="border-t border-border">
                  <td className="p-1.5 truncate max-w-[160px]">{s.sourceName}</td>
                  <td className="p-1.5 text-muted-foreground">{s.sourceType}</td>
                  <td className="p-1.5 text-muted-foreground">{s.country || '—'}</td>
                  <td className="p-1.5 text-right font-mono">{s.articleCount}</td>
                  <td className="p-1.5 text-right font-mono">{s.quality}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      {(analytics.topics || []).length > 0 && (
        <Section title={RU ? 'Темы' : 'Topics'} icon={Filter}>
          <div className="flex flex-wrap gap-2">
            {(analytics.topics || []).map((tp: any) => (
              <span key={tp.topic} className="text-[11px] font-mono px-2 py-1 rounded-full border border-border bg-panel/50">
                {tp.topic} <span className="text-muted-foreground">·{tp.volume}</span>
              </span>
            ))}
          </div>
        </Section>
      )}
    </div>
  );
}

function FeedPanel({ feed, RU, onFilter }: { feed: any; RU: boolean; onFilter: (o: any) => void }) {
  const [sig, setSig] = useState('');
  const [entity, setEntity] = useState('');
  const [source, setSource] = useState('');

  const apply = () => onFilter({ significance: sig, entity, source });

  return (
    <div className="flex flex-col gap-3 max-w-4xl mx-auto">
      <div className="flex flex-wrap items-center gap-2">
        <select value={sig} onChange={(e) => setSig(e.target.value)} className="bg-panel border border-border rounded-lg px-2 py-1.5 text-xs text-foreground">
          <option value="">{RU ? 'Вся значимость' : 'All significance'}</option>
          {SIGNIFICANCE.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <input value={entity} onChange={(e) => setEntity(e.target.value)} placeholder={RU ? 'Субъект' : 'Entity'} className="bg-panel border border-border rounded-lg px-2 py-1.5 text-xs text-foreground w-32" />
        <input value={source} onChange={(e) => setSource(e.target.value)} placeholder={RU ? 'Источник' : 'Source'} className="bg-panel border border-border rounded-lg px-2 py-1.5 text-xs text-foreground w-32" />
        <button onClick={apply} className="px-3 py-1.5 rounded-lg bg-foreground text-background text-xs font-medium uppercase tracking-wider cursor-pointer">
          {RU ? 'Фильтр' : 'Filter'}
        </button>
        <span className="text-[10px] font-mono text-muted-foreground ml-auto">{feed.total} {RU ? 'сигналов' : 'signals'}</span>
      </div>

      <div className="flex flex-col gap-2">
        {feed.items.map((s: any) => (
          <div key={s.id} className="bg-panel/50 border border-border rounded-lg p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-sm font-medium">{s.title}</div>
                {s.summary && <div className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{s.summary}</div>}
              </div>
              <div className="flex flex-col items-end gap-1 shrink-0">
                <span className={`text-[9px] font-mono px-1.5 py-0.5 rounded-full border ${SEV_COLOR[s.significanceLevel] || 'border-border text-muted-foreground'}`}>
                  {s.significanceLevel}
                </span>
                <span className="text-[9px] font-mono text-muted-foreground">{s.confidence}%</span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 mt-2 text-[10px] font-mono text-muted-foreground">
              <span className="text-foreground/80">{s.source}</span>
              {s.countries?.length > 0 && <span>🌐 {s.countries.join(', ')}</span>}
              {s.entities?.length > 0 && <span>◈ {s.entities.slice(0, 4).join(', ')}</span>}
              {s.independentConfirmations > 0 && <span className="text-emerald-400/80">✓ {s.independentConfirmations}</span>}
            </div>
          </div>
        ))}
        {feed.items.length === 0 && (
          <div className="text-[10px] font-mono text-muted-foreground text-center py-8 uppercase tracking-widest">
            {RU ? 'Нет сигналов' : 'No signals'}
          </div>
        )}
      </div>
    </div>
  );
}

function AlertsPanel({ alerts, RU, onResolve }: { alerts: any[]; RU: boolean; onResolve: (id: string) => void }) {
  if (alerts.length === 0) {
    return <div className="text-[10px] font-mono text-muted-foreground text-center py-8 uppercase tracking-widest">
      {RU ? 'Активных алертов нет' : 'No active alerts'}
    </div>;
  }
  return (
    <div className="flex flex-col gap-2 max-w-4xl mx-auto">
      {alerts.map((a) => (
        <div key={a.id} className="bg-panel/50 border border-border rounded-lg p-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className={`text-[9px] font-mono px-1.5 py-0.5 rounded-full border ${SEV_COLOR[a.severity] || 'border-border text-muted-foreground'}`}>{a.severity}</span>
                <span className="text-[9px] font-mono text-muted-foreground uppercase">{a.type}</span>
              </div>
              <div className="text-sm font-medium mt-1">{a.title}</div>
              <div className="text-xs text-muted-foreground mt-0.5">{a.body}</div>
            </div>
            {a.status !== 'RESOLVED' && (
              <button onClick={() => onResolve(a.id)} className="shrink-0 px-2 py-1 rounded-lg border border-border text-[10px] font-mono uppercase tracking-wider hover:border-emerald-400/40 hover:text-emerald-400 transition cursor-pointer">
                {RU ? 'Закрыть' : 'Resolve'}
              </button>
            )}
          </div>
          <div className="text-[9px] font-mono text-muted-foreground/70 mt-2">
            {a.firstDetected} · conf {a.confidence}% · {a.independent} indep · {a.sourcesCount} src
          </div>
        </div>
      ))}
    </div>
  );
}

function Section({ title, icon: Icon, children }: { title: string; icon: any; children: React.ReactNode }) {
  return (
    <div className="bg-panel/40 border border-border rounded-xl p-4">
      <div className="flex items-center gap-2 mb-3">
        <Icon className="w-4 h-4 text-primary" />
        <h3 className="text-xs font-mono uppercase tracking-widest text-foreground">{title}</h3>
      </div>
      <div className="flex flex-col gap-1.5">{children}</div>
    </div>
  );
}

function MonitorForm({ RU, onClose, onCreated }: { RU: boolean; onClose: () => void; onCreated: () => void }) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [keywords, setKeywords] = useState('');
  const [entities, setEntities] = useState('');
  const [topics, setTopics] = useState('');
  const [excluded, setExcluded] = useState('');
  const [sources, setSources] = useState<string[]>(['NEWS', 'TELEGRAM']);
  const [languages, setLanguages] = useState<string[]>(['All']);
  const [countries, setCountries] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const toggle = (arr: string[], v: string, set: (x: string[]) => void) =>
    set(arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

  const submit = async () => {
    if (!name.trim()) { setErr(RU ? 'Укажите имя' : 'Name required'); return; }
    const query: any = {
      keywords: splitList(keywords),
      entities: splitList(entities),
      topics: splitList(topics),
      excludedKeywords: splitList(excluded),
      sources,
      languages,
      countries,
      regions: [],
    };
    setSaving(true); setErr(null);
    try {
      const r = await authFetch('/api/monitoring/monitors', {
        method: 'POST',
        body: JSON.stringify({ name, description, query }),
      });
      const d = await r.json();
      if (d.status === 'ok') onCreated();
      else setErr(d.error || 'error');
    } catch (e: any) { setErr(e?.message || 'network error'); }
    finally { setSaving(false); }
  };

  const Chip = ({ active, onClick, children }: any) => (
    <button onClick={onClick} className={`px-2.5 py-1 rounded-full border text-[11px] font-mono uppercase tracking-wider transition ${
      active ? 'bg-primary/15 border-primary/50 text-foreground' : 'border-border text-muted-foreground hover:text-foreground'
    }`}>{children}</button>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto scrollbar-thin bg-card border border-border rounded-2xl p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-serif text-lg font-semibold uppercase tracking-tight">
            {RU ? 'Новый монитор' : 'New Monitor'}
          </h2>
          <button onClick={onClose} className="p-1.5 rounded-lg border border-border hover:border-red-400/40 text-muted-foreground cursor-pointer"><X className="w-4 h-4" /></button>
        </div>

        <div className="flex flex-col gap-3">
          <Field label={RU ? 'Имя' : 'Name'}>
            <input value={name} onChange={(e) => setName(e.target.value)} className="w-full bg-panel border border-border rounded-lg px-3 py-2 text-sm text-foreground" placeholder={RU ? 'Напр. Эскалация Чёрного моря' : 'e.g. Black Sea Escalation'} />
          </Field>
          <Field label={RU ? 'Описание' : 'Description'}>
            <input value={description} onChange={(e) => setDescription(e.target.value)} className="w-full bg-panel border border-border rounded-lg px-3 py-2 text-sm text-foreground" />
          </Field>
          <Field label={RU ? 'Ключевые слова (через запятую)' : 'Keywords (comma-separated)'}>
            <textarea value={keywords} onChange={(e) => setKeywords(e.target.value)} rows={2} className="w-full bg-panel border border-border rounded-lg px-3 py-2 text-sm text-foreground" placeholder="missile, Black Sea, NATO" />
          </Field>
          <Field label={RU ? 'Субъекты' : 'Entities'}>
            <input value={entities} onChange={(e) => setEntities(e.target.value)} className="w-full bg-panel border border-border rounded-lg px-3 py-2 text-sm text-foreground" placeholder="Putin, Rybar" />
          </Field>
          <Field label={RU ? 'Темы' : 'Topics'}>
            <input value={topics} onChange={(e) => setTopics(e.target.value)} className="w-full bg-panel border border-border rounded-lg px-3 py-2 text-sm text-foreground" />
          </Field>
          <Field label={RU ? 'Исключить' : 'Exclude'}>
            <input value={excluded} onChange={(e) => setExcluded(e.target.value)} className="w-full bg-panel border border-border rounded-lg px-3 py-2 text-sm text-foreground" placeholder="sport, weather" />
          </Field>

          <div>
            <div className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground mb-1.5">Источники / Sources</div>
            <div className="flex flex-wrap gap-1.5">
              {SOURCE_TYPES.map((s) => <Chip key={s} active={sources.includes(s)} onClick={() => toggle(sources, s, setSources)}>{s}</Chip>)}
            </div>
          </div>
          <div>
            <div className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground mb-1.5">Языки / Languages</div>
            <div className="flex flex-wrap gap-1.5">
              {LANGUAGES.map((s) => <Chip key={s} active={languages.includes(s)} onClick={() => toggle(languages, s, setLanguages)}>{s}</Chip>)}
            </div>
          </div>
          <div>
            <div className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground mb-1.5">Страны / Countries</div>
            <div className="flex flex-wrap gap-1.5">
              {COUNTRY_CODES.map((s) => <Chip key={s} active={countries.includes(s)} onClick={() => toggle(countries, s, setCountries)}>{s}</Chip>)}
            </div>
          </div>

          {err && <div className="text-xs font-mono text-red-400">{err}</div>}

          <button onClick={submit} disabled={saving} className="mt-1 py-2.5 rounded-lg bg-foreground text-background text-xs font-medium uppercase tracking-widest hover:bg-foreground/85 transition cursor-pointer disabled:opacity-50">
            {saving ? '…' : RU ? 'Создать монитор' : 'Create Monitor'}
          </button>
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}
