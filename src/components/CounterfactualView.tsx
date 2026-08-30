import React, { useEffect, useState } from 'react';
import { GitBranch, Activity, ShieldAlert, Cpu, BarChart3 } from 'lucide-react';
import { authFetch } from '../utils/api';

interface AchData {
  probabilities: Record<string, number>;
  cognitiveLoad: number;
  signalCounts: Record<string, number>;
  computedAt: string;
}

const HYPOTHESES: { id: string; label: string; labelRU: string; desc: string; descRU: string }[] = [
  {
    id: 'ach-1',
    label: 'Coordinated cyber-physical sabotage',
    labelRU: 'Скоординированная кибер-физическая диверсия',
    desc: 'Adversary action combining intrusion with kinetic or infrastructure effect.',
    descRU: 'Действия противника: вторжение плюс кинетический или инфраструктурный эффект.',
  },
  {
    id: 'ach-2',
    label: 'Technical failure / accident',
    labelRU: 'Технический сбой / авария',
    desc: 'Non-malicious cause: equipment fault, firmware or vendor error.',
    descRU: 'Немалициозная причина: отказ оборудования, ошибка прошивки или вендора.',
  },
  {
    id: 'ach-3',
    label: 'Hacktivist / protest activity',
    labelRU: 'Хактивизм / протестная активность',
    desc: 'Low-capability actors: DDoS, botnets, symbolic defacement.',
    descRU: 'Субъекты низкой мощности: DDoS, ботнеты, символический дефейс.',
  },
];

const band = (v: number) => (v >= 70 ? 'high' : v >= 45 ? 'mid' : 'low');
const BAND: Record<string, { fg: string; bg: string }> = {
  high: { fg: '#E5484D', bg: 'rgba(217,108,108,0.12)' },
  mid: { fg: '#FFB347', bg: 'rgba(214,168,92,0.12)' },
  low: { fg: '#4ADE80', bg: 'rgba(111,175,138,0.12)' },
};

export const CounterfactualView: React.FC<{ lang: 'RU' | 'EN' }> = ({ lang }) => {
  const [data, setData] = useState<AchData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const ru = lang === 'RU';

  useEffect(() => {
    let alive = true;
    setLoading(true);
    authFetch('/api/ach')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
      .then((d) => alive && setData(d))
      .catch((e) => alive && setError(String(e?.message || e)))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, []);

  const probs = data?.probabilities ?? {};
  const counts = data?.signalCounts ?? {};
  const maxProb = Math.max(1, ...Object.values(probs));

  return (
    <div className="flex flex-col gap-5 pb-10">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="group tabIndex={0} outline-none">
          <div className="text-[11px] tracking-[0.12em] uppercase font-mono text-muted-foreground flex items-center gap-2">
            <GitBranch className="w-3.5 h-3.5" />
            {ru ? 'Анализ конкурирующих гипотез' : 'Analysis of Competing Hypotheses'}
          </div>
          <h1 className="text-2xl font-semibold mt-1">
            {ru ? 'Сценарии и контрфакты' : 'Scenarios & Counterfactuals'}
          </h1>
          <p className="hidden group-hover:block group-focus:block text-sm text-muted-foreground mt-1 max-w-2xl leading-relaxed">
            {ru
              ? 'Вероятности каждой гипотезы пересчитываются по частоте реальных ключевых сигналов в корпусе. Это не прогноз события, а оценка того, какая интерпретация лучше согласуется с данными.'
              : 'Each hypothesis probability is recomputed from the frequency of real keyword signals in the corpus. This is not an event forecast — it is a measure of which interpretation the evidence best supports.'}
          </p>
        </div>
        {data && (
          <div className="flex items-center gap-2 bg-card border border-border rounded-xl px-4 py-3 shrink-0">
            <Cpu className="w-4 h-4 text-accent-blue" />
            <div>
              <div className="text-[9px] uppercase tracking-wider text-muted-foreground font-semibold">
                {ru ? 'Когнитивная нагрузка' : 'Cognitive load'}
              </div>
              <div className="text-lg font-semibold tabular-nums text-foreground">
                {data.cognitiveLoad}
                <span className="text-xs text-muted-foreground">/100</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {loading && (
        <div className="py-16 text-center text-xs text-muted-foreground uppercase tracking-widest">
          {ru ? 'Расчёт гипотез…' : 'Computing hypotheses…'}
        </div>
      )}
      {error && (
        <div className="py-10 text-center text-sm text-accent-red">
          {ru ? 'Не удалось загрузить данные: ' : 'Failed to load: '}{error}
        </div>
      )}

      {!loading && !error && data && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          {HYPOTHESES.map((h) => {
            const p = probs[h.id] ?? 0;
            const c = counts[h.id] ?? 0;
            const b = BAND[band(p)];
            return (
              <div key={h.id} className="bg-card border border-border rounded-xl p-5 flex flex-col gap-3">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-semibold text-foreground leading-snug">
                    {ru ? h.labelRU : h.label}
                  </h3>
                  <span
                    className="shrink-0 text-lg font-bold tabular-nums"
                    style={{ color: b.fg }}
                  >
                    {p}%
                  </span>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {ru ? h.descRU : h.desc}
                </p>

                <div className="h-2 rounded-full bg-panel-alt overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{ width: `${(p / maxProb) * 100}%`, backgroundColor: b.fg }}
                  />
                </div>

                <div className="flex items-center justify-between text-[10px] uppercase tracking-wider mt-auto pt-1">
                  <span className="text-muted-foreground font-semibold flex items-center gap-1">
                    <BarChart3 className="w-3 h-3" />
                    {ru ? 'Сигналов' : 'Signals'}: {c}
                  </span>
                  <span className="font-mono" style={{ color: b.fg }}>
                    {band(p) === 'high' ? (ru ? 'ДОМИНИРУЕТ' : 'DOMINANT')
                      : band(p) === 'mid' ? (ru ? 'ВЕРОЯТНО' : 'LIKELY')
                      : (ru ? 'МАЛОВЕРОЯТНО' : 'UNLIKELY')}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {data && (
        <div className="text-[10px] text-muted-foreground text-center">
          {ru
            ? `Вероятности нормированы по корпусу · обновлено ${new Date(data.computedAt).toLocaleTimeString('ru-RU')}`
            : `Probabilities normalised over the corpus · updated ${new Date(data.computedAt).toLocaleTimeString('en-US')}`}
        </div>
      )}
    </div>
  );
};
