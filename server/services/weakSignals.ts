import { globalNews } from '../state';

/**
 * Weak-signal detection over the project's own corpus.
 *
 * Replaces a hand-written list in CognitiveIntelligence.tsx that asserted
 * specific events nobody observed ("registration of 14 secondary domains
 * mirroring Siemens update servers", score 7.9/10). Those were fixed strings
 * with fixed scores; they never changed and corresponded to nothing.
 *
 * The real definition used here is deliberately narrow and checkable:
 *   a weak signal is a term with LOW absolute volume in the recent window
 *   that is nevertheless MORE frequent than in the preceding window.
 * Low volume is what makes it "weak"; the increase is what makes it a signal.
 *
 * What this is not: it does not know that a topic matters, only that it is
 * newly and quietly appearing. Emerging-ness is not importance, and the UI
 * must not present it as such.
 */

const WINDOW_MS = 24 * 60 * 60 * 1000;

/** Terms too common to carry meaning; kept short and language-mixed on purpose. */
const STOPWORDS = new Set([
  'после','более','также','между','около','через','из-за','стало','будет','может','этом','этой','этого','который','которые',
  'года','году','лет','день','дня','время','вчера','сегодня','вновь','всех','всего','свои','своих','было','были','есть',
  'сообщил','сообщили','заявил','заявила','заявили','говорится','отмечается','стал','стала','первый','новые','новый',
  'that','this','with','from','have','has','been','will','said','says','were','was','are','the','and','for','not','but',
  'they','their','there','than','then','into','over','after','before','about','which','while','would','could','should',
  'вопрос','страны','страна','россии','россия','сша','года','его','как','что','для','при','под','над','без','или','так',
  'new','news','report','reports','amid','says','told','year','years','day','days','week','month',
  // Second pass: these surfaced as top "signals" on a live run — high-frequency
  // filler that carries no topical meaning. Kept explicit rather than raising
  // the length threshold, which would drop real short terms like "дрон".
  'очень','человек','только','получить','сказал','сообщает','должны','можно','нужно','просто','сейчас','пока','когда',
  'потому','поэтому','однако','кроме','вместе','против','рамках','связи','числе','случае','части','конце','начале',
  'месяца','неделю','утром','вечером','ночью','ранее','позже','снова','почти','около','более','менее','самый','самые',
  'многие','несколько','другие','другой','такие','такой','этот','эти','весь','вся','всю','свою','свой','наши','ваши',
  'because','however','including','according','following','during','against','between','without','through','around',
  'people','million','billion','percent','government','minister','president','official','officials','statement',
  // Third pass on live data.
  'могут','именно','middle','который','которая','которое','будут','стали','хочет','хотят','считает','считают',
  'заявление','отношении','стороны','вопросу','данным','словам','мнению','течение','связано','каждый','любой',
  'first','last','next','other','others','among','under','where','their','there','these','those','while','since',
]);

/** Channel and outlet handles leak in as "emerging terms"; they are not topics. */
function isLikelySourceName(term: string, sourceNames: Set<string>): boolean {
  return sourceNames.has(term);
}

export interface WeakSignal {
  term: string;
  recentCount: number;
  priorCount: number;
  /** recent / max(prior, 1), capped — how sharply it is emerging */
  growth: number;
  /** 0..10, derived from growth and dampened by how much evidence there is */
  score: number;
  /** Headlines the term was found in, so the claim is auditable. */
  examples: { title: string; source: string; publishedAt: string }[];
}

function tokenize(text: string): string[] {
  return (text || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .split(/\s+/)
    .filter(w => w.length >= 5 && w.length <= 24 && !STOPWORDS.has(w) && !/^\d+$/.test(w));
}

export function computeWeakSignals(limit = 6): { signals: WeakSignal[]; corpusSize: number; recentSize: number; computedAt: string } {
  const now = Date.now();
  const items = globalNews as any[];

  // Tokenize each item exactly once and keep a per-item token Set. This is the
  // key fix: the previous version re-tokenized every item for every candidate
  // term, which is O(terms x items) and blocked the server's event loop.
  interface TItem { tokens: Set<string>; title: string; source: string; publishedAt: string; }
  const recent: TItem[] = [];
  const prior: { tokens: Set<string> }[] = [];
  const sourceNames = new Set<string>();

  for (const it of items) {
    const t = it._date || Date.parse(it.publishedAt || '') || 0;
    if (!t) continue;
    const age = now - t;
    const tokens = new Set(tokenize(`${it.title || ''} ${it.summary || ''}`));
    for (const w of tokenize(String(it.source || ''))) sourceNames.add(w);
    if (it.telegramChannel) sourceNames.add(String(it.telegramChannel).toLowerCase());
    if (age <= WINDOW_MS) recent.push({ tokens, title: it.title || '', source: it.source || '', publishedAt: it.publishedAt || '' });
    else if (age <= WINDOW_MS * 2) prior.push({ tokens });
  }

  // Count each term once per item so one verbose article cannot manufacture a trend.
  const recentCounts = new Map<string, number>();
  for (const it of recent) for (const w of it.tokens) recentCounts.set(w, (recentCounts.get(w) || 0) + 1);

  const priorCounts = new Map<string, number>();
  for (const it of prior) for (const w of it.tokens) priorCounts.set(w, (priorCounts.get(w) || 0) + 1);

  const signals: WeakSignal[] = [];
  for (const [term, recentCount] of recentCounts) {
    // "Weak" = present, but only just. Above this it is simply a running story.
    if (recentCount < 2 || recentCount > 6) continue;
    if (isLikelySourceName(term, sourceNames)) continue;

    const priorCount = priorCounts.get(term) || 0;
    if (recentCount <= priorCount) continue; // not emerging

    const growth = Math.min(8, recentCount / Math.max(priorCount, 1));
    // Two mentions from nothing is a weaker claim than five from one; scale by
    // evidence so a single coincidence cannot top the list.
    const evidence = Math.min(1, recentCount / 5);
    const score = Math.round(Math.min(10, growth * 1.2 * (0.5 + 0.5 * evidence)) * 10) / 10;

    // Membership check is O(1) against the pre-built token Set — no re-tokenize.
    const examples = recent
      .filter(it => it.tokens.has(term))
      .slice(0, 3)
      .map(it => ({ title: it.title, source: it.source, publishedAt: it.publishedAt }));

    signals.push({ term, recentCount, priorCount, growth: Math.round(growth * 10) / 10, score, examples });
  }

  signals.sort((a, b) => b.score - a.score || b.recentCount - a.recentCount);

  return {
    signals: signals.slice(0, limit),
    corpusSize: items.length,
    recentSize: recent.length,
    computedAt: new Date().toISOString(),
  };
}
