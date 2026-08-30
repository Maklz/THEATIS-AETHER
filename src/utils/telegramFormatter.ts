/**
 * Aether Flow · Intelligence Brief formatter.
 *
 * This is the "новый стандарт Aether" tradecraft format: every section states only
 * what is actually known, an internal heuristic score is never shown as if it were
 * arithmetic proof, and a 48h forecast is rendered only when the evidence behind it
 * clears a real bar (see `shouldForecast`). Below that bar the message says so
 * explicitly instead of printing a number.
 *
 * Replaces the old "Priority: HIGH · ID: AF-1234-H" header (a cosmetic hash with no
 * database backing — never stored or looked up anywhere) and the additive
 * point-scoring breakdown ("Категория: Кинетический удар +24", "Базовый уровень +28")
 * that looked like math but was internal rationale bookkeeping, not evidence.
 */

export type DispatchType = 'ALERT' | 'DEVELOPING EVENT' | 'ASSESSMENT' | 'POLITICAL SIGNAL' | 'NOISE';

export interface AetherDispatchInput {
  title: string;
  summary?: string;
  source?: string;
  tier?: string;
  sourceUrl?: string;
  /** Real region signal from the item, if the scraper/pipeline set one — never invented. */
  region?: string;
  /** 0-99 severity from computeThreatMetrics (server/services/scoring.ts). */
  threatScore: number;
  /** Real integer count of other corpus items independently describing the same event. */
  corroborating: number;
  confidence: 'низкая' | 'средняя' | 'высокая';
  probability: number;
  probabilityRange: [number, number];
  /** What's missing for a confident call (server/services/forecast48h.ts `gaps`). */
  gaps: string[];
  /** What would change the assessment (server/services/forecast48h.ts `watchFor`). */
  watchFor: string[];
  /** Formatted MSK timestamp of the source item itself (its own publish time). */
  sourceStamp: string;
  /** Formatted MSK timestamp of when Aether Flow is sending this dispatch. */
  dispatchStamp: string;
}

/**
 * Escapes special HTML characters to prevent Telegram HTML parse mode errors
 */
export function escapeHtml(str: string): string {
  if (!str) return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Classifies a dispatch into one label using only real, already-computed signals:
 * corroboration count and threat severity. No category/keyword guessing is used here
 * because a keyword match (e.g. "удар", "ракет") cannot itself distinguish a confirmed
 * strike from a single official's rhetoric about one — corroboration can, and does.
 *
 * Thresholds:
 *  - corroborating === 0 (nothing independently confirms this yet):
 *      threatScore < 35  -> NOISE              (low-severity, unconfirmed chatter)
 *      threatScore >= 35 -> POLITICAL SIGNAL    (an unconfirmed single-source claim —
 *                                                 exactly the "51% on pure rhetoric"
 *                                                 case this rewrite exists to stop)
 *  - corroborating >= 1 (at least one independent source):
 *      threatScore >= 70 AND corroborating >= 2 -> ALERT
 *      threatScore < 40                         -> ASSESSMENT (confirmed, not urgent)
 *      otherwise                                -> DEVELOPING EVENT
 */
export function classifyDispatchType(threatScore: number, corroborating: number): DispatchType {
  if (corroborating === 0) {
    return threatScore < 35 ? 'NOISE' : 'POLITICAL SIGNAL';
  }
  if (threatScore >= 70 && corroborating >= 2) return 'ALERT';
  if (threatScore < 40) return 'ASSESSMENT';
  return 'DEVELOPING EVENT';
}

/**
 * A forecast is only worth printing as a number once there's at least one independent
 * confirmation AND the underlying confidence is at least 'средняя'. Below that, showing
 * a percentage manufactures false precision on a story that might be a single unverified
 * claim — which is the exact failure mode this rewrite replaces.
 */
export function shouldForecast(corroborating: number, confidence: 'низкая' | 'средняя' | 'высокая'): boolean {
  return corroborating >= 1 && confidence !== 'низкая';
}

function reliabilityTier(tier?: string): string {
  return tier === 'S' || tier === 'Tier S+' ? 'A1' : tier === 'A' ? 'B2' : 'C3';
}

/**
 * Compresses a raw scraped summary down to its first 1-3 sentences (or a hard character
 * cap for text with no sentence breaks) instead of dumping the full raw text.
 */
function truncateSummary(raw: string, maxSentences = 3, maxChars = 480): string {
  const text = raw.trim();
  if (!text) return '';
  const sentences = text.match(/[^.!?]+[.!?]+(\s|$)/g);
  let out: string;
  let wasTruncated = false;
  if (sentences && sentences.length > 0) {
    out = sentences.slice(0, maxSentences).join('').trim();
    wasTruncated = sentences.length > maxSentences;
  } else {
    out = text;
  }
  if (out.length > maxChars) {
    out = out.slice(0, maxChars).trim();
    wasTruncated = true;
  }
  if (wasTruncated && !/[…]$/.test(out)) out += '…';
  return out;
}

/**
 * Builds a compact Aether Flow dispatch: a type tag, the lead summary, and the
 * SOURCE block. The earlier EVIDENCE / ASSESSMENT / UNCERTAINTY / WATCH / FORECAST
 * boilerplate and the "AETHER FLOW · INTELLIGENCE BRIEF" header + "Опубликовано"
 * footer were removed at the operator's request — the channel now carries only the
 * observed item and its provenance. Returns one HTML string ready for Telegram's
 * HTML parse mode (only <b>, <i>, <code>, <a href>, and plain \n are used).
 */
export function formatAetherDispatch(input: AetherDispatchInput): string {
  const type = classifyDispatchType(input.threatScore, input.corroborating);
  const regionTag = input.region ? ` · ${escapeHtml(input.region.toUpperCase())}` : '';

  const summaryRaw = input.summary && input.summary.trim() ? input.summary.trim() : input.title;
  const safeSummary = escapeHtml(truncateSummary(summaryRaw));

  const safeSource = escapeHtml(input.source || 'OSINT Intelligence Stream');
  const reliability = reliabilityTier(input.tier);
  const safeLink = escapeHtml(input.sourceUrl || 'https://aetherflow.io');

  return `<code>${type}${regionTag}</code>

${safeSummary}

<b>SOURCE</b>
${safeSource} · ${reliability}
${input.sourceStamp} МСК · <a href="${safeLink}">Открыть источник</a>`;
}
