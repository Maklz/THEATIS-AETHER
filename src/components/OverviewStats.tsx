import React, { useEffect, useState } from 'react';
import { Activity, AlertTriangle, Globe2, Radio, Flame, Layers } from 'lucide-react';
import { authFetch } from '../utils/api';
import { NewsItem } from '../types';

const SEVERITY_COLOR: Record<string, string> = {
  critical: '#E5484D',
  high: '#FFB347',
  medium: '#FFE14D',
  low: '#5F6974',
  unknown: '#2A3138',
};

function normSeverity(item: NewsItem): string {
  const s = (item.importance || item.riskLevel || '').toLowerCase();
  if (s.includes('critical')) return 'critical';
  if (s.includes('high')) return 'high';
  if (s.includes('medium') || s.includes('moderate')) return 'medium';
  if (s.includes('low')) return 'low';
  return 'unknown';
}

interface KpiProps {
  icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
  label: string;
  value: string | number;
  accent?: string;
  sub?: string;
}

const Kpi: React.FC<KpiProps> = ({ icon: Icon, label, value, accent, sub }) => (
  <div className="bg-panel border border-border rounded-lg px-3 py-2.5 flex flex-col gap-1">
    <div className="flex items-center gap-1.5 text-[10px] font-mono tracking-[0.12em] uppercase text-muted-foreground">
      <Icon className="w-3.5 h-3.5" style={accent ? { color: accent } : undefined} />
      {label}
    </div>
    <div className="text-2xl font-semibold leading-none" style={accent ? { color: accent } : undefined}>
      {value}
    </div>
    {sub && <div className="text-[10px] font-mono text-muted-foreground/70">{sub}</div>}
  </div>
);

export const OverviewStats: React.FC<{ news: NewsItem[]; newsTotal?: number; lang: 'RU' | 'EN' }> = ({
  news,
  newsTotal,
  lang,
}) => {
  const [sourcesTotal, setSourcesTotal] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    authFetch('/api/sources')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (alive && d && Array.isArray(d.sources)) setSourcesTotal(d.sources.length);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const total = newsTotal && newsTotal > 0 ? newsTotal : news.length;
  const now = Date.now();
  const last24 = news.filter((n) => {
    const t = n._date ?? (n.publishedAt ? new Date(n.publishedAt).getTime() : NaN);
    return !isNaN(t) && now - t <= 24 * 3600 * 1000;
  }).length;

  const sev: Record<string, number> = { critical: 0, high: 0, medium: 0, low: 0, unknown: 0 };
  const regions: Record<string, number> = {};
  const cats: Record<string, number> = {};
  const srcs = new Set<string>();
  for (const n of news) {
    sev[normSeverity(n)]++;
    if (n.region) regions[n.region] = (regions[n.region] || 0) + 1;
    if (n.category) cats[n.category] = (cats[n.category] || 0) + 1;
    if (n.source) srcs.add(n.source);
  }
  const topRegions = Object.entries(regions).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const topCats = Object.entries(cats).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const critHigh = sev.critical + sev.high;
  const sevTotal = sev.critical + sev.high + sev.medium + sev.low || 1;
  const sevBars = (['critical', 'high', 'medium', 'low'] as const).map((k) => ({
    k,
    pct: (sev[k] / sevTotal) * 100,
  }));

  const t = (ru: string, en: string) => (lang === 'RU' ? ru : en);

  return (
    <div className="shrink-0 border-b border-border bg-card px-4 py-3 flex flex-col gap-3">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
        <Kpi icon={Activity} label={t('СОБЫТИЯ', 'EVENTS')} value={total} sub={t('в потоке', 'in stream')} />
        <Kpi
          icon={AlertTriangle}
          label={t('КРИТ/ВЫС', 'CRIT/HIGH')}
          value={critHigh}
          accent={critHigh > 0 ? '#E5484D' : undefined}
        />
        <Kpi icon={Flame} label={t('24 ЧАСА', '24H')} value={last24} accent="#4ADE80" />
        <Kpi icon={Radio} label={t('ИСТОЧНИКИ', 'SOURCES')} value={sourcesTotal ?? srcs.size} />
        <Kpi icon={Globe2} label={t('РЕГИОНЫ', 'REGIONS')} value={Object.keys(regions).length} />
        <Kpi icon={Layers} label={t('КАТЕГОРИИ', 'CATEGORIES')} value={Object.keys(cats).length} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        <div className="bg-panel border border-border rounded-lg px-3 py-2">
          <div className="text-[10px] font-mono tracking-[0.12em] uppercase text-muted-foreground mb-1.5">
            {t('РАСПРЕДЕЛЕНИЕ ПО ТЯЖЕСТИ', 'SEVERITY MIX')}
          </div>
          <div className="flex h-2 rounded-full overflow-hidden bg-border">
            {sevBars.map((b) => (
              <div
                key={b.k}
                style={{ width: `${b.pct}%`, backgroundColor: SEVERITY_COLOR[b.k] }}
                title={`${b.k}: ${sev[b.k]}`}
              />
            ))}
          </div>
          <div className="flex flex-wrap gap-x-3 gap-y-1 mt-1.5">
            {sevBars.map((b) => (
              <span key={b.k} className="text-[10px] font-mono text-muted-foreground flex items-center gap-1">
                <span className="w-2 h-2 rounded-sm" style={{ backgroundColor: SEVERITY_COLOR[b.k] }} />
                {b.k} {sev[b.k]}
              </span>
            ))}
          </div>
        </div>

        <div className="bg-panel border border-border rounded-lg px-3 py-2">
          <div className="text-[10px] font-mono tracking-[0.12em] uppercase text-muted-foreground mb-1.5">
            {t('ТОП РЕГИОНОВ', 'TOP REGIONS')}
          </div>
          {topRegions.length === 0 ? (
            <div className="text-[10px] font-mono text-muted-foreground/60">—</div>
          ) : (
            <ul className="flex flex-col gap-0.5">
              {topRegions.map(([r, c]) => (
                <li key={r} className="flex items-center justify-between text-[11px]">
                  <span className="text-foreground truncate">{r}</span>
                  <span className="font-mono text-muted-foreground">{c}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="bg-panel border border-border rounded-lg px-3 py-2">
          <div className="text-[10px] font-mono tracking-[0.12em] uppercase text-muted-foreground mb-1.5">
            {t('ТОП КАТЕГОРИЙ', 'TOP CATEGORIES')}
          </div>
          {topCats.length === 0 ? (
            <div className="text-[10px] font-mono text-muted-foreground/60">—</div>
          ) : (
            <ul className="flex flex-col gap-0.5">
              {topCats.map(([c, n]) => (
                <li key={c} className="flex items-center justify-between text-[11px]">
                  <span className="text-foreground truncate">{c}</span>
                  <span className="font-mono text-muted-foreground">{n}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};
