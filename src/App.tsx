import React, { useState, useRef, useEffect } from 'react';
import { safeStorage } from './utils/storage';
import { clearToken, authFetch, UNAUTHORIZED_EVENT } from './utils/api';
import { NewsItem, SystemStatus, SourceInfo } from './types';
import { GlobalStateProvider, useGlobalState } from './contexts/GlobalStateContext';
import { Header } from './components/Header';
import { SidebarLeft } from './components/SidebarLeft';
import { SourcesView } from './components/SourcesView';
import { OverviewStats } from './components/OverviewStats';
import { IntelligenceOverview } from './components/IntelligenceOverview';
import { SignalsView } from './components/SignalsView';
import { EntitiesView } from './components/EntitiesView';
import { TimelineView } from './components/TimelineView';

import { ForecastView } from './components/ForecastView';
import { ReportsView } from './components/ReportsView';
import { StrategicRisksView } from './components/StrategicRisksView';
import { WeakSignalsView } from './components/WeakSignalsView';
import { CyberView } from './components/CyberView';
import { ModuleView } from './components/ModuleView';
import { MODULE_HAS_OWN_HEADER, moduleDescription } from './utils/moduleMeta';
import { SocialInfraModule } from './components/SocialInfraModule';
import { NewsCard } from './components/NewsCard';
import { FEED_CATEGORIES, matchesCategory, matchTgSub, TG_SUBCATS, type FeedCategory } from './utils/categories';
import { NewsDetailModal } from './components/NewsDetailModal';
import { CabinetTab } from './components/CabinetTab';
import { SatelliteMonitor } from './components/SatelliteMonitor';
import { PricingTab } from './components/PricingTab';
import { LiveThreatBoard } from './components/LiveThreatBoard';
import { HotspotsView } from './components/HotspotsView';
import { ScenariosRisksView } from './components/ScenariosRisksView';
import { MonitoringView } from './components/MonitoringView';
import { WelcomeScreen } from './components/WelcomeScreen';
import { CookieConsent } from './components/CookieConsent';
import { LoginGate } from './components/LoginGate';
import { Shield, Radio, Lock, AlertTriangle } from 'lucide-react';

const ALL_SOURCES: SourceInfo[] = [
  { name: 'CFR', tier: 'S' },
  { name: 'CSIS', tier: 'S' },
  { name: 'RAND', tier: 'S' },
  { name: 'Atlantic Council', tier: 'S' },
  { name: 'Chatham House', tier: 'S' },
  { name: 'CEPA', tier: 'S' },
  { name: 'Stimson Center', tier: 'S' },
  { name: 'ISW', tier: 'S+' },
  { name: 'War on the Rocks', tier: 'S+' },
  { name: 'Defense One', tier: 'S+' },
  { name: 'Breaking Defense', tier: 'S+' },
  { name: 'Bellingcat', tier: 'A' },
  { name: 'The Cipher Brief', tier: 'A' },
  { name: 'IMF News', tier: 'A' },
  { name: 'World Bank', tier: 'A' },
  { name: 'IEA', tier: 'A' },
  { name: 'OilPrice', tier: 'A' },
  { name: 'NATO News', tier: 'A' },
  { name: 'UN News', tier: 'A' },
  { name: 'EU Commission', tier: 'A' },
  { name: 'ECFR', tier: 'A' },
  { name: 'MEI', tier: 'B' },
  { name: 'Carnegie Endowment', tier: 'B' },
  { name: 'Brookings', tier: 'B' },
  { name: 'Lowy Institute', tier: 'B' },
  { name: 'Asia Society', tier: 'B' },
  { name: 'Reuters World', tier: 'B' },
  { name: '@ejdailyru', tier: 'Telegram channels' },
  { name: '@ekonomika_zubarevich', tier: 'Telegram channels' },
  { name: '@daokedao', tier: 'Telegram channels' },
  { name: '@svtvnews', tier: 'Telegram channels' },
  { name: '@milinfolive', tier: 'Telegram channels' },
  { name: '@rybar', tier: 'Telegram channels' },
  { name: '@clashreport', tier: 'Telegram channels' },
  { name: '@brief', tier: 'Telegram channels' },
  { name: '@intelrepublic', tier: 'Telegram channels' },
  { name: '@bazabaza', tier: 'Telegram channels' },
  { name: '@milchronicles', tier: 'Telegram channels' },
  { name: '@wargonzo', tier: 'Telegram channels' },
  { name: '@intelslava', tier: 'Telegram channels' },
  { name: '@astrapress', tier: 'Telegram channels' },
  { name: '@russica2', tier: 'Telegram channels' },
  { name: 'r/geopolitics', tier: 'Reddit' },
  { name: 'r/credibledefense', tier: 'Reddit' },
  { name: 'r/lesscredibledefence', tier: 'Reddit' },
  { name: 'r/osint', tier: 'Reddit' },
  { name: 'r/anime_titties', tier: 'Reddit' },
  { name: '@igorsushko', tier: 'X' },
  { name: '@COUPSURE', tier: 'X' },
  { name: '@sentdefender', tier: 'X' },
  { name: '@ELINTNews', tier: 'X' },
  { name: '@Osinttechnical', tier: 'X' },
  { name: '@Nrg8000', tier: 'X' },
  { name: '@IntelWalrus', tier: 'X' },
  { name: '@Defence_IDA', tier: 'X' },
  { name: '@RohanG_OSINT', tier: 'X' },
  { name: '@UAWeapons', tier: 'X' },
  { name: 'Fox News', tier: 'A' },
  { name: 'TrueSocial', tier: 'A' },
];

// "Сводка" and "База знаний" side by side: the summary dashboard in the left column,
// the generated analytical briefings (Knowledge Base) in the right column.
const SummaryWithKnowledge: React.FC<{
  lang: 'RU' | 'EN';
  news: NewsItem[];
  newsTotal?: number;
  searchTerm: string;
  setSearchTerm: (s: string) => void;
  setSelectedNewsItem: (i: NewsItem | null) => void;
  setActiveMenu: (m: string) => void;
  activeCategory: string | null;
  setActiveCategory: (c: string | null) => void;
  categories: FeedCategory[];
}> = (p) => (
  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
    <div>
      <IntelligenceOverview
        lang={p.lang}
        news={p.news}
        newsTotal={p.newsTotal}
        searchTerm={p.searchTerm}
        setSearchTerm={p.setSearchTerm}
        onOpenItem={(item) => p.setSelectedNewsItem(item)}
        onSeeAllThreats={() => p.setActiveMenu('risks')}
        onSeeFeed={() => p.setActiveMenu('news')}
        activeCategory={p.activeCategory}
        setActiveCategory={p.setActiveCategory}
        categories={p.categories}
      />
    </div>
    <div>
      <div className="mb-4 flex items-center gap-4">
        <div className="h-px flex-1 bg-gradient-to-r from-transparent via-[rgba(20,30,70,0.14)] to-transparent" />
        <span className="text-[10px] font-mono uppercase tracking-[0.22em] text-muted-foreground">
          {p.lang === 'RU' ? 'БАЗА ЗНАНИЙ' : 'KNOWLEDGE BASE'}
        </span>
        <div className="h-px flex-1 bg-gradient-to-r from-transparent via-[rgba(20,30,70,0.14)] to-transparent" />
      </div>
      <ReportsView lang={p.lang} />
    </div>
  </div>
);

function AppContent() {
  const {
    isPremium,
    lang, setLang,
    activeMenu, setActiveMenu,
    activeCategory, setActiveCategory,
    activeTierFilter, setActiveTierFilter,
    news, setNews, newsTotal,
    hasMoreNews, isLoadingMoreNews, loadMoreNews,
    status, setStatus,
    searchTerm, setSearchTerm,
    selectedNewsItem, setSelectedNewsItem,
    isSidebarOpen, setIsSidebarOpen,
    user, setUser,
  } = useGlobalState();

  // Welcome screen — shown on every app launch.
  const [showWelcome, setShowWelcome] = useState<boolean>(true);

  // Login-wall: the workspace is only rendered once a valid operator session
  // exists. We bootstrap from the persisted token (verify via /api/auth/me) and
  // bounce back to the gate on any 401 (expired/invalid token) or logout.
  const [authBootstrapped, setAuthBootstrapped] = useState<boolean>(false);
  const [authed, setAuthed] = useState<boolean>(false);

  useEffect(() => {
    let alive = true;
    const token = safeStorage.getItem('aetherflow_token');
    if (!token) {
      setAuthed(false);
      setAuthBootstrapped(true);
      return;
    }
    authFetch('/api/auth/me')
      .then(async (r) => {
        if (!alive) return;
        if (r.ok) {
          const data = await r.json();
          // /api/auth/me returns the user object at the top level (not wrapped
          // in .user, unlike /api/auth/login|register which nest it).
          setUser(data);
          setAuthed(true);
        } else {
          clearToken();
          setUser(null);
          setAuthed(false);
        }
      })
      .catch(() => { if (alive) setAuthed(false); })
      .finally(() => { if (alive) setAuthBootstrapped(true); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    const onUnauthorized = () => { setAuthed(false); setUser(null); };
    const onStorage = () => {
      if (!safeStorage.getItem('aetherflow_token')) { setAuthed(false); setUser(null); }
    };
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  // Opens the original source URL when one exists, otherwise falls back to the
  // in-site detail modal. Used by the Probabilities and Timeline modules so
  // their cards honour "if there is a link, the card goes to the original source".
  const openSourceOrDetail = (key: string) => {
    const item = news.find((n) => n.key === key);
    if (item && item.sourceUrl) {
      window.open(item.sourceUrl, '_blank', 'noopener,noreferrer');
      return;
    }
    if (item) setSelectedNewsItem(item);
  };

  // Fetches the next page as the sentinel below the feed list scrolls into view.
  // Without this, the feed only ever shows the newest ~300 items the periodic
  // poll re-fetches — everything older effectively vanished from the UI even
  // though it was still on the server.
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = loadMoreSentinelRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && hasMoreNews && !isLoadingMoreNews) {
          loadMoreNews();
        }
      },
      { rootMargin: '400px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMoreNews, isLoadingMoreNews, loadMoreNews]);

  // Sub-rubric selected inside the "Telegram и X" tab (null = no sub-filter).
  const [tgSub, setTgSub] = useState<string | null>(null);

  // Filtering news logic
  const filteredNews = news.filter(item => {
    const text = `${item.title} ${item.summary || ''} ${item.source}`.toLowerCase();
    
    // 1. Search Query filter
    if (searchTerm && !text.includes(searchTerm.toLowerCase())) return false;

    // 2. Category filter (shared with the header dropdown and its counters)
    if (activeCategory && !matchesCategory(item, activeCategory)) return false;

    // 2b. Inside the Telegram & X tab, a news-vertical sub-rubric may narrow further.
    if (activeCategory === 'telegram-x' && tgSub && !matchTgSub(item, tgSub)) return false;

    // 3. Tier selection row inside feed
    if (activeTierFilter !== 'all' && item.tier !== activeTierFilter) return false;

    return true;
  });

  // Counts run over the search-filtered set but ignore the active category, so a
  // chip always shows how many items it *would* yield rather than 0 once another
  // category is selected.
  const categoryCounts = React.useMemo(() => {
    const base = news.filter(item => {
      const text = `${item.title} ${item.summary || ''} ${item.source}`.toLowerCase();
      if (searchTerm && !text.includes(searchTerm.toLowerCase())) return false;
      if (activeTierFilter !== 'all' && item.tier !== activeTierFilter) return false;
      return true;
    });
    const out: Record<string, number> = {};
    for (const c of FEED_CATEGORIES) {
      if (!c.key) continue;
      out[c.key] = base.filter(i => matchesCategory(i, c.key!)).length;
    }
    return out;
  }, [news, searchTerm, activeTierFilter]);

  // Sub-rubric counters for the Telegram & X tab (run over the Telegram/X corpus only).
  const tgSubCounts = React.useMemo(() => {
    if (activeCategory !== 'telegram-x') return {} as Record<string, number>;
    const base = news.filter(item => {
      const text = `${item.title} ${item.summary || ''} ${item.source}`.toLowerCase();
      if (searchTerm && !text.includes(searchTerm.toLowerCase())) return false;
      if (activeTierFilter !== 'all' && item.tier !== activeTierFilter) return false;
      if (!matchesCategory(item, 'telegram-x')) return false;
      return true;
    });
    const out: Record<string, number> = {};
    for (const s of TG_SUBCATS) out[s.key ?? 'all'] = base.filter(i => matchTgSub(i, s.key)).length;
    return out;
  }, [news, searchTerm, activeTierFilter, activeCategory]);

  // No landing screen: the app opens straight into the workspace. An unauthenticated
  // visitor is treated as a guest and signs in from the profile icon (Cabinet tab),
  // which carries the same /api/auth/login + register flow the old screen had.
  const isGuest = !user || (user.email?.includes('guest') ?? false);
  // Without the landing page a visitor arrives straight on the feed, so the feed and the
  // read-only reference sections must stay open — otherwise the first thing a new user
  // sees is a paywall. Only the deep analytical modules remain gated.
  const GUEST_OPEN = [
    'overview', 'news', 'tech-ai', 'cabinet', 'pricing',
    'threat-board', 'satellite-monitor', 'sources',
    'signals', 'weak-signals', 'entities', 'timeline',
    'risks', 'cyber', 'forecast', 'reports',
  ];
  const isGuestRestricted = isGuest && !GUEST_OPEN.includes(activeMenu);

  if (!authBootstrapped) {
    return (
      <div className="w-full h-dvh flex items-center justify-center bg-[#070a0f] text-[#6b7689] font-mono text-[11px] tracking-[0.25em]">
        AETHER FLOW INTEL // INITIALIZING…
      </div>
    );
  }

  if (!authed) {
    return (
      <LoginGate
        lang={lang}
        onAuthed={(u: any) => { setUser(u); setAuthed(true); }}
      />
    );
  }

  return (
    <div id="applet-root" className="w-full h-dvh bg-transparent flex flex-col font-sans select-none overflow-hidden antialiased text-foreground relative" style={{ paddingTop: 'env(safe-area-inset-top)' }}>

      {/* Corpus bootstrap indicator — the live intelligence corpus takes ~60s to
          harvest on cold start, during which the stats read zero. Show a clear
          loading state instead of a silently empty dashboard. */}
      {!showWelcome && news.length === 0 && (
        <>
          <div className="fixed top-0 left-0 right-0 z-[60] h-[3px] bg-gradient-to-r from-transparent via-[#5b8cff] to-transparent animate-pulse" />
          <div className="fixed top-2 left-1/2 -translate-x-1/2 z-[60] px-3 py-1 rounded-full bg-[#0b0f16] border border-[rgba(120,140,180,0.25)] text-[10px] font-mono tracking-[0.2em] text-[#9fb0d0]">
            {lang === 'RU' ? 'ИНИЦИАЛИЗАЦИЯ КОРПУСА РАЗВЕДКИ…' : 'INITIALIZING INTELLIGENCE CORPUS…'}
          </div>
        </>
      )}

      {/* Global ambient brand glow — subtle electric-blue/violet wash behind the glass. */}
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 z-0"
        style={{ background: 'radial-gradient(circle at 50% 20%, rgba(79,95,255,0.08) 0%, rgba(139,124,255,0.05) 35%, transparent 60%)' }}
      />


        {/* 1. Header */}
        <Header
          newsCount={newsTotal || news.length}
          status={status}
          searchTerm={searchTerm}
          setSearchTerm={setSearchTerm}
          lang={lang}
          setLang={setLang}
          onNotificationClick={() => {
            setActiveMenu('satellite-monitor');
            setActiveCategory(null);
          }}
          onProfileClick={() => {
            setActiveMenu('cabinet');
          }}
          onLogout={() => {
            setUser(null);
            safeStorage.removeItem('aetherflow_user');
            clearToken();
            setActiveMenu('overview');
          }}
          activeMenu={activeMenu}
          setActiveMenu={setActiveMenu}
          onToggleSidebar={() => setIsSidebarOpen(prev => !prev)}
          categories={FEED_CATEGORIES}
          activeCategory={activeCategory}
          setActiveCategory={setActiveCategory}
          categoryCounts={categoryCounts}
        />

        {/* 2. Main Workspace Layout */}
        {/* No z-index here: it used to be z-10, which — because it's lower than the
            sticky Header's z-40 — trapped the mobile sidebar drawer (z-50) and its
            backdrop (z-40) inside a stacking context that could never paint above the
            header, no matter how high their own z-index was set. Without a z-index of
            its own, this wrapper stops creating a separate stacking context, so the
            drawer and backdrop compare directly against the header and correctly cover it. */}
          <div className={`flex-1 min-h-0 w-full flex relative gap-3 ${isSidebarOpen ? 'lg:pl-[220px]' : ''}`}>
          
          {/* Mobile Sidebar Backdrop overlay */}
          {isSidebarOpen && (
            <div 
              onClick={() => setIsSidebarOpen(false)}
              className="fixed inset-0 bg-black/60 z-40 lg:hidden"
            />
          )}

          {/* Left Navigation Sidebar */}
          <SidebarLeft
            news={news}
            activeMenu={activeMenu}
            isSidebarOpen={isSidebarOpen}
            onCloseSidebar={() => setIsSidebarOpen(false)}
            setActiveMenu={setActiveMenu}
            setActiveCategory={setActiveCategory}
            lang={lang}
          />

          {/* Main Viewport Container */}
           <div className="flex-1 flex flex-col min-w-0 h-full overflow-y-auto scrollbar-thin pr-1" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
              {!MODULE_HAS_OWN_HEADER.has(activeMenu) && (
                <div className="px-4 pt-4 pb-2 shrink-0">
                  <p className="text-sm text-muted-foreground max-w-2xl leading-relaxed">{moduleDescription(activeMenu, lang)}</p>
                </div>
              )}
             {/* Guest Access Gate Overlay Card if browsing restricted section */}
            {isGuestRestricted ? (
              <div className="flex-1 bg-card border border-border rounded-xl p-6 sm:p-12 flex flex-col items-center justify-center text-center text-foreground font-mono shadow-none relative overflow-hidden my-auto min-h-[450px]">
                <div className="w-14 h-14 rounded-xl bg-primary/10 border border-primary/40 flex items-center justify-center text-foreground mb-5">
                  <Lock className="w-7 h-7" />
                </div>

                <span className="px-3 py-1 bg-primary/10 border border-primary/30 text-foreground text-[10px] font-medium uppercase tracking-[0.2em] rounded-full mb-3">
                  {lang === 'RU' ? 'РЕЖИМ ОБЗОРА // ДОСТУП ОГРАНИЧЕН' : 'GUEST PREVIEW // RESTRICTED SECTOR'}
                </span>

                <h2 className="font-serif text-xl sm:text-2xl font-semibold uppercase tracking-tight mb-3">
                  {lang === 'RU' ? `МОДУЛЬ «${activeMenu.toUpperCase()}»` : `MODULE "${activeMenu.toUpperCase()}"`}
                </h2>

                <p className="text-muted-foreground text-xs sm:text-sm max-w-lg leading-relaxed font-sans mb-6">
                  {lang === 'RU'
                    ? `Этот раздел относится к защищенному контуру Aether Flow. Активируйте подписку для доступа к датчикам и живой панели угроз.`
                    : `This module belongs to the secure Aether Flow intelligence layer. Activate a subscription for access to recon sensors and the live threat board.`}
                </p>

                <div className="grid grid-cols-2 gap-3 w-full max-w-md font-mono text-[10px] font-medium uppercase tracking-wider mb-8 text-muted-foreground">
                  <div className="bg-panel/60 border border-border rounded-xl shadow-none p-3 flex flex-col items-center gap-1.5">
                    <div className="w-9 h-9 rounded-lg bg-primary/10 border border-border flex items-center justify-center">
                      <Radio className="w-4 h-4 text-foreground" />
                    </div>
                    <span>{lang === 'RU' ? 'Датчики и Телеметрия' : 'Recon Sensors'}</span>
                  </div>
                  <div className="bg-panel/60 border border-border rounded-xl shadow-none p-3 flex flex-col items-center gap-1.5">
                    <div className="w-9 h-9 rounded-lg bg-primary/10 border border-border flex items-center justify-center">
                      <AlertTriangle className="w-4 h-4 text-foreground" />
                    </div>
                    <span>{lang === 'RU' ? 'Реальные Угрозы' : 'Live Threat Board'}</span>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-4 w-full max-w-md">
                  <button
                    onClick={() => setActiveMenu('pricing')}
                    className="flex-1 py-3 px-5 bg-foreground hover:bg-foreground/85 text-background font-medium text-xs uppercase tracking-widest rounded-lg transition-all cursor-pointer flex items-center justify-center gap-2"
                  >
                    <span>{lang === 'RU' ? 'ПЕРЕЙТИ К ТАРИФАМ' : 'VIEW PRICING'}</span>
                  </button>
                  <button
                    onClick={() => setActiveMenu('cabinet')}
                    className="flex-1 py-3 px-5 bg-card hover:bg-panel-alt border border-border text-foreground font-medium text-xs uppercase tracking-widest rounded-lg transition-all cursor-pointer flex items-center justify-center gap-2"
                  >
                    <span>{lang === 'RU' ? 'ВОЙТИ В СИСТЕМУ' : 'OPERATOR LOGIN'}</span>
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* Dynamic Viewports */}
          {activeMenu === 'overview' && (
            <div className="flex-1 overflow-y-auto h-full relative text-foreground shadow-none">
              <div className="relative z-10 max-w-6xl mx-auto p-4 sm:p-5">
                <SummaryWithKnowledge
                  lang={lang}
                  news={news}
                  newsTotal={newsTotal}
                  searchTerm={searchTerm}
                  setSearchTerm={setSearchTerm}
                  setSelectedNewsItem={setSelectedNewsItem}
                  setActiveMenu={setActiveMenu}
                  activeCategory={activeCategory}
                  setActiveCategory={setActiveCategory}
                  categories={FEED_CATEGORIES}
                />
              </div>
            </div>
          )}

          {(activeMenu === 'news' || activeMenu === 'tech-ai') && (
            <main className="flex-1 flex flex-col h-full overflow-hidden text-foreground relative shadow-none">

              {/* Rubricator — category filter bar */}
              <div className="shrink-0 border-b border-border px-4 py-3 flex items-center gap-2 overflow-x-auto scrollbar-thin">
                {FEED_CATEGORIES.map((c) => {
                  const on = activeCategory === c.key || (c.key === null && !activeCategory);
                  return (
                    <button
                      key={c.key ?? 'all'}
                      onClick={() => { setActiveCategory(c.key); setTgSub(null); }}
                      className={`shrink-0 font-mono text-[11px] uppercase tracking-wider px-3 py-1.5 rounded-lg border transition-all cursor-pointer whitespace-nowrap shadow-[0_1px_2px_rgba(0,0,0,0.3)] ${
                        on
                          ? 'bg-primary/10 border-primary/40 text-foreground'
                          : 'bg-panel border-border text-muted-foreground hover:text-foreground hover:border-border-strong'
                      }`}
                    >
                      {lang === 'RU' ? c.label : c.labelEN}
                    </button>
                  );
                })}
              </div>

              {/* Telegram & X sub-rubrics — only shown inside that tab */}
              {activeCategory === 'telegram-x' && (
                <div className="shrink-0 border-b border-border px-4 py-2 flex items-center gap-2 overflow-x-auto scrollbar-thin bg-panel/30">
                  {TG_SUBCATS.map((s) => {
                    const on = (tgSub ?? null) === s.key;
                    const cnt = tgSubCounts[s.key ?? 'all'] ?? 0;
                    return (
                      <button
                        key={s.key ?? 'all'}
                        onClick={() => setTgSub(s.key)}
                        className={`shrink-0 font-mono text-[11px] uppercase tracking-wider px-3 py-1.5 rounded-lg border transition-all cursor-pointer whitespace-nowrap shadow-[0_1px_2px_rgba(0,0,0,0.3)] ${
                          on
                            ? 'bg-primary/10 border-primary/40 text-foreground'
                            : 'bg-panel border-border text-muted-foreground hover:text-foreground hover:border-border-strong'
                        }`}
                      >
                        {lang === 'RU' ? s.label : s.labelEN}
                        <span className="ml-1.5 text-[9px] opacity-60">{cnt}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Feed items list — full-bleed, 4 cards per row on wide screens */}
              <div className="p-4 flex-1 overflow-y-auto scrollbar-thin relative z-10 feed-glass-bg">
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 px-0 sm:px-0">
                {filteredNews.length === 0 ? (
                  <div className="col-span-full flex-1 flex flex-col items-center justify-center text-center py-20 font-mono text-[10px] text-muted-foreground uppercase tracking-widest leading-relaxed">
                    <Shield className="w-10 h-10 text-muted-foreground mb-3 animate-pulse" />
                    {lang === 'RU' ? 'Ожидание разведывательного спутника...' : 'Waiting for intelligence satellite stream...'}
                  </div>
                ) : (
                  <>
                    {filteredNews.map(item => (
                      <NewsCard
                        key={item.key}
                        item={item}
                        onCardClick={() => setSelectedNewsItem(item)}
                        onCategoryClick={(cat) => setActiveCategory(cat)}
                        lang={lang}
                      />
                    ))}
                    {/* Only the unfiltered "all categories, no search" view maps
                        1:1 onto server pagination — filtering client-side means
                        "load more" would otherwise fetch pages the active filter
                        immediately discards. */}
                    {!searchTerm && !activeCategory && activeTierFilter === 'all' && (
                      <div ref={loadMoreSentinelRef} className="col-span-full py-4 flex items-center justify-center">
                        {isLoadingMoreNews && (
                          <span className="font-mono text-[10px] text-muted-foreground uppercase tracking-widest flex items-center gap-2">
                            <span className="inline-block w-3 h-3 border-2 border-t-transparent border-muted-foreground rounded-full animate-spin" />
                            {lang === 'RU' ? 'Загрузка...' : 'Loading...'}
                          </span>
                        )}
                        {!hasMoreNews && news.length > 0 && (
                          <span className="font-mono text-[9px] text-muted-foreground/60 uppercase tracking-widest">
                            {lang === 'RU' ? `Показано ${news.length} из ${newsTotal}` : `Showing ${news.length} of ${newsTotal}`}
                          </span>
                        )}
                      </div>
                    )}
                  </>
                  )}
                </div>
                </div>
            </main>
          )}

          {activeMenu === 'threat-board' && (
            <div className="flex-1 overflow-y-auto h-full p-4 relative text-foreground shadow-none">
              <div className="relative z-10">
                <LiveThreatBoard lang={lang} />
              </div>
            </div>
          )}

          {activeMenu === 'satellite-monitor' && (
            <div className="flex-1 h-full p-4 sm:p-5 relative text-foreground shadow-none overflow-y-auto">
              <div className="relative z-10 max-w-6xl mx-auto flex flex-col gap-4">
                <SatelliteMonitor user={user} setUser={setUser} lang={lang} />
              </div>
            </div>
          )}

          {activeMenu === 'cabinet' && (
            <div className="flex-1 overflow-y-auto h-full p-4 relative text-foreground shadow-none">
              <div className="relative z-10">
                <CabinetTab user={user} setUser={setUser} isPremium={isPremium} status={status} />
              </div>
            </div>
          )}

          {activeMenu === 'pricing' && (
            <div className="flex-1 overflow-y-auto h-full p-4 relative text-foreground shadow-none">
              <div className="relative z-10">
                <PricingTab lang={lang} isPremium={isPremium} />
              </div>
            </div>
          )}

          {activeMenu === 'sources' && (
            <div className="flex-1 overflow-y-auto h-full p-4 sm:p-5 relative text-foreground shadow-none">
              <div className="relative z-10 max-w-7xl mx-auto">
                <SourcesView />
              </div>
            </div>
          )}

          {activeMenu === 'signals' && (
            <div className="flex-1 h-full p-4 sm:p-5 relative text-foreground shadow-none overflow-y-auto">
              <div className="relative z-10 max-w-5xl mx-auto">
                <SignalsView news={news} lang={lang} />
              </div>
            </div>
          )}
          {activeMenu === 'entities' && (
            <div className="flex-1 h-full p-4 sm:p-5 relative text-foreground shadow-none overflow-y-auto">
              <div className="relative z-10 max-w-6xl mx-auto">
                <EntitiesView news={news} lang={lang} />
              </div>
            </div>
          )}

          {activeMenu === 'timeline' && (
            <div className="flex-1 h-full p-4 sm:p-5 relative text-foreground shadow-none overflow-y-auto">
              <div className="relative z-10 max-w-4xl mx-auto">
                <TimelineView news={news} lang={lang} onOpenNews={openSourceOrDetail} />
              </div>
            </div>
          )}
          {activeMenu === 'forecast' && (
            <div className="flex-1 h-full p-4 sm:p-5 relative text-foreground shadow-none overflow-y-auto">
              <div className="relative z-10 max-w-4xl mx-auto">
                <ForecastView lang={lang} news={news} onOpenNews={openSourceOrDetail} />
              </div>
            </div>
          )}
          {activeMenu === 'reports' && (
            <div className="flex-1 h-full p-4 sm:p-5 relative text-foreground shadow-none overflow-y-auto">
              <div className="relative z-10 max-w-6xl mx-auto">
                <SummaryWithKnowledge
                  lang={lang}
                  news={news}
                  newsTotal={newsTotal}
                  searchTerm={searchTerm}
                  setSearchTerm={setSearchTerm}
                  setSelectedNewsItem={setSelectedNewsItem}
                  setActiveMenu={setActiveMenu}
                  activeCategory={activeCategory}
                  setActiveCategory={setActiveCategory}
                  categories={FEED_CATEGORIES}
                />
              </div>
            </div>
          )}

          {activeMenu === 'risks' && (
            <div className="flex-1 h-full p-4 sm:p-5 relative text-foreground shadow-none overflow-y-auto">
              <div className="relative z-10 max-w-6xl mx-auto">
                <ScenariosRisksView lang={lang} />
                <div className="my-8 flex items-center gap-4">
                  <div className="h-px flex-1 bg-gradient-to-r from-transparent via-[rgba(20,30,70,0.14)] to-transparent" />
                  <span className="text-[10px] font-mono uppercase tracking-[0.22em] text-muted-foreground">
                    {lang === 'RU' ? 'ТРЕНДЫ' : 'TRENDS'}
                  </span>
                  <div className="h-px flex-1 bg-gradient-to-r from-transparent via-[rgba(20,30,70,0.14)] to-transparent" />
                </div>
                <SignalsView news={news} lang={lang} />
              </div>
            </div>
          )}
          {activeMenu === 'weak-signals' && (
            <div className="flex-1 h-full p-4 sm:p-5 relative text-foreground shadow-none overflow-y-auto">
              <div className="relative z-10 max-w-4xl mx-auto">
                <WeakSignalsView lang={lang} />
              </div>
            </div>
          )}
          {activeMenu === 'cyber' && (
            <div className="flex-1 h-full p-4 sm:p-5 relative text-foreground shadow-none overflow-y-auto">
              <div className="relative z-10 max-w-6xl mx-auto">
                <CyberView lang={lang} />
              </div>
            </div>
          )}

          {activeMenu === 'counterfactual' && (
            <div className="flex-1 h-full p-4 sm:p-5 relative text-foreground shadow-none overflow-y-auto">
              <div className="relative z-10 max-w-6xl mx-auto">
                <ScenariosRisksView lang={lang} />
              </div>
            </div>
          )}

          {activeMenu === 'networks' && (
            <div className="flex-1 h-full p-4 sm:p-5 relative text-foreground shadow-none overflow-y-auto">
              <div className="relative z-10 max-w-6xl mx-auto">
                <HotspotsView lang={lang} />
              </div>
            </div>
          )}

          {activeMenu === 'scenarios' && (
            <div className="flex-1 h-full p-4 sm:p-5 relative text-foreground shadow-none overflow-y-auto">
              <div className="relative z-10 max-w-6xl mx-auto">
                <ScenariosRisksView lang={lang} />
              </div>
            </div>
          )}

          {activeMenu === 'cases' && (
            <div className="flex-1 h-full p-4 sm:p-5 relative text-foreground shadow-none overflow-y-auto">
              <div className="relative z-10 max-w-4xl mx-auto">
                <ReportsView lang={lang} />
              </div>
            </div>
          )}

          {activeMenu === 'threat-intel' && (
            <div className="flex-1 overflow-y-auto h-full p-4 relative text-foreground shadow-none">
              <div className="relative z-10">
                <LiveThreatBoard lang={lang} />
              </div>
            </div>
          )}

          {activeMenu === 'monitoring' && (
            <div className="flex-1 h-full p-4 sm:p-5 relative text-foreground shadow-none overflow-hidden">
              <div className="relative z-10 h-full">
                <MonitoringView lang={lang} user={user} />
              </div>
            </div>
          )}

          {/* Social & Infrastructure — composed premium intelligence module */}
          {activeMenu === 'social-infra' && (
            <div className="flex-1 h-full p-4 sm:p-5 relative text-foreground shadow-none overflow-y-auto">
              <div className="relative z-10 max-w-7xl mx-auto">
                <SocialInfraModule
                  news={news}
                  lang={lang}
                  onCardClick={(item) => setSelectedNewsItem(item)}
                  onCategoryClick={(cat) => { setActiveMenu('news'); setActiveCategory(cat); }}
                  setActiveMenu={setActiveMenu}
                />
              </div>
            </div>
          )}

          {/* Connected analytical modules — each renders real, filtered corpus data. */}
          {['search', 'osint', 'geopolitics', 'economy', 'critical-infra', 'watchlists'].includes(activeMenu) && (
            <div className="flex-1 h-full p-4 sm:p-5 relative text-foreground shadow-none overflow-y-auto">
              <div className="relative z-10 max-w-5xl mx-auto">
                <ModuleView
                  news={news}
                  moduleKey={activeMenu}
                  lang={lang}
                  onCardClick={(item) => setSelectedNewsItem(item)}
                  onCategoryClick={(cat) => { setActiveMenu('news'); setActiveCategory(cat); }}
                />
              </div>
            </div>
          )}
              </>
            )}
          </div>

        </div>

      {/* 4. Active detailed news item popup/modal overlay */}
      {selectedNewsItem && (
        <NewsDetailModal
          item={selectedNewsItem}
          onClose={() => setSelectedNewsItem(null)}
        />
      )}

      {/* Welcome / onboarding screen — shows on every launch */}
      {showWelcome && (
        <WelcomeScreen
          lang={lang}
          onEnter={() => setShowWelcome(false)}
        />
      )}

      {/* Cookie consent banner / settings */}
      <CookieConsent />
    </div>
  );
}

export default function App() {
  return (
    <GlobalStateProvider>
      <AppContent />
    </GlobalStateProvider>
  );
}
