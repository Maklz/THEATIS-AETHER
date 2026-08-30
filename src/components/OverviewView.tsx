import React, { useEffect, useState } from 'react';
import { Activity, TrendingUp, TrendingDown, Minus, ArrowUpRight, ArrowDownRight, Radio, Clock, ExternalLink } from 'lucide-react';
import { authFetch } from '../utils/api';
import { NewsItem } from '../types';

interface Trajectory { direction: string; severityDelta: number; volumeDelta: number; reliability: string; sampleSize: number; text: string; }
interface Risk { category: string; probability: 'HIGH' | 'MEDIUM' | 'LOW'; trend: 'RISING' | 'STABLE' | 'FALLING'; avgThreat: number; signalCount: number; topHeadline?: string; }
interface WeakSignal { term: string; recentCount: number; priorCount: number; growth: number; score: number; examples: { title: string; source: string; publishedAt: string }[]; }

const PROB_COLOR: Record<string, string> = { HIGH: '#E5484D', MEDIUM: '#FFB347', LOW: '#4ADE80' };
const TREND_META: Record<string, { icon: React.ComponentType<{ className?: string }>; color: string; label: string }> = {
  RISING: { icon: ArrowUpRight, color: '#E5484D', label: 'RISING' },
  FALLING: { icon: ArrowDownRight, color: '#4ADE80', label: 'FALLING' },
  STABLE: { icon: Minus, color: '#5F6670', label: 'STABLE' },
};

export const OverviewView: React.FC<{ news: NewsItem[]; lang: 'RU' | 'EN' }> = ({ news, lang }) => {
  const [traj, setTraj] = useState<Trajectory | null>(null);
  const [risks, setRisks] = useState<Risk[]>([]);
  const [signals, setSignals] = useState<WeakSignal[]>([]);
  const [loading, setLoading] = useState(true);

  // Primary load: situation + strategic risks (fast). Weak signals are heavy on
  // the backend and can block its single-threaded event loop, so they load
  // independently with a timeout and never stall the overview.
  useEffect(() => {
    let alive = true;
    Promise.all([
      authFetch('/api/threats?limit=8').then((r) => (r.ok ? r.json() : null)),
      authFetch('/api/risks').then((r) => (r.ok ? r.json() : null)),
    ]).then(([t, r]) => {
      if (!alive) return;
      if (t) setTraj(t.trajectory ?? null);
      if (r) setRisks(Array.isArray(r.risks) ? r.risks : []);
    }).finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    let alive = true;
    // Delay so the fast threats+risks requests settle first; the weak-signals
    // handler does a heavy synchronous scan that blocks the server's event loop.
    const start = setTimeout(() => {
      const ctrl = new AbortController();
      const to = setTimeout(() => ctrl.abort(), 6000);
      authFetch('/api/weak-signals?limit=6', { signal: ctrl.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((w) => { if (alive && w) setSignals(Array.isArray(w.signals) ? w.signals : []); })
        .catch(() => {})
        .finally(() => clearTimeout(to));
    }, 1500);
    return () => { alive = false; clearTimeout(start); };
  }, []);

  const regions = new Set(news.map((n) => n.region).filter(Boolean));
  const stateLabel =
    traj?.direction === 'escalating' ? (lang === 'RU' ? 'РОСТ НАПРЯЖЁННОСТИ' : 'ESCALATING')
      : traj?.direction === 'de-escalating' ? (lang === 'RU' ? 'СНИЖЕНИЕ' : 'DE-ESCALATING')
      : traj?.direction === 'insufficient-data' ? (lang === 'RU' ? 'НЕДОСТАТОЧНО ДАННЫХ' : 'INSUFFICIENT DATA')
      : (lang === 'RU' ? 'СТАБИЛЬНО' : 'STABLE');
  const stateColor = traj?.direction === 'escalating' ? '#E5484D' : traj?.direction === 'de-escalating' ? '#4ADE80' : '#A855F7';

  const t = (ru: string, en: string) => (lang === 'RU' ? ru : en);

  return (
    <div className="font-sans text-foreground pb-10">
      {/* CURRENT SITUATION */}
      <section className="bg-card border border-border rounded-xl p-6 sm:p-8 mb-6">
        <div className="flex items-center gap-3 mb-4">
          <Activity className="w-5 h-5" style={{ color: '#A855F7' }} />
          <span className="text-xs font-mono tracking-[0.16em] uppercase text-muted-foreground">
            {t('ТЕКУЩАЯ СИТУАЦИЯ', 'CURRENT SITUATION')}
          </span>
        </div>
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="flex-1">
            <div className="text-4xl font-semibold tracking-tight" style={{ color: stateColor }}>
              {stateLabel}
            </div>
            <p className="text-base text-secondary mt-2 max-w-2xl leading-relaxed">
              {traj?.text || (loading ? t('Загрузка…', 'Loading…') : t('Нет данных траектории.', 'No trajectory data.'))}
            </p>
          </div>
          <div className="grid grid-cols-3 gap-3 lg:w-[520px]">
            <Stat label={t('РЕГИОНЫ', 'REGIONS')} value={regions.size} />
            <Stat label={t('СИГНАЛЫ', 'SIGNALS')} value={risks.length + signals.length} />
            <Stat label={t('ВЫБОРКА', 'SAMPLE')} value={traj?.sampleSize ?? '—'} />
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* STRATEGIC RISKS */}
        <section className="xl:col-span-2 bg-card border border-border rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-mono tracking-[0.12em] uppercase text-foreground">
              {t('СТРАТЕГИЧЕСКИЕ РИСКИ', 'STRATEGIC RISKS')}
            </h2>
            <span className="text-xs font-mono text-muted-foreground">/api/risks</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {risks.map((r) => {
              const tm = TREND_META[r.trend] || TREND_META.STABLE;
              const TrendIcon = tm.icon;
              const probColor = PROB_COLOR[r.probability] || '#5F6670';
              return (
                <div key={r.category} className="bg-panel border border-border rounded-lg p-4 flex flex-col gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-base font-medium text-foreground leading-snug">{r.category}</span>
                    <span className="text-xs font-mono px-2 py-1 rounded" style={{ color: probColor, backgroundColor: `${probColor}1A` }}>
                      {r.probability}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-border overflow-hidden">
                    <div className="h-full" style={{ width: `${r.avgThreat}%`, backgroundColor: probColor }} />
                  </div>
                  <div className="flex items-center justify-between text-xs font-mono text-muted-foreground">
                    <span className="flex items-center gap-1" style={{ color: tm.color }}>
                      <TrendIcon className="w-4 h-4" /> {tm.label}
                    </span>
                    <span>{t('сигналов', 'signals')}: {r.signalCount}</span>
                  </div>
                </div>
              );
            })}
            {risks.length === 0 && <div className="text-sm font-mono text-muted-foreground uppercase col-span-2">{t('НЕТ ДАННЫХ', 'NO DATA')}</div>}
          </div>
        </section>

        {/* SIGNALS */}
        <section className="bg-card border border-border rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-mono tracking-[0.12em] uppercase text-foreground">
              {t('СИГНАЛЫ', 'WEAK SIGNALS')}
            </h2>
            <Radio className="w-5 h-5 text-muted-foreground" />
          </div>
          <div className="flex flex-col gap-3">
            {signals.map((s) => (
              <div key={s.term} className="bg-panel border border-border rounded-lg px-4 py-3">
                <div className="flex items-center justify-between">
                  <span className="text-base font-medium text-foreground truncate">{s.term}</span>
                  <span className="text-sm font-mono text-accent-amber ml-2 shrink-0">×{s.score}</span>
                </div>
                <div className="text-xs font-mono text-muted-foreground mt-1">
                  {t('рост', 'growth')} {s.growth.toFixed(1)} · {s.recentCount}/{s.priorCount}
                </div>
              </div>
            ))}
            {signals.length === 0 && <div className="text-sm font-mono text-muted-foreground uppercase">{t('НЕТ СИГНАЛОВ', 'NO SIGNALS')}</div>}
          </div>
        </section>
      </div>

      {/* RECENT EVENTS */}
      <section className="bg-card border border-border rounded-xl p-6 mt-6">
        <h2 className="text-lg font-mono tracking-[0.12em] uppercase text-foreground mb-4">
          {t('НЕДАВНИЕ СОБЫТИЯ', 'RECENT EVENTS')}
        </h2>
        <div className="flex flex-col gap-2">
          {news.slice(0, 6).map((n) => (
            n.sourceUrl ? (
              <a
                key={n.key}
                href={n.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-4 py-3 border-b border-border/60 last:border-0 hover:bg-panel-alt/50 transition-colors cursor-pointer group"
              >
                <Clock className="w-5 h-5 text-muted-foreground shrink-0" />
                <span className="text-sm font-mono text-muted-foreground w-28 shrink-0 truncate">{n.source}</span>
                <span className="text-base text-foreground truncate flex-1 group-hover:text-primary">{n.title}</span>
                {n.region && <span className="text-xs font-mono text-accent-blue shrink-0">{n.region}</span>}
                <ExternalLink className="w-4 h-4 text-muted-foreground shrink-0" />
              </a>
            ) : (
              <div key={n.key} className="flex items-center gap-4 py-3 border-b border-border/60 last:border-0">
                <Clock className="w-5 h-5 text-muted-foreground shrink-0" />
                <span className="text-sm font-mono text-muted-foreground w-28 shrink-0 truncate">{n.source}</span>
                <span className="text-base text-foreground truncate flex-1">{n.title}</span>
                {n.region && <span className="text-xs font-mono text-accent-blue shrink-0">{n.region}</span>}
              </div>
            )
          ))}
        </div>
      </section>
    </div>
  );
};

const Stat: React.FC<{ label: string; value: string | number }> = ({ label, value }) => (
  <div className="bg-panel border border-border rounded-lg px-4 py-4 text-center">
    <div className="text-xs font-mono tracking-[0.1em] uppercase text-muted-foreground">{label}</div>
    <div className="text-3xl font-semibold mt-1">{value}</div>
  </div>
);
