import 'dotenv/config';
import dns from 'dns';
import crypto from 'crypto';
import { HttpsProxyAgent } from 'https-proxy-agent';

dns.setDefaultResultOrder('ipv4first');

// Never ship a known default secret. When the env var is absent we generate an
// ephemeral random value per process start (so tokens/admin links still work in
// dev) and warn loudly — production deployments MUST set the real secret.
function ephemeralSecret(label: string): string {
  if (process.env.NODE_ENV === 'production') {
    console.error(`[config] FATAL: ${label} env not set in production. Aborting.`);
    process.exit(1);
  }
  console.warn(`[config] ${label} env not set — generated an ephemeral random secret for this process. Set it in production!`);
  return crypto.randomBytes(32).toString('hex');
}

const configuredPort = Number.parseInt(process.env.PORT || '3006', 10);
if (!Number.isInteger(configuredPort) || configuredPort < 1 || configuredPort > 65535) {
  throw new Error(`Invalid PORT value: ${process.env.PORT}`);
}
export const PORT = configuredPort;
export const WG_INTERFACE = process.env.WG_INTERFACE || 'wg0';
export const ADMIN_SECRET = process.env.ADMIN_SECRET || ephemeralSecret('ADMIN_SECRET');
export const JWT_SECRET = process.env.JWT_SECRET || ephemeralSecret('JWT_SECRET');
// Comma-separated list of admin emails that receive isAdmin:true in their JWT.
export const ADMIN_EMAILS = (process.env.ADMIN_EMAILS || '')
  .split(',').map(e => e.trim().toLowerCase()).filter(Boolean);
export const FRONTEND_ORIGIN = process.env.FRONTEND_ORIGIN || '*';
// Absolute origin used to build links inside outgoing email (unsubscribe, "open in platform").
// Must be a real reachable URL in production — relative links do not work in mail clients.
export const PUBLIC_BASE_URL = (process.env.PUBLIC_BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');

export const NLLB_API_URL = process.env.NLLB_API_URL || 'https://api-inference.huggingface.co/models/facebook/nllb-200-distilled-600M';
export const NLLB_API_KEY = process.env.NLLB_API_KEY;
export const TRANSLATION_SERVICE_URL = process.env.TRANSLATION_SERVICE_URL || 'http://localhost:7860';
export const NLLB_SRC_LANG = process.env.NLLB_SRC_LANG || 'eng_Latn';
export const NLLB_TGT_LANG = process.env.NLLB_TGT_LANG || 'rus_Cyrl';

export const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
export const TELEGRAM_CHANNEL_ID = process.env.TELEGRAM_CHANNEL_ID || '@aetherflow';
// Optional email mirror for Telegram-channel dispatches. Configure via environment only.
export const TELEGRAM_EMAIL_MIRROR = process.env.TELEGRAM_EMAIL_MIRROR || '';

// abuse.ch API key (free, from your abuse.ch account). Required by ThreatFox and
// MalwareBazaar community APIs — anonymous queries are rejected (403 / 401).
export const ABUSECH_API_KEY = process.env.ABUSECH_API_KEY || '';

export const TWITTER_BEARER_TOKEN = process.env.TWITTER_BEARER_TOKEN;

// AI (Gemini) — used for translation and, when set, real analytical synthesis.
export const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
// Default to a real, generally-available model id (the previous 'gemini-3.6-flash' does not exist and always 404'd).
export const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';

export const SMTP_USER = process.env.SMTP_USER;
export const SMTP_PASS = process.env.SMTP_PASS;
// Configurable SMTP transport (previously hardcoded to Yandex, ignoring these vars).
export const SMTP_HOST = process.env.SMTP_HOST || 'smtp.yandex.ru';
export const SMTP_PORT = Number(process.env.SMTP_PORT || 587);

export const DEFAULT_EMAIL = process.env.DEFAULT_EMAIL || process.env.DEFAULT_ALERT_EMAIL;

// Emails to auto-subscribe to every constant channel on boot (comma-separated). Empty by default.
export const RESUBSCRIBE_EMAILS = (process.env.RESUBSCRIBE_EMAILS || '')
  .split(',')
  .map(e => e.trim().toLowerCase())
  .filter(Boolean);

// Proxy Configuration
export const proxyAgent = process.env.HTTPS_PROXY ? new HttpsProxyAgent(process.env.HTTPS_PROXY) : null;

export const CONSTANT_CHANNELS = ['ejdailyru', 'ekonomika_zubarevich', 'daokedao', 'svtvnews', 'milinfolive', 'rybar', 'clashreport', 'brief', 'intelrepublic', 'bazabaza', 'milchronicles', 'wargonzo', 'intelslava', 'astrapress', 'russica2', 'faridaily', 'bbbreaking', 'meduzalive', 'insiderUKR', 'DeepStateUA', 'tass_agency', 'rian_ru', 'kommersant'];

export const NITTER_INSTANCES = [
  'https://nitter.privacydev.net',
  'https://nitter.poast.org',
  'https://nitter.1d4.us',
  'https://nitter.woodland.cafe',
  'https://nitter.space',
  'https://nitter.ca',
  'https://nitter.fdn.fr',
  'https://nitter.eu',
  'https://nitter.grimneko.de',
];

export interface RssSource {
  name: string;
  url?: string;
  tier: 'S' | 'S+' | 'A' | 'B' | 'X';
  /** When false, items are ingested without the geopolitical filter (e.g. tech press). Default true. */
  geopoliticalFilter?: boolean;
  /** Optional explicit category tag applied to every item from this source (e.g. 'tech' / 'ai'). */
  category?: string;
}

export const RSS_SOURCES: RssSource[] = [
  // --- Аналитические центры и институты ---
  { name: 'CFR', url: 'https://feeds.cfr.org/publication/all', tier: 'S' },
  { name: 'CSIS', url: 'https://www.csis.org/rss.xml', tier: 'S' },
  { name: 'RAND', url: 'https://www.rand.org/blog.xml', tier: 'S' },
  { name: 'Atlantic Council', url: 'https://www.atlanticcouncil.org/feed/', tier: 'S' },
  { name: 'CEPA', url: 'https://cepa.org/feed/', tier: 'S' },
  { name: 'Stimson Center', url: 'https://www.stimson.org/feed/', tier: 'S' },
  { name: 'War on the Rocks', url: 'https://warontherocks.com/feed/', tier: 'S+' },
  { name: 'Defense One', url: 'https://www.defenseone.com/rss/all/', tier: 'S+' },
  { name: 'Breaking Defense', url: 'https://breakingdefense.com/feed/', tier: 'S+' },
  { name: 'Bellingcat', url: 'https://www.bellingcat.com/feed/', tier: 'A' },
  { name: 'The Cipher Brief', url: 'https://www.thecipherbrief.com/feed', tier: 'A' },
  { name: 'Federal Reserve', url: 'https://www.federalreserve.gov/feeds/press_all.xml', tier: 'A' },
  { name: 'ECB Press', url: 'https://www.ecb.europa.eu/rss/press.xml', tier: 'A' },
  { name: 'WSJ Markets', url: 'https://feeds.a.dj.com/rss/RSSMarketsMain.xml', tier: 'A' },
  { name: 'FT Global', url: 'https://www.ft.com/?format=rss', tier: 'A' },
  { name: 'OilPrice', url: 'https://oilprice.com/rss/main', tier: 'A' },
  { name: 'UN News', url: 'https://news.un.org/feed/subscribe/en/news/all/rss.xml', tier: 'A' },
  { name: 'EU Commission', url: 'https://ec.europa.eu/commission/presscorner/api/rss', tier: 'A' },
  { name: 'ECFR', url: 'https://ecfr.eu/feed/', tier: 'A' },
  { name: 'Lowy Institute', url: 'https://www.lowyinstitute.org/the-interpreter/rss.xml', tier: 'B' },
  // --- Premium foreign sources ---
  { name: 'SWP Berlin', url: 'https://www.swp-berlin.org/en/rss.xml', tier: 'S' },
  { name: 'Defense News', url: 'https://www.defensenews.com/arc/outboundfeeds/rss/?outputType=xml', tier: 'S+' },
  { name: 'AP World News', url: 'https://news.google.com/rss/search?q=world+news&hl=en-US&gl=US&ceid=US:en', tier: 'A' },
  { name: 'Reuters World', url: 'https://news.google.com/rss/search?q=Reuters+world+news&hl=en-US&gl=US&ceid=US:en', tier: 'B' },
  { name: 'Fox News World', url: 'https://moxie.foxnews.com/google-publisher/world.xml', tier: 'A' },
  { name: 'Truth Social OSINT Desk', url: 'https://news.google.com/rss/search?q=Truth+Social+military+defense&hl=en-US&gl=US&ceid=US:en', tier: 'A' },
  // --- Expanded global news wires ---
  { name: 'BBC World', url: 'https://feeds.bbci.co.uk/news/world/rss.xml', tier: 'A' },
  { name: 'The Guardian World', url: 'https://www.theguardian.com/world/rss', tier: 'A' },
  { name: 'Al Jazeera', url: 'https://www.aljazeera.com/xml/rss/all.xml', tier: 'A' },
  { name: 'Deutsche Welle', url: 'https://rss.dw.com/rdf/rss-en-world', tier: 'A' },
  { name: 'France 24', url: 'https://www.france24.com/en/rss', tier: 'B' },
  { name: 'The Moscow Times', url: 'https://www.themoscowtimes.com/rss/news', tier: 'A' },
  { name: 'Meduza (EN)', url: 'https://meduza.io/rss/en/all', tier: 'A' },
  { name: 'SCMP China', url: 'https://www.scmp.com/rss/91/feed', tier: 'A' },
  { name: 'Times of Israel', url: 'https://www.timesofisrael.com/feed/', tier: 'A' },
  { name: 'Al-Monitor', url: 'https://www.al-monitor.com/rss', tier: 'B' },
  // --- Defense / military analysis ---
  { name: 'The Diplomat', url: 'https://thediplomat.com/feed/', tier: 'S' },
  { name: 'Foreign Policy', url: 'https://foreignpolicy.com/feed/', tier: 'S' },
  { name: 'USNI News', url: 'https://news.usni.org/feed', tier: 'S+' },
  { name: 'The War Zone', url: 'https://www.twz.com/feed', tier: 'S+' },
  { name: 'Long War Journal', url: 'https://www.longwarjournal.org/feed', tier: 'S' },
  { name: 'Crisis Group', url: 'https://www.crisisgroup.org/rss.xml', tier: 'S' },
  // --- Cyber / infosec threat intel ---
  { name: 'Krebs on Security', url: 'https://krebsonsecurity.com/feed/', tier: 'S' },
  { name: 'The Hacker News', url: 'https://feeds.feedburner.com/TheHackersNews', tier: 'A' },
  { name: 'BleepingComputer', url: 'https://www.bleepingcomputer.com/feed/', tier: 'A' },
  { name: 'The Record', url: 'https://therecord.media/feed/', tier: 'S' },
  { name: 'CISA Advisories', url: 'https://www.cisa.gov/cybersecurity-advisories/all.xml', tier: 'S+' },
  { name: 'Dark Reading', url: 'https://www.darkreading.com/rss.xml', tier: 'A' },
  // --- Cyber threat intelligence: vendor research blogs ---
  { name: 'SecurityWeek', url: 'https://www.securityweek.com/feed/', tier: 'A' },
  { name: 'Malwarebytes Labs', url: 'https://blog.malwarebytes.com/feed/', tier: 'A' },
  { name: 'Cisco Talos Blog', url: 'https://blog.talosintelligence.com/rss/', tier: 'S' },
  { name: 'Check Point Research', url: 'https://research.checkpoint.com/feed/', tier: 'S' },
  { name: 'Unit 42 (Palo Alto)', url: 'https://unit42.paloaltonetworks.com/feed/', tier: 'S+' },
  { name: 'SentinelLabs', url: 'https://www.sentinelone.com/labs/feed/', tier: 'S' },
  { name: 'NCSC UK Advisories', url: 'https://www.ncsc.gov.uk/api/1/services/v1/report-rss-feed.xml', tier: 'S+' },
  { name: 'Securelist (Kaspersky GReAT)', url: 'https://securelist.com/feed/', tier: 'S' },
  // --- Asia-Pacific ---
  { name: 'NHK World', url: 'https://www3.nhk.or.jp/rss/news/cat6.xml', tier: 'A' },
  { name: 'The Straits Times', url: 'https://www.straitstimes.com/news/world/rss.xml', tier: 'A' },
  { name: 'Asia Times', url: 'https://asiatimes.com/feed/', tier: 'B' },
  { name: 'RFA (Radio Free Asia)', url: 'https://www.rfa.org/english/rss2.xml', tier: 'A' },
  // --- Middle East / Africa ---
  { name: 'Middle East Eye', url: 'https://www.middleeasteye.net/rss', tier: 'A' },
  { name: 'Arab News', url: 'https://www.arabnews.com/rss.xml', tier: 'B' },
  { name: 'Daily Maverick', url: 'https://www.dailymaverick.co.za/rss/', tier: 'B' },
  // --- Independent Russian/CIS media (in English) ---
  { name: 'Novaya Gazeta Europe', url: 'https://novayagazeta.eu/feed/rss', tier: 'A' },
  { name: 'The Bell (EN)', url: 'https://thebell.io/en/feed/', tier: 'A' },
  { name: 'RFERL', url: 'https://www.rferl.org/rss/', tier: 'A' },
  // --- Economic / financial analysis ---
  { name: 'Project Syndicate', url: 'https://www.project-syndicate.org/rss', tier: 'S' },
  // --- Nuclear / arms control ---
  { name: 'Arms Control Assoc.', url: 'https://www.armscontrol.org/rss.xml', tier: 'S' },
  // --- Counter-terrorism / political violence research ---
  { name: 'ICSR London', url: 'https://icsr.info/feed/', tier: 'S' },
  // --- Human security / humanitarian ---
  { name: 'Human Rights Watch', url: 'https://www.hrw.org/rss', tier: 'A' },

  // --- Think tanks и стратегические исследования (проверено) ---
  { name: 'Just Security', url: 'https://www.justsecurity.org/feed/', tier: 'S' },
  { name: 'Modern War Institute', url: 'https://mwi.westpoint.edu/feed/', tier: 'S' },
  { name: 'Clingendael', url: 'https://www.clingendael.org/rss.xml', tier: 'B' },
  { name: 'Quincy Institute', url: 'https://quincyinst.org/feed/', tier: 'B' },

  // --- Мировые агентства (проверено) ---
  { name: 'NPR World', url: 'https://feeds.npr.org/1004/rss.xml', tier: 'A' },
  { name: 'CNN World', url: 'http://rss.cnn.com/rss/edition_world.rss', tier: 'A' },
  { name: 'Sky News World', url: 'https://feeds.skynews.com/feeds/rss/world.xml', tier: 'A' },
  { name: 'Euronews', url: 'https://www.euronews.com/rss?level=theme&name=news', tier: 'B' },
  { name: 'Politico EU', url: 'https://www.politico.eu/feed/', tier: 'A' },
  { name: 'The Economist Intl', url: 'https://www.economist.com/international/rss.xml', tier: 'S' },
  { name: 'CBC World', url: 'https://www.cbc.ca/webfeed/rss/rss-world', tier: 'A' },
  { name: 'ABC AU World', url: 'https://www.abc.net.au/news/feed/51120/rss.xml', tier: 'A' },
  { name: 'Ukrainska Pravda (EN)', url: 'https://www.pravda.com.ua/eng/rss/', tier: 'A' },

  // --- Оборона и военный анализ (проверено) ---
  { name: 'Defence Blog', url: 'https://defence-blog.com/feed/', tier: 'B' },
  { name: 'DefenseScoop', url: 'https://defensescoop.com/feed/', tier: 'A' },
  { name: 'C4ISRNET', url: 'https://www.c4isrnet.com/arc/outboundfeeds/rss/', tier: 'A' },
  { name: 'Task & Purpose', url: 'https://taskandpurpose.com/feed/', tier: 'B' },

  // --- Threat intelligence и infosec (проверено) ---
  { name: 'Schneier on Security', url: 'https://www.schneier.com/feed/', tier: 'S' },
  { name: 'Graham Cluley', url: 'https://grahamcluley.com/feed/', tier: 'A' },
  { name: 'SANS Internet Storm Center', url: 'https://isc.sans.edu/rssfeed.xml', tier: 'S' },
  { name: 'Google Project Zero', url: 'https://googleprojectzero.blogspot.com/feeds/posts/default', tier: 'S+' },
  { name: 'Microsoft Security Blog', url: 'https://www.microsoft.com/en-us/security/blog/feed/', tier: 'S' },
  { name: 'ESET WeLiveSecurity', url: 'https://www.welivesecurity.com/en/rss/feed/', tier: 'S' },
  { name: 'Rapid7 Blog', url: 'https://blog.rapid7.com/rss/', tier: 'A' },
  { name: 'Recorded Future', url: 'https://www.recordedfuture.com/feed', tier: 'S' },
  { name: 'CERT-EU', url: 'https://cert.europa.eu/publications/security-advisories-rss', tier: 'S' },
  { name: 'Intel471', url: 'https://intel471.com/blog/feed', tier: 'S' },
  { name: 'Group-IB Blog', url: 'https://www.group-ib.com/blog/rss.xml', tier: 'A' },

  // --- Азиатско-Тихоокеанский регион (проверено) ---
  { name: 'Nikkei Asia', url: 'https://asia.nikkei.com/rss/feed/nar', tier: 'S' },
  { name: 'Japan Times', url: 'https://www.japantimes.co.jp/feed/', tier: 'A' },
  { name: 'Taipei Times', url: 'https://www.taipeitimes.com/xml/index.rss', tier: 'A' },
  { name: 'The Hindu Intl', url: 'https://www.thehindu.com/news/international/feeder/default.rss', tier: 'A' },

  // --- Ближний Восток (проверено) ---
  { name: 'Jerusalem Post', url: 'https://www.jpost.com/rss/rssfeedsheadlines.aspx', tier: 'A' },

  // --- Морская логистика и энергетика (проверено) ---
  { name: 'gCaptain', url: 'https://gcaptain.com/feed/', tier: 'A' },
  { name: 'Splash247', url: 'https://splash247.com/feed/', tier: 'B' },
  { name: 'EIA Energy', url: 'https://www.eia.gov/rss/todayinenergy.xml', tier: 'A' },

  // --- Расследовательская журналистика (проверено) ---
  { name: 'OCCRP', url: 'https://www.occrp.org/en/feed', tier: 'S' },
  { name: 'ICIJ', url: 'https://www.icij.org/feed/', tier: 'S' },
  { name: 'The Insider (EN)', url: 'https://theins.ru/en/feed', tier: 'A' },
  { name: 'Global Voices', url: 'https://globalvoices.org/feed/', tier: 'B' },

  // --- Ядерная безопасность и междунар. организации (проверено) ---
  { name: 'OPCW', url: 'https://www.opcw.org/rss.xml', tier: 'A' },
  { name: 'Federation of American Scientists', url: 'https://fas.org/feed/', tier: 'S' },

  // Twitter/X OSINT sources
  { name: '@igorsushko', tier: 'X' },
  { name: '@COUPSURE', tier: 'X' },
  { name: '@sentdefender', tier: 'X' },
  { name: '@ELINTNews', tier: 'X' },
  { name: '@Osinttechnical', tier: 'X' },
  { name: '@Nrg8000', tier: 'X' },
  { name: '@IntelWalrus', tier: 'X' },
  { name: '@Defence_IDA', tier: 'X' },
  { name: '@RohanG_OSINT', tier: 'X' },
  { name: '@UAWeapons', tier: 'X' },
  { name: '@GeoConfirmed', tier: 'X' },
  { name: '@Faytuks', tier: 'X' },
  { name: '@AuroraIntel', tier: 'X' },
  { name: '@WarMonitors', tier: 'X' },
  { name: '@TheStudyofWar', tier: 'X' },
  { name: '@detresfa_', tier: 'X' },
  { name: '@CalibreObscura', tier: 'X' },
  { name: '@OSINTdefender', tier: 'X' },
  { name: '@Conflicts', tier: 'X' },
  { name: '@Intel_Sky', tier: 'X' },
  { name: '@noclador', tier: 'X' },
  { name: '@RALee85', tier: 'X' },
  { name: '@oryxspioenkop', tier: 'X' },
  { name: '@naalsio26', tier: 'X' },
  { name: '@PhilippiPaulo', tier: 'X' },
];

// ---------------------------------------------------------------------------
// TECH press — added on request. These are NOT run through the geopolitical
// filter (a GPU launch is not "geopolitical" but belongs in the Tech/AI feed),
// and every item is tagged so it surfaces under the Технологии / AI chips.
// category: 'tech' | 'ai'. Feed URLs verified live (HTTP 200 + valid RSS) on
// 2026-08-23; dead/blocked sites (AnandTech, Recode, Digit, Engadget AI,
// Computerworld News/GenAI, Lifewire, TechNewsWorld, IT News AU) were removed.
// ---------------------------------------------------------------------------
export const TECH_RSS_SOURCES: RssSource[] = [
  { name: 'The Verge', url: 'https://www.theverge.com/rss/index.xml', tier: 'B', geopoliticalFilter: false, category: 'tech' },
  { name: 'Tom’s Hardware', url: 'https://www.tomshardware.com/feeds.xml', tier: 'B', geopoliticalFilter: false, category: 'tech' },
  { name: 'Wired', url: 'https://www.wired.com/feed/rss', tier: 'B', geopoliticalFilter: false, category: 'tech' },
  { name: 'TechCrunch', url: 'https://techcrunch.com/feed/', tier: 'B', geopoliticalFilter: false, category: 'tech' },
  { name: 'TechCrunch AI', url: 'https://techcrunch.com/category/artificial-intelligence/feed/', tier: 'B', geopoliticalFilter: false, category: 'ai' },
  { name: 'Ars Technica', url: 'http://feeds.arstechnica.com/arstechnica/index', tier: 'B', geopoliticalFilter: false, category: 'tech' },
  { name: 'Ars Technica AI', url: 'https://arstechnica.com/ai/feed/', tier: 'B', geopoliticalFilter: false, category: 'ai' },
  { name: 'Engadget', url: 'https://www.engadget.com/rss.xml', tier: 'B', geopoliticalFilter: false, category: 'tech' },
  { name: 'ZDNET', url: 'https://www.zdnet.com/news/rss.xml', tier: 'B', geopoliticalFilter: false, category: 'tech' },
  { name: 'VentureBeat', url: 'https://venturebeat.com/feed/', tier: 'B', geopoliticalFilter: false, category: 'tech' },
  { name: 'VentureBeat AI', url: 'https://venturebeat.com/category/ai/feed/', tier: 'B', geopoliticalFilter: false, category: 'ai' },
  { name: 'Slashdot', url: 'https://rss.slashdot.org/Slashdot/slashdot', tier: 'B', geopoliticalFilter: false, category: 'tech' },
  { name: 'ReadWrite', url: 'https://readwrite.com/feed/', tier: 'B', geopoliticalFilter: false, category: 'tech' },
  { name: 'ReadWrite AI', url: 'https://readwrite.com/ai/feed/', tier: 'B', geopoliticalFilter: false, category: 'ai' },
  { name: 'Computerworld', url: 'https://www.computerworld.com/feed/', tier: 'B', geopoliticalFilter: false, category: 'tech' },
  { name: 'Mashable', url: 'https://mashable.com/feeds/rss/all', tier: 'B', geopoliticalFilter: false, category: 'tech' },
  { name: 'Gizmodo', url: 'https://gizmodo.com/rss', tier: 'B', geopoliticalFilter: false, category: 'tech' },
  { name: 'Vox Technology', url: 'https://www.vox.com/rss/technology/index.xml', tier: 'B', geopoliticalFilter: false, category: 'tech' },
  { name: 'The Next Web', url: 'https://thenextweb.com/feed', tier: 'B', geopoliticalFilter: false, category: 'tech' },
  { name: 'Gigaom', url: 'https://gigaom.com/feed/', tier: 'B', geopoliticalFilter: false, category: 'tech' },
  { name: 'TechViral', url: 'https://techviral.net/feed/', tier: 'B', geopoliticalFilter: false, category: 'tech' },
];

// ---------------------------------------------------------------------------
// Проверено 2026-08-09: все ленты выше отвечают валидным RSS/Atom.
//
// Заблокированы Cloudflare (403/503/406). Отвечают отказом даже с полным набором
// браузерных заголовков — Node.js палится по TLS-фингерпринту, а не по User-Agent.
// Восстанавливаются настройкой HTTPS_PROXY (см. proxyAgent в этом файле):
// раскомментируйте блок и добавьте резидентный прокси в .env.
//   { name: 'Chatham House', url: 'https://www.chathamhouse.org/rss/all', tier: 'S' },
//   { name: 'ISW', url: 'https://www.understandingwar.org/rss.xml', tier: 'S+' },
//   { name: 'IMF News', url: 'https://www.imf.org/en/News/rss?language=eng', tier: 'A' },
//   { name: 'MEI', url: 'https://www.mei.edu/rss/all', tier: 'B' },
//   { name: 'Asia Society', url: 'https://asiasociety.org/policy-institute/rss', tier: 'B' },
//   { name: 'Army Technology', url: 'https://www.army-technology.com/feed/', tier: 'S+' },
//   { name: 'iStories (Important Stories)', url: 'https://istories.media/en/rss/', tier: 'A' },
//   { name: 'VoxEU / CEPR', url: 'https://cepr.org/voxeu/rss/rss.xml', tier: 'A' },
//   { name: 'Bulletin of Atomic Scientists', url: 'https://thebulletin.org/feed/', tier: 'S' },
//   { name: 'Naval News', url: 'https://www.navalnews.com/feed/', tier: 'S+' },
//   { name: 'ReliefWeb', url: 'https://reliefweb.int/updates/rss.xml', tier: 'A' },
//
// Ленты, у которых не найден рабочий URL (404 / домен не существует / отдаёт HTML).
// Требуется найти актуальный адрес вручную:
//   World Bank — https://feeds.worldbank.org/worldbank/all
//   IEA — https://www.iea.org/feed
//   NATO News — https://www.nato.int/rss.xml
//   Carnegie Endowment — https://carnegieendowment.org/rss/enr
//   Brookings — https://www.brookings.edu/feed/
//   SIPRI Research — https://www.sipri.org/rss.xml
//   Jane’s Defence Weekly — https://www.janes.com/news-rss-feed
//   Kyiv Independent — https://kyivindependent.com/rss/
//   Mandiant Insights — https://www.mandiant.com/resources/blog/rss.xml
//   CTC West Point (Sentinel) — https://ctc.westpoint.edu/feed/
// ---------------------------------------------------------------------------

export const REDDIT_SUBS = ['geopolitics', 'credibledefense', 'lesscredibledefence', 'osint', 'worldnews', 'anime_titties', 'finance', 'economics', 'cybersecurity', 'netsec', 'syriancivilwar', 'warcollege'];
