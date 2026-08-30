import React, { useState, useEffect } from 'react';
import { Bell, User, LogOut, Menu, Filter, ChevronDown, Search, Globe, Moon, Sun } from 'lucide-react';
import { SystemStatus } from '../types';
import { FeedCategory } from '../utils/categories';

interface HeaderProps {
  newsCount: number;
  status: SystemStatus | null;
  activeMenu: string;
  setActiveMenu: (menu: string) => void;
  onToggleSidebar?: () => void;
  lang: 'RU' | 'EN';
  setLang: (l: 'RU' | 'EN') => void;
  onNotificationClick: () => void;
  onProfileClick: () => void;
  onWelcomeClick?: () => void;
  onLogout?: () => void;
  searchTerm?: string;
  setSearchTerm?: (term: string) => void;
  categories?: FeedCategory[];
  activeCategory?: string | null;
  setActiveCategory?: (cat: string | null) => void;
  categoryCounts?: Record<string, number>;
}

function sysState(status: SystemStatus | null, lang: 'RU' | 'EN'): { label: string; color: string } {
  const t = (en: string, ru: string) => (lang === 'RU' ? ru : en);
  if (!status) return { label: t('CONNECTING', 'ПОДКЛЮЧЕНИЕ'), color: '#6B6478' };
  const active = [status.telegram, status.rss, status.reddit, status.x, status.sync, status.email, status.system]
    .filter(Boolean)
    .filter((s) => s!.status === 'active_request').length;
  if (active >= 4) return { label: t('OPERATIONAL', 'РАБОТАЕТ'), color: '#4ADE80' };
  if (active >= 1) return { label: t('DEGRADED', 'ЧАСТИЧНО'), color: '#FFB347' };
  return { label: t('OFFLINE', 'ОФЛАЙН'), color: '#E5484D' };
}

export const Header: React.FC<HeaderProps> = ({
  status,
  activeMenu,
  setActiveMenu,
  onToggleSidebar,
  lang,
  setLang,
  onNotificationClick,
  onProfileClick,
  onLogout,
  searchTerm,
  setSearchTerm,
  categories,
  activeCategory,
  setActiveCategory,
  categoryCounts,
}) => {
  const [isCategoryMenuOpen, setIsCategoryMenuOpen] = useState(false);
  const [isDark, setIsDark] = useState<boolean>(() => {
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem('theme') : null;
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
    return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('theme-dark', isDark);
    localStorage.setItem('theme', isDark ? 'dark' : 'light');
  }, [isDark]);

  const sys = sysState(status, lang);
  const showCategoryFilter = activeMenu === 'news' && categories && setActiveCategory;
  const activeCategoryDef = categories?.find((c) => c.key === activeCategory);
  const activeCategoryLabel = activeCategoryDef
    ? lang === 'RU' ? activeCategoryDef.label : activeCategoryDef.labelEN
    : lang === 'RU' ? 'Все' : 'All';

  return (
    <header className="glass-topbar px-3 sm:px-5 flex items-center gap-2 sm:gap-3 sticky top-0 z-40 select-none font-sans h-14 sm:h-[60px] shrink-0">
      {onToggleSidebar && (
        <button
          onClick={onToggleSidebar}
          className="glass-btn h-9 w-9 rounded-lg active:scale-95 flex items-center justify-center cursor-pointer shrink-0 text-foreground"
          title={lang === 'RU' ? 'Открыть меню' : 'Open menu'}
        >
          <Menu className="w-5 h-5" />
        </button>
      )}

      {/* Wordmark */}
      <button
        onClick={() => setActiveMenu?.('overview')}
        className="flex items-center gap-2 shrink-0 cursor-pointer group"
      >
        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: sys.color }} />
        <span className="flex flex-col leading-none group-hover:text-primary transition-colors">
          <span className="font-sans font-semibold tracking-[0.18em] text-foreground text-[15px]">
            THEATIS
          </span>
          <span className="font-sans font-medium tracking-[0.2em] text-muted-foreground text-[8px] uppercase">
            Intelligence System
          </span>
        </span>
      </button>

      {/* Global search — central product function */}
      <div className="flex-1 flex justify-center px-2">
        <div className="w-full max-w-xl relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            value={searchTerm ?? ''}
            onChange={(e) => setSearchTerm?.(e.target.value)}
            onFocus={() => setActiveMenu?.('search')}
            placeholder={lang === 'RU' ? 'Поиск по сущностям, IOC, источникам...' : 'Search entities, IOCs, sources...'}
            className="glass-input w-full h-9 rounded-xl pl-9 pr-3 text-[12px] font-sans text-foreground placeholder:text-muted-foreground/70"
          />
        </div>
      </div>

      {/* Right controls */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {showCategoryFilter && (
          <div className="relative shrink-0 hidden sm:block">
            <button
              onClick={() => setIsCategoryMenuOpen((o) => !o)}
              className={`h-9 px-2.5 border rounded-lg font-mono text-xs font-medium transition-all cursor-pointer active:scale-95 flex items-center gap-1.5 ${
                isCategoryMenuOpen || activeCategory ? 'bg-primary/10 border-primary/40 text-foreground' : 'glass-btn'
              }`}
            >
              <Filter className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{activeCategoryLabel}</span>
              <ChevronDown className={`w-3 h-3 shrink-0 transition-transform ${isCategoryMenuOpen ? 'rotate-180' : ''}`} />
            </button>
            {isCategoryMenuOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setIsCategoryMenuOpen(false)} />
                <div className="absolute right-0 top-[calc(100%+6px)] z-50 w-56 max-h-[70vh] overflow-y-auto glass-floating rounded-xl py-1.5">
                  {categories!.map((cat) => {
                    const isActive = cat.key === null ? activeCategory === null || activeCategory === undefined : activeCategory === cat.key;
                    return (
                      <button
                        key={cat.label}
                        onClick={() => { setActiveCategory!(cat.key); setIsCategoryMenuOpen(false); }}
                        className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-xs font-sans font-medium text-left cursor-pointer transition-colors ${
                          isActive ? 'bg-primary/10 text-foreground' : 'text-muted-foreground hover:bg-panel-alt hover:text-foreground'
                        }`}
                      >
                        <span>{lang === 'RU' ? cat.label : cat.labelEN}</span>
                        {cat.key && <span className="opacity-60 tabular-nums">{categoryCounts?.[cat.key] ?? 0}</span>}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}

        <button
          onClick={() => setLang(lang === 'RU' ? 'EN' : 'RU')}
          title="RU / EN"
          className="h-9 w-9 glass-btn rounded-lg font-mono text-xs font-medium transition-all cursor-pointer active:scale-95 flex items-center justify-center"
        >
          <Globe className="w-4 h-4" />
        </button>

        <button
          onClick={() => setIsDark((d) => !d)}
          title={isDark ? (lang === 'RU' ? 'Светлая тема' : 'Light theme') : (lang === 'RU' ? 'Тёмная тема' : 'Dark theme')}
          className="h-9 w-9 glass-btn rounded-lg cursor-pointer transition-all active:scale-95 flex items-center justify-center"
        >
          {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        <button
          onClick={onNotificationClick}
          className="h-9 w-9 glass-btn rounded-lg cursor-pointer relative transition-all active:scale-95 flex items-center justify-center"
        >
          <Bell className="w-4 h-4" />
          <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-accent-red rounded-full animate-pulse" />
        </button>

        <button
          onClick={onProfileClick}
          className="h-9 w-9 glass-btn rounded-lg cursor-pointer transition-all active:scale-95 flex items-center justify-center"
          title={lang === 'RU' ? 'Профиль и аккаунт' : 'Profile & account'}
        >
          <User className="w-4 h-4" />
        </button>

        {onLogout && (
          <button
            onClick={onLogout}
            title={lang === 'RU' ? 'Выйти' : 'Log out'}
            className="h-9 w-9 glass-btn rounded-lg text-muted-foreground hover:text-foreground cursor-pointer transition-all active:scale-95 flex items-center justify-center"
          >
            <LogOut className="w-4 h-4" />
          </button>
        )}
      </div>
    </header>
  );
};
