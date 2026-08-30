import React, { useEffect, useState } from 'react';
import { AlertTriangle, RefreshCw, ExternalLink, TrendingUp, TrendingDown, Minus, Info } from 'lucide-react';
import { authFetch } from '../utils/api';

interface Threat {
  rank: number;
  key: string;
  title: string;
  summary: string;
  source: string;
  sourceUrl?: string;
  tier: string;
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

interface Trajectory {
  direction: 'escalating' | 'stable' | 'de-escalating' | 'insufficient-data';
  severityDelta: number;
  volumeDelta: number;
  reliability: 'low' | 'medium' | 'high';
  sampleSize: number;
  text: string;
}

interface Props {
  lang: 'RU' | 'EN';
}

const band = (v: number) => (v >= 70 ? 'high' : v >= 45 ? 'mid' : 'low');
const BAND_COLOR: Record<string, { bg: string; fg: string; ring: string }> = {
  high: { bg: '#F6EAEA', fg: '#A83232', ring: '#D8A3A3' },
  mid: { bg: '#FDF3E3', fg: '#A16207', ring: '#FCD34D' },
  low: { bg: '#E8F2ED', fg: '#1F7A4D', ring: '#9AC3AF' },
};

const Metric: React.FC<{ label: string; value: number; hint: string }> = ({ label, value, hint }) => {
  const c = BAND_COLOR[band(value)];
  return (
    <div className="flex flex-col gap-1" title={hint}>
      <span className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">{label}</span>
      <div className="flex items-center gap-2">
        <div className="h-1.5 flex-1 rounded-full bg-border overflow-hidden">
          <div className="h-full rounded-full" style={{ width: `${value}%`, backgroundColor: c.fg }} />
        </div>
        <span className="text-sm font-semibold tabular-nums" style={{ color: c.fg }}>{value}</span>
      </div>
    </div>
  );
};

export const LiveThreatBoard: React.FC<Props> = ({ lang }) => {
  const [threats, setThreats] = useState<Threat[]>([]);
  const [traj, setTraj] = useState<Trajectory | null>(null);
  const [meta, setMeta] = useState<{ corpus: number; windowHours: number | null; computedAt: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [openKey, setOpenKey] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const r = await authFetch('/api/threats?limit=15');
      if (r.ok) {
        const d = await r.json();
        setThreats(d.threats || []);
        setTraj(d.trajectory || null);
        setMeta({ corpus: d.corpus, windowHours: d.windowHours, computedAt: d.computedAt });
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    const iv = setInterval(load, 5 * 60 * 1000);
    return () => clearInterval(iv);
  }, []);

  const ru = lang === 'RU';
  const TrendIcon = traj?.direction === 'escalating' ? TrendingUp
    : traj?.direction === 'de-escalating' ? TrendingDown : Minus;

  return (
    <div className="max-w-6xl mx-auto w-full flex flex-col gap-5 select-none">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-card border border-border rounded-xl p-5 shadow-none">
          <div className="group tabIndex={0} outline-none">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[2px] text-muted-foreground">
            <AlertTriangle className="w-3.5 h-3.5" />
            {ru ? 'РЕАЛЬНЫЕ УГРОЗЫ ИЗ КОРПУСА' : 'LIVE THREATS FROM CORPUS'}
          </div>
          <h2 className="text-base font-semibold text-foreground mt-1.5">
            {ru ? 'Ранжирование по значимости' : 'Ranked by significance'}
          </h2>
            <p className="hidden group-hover:block group-focus:block text-xs text-muted-foreground mt-1 max-w-2xl leading-relaxed">
            {ru
              ? 'Каждая строка — реальный материал из ленты. Все показатели вычислены движком оценки на запрос; ничего не задано вручную.'
              : 'Every row is a real item from the feed. All figures are computed per request by the scoring engine; nothing is authored.'}
          </p>
        </div>
        <button
          onClick={load}
          disabled={loading}
          className="shrink-0 self-start flex items-center gap-2 px-3 py-2 rounded-lg border border-border bg-card hover:bg-panel-alt text-xs font-semibold text-muted-foreground cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          {ru ? 'Обновить' : 'Refresh'}
        </button>
      </div>

      {/* Trajectory strip */}
      {traj && (
        <div className="flex items-start gap-3 bg-card border border-border rounded-xl px-4 py-3 shadow-none">
          <TrendIcon className="w-4 h-4 text-foreground shrink-0 mt-0.5" />
          <div className="text-sm text-foreground leading-relaxed">
            <span className="font-semibold">{traj.text}</span>
            {traj.direction === 'insufficient-data' && (
              <span className="block mt-1 opacity-80">
                {ru
                  ? 'Выборки не хватает для вывода о тренде — система не делает утверждение вместо того, чтобы угадывать.'
                  : 'Sample too small for a trend claim — the system declines rather than guessing.'}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Threat rows */}
      {loading && threats.length === 0 ? (
        <div className="py-16 text-center text-sm text-muted-foreground uppercase tracking-widest">
          {ru ? 'Расчёт метрик...' : 'Computing metrics...'}
        </div>
      ) : threats.length === 0 ? (
        <div className="py-16 text-center text-sm text-muted-foreground">
          {ru ? 'В корпусе пока нет материалов.' : 'The corpus is still empty.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {threats.map(t => {
            const c = BAND_COLOR[band(t.threatScore)];
            const isOpen = openKey === t.key;
            return (
              <div
                key={t.key}
                style={{ borderColor: c.ring }}
                className="bg-card border rounded-xl overflow-hidden shadow-none"
              >
                <div className="flex items-start gap-3 p-4">
                  <div
                    className="shrink-0 w-9 h-9 rounded-lg border border-border shadow-none flex items-center justify-center text-sm font-bold tabular-nums"
                    style={{ backgroundColor: c.bg, color: c.fg }}
                  >
                    {t.rank}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs mb-1.5">
                      <span className="font-bold uppercase tracking-wider" style={{ color: c.fg }}>
                        {t.source}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-panel-alt text-muted-foreground font-semibold">
                        TIER {t.tier}
                      </span>
                      {t.region && (
                        <span className="px-1.5 py-0.5 rounded bg-primary/10 text-foreground font-semibold">
                          {t.region}
                        </span>
                      )}
                    </div>

                    <h3 className="text-sm font-semibold text-foreground leading-snug">
                      {t.sourceUrl ? (
                        <a href={t.sourceUrl} target="_blank" rel="noopener noreferrer"
                           className="hover:underline inline-flex items-start gap-1">
                          {t.title}
                          <ExternalLink className="w-3 h-3 mt-0.5 shrink-0 opacity-50" />
                        </a>
                      ) : t.title}
                    </h3>

                    {t.summary && (
                      <p className="text-xs text-muted-foreground mt-1.5 leading-relaxed line-clamp-2">{t.summary}</p>
                    )}

                    <div className="grid grid-cols-2 gap-x-5 gap-y-2.5 mt-3">
                      <Metric label={ru ? 'Угроза' : 'Threat'} value={t.threatScore}
                              hint={ru ? 'Тяжесть самого события' : 'Severity of the event itself'} />
                      <Metric label={ru ? 'Вероятность' : 'Probability'} value={t.probability}
                              hint={ru ? 'Насколько подтверждено независимыми источниками' : 'Corroboration across independent sources'} />
                      <Metric label={ru ? 'Каскад' : 'Cascade'} value={t.cascadeEffect}
                              hint={ru ? 'Потенциал вторичных эффектов' : 'Knock-on potential'} />
                      <Metric label={ru ? 'Уверенность' : 'Confidence'} value={t.confidence}
                              hint={ru ? 'Доверие к самой оценке' : 'Confidence in the estimate itself'} />
                    </div>

                    {t.rationale.length > 0 && (
                      <button
                        onClick={() => setOpenKey(isOpen ? null : t.key)}
                        className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground cursor-pointer"
                      >
                        <Info className="w-3 h-3" />
                        {isOpen
                          ? (ru ? 'Скрыть обоснование' : 'Hide rationale')
                          : (ru ? 'Почему такая оценка' : 'Why this score')}
                      </button>
                    )}
                  </div>
                </div>

                {isOpen && (
                  <div className="border-t px-4 py-3 bg-panel/60" style={{ borderColor: c.ring }}>
                     <div className="text-xs uppercase tracking-wider text-muted-foreground font-semibold mb-2">
                       {ru ? 'Что дало вклад в оценку' : 'What drove the score'}
                    </div>
                    <div className="flex flex-col gap-1.5">
                      {t.rationale.map((r, i) => (
                        <div key={i} className="flex items-center justify-between text-xs">
                          <span className="text-muted-foreground">{r.label}</span>
                          <span className="font-semibold tabular-nums" style={{ color: r.value >= 0 ? c.fg : '#1F7A4D' }}>
                            {r.value >= 0 ? '+' : ''}{r.value}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {meta && (
        <div className="text-xs text-muted-foreground text-center">
          {ru
            ? `Корпус: ${meta.corpus} материалов${meta.windowHours ? `, окно ${meta.windowHours} ч` : ' (окно расширено — за 48 ч мало данных)'} · обновлено ${new Date(meta.computedAt).toLocaleTimeString('ru-RU')}`
            : `Corpus: ${meta.corpus} items${meta.windowHours ? `, ${meta.windowHours}h window` : ' (window widened — too few in 48h)'} · updated ${new Date(meta.computedAt).toLocaleTimeString('en-US')}`}
        </div>
      )}
    </div>
  );
};
