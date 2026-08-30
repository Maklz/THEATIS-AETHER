import React from 'react';
import { TrendingUp, Globe2, Radio, AlertTriangle, Zap } from 'lucide-react';
import { NewsItem } from '../types';

interface Signal {
  id: string;
  type: 'VELOCITY' | 'GEO' | 'SOURCE' | 'SEVERITY';
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  detail: string;
  count: number;
  severity: 'critical' | 'high' | 'medium' | 'low';
  items: NewsItem[];
}

function severityOf(item: NewsItem): string {
  const s = (item.importance || item.riskLevel || '').toLowerCase();
  if (s.includes('critical')) return 'critical';
  if (s.includes('high')) return 'high';
  if (s.includes('medium') || s.includes('moderate')) return 'medium';
  if (s.includes('low')) return 'low';
  return 'low';
}

const SEV_COLOR: Record<string, string> = {
  critical: '#E5484D',
  high: '#FFB347',
  medium: '#FFE14D',
  low: '#5F6974',
};

export const SignalsView: React.FC<{ news: NewsItem[]; lang: 'RU' | 'EN' }> = ({ news, lang }) => {
  const now = Date.now();
  const WINDOW = 24 * 3600 * 1000;
  const inWindow = (t?: number) => t !== undefined && !isNaN(t) && now - t <= WINDOW;

  const withTime = news
    .map((n) => ({ n, t: n._date ?? (n.publishedAt ? new Date(n.publishedAt).getTime() : NaN) }))
    .filter((x) => !isNaN(x.t));
  const recent = withTime.filter((x) => inWindow(x.t));

  const signals: Signal[] = [];

  // 1. Velocity spikes per category
  const catAll: Record<string, number> = {};
  const catRec: Record<string, number> = {};
  for (const { n } of withTime) {
    if (!n.category) continue;
    catAll[n.category] = (catAll[n.category] || 0) + 1;
  }
  for (const { n } of recent) {
    if (!n.category) continue;
    catRec[n.category] = (catRec[n.category] || 0) + 1;
  }
  for (const cat of Object.keys(catRec)) {
    const rec = catRec[cat];
    const total = catAll[cat] || 1;
    if (rec >= 2 && rec / total >= 0.3) {
      const items = recent.filter((x) => x.n.category === cat).map((x) => x.n);
      signals.push({
        id: `vel-${cat}`,
        type: 'VELOCITY',
        icon: TrendingUp,
        title: `${cat}`,
        detail:
          lang === 'RU'
            ? `${rec} событий за 24ч — всплеск активности по этой категории.`
            : `${rec} events in 24h — activity burst for this category.`,
        count: rec,
        severity: rec >= 4 ? 'high' : 'medium',
        items,
      });
    }
  }

  // 2. Geo clusters
  const geoRec: Record<string, NewsItem[]> = {};
  for (const { n } of recent) {
    if (!n.region) continue;
    (geoRec[n.region] ||= []).push(n);
  }
  for (const region of Object.keys(geoRec)) {
    const items = geoRec[region];
    if (items.length >= 2) {
      signals.push({
        id: `geo-${region}`,
        type: 'GEO',
        icon: Globe2,
        title: region,
        detail:
          lang === 'RU'
            ? `${items.length} связанных событий в регионе за 24ч.`
            : `${items.length} correlated events in region within 24h.`,
        count: items.length,
        severity: items.length >= 4 ? 'high' : 'medium',
        items,
      });
    }
  }

  // 3. New sources (only seen in the last 24h)
  const everSeen = new Set(withTime.filter((x) => !inWindow(x.t)).map((x) => x.n.source));
  const newSources = new Set(recent.map((x) => x.n.source).filter((s) => s && !everSeen.has(s)));
  for (const src of newSources) {
    const items = recent.filter((x) => x.n.source === src).map((x) => x.n);
    signals.push({
      id: `src-${src}`,
      type: 'SOURCE',
      icon: Radio,
      title: src,
      detail:
        lang === 'RU'
          ? `Новый источник в потоке — ${items.length} сообщений за 24ч.`
          : `New source in stream — ${items.length} messages in 24h.`,
      count: items.length,
      severity: 'low',
      items,
    });
  }

  // 4. Severity concentration
  const critRec = recent.filter((x) => severityOf(x.n) === 'critical' || severityOf(x.n) === 'high');
  if (critRec.length >= 2) {
    signals.push({
      id: 'sev-burst',
      type: 'SEVERITY',
      icon: AlertTriangle,
      title: 'CRITICAL / HIGH',
      detail:
        lang === 'RU'
          ? `${critRec.length} критических/высоких событий за 24ч — концентрация тяжести.`
          : `${critRec.length} critical/high events in 24h — severity concentration.`,
      count: critRec.length,
      severity: 'critical',
      items: critRec.map((x) => x.n),
    });
  }

  signals.sort((a, b) => {
    const order = { critical: 0, high: 1, medium: 2, low: 3 };
    return order[a.severity] - order[b.severity] || b.count - a.count;
  });

  return (
    <div className="font-sans text-foreground pb-10">
      <div className="flex items-center justify-between mb-4">
        <div className="group tabIndex={0} outline-none">
          <div className="text-[11px] tracking-[0.12em] uppercase font-mono text-muted-foreground">Event-Derived Signals</div>
          <h1 className="text-2xl font-semibold mt-1">
            {lang === 'RU' ? 'Сигналы' : 'Signals'}
          </h1>
          <p className="hidden group-hover:block group-focus:block text-sm text-muted-foreground mt-1.5 max-w-2xl leading-relaxed">
            {lang === 'RU'
              ? 'Аномалии и всплески упоминаний событий в окне 24 часов, выявленные по реальным данным.'
              : 'Event-derived anomalies and mention spikes within a 24h window, from real data.'}
          </p>
        </div>
        <div className="text-[11px] font-mono text-muted-foreground">
          {lang === 'RU' ? 'ОКНО 24Ч · РЕАЛЬНЫЕ ДАННЫЕ' : '24H WINDOW · REAL DATA'}
        </div>
      </div>

      {signals.length === 0 ? (
        <div className="bg-card border border-border rounded-xl p-10 text-center">
          <Zap className="w-7 h-7 text-muted-foreground mx-auto mb-3" />
          <div className="text-[12px] font-mono uppercase tracking-wider text-muted-foreground">
            {lang === 'RU' ? 'Аномалий нет' : 'No anomalies detected'}
          </div>
          <div className="text-sm text-muted-foreground mt-1">
            {lang === 'RU'
              ? 'В окне 24ч нет всплесков. Сигналы появятся при реальной аномальной активности.'
              : 'No bursts in the 24h window. Signals appear on real anomalous activity.'}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {signals.map((s) => {
            const Icon = s.icon;
            return (
              <div key={s.id} className="bg-card border border-border rounded-xl p-4 flex flex-col gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: SEV_COLOR[s.severity] }}
                  />
                  <Icon className="w-4 h-4 text-muted-foreground" />
                  <span className="text-[10px] font-mono tracking-[0.12em] uppercase text-muted-foreground">
                    {s.type}
                  </span>
                  <span className="ml-auto text-[12px] font-mono" style={{ color: SEV_COLOR[s.severity] }}>
                    ×{s.count}
                  </span>
                </div>
                <div className="text-base font-semibold">{s.title}</div>
                <div className="text-sm text-muted-foreground">{s.detail}</div>
                {s.items.length > 0 && (
                  <ul className="mt-1 flex flex-col gap-1 border-t border-border pt-2">
                    {s.items.slice(0, 3).map((it) => (
                      <li key={it.key}>
                        {it.sourceUrl ? (
                          <a
                            href={it.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={it.source}
                            className="text-[13px] text-foreground/80 hover:text-primary truncate block cursor-pointer"
                          >
                            · {it.title}
                          </a>
                        ) : (
                          <span className="text-[13px] text-foreground/80 truncate">· {it.title}</span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
