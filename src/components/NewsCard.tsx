import React, { useState } from 'react';
import {
  Languages, ExternalLink
} from 'lucide-react';
import { NewsItem } from '../types';
import { analyzeNewsItem } from '../utils/intelligence';
import { decodeHtmlEntities } from '../utils/decode';
import { translateBatchClient } from '../utils/translateApi';

const isCyrillic = (text: string) => /[а-яА-ЯёЁ]/.test(text);

interface NewsCardProps {
  item: NewsItem;
  onCardClick: () => void;
  lang?: 'RU' | 'EN';
  /** Jump the feed's category filter to this card's category (badge next to the headline). */
  onCategoryClick?: (category: string) => void;
}

/**
 * One tint + one accent per category, so a card's subject reads before its text does.
 * The earlier set sat at ~0.95 lightness across the board, which made every card look
 * the same off-white; these keep a visible hue while staying light enough for dark text.
 */
export const CATEGORY_THEME: Record<string, { bg: string; hover: string; accent: string; ring: string }> = {
  cyber:     { bg: '#F1ECFD', hover: '#E9E1FB', accent: '#6D28D9', ring: '#C4B5FD' },
  military:  { bg: '#FDECEF', hover: '#FBDDE3', accent: '#BE123C', ring: '#FDA4AF' },
  economy:   { bg: '#E8F7EF', hover: '#D7F0E2', accent: '#15803D', ring: '#86EFAC' },
  politics:  { bg: '#EAF1FD', hover: '#D9E6FB', accent: '#1D4ED8', ring: '#93C5FD' },
  tech:      { bg: '#E6F5FA', hover: '#D2ECF5', accent: '#0E7490', ring: '#7DD3FC' },
  osint:     { bg: '#FCEDF6', hover: '#F9DCEC', accent: '#A21769', ring: '#F9A8D4' },
  energy:    { bg: '#FDF3E3', hover: '#FAE8CB', accent: '#A16207', ring: '#FCD34D' },
  finance:   { bg: '#E4F5F3', hover: '#D0EDE9', accent: '#0F766E', ring: '#5EEAD4' },
  world:     { bg: '#F5F1E8', hover: '#EDE6D6', accent: '#8A6410', ring: '#E4CFA1' },
  default:   { bg: '#FFFFFF', hover: '#F7F6F3', accent: '#5F646B', ring: '#DEDAD1' },
};

export const categoryKey = (cat: string): keyof typeof CATEGORY_THEME => {
  const n = (cat || '').toLowerCase();
  if (n.includes('cyber') || n.includes('кибер')) return 'cyber';
  if (n.includes('воен') || n.includes('milit') || n.includes('war')) return 'military';
  if (n.includes('эконом') || n.includes('econ') || n.includes('торгов')) return 'economy';
  if (n.includes('политик') || n.includes('polit')) return 'politics';
  if (n.includes('техно') || n.includes('tech') || n.includes('ai') || n.includes('ии')) return 'tech';
  if (n.includes('osint') || n.includes('развед')) return 'osint';
  if (n.includes('энерг') || n.includes('energ')) return 'energy';
  if (n.includes('финанс') || n.includes('financ')) return 'finance';
  if (n.includes('мир') || n.includes('global') || n.includes('world')) return 'world';
  return 'default';
};

export const NewsCard: React.FC<NewsCardProps> = ({
  item: rawItem,
  onCardClick,
  lang = 'RU',
  onCategoryClick,
}) => {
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
  const [imageFailed, setImageFailed] = useState(false);

  // Analyze the item on-the-fly with the intelligence extractor
  const analysis = analyzeNewsItem(item);
  const theme = CATEGORY_THEME[categoryKey(analysis.category)];

  const handleTranslateToggle = async (e: React.MouseEvent) => {
    e.stopPropagation();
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
      const origTitle = item.title || '';
      const origSummary = item.summary && item.summary.trim().length > 0 && item.summary !== item.title
        ? item.summary
        : origTitle;

      const targetLang = isCyrillic(origTitle) ? 'en' : 'ru';

      const [tTitle, tSummary] = await translateBatchClient(
        [origTitle, origSummary],
        targetLang
      );

      setTranslatedTexts({
        title: tTitle || origTitle,
        summary: tSummary || origSummary,
      });
      setIsTranslated(true);
    } catch (err) {
      console.error('Translation error:', err);
    } finally {
      setIsTranslating(false);
    }
  };

  // Safe categorization translation
  const getCategoryLabel = (cat: string) => {
    if (lang === 'RU') return cat;
    const catMap: Record<string, string> = {
      'Мир': 'Global',
      'Политика': 'Politics',
      'Экономика': 'Economy',
      'Технологии': 'Tech',
      'AI': 'AI & Tech',
      'Cyber': 'Cybersecurity',
      'OSINT': 'OSINT Center',
      'Военные события': 'Military Ops',
      'Энергетика': 'Energy Secure',
      'Финансовые потоки': 'Financial Flows'
    };
    return catMap[cat] || cat;
  };

  // Telegram-style channel identity derived from the source.
  const initial = (item.source || '?').replace(/^@/, '').charAt(0).toUpperCase();
  const handle = (() => {
    const s = (item.source || '').trim();
    if (s.startsWith('@')) return s;
    const slug = s.toLowerCase().replace(/[^a-z0-9а-яё]/gi, '').slice(0, 22);
    return '@' + (slug || 'channel');
  })();

  return (
    <article
      id={`news-card-${item.key}`}
      className="glass-card rounded-2xl flex flex-col overflow-hidden relative font-sans hover:-translate-y-0.5 transition-transform duration-150"
    >
      {/* Channel header — avatar + name + handle + time + translate */}
      <div className="flex items-center gap-3 px-4 pt-4">
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onCategoryClick?.(analysis.category); }}
          style={{ backgroundColor: `${theme.accent}1F`, color: theme.accent }}
          className="w-10 h-10 rounded-full flex items-center justify-center shrink-0 font-bold text-base border border-border/60 shadow-[0_1px_2px_rgba(40,50,100,0.10)] cursor-pointer hover:brightness-95 transition-all"
          title={lang === 'RU' ? `Категория «${getCategoryLabel(analysis.category)}»` : `Category "${getCategoryLabel(analysis.category)}"`}
        >
          {initial}
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1">
            <span className="font-semibold text-foreground truncate text-[15px] leading-tight">
              {item.source}
            </span>
            <span className="text-primary shrink-0" aria-hidden>✓</span>
          </div>
          <div className="text-[11px] text-muted-foreground truncate font-mono">
            {handle} · {getCategoryLabel(analysis.category)}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[11px] text-muted-foreground font-mono whitespace-nowrap">
            {item.publishedAt}
          </span>
          <button
            onClick={handleTranslateToggle}
            disabled={isTranslating}
            className={`flex items-center gap-1.5 text-[9px] font-mono font-medium px-2 py-1 rounded border shadow-[0_1px_2px_rgba(40,50,100,0.10)] transition-all duration-150 cursor-pointer whitespace-nowrap ${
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
      </div>

      {/* Message body — title, optional image, summary */}
      <div className="px-4 pb-3 pt-2.5 flex flex-col gap-2.5">
        <h3
          onClick={onCardClick}
          className="text-[15px] sm:text-base font-semibold text-foreground hover:opacity-70 transition-opacity duration-150 leading-snug cursor-pointer tracking-tight"
        >
          {isTranslated && translatedTexts ? translatedTexts.title : item.title}
        </h3>

        {item.imageUrl && !imageFailed && (
          <img
            src={item.imageUrl}
            alt=""
            loading="lazy"
            onClick={onCardClick}
            onError={() => setImageFailed(true)}
            className="news-img w-full max-h-64 object-cover rounded-xl border border-border cursor-pointer"
          />
        )}

        {item.summary && item.summary.trim().length > 0 && item.summary !== item.title && (
          <p
            onClick={onCardClick}
            className="text-[13px] leading-relaxed text-foreground/90 whitespace-pre-wrap cursor-pointer"
          >
            {isTranslated && translatedTexts ? translatedTexts.summary : item.summary}
          </p>
        )}
      </div>

      {/* Footer — country, tier, open original */}
      <div className="px-4 pb-3.5 pt-2.5 border-t border-border/70 flex items-center gap-3 text-[11px] text-muted-foreground font-mono uppercase tracking-wide">
        <span className="bg-panel-alt/60 border border-border text-foreground px-1.5 py-0.5 rounded">
          {analysis.country.toUpperCase()}
        </span>
        <span className="bg-panel-alt/60 border border-border text-foreground px-1.5 py-0.5 rounded">
          T-{item.tier}
        </span>
        <a
          href={item.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="ml-auto flex items-center gap-1 text-foreground bg-primary/10 border border-primary/30 hover:bg-primary/20 px-2 py-0.5 rounded transition-all cursor-pointer"
        >
          <span>Открыть</span>
          <ExternalLink className="w-3 h-3 shrink-0" />
        </a>
      </div>
    </article>
  );
};
