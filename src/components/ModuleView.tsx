import React, { useMemo, useState } from 'react';
import { Search, Star, Plus, X, Hash } from 'lucide-react';
import { NewsItem } from '../types';
import { NewsCard } from './NewsCard';
import { analyzeNewsItem } from '../utils/intelligence';

interface Props {
  news: NewsItem[];
  moduleKey: string;
  lang: 'RU' | 'EN';
  onCardClick: (item: NewsItem) => void;
  onCategoryClick?: (cat: string) => void;
}

// Keyword sets (RU + EN) used to route items into thematic modules. Case-insensitive,
// matched against the title + summary. Categories use analyzeNewsItem()'s own mapping.
const KEYWORDS: Record<string, string[]> = {
  infrastructure: [
    'инфраструктур', 'инфраструктура', 'энергосистем', 'электросет', 'электросеть',
    'трубопровод', 'pipeline', 'порт', 'port', 'ж/д', 'железнодорожн', 'railway', 'rail',
    'аэропорт', 'airport', 'мост', 'bridge', 'связь', 'telecom', 'телеком', 'логистик',
    'logistics', 'транспорт', 'transport', 'дорог', 'road', 'подстанц', 'substation',
    'линия электропередач', 'power grid', 'grid', 'линия связи',
  ],
  'critical-infra': [
    'электростанц', 'power plant', 'атомн', 'аэс', 'nuclear', 'энергосистем',
    'энергоснабж', 'water supply', 'водоснабж', 'гидроузел', 'финансовая систем',
    'финсистем', 'телеком', 'telecom', 'сеть связи', 'критическ', 'critical infrastructure',
    'магистраль', 'подстанц', 'substation', 'газопровод', 'нефтепровод', '-terrain',
  ],
  geopolitics: [
    'геополит', 'geopolit', 'дипломат', 'diploma', 'nato', 'нато', 'санкц', 'sanction',
    'границ', 'border', 'суверен', 'sovereign', 'международн', 'international', 'внешн',
    'foreign policy', 'договор', 'treaty', 'саммит', 'summit', 'посольств', 'embassy',
    'конфликт', 'conflict', 'эскалац', 'escalat', 'альянс', 'alliance', 'блок', 'bloc',
  ],
  economy: [
    'эконом', 'economy', 'финанс', 'finance', 'инфляц', 'inflation', 'бюджет', 'budget',
    'налог', 'tax', 'валют', 'currency', 'курс', 'exchange rate', 'рынок', 'market',
    'торгов', 'trade', 'тариф', 'tariff', 'эмисс', 'emission', 'банк', 'bank', 'кредит',
    'credit', 'долг', 'debt', 'пошлин', 'duty', 'ввп', 'gdp',
  ],
};

const CATEGORY_MATCH: Record<string, string[]> = {
  osint: ['osint'],
  economy: ['economy', 'finance'],
  infrastructure: ['energy'],
};

const SOCIAL_SOURCES = (item: NewsItem): boolean => {
  const s = (item.source || '').toLowerCase();
  const u = (item.sourceUrl || '').toLowerCase();
  return (
    s.startsWith('@') ||
    item.tier === 'Telegram channels' ||
    item.isTelegram ||
    u.includes('t.me') ||
    u.includes('reddit.com') ||
    u.includes('x.com') ||
    u.includes('twitter.com')
  );
};

// Strict Telegram-or-X-only test: the "Telegram и X" module shows just those two
// origins (Reddit is intentionally excluded).
const isTelegramOrX = (item: NewsItem): boolean => {
  if (item.isTelegram || item.telegramChannel) return true;
  const s = (item.source || '').toLowerCase();
  const u = (item.sourceUrl || '').toLowerCase();
  return (
    s.startsWith('@') ||
    s.includes('telegram') ||
    s.includes('x.com') ||
    s.includes('twitter.com') ||
    s.trim() === 'x' ||
    u.includes('t.me') ||
    u.includes('x.com') ||
    u.includes('twitter.com')
  );
};

function textOf(item: NewsItem): string {
  return `${item.title} ${item.summary || ''} ${item.source}`.toLowerCase();
}

function matchesKeywords(item: NewsItem, keys: string[]): boolean {
  const t = textOf(item);
  return keys.some((k) => t.includes(k.toLowerCase()));
}

function moduleItems(news: NewsItem[], key: string, query: string, watch: string[]): NewsItem[] {
  if (key === 'search') {
    const q = query.trim().toLowerCase();
    return q ? news.filter((i) => textOf(i).includes(q)) : news;
  }
  if (key === 'social') return news.filter(SOCIAL_SOURCES);
  if (key === 'social-infra') {
    // The "Telegram и X" module is strictly Telegram + X (Reddit excluded).
    return news.filter(isTelegramOrX);
  }
  if (key === 'watchlists') {
    if (watch.length === 0) return news;
    const terms = watch.map((w) => w.toLowerCase());
    return news.filter((i) => {
      const t = textOf(i);
      const ents = analyzeNewsItem(i);
      const entStr = [
        ...ents.entities.countries,
        ...ents.entities.organizations,
        ...ents.entities.people,
        ...ents.entities.technical,
      ].join(' ').toLowerCase();
      return terms.some((w) => t.includes(w) || entStr.includes(w));
    });
  }
  const cats = CATEGORY_MATCH[key];
  const kws = KEYWORDS[key];
  return news.filter((i) => {
    if (cats && cats.includes(analyzeNewsItem(i).category)) return true;
    if (kws && matchesKeywords(i, kws)) return true;
    return false;
  });
}

function moduleTitle(key: string, lang: 'RU' | 'EN'): { title: string; subtitle: string } {
  const RU: Record<string, [string, string]> = {
    search: ['Поиск', 'Полнотекстовый поиск по всей разведывательной базе.'],
    osint: ['OSINT', 'Открытые источники и материалы открытой разведки.'],
    social: ['Соцсети', 'Потоки Telegram, Reddit и X — социальная активность.'],
    'social-infra': ['Соцсети и инфраструктура', 'Потоки соцсетей (Telegram, Reddit, X) и объекты физической инфраструктуры в одной ленте.'],
    infrastructure: ['Инфраструктура', 'Объекты и системы физической инфраструктуры.'],
    'critical-infra': ['Критическая инфраструктура', 'Энергетика, связь, транспорт, финсистемы, вода.'],
    geopolitics: ['Геополитика', 'Дипломатия, альянсы, границы, санкции, конфликты.'],
    economy: ['Экономика', 'Рынки, финансы, торговля, санкции, макропоказатели.'],
    watchlists: ['Списки наблюдения', 'Отслеживаемые сущности и пользовательские метки.'],
  };
  const EN: Record<string, [string, string]> = {
    search: ['Search', 'Full-text search across the entire intelligence corpus.'],
    osint: ['OSINT', 'Open-source intelligence materials.'],
    social: ['Social', 'Telegram, Reddit and X activity streams.'],
    'social-infra': ['Social & Infrastructure', 'Social activity streams (Telegram, Reddit, X) and physical infrastructure systems in one feed.'],
    infrastructure: ['Infrastructure', 'Physical infrastructure objects and systems.'],
    'critical-infra': ['Critical Infrastructure', 'Energy, telecom, transport, finance, water.'],
    geopolitics: ['Geopolitics', 'Diplomacy, alliances, borders, sanctions, conflicts.'],
    economy: ['Economy', 'Markets, finance, trade, sanctions, macro indicators.'],
    watchlists: ['Watchlists', 'Tracked entities and custom operator tags.'],
  };
  const m = (lang === 'RU' ? RU : EN)[key] || [key, ''];
  return { title: m[0], subtitle: m[1] };
}

export const ModuleView: React.FC<Props> = ({
  news,
  moduleKey,
  lang,
  onCardClick,
  onCategoryClick,
}) => {
  const [query, setQuery] = useState('');
  const [watch, setWatch] = useState<string[]>([]);
  const [watchInput, setWatchInput] = useState('');

  const filtered = useMemo(() => {
    const items = moduleItems(news, moduleKey, query, watch);
    // Telegram/X posts live only in the "Telegram и X" module — keep them out of every
    // other thematic module so that corpus stays isolated to its own view.
    if (moduleKey !== 'social-infra' && moduleKey !== 'search' && moduleKey !== 'social') {
      return items.filter((i) => !isTelegramOrX(i));
    }
    return items;
  }, [news, moduleKey, query, watch]);

  // Entity aggregation for the watchlists module (over the whole corpus).
  const entityFreq = useMemo(() => {
    if (moduleKey !== 'watchlists') return [] as { term: string; count: number }[];
    const freq = new Map<string, number>();
    for (const item of news) {
      const e = analyzeNewsItem(item);
      const all = [
        ...e.entities.countries,
        ...e.entities.organizations,
        ...e.entities.people,
        ...e.entities.technical,
      ];
      for (const a of all) {
        if (!a) continue;
        freq.set(a, (freq.get(a) || 0) + 1);
      }
    }
    return Array.from(freq.entries())
      .map(([term, count]) => ({ term, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 24);
  }, [news, moduleKey]);

  const stats = useMemo(() => {
    const tiers: Record<string, number> = {};
    const sources: Record<string, number> = {};
    const countries: Record<string, number> = {};
    for (const i of filtered) {
      tiers[i.tier] = (tiers[i.tier] || 0) + 1;
      sources[i.source] = (sources[i.source] || 0) + 1;
      const c = analyzeNewsItem(i).country;
      if (c && c !== 'UNKNOWN') countries[c] = (countries[c] || 0) + 1;
    }
    const top = (o: Record<string, number>, n = 5) =>
      Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n);
    return { tiers: top(tiers), sources: top(sources), countries: top(countries) };
  }, [filtered]);

  const meta = moduleTitle(moduleKey, lang);
  const isSearch = moduleKey === 'search';
  const isWatch = moduleKey === 'watchlists';

  const addWatch = (term: string) => {
    const t = term.trim();
    if (t && !watch.includes(t)) setWatch((w) => [...w, t]);
    setWatchInput('');
  };

  return (
    <div className="font-sans text-foreground pb-6">
      <div className="mb-5">
        <p className="text-sm text-muted-foreground">{meta.subtitle}</p>
      </div>

      {isSearch && (
        <div className="relative mb-4 max-w-xl">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={lang === 'RU' ? 'Введите запрос…' : 'Type a query…'}
            className="w-full h-10 bg-card border border-border rounded-lg pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-primary/50 transition-colors"
          />
        </div>
      )}

      {isWatch && (
        <div className="mb-5 flex flex-col gap-3">
          <div className="flex gap-2">
            <input
              value={watchInput}
              onChange={(e) => setWatchInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addWatch(watchInput)}
              placeholder={lang === 'RU' ? 'Добавить метку наблюдения…' : 'Add a watch term…'}
              className="flex-1 h-9 bg-card border border-border rounded-lg px-3 text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-primary/50 transition-colors"
            />
            <button
              onClick={() => addWatch(watchInput)}
              className="h-9 px-3 bg-panel hover:bg-panel-alt border border-border rounded-lg text-foreground text-sm flex items-center gap-1.5 transition-all active:scale-95"
            >
              <Plus className="w-4 h-4" /> {lang === 'RU' ? 'Добавить' : 'Add'}
            </button>
          </div>

          {watch.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {watch.map((w) => (
                <span
                  key={w}
                  className="bg-primary/10 border border-primary/30 text-foreground text-[11px] font-medium px-2 py-0.5 rounded-full flex items-center gap-1"
                >
                  <Star className="w-3 h-3" />
                  {w}
                  <button onClick={() => setWatch((arr) => arr.filter((x) => x !== w))} className="ml-0.5 hover:text-status-error">
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          )}

          <div>
            <div className="text-[10px] font-sans uppercase tracking-wider text-muted-foreground mb-1.5">
              {lang === 'RU' ? 'Частые сущности в корпусе (нажмите, чтобы добавить):' : 'Frequent entities (click to add):'}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {entityFreq.map(({ term, count }) => (
                <button
                  key={term}
                  onClick={() => addWatch(term)}
                  className="bg-panel/60 hover:bg-panel-alt border border-border text-foreground text-[11px] px-2 py-0.5 rounded-full flex items-center gap-1 transition-colors"
                >
                  <Hash className="w-2.5 h-2.5 text-muted-foreground" />
                  {term}
                  <span className="text-muted-foreground tabular-nums">{count}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Live metrics derived from the matched corpus (real data, no synthetic numbers) */}
      {filtered.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5">
          <div className="bg-panel/60 border border-border rounded-xl p-3">
            <div className="text-[10px] font-sans uppercase tracking-wider text-muted-foreground mb-2">
              {lang === 'RU' ? 'Материалов' : 'Items'}
            </div>
            <div className="text-2xl font-semibold tabular-nums">{filtered.length}</div>
            <div className="mt-2 flex flex-wrap gap-1">
              {stats.tiers.map(([t, n]) => (
                <span key={t} className="text-[10px] font-sans bg-card border border-border rounded px-1.5 py-0.5 text-muted-foreground">
                  {t}: {n}
                </span>
              ))}
            </div>
          </div>
          <div className="bg-panel/60 border border-border rounded-xl p-3">
            <div className="text-[10px] font-sans uppercase tracking-wider text-muted-foreground mb-2">
              {lang === 'RU' ? 'Топ источников' : 'Top sources'}
            </div>
            <div className="flex flex-col gap-1">
              {stats.sources.map(([s, n]) => (
                <div key={s} className="flex items-center justify-between text-[11px]">
                  <span className="truncate text-foreground/90 max-w-[70%]">{s}</span>
                  <span className="text-muted-foreground tabular-nums">{n}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="bg-panel/60 border border-border rounded-xl p-3">
            <div className="text-[10px] font-sans uppercase tracking-wider text-muted-foreground mb-2">
              {lang === 'RU' ? 'Топ регионов' : 'Top regions'}
            </div>
            <div className="flex flex-col gap-1">
              {stats.countries.length > 0 ? (
                stats.countries.map(([c, n]) => (
                  <div key={c} className="flex items-center justify-between text-[11px]">
                    <span className="truncate text-foreground/90 max-w-[70%]">{c}</span>
                    <span className="text-muted-foreground tabular-nums">{n}</span>
                  </div>
                ))
              ) : (
                <div className="text-[11px] text-muted-foreground">—</div>
              )}
            </div>
          </div>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="bg-card border border-border rounded-xl p-10 flex flex-col items-center justify-center text-center">
          <div className="text-sm text-muted-foreground">
            {isSearch && query
              ? lang === 'RU' ? 'По запросу ничего не найдено.' : 'No results for this query.'
              : lang === 'RU' ? 'В корпусе пока нет материалов по этому модулю.' : 'No matching material in the corpus yet.'}
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {filtered.map((item) => (
            <NewsCard
              key={item.key}
              item={item}
              onCardClick={() => onCardClick(item)}
              onCategoryClick={onCategoryClick}
              lang={lang}
            />
          ))}
        </div>
      )}
    </div>
  );
};
