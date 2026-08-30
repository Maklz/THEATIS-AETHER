import React, { useMemo, useState } from 'react';
import { Clock, Languages } from 'lucide-react';
import { NewsItem } from '../types';
import { translateBatchClient } from '../utils/translateApi';

function dayKey(t?: number): string {
  if (t === undefined || isNaN(t as number)) return '未知';
  const d = new Date(t as number);
  return d.toISOString().slice(0, 10);
}

function fmtTime(t?: number): string {
  if (t === undefined || isNaN(t as number)) return '';
  const d = new Date(t as number);
  return d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
}

function fmtDay(t?: number, lang: 'RU' | 'EN' = 'RU'): string {
  if (t === undefined || isNaN(t as number)) return lang === 'RU' ? 'Без даты' : 'No date';
  const d = new Date(t as number);
  return d.toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'short' });
}

function TimelineCard({ it, lang, onOpenNews }: { it: NewsItem; lang: 'RU' | 'EN'; onOpenNews?: (key: string) => void }) {
  const [translated, setTranslated] = useState(false);
  const [loading, setLoading] = useState(false);
  const [tr, setTr] = useState<{ title: string; summary: string } | null>(null);

  const handleTranslate = async () => {
    if (translated) {
      setTranslated(false);
      return;
    }
    if (tr) {
      setTranslated(true);
      return;
    }
    setLoading(true);
    try {
      const summary = it.summary || '';
      const res = await translateBatchClient([it.title || '', summary], 'ru');
      setTr({ title: res[0] ?? it.title, summary: res[1] ?? summary });
      setTranslated(true);
    } finally {
      setLoading(false);
    }
  };

  const title = translated && tr ? tr.title : it.title;
  const summary = translated && tr ? tr.summary : it.summary;

  return (
    <div className="relative">
      <span className="absolute -left-[21px] top-1.5 w-2 h-2 rounded-full bg-primary/70 border border-background" />
      <div
        role="button"
        tabIndex={0}
        onClick={() => onOpenNews?.(it.key)}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpenNews?.(it.key); } }}
        className="bg-card border border-border rounded-lg px-4 py-3 cursor-pointer hover:border-primary/60 transition-colors"
      >
        <div className="flex items-center gap-2 text-[10px] font-mono text-muted-foreground">
          <span>{fmtTime(it._date ?? (it.publishedAt ? new Date(it.publishedAt).getTime() : NaN))}</span>
          <span className="truncate">{it.source}</span>
          {it.region && <span className="ml-auto truncate text-primary/80">{it.region}</span>}
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); handleTranslate(); }}
            className="ml-1 shrink-0 inline-flex items-center gap-1 rounded-md border border-border px-1.5 py-0.5 text-[10px] font-medium text-foreground/80 hover:text-foreground hover:border-primary/50 transition-colors"
            title={lang === 'RU' ? 'Перевести на русский' : 'Translate to Russian'}
          >
            <Languages className="w-3 h-3" />
            RU
          </button>
        </div>
        {loading && <div className="text-sm text-muted-foreground mt-1">…</div>}
        <div className="text-base text-foreground mt-0.5 leading-snug font-medium">{title}</div>
        {summary && <div className="text-sm text-muted-foreground mt-1 leading-snug">{summary}</div>}
        {onOpenNews && (
          <div className="text-xs font-sans text-primary/80 mt-1">
            {it.sourceUrl
              ? (lang === 'RU' ? 'Открыть источник →' : 'Open source →')
              : (lang === 'RU' ? 'Открыть новость в ленте →' : 'Open news in feed →')}
          </div>
        )}
      </div>
    </div>
  );
}

export const TimelineView: React.FC<{ news: NewsItem[]; lang: 'RU' | 'EN'; onOpenNews?: (key: string) => void }> = ({ news, lang, onOpenNews }) => {
  const groups = useMemo(() => {
    const withTime = news
      .map((n) => ({ n, t: n._date ?? (n.publishedAt ? new Date(n.publishedAt).getTime() : NaN) }))
      .sort((a, b) => (b.t || 0) - (a.t || 0));
    const map = new Map<string, { t?: number; items: NewsItem[] }>();
    for (const { n, t } of withTime) {
      const k = dayKey(t);
      if (!map.has(k)) map.set(k, { t, items: [] });
      map.get(k)!.items.push(n);
    }
    return Array.from(map.entries());
  }, [news]);

  return (
    <div className="font-sans text-foreground pb-10">
      <div className="flex items-center justify-between mb-4">
        <div className="group tabIndex={0} outline-none">
          <div className="text-[11px] tracking-[0.12em] uppercase font-mono text-muted-foreground">Chronological Stream</div>
          <h1 className="text-2xl font-semibold mt-1">{lang === 'RU' ? 'Хронология' : 'Timeline'}</h1>
          <p className="hidden group-hover:block group-focus:block text-xs text-muted-foreground mt-1.5 max-w-2xl leading-relaxed">
            {lang === 'RU'
              ? 'Поток материалов, выстроенный по времени публикации — от самых свежих к более ранним. Сгруппировано по дням; в каждой карточке доступен перевод на русский и переход к источнику.'
              : 'The stream arranged by publication time — newest first. Grouped by day; each card offers Russian translation and a link to the source.'}
          </p>
        </div>
        <div className="text-[11px] font-mono text-muted-foreground">
          {lang === 'RU' ? 'ПО ДАТАМ ПУБЛИКАЦИИ' : 'BY PUBLICATION DATE'}
        </div>
      </div>

      {groups.length === 0 ? (
        <div className="bg-card border border-border rounded-xl p-10 text-center">
          <Clock className="w-7 h-7 text-muted-foreground mx-auto mb-3" />
          <div className="text-[19px] font-mono uppercase tracking-wider text-muted-foreground">
            {lang === 'RU' ? 'Событий нет' : 'No events'}
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          {groups.map(([key, g]) => (
            <div key={key} className="flex gap-4">
              <div className="shrink-0 w-24 sm:w-32 text-right">
                <div className="text-[11px] font-mono uppercase tracking-wider text-primary sticky top-2">
                  {fmtDay(g.t, lang)}
                </div>
                <div className="text-[10px] font-mono text-muted-foreground mt-0.5">{g.items.length}</div>
              </div>
              <div className="relative flex-1 border-l border-border pl-4 flex flex-col gap-2">
                {g.items.map((it) => (
                  <TimelineCard key={it.key} it={it} lang={lang} onOpenNews={onOpenNews} />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
