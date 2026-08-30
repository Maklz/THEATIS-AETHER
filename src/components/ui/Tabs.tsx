import React from 'react';

export interface TabItem {
  id: string;
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
  badge?: string | number;
}

interface TabsProps {
  tabs: TabItem[];
  activeTab: string;
  onChange: (tabId: string) => void;
  variant?: 'default' | 'pills';
  className?: string;
}

export const Tabs: React.FC<TabsProps> = ({
  tabs,
  activeTab,
  onChange,
  variant = 'default',
  className = '',
}) => {
  return (
    <div className={`flex items-center gap-2 overflow-x-auto scrollbar-none py-1 ${className}`} role="tablist">
      {tabs.map((tab) => {
        const isActive = activeTab === tab.id;
        const Icon = tab.icon;

        if (variant === 'pills') {
          return (
            <button
              key={tab.id}
              role="tab"
              aria-selected={isActive}
              onClick={() => onChange(tab.id)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-sans font-bold uppercase tracking-wider transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                isActive
                  ? 'bg-yellow-700 text-black shadow-md font-extrabold'
                  : 'bg-panel text-secondary hover:text-foreground hover:bg-panel-alt'
                }`}
            >
              {Icon && <Icon className="w-3.5 h-3.5 shrink-0" />}
              <span>{tab.label}</span>
              {tab.badge !== undefined && (
                <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${isActive ? 'bg-black/25 text-white font-extrabold' : 'bg-panel-alt text-secondary'}`}>
                  {tab.badge}
                </span>
              )}
            </button>
          );
        }

        return (
          <button
            key={tab.id}
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(tab.id)}
            className={`px-4 py-2 text-xs sm:text-sm font-sans font-bold uppercase tracking-wider border-b-2 transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${
              isActive
                ? 'border-yellow-700 text-yellow-800 font-extrabold'
                : 'border-transparent text-neutral-600 hover:text-neutral-800 hover:border-neutral-400'
            }`}
          >
            {Icon && <Icon className="w-4 h-4 shrink-0" />}
            <span>{tab.label}</span>
            {tab.badge !== undefined && (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-neutral-900/10 text-neutral-700">
                {tab.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
};
