import { NewsItem } from '../types';

/**
 * Category definitions for the feed.
 *
 * These used to live as a long if-chain inside App.tsx's filter, duplicated nowhere —
 * which meant the chip counters could not reuse them. Keeping the keyword sets in one
 * place lets the filter and the counts stay in step by construction.
 *
 * `theme` maps onto CATEGORY_THEME in NewsCard so a chip wears the colour its results do.
 */
export interface FeedCategory {
  /** null = "all", no filtering */
  key: string | null;
  label: string;
  labelEN: string;
  theme: string;
}

export const FEED_CATEGORIES: FeedCategory[] = [
  { key: null, label: 'Все', labelEN: 'All', theme: 'default' },
  { key: 'Военные события', label: 'Военные', labelEN: 'Military', theme: 'military' },
  { key: 'Политика', label: 'Политика', labelEN: 'Politics', theme: 'politics' },
  { key: 'Экономика', label: 'Экономика', labelEN: 'Economy', theme: 'economy' },
  { key: 'Cyber', label: 'Кибер', labelEN: 'Cyber', theme: 'cyber' },
  { key: 'tech-ai', label: 'Технологии и ИИ', labelEN: 'Tech & AI', theme: 'tech' },
  { key: 'OSINT', label: 'OSINT', labelEN: 'OSINT', theme: 'osint' },
  { key: 'telegram-x', label: 'Telegram и X', labelEN: 'Telegram & X', theme: 'social' },
  { key: 'russia', label: 'Россия', labelEN: 'Russia', theme: 'russia' },
  { key: 'world-news', label: 'Мировые новости', labelEN: 'World News', theme: 'world' },
  { key: 'mir', label: 'Мир', labelEN: 'World', theme: 'world' },
  { key: 'Энергетика', label: 'Энергетика', labelEN: 'Energy', theme: 'energy' },
  { key: 'Финансовые потоки', label: 'Финансы', labelEN: 'Finance', theme: 'finance' },
];

const KEYWORDS: Record<string, string[]> = {
  'Политика': ['diplomat', 'politics', 'election', 'biden', 'putin', 'соглашение', 'политик',
    'выбор', 'президент', 'министр', 'правительств', 'переговор', 'союз'],
  'Экономика': ['economy', 'trade', 'sanction', 'санкци', 'ввп', 'банк', 'эконом', 'торговл',
    'рынок', 'кризис', 'бюджет', 'инфляц', 'финанс'],
  'Технологии': ['technology', 'chip', 'hardware', 'технолог', 'чип', 'полупроводник', 'софт',
    'процессор', 'сеть', 'интернет'],
  'AI': ['ai', 'ии', 'gpt', 'llm', 'intel', 'deepmind', 'нейросеть', 'модель', 'обучен', 'интеллект'],
  'Cyber': ['cyber', 'hack', 'взлом', 'leak', 'шпион', 'apt', 'cve', 'уязвимост', 'кибер',
    'атак', 'фишинг', 'безопасн', 'вредонос'],
  'OSINT': ['osint', 'разведка', 'bellingcat', 'исследован', 'раскрыто', 'осинт', 'анализ',
    'расследован', 'снимок', 'карт'],
  'Энергетика': ['oil', 'gas', 'нефть', 'газ', 'энерг', 'pipeline', 'аэс', 'топлив', 'опек',
    'трубопровод', 'нпз'],
  'Финансовые потоки': ['financial flows', 'capital flows', 'imf', 'world bank', 'investment',
    'liquidity', 'asset', 'treasur', 'bond', 'fed', 'ecb', 'swift', 'currency', 'финанс',
    'инвест', 'капитал', 'ликвидн', 'актив', 'облигац', 'цб', 'фрс', 'ецб', 'транш', 'валют',
    'платеж', 'свифт'],
  'Америка и Иран': ['иран', 'iran', 'тегеран', 'tehran', 'ксир', 'irgc', 'персидск', 'persian',
    'ормузск', 'hormuz'],
  'Ближний Восток': ['восток', 'east', 'израиль', 'israel', 'сирия', 'syria', 'ливан', 'lebanon',
    'газа', 'gaza', 'хезболла', 'hezbollah', 'ирак', 'iraq'],
  'Кризис в Тайване': ['тайван', 'taiwan', 'китай', 'china', 'кнр', 'тайбэй', 'taipei', 'пекин',
    'beijing', 'пролив', 'strait'],
  'Балтийский шельф': ['балти', 'baltic', 'швеци', 'sweden', 'финлянд', 'finland', 'эстони',
    'estonia', 'кабель', 'cable', 'газопровод', 'pipeline'],
  'Красное море': ['красн', 'red sea', 'йемен', 'yemen', 'хусит', 'houthi', 'баб-эль', 'mandeb',
    'суэц', 'suez', 'аден', 'aden', 'танкер', 'tanker'],
};

// The military bucket is the union of its own terms and every regional flashpoint,
// so selecting it does not hide conflicts filed under a specific theatre.
const MILITARY_BASE = ['war', 'войн', 'missile', 'ракет', 'military', 'армия', 'оборон',
  'обстрел', 'военн', 'бпла', 'дрон', 'нато', 'удар', 'конфликт', 'бой', 'фронт'];

KEYWORDS['Военные события'] = [
  ...MILITARY_BASE,
  ...KEYWORDS['Америка и Иран'],
  ...KEYWORDS['Ближний Восток'],
  ...KEYWORDS['Кризис в Тайване'],
  ...KEYWORDS['Балтийский шельф'],
  ...KEYWORDS['Красное море'],
];

// Channel inference shared with the Соцсети module: anything that looks like a
// Telegram channel (@handle / telegram), an X post (x.com / twitter) or a Reddit
// thread is "social" rather than a classic news outlet.
function channelOfSource(source: string): 'Telegram' | 'X' | 'Reddit' | 'News' {
  const s = (source || '').toLowerCase();
  if (s.includes('@') || s.includes('telegram')) return 'Telegram';
  if (s.includes('reddit') || s.includes('r/')) return 'Reddit';
  if (s.includes('x.com') || s.includes('twitter') || s.trim() === 'x') return 'X';
  return 'News';
}

// The «Россия» rubric surfaces items whose text is actually about Russia.
const RUSSIA_KW = ['россия', 'российск', 'москв', 'путин', 'кремль', 'рф', 'рубль',
  'putin', 'russia', 'moscow', 'kremlin', 'ruble'];
const WORLD_KW = ['мир', 'миров', 'global', 'international', 'nato', 'оон', 'un', 'europe',
  'европ', 'usa', 'сша', 'america', 'china', 'китай', 'iran', 'иран', 'ближн', 'восток',
  'asia', 'ази', 'africa', 'африк'];

function isRussiaItem(item: NewsItem): boolean {
  const text = `${item.title} ${item.summary || ''} ${item.source}`.toLowerCase();
  if (RUSSIA_KW.some((w) => text.includes(w))) return true;
  if (item.category && item.category.toLowerCase() === 'russia') return true;
  return false;
}

// Core keyword/category matching WITHOUT the Telegram/X isolation rule — so the same
// logic can be reused to sub-filter inside the Telegram & X tab.
function coreMatch(item: NewsItem, category: string): boolean {
  // «Россия» — only items whose text is actually about Russia.
  if (category === 'russia') return isRussiaItem(item);
  // «Мир» — everything that is not Russia (the rest of the world).
  if (category === 'mir') return !isRussiaItem(item);
  // «Мировые новости» — explicitly international / global events (excludes Russia).
  if (category === 'world-news') {
    const text = `${item.title} ${item.summary || ''} ${item.source}`.toLowerCase();
    return WORLD_KW.some((w) => text.includes(w)) && !isRussiaItem(item);
  }
  // Combined "Технологии и ИИ" tab: any item tagged tech OR ai by the harvester,
  // with a keyword fallback so pre-tag items still surface here.
  if (category === 'tech-ai') {
    if (item.category === 'tech' || item.category === 'ai') return true;
    const text = `${item.title} ${item.summary || ''} ${item.source}`.toLowerCase();
    const tw = [...(KEYWORDS['Технологии'] || []), ...(KEYWORDS['AI'] || [])];
    return tw.some(w => text.includes(w));
  }
  // Explicit ingestion tag (e.g. items from the TECH/AI RSS sources). This takes
  // precedence so a tagged source surfaces under its own chip regardless of keywords.
  if (item.category) {
    const c = item.category.toLowerCase();
    if (c === 'tech' && category === 'Технологии') return true;
    if (c === 'ai' && (category === 'AI' || category === 'Технологии')) return true;
  }
  const words = KEYWORDS[category];
  if (!words) return true;
  const text = `${item.title} ${item.summary || ''} ${item.source}`.toLowerCase();
  return words.some(w => text.includes(w));
}

export function matchesCategory(item: NewsItem, category: string): boolean {
  const ch = channelOfSource(item.source || '');
  const isTx = ch === 'Telegram' || ch === 'X';
  // "Telegram и X" tab: only Telegram and X posts (Reddit is excluded).
  if (category === 'telegram-x') return isTx;
  // Telegram/X posts belong solely to their own tab — hide them from every other rubric.
  if (isTx) return false;
  return coreMatch(item, category);
}

// Sub-rubrics shown *inside* the Telegram & X tab. Each narrows the social corpus to a
// news vertical; "economy" folds Финансы and Энергетика into one bucket.
export const TG_SUBCATS: { key: string | null; label: string; labelEN: string; theme: string }[] = [
  { key: null, label: 'Telegram и X', labelEN: 'All', theme: 'social' },
  { key: 'military', label: 'Военные', labelEN: 'Military', theme: 'military' },
  { key: 'politics', label: 'Политика', labelEN: 'Politics', theme: 'politics' },
  { key: 'economy', label: 'Экономика', labelEN: 'Economy', theme: 'economy' },
  { key: 'tech', label: 'Технологии', labelEN: 'Tech', theme: 'tech' },
  { key: 'russia', label: 'Россия', labelEN: 'Russia', theme: 'russia' },
];

export function matchTgSub(item: NewsItem, sub: string | null): boolean {
  if (!sub) return true;
  switch (sub) {
    case 'military': return coreMatch(item, 'Военные события');
    case 'politics': return coreMatch(item, 'Политика');
    case 'economy':
      return coreMatch(item, 'Экономика') || coreMatch(item, 'Финансовые потоки') || coreMatch(item, 'Энергетика');
    case 'tech': return coreMatch(item, 'tech-ai');
    case 'russia': return coreMatch(item, 'russia');
    default: return true;
  }
}
