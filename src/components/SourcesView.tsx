import React, { useEffect, useMemo, useState } from 'react';
import { Database, Circle } from 'lucide-react';
import { authFetch } from '../utils/api';

interface SourceHealth {
  source_id: string;
  status: 'LIVE' | 'DELAYED' | 'DEGRADED' | 'ERROR' | 'IDLE';
  last_success: string | null;
  last_error: string | null;
  items_last_fetch: number;
  items_hour: number;
  items_day: number;
  latency_ms: number | null;
  error_message: string | null;
}

interface SourceRecord {
  id: string;
  name: string;
  type: string;
  url?: string;
  language: string;
  country: string;
  category: string;
  reliability: number;
  active: boolean;
  health: SourceHealth;
}

function statusColor(status: string): string {
  switch (status) {
    case 'LIVE':
      return 'bg-[#4ADE80]';
    case 'ERROR':
      return 'bg-[#E5484D]';
    case 'DELAYED':
    case 'DEGRADED':
      return 'bg-[#F5B942]';
    default:
      return 'bg-[#5F6974]';
  }
}

function reliabilityColor(rel: number): string {
  if (rel >= 75) return '#4ADE80';
  if (rel >= 55) return '#F5B942';
  return '#E5484D';
}

function catColor(cat: string): string {
  const palette = ['#4F5FFF', '#8B7CFF', '#10B981', '#F59E0B', '#E5484D', '#06B6D4', '#A855F7', '#EC4899'];
  let h = 0;
  for (let i = 0; i < cat.length; i++) h = (h * 31 + cat.charCodeAt(i)) >>> 0;
  return palette[h % palette.length];
}

const TYPE_ORDER = ['RSS', 'TELEGRAM', 'REDDIT', 'SOCIAL', 'OSINT', 'CYBER', 'NEWS', 'WEB', 'OFFICIAL', 'GOVERNMENT', 'BUSINESS', 'REGIONAL'];

export const SourcesView: React.FC = () => {
  const [sources, setSources] = useState<SourceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    authFetch('/api/sources')
      .then((r) => r.json())
      .then((d) => {
        if (!alive) return;
        setSources(d.sources || []);
        setLoading(false);
      })
      .catch((e) => {
        if (!alive) return;
        setError(e?.message || 'Failed to load sources');
        setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const diversity = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of sources) counts.set(s.type, (counts.get(s.type) || 0) + 1);
    const order = TYPE_ORDER.filter((t) => counts.has(t));
    for (const t of counts.keys()) if (!order.includes(t)) order.push(t);
    const total = sources.length || 1;
    return order.map((t) => ({ type: t, count: counts.get(t)!, pct: (counts.get(t)! / total) * 100 }));
  }, [sources]);

  const liveCount = sources.filter((s) => s.health?.status === 'LIVE').length;

  // Group sources by their category so the registry reads like a catalogue
  // rather than one undifferentiated wall of cards. Largest groups first.
  const grouped = useMemo(() => {
    const map = new Map<string, SourceRecord[]>();
    for (const s of sources) {
      const key = s.category || 'Прочее';
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(s);
    }
    return [...map.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], 'ru'));
  }, [sources]);

  return (
    <div className="font-sans text-foreground pb-10">
      {/* Eyebrow + title */}
      <div className="mb-5 group tabIndex={0} outline-none">
        <div className="text-[11px] tracking-[0.12em] uppercase font-sans text-muted-foreground">Source Intelligence</div>
        <h1 className="text-2xl font-semibold mt-1">Реестр источников</h1>
        <div className="text-[12px] font-sans text-muted-foreground mt-1">
          {(sources.length || 0).toString().padStart(3, '0')} SOURCES · {liveCount} LIVE · NO FAKE DATA
        </div>
        <p className="hidden group-hover:block group-focus:block text-sm text-muted-foreground mt-2 max-w-2xl leading-relaxed">
          Все источники реальные: RSS, Telegram, Reddit и API-коллекторы. Никаких фейковых метрик.
        </p>
      </div>

      {/* Source diversity — segmented bar */}
      <div className="bg-card border border-border rounded-xl p-4 mb-5">
        <div className="text-[10px] tracking-[0.12em] uppercase font-sans text-muted-foreground mb-3">Source Diversity</div>
        {loading ? (
          <div className="text-muted-foreground text-sm">Загрузка…</div>
        ) : (
          <>
            <div className="flex h-2 w-full overflow-hidden rounded-full bg-border">
              {diversity.map((d) => (
                <div
                  key={d.type}
                  title={`${d.type}: ${d.count}`}
                  style={{ width: `${d.pct}%`, background: d.type === 'TELEGRAM' ? '#7DD3FC' : d.type === 'CYBER' || d.type === 'OSINT' ? '#4ADE80' : '#5F6974' }}
                />
              ))}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 mt-3">
              {diversity.map((d) => (
                <div key={d.type} className="flex items-center gap-1.5 text-[11px] font-sans text-muted-foreground">
                  <span className="w-2 h-2 rounded-sm" style={{ background: d.type === 'TELEGRAM' ? '#7DD3FC' : d.type === 'CYBER' || d.type === 'OSINT' ? '#4ADE80' : '#5F6974' }} />
                  {d.type} <span className="text-foreground">{d.count}</span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Source grid — grouped by category */}
      {loading ? (
        <div className="text-muted-foreground text-sm">Загрузка источников…</div>
      ) : error ? (
        <div className="text-status-error text-sm font-sans">{error}</div>
      ) : (
        <div className="flex flex-col gap-7">
          {grouped.map(([cat, items]) => (
            <section key={cat}>
              <div className="flex items-center gap-3 mb-3">
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: catColor(cat) }} />
                <h2 className="text-[15px] font-semibold tracking-tight text-foreground">{cat}</h2>
                <span className="text-[11px] font-mono text-muted-foreground px-2 py-0.5 rounded-full bg-panel border border-border">{items.length}</span>
                <div className="flex-1 h-px bg-border" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                {items.map((s) => (
                  <div
                    key={s.id}
                    className="bg-card border border-border hover:border-[rgba(111,175,138,0.25)] rounded-xl p-4 transition-all duration-200 hover:-translate-y-[1px]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[13px] font-medium truncate text-foreground">{s.name}</span>
                        </div>
                        <div className="text-[10px] font-sans uppercase tracking-wider text-muted-foreground mt-0.5">
                          {s.type} · {s.category}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Circle className={`w-2 h-2 fill-current ${statusColor(s.health?.status || 'IDLE')} text-current`} />
                      </div>
                    </div>

                    <div className="mt-3">
                      <div className="flex items-center justify-between text-[10px] font-sans uppercase tracking-wider text-muted-foreground">
                        <span>Reliability</span>
                        <span style={{ color: reliabilityColor(s.reliability) }}>{s.reliability}</span>
                      </div>
                      <div className="h-1.5 w-full mt-1 rounded-full bg-border overflow-hidden">
                        <div className="h-full rounded-full" style={{ width: `${s.reliability}%`, background: reliabilityColor(s.reliability) }} />
                      </div>
                    </div>

                    <div className="mt-3 flex items-center justify-between text-[10px] font-sans text-muted-foreground">
                      <span>{s.health?.status || 'IDLE'}</span>
                      <span>
                        {s.health?.items_day ? `${s.health.items_day}/24h` : '—'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      <div className="mt-6 flex items-center gap-2 text-[11px] font-sans text-muted-foreground">
        <Database className="w-3.5 h-3.5" />
        THEATIS SOURCE REGISTRY · все источники реальные (RSS / Telegram / Reddit / API-коллекторы)
      </div>
    </div>
  );
};
