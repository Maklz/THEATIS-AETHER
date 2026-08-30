import React, { createContext, useContext, useState, useEffect, useRef, ReactNode, useCallback } from 'react';
import { safeStorage } from '../utils/storage';
import { authFetch } from '../utils/api';
import { NewsItem, SystemStatus } from '../types';

export interface UserType {
  email: string;
  channels: string[];
  registeredAt: string;
  isAdmin?: boolean;
  /** Set only by the server (see /api/auth/me and the payment webhooks) — never
      write this from the client. There is deliberately no setIsPremium in this
      context; a subscription is activated by a verified payment, not by local state. */
  isPremium?: boolean;
  emailVerified?: boolean;
}

interface GlobalStateContextType {
  isPremium: boolean;
  lang: 'RU' | 'EN';
  setLang: React.Dispatch<React.SetStateAction<'RU' | 'EN'>>;
  activeMenu: string;
  setActiveMenu: React.Dispatch<React.SetStateAction<string>>;
  activeCategory: string | null;
  setActiveCategory: React.Dispatch<React.SetStateAction<string | null>>;
  activeTierFilter: string;
  setActiveTierFilter: React.Dispatch<React.SetStateAction<string>>;
  news: NewsItem[];
  setNews: React.Dispatch<React.SetStateAction<NewsItem[]>>;
  newsTotal: number;
  hasMoreNews: boolean;
  isLoadingMoreNews: boolean;
  loadMoreNews: () => void;
  status: SystemStatus | null;
  setStatus: React.Dispatch<React.SetStateAction<SystemStatus | null>>;
  searchTerm: string;
  setSearchTerm: React.Dispatch<React.SetStateAction<string>>;
  selectedNewsItem: NewsItem | null;
  setSelectedNewsItem: React.Dispatch<React.SetStateAction<NewsItem | null>>;
  isSidebarOpen: boolean;
  setIsSidebarOpen: React.Dispatch<React.SetStateAction<boolean>>;
  user: UserType | null;
  setUser: React.Dispatch<React.SetStateAction<UserType | null>>;
}

const GlobalStateContext = createContext<GlobalStateContextType | undefined>(undefined);

export function GlobalStateProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<'RU' | 'EN'>('RU');
  // 'overview' is the INTELLIGENCE OVERVIEW landing per the design spec.
  const [activeMenu, setActiveMenu] = useState<string>('overview');
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [activeTierFilter, setActiveTierFilter] = useState<string>('all');

  const PAGE_SIZE = 300;
  const MAX_REFRESH = 1000; // mirrors the server's own /api/news limit cap

  const [news, setNews] = useState<NewsItem[]>([]);
  const [newsTotal, setNewsTotal] = useState<number>(0);
  const [hasMoreNews, setHasMoreNews] = useState<boolean>(false);
  const [isLoadingMoreNews, setIsLoadingMoreNews] = useState<boolean>(false);
  // Guards the periodic refresh and "load more" from racing each other — both
  // mutate `news`, and whichever response lands second would otherwise silently
  // clobber the other's result.
  const isFetchingNewsRef = useRef(false);
  const newsLengthRef = useRef(0);
  useEffect(() => { newsLengthRef.current = news.length; }, [news.length]);
  const [status, setStatus] = useState<SystemStatus | null>(null);
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [selectedNewsItem, setSelectedNewsItem] = useState<NewsItem | null>(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState<boolean>(() =>
  typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
);

  const [user, setUser] = useState<UserType | null>(() => {
    try {
      const saved = safeStorage.getItem('aetherflow_user');
      if (saved && saved !== 'undefined') {
        return JSON.parse(saved);
      }
    } catch (e) {
      console.error('Error parsing user from localStorage:', e);
    }
    return null;
  });

  // isPremium is derived, never independently settable — it can only change by the
  // server telling us it changed (login/register response, or this refresh). A verified
  // payment webhook is the only thing that flips it server-side; see server.ts.
  const isPremium = user?.isPremium ?? false;

  // The cached localStorage user may be stale (e.g. a payment completed in another tab,
  // or completed after the JWT was issued), so re-fetch the authoritative record once on
  // load whenever a session token exists.
  useEffect(() => {
    if (!safeStorage.getItem('aetherflow_token')) return;
    authFetch('/api/auth/me')
      .then(r => r.ok ? r.json() : null)
      .then(fresh => {
        if (!fresh) return;
        setUser(fresh);
        safeStorage.setItem('aetherflow_user', JSON.stringify(fresh));
      })
      .catch(() => { /* keep the cached user; the poll loop will retry naturally on next visit */ });
  }, []);

  // Re-fetches from the top, re-covering everything already loaded (not just the
  // first page) — otherwise a user who scrolled past the initial page would see
  // their older items vanish on the next 20s poll, which is the exact "news
  // disappears after N cards" bug this replaces. Status is refreshed on every
  // call regardless of outcome, since it's cheap and independent of the news list.
  const pollApi = useCallback(async () => {
    if (isFetchingNewsRef.current) return;
    isFetchingNewsRef.current = true;
    try {
      const limit = Math.min(MAX_REFRESH, Math.max(PAGE_SIZE, newsLengthRef.current));
      const res = await authFetch(`/api/news?limit=${limit}`);
      if (res.ok) {
        const data = await res.json();
        setNews(data.news || []);
        setNewsTotal(typeof data.total === 'number' ? data.total : (data.news?.length || 0));
        setHasMoreNews(!!data.hasMore);
        setStatus(data.status || null);
      }
    } catch (err) {
      console.error('Error polling news API:', err);
    } finally {
      isFetchingNewsRef.current = false;
    }
  }, []);

  const loadMoreNews = useCallback(() => {
    if (isFetchingNewsRef.current) return;
    isFetchingNewsRef.current = true;
    setIsLoadingMoreNews(true);
    (async () => {
      try {
        const offset = newsLengthRef.current;
        const res = await authFetch(`/api/news?offset=${offset}&limit=${PAGE_SIZE}`);
        if (res.ok) {
          const data = await res.json();
          setNews(prev => [...prev, ...(data.news || [])]);
          setNewsTotal(typeof data.total === 'number' ? data.total : offset + (data.news?.length || 0));
          setHasMoreNews(!!data.hasMore);
        }
      } catch (err) {
        console.error('Error loading more news:', err);
      } finally {
        isFetchingNewsRef.current = false;
        setIsLoadingMoreNews(false);
      }
    })();
  }, []);

  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth < 1024) {
        setIsSidebarOpen(false);
      }
    };
    
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    pollApi();
    const interval = setInterval(pollApi, 20000);

    const handleStorageChange = () => {
      try {
        const saved = safeStorage.getItem('aetherflow_user');
        if (saved && saved !== 'undefined') {
          setUser(JSON.parse(saved));
          return;
        }
      } catch (e) {
        console.error('Error parsing user on storage change:', e);
      }
      setUser(null);
    };
    window.addEventListener('storage', handleStorageChange);

    return () => {
      clearInterval(interval);
      window.removeEventListener('storage', handleStorageChange);
    };
  }, [pollApi]);

  useEffect(() => {
    setIsSidebarOpen(false);
  }, [activeMenu, activeCategory]);

  const value = {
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
  };

  return (
    <GlobalStateContext.Provider value={value}>
      {children}
    </GlobalStateContext.Provider>
  );
}

export function useGlobalState() {
  const context = useContext(GlobalStateContext);
  if (context === undefined) {
    throw new Error('useGlobalState must be used within a GlobalStateProvider');
  }
  return context;
}
