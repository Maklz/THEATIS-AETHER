import React, { useEffect, useState } from 'react';
import { Radio } from 'lucide-react';
import { authFetch } from '../utils/api';

interface WeakSignal { term: string; recentCount: number; priorCount: number; growth: number; score: number; examples: { title: string; source: string; publishedAt: string }[]; }

export const WeakSignalsView: React.FC<{ lang: 'RU' | 'EN' }> = ({ lang }) => {
  const [signals, setSignals] = useState<WeakSignal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    authFetch('/api/weak-signals?limit=12').then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => alive && setSignals(Array.isArray(d.signals) ? d.signals : []))
      .catch((e) => alive && setError(String(e.message || e)))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, []);
  const t = (ru: string, en: string) => (lang === 'RU' ? ru : en);

  return (
    <div className="font-sans text-foreground pb-10">
      <div className="flex items-center justify-between mb-4">
        <div className="group tabIndex={0} outline-none">
          <div className="text-[11px] tracking-[0.12em] uppercase font-mono text-muted-foreground">Emerging Topics</div>
          <h1 className="text-2xl font-semibold mt-1">{t('Слабые сигналы', 'Weak Signals')}</h1>
          <p className="hidden group-hover:block group-focus:block text-sm text-muted-foreground mt-1.5 max-w-2xl leading-relaxed">
            {t('Формирующиеся темы с растущей динамикой упоминаний — ранние индикаторы зарождающихся нарративов.', 'Emerging topics with growing mention dynamics — early indicators of forming narratives.')}
          </p>
        </div>
        <Radio className="w-6 h-6 text-accent-amber" />
      </div>
      {loading && <div className="text-[11px] font-mono text-muted-foreground uppercase">Loading…</div>}
      {error && <div className="text-[12px] font-mono text-accent-red">ERROR: {error}</div>}
      <div className="flex flex-col gap-2.5">
        {signals.map((s) => (
          <div key={s.term} className="bg-card border border-border rounded-xl p-4">
            <div className="flex items-center justify-between">
              <span className="text-[15px] font-semibold text-foreground">{s.term}</span>
              <div className="flex items-center gap-3 font-mono text-[11px]">
                <span className="text-muted-foreground">{t('рост', 'growth')} {s.growth.toFixed(1)}×</span>
                <span className="text-accent-amber">score {s.score}/10</span>
              </div>
            </div>
            <div className="text-[10px] font-mono text-muted-foreground mt-1">{s.recentCount} {t('сейчас', 'recent')} / {s.priorCount} {t('ранее', 'prior')}</div>
            <div className="mt-2 flex flex-col gap-1">
              {s.examples.slice(0, 3).map((ex, i) => (
                <div key={i} className="text-[11px] text-secondary truncate">· {ex.title} <span className="text-muted-foreground">— {ex.source}</span></div>
              ))}
            </div>
          </div>
        ))}
        {signals.length === 0 && !loading && (
          <div className="bg-card border border-border rounded-xl p-10 text-center text-[12px] font-mono text-muted-foreground uppercase">
            {t('НОВЫХ СИГНАЛОВ НЕТ', 'NO EMERGING SIGNALS')}
          </div>
        )}
      </div>
    </div>
  );
};
