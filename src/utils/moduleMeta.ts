// Central metadata for every top-level module: its display title and a one-line
// description of what the module is for. Used to render a consistent header on
// each module's page (title + description "рядом с названием").
export interface ModuleMeta {
  titleRU: string;
  titleEN: string;
  descRU: string;
  descEN: string;
}

export const MODULE_META: Record<string, ModuleMeta> = {
  overview: {
    titleRU: 'Сводка',
    titleEN: 'Overview',
    descRU: 'Сводная картина потока: метрики, риски и сигналы.',
    descEN: 'Stream overview: metrics, risks and signals at a glance.',
  },
  news: {
    titleRU: 'Лента',
    titleEN: 'News',
    descRU: 'Единый поток разведданных с фильтрами по рубрикам, источникам и тирам.',
    descEN: 'Unified intel feed with rubric, source and tier filters.',
  },
  'tech-ai': {
    titleRU: 'Технологии и ИИ',
    titleEN: 'Tech & AI',
    descRU: 'Технологии и ИИ: материалы по передовым разработкам.',
    descEN: 'Tech & AI: frontier development coverage.',
  },
  entities: {
    titleRU: 'Сущности',
    titleEN: 'Entities',
    descRU: 'Лица, организации и локации из потока с частотой упоминаний.',
    descEN: 'Extracted persons, orgs and locations with mention frequency.',
  },
  'threat-board': {
    titleRU: 'Карта угроз',
    titleEN: 'Threat Map',
    descRU: 'Угрозы из корпуса, ранжированные по значимости.',
    descEN: 'Corpus threats ranked by significance.',
  },
  'threat-intel': {
    titleRU: 'Разведка угроз',
    titleEN: 'Threat Intel',
    descRU: 'Разведка угроз: ранжированные угрозы из корпуса.',
    descEN: 'Threat intel: ranked real threats from the corpus.',
  },
  sources: {
    titleRU: 'Реестр источников',
    titleEN: 'Source Registry',
    descRU: 'Все источники: RSS, Telegram, Reddit и API-коллекторы.',
    descEN: 'All sources: RSS, Telegram, Reddit and API collectors.',
  },
  timeline: {
    titleRU: 'Хронология',
    titleEN: 'Timeline',
    descRU: 'Материалы по времени публикации — от свежих к старым.',
    descEN: 'Items arranged by publish time, newest first.',
  },
  forecast: {
    titleRU: 'Прогноз',
    titleEN: 'Forecast',
    descRU: 'Траектория событий по корпусу за последние 12 часов.',
    descEN: 'Event trajectory from the last 12h of the corpus.',
  },
  cyber: {
    titleRU: 'Кибер',
    titleEN: 'Cyber',
    descRU: 'C2-серверы и ботнеты злоумышленников в реальном времени (Feodo Tracker).',
    descEN: 'Live C2 servers and botnets (Feodo Tracker).',
  },
  reports: {
    titleRU: 'Отчёты',
    titleEN: 'Reports',
    descRU: 'Аналитические брифинги по корпусу.',
    descEN: 'Analytical briefings over the corpus.',
  },
  cases: {
    titleRU: 'Дела и кейсы',
    titleEN: 'Cases',
    descRU: 'Брифинги и разборы по корпусу.',
    descEN: 'Briefings and case breakdowns over the corpus.',
  },
  risks: {
    titleRU: 'Риски и сценарии',
    titleEN: 'Risks & Scenarios',
    descRU: 'Категориальная модель рисков и сценарии развития.',
    descEN: 'Category risk model and development scenarios.',
  },
  scenarios: {
    titleRU: 'Сценарии и контрфакты',
    titleEN: 'Scenarios & Counterfactuals',
    descRU: 'Сценарии и контрфакты по реальным сигналам.',
    descEN: 'Scenarios and counterfactuals from real signals.',
  },
  'weak-signals': {
    titleRU: 'Слабые сигналы',
    titleEN: 'Weak Signals',
    descRU: 'Формирующиеся темы с ростом упоминаний.',
    descEN: 'Emerging topics with growing mention dynamics.',
  },
  signals: {
    titleRU: 'Сигналы',
    titleEN: 'Signals',
    descRU: 'Аномалии и всплески упоминаний за 24 часа.',
    descEN: 'Event anomalies and mention spikes within 24h.',
  },
  'strategic-risks': {
    titleRU: 'Стратегические риски',
    titleEN: 'Strategic Risks',
    descRU: 'Модель рисков: вероятность и тренд по классам угроз.',
    descEN: 'Risk model: probability and trend per threat class.',
  },
  networks: {
    titleRU: 'Геополитические хотспоты',
    titleEN: 'Geopolitical Hotspots',
    descRU: 'Узлы напряжённости: кибер, военное, снабжение.',
    descEN: 'Tension nodes across cyber, military, supply.',
  },
  counterfactual: {
    titleRU: 'Сценарии и контрфакты',
    titleEN: 'Scenarios & Counterfactuals',
    descRU: 'Вероятности гипотез по реальным сигналам.',
    descEN: 'Hypothesis probabilities from real corpus signals.',
  },
  'social-infra': {
    titleRU: 'Соцсети и инфраструктура',
    titleEN: 'Social & Infrastructure',
    descRU: 'Соцсети и физическая инфраструктура в одной ленте.',
    descEN: 'Social streams and physical infrastructure in one feed.',
  },
  monitoring: {
    titleRU: 'Мониторинг',
    titleEN: 'Monitoring',
    descRU: 'Мониторинг потоков и соединений в реальном времени.',
    descEN: 'Live stream and connection monitoring.',
  },
  'satellite-monitor': {
    titleRU: 'Спутниковый мониторинг',
    titleEN: 'Satellite Monitor',
    descRU: 'Спутниковый мониторинг и телеметрия объектов.',
    descEN: 'Satellite monitoring and object telemetry.',
  },
  cabinet: {
    titleRU: 'Кабинет',
    titleEN: 'Cabinet',
    descRU: 'Профиль, подписка и статусы шлюзов Telegram/SMTP.',
    descEN: 'Profile, subscription and gateway status.',
  },
  pricing: {
    titleRU: 'Тарифы',
    titleEN: 'Pricing',
    descRU: 'Тарифы и доступ к защищённому контуру Aether Flow.',
    descEN: 'Plans and access to the secure Aether Flow layer.',
  },
  search: {
    titleRU: 'Поиск',
    titleEN: 'Search',
    descRU: 'Полнотекстовый поиск по разведывательной базе.',
    descEN: 'Full-text search across the intelligence corpus.',
  },
  osint: {
    titleRU: 'OSINT',
    titleEN: 'OSINT',
    descRU: 'Открытые источники и материалы открытой разведки.',
    descEN: 'Open-source intelligence materials.',
  },
  geopolitics: {
    titleRU: 'Геополитика',
    titleEN: 'Geopolitics',
    descRU: 'Дипломатия, альянсы, границы, санкции.',
    descEN: 'Diplomacy, alliances, borders, sanctions.',
  },
  economy: {
    titleRU: 'Экономика',
    titleEN: 'Economy',
    descRU: 'Рынки, финансы, торговля, санкции.',
    descEN: 'Markets, finance, trade, sanctions.',
  },
  infrastructure: {
    titleRU: 'Инфраструктура',
    titleEN: 'Infrastructure',
    descRU: 'Объекты и системы физической инфраструктуры.',
    descEN: 'Physical infrastructure objects and systems.',
  },
  'critical-infra': {
    titleRU: 'Критическая инфраструктура',
    titleEN: 'Critical Infrastructure',
    descRU: 'Энергетика, связь, транспорт, финсистемы, вода.',
    descEN: 'Energy, telecom, transport, finance, water.',
  },
  watchlists: {
    titleRU: 'Списки наблюдения',
    titleEN: 'Watchlists',
    descRU: 'Отслеживаемые сущности и пользовательские метки.',
    descEN: 'Tracked entities and custom operator tags.',
  },
};

// Modules whose view component already renders its own title + description header.
// For these we do NOT render the shared ModulePageHeader (avoids duplication).
export const MODULE_HAS_OWN_HEADER = new Set<string>([
  'entities',
  'threat-board',
  'threat-intel',
  'sources',
  'timeline',
  'forecast',
  'cyber',
  'reports',
  'cases',
  'weak-signals',
  'signals',
  'strategic-risks',
  'networks',
  'counterfactual',
  'social-infra',
  'search',
  'osint',
  'geopolitics',
  'economy',
  'infrastructure',
  'critical-infra',
  'watchlists',
  'risks',
  'scenarios',
]);

export function moduleTitle(key: string, lang: 'RU' | 'EN'): string {
  const m = MODULE_META[key];
  if (!m) return key;
  return lang === 'RU' ? m.titleRU : m.titleEN;
}

export function moduleDescription(key: string, lang: 'RU' | 'EN'): string {
  const m = MODULE_META[key];
  if (!m) return '';
  return lang === 'RU' ? m.descRU : m.descEN;
}
