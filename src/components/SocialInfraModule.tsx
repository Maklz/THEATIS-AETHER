import React, { useMemo, useRef, useState } from 'react';
import {
  Filter, Download, TrendingUp, Globe2, MessageSquare, MessageCircle,
  AlertTriangle, Activity, MapPin, ShieldAlert, Cpu, Eye, Radio, Check,
} from 'lucide-react';
import { NewsItem } from '../types';
import { analyzeNewsItem } from '../utils/intelligence';
import { decodeHtmlEntities } from '../utils/decode';
import { categoryKey, CATEGORY_THEME } from './NewsCard';

interface SocialInfraModuleProps {
  news: NewsItem[];
  lang: 'RU' | 'EN';
  onCardClick: (item: NewsItem) => void;
  onCategoryClick?: (category: string) => void;
  setActiveMenu?: (menu: string) => void;
}

/* ── helpers ── */
function parseDate(s?: string): Date | null {
  if (!s) return null;
  const iso = new Date(s);
  if (!isNaN(iso.getTime())) return iso;
  const m = s.match(/(\d{2})\.(\d{2})\.(\d{4})/);
  if (m) {
    const d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
    if (!isNaN(d.getTime())) return d;
  }
  return null;
}

function channelOf(source: string): 'Telegram' | 'X' | 'Reddit' | 'News' {
  const s = source.toLowerCase();
  if (source.includes('@') || s.includes('telegram')) return 'Telegram';
  if (s.includes('reddit') || s.includes('r/')) return 'Reddit';
  if (s.includes('x') || s.includes('twitter')) return 'X';
  return 'News';
}

const RU = {
  module: 'INTELLIGENCE MODULE',
  title: 'Соцсети и инфраструктура',
  desc: 'Конвергентный поток сигналов из Telegram, X, Reddit и новостных лент — нормализованный, взвешенный по источникам и преобразованный в аналитическую картину в реальном времени.',
  filters: 'Фильтры',
  export: 'Экспорт',
  materials: 'МАТЕРИАЛОВ ЗА СУТКИ',
  sources: 'ТОП ИСТОЧНИКОВ',
  regions: 'ТОП РЕГИОНОВ',
  dynamics: 'ДИНАМИКА УПОМИНАНИЙ',
  risks: 'СТРАТЕГИЧЕСКИЕ РИСКИ',
  telegram: 'Telegram',
  x: 'X',
  reddit: 'Reddit',
  news: 'Новости',
  importance: 'ВАЖНОСТЬ',
  confidence: 'ДОВЕРИЕ',
  translated: 'ПЕРЕВЕДЕНО',
  high: 'ВЫСОКАЯ',
  medium: 'СРЕДНЯЯ',
  low: 'НИЗКАЯ',
  sev: 'СЕРЬЁЗНОСТЬ',
};

/* ── small sparkline ── */
function Sparkline({ points, color }: { points: number[]; color: string }) {
  if (points.length < 2) return null;
  const W = 220, H = 48, p = 4;
  const max = Math.max(...points, 1);
  const min = Math.min(...points, 0);
  const span = max - min || 1;
  const pts = points.map((v, i) => {
    const x = p + (i / (points.length - 1)) * (W - 2 * p);
    const y = H - p - ((v - min) / span) * (H - 2 * p);
    return [x, y] as [number, number];
  });
  const d = pts.map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt[0].toFixed(1)},${pt[1].toFixed(1)}`).join(' ');
  const area = `${d} L${pts[pts.length - 1][0].toFixed(1)},${H - p} L${pts[0][0].toFixed(1)},${H - p} Z`;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-12" preserveAspectRatio="none">
      <defs>
        <linearGradient id="spark" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.28" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill="url(#spark)" />
      <path d={d} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

/* ── multi-series line chart with glass tooltip ── */
interface Series { name: string; color: string; points: number[] }
function LineChart({ series, labels }: { series: Series[]; labels: string[] }) {
  const W = 760, H = 260, p = 28;
  const [hover, setHover] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const all = series.flatMap((s) => s.points);
  const max = Math.max(...all, 1);
  const n = labels.length;
  const xAt = (i: number) => p + (i / (n - 1)) * (W - 2 * p);
  const yAt = (v: number) => H - p - (v / max) * (H - 2 * p);
  const grid = [0, 0.25, 0.5, 0.75, 1].map((g) => Math.round(max * g));

  const onMove = (e: React.MouseEvent) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = (e.clientX - rect.left) / rect.width;
    const idx = Math.round(x * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, idx)));
  };

  return (
    <div className="relative">
      <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
        {grid.map((g, i) => (
          <g key={i}>
            <line x1={p} y1={yAt(g)} x2={W - p} y2={yAt(g)} stroke="rgba(20,30,70,0.07)" strokeWidth="1" />
            <text x={6} y={yAt(g) + 3} fontSize="9" fill="rgba(20,30,70,0.4)" fontFamily="IBM Plex Mono, monospace">{g}</text>
          </g>
        ))}
        {series.map((s) => {
          const d = s.points.map((v, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yAt(v).toFixed(1)}`).join(' ');
          return <path key={s.name} d={d} fill="none" stroke={s.color} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />;
        })}
        {hover !== null && (
          <line x1={xAt(hover)} y1={p} x2={xAt(hover)} y2={H - p} stroke="rgba(79,95,255,0.35)" strokeWidth="1" strokeDasharray="3 3" />
        )}
        {hover !== null && series.map((s) => (
          <circle key={s.name} cx={xAt(hover)} cy={yAt(s.points[hover])} r="3.5" fill="#fff" stroke={s.color} strokeWidth="2" />
        ))}
        {labels.map((l, i) => i % Math.ceil(n / 7) === 0 && (
          <text key={i} x={xAt(i)} y={H - 8} fontSize="9" fill="rgba(20,30,70,0.45)" textAnchor="middle" fontFamily="IBM Plex Mono, monospace">{l}</text>
        ))}
      </svg>
      {hover !== null && (
        <div
          className="glass-floating absolute top-2 rounded-xl px-3 py-2 text-[11px] font-mono pointer-events-none"
          style={{ left: `calc(${(hover / (n - 1)) * 100}% - 60px)` }}
        >
          <div className="text-muted-foreground mb-1">{labels[hover]}</div>
          {series.map((s) => (
            <div key={s.name} className="flex items-center gap-2 whitespace-nowrap">
              <span className="w-2 h-2 rounded-full" style={{ background: s.color }} />
              <span className="text-foreground">{s.name}</span>
              <span className="ml-auto text-foreground font-semibold tabular-nums">{s.points[hover]}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ── intelligence capsule ── */
function Capsule({ label, value, tone }: { label: string; value: string; tone: 'high' | 'medium' | 'low' }) {
  const map = {
    high: 'bg-[rgba(239,68,68,0.12)] text-[#D6453F] border-[rgba(239,68,68,0.30)]',
    medium: 'bg-[rgba(245,158,11,0.12)] text-[#B7791F] border-[rgba(245,158,11,0.30)]',
    low: 'bg-[rgba(79,95,255,0.10)] text-[#3B47E0] border-[rgba(79,95,255,0.28)]',
  }[tone];
  return (
    <div className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 ${map}`}>
      <span className="text-[9px] font-mono uppercase tracking-[0.14em] opacity-80">{label}</span>
      <span className="text-[11px] font-semibold tracking-tight">{value}</span>
    </div>
  );
}

function importanceTone(tier?: string): 'high' | 'medium' | 'low' {
  if (tier === 'S' || tier === 'S+' || tier === 'A') return 'high';
  if (tier === 'B') return 'medium';
  return 'low';
}

/* ── event card ── */
function EventCard({
  item, primary, onCardClick, onCategoryClick,
}: {
  item: NewsItem; primary: boolean; onCardClick: (i: NewsItem) => void;
  onCategoryClick?: (c: string) => void;
}) {
  const a = useMemo(() => analyzeNewsItem(item), [item]);
  const tone = importanceTone(item.tier);
  const theme = CATEGORY_THEME[categoryKey(a.category)];
  const stripHtml = (t: string) => (t ? t.replace(/<[^>]*>/g, '') : '');
  const cleanTitle = stripHtml(decodeHtmlEntities(item.title));
  const cleanSummary = stripHtml(decodeHtmlEntities(item.summary));
  const initial = (item.source || '?').replace(/^@/, '').charAt(0).toUpperCase();
  const handle = (() => {
    const s = (item.source || '').trim();
    if (s.startsWith('@')) return s;
    const slug = s.toLowerCase().replace(/[^a-z0-9а-яё]/gi, '').slice(0, 22);
    return '@' + (slug || 'channel');
  })();
  const text = (cleanSummary && cleanSummary.trim().length > 0 && cleanSummary !== cleanTitle)
    ? cleanSummary
    : cleanTitle;
  return (
    <article className="glass-card rounded-2xl p-5 sm:p-6 flex flex-col gap-4 cursor-pointer" onClick={() => onCardClick(item)}>
      {/* Telegram-style channel header */}
      <div className="flex items-center gap-3">
        <div
          style={{ backgroundColor: `${theme.accent}1F`, color: theme.accent }}
          className="w-10 h-10 rounded-full flex items-center justify-center shrink-0 font-bold text-base border border-border/60 shadow-[0_1px_2px_rgba(40,50,100,0.10)]"
        >
          {initial}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1">
            <span className="font-semibold text-foreground truncate text-[15px] leading-tight">{item.source}</span>
            <span className="text-primary shrink-0" aria-hidden>✓</span>
          </div>
          <div className="text-[11px] text-muted-foreground truncate font-mono">
            {handle} · {a.category} · {a.country}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[11px] text-muted-foreground font-mono whitespace-nowrap">{item.publishedAt}</span>
          {item._translated && (
            <span className="bg-[rgba(79,95,255,0.10)] text-[#3B47E0] border border-[rgba(79,95,255,0.28)] px-2 py-0.5 rounded text-[10px] font-mono font-semibold whitespace-nowrap">
              {RU.translated}
            </span>
          )}
        </div>
      </div>

      <div className={`flex ${primary ? 'flex-col lg:flex-row gap-5' : 'flex-col gap-3'}`}>
        <div className="flex-1 flex flex-col gap-3">
          <h3 className={`font-semibold text-foreground tracking-tight leading-snug ${primary ? 'text-2xl sm:text-3xl' : 'text-lg'}`}>
            {cleanTitle}
          </h3>
          {primary && (
            <p className="text-[14px] leading-relaxed text-foreground/80 line-clamp-4">{text}</p>
          )}
          <div className="flex flex-wrap gap-2 mt-1">
            <Capsule label={RU.importance} value={tone === 'high' ? RU.high : tone === 'medium' ? RU.medium : RU.low} tone={tone} />
            <Capsule label={RU.confidence} value={`${a.trustScore}%`} tone="low" />
          </div>
        </div>
        {item.imageUrl && (
          <img
            src={item.imageUrl}
            alt=""
            loading="lazy"
            onClick={(e) => { e.stopPropagation(); onCardClick(item); }}
            className={`object-cover rounded-xl border border-[rgba(20,30,70,0.10)] cursor-pointer ${primary ? 'lg:w-[58%] max-h-[320px]' : 'w-full max-h-44'}`}
          />
        )}
      </div>

      {onCategoryClick && (
        <button
          onClick={(e) => { e.stopPropagation(); onCategoryClick(a.category); }}
          className="self-start text-[11px] font-mono uppercase tracking-[0.14em] text-[#3B47E0] hover:underline"
        >
          {a.category} →
        </button>
      )}
    </article>
  );
}

export const SocialInfraModule: React.FC<SocialInfraModuleProps> = ({ news, lang, onCardClick, onCategoryClick, setActiveMenu }) => {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [activeChannels, setActiveChannels] = useState<Set<string>>(new Set());

  const channelFilters: { key: string; label: string }[] = [
    { key: 'Telegram', label: RU.telegram },
    { key: 'X', label: RU.x },
    { key: 'Reddit', label: RU.reddit },
    { key: 'News', label: RU.news },
  ];
  const toggleChannel = (k: string) =>
    setActiveChannels((prev) => {
      const n = new Set(prev);
      if (n.has(k)) n.delete(k); else n.add(k);
      return n;
    });

  // The Фильтры popover narrows the whole module (metrics, charts, feed) to the
  // selected channels. An empty set means "all channels" — no filtering.
  const filteredNews = useMemo(() => {
    if (activeChannels.size === 0) return news;
    return news.filter((i) => activeChannels.has(channelOf(i.source)));
  }, [news, activeChannels]);

  const data = useMemo(() => {
    const items = filteredNews.slice();
    const dates = items.map((i) => parseDate(i.publishedAt)).filter((d): d is Date => d !== null);
    const maxDate = dates.length ? new Date(Math.max(...dates.map((d) => d.getTime()))) : new Date();
    const dayMs = 86_400_000;
    const windowStart = maxDate.getTime() - dayMs;
    const last24 = items.filter((i) => {
      const d = parseDate(i.publishedAt);
      return d && d.getTime() >= windowStart && d.getTime() <= maxDate.getTime() + dayMs;
    }).length || items.length;

    const srcCount = new Map<string, number>();
    const regCount = new Map<string, number>();
    const catCount = new Map<string, number>();
    const chCount = { Telegram: 0, X: 0, Reddit: 0, News: 0 };
    items.forEach((i) => {
      srcCount.set(i.source, (srcCount.get(i.source) || 0) + 1);
      const a = analyzeNewsItem(i);
      if (a.country && a.country !== 'Глобально') regCount.set(a.country, (regCount.get(a.country) || 0) + 1);
      catCount.set(a.category, (catCount.get(a.category) || 0) + 1);
      chCount[channelOf(i.source)]++;
    });

    const topSources = [...srcCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
    const topRegions = [...regCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([name, count]) => ({ name, count }));

    const days = 14;
    const buckets: Record<string, { Telegram: number; X: number; Reddit: number; News: number; total: number }> = {};
    const labels: string[] = [];
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(maxDate.getTime() - i * dayMs);
      const key = `${d.getDate()}.${d.getMonth() + 1}`;
      labels.push(key);
      buckets[key] = { Telegram: 0, X: 0, Reddit: 0, News: 0, total: 0 };
    }
    items.forEach((i) => {
      const d = parseDate(i.publishedAt);
      if (!d) return;
      const diff = Math.floor((maxDate.getTime() - d.getTime()) / dayMs);
      if (diff < 0 || diff >= days) return;
      const key = `${d.getDate()}.${d.getMonth() + 1}`;
      if (buckets[key]) { const ch = channelOf(i.source); buckets[key][ch]++; buckets[key].total++; }
    });
    const series: Series[] = [
      { name: RU.telegram, color: '#4F5FFF', points: labels.map((l) => buckets[l].Telegram) },
      { name: RU.x, color: '#8B7CFF', points: labels.map((l) => buckets[l].X) },
      { name: RU.reddit, color: '#F59E0B', points: labels.map((l) => buckets[l].Reddit) },
      { name: RU.news, color: '#10B981', points: labels.map((l) => buckets[l].News) },
    ];
    const totals = labels.map((l) => buckets[l].total);

    const topCats = [...catCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
    const total = items.length || 1;
    const risks = topCats.map(([cat, cnt], idx) => {
      const sev = idx === 0 ? 'high' : idx < 3 ? 'medium' : 'low';
      const prob = Math.round((cnt / total) * 100);
      return { cat, cnt, prob, sev };
    });

    return { last24, topSources, topRegions, series, labels, totals, risks, chCount };
  }, [filteredNews]);

  const primary = filteredNews[0];
  const secondary = filteredNews.slice(1, 5);

  const riskMeta: Record<string, { icon: React.ComponentType<{ className?: string }>; desc: string }> = {
    'Военные события': { icon: ShieldAlert, desc: 'Эскалация тактических действий и перегруппировка сил в зоне конфликта.' },
    'Cyber': { icon: Cpu, desc: 'Рост активности APT-группировок и утечек инфраструктурных данных.' },
    'Экономика': { icon: TrendingUp, desc: 'Санкционное давление и волатильность энергетических рынков.' },
    'Политика': { icon: Globe2, desc: 'Дипломатическая неопределённость и сдвиги в альянсах.' },
    'Технологии': { icon: Cpu, desc: 'Ускорение технологического доминирования и ИИ-гонки.' },
    'AI': { icon: Cpu, desc: 'Качественный скачок ИИ-возможностей и связанные риски.' },
    'Энергетика': { icon: Activity, desc: 'Напряжённость вокруг энергомаршрутов и поставок.' },
    'OSINT': { icon: Eye, desc: 'Рост открытой разведывательной активности и дезинформации.' },
  };

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div className="group tabIndex={0} outline-none">
          <div className="eyebrow flex items-center gap-1.5">
            <span className="text-[#4F5FFF]">◆</span> {RU.module}
          </div>
          <h1 className="mt-2 text-[32px] sm:text-[38px] font-semibold tracking-[-0.02em] text-foreground leading-[1.05]">
            {RU.title}
          </h1>
          <p className="hidden group-hover:block group-focus:block mt-2 max-w-2xl text-[14px] text-muted-foreground leading-relaxed">{RU.desc}</p>
        </div>
        <div className="relative flex items-center gap-2 shrink-0">
          <button
            onClick={() => setFiltersOpen((o) => !o)}
            className={`glass-btn rounded-xl h-9 px-3.5 inline-flex items-center gap-2 text-[12px] font-medium cursor-pointer transition-all ${activeChannels.size > 0 ? 'text-[#4F5FFF] border-[rgba(79,95,255,0.45)]' : 'text-foreground'}`}
          >
            <Filter className="w-4 h-4" /> {RU.filters}
            {activeChannels.size > 0 && (
              <span className="ml-0.5 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-[#4F5FFF] text-white text-[10px] font-semibold">
                {activeChannels.size}
              </span>
            )}
          </button>
          {filtersOpen && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setFiltersOpen(false)} />
              <div className="absolute right-0 top-11 z-50 w-64 glass-surface rounded-xl border border-[rgba(20,30,70,0.12)] p-3 flex flex-col gap-3 shadow-xl">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-mono uppercase tracking-[0.14em] text-muted-foreground">{RU.filters}</span>
                  {activeChannels.size > 0 && (
                    <button onClick={() => setActiveChannels(new Set())} className="text-[11px] text-[#3B47E0] hover:underline cursor-pointer">
                      {lang === 'RU' ? 'Сбросить' : 'Reset'}
                    </button>
                  )}
                </div>
                <div className="flex flex-col gap-1.5">
                  {channelFilters.map((c) => {
                    const on = activeChannels.has(c.key);
                    return (
                      <button
                        key={c.key}
                        onClick={() => toggleChannel(c.key)}
                        className={`flex items-center justify-between px-3 py-2 rounded-lg border text-[13px] transition-all cursor-pointer ${on ? 'bg-[rgba(79,95,255,0.12)] border-[rgba(79,95,255,0.4)] text-foreground' : 'bg-transparent border-border text-muted-foreground hover:text-foreground'}`}
                      >
                        <span>{c.label}</span>
                        <span className={`w-4 h-4 rounded border flex items-center justify-center ${on ? 'bg-[#4F5FFF] border-[#4F5FFF] text-white' : 'border-border'}`}>
                          {on && <Check className="w-3 h-3" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}
          <button
            onClick={() => {
              const rows = filteredNews.map((i) => [i.source, i.publishedAt, i.title, i.tier || ''].join('\t'));
              const blob = new Blob([rows.join('\n')], { type: 'text/plain;charset=utf-8' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = 'social-infra-export.tsv';
              a.click();
              URL.revokeObjectURL(url);
            }}
            className="glass-btn rounded-xl h-9 px-3.5 inline-flex items-center gap-2 text-[12px] font-medium text-foreground cursor-pointer"
          >
            <Download className="w-4 h-4" /> {RU.export}
          </button>
        </div>
      </header>

      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="glass-surface rounded-2xl p-5 flex flex-col gap-3">
          <div className="text-[10px] font-mono uppercase tracking-[0.16em] text-muted-foreground">{RU.materials}</div>
          <div className="flex items-end gap-3">
            <span className="display-number text-foreground">{data.last24}</span>
            <span className="text-[12px] font-medium text-muted-foreground mb-2">
              {lang === 'RU' ? 'за последние 24ч' : 'in the last 24h'}
            </span>
          </div>
          <Sparkline points={data.totals} color="#4F5FFF" />
          <div className="flex items-center justify-between text-[11px] font-mono text-muted-foreground pt-1">
            <span className="inline-flex items-center gap-1"><MessageSquare className="w-3 h-3 text-[#4F5FFF]" /> {RU.telegram} {data.chCount.Telegram}</span>
            <span className="inline-flex items-center gap-1"><Radio className="w-3 h-3 text-[#8B7CFF]" /> {RU.x} {data.chCount.X}</span>
            <span className="inline-flex items-center gap-1"><MessageCircle className="w-3 h-3 text-[#F59E0B]" /> {RU.reddit} {data.chCount.Reddit}</span>
          </div>
        </div>

        <div className="glass-surface rounded-2xl p-5 flex flex-col gap-3">
          <div className="text-[10px] font-mono uppercase tracking-[0.16em] text-muted-foreground">{RU.sources}</div>
          <div className="flex flex-col gap-2 mt-1">
            {data.topSources.map(([name, cnt]) => (
              <div key={name} className="flex items-center justify-between gap-2">
                <span className="text-[13px] text-foreground truncate">{name}</span>
                <span className="shrink-0 text-[11px] font-mono px-2 py-0.5 rounded-full bg-[rgba(79,95,255,0.10)] text-[#3B47E0] border border-[rgba(79,95,255,0.25)]">
                  {cnt}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="glass-surface rounded-2xl p-5 flex flex-col gap-3">
          <div className="text-[10px] font-mono uppercase tracking-[0.16em] text-muted-foreground">{RU.regions}</div>
          <div className="flex flex-col gap-1.5">
            {data.topRegions.map((reg) => (
              <div key={reg.name} className="flex items-center justify-between gap-2">
                <span className="text-[13px] text-foreground truncate inline-flex items-center gap-1.5">
                  <MapPin className="w-3 h-3 text-muted-foreground" /> {reg.name}
                </span>
                <span className="shrink-0 text-[11px] font-mono text-muted-foreground">{reg.count}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="flex flex-col gap-4">
        {filteredNews.length === 0 ? (
          <div className="glass-surface rounded-2xl p-10 flex flex-col items-center justify-center text-center gap-2 text-muted-foreground">
            <Filter className="w-6 h-6 opacity-50" />
            <span className="text-[13px] font-medium">{lang === 'RU' ? 'Нет материалов по выбранным фильтрам' : 'No materials match the selected filters'}</span>
            <button onClick={() => setActiveChannels(new Set())} className="text-[12px] text-[#3B47E0] hover:underline mt-1 cursor-pointer">
              {lang === 'RU' ? 'Сбросить фильтры' : 'Reset filters'}
            </button>
          </div>
        ) : (
          <>
            {primary && <EventCard item={primary} primary onCardClick={onCardClick} onCategoryClick={onCategoryClick} />}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {secondary.map((item) => (
                <EventCard key={item.key} item={item} primary={false} onCardClick={onCardClick} onCategoryClick={onCategoryClick} />
              ))}
            </div>
          </>
        )}
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="glass-surface rounded-2xl p-5 lg:col-span-2 flex flex-col gap-3">
          <div className="text-[10px] font-mono uppercase tracking-[0.16em] text-muted-foreground">{RU.dynamics}</div>
          <LineChart series={data.series} labels={data.labels} />
          <div className="flex flex-wrap gap-4 text-[11px] font-mono text-muted-foreground">
            {data.series.map((s) => (
              <span key={s.name} className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full" style={{ background: s.color }} /> {s.name}
              </span>
            ))}
          </div>
        </div>

        <div className="glass-surface rounded-2xl p-5 flex flex-col gap-3">
          <div className="text-[10px] font-mono uppercase tracking-[0.16em] text-muted-foreground">{RU.risks}</div>
          <div className="flex flex-col gap-3">
            {data.risks.map((r) => {
              const meta = riskMeta[r.cat] || { icon: AlertTriangle, desc: 'Структурный риск, выявленный по корпусу источников.' };
              const Icon = meta.icon;
              const sevColor = r.sev === 'high' ? '#EF4444' : r.sev === 'medium' ? '#F59E0B' : '#4F5FFF';
              return (
                <div key={r.cat} className="flex flex-col gap-1.5 pb-3 border-b border-[rgba(20,30,70,0.06)] last:border-0">
                  <div className="flex items-center gap-2">
                    <Icon className="w-4 h-4 text-[#4F5FFF] shrink-0" />
                    <span className="text-[14px] font-medium text-foreground flex-1">{r.cat}</span>
                    <span className="text-[20px] font-semibold tabular-nums" style={{ color: sevColor }}>{r.prob}%</span>
                  </div>
                  <p className="text-[12px] text-muted-foreground leading-snug pl-6">{meta.desc}</p>
                  <div className="pl-6 flex items-center gap-2 text-[10px] font-mono uppercase tracking-[0.12em]">
                    <span className="text-muted-foreground">{RU.sev}:</span>
                    <span style={{ color: sevColor }}>{r.sev === 'high' ? RU.high : r.sev === 'medium' ? RU.medium : RU.low}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
};
