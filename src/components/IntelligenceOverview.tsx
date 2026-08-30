import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search, TrendingUp, TrendingDown, Minus, AlertTriangle,
  Activity, Radio, Database, ArrowUpRight, ShieldAlert,
} from 'lucide-react';
import { NewsItem } from '../types';
import { NewsCard } from './NewsCard';

/**
 * INTELLIGENCE OVERVIEW — the workspace's home screen.
 *
 * The screen answers, in order: what is happening, what is rising, what is
 * arriving. Search sits above all of it because search is the product's primary
 * interaction, not a utility tucked into a corner.
 *
 * Every number rendered here is computed by the backend from the live corpus:
 *   · /api/risks         → four keyword-scoped risk categories, each with an
 *                          average threat score and a trend from the forecaster
 *   · /api/weak-signals  → terms whose frequency is rising against the prior window
 *   · corpus props       → item counts and the live arrival stream
 *
 * Nothing is invented. Where a figure cannot be computed the panel says so
 * ("НЕТ ДАННЫХ") rather than rendering a plausible-looking placeholder — a
 * fabricated metric in an intelligence tool is worse than an absent one.
 */

interface RiskRow {
  category: string;
  probability: 'HIGH' | 'MEDIUM' | 'LOW';
  trend: 'RISING' | 'STABLE' | 'FALLING';
  avgThreat: number;
  signalCount: number;
  topHeadline?: string;
}

interface WeakSignal {
  term: string;
  recentCount: number;
  priorCount: number;
  growth: number;
  score: number;
  examples: { title: string; source: string; publishedAt: string }[];
}

interface Props {
  lang: 'RU' | 'EN';
  news: NewsItem[];
  newsTotal: number;
  searchTerm: string;
  setSearchTerm: (t: string) => void;
  onOpenItem: (item: NewsItem) => void;
  onSeeAllThreats: () => void;
  onSeeFeed: () => void;
  activeCategory: string | null;
  setActiveCategory: (c: string | null) => void;
  categories: { key: string | null; label: string; labelEN: string }[];
}

/** Severity → the shared risk scale. Colour is never the only carrier: each
    badge also states its level in words, per the accessibility rule. */
const RISK_TONE: Record<string, { fg: string; bg: string; bd: string }> = {
  HIGH:   { fg: '#E56B6F', bg: 'rgba(229,107,111,0.10)', bd: 'rgba(229,107,111,0.28)' },
  MEDIUM: { fg: '#C7A95B', bg: 'rgba(199,169,91,0.10)',  bd: 'rgba(199,169,91,0.26)' },
  LOW:    { fg: '#719A82', bg: 'rgba(113,154,130,0.10)', bd: 'rgba(113,154,130,0.26)' },
};

const Label: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className = '' }) => (
  <span className={`font-mono text-[10px] uppercase tracking-[0.13em] text-text-tertiary ${className}`}>
    {children}
  </span>
);

const Panel: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className = '' }) => (
  <section className={`bg-card border border-border shadow-card rounded-[10px] ${className}`}>{children}</section>
);

export const IntelligenceOverview: React.FC<Props> = ({
  lang, news, newsTotal, searchTerm, setSearchTerm, onOpenItem,
  onSeeAllThreats, onSeeFeed, activeCategory, setActiveCategory, categories,
}) => {
  const ru = lang === 'RU';
  const [risks, setRisks] = useState<RiskRow[] | null>(null);
  const [signals, setSignals] = useState<WeakSignal[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState(searchTerm);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { setDraft(searchTerm); }, [searchTerm]);

  // Cmd/Ctrl+K focuses search — the shortcut the reference platforms train users
  // to reach for, and the reason search can stay a single field rather than a page.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      // Both endpoints recompute over the whole corpus on every request, and
      // while a harvest cycle is running they can block for far longer than a
      // person will wait. A bounded wait degrades the panel to an honest
      // "нет данных" instead of spinning indefinitely — and, unlike a spinner,
      // it tells the operator the figure is genuinely unavailable right now.
      const settle = async (url: string, ms = 9000) => {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), ms);
        try {
          const r = await fetch(url, { signal: ctrl.signal });
          return r.ok ? await r.json() : null;
        } catch { return null; }
        finally { clearTimeout(timer); }
      };
      const [r1, r2] = await Promise.all([settle('/api/risks'), settle('/api/weak-signals?limit=6')]);
      if (!alive) return;
      setRisks(r1?.risks ?? null);
      setSignals(r2?.signals ?? null);
      setLoading(false);
    };
    load();
    const iv = setInterval(load, 5 * 60 * 1000);
    return () => { alive = false; clearInterval(iv); };
  }, []);

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setSearchTerm(draft.trim());
    if (draft.trim()) onSeeFeed();
  };

  // Distinct sources actually present in the loaded corpus — a real count, not
  // the configured-source total, which would overstate what is currently flowing.
  const liveSourceCount = useMemo(
    () => new Set(news.map(n => n.source).filter(Boolean)).size,
    [news]
  );

  const highRiskCount = risks ? risks.filter(r => r.probability === 'HIGH').length : null;

  const recent = useMemo(() => news.slice(0, 8), [news]);

  const kpis: { label: string; value: string | number | null; hint: string; icon: React.ElementType }[] = [
    { label: ru ? 'Материалов в корпусе' : 'Corpus items', value: newsTotal || news.length, hint: ru ? 'за последние 24 часа' : 'last 24 hours', icon: Database },
    { label: ru ? 'Активных сигналов' : 'Active signals', value: signals ? signals.length : null, hint: ru ? 'рост частоты' : 'rising frequency', icon: Activity },
    { label: ru ? 'Высокий риск' : 'High risk', value: highRiskCount, hint: ru ? 'категорий из 4' : 'of 4 categories', icon: ShieldAlert },
    { label: ru ? 'Источников в потоке' : 'Sources live', value: liveSourceCount || null, hint: ru ? 'уникальных в корпусе' : 'distinct in corpus', icon: Radio },
  ];

  return (
    <div className="flex flex-col gap-4 select-none">

      {/* ── SEARCH ─────────────────────────────────────────────────────────── */}
      <Panel className="p-5 sm:p-6">
        <Label>{ru ? 'Поиск разведданных' : 'Search intelligence'}</Label>
        <form onSubmit={submitSearch} className="mt-3 flex flex-col gap-3">
          <div className="relative group">
            <Search className="w-[18px] h-[18px] absolute left-4 top-1/2 -translate-y-1/2 text-text-tertiary group-focus-within:text-primary transition-colors pointer-events-none" />
            <input
              ref={inputRef}
              value={draft}
              onChange={e => setDraft(e.target.value)}
              placeholder={ru ? 'Событие, источник, организация, регион…' : 'Event, source, organisation, region…'}
              aria-label={ru ? 'Поиск разведданных' : 'Search intelligence'}
              className="w-full h-[52px] bg-panel border border-border rounded-[9px] pl-12 pr-24 text-[14px] text-foreground
                         placeholder:text-text-tertiary outline-none transition-colors
                         focus:border-primary/60 focus:bg-panel-alt"
            />
            <kbd className="hidden sm:flex absolute right-4 top-1/2 -translate-y-1/2 items-center gap-1 font-mono text-[10px]
                            text-text-tertiary border border-border rounded px-1.5 py-0.5 pointer-events-none">
              ⌘K
            </kbd>
          </div>

          {/* Scope filters. These are the corpus categories the search actually
              supports — deliberately not an IOC/CVE/hash row, which the data
              model cannot yet answer and would be theatre. */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <Label className="mr-1">{ru ? 'Область' : 'Scope'}</Label>
            {categories.slice(0, 8).map(c => {
              const on = activeCategory === c.key || (c.key === null && !activeCategory);
              return (
                <button
                  key={c.label}
                  type="button"
                  onClick={() => setActiveCategory(c.key)}
                  className={`font-mono text-[10px] uppercase tracking-wider px-2.5 py-1.5 rounded-[6px] border transition-colors cursor-pointer ${
                    on
                      ? 'bg-primary/12 border-primary/40 text-foreground'
                      : 'bg-transparent border-border text-muted-foreground hover:text-foreground hover:border-border-strong'
                  }`}
                >
                  {ru ? c.label : c.labelEN}
                </button>
              );
            })}
          </div>
        </form>
      </Panel>

      {/* ── KPI ROW ────────────────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {kpis.map(k => {
          const Icon = k.icon;
          return (
            <Panel key={k.label} className="p-4 flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <Label>{k.label}</Label>
                <Icon className="w-3.5 h-3.5 text-text-tertiary shrink-0" />
              </div>
              {k.value === null ? (
                <span className="font-mono text-[13px] text-text-tertiary">
                  {loading ? '—' : (ru ? 'НЕТ ДАННЫХ' : 'NO DATA')}
                </span>
              ) : (
                <span className="font-mono text-[26px] leading-none font-medium text-foreground tabular-nums">
                  {k.value}
                </span>
              )}
              <span className="text-[11px] text-text-tertiary">{k.hint}</span>
            </Panel>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_1fr] gap-3">

        {/* ── STRATEGIC RISKS ──────────────────────────────────────────────── */}
        <Panel className="p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-col gap-1">
              <Label>{ru ? 'Стратегические риски' : 'Strategic risks'}</Label>
              <span className="text-[12px] text-muted-foreground">
                {ru ? 'Средняя оценка угрозы по корпусу' : 'Mean threat score across the corpus'}
              </span>
            </div>
            <button
              onClick={onSeeAllThreats}
              className="shrink-0 font-mono text-[10px] uppercase tracking-wider text-muted-foreground hover:text-primary
                         border border-border hover:border-primary/40 rounded-[6px] px-2.5 py-1.5 transition-colors cursor-pointer"
            >
              {ru ? 'Все угрозы' : 'All threats'}
            </button>
          </div>

          {!risks ? (
            <div className="py-10 text-center">
              <span className="font-mono text-[11px] uppercase tracking-wider text-text-tertiary">
                {loading ? (ru ? 'Расчёт…' : 'Computing…') : (ru ? 'Нет данных' : 'No data')}
              </span>
            </div>
          ) : (
            <div className="flex flex-col">
              {risks.map((r, i) => {
                const tone = RISK_TONE[r.probability];
                const Trend = r.trend === 'RISING' ? TrendingUp : r.trend === 'FALLING' ? TrendingDown : Minus;
                const trendLabel = r.trend === 'RISING' ? (ru ? 'растёт' : 'rising')
                  : r.trend === 'FALLING' ? (ru ? 'снижается' : 'falling') : (ru ? 'стабильно' : 'stable');
                return (
                  <div key={r.category} className={`flex flex-col gap-2 py-3 ${i > 0 ? 'border-t border-border' : ''}`}>
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[13.5px] font-medium text-foreground">{r.category}</span>
                      <span
                        className="font-mono text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-[5px] border shrink-0"
                        style={{ color: tone.fg, backgroundColor: tone.bg, borderColor: tone.bd }}
                      >
                        {r.probability}
                      </span>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="h-[3px] flex-1 rounded-full bg-panel-alt overflow-hidden">
                        <div
                          className="h-full rounded-full transition-[width] duration-500"
                          style={{ width: `${Math.max(2, r.avgThreat)}%`, backgroundColor: tone.fg }}
                        />
                      </div>
                      <span className="font-mono text-[12px] text-foreground tabular-nums w-7 text-right">{r.avgThreat}</span>
                    </div>

                    <div className="flex items-center gap-3 font-mono text-[10px] text-text-tertiary">
                      <span className="flex items-center gap-1">
                        <Trend className="w-3 h-3" />{trendLabel}
                      </span>
                      <span>·</span>
                      <span className="tabular-nums">{r.signalCount} {ru ? 'материалов' : 'items'}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Panel>

        {/* ── SIGNALS ──────────────────────────────────────────────────────── */}
        <Panel className="p-5 flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <Label>{ru ? 'Сигналы' : 'Signals'}</Label>
            <span className="text-[12px] text-muted-foreground">
              {ru ? 'Термины с растущей частотой к прошлому окну' : 'Terms rising against the prior window'}
            </span>
          </div>

          {!signals || signals.length === 0 ? (
            <div className="py-10 text-center">
              <span className="font-mono text-[11px] uppercase tracking-wider text-text-tertiary">
                {loading ? (ru ? 'Расчёт…' : 'Computing…') : (ru ? 'Сигналов не обнаружено' : 'No signals detected')}
              </span>
            </div>
          ) : (
            <div className="flex flex-col">
              {signals.map((s, i) => (
                <div key={s.term} className={`flex items-center gap-3 py-2.5 ${i > 0 ? 'border-t border-border' : ''}`}>
                  <div className="min-w-0 flex-1 flex flex-col gap-1">
                    <span className="text-[13px] text-foreground truncate">{s.term}</span>
                    <span className="font-mono text-[10px] text-text-tertiary tabular-nums">
                      {s.recentCount} ← {s.priorCount}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <div className="w-14 h-[3px] rounded-full bg-panel-alt overflow-hidden">
                      <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, Math.max(3, s.score))}%` }} />
                    </div>
                    <span className="font-mono text-[11px] text-primary tabular-nums w-11 text-right">
                      +{Math.round(s.growth * 100)}%
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>

      {/* ── LIVE INTELLIGENCE ──────────────────────────────────────────────── */}
      <Panel className="p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" />
              <Label>{ru ? 'Поток разведданных' : 'Live intelligence'}</Label>
            </div>
            <span className="text-[12px] text-muted-foreground">
              {ru ? 'Последние поступления из ленты' : 'Most recent arrivals from the feed'}
            </span>
          </div>
          <button
            onClick={onSeeFeed}
            className="shrink-0 font-mono text-[10px] uppercase tracking-wider text-muted-foreground hover:text-primary
                       border border-border hover:border-primary/40 rounded-[6px] px-2.5 py-1.5 transition-colors cursor-pointer
                       flex items-center gap-1.5"
          >
            {ru ? 'Вся лента' : 'Full feed'}
            <ArrowUpRight className="w-3 h-3" />
          </button>
        </div>

        {recent.length === 0 ? (
          <div className="py-10 text-center">
            <span className="font-mono text-[11px] uppercase tracking-wider text-text-tertiary">
              {ru ? 'Корпус пуст' : 'Corpus empty'}
            </span>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {recent.map((item) => (
              <NewsCard
                key={item.key}
                item={item}
                onCardClick={() => onOpenItem(item)}
                lang={lang}
              />
            ))}
          </div>
        )}
      </Panel>

      {/* Provenance line — what the numbers above are and are not. */}
      <div className="flex items-start gap-2 px-1 pb-2">
        <AlertTriangle className="w-3 h-3 text-text-tertiary shrink-0 mt-0.5" />
        <p className="font-mono text-[10px] text-text-tertiary leading-relaxed">
          {ru
            ? 'Все показатели вычислены на текущем корпусе за 24 часа. Исторические базы и тренды появятся после включения постоянного хранения.'
            : 'All figures are computed over the current 24-hour corpus. Historical baselines and trends require persistent storage.'}
        </p>
      </div>
    </div>
  );
};
