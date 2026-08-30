import React, { useEffect, useState } from 'react';
import { TrendingUp, TrendingDown, Minus, AlertTriangle, Activity } from 'lucide-react';
import { authFetch } from '../utils/api';

interface Trajectory {
  direction: string;
  severityDelta: number;
  volumeDelta: number;
  reliability: 'low' | 'medium' | 'high';
  sampleSize: number;
  text: string;
}

interface Threat {
  rank: number;
  key: string;
  title: string;
  source: string;
  region: string | null;
  publishedAt: string | null;
  threatScore: number;
  probability: number;
  cascadeEffect: number;
  confidence: number;
  scaleScore: number;
  significance: number;
  rationale: { label: string; value: number }[];
}

const DIR_META: Record<string, { label: string; color: string; icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }> }> = {
  escalating: { label: 'ЭСКАЛАЦИЯ', color: '#E5484D', icon: TrendingUp },
  'de-escalating': { label: 'ДЕЭСКАЛАЦИЯ', color: '#1F7A4D', icon: TrendingDown },
  stable: { label: 'СТАБИЛЬНО', color: '#4ADE80', icon: Minus },
  'insufficient-data': { label: 'НЕДОСТАТОЧНО ДАННЫХ', color: '#5F6974', icon: Minus },
};

const REL_COLOR = { low: '#5F6974', medium: '#FFE14D', high: '#4ADE80' };

export const ForecastView: React.FC<{ lang: 'RU' | 'EN'; news: any[]; onOpenNews?: (key: string) => void }> = ({ lang, news, onOpenNews }) => {
  const [traj, setTraj] = useState<Trajectory | null>(null);
  const [threats, setThreats] = useState<Threat[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    authFetch('/api/threats?limit=12')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => {
        if (!alive) return;
        setTraj(d.trajectory ?? null);
        setThreats(Array.isArray(d.threats) ? d.threats : []);
      })
      .catch((e) => alive && setError(String(e.message || e)))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, []);

  const dir = traj ? DIR_META[traj.direction] || DIR_META.stable : DIR_META.stable;
  const DirIcon = dir.icon;

  return (
    <div className="font-sans text-foreground pb-10">
      <div className="flex items-center justify-between mb-4">
        <div className="group tabIndex={0} outline-none">
          <div className="text-[11px] tracking-[0.12em] uppercase font-mono text-muted-foreground">Trajectory · 12h</div>
          <h1 className="text-2xl font-semibold mt-1">{lang === 'RU' ? 'Прогноз' : 'Forecast'}</h1>
          <p className="hidden group-hover:block group-focus:block text-sm text-muted-foreground mt-1.5 max-w-2xl leading-relaxed">
            {lang === 'RU'
              ? 'Оценка траектории развития событий по корпусу за последние 12 часов. Реальный движок, без ручных допущений.'
              : 'Trajectory estimate from the last 12h of the corpus. Real engine, no hand-set assumptions.'}
          </p>
        </div>
        <div className="text-[11px] font-mono text-muted-foreground">
          {lang === 'RU' ? 'РЕАЛЬНЫЙ ДВИЖОК' : 'REAL ENGINE'}
        </div>
      </div>

      {loading && <div className="text-[11px] font-mono text-muted-foreground uppercase tracking-widest">Loading…</div>}
      {error && (
        <div className="bg-card border border-border rounded-xl p-6 text-center text-[12px] font-mono text-muted-foreground">
          {lang === 'RU' ? 'Ошибка загрузки прогноза' : 'Forecast load error'}: {error}
        </div>
      )}

      {!loading && !error && traj && (
        <div className="bg-card border border-border rounded-xl p-4 flex flex-col gap-3 mb-4">
          <div className="flex items-center gap-2">
            <DirIcon className="w-5 h-5" style={{ color: dir.color }} />
            <span className="text-[12px] font-mono tracking-[0.12em] uppercase" style={{ color: dir.color }}>
              {dir.label}
            </span>
            {traj.sampleSize > 0 && (
              <span className="ml-auto text-[10px] font-mono text-muted-foreground">
                {lang === 'RU' ? 'НАДЁЖНОСТЬ' : 'RELIABILITY'}:{' '}
                <span style={{ color: REL_COLOR[traj.reliability] }}>{traj.reliability}</span>
              </span>
            )}
          </div>
          <p className="text-[13px] text-foreground leading-relaxed">{traj.text}</p>
          <div className="grid grid-cols-3 gap-2">
            <Metric label={lang === 'RU' ? 'Δ ТЯЖЕСТЬ' : 'Δ SEVERITY'} value={`${traj.severityDelta > 0 ? '+' : ''}${traj.severityDelta}%`} color={traj.severityDelta > 0 ? '#E5484D' : traj.severityDelta < 0 ? '#1F7A4D' : undefined} />
            <Metric label={lang === 'RU' ? 'Δ ОБЪЁМ' : 'Δ VOLUME'} value={`${traj.volumeDelta > 0 ? '+' : ''}${traj.volumeDelta}%`} color={traj.volumeDelta > 0 ? '#FFB347' : traj.volumeDelta < 0 ? '#A855F7' : undefined} />
            <Metric label={lang === 'RU' ? 'ВЫБОРКА' : 'SAMPLE'} value={traj.sampleSize} />
          </div>
        </div>
      )}

      {!loading && !error && threats.length > 0 && (
        <div>
          <div className="text-[10px] font-mono tracking-[0.14em] uppercase text-muted-foreground mb-2 px-1">
            {lang === 'RU' ? 'Топ угроз' : 'Top Threats'}
          </div>
          <div className="flex flex-col gap-2">
            {threats.map((t) => (
              <div
                key={t.key}
                role="button"
                tabIndex={0}
                onClick={() => onOpenNews?.(t.key)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpenNews?.(t.key); } }}
                className="bg-card border border-border rounded-lg px-3 py-2.5 flex flex-col gap-1.5 cursor-pointer hover:border-primary/60 transition-colors"
              >
                <div className="flex items-start gap-2">
                  <span className="text-[10px] font-mono text-muted-foreground mt-0.5 w-6 shrink-0">#{t.rank}</span>
                  <div className="flex-1 min-w-0">
                    <div className="text-[13px] text-foreground leading-snug">{t.title}</div>
                    <div className="text-[10px] font-mono text-muted-foreground mt-0.5 truncate">
                      {t.source}
                      {t.region ? ` · ${t.region}` : ''}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap pl-8">
                  <Chip label="THR" value={t.threatScore} color="#E5484D" />
                  <Chip label="PROB" value={t.probability} color="#FFB347" />
                  <Chip label="CAS" value={t.cascadeEffect} color="#4ADE80" />
                  <Chip label="CONF" value={t.confidence} color="#A855F7" />
                </div>
                {onOpenNews && (() => {
                  const src = news.find((n: any) => n.key === t.key)?.sourceUrl;
                  return (
                    <div className="pl-8 text-[11px] font-sans text-primary/80 mt-0.5">
                      {src ? (lang === 'RU' ? 'Открыть источник →' : 'Open source →') : (lang === 'RU' ? 'Открыть новость в ленте →' : 'Open news in feed →')}
                    </div>
                  );
                })()}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

const Metric: React.FC<{ label: string; value: string | number; color?: string }> = ({ label, value, color }) => (
  <div className="bg-panel border border-border rounded-lg px-2.5 py-2">
    <div className="text-[9px] font-mono tracking-[0.12em] uppercase text-muted-foreground">{label}</div>
    <div className="text-lg font-semibold leading-none mt-1" style={color ? { color } : undefined}>
      {value}
    </div>
  </div>
);

const Chip: React.FC<{ label: string; value: number; color: string }> = ({ label, value, color }) => (
  <span className="inline-flex items-center gap-1 text-[10px] font-mono bg-panel border border-border rounded px-1.5 py-0.5">
    <span className="text-muted-foreground">{label}</span>
    <span style={{ color }}>{value}</span>
  </span>
);
