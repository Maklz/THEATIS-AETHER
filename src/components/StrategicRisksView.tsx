import React, { useEffect, useState } from 'react';
import { AlertTriangle, ArrowUpRight, ArrowDownRight, Minus } from 'lucide-react';
import { authFetch } from '../utils/api';

interface Risk { category: string; probability: 'HIGH' | 'MEDIUM' | 'LOW'; trend: 'RISING' | 'STABLE' | 'FALLING'; avgThreat: number; signalCount: number; topHeadline?: string; }
const PROB_COLOR: Record<string, string> = { HIGH: '#E5484D', MEDIUM: '#FFB347', LOW: '#4ADE80' };
const TREND_META: Record<string, { icon: React.ComponentType<{ className?: string }>; color: string }> = {
  RISING: { icon: ArrowUpRight, color: '#E5484D' },
  FALLING: { icon: ArrowDownRight, color: '#4ADE80' },
  STABLE: { icon: Minus, color: '#5F6670' },
};

export const StrategicRisksView: React.FC<{ lang: 'RU' | 'EN' }> = ({ lang }) => {
  const [risks, setRisks] = useState<Risk[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    authFetch('/api/risks').then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => alive && setRisks(Array.isArray(d.risks) ? d.risks : []))
      .catch((e) => alive && setError(String(e.message || e)))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, []);
  const t = (ru: string, en: string) => (lang === 'RU' ? ru : en);
  return (
    <div className="font-sans text-foreground pb-10">
      <div className="mb-4 group tabIndex={0} outline-none">
        <div className="text-[11px] tracking-[0.12em] uppercase font-mono text-muted-foreground">Category Risk Model</div>
        <h1 className="text-2xl font-semibold mt-1">{t('Стратегические риски', 'Strategic Risks')}</h1>
        <p className="hidden group-hover:block group-focus:block text-sm text-muted-foreground mt-1.5 max-w-2xl leading-relaxed">
          {t('Категориальная модель рисков: вероятность и тренд по каждому классу угроз, пересчитанные по корпусу.', 'Category risk model: probability and trend per threat class, recomputed from the corpus.')}
        </p>
      </div>
      {loading && <div className="text-[11px] font-mono text-muted-foreground uppercase">Loading…</div>}
      {error && <div className="text-[12px] font-mono text-accent-red">ERROR: {error}</div>}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {risks.map((r) => {
          const tm = TREND_META[r.trend] || TREND_META.STABLE;
          const TrendIcon = tm.icon;
          const pc = PROB_COLOR[r.probability] || '#5F6670';
          return (
            <div key={r.category} className="bg-card border border-border rounded-xl p-4 flex flex-col gap-3">
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-[14px] font-semibold text-foreground leading-snug">{r.category}</h3>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded shrink-0" style={{ color: pc, backgroundColor: `${pc}1A` }}>{r.probability}</span>
              </div>
              <div className="space-y-1.5">
                <Row label={t('Вероятность', 'Probability')} value={r.probability} color={pc} />
                <Row label={t('Воздействие', 'Impact')} value={`${r.avgThreat}/99`} color={pc} />
                <Row label={t('Док-в', 'Evidence')} value={`${r.signalCount} ${t('сигн.', 'sig.')}`} />
              </div>
              <div className="h-1.5 rounded-full bg-border overflow-hidden">
                <div className="h-full" style={{ width: `${r.avgThreat}%`, backgroundColor: pc }} />
              </div>
              <div className="flex items-center justify-between text-[10px] font-mono">
                <span className="flex items-center gap-1" style={{ color: tm.color }}><TrendIcon className="w-3 h-3" /> {r.trend}</span>
                {r.topHeadline && <span className="text-muted-foreground truncate max-w-[60%]">{r.topHeadline}</span>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

const Row: React.FC<{ label: string; value: string; color?: string }> = ({ label, value, color }) => (
  <div className="flex items-center justify-between text-[11px]">
    <span className="font-mono uppercase tracking-wider text-muted-foreground">{label}</span>
    <span className="font-mono" style={{ color: color || '#2C281F' }}>{value}</span>
  </div>
);
