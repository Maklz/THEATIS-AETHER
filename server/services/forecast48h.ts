import { NewsItem } from '../../src/types';
import { forecastTrajectory, ThreatMetrics } from './scoring';

/**
 * 48-hour outlook attached to every dispatch.
 *
 * Built on the project's own scoring engine plus the discipline RFC-021 asks for:
 *   - probability and confidence are reported separately, never merged (§4)
 *   - the estimate carries a range, not a single fake-precise number (§11)
 *   - the drivers behind it are named (§12)
 *   - what is missing is stated out loud (§13)
 *   - what would change the call is stated (§17)
 *   - a forecast is never presented as fact, and uncertainty is never hidden (§18)
 *
 * It deliberately replaces the previous "predictions" broadcast, whose percentages
 * (89 %, 84 %, 70 %…) were literal constants selected by keyword presence.
 *
 * Presentation (headline/text strings, and whether the forecast is shown at all) now
 * lives in src/utils/telegramFormatter.ts — this module only computes the real
 * underlying numbers and leaves the caller to decide whether they clear the bar for
 * being shown (see `shouldForecast` in telegramFormatter.ts).
 */

export interface Forecast48h {
  probability: number;
  probabilityRange: [number, number];
  confidence: 'низкая' | 'средняя' | 'высокая';
  /** Top rationale entries from the underlying threat score. Real, but no longer
   *  rendered directly in the Telegram dispatch — kept for callers that want the
   *  raw breakdown (e.g. debugging, future non-Telegram surfaces). */
  drivers: { label: string; value: number }[];
  gaps: string[];
  watchFor: string[];
}

const CATEGORY_WATCH: { match: string[]; watch: string[] }[] = [
  {
    match: ['кибер', 'cyber', 'хакер', 'взлом', 'apt', 'ransomware', 'malware', 'cve'],
    watch: [
      'публикация индикаторов компрометации профильными вендорами',
      'официальное подтверждение или опровержение со стороны оператора инфраструктуры',
      'появление патча либо advisory от CISA / NCSC',
    ],
  },
  {
    match: ['удар', 'ракет', 'военн', 'наступл', 'missile', 'strike', 'offensive', 'дрон', 'бпла'],
    watch: [
      'подтверждение из второго независимого источника с геолокацией',
      'официальные заявления сторон в ближайшие 12 часов',
      'изменение режима воздушного пространства или судоходства в районе',
    ],
  },
  {
    match: ['нефть', 'газ', 'энерг', 'oil', 'gas', 'pipeline', 'опек', 'нпз', 'трубопровод'],
    watch: [
      'реакция спотовых котировок в течение суток',
      'заявления операторов трубопроводных систем о режиме прокачки',
      'данные о загрузке хранилищ и перенаправлении поставок',
    ],
  },
  {
    match: ['санкц', 'банк', 'валют', 'sanction', 'swift', 'инфляц', 'рынок', 'бирж'],
    watch: [
      'официальная публикация санкционного пакета либо его отзыв',
      'реакция валютного курса и доходностей в течение торговой сессии',
      'комментарии регулятора или центрального банка',
    ],
  },
];

const GENERIC_WATCH = [
  'подтверждение события вторым независимым источником',
  'официальная реакция вовлечённых сторон',
  'появление первичных документов или съёмки с места',
];

function pickWatch(text: string): string[] {
  const t = text.toLowerCase();
  const hit = CATEGORY_WATCH.find(c => c.match.some(m => t.includes(m)));
  return hit ? hit.watch : GENERIC_WATCH;
}

/**
 * @param m Threat metrics already computed by the caller (server/services/telegram.ts
 *   computes this once via computeThreatMetrics for the dispatch's severity/corroboration
 *   numbers too — passing it in avoids scoring the same item against the same corpus
 *   sample twice).
 */
export function build48hForecast(item: NewsItem, corpus: NewsItem[], m: ThreatMetrics): Forecast48h {
  // trajectory needs items spanning both 6h windows; corpus is newest-first so a
  // plain slice would only ever contain the current window
  const twelveHours = Date.now() - 12 * 3600_000;
  const inWindow = corpus.filter(n => {
    const t = (n as any)._date || new Date(n.publishedAt || 0).getTime();
    return t > twelveHours;
  });
  const stride = Math.max(1, Math.ceil(inWindow.length / 80));
  const fc = forecastTrajectory(inWindow.filter((_, i) => i % stride === 0).slice(0, 80));

  // Base probability is the item's own corroborated likelihood; the background
  // trajectory nudges it, and the nudge is capped so a noisy background cannot
  // dominate the individual assessment.
  const trend = fc.direction === 'escalating' ? 1 : fc.direction === 'de-escalating' ? -1 : 0;
  const nudge = trend * Math.min(12, Math.abs(fc.severityDelta) * 0.15);
  const probability = Math.max(5, Math.min(95, Math.round(m.probability + nudge)));

  // Width comes from how much we actually know: weak corroboration and a small
  // sample widen the band. This is a stated heuristic, not a statistical interval.
  const half = Math.round(
    Math.max(6, Math.min(28, (100 - m.confidence) * 0.25 + (fc.reliability === 'low' ? 8 : fc.reliability === 'medium' ? 4 : 0)))
  );
  const probabilityRange: [number, number] = [
    Math.max(0, probability - half),
    Math.min(100, probability + half),
  ];

  const confidence: Forecast48h['confidence'] =
    m.confidence >= 70 && fc.reliability === 'high' ? 'высокая'
      : m.confidence >= 45 ? 'средняя' : 'низкая';

  const drivers = (m.rationale || [])
    .filter(r => r.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, 3);

  const gaps: string[] = [];
  if (m.confidence < 55) gaps.push('слабое перекрёстное подтверждение — событие пока опирается на узкий круг источников');
  if (fc.direction === 'insufficient-data') gaps.push('выборки за последние 12 часов не хватает для вывода о фоновом тренде');
  if (fc.reliability === 'low') gaps.push(`низкая достоверность фона (выборка ${fc.sampleSize} событий)`);
  if (!item.region) gaps.push('географическая привязка не определена автоматически');

  const watchFor = pickWatch(`${item.title} ${item.summary || ''}`);

  return { probability, probabilityRange, confidence, drivers, gaps, watchFor };
}
