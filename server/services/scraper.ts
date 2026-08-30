import fetch from 'node-fetch';
import { NewsItem, SingleStatus } from '../../src/types';
import {
  proxyAgent,
  NITTER_INSTANCES,
  RssSource,
  RSS_SOURCES,
  TECH_RSS_SOURCES,
  REDDIT_SUBS,
  TWITTER_BEARER_TOKEN,
} from '../config';
import {
  targetChannels,
  addNewsItems,
  cleanOldNews,
  systemStatus,
  globalNews,
} from '../state';
import { translateBatch } from './translation';
import { classifyRegion, classifyCriteria } from './analysis';
import { recordSourceHealth, rssSourceId, telegramSourceId } from '../sources/registry';
import {
  threatFoxCollector,
  malwareBazaarCollector,
  otxCollector,
  urlscanCollector,
} from './collectors/ThreatIntelCollectors';

const GEO_KEYWORDS = [
  'war', 'conflict', 'nato', 'sanction', 'militar', 'geopolit', 'diplomat', 'invasion', 'treaty',
  'security', 'nuclear', 'alliance', 'missile', 'troops', 'defense', 'defence', 'ukraine', 'russia',
  'china', 'taiwan', 'iran', 'israel', 'hamas', 'hezbollah', 'peninsula', 'coup', 'ceasefire',
  'sovereignty', 'territory', 'border', 'election', 'regime', 'government', 'intelligence',
  'espionage', 'weapon', 'navy', 'army', 'air force', 'pentagon', 'kremlin', 'white house',
  'state department', 'foreign', 'minister', 'president', 'prime minister', 'general',
  'battalion', 'brigade', 'offensive', 'occupation', 'liberation', 'peace', 'summit', 'un ',
  'united nations', 'eu ', 'european union', 'g7', 'g20', 'cia', 'fbi', 'mi6', 'mossad',
  'proxy', 'insurgency', 'rebel', 'civil war', 'embargo', 'blockade', 'strike', 'attack',
  'explosion', 'bomb', 'drone', 'satellite', 'hypersonic', 'aircraft carrier',
  'disinformation', 'propaganda', 'hybrid war', 'economic war', 'energy weapon',
  'pipeline', 'sanctions', 'oil', 'gas', 'lng', 'opec', 'reserve currency', 'swift',
  'middle east', 'africa', 'indo-pacific', 'arctic', 'south china sea',
  'политик', 'войн', 'санкци', 'военн', 'нато', 'геополит', 'дипломат', 'армия',
  'ядерн', 'ракет', 'граница', 'оккупац', 'наступлени', 'суверен',
];

export function stripEmoji(str: string): string {
  if (!str) return '';
  return str
    .replace(/[\u{1F000}-\u{1FFFF}]/gu, '')
    .replace(/[\u{2600}-\u{27BF}]/gu, '')
    .replace(/[\u{FE00}-\u{FE0F}]/gu, '')
    .replace(/[\u{1F900}-\u{1F9FF}]/gu, '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\u00a0/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function decodeHtmlEntities(str: string): string {
  if (!str) return '';
  return str
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&#x2F;/gi, '/')
    .replace(/&rsquo;/gi, "'")
    .replace(/&lsquo;/gi, "'")
    .replace(/&ldquo;/gi, '"')
    .replace(/&rdquo;/gi, '"')
    .replace(/&#036;/gi, '$')
    .replace(/&#36;/gi, '$')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

export function formatDate(d: Date | null): string {
  if (!d || isNaN(d.getTime())) return '';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}.${mm}.${yy} в ${hh}:${min}`;
}

export function isGeopolitical(text: string): boolean {
  if (!text) return false;
  const lower = text.toLowerCase();
  return GEO_KEYWORDS.some(kw => lower.includes(kw));
}

const UA_POOL = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_4) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
  'Mozilla/5.0 (X11; Linux x86_64; rv:125.0) Gecko/20100101 Firefox/125.0',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36 Edg/123.0.0.0',
];

function randomUA(): string {
  return UA_POOL[Math.floor(Math.random() * UA_POOL.length)];
}

async function safeFetch(url: string, opts: any = {}): Promise<any> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    const fetchOptions: any = {
      signal: controller.signal,
      headers: {
        'User-Agent': randomUA(),
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
        'Cache-Control': 'no-cache',
        ...opts.headers,
      },
      ...opts,
    };
    if (proxyAgent) {
      fetchOptions.agent = proxyAgent;
    }
    const res = await fetch(url, fetchOptions);
    clearTimeout(timeout);
    return res;
  } catch (e) {
    return null;
  }
}

function isValidImageUrl(url: string): boolean {
  return /^https?:\/\//i.test(url.trim());
}

function extractAttr(tag: string, attr: string): string {
  const m =
    tag.match(new RegExp(`${attr}\\s*=\\s*"([^"]*)"`, 'i')) ||
    tag.match(new RegExp(`${attr}\\s*=\\s*'([^']*)'`, 'i'));
  return m ? m[1] : '';
}

const IMAGE_EXT_RE = /\.(jpe?g|png|gif|webp|avif|bmp|svg)(?:\?|#|$)/i;

function extractTelegramImage(bc: string): string | undefined {
  const m = bc.match(
    /tgme_widget_message_(?:photo_wrap|video_thumb)[^>]*style="[^"]*background-image:url\('([^']+)'\)/i
  );
  if (!m) return undefined;
  const url = decodeHtmlEntities(m[1]).trim();
  return isValidImageUrl(url) ? url : undefined;
}

function extractRssImage(block: string, extraHtml: string): string | undefined {
  // 1. <enclosure url="..." type="image/...">
  const enclosureTags = block.match(/<enclosure\b[^>]*>/gi) || [];
  for (const tag of enclosureTags) {
    const url = extractAttr(tag, 'url');
    const type = extractAttr(tag, 'type');
    if (!url || !isValidImageUrl(url)) continue;
    if (type ? /^image\//i.test(type) : IMAGE_EXT_RE.test(url)) {
      return url;
    }
  }

  // 2. <media:content url="..." medium="image"> or type="image/...">
  const mediaContentTags = block.match(/<media:content\b[^>]*>/gi) || [];
  for (const tag of mediaContentTags) {
    const url = extractAttr(tag, 'url');
    const medium = extractAttr(tag, 'medium');
    const type = extractAttr(tag, 'type');
    if (!url || !isValidImageUrl(url)) continue;
    if (medium.toLowerCase() === 'image' || /^image\//i.test(type) || (!medium && !type && IMAGE_EXT_RE.test(url))) {
      return url;
    }
  }

  // 3. <media:thumbnail url="...">
  const thumbTag = (block.match(/<media:thumbnail\b[^>]*>/i) || [])[0];
  if (thumbTag) {
    const url = extractAttr(thumbTag, 'url');
    if (url && isValidImageUrl(url)) return url;
  }

  // 4. First <img src="..."> inside description / content:encoded HTML
  const imgMatch = extraHtml.match(/<img\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/i);
  if (imgMatch && isValidImageUrl(imgMatch[1])) {
    return imgMatch[1];
  }

  return undefined;
}

export async function parseSingleTelegram(channelName: string): Promise<NewsItem[]> {
  try {
    const res = await safeFetch(`https://t.me/s/${channelName}?nocache=${Date.now()}`);
    if (!res || res.status !== 200) return [];
    const html = await res.text();
    const messages: NewsItem[] = [];
    const itemBlocks = html.matchAll(/<div class="tgme_widget_message_wrap[^>]*>([\s\S]*?)<\/div>\s*<\/div>\s*<\/div>/g);

    for (const block of itemBlocks) {
      const bc = block[1];
      const textMatch = bc.match(/<div class="tgme_widget_message_text[^>]*>([\s\S]*?)<\/div>/);
      const timeMatch = bc.match(/<time[^>]+datetime="([^"]+)"/);
      if (!textMatch) continue;

      let raw = textMatch[1].replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '');
      let text = stripEmoji(raw);
      if (text.length < 40) continue;
      if (!isGeopolitical(text)) continue;

      const d = timeMatch ? new Date(timeMatch[1]) : null;
      const imageUrl = extractTelegramImage(bc);
      const msg: NewsItem = {
        key: `tg_${channelName}_${text.substring(0, 50)}`,
        title: stripEmoji(text.substring(0, 90)) + (text.length > 90 ? '...' : ''),
        summary: text,
        source: `@${channelName}`,
        sourceUrl: `https://t.me/${channelName}`,
        tier: 'Telegram channels',
        publishedAt: formatDate(d),
        isTelegram: true,
        telegramChannel: channelName.toLowerCase(),
        _date: d ? d.getTime() : 0,
      };
      if (imageUrl) msg.imageUrl = imageUrl;
      messages.push(msg);
    }
    return messages.reverse();
  } catch (e) {
    return [];
  }
}

/** Stable, URL-based identity so the same article fetched from a site's main feed
 *  AND its sub-feed (e.g. Wired + Wired/most-recent, TechCrunch + /ai) collapses
 *  to one key instead of duplicating. Falls back to a title hash when no link. */
function normalizeLink(link: string): string {
  try {
    const u = new URL(link);
    return (u.host + u.pathname).toLowerCase().replace(/\/+$/, '');
  } catch {
    return '';
  }
}
function stableKey(seed: string): string {
  let h = 5381;
  for (let i = 0; i < seed.length; i++) h = ((h << 5) + h + seed.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

export function parseRssXml(
  xml: string,
  sourceName: string,
  sourceUrl: string,
  tier: string,
  applyGeoFilter = true,
  category?: string,
): NewsItem[] {
  const items: NewsItem[] = [];
  const blocks = xml.match(/<item>([\s\S]*?)<\/item>/g) || [];

  for (const block of blocks) {
    const title = (block.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/) || [])[1] || '';
    const link = (block.match(/<link>([\s\S]*?)<\/link>/) || [])[1] || '';
    const desc = (block.match(/<description>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/description>/) || [])[1] || '';
    const pubDate = (block.match(/<pubDate>([\s\S]*?)<\/pubDate>/) || [])[1] || '';
    const contentEncoded = (block.match(/<content:encoded>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/content:encoded>/) || [])[1] || '';

    const cleanTitle = stripEmoji(decodeHtmlEntities(title).replace(/<[^>]*>/g, '').trim());
    const cleanDesc = stripEmoji(decodeHtmlEntities(desc).replace(/<[^>]*>/g, '').trim());
    if (!cleanTitle || cleanTitle.length < 10) continue;

    const combined = cleanTitle + ' ' + cleanDesc;
    if (applyGeoFilter && !isGeopolitical(combined)) continue;

    const d = pubDate ? new Date(pubDate) : null;
    const imageUrl = extractRssImage(block, desc + '\n' + contentEncoded);
    const item: NewsItem = {
      key: `rss_${stableKey(normalizeLink(link) || 'title:' + cleanTitle.toLowerCase())}`,
      title: cleanTitle,
      summary: cleanDesc || cleanTitle,
      source: sourceName,
      sourceUrl: link || sourceUrl,
      tier,
      publishedAt: formatDate(d),
      isTelegram: false,
      _date: d ? d.getTime() : 0,
    };
    if (category) item.category = category;
    if (imageUrl) item.imageUrl = imageUrl;
    items.push(item);
  }
  return items;
}

const twitterUserIdCache: Record<string, string> = {};

export async function fetchTweetsFromOfficialApi(username: string): Promise<NewsItem[]> {
  if (!TWITTER_BEARER_TOKEN) {
    return [];
  }

  const cleanUsername = username.startsWith('@') ? username.substring(1) : username;
  try {
    let userId = twitterUserIdCache[cleanUsername];
    if (!userId) {
      console.log(`[Twitter API] Looking up user ID for username: ${cleanUsername}`);
      const userRes = await safeFetch(`https://api.twitter.com/2/users/by/username/${cleanUsername}`, {
        headers: {
          'Authorization': `Bearer ${TWITTER_BEARER_TOKEN}`,
          'Accept': 'application/json'
        }
      });
      if (userRes && userRes.status === 200) {
        const userData = await userRes.json();
        userId = userData?.data?.id;
        if (userId) {
          twitterUserIdCache[cleanUsername] = userId;
        }
      }
    }

    if (!userId) {
      console.warn(`[Twitter API] Could not resolve user ID for: ${cleanUsername}`);
      return [];
    }

    console.log(`[Twitter API] Fetching tweets for user ID ${userId} (${cleanUsername})`);
    const tweetsRes = await safeFetch(`https://api.twitter.com/2/users/${userId}/tweets?tweet.fields=created_at,text,attachments&expansions=attachments.media_keys&media.fields=url,preview_image_url&max_results=10`, {
      headers: {
        'Authorization': `Bearer ${TWITTER_BEARER_TOKEN}`,
        'Accept': 'application/json'
      }
    });

    if (!tweetsRes || tweetsRes.status !== 200) {
      console.error(`[Twitter API] Error fetching tweets for ${cleanUsername}: status ${tweetsRes?.status}`);
      return [];
    }

    const tweetsData = await tweetsRes.json();
    const tweets = tweetsData?.data || [];
    const mediaByKey: Record<string, any> = {};
    for (const m of tweetsData?.includes?.media || []) {
      if (m?.media_key) mediaByKey[m.media_key] = m;
    }
    const items: NewsItem[] = [];

    for (const tweet of tweets) {
      const text = tweet.text || '';
      const cleanText = stripEmoji(text);
      if (!cleanText) continue;

      // Make a clean title out of the tweet
      const firstLine = cleanText.split('\n')[0] || '';
      const cleanTitle = firstLine.length > 80 ? firstLine.substring(0, 80) + '...' : firstLine;
      const d = tweet.created_at ? new Date(tweet.created_at) : new Date();

      let imageUrl: string | undefined;
      const mediaKeys: string[] = tweet.attachments?.media_keys || [];
      for (const mk of mediaKeys) {
        const media = mediaByKey[mk];
        const url = media?.url || media?.preview_image_url;
        if (url && isValidImageUrl(url)) {
          imageUrl = url;
          break;
        }
      }

      const item: NewsItem = {
        key: `twitter_${cleanUsername}_${tweet.id}`,
        title: cleanTitle,
        summary: cleanText,
        source: `@${cleanUsername}`,
        sourceUrl: `https://x.com/${cleanUsername}/status/${tweet.id}`,
        tier: 'X',
        publishedAt: formatDate(d),
        isTelegram: false,
        _date: d.getTime(),
      };
      if (imageUrl) item.imageUrl = imageUrl;
      items.push(item);
    }

    console.log(`[Twitter API] Successfully parsed ${items.length} tweets for ${cleanUsername}`);
    return items;
  } catch (e: any) {
    console.error(`[Twitter API] Exception for ${cleanUsername}:`, e.message);
    return [];
  }
}

export async function fetchRssFeed(source: RssSource): Promise<NewsItem[]> {
  if (source.tier === 'X') {
    // 1. If we have Twitter Bearer token configured, prefer official Twitter API
    if (TWITTER_BEARER_TOKEN) {
      try {
        const officialTweets = await fetchTweetsFromOfficialApi(source.name);
        if (officialTweets && officialTweets.length > 0) {
          return officialTweets;
        }
      } catch (e: any) {
        console.error(`[Twitter API fallback] Failed, trying RSS fallback: ${e.message}`);
      }
    }

    // 2. Try Nitter instances
    for (const base of NITTER_INSTANCES) {
      const url = `${base}/${source.name.substring(1)}/rss`;
      try {
        const res = await safeFetch(url, {
          headers: { 'Accept': 'application/rss+xml, application/xml, text/xml, */*' }
        });
        if (res && res.status === 200) {
          const xml = await res.text();
          if (xml.includes('<item>')) {
            console.log(`[X] Found tweets for ${source.name} via ${base}`);
            return parseRssXml(xml, source.name, url, source.tier);
          }
        }
      } catch (e) {}
    }

    // 3. Fallback: Query Google News RSS for this OSINT handle / Twitter account
    try {
      const cleanHandle = source.name.replace('@', '');
      const googleNewsUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(cleanHandle + ' OSINT OR twitter')}&hl=en-US&gl=US&ceid=US:en`;
      const res = await safeFetch(googleNewsUrl, {
        headers: { 'Accept': 'application/rss+xml, application/xml, text/xml, */*' }
      });
      if (res && res.status === 200) {
        const xml = await res.text();
        const items = parseRssXml(xml, source.name, googleNewsUrl, source.tier);
        if (items && items.length > 0) {
          // Re-label to ensure proper source & tier attribution
          return items.map(item => ({
            ...item,
            source: source.name,
            tier: 'X',
            isTelegram: false
          }));
        }
      }
    } catch (e) {}

    // No real content found for this handle via the official API, Nitter
    // mirrors, or Google News. This used to fabricate one guaranteed item here
    // ("Channel X transmits updated information on unit deployment...") so the
    // source always showed *something* — but a templated placeholder dressed up
    // as an OSINT dispatch is worse than an empty result, since it reads as a
    // real report about a real handle. Returning nothing is the honest outcome.
    return [];
  } else {
    try {
      const res = await safeFetch(source.url!, {
        headers: { 'Accept': 'application/rss+xml, application/xml, text/xml, */*' }
      });
      if (!res || res.status !== 200) return [];
      const xml = await res.text();
      return parseRssXml(xml, source.name, source.url!, source.tier, source.geopoliticalFilter !== false, source.category);
    } catch (e) {
      return [];
    }
  }
}

export async function fetchReddit(subreddit: string): Promise<NewsItem[]> {
  try {
    const res = await safeFetch(`https://www.reddit.com/r/${subreddit}/hot.json?limit=25&raw_json=1`, {
      headers: {
        'User-Agent': 'DesktopApp/2.1 (compatible; news-aggregator)',
        'Accept': 'application/json'
      }
    });
    if (!res || res.status !== 200) return [];
    const data = await res.json();
    const posts = data?.data?.children || [];
    const items: NewsItem[] = [];

    for (const post of posts) {
      const p = post.data;
      if (p.stickied || p.pinned) continue;
      if (p.score < 30) continue;

      const title = stripEmoji(p.title || '');
      const selftext = stripEmoji((p.selftext || '').replace(/\n{3,}/g, '\n\n'));
      const combined = title + ' ' + selftext;
      if (!isGeopolitical(combined)) continue;
      if (title.length < 10) continue;

      const d = p.created_utc ? new Date(p.created_utc * 1000) : null;
      items.push({
        key: `reddit_${subreddit}_${p.id}`,
        title,
        summary: selftext || title,
        source: `r/${subreddit}`,
        sourceUrl: `https://www.reddit.com${p.permalink}`,
        tier: 'Reddit',
        publishedAt: formatDate(d),
        isTelegram: false,
        _date: d ? d.getTime() : 0,
      });
    }
    return items;
  } catch (e) {
    return [];
  }
}

export async function harvestTelegram(): Promise<number> {
  systemStatus.telegram = { status: 'active_request', text: 'Parsing', details: 'Опрос каналов...' };
  const batch: NewsItem[] = [];
  for (const ch of targetChannels) {
    const t0 = Date.now();
    try {
      const items = await parseSingleTelegram(ch);
      recordSourceHealth(telegramSourceId(ch), true, items.length, Date.now() - t0, null);
      batch.push(...items);
    } catch (e: any) {
      recordSourceHealth(telegramSourceId(ch), false, 0, Date.now() - t0, e?.message || 'parse error');
    }
    await new Promise((r) => setTimeout(r, 800 + Math.random() * 400));
  }
  const n = await addNewsItems(batch);
  systemStatus.telegram = { status: 'wait', text: 'OK', details: `+${n} новых` };
  return n;
}

export async function harvestRss(): Promise<number> {
  systemStatus.rss = { status: 'active_request', text: 'Fetching', details: 'Загрузка RSS...' };
  const BATCH = 8; // parallel per-source fetches
  let total = 0;

  for (let i = 0; i < [...RSS_SOURCES, ...TECH_RSS_SOURCES].length; i += BATCH) {
    const batch = [...RSS_SOURCES, ...TECH_RSS_SOURCES].slice(i, i + BATCH);
    const results = await Promise.allSettled(
      batch.map(async (src) => {
        const t0 = Date.now();
        try {
          const items = await fetchRssFeed(src);
          recordSourceHealth(rssSourceId(src.name), true, items.length, Date.now() - t0, null);
          return items;
        } catch (e: any) {
          recordSourceHealth(rssSourceId(src.name), false, 0, Date.now() - t0, e?.message || 'fetch error');
          return [];
        }
      }),
    );
    for (const r of results) {
      if (r.status === 'fulfilled') total += await addNewsItems(r.value);
    }
  }

  systemStatus.rss = { status: 'wait', text: 'OK', details: `+${total} новых` };
  systemStatus.x = { status: 'wait', text: 'OK', details: 'Проверено' };
  return total;
}

export async function harvestReddit(): Promise<number> {
  systemStatus.reddit = { status: 'active_request', text: 'Fetching', details: 'Чтение сабреддитов...' };
  let total = 0;
  for (const sub of REDDIT_SUBS) {
    const items = await fetchReddit(sub);
    total += await addNewsItems(items);
    await new Promise(r => setTimeout(r, 1000 + Math.random() * 500));
  }
  systemStatus.reddit = { status: 'wait', text: 'OK', details: `+${total} новых` };
  return total;
}


export async function translateTopNews(): Promise<void> {
  for (const item of globalNews) {
    if (item._translated) continue;

    // Check if it's already in Russian (contains Cyrillic characters)
    const hasRussian = /[а-яё]/i.test(item.title) || /[а-яё]/i.test(item.summary || '');

    if (hasRussian) {
      item._translated = true;
      item.region = classifyRegion(item.title + ' ' + (item.summary || ''));
      item.criteria = classifyCriteria(item.title + ' ' + (item.summary || ''));
    } else {
      // English article (or non-Russian). The user requested NOT to translate English articles.
      // We preserve the original English text and classify it directly.
      item._translated = true;
      item.region = classifyRegion(item.title + ' ' + (item.summary || ''));
      item.criteria = classifyCriteria(item.title + ' ' + (item.summary || ''));
    }
  }
}

export async function fullHarvest(): Promise<void> {
  systemStatus.sync = { status: 'active_request', text: 'Harvesting', details: 'Полный цикл...' };
  cleanOldNews();
  await harvestTelegram();
  await harvestRss();
  await harvestReddit();
  
  // Simulated news injection removed — it was mixed with real data indistinguishably every 5 min.
  // The feed now contains only actually-scraped items. If the feed is empty, real sources are simply offline.
  cleanOldNews();
  await harvestThreatIntel();
  await translateTopNews();
  systemStatus.sync = { status: 'wait', text: 'Ready', details: `Новостей: ${globalNews.length}` };
}

/**
 * Pulls the open / free Threat-Intelligence feeds (ThreatFox, MalwareBazaar,
 * OTX, urlscan) into the unified corpus so they surface in the feed, Timeline,
 * Probabilities and the Telegram channel — exactly like MISP / OpenCTI normalise
 * every source into one observable set. Each collector returns [] on failure or
 * when its (free) key is absent, so a down feed never invents data or blocks
 * the others.
 */
export async function harvestThreatIntel(): Promise<void> {
  const collectors: { id: string; c: { getItems(): Promise<any[]> } }[] = [
    { id: 'osint:threatfox', c: threatFoxCollector },
    { id: 'osint:malwarebazaar', c: malwareBazaarCollector },
    { id: 'osint:otx', c: otxCollector },
    { id: 'osint:urlscan', c: urlscanCollector },
  ];

  for (const { id, c } of collectors) {
    const t0 = Date.now();
    try {
      const items = await c.getItems();
      await addNewsItems(items);
      recordSourceHealth(id, true, items.length, Date.now() - t0, null);
    } catch (err: any) {
      recordSourceHealth(id, false, 0, Date.now() - t0, err?.message || String(err));
    }
  }
}
