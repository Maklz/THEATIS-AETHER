import React, { useEffect, useState } from 'react';
import { Globe2, Radio, ShieldAlert, Waves, Plane, Anchor } from 'lucide-react';
import { authFetch } from '../utils/api';

interface Hotspot {
  cyber: number;
  military: number;
  supply: number;
  risk: number;
}
interface HotspotsData {
  hotspots: Record<string, Hotspot>;
  corpusSize: number;
  computedAt: string;
}
interface ThermalItem {
  title: string;
  summary: string;
  source: string;
  publishedAt: string | null;
  threatScore: number | null;
  region: string | null;
}

const REGION_META: Record<string, { label: string; labelRU: string; Icon: React.ComponentType<{ className?: string }> }> = {
  'black-sea': { label: 'Black Sea', labelRU: 'Чёрное море', Icon: Anchor },
  'baltic-arctic': { label: 'Baltic / Arctic', labelRU: 'Балтика / Арктика', Icon: Waves },
  'suez-red-sea': { label: 'Suez / Red Sea', labelRU: 'Суэц / Красное море', Icon: Plane },
  'taiwan-strait': { label: 'Taiwan Strait', labelRU: 'Тайваньский пролив', Icon: Globe2 },
  'middle-east': { label: 'Middle East', labelRU: 'Ближний Восток', Icon: ShieldAlert },
};

const band = (v: number) => (v >= 70 ? 'high' : v >= 45 ? 'mid' : 'low');
const BAND: Record<string, { fg: string }> = {
  high: { fg: '#E5484D' },
  mid: { fg: '#FFB347' },
  low: { fg: '#4ADE80' },
};

const Meter: React.FC<{ label: string; labelRU: string; value: number; lang: 'RU' | 'EN' }> = ({ label, labelRU, value, lang }) => {
  const fg = BAND[band(value)].fg;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between text-[9px] uppercase tracking-wider text-muted-foreground font-semibold">
        <span>{lang === 'RU' ? labelRU : label}</span>
        <span className="tabular-nums" style={{ color: fg }}>{value}</span>
      </div>
      <div className="h-1.5 rounded-full bg-panel-alt overflow-hidden">
        <div className="h-full rounded-full" style={{ width: `${value}%`, backgroundColor: fg }} />
      </div>
    </div>
  );
};

export const HotspotsView: React.FC<{ lang: 'RU' | 'EN' }> = ({ lang }) => {
  const [data, setData] = useState<HotspotsData | null>(null);
  const [thermal, setThermal] = useState<ThermalItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const ru = lang === 'RU';

  useEffect(() => {
    let alive = true;
    Promise.all([
      authFetch('/api/hotspots').then((r) => (r.ok ? r.json() : Promise.reject(new Error('hotspots ' + r.status)))),
      authFetch('/api/thermal').then((r) => (r.ok ? r.json() : null)),
    ]).then(([h, t]) => {
      if (!alive) return;
      setData(h);
      if (t && Array.isArray(t.items)) setThermal(t.items);
    }).catch((e) => alive && setError(String(e?.message || e)))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, []);

  const list = data ? Object.entries(data.hotspots) : [];

  return (
    <div className="flex flex-col gap-5 pb-10">
      <div className="group tabIndex={0} outline-none">
        <div className="text-[11px] tracking-[0.12em] uppercase font-mono text-muted-foreground flex items-center gap-2">
          <Globe2 className="w-3.5 h-3.5" />
          {ru ? 'Сеть узлов напряжённости' : 'Network of tension nodes'}
        </div>
        <h1 className="text-2xl font-semibold mt-1">
          {ru ? 'Геополитические хотспоты' : 'Geopolitical Hotspots'}
        </h1>
        <p className="hidden group-hover:block group-focus:block text-sm text-muted-foreground mt-1 max-w-2xl leading-relaxed">
          {ru
            ? 'Оценки узлов пересчитываются по частоте ключевых сигналов в корпусе по трём измерениям: кибер, военное, снабжение. Реальные данные, без ручных правок.'
            : 'Node scores are recomputed from corpus keyword frequency across three dimensions: cyber, military, supply. Real data, no manual edits.'}
        </p>
      </div>

      {loading && (
        <div className="py-16 text-center text-xs text-muted-foreground uppercase tracking-widest">
          {ru ? 'Расчёт узлов…' : 'Computing nodes…'}
        </div>
      )}
      {error && (
        <div className="py-10 text-center text-sm text-accent-red">
          {ru ? 'Не удалось загрузить данные: ' : 'Failed to load: '}{error}
        </div>
      )}

      {!loading && !error && data && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {list.map(([key, h]) => {
            const meta = REGION_META[key] || { label: key, labelRU: key, Icon: Globe2 };
            const Icon = meta.Icon;
            const b = BAND[band(h.risk)].fg;
            return (
              <div key={key} className="bg-card border border-border rounded-xl p-10 flex flex-col gap-6">
                <div className="flex items-center gap-2">
                  <Icon className="w-8 h-8 text-accent-blue" />
                  <h3 className="text-sm font-semibold text-foreground">{ru ? meta.labelRU : meta.label}</h3>
                  <span
                    className="ml-auto text-lg font-bold tabular-nums"
                    style={{ color: b }}
                  >
                    {h.risk}
                  </span>
                </div>
                <div className="flex flex-col gap-5">
                  <Meter label="CYBER" labelRU="КИБЕР" value={h.cyber} lang={lang} />
                  <Meter label="MILITARY" labelRU="ВОЕННОЕ" value={h.military} lang={lang} />
                  <Meter label="SUPPLY" labelRU="СНАБЖЕНИЕ" value={h.supply} lang={lang} />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {thermal.length > 0 && (
        <div className="bg-card border border-border rounded-xl p-5">
          <div className="text-[10px] uppercase tracking-[0.12em] text-muted-foreground font-mono flex items-center gap-2 mb-3">
            <Radio className="w-3.5 h-3.5" />
            {ru ? 'Сырые сигналы (фирмы / ACLED / ADS-B)' : 'Raw signals (firms / ACLED / ADS-B)'}
          </div>
          <div className="flex flex-col gap-2">
            {thermal.map((t, i) => (
              <div key={i} className="border-t border-border pt-2 first:border-t-0 first:pt-0">
                 <div className="flex items-center gap-2 text-[10px] text-muted-foreground font-mono">
                   <span>{t.source}</span>
                  {t.region && <span className="px-1.5 py-0.5 rounded bg-panel-alt">{t.region}</span>}
                  {t.threatScore != null && (
                    <span className="ml-auto tabular-nums" style={{ color: BAND[band(t.threatScore)].fg }}>
                      THR {t.threatScore}
                    </span>
                  )}
                </div>
                <div className="text-sm text-foreground mt-1 leading-snug">{t.title}</div>
                {t.summary && <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{t.summary}</p>}
              </div>
            ))}
          </div>
        </div>
      )}

      {data && (
        <div className="text-[10px] text-muted-foreground text-center">
          {ru
            ? `Корпус: ${data.corpusSize} материалов · обновлено ${new Date(data.computedAt).toLocaleTimeString('ru-RU')}`
            : `Corpus: ${data.corpusSize} items · updated ${new Date(data.computedAt).toLocaleTimeString('en-US')}`}
        </div>
      )}
    </div>
  );
};
