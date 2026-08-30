import React, { useState, useEffect } from 'react';
import {
  Globe, Users, Landmark, ExternalLink, Languages, FileText, ShieldAlert,
} from 'lucide-react';
import { NewsItem } from '../types';
import { analyzeNewsItem } from '../utils/intelligence';
import { decodeHtmlEntities } from '../utils/decode';
import { Modal } from './ui';
import { translateBatchClient } from '../utils/translateApi';
import { CATEGORY_THEME, categoryKey } from './NewsCard';
import { generateStrategicDossier, DEFAULT_WEIGHTS } from '../core/intelligence/engine';
import { authFetch } from '../utils/api';
import { StrategicIntelligenceDossier } from '../core/intelligence/types';

const DossierMetric: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="bg-panel/60 border border-border rounded px-2.5 py-2 flex flex-col gap-0.5">
    <span className="text-[9px] font-mono uppercase tracking-widest text-muted-foreground">{label}</span>
    <span className="text-[13px] font-semibold text-foreground">{value}</span>
  </div>
);

interface NewsDetailModalProps {
  item: NewsItem;
  onClose: () => void;
}

export const NewsDetailModal: React.FC<NewsDetailModalProps> = ({ item: rawItem, onClose }) => {
  const stripHtml = (text: string) => {
    if (!text) return '';
    return text.replace(/<[^>]*>/g, '');
  };

  const item = {
    ...rawItem,
    title: stripHtml(decodeHtmlEntities(rawItem.title)),
    summary: stripHtml(decodeHtmlEntities(rawItem.summary)),
  };
  const [isTranslated, setIsTranslated] = useState(false);
  const [isTranslating, setIsTranslating] = useState(false);
  const [translatedTexts, setTranslatedTexts] = useState<{ title: string; summary: string } | null>(null);

  const handleTranslateToggle = async () => {
    if (isTranslated) {
      setIsTranslated(false);
      return;
    }
    if (translatedTexts) {
      setIsTranslated(true);
      return;
    }
    setIsTranslating(true);
    try {
      const isTitleRu = /[а-яА-ЯёЁ]/.test(item.title);
      const targetLang = isTitleRu ? 'en' : 'ru';
      const [tTitle, tSummary] = await translateBatchClient(
        [item.title, item.summary],
        targetLang
      );
      setTranslatedTexts({ title: tTitle || item.title, summary: tSummary || item.summary });
      setIsTranslated(true);
    } catch (e) {
      console.error('Translate error:', e);
    } finally {
      setIsTranslating(false);
    }
  };

  const analysis = analyzeNewsItem(item);
  const theme = CATEGORY_THEME[categoryKey(analysis.category)];

  // Real strategic dossier: metrics come from /api/item-metrics (computeThreatMetrics
  // over the live corpus on the server). Falls back to the no-metrics path only if the
  // lookup fails — never to fabricated numbers.
  const [dossier, setDossier] = useState<StrategicIntelligenceDossier | null>(null);
  const [metricsLoading, setMetricsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setMetricsLoading(true);
    setDossier(null);
    authFetch(`/api/item-metrics?key=${encodeURIComponent(item.key)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((m: any) => {
        if (cancelled) return;
        setDossier(
          generateStrategicDossier(item, DEFAULT_WEIGHTS, [], {
            threatScore: m.threatScore,
            cascadeEffect: m.cascadeEffect,
            scaleScore: m.scaleScore,
            confidence: m.confidence,
            corroboratingCount: m.corroboratingCount,
          })
        );
      })
      .catch(() => {
        if (!cancelled) setDossier(generateStrategicDossier(item));
      })
      .finally(() => {
        if (!cancelled) setMetricsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [item.key]);

  const initial = (item.source || '?').replace(/^@/, '').charAt(0).toUpperCase();
  const handle = (() => {
    const s = (item.source || '').trim();
    if (s.startsWith('@')) return s;
    const slug = s.toLowerCase().replace(/[^a-z0-9а-яё]/gi, '').slice(0, 22);
    return '@' + (slug || 'channel');
  })();

  const entityGroups: { label: string; icon: React.ComponentType<{ className?: string }>; values: string[] }[] = [
    { label: 'Люди / Персоны', icon: Users, values: analysis.entities.people },
    { label: 'Организации', icon: Landmark, values: analysis.entities.organizations },
    { label: 'Государства / Локации', icon: Globe, values: analysis.entities.countries },
    { label: 'Технические индикаторы (IOC)', icon: FileText, values: analysis.entities.technical },
  ];

  return (
    <Modal
      isOpen={true}
      onClose={onClose}
      maxWidth="max-w-[1000px]"
      title={
        <div className="flex items-center gap-3 min-w-0">
          <div
            style={{ backgroundColor: `${theme.accent}1F`, color: theme.accent }}
            className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 font-bold text-sm border border-border/60 shadow-[0_1px_2px_rgba(40,50,100,0.10)]"
          >
            {initial}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1">
              <span className="font-semibold text-foreground truncate text-[14px] leading-tight">{item.source}</span>
              <span className="text-primary shrink-0" aria-hidden>✓</span>
            </div>
            <div className="text-[10px] text-muted-foreground truncate font-mono">
              {handle} · {analysis.category} · {item.publishedAt}
            </div>
          </div>
          <button
            onClick={handleTranslateToggle}
            disabled={isTranslating}
            className={`flex items-center gap-1.5 text-[9px] font-mono font-medium px-2 py-0.5 rounded border shadow-[0_1px_2px_rgba(40,50,100,0.10)] transition-all duration-150 cursor-pointer whitespace-nowrap shrink-0 ${
              isTranslated
                ? 'bg-primary/10 text-foreground border-primary/30 font-semibold'
                : 'bg-card border-border text-muted-foreground hover:text-foreground hover:border-foreground/30'
            }`}
            title={isTranslated ? 'Показать оригинал' : 'Перевести (EN ⇄ RU)'}
          >
            {isTranslating ? (
              <span className="inline-block w-3 h-3 border-2 border-t-transparent border-foreground rounded-full animate-spin" />
            ) : (
              <Languages className="w-3.5 h-3.5" />
            )}
            <span>{isTranslated ? 'ORIG' : 'TRANS'}</span>
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-5 font-sans">
        {/* Headline */}
        <h1 className="text-lg sm:text-xl font-semibold text-foreground leading-snug tracking-tight">
          {isTranslated && translatedTexts ? translatedTexts.title : item.title}
        </h1>

        {/* 3. Source summary */}
        {item.summary && item.summary.trim().length > 0 && item.summary !== item.title && (
          <div className="bg-panel/60 text-foreground border border-border rounded-lg p-4 relative overflow-hidden shadow-[0_1px_2px_rgba(40,50,100,0.10)]">
            <div className="relative z-10 text-base leading-relaxed text-foreground/90 whitespace-pre-wrap">
              {isTranslated && translatedTexts ? translatedTexts.summary : item.summary}
            </div>
          </div>
        )}

        {/* 4. Extracted entities — cards in the same style as the rest of the UI */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {entityGroups.map(({ label, icon: Icon, values }) => (
            <div key={label} className="bg-card border border-border rounded-xl shadow-none p-4 flex flex-col gap-3">
              <div className="text-[10px] font-mono font-medium text-muted-foreground uppercase tracking-widest flex items-center gap-1.5 border-b border-border pb-2">
                <Icon className="w-3.5 h-3.5 shrink-0" />
                {label}
              </div>
              {values.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {values.map((v) => (
                    <span
                      key={v}
                      className="bg-panel-alt/60 border border-border text-foreground px-2 py-1 rounded text-[10px] font-mono uppercase tracking-wide shadow-[0_1px_2px_rgba(40,50,100,0.10)]"
                    >
                      {v.toUpperCase()}
                    </span>
                  ))}
                </div>
              ) : (
                <span className="text-[10px] font-mono text-muted-foreground uppercase tracking-wide">НЕТ ДАННЫХ</span>
              )}
            </div>
          ))}
        </div>

        {/* Strategic Intelligence Dossier — real, derived from /api/item-metrics */}
        <div className="bg-card border border-border rounded-xl shadow-none p-4 flex flex-col gap-4">
          <div className="text-[10px] font-mono font-medium text-muted-foreground uppercase tracking-widest flex items-center gap-1.5 border-b border-border pb-2">
            <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
            Стратегическое досье
            {dossier && (
              <span className="ml-auto text-foreground font-semibold normal-case tracking-normal">
                P {dossier.probability.currentProbability}%
              </span>
            )}
          </div>

          {metricsLoading && !dossier && (
            <div className="text-[11px] font-mono text-muted-foreground uppercase tracking-wide">
              Загрузка метрик из корпуса…
            </div>
          )}

          {dossier && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <DossierMetric label="Вероятность" value={`${dossier.probability.currentProbability}%`} />
                <DossierMetric label="Достоверность" value={`${dossier.probability.confidence}%`} />
                <DossierMetric label="Качество док-в" value={`${dossier.probability.evidenceQuality}%`} />
                <DossierMetric
                  label="Тренд"
                  value={
                    dossier.probability.likelihoodTrend === 'RISING'
                      ? 'РОСТ'
                      : dossier.probability.likelihoodTrend === 'FALLING'
                        ? 'СПАД'
                        : 'СТАБ'
                  }
                />
              </div>

              <div className="flex flex-col gap-2">
                <div className="text-[10px] font-mono text-muted-foreground uppercase tracking-widest">
                  Индикаторы раннего предупреждения
                </div>
                <div className="flex flex-col gap-1.5">
                  {dossier.indicators.map((ind) => (
                    <div
                      key={ind.id}
                      className="flex items-center justify-between bg-panel/60 border border-border rounded px-2.5 py-1.5"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${ind.isTriggered ? 'bg-red-500' : 'bg-muted-foreground/40'}`}
                        />
                        <span className="text-[11px] text-foreground truncate">{ind.name}</span>
                      </div>
                      <span className="text-[10px] font-mono text-muted-foreground shrink-0 ml-2">
                        {ind.isTriggered ? `+${ind.probabilityImpactPercent}%` : '—'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <div className="text-[10px] font-mono text-muted-foreground uppercase tracking-widest">
                  Объяснимый ИИ
                </div>
                <ul className="flex flex-col gap-1">
                  {dossier.explainableAI.reasons.map((r, i) => (
                    <li key={i} className="text-[11px] text-foreground/90 leading-snug">
                      • {r}
                    </li>
                  ))}
                </ul>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-1">
                  <div className="bg-panel/40 border border-border rounded p-2">
                    <div className="text-[9px] font-mono uppercase tracking-widest text-green-600/80 mb-1">
                      Повышают вероятность
                    </div>
                    {dossier.explainableAI.whatRaises.map((w, i) => (
                      <div key={i} className="text-[10px] text-foreground/90 leading-snug">
                        ↑ {w}
                      </div>
                    ))}
                  </div>
                  <div className="bg-panel/40 border border-border rounded p-2">
                    <div className="text-[9px] font-mono uppercase tracking-widest text-amber-600/80 mb-1">
                      Снижают вероятность
                    </div>
                    {dossier.explainableAI.whatLowers.map((w, i) => (
                      <div key={i} className="text-[10px] text-foreground/90 leading-snug">
                        ↓ {w}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        {/* 5. Footer — original source link */}
        <div className="border-t border-border pt-4 flex items-center justify-end font-mono text-[11px] text-muted-foreground uppercase tracking-wide">
          <a
            href={item.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 text-foreground bg-primary/10 border border-primary/30 hover:bg-primary/20 px-2.5 py-1 rounded transition-all cursor-pointer shadow-[0_1px_2px_rgba(40,50,100,0.10)]"
          >
            <span>Оригинальная ссылка</span>
            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
          </a>
        </div>
      </div>
    </Modal>
  );
};
