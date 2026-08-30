import React from 'react';
import { Construction } from 'lucide-react';

export const ModulePlaceholder: React.FC<{ title: string; subtitle?: string }> = ({ title, subtitle }) => {
  return (
    <div className="font-sans text-foreground pb-10">
      <div className="mb-5">
        <div className="text-[11px] tracking-[0.12em] uppercase font-mono text-muted-foreground">Intelligence Module</div>
        <h1 className="text-2xl font-semibold mt-1">{title}</h1>
      </div>
      <div className="bg-card border border-border rounded-xl p-10 flex flex-col items-center justify-center text-center">
        <Construction className="w-8 h-8 text-muted-foreground mb-3" />
        <div className="text-[13px] font-mono uppercase tracking-wider text-muted-foreground">Module in development</div>
        <div className="text-sm text-muted-foreground mt-2 max-w-md">
          {subtitle || 'Аналитический движок для этого модуля ещё не подключён. Здесь будут отображаться только реальные данные — никаких фейковых метрик.'}
        </div>
        <div className="mt-3 text-[11px] font-mono text-secondary">NO DATA</div>
      </div>
    </div>
  );
};
