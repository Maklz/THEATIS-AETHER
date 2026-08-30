import React from 'react';
import { StrategicRisksView } from './StrategicRisksView';
import { CounterfactualView } from './CounterfactualView';

/**
 * Merged analytical page: live strategic risk model on top, then a horizontal
 * divider band, then the scenarios & counterfactuals (ACH) analysis below.
 */
export const ScenariosRisksView: React.FC<{ lang: 'RU' | 'EN' }> = ({ lang }) => {
  return (
    <div className="flex flex-col gap-8">
      <StrategicRisksView lang={lang} />

      <div className="relative">
        <div className="h-px w-full bg-gradient-to-r from-transparent via-[rgba(20,30,70,0.14)] to-transparent" />
        <div className="absolute left-1/2 -translate-x-1/2 -top-3 bg-background px-3 text-[10px] font-mono uppercase tracking-[0.2em] text-muted-foreground">
          {lang === 'RU' ? 'Сценарии и контрфакты' : 'Scenarios & Counterfactuals'}
        </div>
      </div>

      <CounterfactualView lang={lang} />
    </div>
  );
};
