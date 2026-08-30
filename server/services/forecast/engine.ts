import { NewsItem } from '../../../src/types';
import { assessItem, Assessment } from './assessment';
import { forecastDb, ForecastRecord, ForecastRevisionRecord } from '../../db/forecastdb';

/**
 * Orchestrates §9 (Forecast Revision): find the active forecast for an item,
 * decide whether new evidence actually changes anything, and either create a
 * fresh forecast or apply a revision that preserves the previous value.
 *
 * Recalculation trigger: this runs when the item's forecast is fetched (see
 * GET /api/forecast in server.ts), the same "recompute on request, bounded
 * corpus sample" convention /api/item-metrics already uses. A background
 * scheduler that re-scores active forecasts as new corpus items arrive
 * without waiting for a fetch is explicitly out of scope here — that is
 * Phase 6 (§24, "Automatic Recalculation") in the agreed phase plan, built on
 * top of this engine rather than duplicating it.
 */

// Revisions are only written when the number actually moved and enough time
// has passed since the last one — otherwise every poll while corroboration is
// flapping by a point would spam the history with noise no analyst asked for.
const MIN_PROBABILITY_DELTA_FOR_REVISION = 3;
const MIN_MS_BETWEEN_REVISIONS = 5 * 60 * 1000;

export interface ForecastResult {
  forecast: ForecastRecord;
  revision: ForecastRevisionRecord | null;
  assessment: Assessment;
}

function buildRevisionReason(prev: ForecastRecord, a: Assessment): string {
  const parts: string[] = [];
  if (a.independentSourceCount !== prev.independentSourceCount) {
    parts.push(
      a.independentSourceCount > prev.independentSourceCount
        ? `Появилось независимое подтверждение (было ${prev.independentSourceCount}, стало ${a.independentSourceCount})`
        : `Независимое подтверждение сократилось (было ${prev.independentSourceCount}, стало ${a.independentSourceCount})`
    );
  }
  if (a.confidenceScore !== prev.confidenceScore) {
    parts.push(`Индекс уверенности изменился: ${prev.confidenceScore ?? 'N/A'} → ${a.confidenceScore ?? 'N/A'}`);
  }
  return parts.length > 0 ? parts.join('; ') : 'Пересчёт по новым данным корпуса';
}

/**
 * Gets (or creates) the forecast for an item, applying a revision if the
 * re-assessment materially differs from what is stored.
 */
export function getOrUpdateForecast(item: NewsItem, corpusSample: NewsItem[]): ForecastResult {
  const existing = forecastDb.findActiveByItemKey(item.key);

  // Historical-baseline lookup needs a category, but category detection lives
  // inside assessItem. Reuse the previous forecast's category if one exists
  // (it will not have changed for the same item); on a first-ever assessment
  // there is nothing to look up yet, which is fine — getCategoryBaseRate
  // returns null until Phase 7's outcome tracking has resolved forecasts to
  // learn from, so this is currently a no-op that is ready for when it isn't.
  const baseRate = existing?.targetCategory ? forecastDb.getCategoryBaseRate(existing.targetCategory) : null;
  const assessment = assessItem(item, corpusSample, baseRate);

  if (!existing) {
    const created = forecastDb.create(item.key, assessment);
    return { forecast: created, revision: null, assessment };
  }

  const expired = forecastDb.expireIfDue(existing);
  const delta = Math.abs(assessment.probability - expired.probability);
  const timeSinceUpdate = Date.now() - new Date(expired.updatedAt).getTime();

  if (delta >= MIN_PROBABILITY_DELTA_FOR_REVISION && timeSinceUpdate >= MIN_MS_BETWEEN_REVISIONS) {
    const reason = buildRevisionReason(expired, assessment);
    const { forecast, revision } = forecastDb.applyRevision(expired, assessment, reason);
    return { forecast, revision, assessment };
  }

  return { forecast: expired, revision: null, assessment };
}

export function getForecastHistory(forecastId: string) {
  return forecastDb.listRevisions(forecastId);
}
