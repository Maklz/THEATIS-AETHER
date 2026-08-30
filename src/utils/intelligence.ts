import { NewsItem } from '../types';

export interface IntelligenceAnalysis {
  trustScore: number;
  aiRating: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  sentiment: 'NEGATIVE' | 'POSITIVE' | 'NEUTRAL';
  country: string;
  category: string;
  subCategory: string;
  entities: {
    countries: string[];
    organizations: string[];
    people: string[];
    technical: string[];
  };
  /** null = not yet fetched from the server; see analyzeNewsItem's second parameter. */
  alternativeSourcesCount: number | null;
  bias: 'LEFT' | 'RIGHT' | 'CENTER' | 'STATE-AFFILIATED' | 'INDEPENDENT';
}

const REGION_TO_COUNTRY: Record<string, string> = {
  'Россия': 'Российская Федерация',
  'Европа': 'Европейский Союз',
  'Азия': 'КНР',
  'Ближний Восток': 'Иран',
  'Африка': 'Судан',
  'Северная Америка': 'США',
  'Южная Америка': 'Венесуэла',
  'Океания': 'Австралия',
};

/**
 * @param realCorroboratingCount Real cross-source match count from /api/item-metrics.
 *   Pass `null` (the default) when it hasn't been fetched — see the field's doc comment
 *   on `IntelligenceAnalysis`. Previously this function fabricated the number itself
 *   from `item.key.length % 7`, which is audit finding #1.
 */
export function analyzeNewsItem(item: NewsItem, realCorroboratingCount: number | null = null): IntelligenceAnalysis {
  const text = `${item.title} ${item.summary || ''}`.toLowerCase();

  // 1. Trust Score — tier only. This used to add `item.key.length % N` on top of the
  // tier baseline (audit finding #3): two Reuters items would get different trust scores
  // purely because one had a longer internal ID, implying a precision the score never had.
  let baseScore = 80;
  if (item.tier === 'S' || item.tier === 'S+') baseScore = 94;
  else if (item.tier === 'A') baseScore = 88;
  else if (item.tier === 'B') baseScore = 83;
  else if (item.tier === 'X') baseScore = 78;
  else if (item.tier === 'Telegram channels') baseScore = 81;
  else if (item.tier === 'Reddit') baseScore = 75;

  const trustScore = Math.min(99, baseScore);

  // 2. AI Rating (Threat Level)
  let aiRating: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' = 'LOW';
  if (
    text.includes('missile') || text.includes('война') || text.includes('nuclear') || 
    text.includes('удар') || text.includes('обстрел') || text.includes('invasion') ||
    text.includes('атака') || text.includes('взлом') || text.includes('leak') ||
    text.includes('cyberattack') || text.includes('apt')
  ) {
    aiRating = 'CRITICAL';
  } else if (
    text.includes('sanction') || text.includes('санкции') || text.includes('defense') ||
    text.includes('military') || text.includes('nato') || text.includes('кибер') ||
    text.includes('шпион') || text.includes('intelligence') || text.includes('разведка')
  ) {
    aiRating = 'HIGH';
  } else if (
    text.includes('diplomat') || text.includes('energy') || text.includes('oil') ||
    text.includes('gas') || text.includes('negotiation') || text.includes('соглашение')
  ) {
    aiRating = 'MEDIUM';
  }

  // 3. Sentiment
  let sentiment: 'NEGATIVE' | 'POSITIVE' | 'NEUTRAL' = 'NEUTRAL';
  const negWords = ['кризис', 'конфликт', 'угроза', 'риск', 'обвинил', 'warn', 'threat', 'attack', 'fail', 'conflict', 'risk'];
  const posWords = ['мир', 'соглашение', 'прогресс', 'сотрудничество', 'рост', 'развитие', 'success', 'alliance', 'deal'];
  
  let negCount = 0;
  let posCount = 0;
  negWords.forEach(w => { if (text.includes(w)) negCount++; });
  posWords.forEach(w => { if (text.includes(w)) posCount++; });

  if (negCount > posCount) sentiment = 'NEGATIVE';
  else if (posCount > negCount) sentiment = 'POSITIVE';

  // 4. Country & Region
  let country = 'Глобально';
  if (item.region && REGION_TO_COUNTRY[item.region]) {
    country = REGION_TO_COUNTRY[item.region];
  } else {
    if (text.includes('сша') || text.includes('usa') || text.includes('washington') || text.includes('biden')) country = 'США';
    else if (text.includes('россия') || text.includes('рф') || text.includes('москв') || text.includes('putin')) country = 'РФ';
    else if (text.includes('китай') || text.includes('china') || text.includes('beijing') || text.includes('xi ')) country = 'КНР';
    else if (text.includes('украин') || text.includes('ukrain') || text.includes('kiev')) country = 'Украина';
    else if (text.includes('иран') || text.includes('iran') || text.includes('tehran')) country = 'Иран';
    else if (text.includes('израиль') || text.includes('israel') || text.includes('gaza')) country = 'Израиль';
    else if (text.includes('тайвань') || text.includes('taiwan')) country = 'Тайвань';
    else if (text.includes('сеул') || text.includes('корея') || text.includes('korea')) country = 'Корея';
  }

  // 5. Categories
  let category = 'Политика';
  let subCategory = 'Геополитика';

  // Authoritative server-side tag from the TECH/AI RSS sources takes precedence over
  // the keyword cascade, so a tagged tech/AI item is filed under Технологии/AI instead
  // of a keyword guess (and stays consistent with the feed chips' matchesCategory).
  if (item.category === 'tech') {
    category = 'Технологии';
    subCategory = 'Технологии';
  } else if (item.category === 'ai') {
    category = 'AI';
    subCategory = 'Искусственный интеллект';
  } else if (text.includes('cyber') || text.includes('хакер') || text.includes('взлом') || text.includes('leak') || text.includes('шпион') || text.includes('apt') || text.includes('cve')) {
    category = 'Cyber';
    subCategory = 'Кибербезопасность';
  } else if (text.includes('war') || text.includes('войн') || text.includes('missile') || text.includes('ракет') || text.includes('military') || text.includes('армия') || text.includes('оборон')) {
    category = 'Военные события';
    subCategory = 'Тактическая разведка';
  } else if (text.includes('oil') || text.includes('gas') || text.includes('нефть') || text.includes('газ') || text.includes('энерг') || text.includes('pipeline')) {
    category = 'Энергетика';
    subCategory = 'Энергобезопасность';
  } else if (text.includes('economy') || text.includes('санкци') || text.includes('trade') || text.includes('sanction') || text.includes('ввп') || text.includes('банк')) {
    category = 'Экономика';
    subCategory = 'Макроэкономика';
  } else if (text.includes('ai') || text.includes('ии') || text.includes('gpt') || text.includes('llm') || text.includes('intel') || text.includes('технолог')) {
    category = 'AI';
    subCategory = 'Технологическое доминирование';
  } else if (text.includes('osint') || text.includes('разведка') || text.includes('bellingcat') || text.includes('исследован')) {
    category = 'OSINT';
    subCategory = 'Открытые источники';
  }

  // 6. Named Entity Recognition (NER)
  const countriesSet = new Set<string>();
  const organizationsSet = new Set<string>();
  const peopleSet = new Set<string>();
  const technicalSet = new Set<string>();

  // Technical Entities (IP, Hash, CVE, Domains)
  const ipMatch = item.title.match(/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/);
  if (ipMatch) technicalSet.add(ipMatch[0]);
  
  const cveMatch = item.title.match(/CVE-\d{4}-\d{4,7}/i);
  if (cveMatch) technicalSet.add(cveMatch[0].toUpperCase());

  // Entity Extraction Lists
  const countries = [
    { name: 'США', keywords: ['сша', 'usa', 'united states', 'washington', 'американ'] },
    { name: 'Россия', keywords: ['россия', 'рф', 'russia', 'кремль', 'kremlin', 'москва', 'moscow', 'российск'] },
    { name: 'КНР', keywords: ['китай', 'china', 'beijing', 'пекин', 'китайск'] },
    { name: 'Украина', keywords: ['украина', 'ukraine', 'киев', 'kiev', 'украинск'] },
    { name: 'Иран', keywords: ['иран', 'iran', 'тегеран', 'tehran'] },
    { name: 'Израиль', keywords: ['израиль', 'israel', 'иерусалим', 'jerusalem'] },
    { name: 'Великобритания', keywords: ['великобритания', 'uk', 'london', 'лондон', 'британск'] },
    { name: 'Германия', keywords: ['германия', 'germany', 'берлин', 'berlin', 'немецк'] },
    { name: 'Тайвань', keywords: ['тайвань', 'taiwan'] },
  ];

  const orgs = [
    { name: 'NATO', keywords: ['нато', 'nato', 'североатлантическ'] },
    { name: 'ООН', keywords: ['оон', 'un ', 'united nations'] },
    { name: 'ЕС', keywords: ['ес ', 'eu ', 'евросоюз', 'european union'] },
    { name: 'ЦРУ', keywords: ['cia', 'цру'] },
    { name: 'ФБР', keywords: ['fbi', 'фбр'] },
    { name: 'МИ6', keywords: ['mi6', 'ми6'] },
    { name: 'Моссад', keywords: ['mossad', 'моссад'] },
    { name: 'Пентагон', keywords: ['pentagon', 'пентагон'] },
    { name: 'МВФ', keywords: ['imf', 'мвф'] },
    { name: 'ISW', keywords: ['isw', 'институт изучения войны'] },
  ];

  const people = [
    { name: 'В. Путин', keywords: ['путин', 'putin'] },
    { name: 'Д. Байден', keywords: ['байден', 'biden'] },
    { name: 'Д. Трамп', keywords: ['трамп', 'trump'] },
    { name: 'В. Зеленский', keywords: ['зеленский', 'zelensky'] },
    { name: 'Си Цзиньпин', keywords: ['си цзиньпин', 'xi jinping'] },
    { name: 'Б. Нетаньяху', keywords: ['нетаньяху', 'netanyahu'] },
    { name: 'И. Маск', keywords: ['маск', 'musk'] },
  ];

  countries.forEach(c => {
    if (c.keywords.some(k => text.includes(k))) countriesSet.add(saturateFirstLetter(c.name));
  });

  orgs.forEach(o => {
    if (o.keywords.some(k => text.includes(k))) organizationsSet.add(o.name);
  });

  people.forEach(p => {
    if (p.keywords.some(k => text.includes(k))) peopleSet.add(p.name);
  });

  // Handle default country
  if (countriesSet.size > 0) {
    const firstCountry = Array.from(countriesSet)[0];
    if (firstCountry) country = firstCountry;
  }

  // Bias
  let bias: 'LEFT' | 'RIGHT' | 'CENTER' | 'STATE-AFFILIATED' | 'INDEPENDENT' = 'CENTER';
  if (item.source.includes('ejdaily') || item.source.includes('daokedao') || item.source.includes('TASS') || item.source.includes('RT')) {
    bias = 'STATE-AFFILIATED';
  } else if (item.source.includes('Rand') || item.source.includes('CFR') || item.source.includes('CSIS')) {
    bias = 'INDEPENDENT';
  } else if (item.source.includes('Reddit') || item.source.includes('X')) {
    bias = 'INDEPENDENT';
  }

  return {
    trustScore,
    aiRating,
    sentiment,
    country,
    category,
    subCategory,
    entities: {
      countries: Array.from(countriesSet),
      organizations: Array.from(organizationsSet),
      people: Array.from(peopleSet),
      technical: Array.from(technicalSet),
    },
    // Real count of independently-worded corpus matches, fetched server-side via
    // /api/item-metrics (server/services/scoring.ts computes it against the live corpus).
    // null means "not fetched yet" — distinct from 0 ("checked, found none"), so callers
    // don't misread a pending lookup as a confirmed absence of corroboration.
    alternativeSourcesCount: realCorroboratingCount,
    bias,
  };
}

function saturateFirstLetter(val: string): string {
  if (!val) return '';
  return val.charAt(0).toUpperCase() + val.slice(1);
}
