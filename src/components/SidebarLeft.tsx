import React from 'react';
import {
  LayoutDashboard, Boxes, Network, Clock, Database,
  Newspaper, MessageSquare, Eye, ShieldAlert, BookOpen,
  AlertTriangle, Crosshair,
  Hexagon,
} from 'lucide-react';
import { NewsItem } from '../types';

interface SidebarLeftProps {
  news: NewsItem[];
  activeMenu: string;
  isSidebarOpen?: boolean;
  onCloseSidebar?: () => void;
  setActiveMenu?: (menu: string) => void;
  setActiveCategory?: (category: string | null) => void;
  lang: 'RU' | 'EN';
}

interface NavItem {
  key: string;
  label: string;
  labelRU: string;
  icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
  menuKey: string;
}

interface NavGroup {
  title: string;
  titleRU: string;
  items: NavItem[];
}

const GROUPS: NavGroup[] = [
  {
    title: 'CORE',
    titleRU: 'ОСНОВНОЕ',
    items: [
      { key: 'overview', label: 'Overview', labelRU: 'Сводка', icon: LayoutDashboard, menuKey: 'overview' },
      { key: 'entities', label: 'Entities', labelRU: 'Сущности', icon: Boxes, menuKey: 'entities' },
      { key: 'networks', label: 'Networks', labelRU: 'Сети', icon: Network, menuKey: 'networks' },
      { key: 'timeline', label: 'Timeline', labelRU: 'Хронология', icon: Clock, menuKey: 'timeline' },
      { key: 'data', label: 'Data', labelRU: 'Данные', icon: Database, menuKey: 'sources' },
    ],
  },
  {
    title: 'SOURCES',
    titleRU: 'ИСТОЧНИКИ',
    items: [
      { key: 'news', label: 'News', labelRU: 'Новости', icon: Newspaper, menuKey: 'news' },
      { key: 'social-infra', label: 'Telegram & X', labelRU: 'Telegram и X', icon: MessageSquare, menuKey: 'social-infra' },
      { key: 'osint', label: 'OSINT', labelRU: 'OSINT', icon: Eye, menuKey: 'osint' },
      { key: 'cyber', label: 'Cyber', labelRU: 'Кибер', icon: ShieldAlert, menuKey: 'cyber' },
      { key: 'knowledge', label: 'Knowledge Base', labelRU: 'База знаний', icon: BookOpen, menuKey: 'reports' },
    ],
  },
      {
        title: 'ANALYSIS',
        titleRU: 'АНАЛИТИКА',
        items: [
          { key: 'risks', label: 'Risks & Scenarios', labelRU: 'Риски и сценарии', icon: AlertTriangle, menuKey: 'risks' },
          { key: 'threat-map', label: 'Threat Map', labelRU: 'Карта угроз', icon: Crosshair, menuKey: 'threat-board' },
        ],
      },
];

export const SidebarLeft: React.FC<SidebarLeftProps> = ({
  activeMenu,
  isSidebarOpen = false,
  onCloseSidebar,
  setActiveMenu,
  setActiveCategory,
  lang,
}) => {
  return (
    <aside
      className={`glass-rail fixed top-[calc(env(safe-area-inset-top)+3.5rem)] sm:top-[calc(env(safe-area-inset-top)+60px)] left-0 z-50 h-[calc(100dvh-3.5rem-env(safe-area-inset-top))] sm:h-[calc(100dvh-60px-env(safe-area-inset-top))] w-[220px] flex flex-col gap-3 pt-4 pb-4 px-3 overflow-y-auto scrollbar-thin font-sans transform transition-transform duration-300 ease-out ${
        isSidebarOpen ? 'translate-x-0' : '-translate-x-full'
      }`}
    >
      {/* Brand */}
      <div className="flex items-center gap-2.5 px-2.5 pb-1 pt-1">
        <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#4F5FFF] to-[#8B7CFF] flex items-center justify-center shadow-[0_4px_14px_rgba(79,95,255,0.35)]">
          <Hexagon className="w-4 h-4 text-white" strokeWidth={2.4} />
        </div>
        <div className="flex flex-col leading-none">
          <span className="font-sans font-semibold tracking-[0.16em] text-foreground text-[15px]">THEATIS</span>
        </div>
      </div>

      <div className="h-px mx-2 bg-gradient-to-r from-transparent via-[rgba(20,30,70,0.08)] to-transparent" />

      {GROUPS.map((group) => (
        <div key={group.title} className="flex flex-col gap-1 px-1">
          <div className="text-[10px] font-mono uppercase tracking-[0.18em] text-muted-foreground/80 px-2.5 pb-1">
            {lang === 'RU' ? group.titleRU : group.title}
          </div>
          {group.items.map((item) => {
            const Icon = item.icon;
            const isActive = activeMenu === item.menuKey;
            return (
              <button
                key={item.key}
                onClick={() => {
                  if (item.menuKey === 'news') setActiveCategory?.(null);
                  setActiveMenu?.(item.menuKey);
                  onCloseSidebar?.();
                }}
                className={`nav-item w-full mx-0 min-h-[40px] flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-[13px] font-medium cursor-pointer border ${
                  isActive
                    ? 'nav-active'
                    : 'border-transparent text-foreground/80 hover:text-foreground'
                }`}
              >
                <Icon className={`nav-icon w-4 h-4 shrink-0 ${isActive ? '' : 'text-muted-foreground'}`} />
                <span className="truncate">{lang === 'RU' ? item.labelRU : item.label}</span>
              </button>
            );
          })}
        </div>
      ))}

      <div className="mt-auto" />
    </aside>
  );
};
