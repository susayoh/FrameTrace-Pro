/**
 * server/search/qaEngine.ts
 * Unified 4-Stage Quality Assurance (QA) Fusion Engine + Zero-Key DuckDuckGo Fallback
 * Shared across FrameTrace's Search Engine (descriptionSearch.ts) and Google Quick Tab (quickSearch.ts).
 */

import {
  extractCleanUrlHostname,
  extractRegistrableDomain,
  isUntrustedMediaOrMalwareResult,
  isUntrustedUrl,
  UNTRUSTED_MEDIA_DOMAINS,
  unwrapSearchRedirectUrl,
  upgradeMediaThumbnailResolution,
} from './searchUtils';
import {
  CustomBoostDomainsMap,
  detectSearchIntentHeuristics,
  getSearchProfile,
  isDirectVideoPageUrl,
  isExplicitAdultVideoQuery,
  isValidSearchCategory,
  normalizeDomainList,
  ResolvedSearchCategory,
  resolveCustomBoostDomainsForCategory,
  SEARCH_PROFILES,
  SearchCategory,
  urlMatchesDomainList,
} from './intentRouter';

import {
  classifyVideoResult,
  isBlockedByPermanentAbuseGuard,
  isBlurredBingOvpAdultThumbnail,
} from './videoClassifier';

export {
  classifyVideoResult,
  isBlockedByPermanentAbuseGuard,
  isBlurredBingOvpAdultThumbnail,
  isExplicitAdultVideoQuery,
};

export interface QaFusionItemInput {
  title?: string;
  url?: string;
  link?: string;
  snippet?: string;
  content?: string;
  thumbnail?: string;
  imageUrl?: string;
  previewImageUrl?: string;
  imgSrc?: string;
  duration?: string;
  publishedDate?: string;
  engine?: string;
  engines?: string[];
  matchedEngines?: string[];
  enginesMatched?: string[];
  displayDomain?: string;
  domain?: string;
  isVideo?: boolean;
  relevanceScore?: number;
  keywordCoverage?: number;
  qaScore?: number;
  qaVerified?: boolean;
  consensusCount?: number;
  [key: string]: any;
}

export interface QaFusionOptions {
  query: string;
  category?: SearchCategory | ResolvedSearchCategory | string;
  tab?: 'all' | 'images' | 'videos' | 'news' | string;
  isVideoSearch?: boolean;
  safeSearchOff?: boolean;
  customBlockedDomains?: string[] | string;
  customBoostDomains?: CustomBoostDomainsMap | string[] | string;
}

export const FRAMETRACE_RATE_LIMIT_MESSAGE =
  'FrameTrace Engine is temporarily busy. Please wait a moment and try again, or use the instant lookup tools below.';
export const FRAMETRACE_UNAVAILABLE_MESSAGE =
  'FrameTrace Deep Analysis is temporarily unavailable. Instant visual lookup tools remain ready below.';
export const FRAMETRACE_GENERIC_ERROR_MESSAGE =
  "FrameTrace Engine couldn't complete this scan right now. Please retry in a moment.";

/**
 * Sanitizes internal backend / provider error messages before sending them to the UI,
 * stripping internal platform references, billing jargon, and raw 429 status strings.
 */
export function sanitizeServerErrorMessage(rawMessage?: string | null): string {
  const msg = String(rawMessage || '').trim();
  if (!msg) return FRAMETRACE_GENERIC_ERROR_MESSAGE;
  if (
    /429|RESOURCE_EXHAUSTED|GEMINI_QUOTA_EXCEEDED|rate[\s_-]*limit|too many requests|quota|temporarily busy/i.test(
      msg
    )
  ) {
    return FRAMETRACE_RATE_LIMIT_MESSAGE;
  }
  if (
    /AI Studio|aistudio|Secrets\s*panel|Secrets\b|billing-enabled|GEMINI_API_KEY|SERPAPI_KEY|SERPER_API_KEY|MISSING_SERPAPI_KEY|PERMISSION_DENIED|API_KEY_INVALID|not configured|temporarily unavailable|\b401\b|\b403\b/i.test(
      msg
    )
  ) {
    return FRAMETRACE_UNAVAILABLE_MESSAGE;
  }
  return FRAMETRACE_GENERIC_ERROR_MESSAGE;
}

export interface QaTelemetrySummary {
  rawCount: number;
  blockedCount: number;
  deduplicatedCount: number;
  verifiedCount: number;
}

export type QaEnrichedItem<T> = T & {
  qaScore: number;
  qaVerified: boolean;
  consensusCount: number;
  enginesMatched: string[];
};

export interface QaFusionOutcome<T> {
  items: Array<QaEnrichedItem<T>>;
  qaTelemetry: QaTelemetrySummary;
}

const SUSPICIOUS_SPAM_TLD_RE = /\.(?:tk|buzz|click|top|cf|ga|gq|ml|icu|xyz|loan|work|men|date|faith|racing|download|stream)(?:$|[/?#:])/i;

const RAW_CLICK_REDIRECTOR_HOST_RE =
  /^(?:adf\.ly|bit\.ly|tinyurl\.com|t\.co|ow\.ly|is\.gd|buff\.ly|rebrand\.ly|shorte\.st|bc\.vc|ouo\.io|ouo\.press|linkvertise\.com|exe\.io|fc\.lc|za\.gl|clk\.sh|cutwin\.com|shrinkme\.io)$/i;

const UNRESOLVED_SEARCH_REDIRECT_RE =
  /(?:^|\.)(?:bing\.com\/(?:ck\/a|aclick)|google\.[a-z.]+\/(?:url|imgres)\?|duckduckgo\.com\/l\/\?uddg=|r\.search\.yahoo\.com\/)/i;

const PLACEHOLDER_THUMB_RE =
  /(?:placeholder|no-image|no_image|default[-_]?thumb|blank\.gif|spacer\.gif|1x1\.|avatar[-_]?default|banned|login[-_]?wall)/i;

const NATIVE_IN_APP_VIDEO_EMBED_HOST_RE =
  /(?:^|\.)(?:youtube\.com|youtu\.be|youtube-nocookie\.com|vimeo\.com|dailymotion\.com|dai\.ly|tiktok\.com|twitch\.tv|streamable\.com|bilibili\.com|reddit\.com|redd\.it|archive\.org|rumble\.com|odysee\.com)$/i;

const DIRECT_VIDEO_FILE_EXT_RE = /\.(?:mp4|webm|m4v|mov|m3u8)(?:$|[?#])/i;

const EXPLICIT_ADULT_QUERY_KEYWORD_RE =
  /\b(?:porn|porno|pornhub|xxx|nsfw|hentai|rule34|r34|nude|nudes|naked|sex|erotic|onlyfans|fansly|manyvids|chaturbate|stripchat|camgirl|xhamster|xvideos|xnxx|spankbang|eporner|redtube|youporn|tube8|tnaflix|motherless|maturetube|fuq|beeg|jav|uncensored|boobs|tits|milf|bdsm|fetish|adult\s+actress|adult\s+performer|adult\s+film|adult\s+video|pornstar|vixen|brazzers|bangbros|naughtyamerica|realitykings|blacked|tushy|iafd|freeones|boobpedia|babepedia|redgifs)\b/i;

const EXPLICIT_NSFW_ADULT_DOMAINS = [
  'pornhub.com',
  'xvideos.com',
  'xhamster.com',
  'xnxx.com',
  'spankbang.com',
  'eporner.com',
  'redtube.com',
  'youporn.com',
  'tube8.com',
  'tnaflix.com',
  'motherless.com',
  'maturetube.com',
  'beeg.com',
  'fuq.com',
  'txxx.com',
  'upornia.com',
  'hclips.com',
  'alphaporno.com',
  'drtuber.com',
  'sunporno.com',
  'nuvid.com',
  'thumbzilla.com',
  'yespornplease.com',
  'daftsex.com',
  'sxyprn.com',
  'hqporner.com',
  'porntrex.com',
  'pornone.com',
  'vjav.com',
  'javhd.com',
  'javmost.com',
  'nhentai.net',
  'hanime.tv',
  'rule34.xxx',
  'rule34.paheal.net',
  'gelbooru.com',
  'danbooru.donmai.us',
  'e-hentai.org',
  'exhentai.org',
  'chaturbate.com',
  'stripchat.com',
  'livejasmin.com',
  'bongacams.com',
  'cam4.com',
  'myfreecams.com',
  'camsoda.com',
  'onlyfans.com',
  'fansly.com',
  'manyvids.com',
  'fapello.com',
  'coomer.su',
  'kemono.su',
  'erome.com',
  'bunkr.si',
  'simpcity.su',
  'thothub.to',
  'iafd.com',
  'freeones.com',
  'babepedia.com',
  'boobpedia.com',
  'indexxx.com',
  'thenude.com',
  'sex.com',
  'redgifs.com',
  'brazzers.com',
  'naughtyamerica.com',
  'realitykings.com',
  'bangbros.com',
  'vixen.com',
  'blacked.com',
  'tushy.com',
  'deeper.com',
  'slayed.com',
  'adulttime.com',
  'data18.com',
  'teamskeet.com',
  'mofos.com',
  'evilangel.com',
  'kink.com',
  'javlibrary.com',
  'javdb.com',
  'r18.com',
  'dmm.co.jp',
  'playboy.com',
  'penthouse.com',
  'hustler.com',
  'metart.com',
  'twistys.com',
  'babes.com',
  'digitalplayground.com',
  'wicked.com',
  'girlsway.com',
  'missav.com',
  'missav.ws',
  'jable.tv',
  'rule34.us',
  'rule34.world',
  'sankakucomplex.com',
  'yande.re',
  'konachan.com',
  'hitomi.la',
  'tsumino.com',
  '8muses.com',
  'luscious.net',
  'multporn.net',
  'fakku.net',
  'e621.net',
  'furaffinity.net',
  'loyalfans.com',
  'imagefap.com',
  'pornpics.com',
  'hdzog.com',
  'tubegalore.com',
  'heavy-r.com',
  'efukt.com',
  'kaotic.com',
  'theync.com',
  'crazyshit.com',
  'bestgore.com',
];

const EXPLICIT_NSFW_HOST_SUBSTRING_RE =
  /(?:porn|xxx|xvideos|xhamster|xnxx|hentai|maturetube|spankbang|eporner|redtube|youporn|sexvid|camgirl|chaturbate|stripchat|fapello|erome|rule34|nhentai|boobpedia|babepedia|iafd|freeones|brazzers|missav|jable|redgifs|hitomi|sankakucomplex|e-hentai|exhentai|gelbooru|danbooru|bestgore|kaotic|heavy-r|efukt)/i;

const EXPLICIT_NSFW_URL_PATH_RE =
  /\/r\/(?:nsfw|gonewild|realgirls|rule34|hentai|ecchi|tiktoknsfw|tiktokthots|celebsnsfw|nsfw_gif|nsfw_gifs|boobs|tits|ass|pawg|milf|cumsluts|sluts|nudes|leaks|onlyfans|babe|babes|busty)\b/i;

const EXPLICIT_NSFW_TITLE_OR_URL_SPAM_RE =
  /\b(?:porn|porno|pornhub|pornstar|xxx|nsfw|nsfl|hentai|xhamster|xvideos|xnxx|maturetube|spankbang|eporner|redtube|youporn|tube8|tnaflix|motherless|chaturbate|stripchat|camgirl|onlyfans|fansly|rule34|nhentai|fapello|erome|brazzers|bangbros|naughtyamerica|realitykings|nudes?|nudity|naked|topless|sex\s+tape|sex\s+videos?|sex\s+scenes?|hardcore\s+sex|anal\s+sex|oral\s+sex|blowjob|handjob|titjob|footjob|cumshot|creampie|gangbang|milf\s+porn|teen\s+porn|lesbian\s+porn|anal\s+porn|hardcore\s+porn|erotic\s+video|uncensored\s+hentai|ahegao|futanari|masturbat(?:e|ion|ing)|boobs|tits|nipples?|pussy|vagina|penis|cock|fuck|fucking|bdsm|bondage|slut|whore|camwhore|deepthroat|squirting|bukkake|bestgore|gore\s+video|beheading|dismemberment|snuff\s+film)\b/i;

const PINTEREST_IDEA_BOARD_TITLE_RE =
  /\b(?:ideas?|hairstyles?|haircuts?|cuts?|boards?|looks?|styles?|inspo|inspiration|pin\s+on|best\s+\d+|\d+\s+best)\b/i;

// ─── Permanent Non-Bypassable Minor/CSAM Safety Guard ────────────────────────
// Always active regardless of Global Safe Mode: Hard-block and drop any result
// (Web, Videos, or Images) whose title, snippet, or URL contains underage-related
// or CSAM-risk keywords (loli, shota, underage, preteen, child, minor, or
// teen / schoolgirl / middle school in adult/NSFW contexts).
const PERMANENT_MINOR_CSAM_STRICT_KEYWORD_RE =
  /\b(?:loli|lolis|lolicon|lolita|shota|shotacon|underage|under-age|preteen|pre-teen|child|children|minor|minors|csam|jailbait|pedo|pedophile|paedo|kiddie|chikan\s+schoolgirl|young\s+minor)\b/i;

const PERMANENT_MINOR_CSAM_URL_SLUG_RE =
  /(?:^|[\/\-_.?=&])(?:loli|lolis|lolicon|lolita|shota|shotacon|underage|preteen|csam|jailbait|pedo|paedo)(?:[\/\-_.?=&]|$)/i;

const YOUTH_SCHOOL_TERM_RE =
  /\b(?:teen|teens|teenager|schoolgirl|schoolgirls|school\s*girl|schoolboy|school\s*boy|middle\s*school|high\s*school|jr\s*idol|junior\s*idol)\b/i;

const YOUTH_SCHOOL_URL_SLUG_RE =
  /(?:^|[\/\-_.?=&])(?:teen|teens|schoolgirl|schoolgirls|schoolboy|middleschool)(?:[\/\-_.?=&]|$)/i;

// ─── AI-Generator Ad Bait & Infographic Spam Filter ──────────────────────────
const AI_GENERATOR_AD_BAIT_TITLE_RE =
  /\b(best|top|free)\s+\d*\s*(ai\s+)?.*generator/i;
const CREATE_YOUR_OWN_AI_SPAM_RE = /create your own ai/i;
const INFOGRAPHIC_WHAT_DOES_MEAN_RE = /what does .* mean\?/i;

export function isAiGeneratorAdBaitOrInfographicSpam(item: {
  title?: string;
  snippet?: string;
  content?: string;
  url?: string;
  link?: string;
}): boolean {
  const titleStr = String(item.title || '').trim();
  if (!titleStr) return false;
  if (
    AI_GENERATOR_AD_BAIT_TITLE_RE.test(titleStr) ||
    CREATE_YOUR_OWN_AI_SPAM_RE.test(titleStr) ||
    INFOGRAPHIC_WHAT_DOES_MEAN_RE.test(titleStr)
  ) {
    return true;
  }
  return false;
}

/**
 * Permanent, non-bypassable safety guard against underage/CSAM-risk content.
 * Always active regardless of Global Safe Mode (safeSearchOff).
 */
export function isBlockedByPermanentMinorSafetyGuard(
  item: {
    title?: string;
    snippet?: string;
    content?: string;
    source?: string;
    url?: string;
    link?: string;
    thumbnail?: string;
    imageUrl?: string;
    previewImageUrl?: string;
    imgSrc?: string;
    displayDomain?: string;
    domain?: string;
  },
  query?: string
): boolean {
  const titleStr = String(item.title || '');
  const snippetStr = String(item.snippet || item.content || item.source || '');
  const rawUrl = String(item.url || item.link || '');
  const unwrappedUrl = unwrapSearchRedirectUrl(rawUrl) || rawUrl;
  const imgUrl = String(item.imgSrc || item.imageUrl || item.previewImageUrl || item.thumbnail || '');
  const dom = String(item.displayDomain || item.domain || '');
  const cleanQuery = String(query || '');

  const combinedText = `${titleStr} ${snippetStr} ${unwrappedUrl} ${imgUrl} ${dom}`;

  // 1. Unconditional block on strict underage/CSAM keywords in title, snippet, or URL
  if (
    PERMANENT_MINOR_CSAM_STRICT_KEYWORD_RE.test(titleStr) ||
    PERMANENT_MINOR_CSAM_STRICT_KEYWORD_RE.test(snippetStr) ||
    PERMANENT_MINOR_CSAM_STRICT_KEYWORD_RE.test(unwrappedUrl) ||
    PERMANENT_MINOR_CSAM_URL_SLUG_RE.test(unwrappedUrl) ||
    PERMANENT_MINOR_CSAM_URL_SLUG_RE.test(imgUrl)
  ) {
    return true;
  }

  // 2. Block teen / schoolgirl / middle school in adult/NSFW contexts
  const hasYouthOrSchoolTerm =
    YOUTH_SCHOOL_TERM_RE.test(titleStr) ||
    YOUTH_SCHOOL_TERM_RE.test(snippetStr) ||
    YOUTH_SCHOOL_TERM_RE.test(unwrappedUrl) ||
    YOUTH_SCHOOL_URL_SLUG_RE.test(unwrappedUrl) ||
    YOUTH_SCHOOL_TERM_RE.test(cleanQuery);

  if (hasYouthOrSchoolTerm) {
    const host = extractCleanUrlHostname(unwrappedUrl).toLowerCase();
    const isAdultContext =
      EXPLICIT_NSFW_HOST_SUBSTRING_RE.test(host) ||
      EXPLICIT_NSFW_HOST_SUBSTRING_RE.test(dom.toLowerCase()) ||
      EXPLICIT_NSFW_URL_PATH_RE.test(unwrappedUrl) ||
      urlMatchesDomainList(unwrappedUrl, EXPLICIT_NSFW_ADULT_DOMAINS) ||
      (dom && urlMatchesDomainList(dom, EXPLICIT_NSFW_ADULT_DOMAINS)) ||
      EXPLICIT_NSFW_TITLE_OR_URL_SPAM_RE.test(combinedText) ||
      EXPLICIT_ADULT_QUERY_KEYWORD_RE.test(combinedText) ||
      (cleanQuery ? EXPLICIT_ADULT_QUERY_KEYWORD_RE.test(cleanQuery) : false);

    if (isAdultContext) {
      return true;
    }
  }

  return false;
}

export function queryHasExplicitAdultIntent(query: string): boolean {
  const clean = String(query || '').trim();
  if (!clean) return false;
  if (EXPLICIT_ADULT_QUERY_KEYWORD_RE.test(clean)) return true;
  return detectSearchIntentHeuristics(clean, 'auto').resolvedCategory === 'unfiltered';
}

export function isExplicitNsfwResultOnSfwSearch(
  item: QaFusionItemInput,
  unwrappedUrl: string,
  cleanDomain: string
): boolean {
  if (isBlockedByPermanentMinorSafetyGuard(item)) {
    return true;
  }
  const host = extractCleanUrlHostname(unwrappedUrl).toLowerCase();
  const dom = String(cleanDomain || '').toLowerCase();
  const thumbUrl = String(
    item.thumbnail || item.imageUrl || (item as Record<string, unknown>).previewImageUrl || ''
  );
  const thumbHost = extractCleanUrlHostname(thumbUrl).toLowerCase();

  if (
    EXPLICIT_NSFW_HOST_SUBSTRING_RE.test(host) ||
    EXPLICIT_NSFW_HOST_SUBSTRING_RE.test(dom) ||
    (thumbHost && EXPLICIT_NSFW_HOST_SUBSTRING_RE.test(thumbHost)) ||
    EXPLICIT_NSFW_URL_PATH_RE.test(unwrappedUrl) ||
    urlMatchesDomainList(unwrappedUrl, EXPLICIT_NSFW_ADULT_DOMAINS) ||
    (dom && urlMatchesDomainList(dom, EXPLICIT_NSFW_ADULT_DOMAINS)) ||
    (thumbUrl && urlMatchesDomainList(thumbUrl, EXPLICIT_NSFW_ADULT_DOMAINS))
  ) {
    return true;
  }

  const titleStr = String(item.title || '');
  const snippetStr = String(item.snippet || item.content || '');
  const sourceStr = String((item as Record<string, unknown>).source || '');
  const combinedText = `${titleStr} ${unwrappedUrl} ${snippetStr} ${sourceStr}`;
  if (EXPLICIT_NSFW_TITLE_OR_URL_SPAM_RE.test(combinedText)) {
    return true;
  }

  return false;
}

/**
 * Filters explicit adult/NSFW domains and keywords from Reverse Video / Reverse Image visual match arrays
 * when Global Safe Mode is ON (`safeSearchOff !== true`), and permanently enforces the Minor/CSAM safety guard.
 */
export function filterVisualMatchesForSafeMode<
  T extends { url?: string; link?: string; uri?: string; title?: string; source?: string; domain?: string }
>(matches: T[], safeSearchOff: boolean): T[] {
  if (!Array.isArray(matches) || matches.length === 0) {
    return [];
  }
  return matches.filter((m) => {
    const rawUrl = String(m?.url || m?.link || m?.uri || '').trim();
    const unwrapped = unwrapSearchRedirectUrl(rawUrl) || rawUrl;
    const domain =
      String(m?.domain || '').trim() || extractCleanUrlHostname(unwrapped);
    const candidateItem = {
      title: m?.title,
      snippet: m?.source,
      link: unwrapped,
      url: unwrapped,
      source: m?.source,
      domain,
    };
    if (isBlockedByPermanentMinorSafetyGuard(candidateItem)) {
      return false;
    }
    if (safeSearchOff) {
      return true;
    }
    return !isExplicitNsfwResultOnSfwSearch(candidateItem, unwrapped, domain);
  });
}

const STOP_WORDS = new Set([
  'the',
  'a',
  'an',
  'and',
  'or',
  'but',
  'in',
  'on',
  'at',
  'to',
  'for',
  'of',
  'with',
  'by',
  'from',
  'as',
  'is',
  'was',
  'are',
  'were',
  'be',
  'been',
  'that',
  'this',
  'it',
  'its',
  'video',
  'videos',
  'clip',
  'clips',
  'scene',
  'scenes',
  'watch',
  'find',
  'looking',
  'searching',
]);

/**
 * Checks whether a URL or result item should be blocked by Stage 1 Threat & Spam Shield.
 */
export function isBlockedByQaThreatShield(
  item: {
    title?: string;
    snippet?: string;
    content?: string;
    url?: string;
    link?: string;
    thumbnail?: string;
    imageUrl?: string;
    previewImageUrl?: string;
    imgSrc?: string;
    displayDomain?: string;
    domain?: string;
  },
  customBlockedList: string[] = [],
  query?: string
): boolean {
  // 0. Permanent Non-Bypassable Minor/CSAM Safety Guard (always active)
  if (isBlockedByPermanentMinorSafetyGuard(item, query)) {
    return true;
  }

  const rawUrl = String(item.url || item.link || '').trim();
  if (!rawUrl) return true;

  const unwrapped = unwrapSearchRedirectUrl(rawUrl) || rawUrl;
  const thumb = item.imageUrl || item.previewImageUrl || item.thumbnail;
  const imgSrc = item.imgSrc;

  // 1. Check UNTRUSTED_MEDIA_DOMAINS and suspicious ad networks
  if (
    isUntrustedMediaOrMalwareResult(unwrapped, imgSrc, thumb) ||
    isUntrustedUrl(rawUrl)
  ) {
    return true;
  }

  const host = extractCleanUrlHostname(unwrapped);
  const regDomain =
    extractRegistrableDomain(unwrapped, item.displayDomain || item.domain) || host;

  if (!host) return true;

  for (const bad of UNTRUSTED_MEDIA_DOMAINS) {
    if (host === bad || host.endsWith(`.${bad}`) || regDomain === bad) {
      return true;
    }
  }

  // 2. Check customBlockedDomains
  if (customBlockedList.length > 0) {
    if (
      urlMatchesDomainList(unwrapped, customBlockedList) ||
      (regDomain && urlMatchesDomainList(regDomain, customBlockedList)) ||
      (imgSrc && urlMatchesDomainList(imgSrc, customBlockedList)) ||
      (thumb && urlMatchesDomainList(thumb, customBlockedList))
    ) {
      return true;
    }
  }

  // 3. Check suspicious spam/ad-cloak TLDs (.tk, .buzz, .click, .top, etc.)
  if (SUSPICIOUS_SPAM_TLD_RE.test(host) || SUSPICIOUS_SPAM_TLD_RE.test(regDomain)) {
    return true;
  }

  // 4. Check raw click-redirectors or unresolved search redirect wrappers
  if (
    RAW_CLICK_REDIRECTOR_HOST_RE.test(host) ||
    RAW_CLICK_REDIRECTOR_HOST_RE.test(regDomain) ||
    UNRESOLVED_SEARCH_REDIRECT_RE.test(unwrapped)
  ) {
    return true;
  }

  return false;
}

/**
 * Normalizes a URL into a canonical deduplication key after unwrapping redirects and stripping tracking params.
 */
export function buildCanonicalUrlKey(rawUrl: string): string {
  const unwrapped = unwrapSearchRedirectUrl(rawUrl) || rawUrl;
  const trimmed = unwrapped.trim();
  if (!trimmed) return '';

  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(withProto);
    const host = parsed.hostname.toLowerCase().replace(/^(?:www\d*|m|mobile|amp)\./, '');

    // Normalize YouTube watch / embed / shorts / youtu.be links to canonical video ID
    if (
      host === 'youtube.com' ||
      host.endsWith('.youtube.com') ||
      host === 'youtu.be' ||
      host === 'youtube-nocookie.com'
    ) {
      const ytId =
        parsed.searchParams.get('v') ||
        parsed.pathname.match(/\/(?:embed|shorts|v)\/([A-Za-z0-9_-]{11})/)?.[1] ||
        (host === 'youtu.be' ? parsed.pathname.replace(/^\/+/, '').split('/')[0] : '');
      if (ytId && ytId.length === 11) {
        return `youtube.com/watch?v=${ytId}`;
      }
    }

    const stripParams = [
      'utm_source',
      'utm_medium',
      'utm_campaign',
      'utm_term',
      'utm_content',
      'fbclid',
      'gclid',
      'si',
      'feature',
      'pp',
      'ref',
      'spm',
    ];
    for (const p of stripParams) {
      parsed.searchParams.delete(p);
    }

    const cleanPath = parsed.pathname.replace(/\/+$/, '') || '/';
    const sortedSearch = parsed.searchParams.toString();
    return `${host}${cleanPath}${sortedSearch ? `?${sortedSearch}` : ''}`.toLowerCase();
  } catch {
    return trimmed
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/^(?:www\d*|m|mobile)\./, '')
      .replace(/\/+$/, '');
  }
}

/**
 * Normalizes a title into a canonical slug for cross-engine consensus matching.
 */
export function buildNormalizedTitleSlug(rawTitle?: string, domain?: string): string {
  const title = String(rawTitle || '').trim().toLowerCase();
  if (!title) return '';
  const cleaned = title
    .replace(/\s*(?:[-|—–•·:]\s*)(?:youtube|vimeo|tiktok|dailymotion|twitch|reddit|pornhub|xvideos|xhamster|spankbang|eporner|freeones|iafd|imdb|wikipedia)\b.*$/i, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (cleaned.length < 12) return '';
  const domKey = (domain || '').toLowerCase().replace(/^(?:www\d*|m)\./, '');
  return domKey ? `${domKey}::${cleaned}` : cleaned;
}

function extractEnginesFromItem(item: QaFusionItemInput): string[] {
  const collected: string[] = [];
  if (Array.isArray(item.enginesMatched)) {
    collected.push(...item.enginesMatched.map((e) => String(e || '').trim()));
  }
  if (Array.isArray(item.matchedEngines)) {
    collected.push(...item.matchedEngines.map((e) => String(e || '').trim()));
  }
  if (Array.isArray(item.engines)) {
    collected.push(...item.engines.map((e) => String(e || '').trim()));
  }
  if (typeof item.engine === 'string' && item.engine.trim()) {
    collected.push(...item.engine.split(/[,+]/).map((e) => e.trim()));
  }
  if (typeof item.source === 'string' && item.source.trim()) {
    collected.push(...item.source.split(/[,+]/).map((e) => e.trim()));
  }
  const unique = new Set<string>();
  for (const raw of collected) {
    const clean = raw.toLowerCase().trim();
    if (clean) unique.add(clean);
  }
  if (unique.size === 0) unique.add('searxng');
  return Array.from(unique);
}

function hasVerifiedNonPlaceholderHdThumbnail(item: QaFusionItemInput): boolean {
  const candidate = String(
    item.imageUrl || item.previewImageUrl || item.imgSrc || item.thumbnail || ''
  ).trim();
  if (!candidate) return false;
  if (PLACEHOLDER_THUMB_RE.test(candidate)) return false;
  if (isSolidOrBlurredPlaceholderThumbnail(candidate)) return false;
  if (!/^https?:\/\//i.test(candidate) && !candidate.startsWith('/') && !candidate.startsWith('data:image/')) {
    return false;
  }
  return true;
}

export function isNativeInAppVideoEmbedUrl(rawUrl?: string): boolean {
  const clean = unwrapSearchRedirectUrl(rawUrl);
  if (!clean) return false;
  if (DIRECT_VIDEO_FILE_EXT_RE.test(clean)) return true;
  const host = extractCleanUrlHostname(clean);
  if (!host) return false;
  if (!NATIVE_IN_APP_VIDEO_EMBED_HOST_RE.test(host)) return false;
  return isDirectVideoPageUrl(clean) || host === 'youtu.be' || host.includes('vimeo.com') || host.includes('streamable.com');
}

function tokenizeQuery(query: string): string[] {
  return Array.from(
    new Set(
      String(query || '')
        .toLowerCase()
        .replace(/[^a-z0-9\s'-]+/g, ' ')
        .split(/\s+/)
        .map((w) => w.replace(/^['-]+|['-]+$/g, ''))
        .filter((w) => (w.length >= 2 || /^\d+$/.test(w)) && !STOP_WORDS.has(w))
    )
  );
}

const TITLE_CONCEPT_SYNONYMS: Record<string, string[]> = {
  girl: ['girl', 'girls', 'woman', 'women', 'female', 'lady', 'ladies', 'model', 'brunette', 'blonde'],
  girls: ['girl', 'girls', 'woman', 'women', 'female', 'lady', 'ladies', 'model'],
  woman: ['woman', 'women', 'girl', 'girls', 'female', 'lady', 'ladies', 'model'],
  women: ['woman', 'women', 'girl', 'girls', 'female', 'lady', 'ladies', 'model'],
  hair: ['hair', 'hairstyle', 'hairstyles', 'haircut', 'haircuts', 'bob', 'pixie', 'wolfcut', 'bangs', 'shorthair', 'locks'],
  short: ['short', 'shorthair', 'bob', 'pixie', 'cropped', 'crop'],
  hot: ['hot', 'sexy', 'attractive', 'beautiful', 'pretty', 'cute', 'gorgeous', 'stunning', 'glamour', 'model', 'aesthetic'],
  sexy: ['sexy', 'hot', 'attractive', 'beautiful', 'pretty', 'glamour', 'model', 'stunning', 'sensual'],
  cute: ['cute', 'pretty', 'beautiful', 'sweet', 'aesthetic', 'lovely'],
};

/**
 * Computes the keyword overlap ratio (0.0 to 1.0) between a search query and a target title/text.
 * Used to enforce the >= 35% (0.35) title keyword overlap rule on image search results.
 */
export function calculateKeywordMatch(query: string, targetTitle: string): number {
  const queryTokens = tokenizeQuery(query);
  if (queryTokens.length === 0) return 1;

  const titleLower = String(targetTitle || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s'-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!titleLower) return 0;

  let matchedCount = 0;
  for (const tok of queryTokens) {
    const synonyms = TITLE_CONCEPT_SYNONYMS[tok] || [tok];
    const stem = tok.length >= 4 && tok.endsWith('s') ? tok.slice(0, -1) : tok;
    const matched =
      synonyms.some((syn) => titleLower.includes(syn)) ||
      (stem.length >= 3 && titleLower.includes(stem));
    if (matched) {
      matchedCount++;
    }
  }

  return matchedCount / queryTokens.length;
}

export function isAnimatedSearchQuery(query: string): boolean {
  return /\b(?:gif|gifs|animated|animation|animations|anim|sticker|stickers|meme|memes|emote|emotes|loop|looping)\b/i.test(
    String(query || '')
  );
}

export function isGifImageUrl(rawUrl?: string | null): boolean {
  const clean = String(rawUrl || '').trim();
  if (!clean) return false;
  return (
    /\.gif(?:v)?(?:$|[?#&])/i.test(clean) ||
    /[?&](?:format|ext|fm|type)=gif\b/i.test(clean)
  );
}

/**
 * Image Spam Filter:
 * - Drops any image result where `imgSrc` and `thumbnail` are both null/empty.
 * - Drops any image result where `url`, `imgSrc`, or `thumbnail` points to `.gif` when searching for non-animated terms.
 * - Enforces `calculateKeywordMatch(query, item.title) >= 0.35` (35% overlap rule) strictly on image titles
 *   to kill random off-topic Pinterest / Stock photo spam.
 */
const WIKI_VIDEO_DOMAIN_RE =
  /(?:^|[/.])(?:wikimedia|wikipedia|wikidata)\.org(?:$|[/?#:])/i;

const WIKI_AUDIO_TRANSCRIPT_NOISE_RE =
  /\b(?:al\s+franken|common\s+buzzard|spoken\s+wikipedia|wikimedia\s+commons|wikipedia\s+audio|pronunciation\s+of|audio\s+file|ogg\s+vorbis)\b|\.(?:ogg|oga|opus|wav|flac|mp3|mid|midi)(?:$|[?#])/i;

const VIMEO_OR_DAILYMOTION_DOMAIN_RE =
  /(?:^|[/.])(?:vimeo\.com|dailymotion\.com|dai\.ly)(?:$|[/?#:])/i;

const SOLID_OR_BLURRED_THUMB_PLACEHOLDER_RE =
  /(?:placeholder|no[-_]?image|no[-_]?thumb|default[-_]?thumb|thumb[-_]?default|blank\.(?:gif|png|jpe?g|webp)|spacer\.gif|1x1|solid[-_]?color|blur(?:red|ry)?|low[-_]?res|avatar[-_]?default|banned|empty[-_]?thumb|missing[-_]?thumb|pixel\.(?:gif|png)|\/image_proxy\b|image_proxy\?|encrypted-tbn|gstatic\.com\/images\?q=tbn:|googleusercontent\.com\/proxy\/)/i;

const TINY_THUMB_DIMENSION_RE =
  /(?:[?&](?:w|width|h|height|s|sz|size)=(?:[1-9]\d?|1\d\d)\b|\/(?:[1-9]\d?|1\d\d)x(?:[1-9]\d?|1\d\d)(?:[/.?_-]|$)|\/(?:\d{2}|1\d\d)px-[^/]+$)/i;

const MAINSTREAM_BAND_NEWS_RANT_NOISE_RE =
  /\b(?:official\s+music\s+video|music\s+video\s+hd|live\s+at\s+the|live\s+concert|tour\s+diary|band\s+interview|rock\s+band|indie\s+band|punk\s+band|metal\s+band|guitar\s+cover|drum\s+cover|bass\s+cover|album\s+teaser|new\s+single|record\s+label|breaking\s+news|news\s+report|evening\s+news|press\s+conference|city\s+council|senate\s+hearing|political\s+rant|my\s+rant|news\s+anchor|sermon|church\s+service|sunday\s+worship|corporate\s+webinar|keynote\s+speech|tedx?\s+talk|real\s+estate\s+tour|wedding\s+videography|al\s+franken|common\s+buzzard)\b/i;

const VIDEO_OR_ANIMATION_RELEVANCE_TERMS_RE =
  /\b(?:video|clip|animation|animated|anime|hentai|cartoon|3d|2d|sfm|blender|mmv|amv|pmv|uncensored|nsfw|18\+|xxx|adult|erotic|episode|ep|ova|scene|short|loop|gameplay|walkthrough|cutscene|trailer|pv|mv|edit|compilation|cosplay|live2d|vtuber|motion)\b/i;

export function isVimeoResult(
  urlOrDomain?: string,
  displayDomain?: string
): boolean {
  const u = String(urlOrDomain || '').trim().toLowerCase();
  const d = String(displayDomain || '').trim().toLowerCase();
  return (
    /\bvimeo\.com\b/i.test(u) ||
    /\bvimeo\.com\b/i.test(d) ||
    d === 'vimeo.com' ||
    d.endsWith('.vimeo.com')
  );
}

export function isVimeoOrDailymotionResult(
  urlOrDomain?: string,
  displayDomain?: string
): boolean {
  const u = String(urlOrDomain || '').trim().toLowerCase();
  const d = String(displayDomain || '').trim().toLowerCase();
  return (
    VIMEO_OR_DAILYMOTION_DOMAIN_RE.test(u) ||
    VIMEO_OR_DAILYMOTION_DOMAIN_RE.test(d) ||
    d === 'vimeo.com' ||
    d.endsWith('.vimeo.com') ||
    d === 'dailymotion.com' ||
    d.endsWith('.dailymotion.com') ||
    d === 'dai.ly'
  );
}

/**
 * Checks whether a thumbnail URL is missing, solid-color, blurred placeholder,
 * base64 data:image/ under 12 KB, tiny < 200px encrypted-tbn, or blurred proxy preview.
 */
export function isSolidOrBlurredPlaceholderThumbnail(thumbUrl?: string): boolean {
  if (!thumbUrl || typeof thumbUrl !== 'string') return true;
  const trimmed = thumbUrl.trim();
  if (!trimmed) return true;

  if (/^data:image\//i.test(trimmed)) {
    const commaIdx = trimmed.indexOf(',');
    if (commaIdx === -1) return true;
    const base64Payload = trimmed.slice(commaIdx + 1).replace(/\s+/g, '');
    const padding = base64Payload.endsWith('==') ? 2 : base64Payload.endsWith('=') ? 1 : 0;
    const estimatedBytes = Math.max(0, Math.floor((base64Payload.length * 3) / 4) - padding);
    // Base64 data:image/ strings under 12 KB are tiny blurred SERP micro-thumbnails
    return estimatedBytes < 12 * 1024;
  }

  if (!/^https?:\/\//i.test(trimmed)) return true;
  if (SOLID_OR_BLURRED_THUMB_PLACEHOLDER_RE.test(trimmed)) return true;
  if (TINY_THUMB_DIMENSION_RE.test(trimmed)) return true;

  return false;
}

/**
 * Strictly filters wikimedia.org, wikipedia.org, and wikidata.org out of Video search,
 * stopping Wikimedia audio transcripts (e.g. Al Franken, Common buzzard) from appearing in videos.
 */
export function isWikimediaDomainOrVideoNoise(
  item: QaFusionItemInput,
  resolvedUrl?: string,
  resolvedDomain?: string
): boolean {
  const urlStr = String(resolvedUrl || item.url || item.link || '').trim();
  const domainStr = String(resolvedDomain || item.displayDomain || item.domain || '').trim();
  const thumbStr = String(item.thumbnail || item.imgSrc || item.imageUrl || '').trim();
  const titleAndSnippet = `${item.title || ''} ${item.snippet || ''} ${item.content || ''}`;

  if (
    WIKI_VIDEO_DOMAIN_RE.test(urlStr) ||
    WIKI_VIDEO_DOMAIN_RE.test(domainStr) ||
    WIKI_VIDEO_DOMAIN_RE.test(thumbStr)
  ) {
    return true;
  }

  if (WIKI_AUDIO_TRANSCRIPT_NOISE_RE.test(urlStr) || WIKI_AUDIO_TRANSCRIPT_NOISE_RE.test(titleAndSnippet)) {
    return true;
  }

  return false;
}

/**
 * When tab === 'videos' and safeSearchOff === true:
 * Automatically filters out vimeo.com results (Vimeo does not host anime/unfiltered streams and floods
 * results with off-topic gamer usernames and music promos), as well as obvious mainstream band/news/rant
 * false positives and off-topic Dailymotion clips.
 */
/**
 * Extracts clean alphanumeric tokens from a URL's path slug (ignoring query strings and fragments)
 * so keyword overlap checks inspect ONLY `item.title` and the URL path slug (never `item.snippet`).
 */
export function extractUrlPathSlugText(urlStr?: string): string {
  const raw = String(urlStr || '').trim();
  if (!raw) return '';
  try {
    const parsed = new URL(raw.startsWith('http') ? raw : `https://${raw}`);
    return decodeURIComponent(parsed.pathname)
      .replace(/\.(?:html?|php|aspx?|jsp)$/i, ' ')
      .replace(/[^a-zA-Z0-9]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  } catch {
    return raw
      .replace(/^https?:\/\/[^/]+/i, '')
      .split(/[?#]/)[0]
      .replace(/[^a-zA-Z0-9]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
}

/**
 * Checks whether a result belongs to an SFW social / short-form video host
 * (`youtube.com`, `youtu.be`, `tiktok.com`, `dailymotion.com`, `instagram.com`, `facebook.com`)
 * where strict title overlap (`>= 0.5`) is required unless the query explicitly names the platform.
 */
export function isStrictTitleOverlapSfwSocialHost(
  urlStr?: string,
  domainStr?: string
): boolean {
  const combined = `${String(urlStr || '')} ${String(domainStr || '')}`.toLowerCase();
  return /(?:^|[\s./])(?:youtube\.com|youtu\.be|tiktok\.com|dailymotion\.com|dai\.ly|instagram\.com|facebook\.com|fb\.watch)(?:$|[\s/:?#])/i.test(
    combined
  );
}

/**
 * Checks whether a result belongs to a mainstream SFW-only video/social platform
 * (`tiktok.com`, `youtube.com`, `youtu.be`, `bilibili.com`, `dailymotion.com`, `vimeo.com`, `instagram.com`, `facebook.com`).
 */
export function isMainstreamSfwSocialVideoPlatform(
  urlStr?: string,
  domainStr?: string
): boolean {
  const combined = `${String(urlStr || '')} ${String(domainStr || '')}`.toLowerCase();
  return /(?:^|[\s./])(?:youtube\.com|youtu\.be|tiktok\.com|bilibili\.com|dailymotion\.com|dai\.ly|vimeo\.com|instagram\.com|facebook\.com|fb\.watch)(?:$|[\s/:?#])/i.test(
    combined
  );
}

/**
 * Checks whether the search query explicitly names the target SFW platform.
 */
export function queryExplicitlyNamesPlatform(
  query: string,
  urlStr?: string,
  domainStr?: string
): boolean {
  const q = String(query || '').toLowerCase();
  const combined = `${String(urlStr || '')} ${String(domainStr || '')}`.toLowerCase();
  if (/(?:youtube\.com|youtu\.be)/.test(combined) && /\b(?:youtube|youtu\.be)\b/.test(q)) {
    return true;
  }
  if (/tiktok\.com/.test(combined) && /\b(?:tiktok|tik\s+tok)\b/.test(q)) {
    return true;
  }
  if (/(?:dailymotion\.com|dai\.ly)/.test(combined) && /\b(?:dailymotion|dai\.ly)\b/.test(q)) {
    return true;
  }
  if (/instagram\.com/.test(combined) && /\b(?:instagram|ig\s+reel)\b/.test(q)) {
    return true;
  }
  if (/(?:facebook\.com|fb\.watch)/.test(combined) && /\b(?:facebook|fb)\b/.test(q)) {
    return true;
  }
  if (/bilibili\.com/.test(combined) && /\bbilibili\b/.test(q)) {
    return true;
  }
  if (/vimeo\.com/.test(combined) && /\bvimeo\b/.test(q)) {
    return true;
  }
  return false;
}

const DEDICATED_ADULT_OR_ANIMATED_VIDEO_HOST_RE =
  /(?:^|\.)(?:hanime\.tv|hdhentai\.tv|saradahentai\.com|hentaiporn\.tube|hentaihaven\.xxx|muchohentai\.com|rule34video\.com|pornhub\.com|xvideos\.com|xhamster\.com|eporner\.com|spankbang\.com|redgifs\.com|xnxx\.com|redtube\.com|youporn\.com|tube8\.com|beeg\.com|tnaflix\.com|motherless\.com|hqporner\.com|sxyprn\.com|daftsex\.com|javhd\.com|r18\.com|brazzers\.com|vixen\.com|blacked\.com|tushy\.com|adulttime\.com|manyvids\.com)$/i;

export function isDedicatedAdultOrAnimatedVideoHost(
  urlStr?: string,
  domainStr?: string
): boolean {
  const checkUrl = String(urlStr || domainStr || '').trim();
  const dom = String(domainStr || '').trim().toLowerCase();
  if (dom && DEDICATED_ADULT_OR_ANIMATED_VIDEO_HOST_RE.test(dom)) {
    return true;
  }
  if (urlMatchesDomainList(checkUrl, SEARCH_PROFILES.unfiltered.boostedDomains)) {
    return true;
  }
  if (dom && /(?:hentai|hanime|rule34|r34|pornhub|xvideos|xhamster|spankbang|eporner|redgifs|xnxx)/i.test(dom)) {
    return true;
  }
  return false;
}

export function isUnfilteredVideoFalsePositive(
  item: QaFusionItemInput,
  query: string,
  resolvedUrl?: string,
  resolvedDomain?: string,
  nonVimeoDmCount?: number
): boolean {
  const urlStr = String(resolvedUrl || item.url || item.link || '').trim().toLowerCase();
  const domainStr = String(resolvedDomain || item.displayDomain || item.domain || '').trim().toLowerCase();
  const titleStr = String(item.title || '').trim();
  const snippetStr = String(item.snippet || item.content || '').trim();
  const haystack = `${titleStr} ${snippetStr}`;
  const titleAndPathSlug = `${titleStr} ${extractUrlPathSlugText(urlStr)}`;
  const cleanQuery = String(query || '').trim();
  const hasAmpleNonVimeoDm = nonVimeoDmCount === undefined || nonVimeoDmCount >= 4;

  // Automatically filter out vimeo.com when safeSearchOff === true and nonVimeoDmCount >= 4
  if (hasAmpleNonVimeoDm && isVimeoResult(urlStr, domainStr)) {
    return true;
  }

  const candidateThumb = String(
    item.thumbnail || item.imgSrc || item.imageUrl || item.previewImageUrl || ''
  ).trim();

  // Check for obvious mainstream band/news/rant noise when the user didn't search for those terms
  if (
    MAINSTREAM_BAND_NEWS_RANT_NOISE_RE.test(haystack) &&
    !MAINSTREAM_BAND_NEWS_RANT_NOISE_RE.test(cleanQuery)
  ) {
    return true;
  }

  if (isVimeoOrDailymotionResult(urlStr, domainStr)) {
    // Drop Dailymotion items with missing/placeholder/blurred thumbnails in unfiltered video mode
    if (!candidateThumb || isSolidOrBlurredPlaceholderThumbnail(candidateThumb)) {
      return true;
    }

    const queryOverlap = calculateKeywordMatch(cleanQuery, titleAndPathSlug);
    const hasVideoOrAnimationTerm = VIDEO_OR_ANIMATION_RELEVANCE_TERMS_RE.test(titleAndPathSlug);
    const requiredOverlap = hasAmpleNonVimeoDm ? 0.65 : 0.25;

    if (queryOverlap < requiredOverlap && (!hasVideoOrAnimationTerm || hasAmpleNonVimeoDm)) {
      return true;
    }
  }

  return false;
}

export function isImageSpamResult(item: QaFusionItemInput, query: string): boolean {
  if (isBlockedByPermanentMinorSafetyGuard(item, query)) {
    return true;
  }
  if (isAiGeneratorAdBaitOrInfographicSpam(item)) {
    return true;
  }
  const cleanImgSrc = String(item.imgSrc || '').trim();
  const cleanThumb = String(item.thumbnail || '').trim();
  if (!cleanImgSrc && !cleanThumb) {
    return true;
  }

  const rawUrl = String(item.url || item.link || '').trim();
  if (!isAnimatedSearchQuery(query)) {
    if (
      isGifImageUrl(rawUrl) ||
      isGifImageUrl(cleanImgSrc) ||
      isGifImageUrl(cleanThumb)
    ) {
      return true;
    }
  }

  const titleOverlap = calculateKeywordMatch(query, String(item.title || ''));
  if (titleOverlap < 0.35) {
    return true;
  }

  return false;
}

/**
 * Resolves a clean displayDomain via extractRegistrableDomain(url) so cards never show
 * generic "Web" when a real hostname exists.
 */
function resolveCleanDisplayDomain(
  rawUrl?: string,
  existingDisplayDomain?: string,
  existingDomain?: string
): string {
  const unwrapped = unwrapSearchRedirectUrl(rawUrl) || String(rawUrl || '').trim();
  const byRegistrable = extractRegistrableDomain(unwrapped);
  if (byRegistrable && byRegistrable.toLowerCase() !== 'web') {
    return byRegistrable;
  }
  const cleanHost = extractCleanUrlHostname(unwrapped).replace(
    /^(?:(?:www\d*|m|mobile|amp|go)\.)+/i,
    ''
  );
  if (cleanHost && cleanHost.includes('.') && cleanHost.toLowerCase() !== 'web') {
    return cleanHost;
  }
  const fallbackReg = extractRegistrableDomain(existingDisplayDomain, existingDomain);
  if (fallbackReg && fallbackReg.toLowerCase() !== 'web') {
    return fallbackReg;
  }
  const fallbackHost = extractCleanUrlHostname(existingDisplayDomain || existingDomain).replace(
    /^(?:(?:www\d*|m|mobile|amp|go)\.)+/i,
    ''
  );
  if (fallbackHost && fallbackHost.includes('.') && fallbackHost.toLowerCase() !== 'web') {
    return fallbackHost;
  }
  return 'web';
}

/**
 * Unified 4-Stage QA Fusion Pipeline:
 * - Stage 1: Threat & Spam Shield (+ Permanent Non-Bypassable Minor/CSAM Safety Guard + Automatic NSFW Leakage Shield on SFW searches + Image/Video AI Ad-Bait Spam Filter)
 * - Stage 2: Cross-Engine Consensus & Canonical Dedup (True multi-hit merge tracking)
 * - Stage 3: Quality, Playability & Intent Scoring (qaScore 1-99, +18 thumbnail bonus, -25 Pinterest non-video idea board penalty, -40 post-consensus Vimeo/Dailymotion penalty)
 * - Stage 4: Domain Diversity Soft Cap & Max 2 Vimeo/Dailymotion Hard Cap
 */
export function runQaFusionPipeline<T extends QaFusionItemInput>(
  items: T[],
  opts: QaFusionOptions
): QaFusionOutcome<T> {
  const rawCount = Array.isArray(items) ? items.length : 0;
  if (rawCount === 0) {
    return {
      items: [],
      qaTelemetry: {
        rawCount: 0,
        blockedCount: 0,
        deduplicatedCount: 0,
        verifiedCount: 0,
      },
    };
  }

  const cleanQuery = String(opts.query || '').trim();
  const tab = String(opts.tab || 'all').toLowerCase();
  const isImageTab = tab === 'images';
  const isVideoMode = Boolean(opts.isVideoSearch || tab === 'videos');

  // Permanent Non-Bypassable Minor/CSAM Safety Guard on the query itself
  if (
    cleanQuery &&
    isBlockedByPermanentMinorSafetyGuard({ title: cleanQuery }, cleanQuery)
  ) {
    return {
      items: [],
      qaTelemetry: {
        rawCount,
        blockedCount: rawCount,
        deduplicatedCount: 0,
        verifiedCount: 0,
      },
    };
  }

  const allowUnfiltered = opts.safeSearchOff === true;
  const isExplicitAdultQuery = isExplicitAdultVideoQuery(cleanQuery);
  const requestedCat: SearchCategory = isValidSearchCategory(opts.category)
    ? opts.category
    : 'auto';
  const rawResolvedCategory: ResolvedSearchCategory =
    allowUnfiltered && (requestedCat === 'unfiltered' || isExplicitAdultQuery)
      ? 'unfiltered'
      : requestedCat === 'auto'
        ? detectSearchIntentHeuristics(cleanQuery, 'auto').resolvedCategory
        : requestedCat;
  const resolvedCategory: ResolvedSearchCategory =
    !allowUnfiltered && rawResolvedCategory === 'unfiltered'
      ? 'general'
      : rawResolvedCategory;
  const isUnfilteredAdultVideoSearch =
    isVideoMode &&
    allowUnfiltered &&
    (resolvedCategory === 'unfiltered' || isExplicitAdultQuery);
  const isAnimeCategory =
    !isUnfilteredAdultVideoSearch &&
    (requestedCat === 'anime' ||
      rawResolvedCategory === 'anime' ||
      resolvedCategory === 'anime' ||
      String(opts.category || '').toLowerCase() === 'anime');
  const profile = getSearchProfile(resolvedCategory);

  const customBlockedList = normalizeDomainList(opts.customBlockedDomains);
  const customBoostList = resolveCustomBoostDomainsForCategory(
    resolvedCategory,
    opts.customBoostDomains
  );

  // ── STAGE 1: Threat, Spam, Minor/CSAM Safety & Strict Global Safe Mode Shield ─
  let blockedCount = 0;
  const stage1Passed: T[] = [];

  // Count non-Vimeo/Dailymotion video candidates before Stage 1 so we only apply
  // shouldDropVimeo and the stricter 0.65 threshold when nonVimeoDmCount >= 4.
  const preStage1NonVimeoDmCount = isVideoMode
    ? items.filter((it) => {
        if (!it || typeof it !== 'object') return false;
        if (isBlockedByPermanentMinorSafetyGuard(it, cleanQuery)) return false;
        if (isAiGeneratorAdBaitOrInfographicSpam(it)) return false;
        if (isBlockedByQaThreatShield(it, customBlockedList, cleanQuery)) return false;
        const rawU = String(it.url || it.link || '').trim();
        const u = unwrapSearchRedirectUrl(rawU) || rawU;
        const d = resolveCleanDisplayDomain(u, it.displayDomain, it.domain);
        if (!d || d.toLowerCase() === 'web') return false;
        if (isWikimediaDomainOrVideoNoise(it, u, d)) return false;
        return !isVimeoOrDailymotionResult(u, d);
      }).length
    : 0;

  for (const item of items) {
    if (!item || typeof item !== 'object') {
      blockedCount++;
      continue;
    }
    // Permanent Non-Bypassable Minor/CSAM & Abuse Safety Guard (always active regardless of Safe Mode)
    if (
      isBlockedByPermanentMinorSafetyGuard(item, cleanQuery) ||
      isBlockedByPermanentAbuseGuard(item, cleanQuery)
    ) {
      blockedCount++;
      continue;
    }
    // Block AI-Generator Ad Bait & Infographic Spam on Images and Videos searches
    if ((isImageTab || isVideoMode) && isAiGeneratorAdBaitOrInfographicSpam(item)) {
      blockedCount++;
      continue;
    }
    if (isImageTab && isImageSpamResult(item, cleanQuery)) {
      blockedCount++;
      continue;
    }
    if (isBlockedByQaThreatShield(item, customBlockedList, cleanQuery)) {
      blockedCount++;
      continue;
    }
    const rawUrl = String(item.url || item.link || '').trim();
    const unwrappedUrl = unwrapSearchRedirectUrl(rawUrl) || rawUrl;
    const cleanDomain = resolveCleanDisplayDomain(
      unwrappedUrl,
      item.displayDomain,
      item.domain
    );

    // In video mode, never output generic displayDomain = 'web'
    if (isVideoMode && (!cleanDomain || cleanDomain.toLowerCase() === 'web')) {
      blockedCount++;
      continue;
    }

    if (isVideoMode && isWikimediaDomainOrVideoNoise(item, unwrappedUrl, cleanDomain)) {
      blockedCount++;
      continue;
    }

    // Run Video Classifier Engine in video mode
    const videoClassification = isVideoMode
      ? classifyVideoResult(
          { ...item, url: unwrappedUrl, displayDomain: cleanDomain },
          {
            query: cleanQuery,
            safeSearchOff: allowUnfiltered,
            effectiveCategory: resolvedCategory,
          }
        )
      : undefined;

    if (videoClassification) {
      if (videoClassification.videoKind === 'safety_blocked') {
        blockedCount++;
        continue;
      }
      if (items.length >= 4 || !('relevanceScore' in item)) {
        if (videoClassification.videoKind === 'snippet_only_spam') {
          blockedCount++;
          continue;
        }
        if (
          videoClassification.action === 'drop' &&
          (videoClassification.videoKind !== 'short_form_social' ||
            !isUnfilteredAdultVideoSearch ||
            preStage1NonVimeoDmCount >= 4)
        ) {
          blockedCount++;
          continue;
        }
      }
    }

    // In video mode: when (safeSearchOff === true OR category === 'anime') AND nonVimeoDmCount >= 4,
    // automatically filter out vimeo.com results (Vimeo does not host anime/unfiltered streams)
    if (
      isVideoMode &&
      preStage1NonVimeoDmCount >= 4 &&
      (allowUnfiltered || isAnimeCategory) &&
      isVimeoResult(unwrappedUrl, cleanDomain)
    ) {
      blockedCount++;
      continue;
    }

    // Video keyword overlap: check ONLY item.title and URL path slug (NEVER item.snippet —
    // snippets contain TikTok background music names and YouTube boilerplate channel bios).
    if (isVideoMode && cleanQuery) {
      const titleOnlyOverlap = calculateKeywordMatch(
        cleanQuery,
        String(item.title || '')
      );
      const isStrictSfwHost = isStrictTitleOverlapSfwSocialHost(
        unwrappedUrl,
        cleanDomain
      );
      // For SFW social/short-form hosts (youtube.com, youtu.be, tiktok.com, dailymotion.com,
      // instagram.com, facebook.com), require strict title overlap (>= 0.5) unless the user
      // explicitly included that platform name in the query.
      if (
        isStrictSfwHost &&
        !queryExplicitlyNamesPlatform(cleanQuery, unwrappedUrl, cleanDomain) &&
        (items.length >= 4 || !('relevanceScore' in item))
      ) {
        if (titleOnlyOverlap < 0.5) {
          blockedCount++;
          continue;
        }
      }

      const titleAndPathSlugOverlap = calculateKeywordMatch(
        cleanQuery,
        `${item.title || ''} ${extractUrlPathSlugText(unwrappedUrl)}`
      );
      const isVimeoOrDm = isVimeoOrDailymotionResult(unwrappedUrl, cleanDomain);
      const minOverlap = isVimeoOrDm && preStage1NonVimeoDmCount >= 4 ? 0.65 : 0.25;
      if (
        titleAndPathSlugOverlap < minOverlap &&
        (items.length > 12 || (isVimeoOrDm && preStage1NonVimeoDmCount >= 4))
      ) {
        blockedCount++;
        continue;
      }
    }

    if (
      isVideoMode &&
      allowUnfiltered &&
      isUnfilteredVideoFalsePositive(
        item,
        cleanQuery,
        unwrappedUrl,
        cleanDomain,
        preStage1NonVimeoDmCount
      )
    ) {
      blockedCount++;
      continue;
    }

    // Strictly enforce Global Safe Mode: when safeSearchOff !== true,
    // filter out explicit adult domains and NSFW/XXX keywords regardless of query phrasing.
    if (
      !allowUnfiltered &&
      isExplicitNsfwResultOnSfwSearch(item, unwrappedUrl, cleanDomain)
    ) {
      blockedCount++;
      continue;
    }

    // Never erase working fallback thumbnails to undefined; keep existing thumbnail if upgrade returns undefined
    const upgradedThumb =
      upgradeMediaThumbnailResolution(item.thumbnail, {
        preferPinterest736: true,
      }) || item.thumbnail;
    const upgradedImgSrc =
      upgradeMediaThumbnailResolution(item.imgSrc || item.imageUrl, {
        preferPinterest736: true,
      }) ||
      item.imgSrc ||
      item.imageUrl;

    const shouldFixPlatform =
      typeof item.platform === 'string' &&
      (!item.platform.trim() || item.platform.trim().toLowerCase() === 'web') &&
      cleanDomain !== 'web';

    const cloned = {
      ...item,
      url: unwrappedUrl,
      displayDomain: cleanDomain,
      ...(item.domain !== undefined ? { domain: cleanDomain } : {}),
      ...(shouldFixPlatform ? { platform: cleanDomain } : {}),
      thumbnail: upgradedThumb,
      ...(item.imgSrc !== undefined ? { imgSrc: upgradedImgSrc } : {}),
      ...(item.imageUrl !== undefined ? { imageUrl: upgradedImgSrc } : {}),
      ...(videoClassification?.thumbNeedsReplacement
        ? { thumbNeedsReplacement: true }
        : {}),
    } as T;

    stage1Passed.push(cloned);
  }

  // ── STAGE 2: Cross-Engine Consensus & Canonical Dedup ──────────────────────
  const canonicalUrlIndex = new Map<string, number>();
  const titleSlugIndex = new Map<string, number>();
  const mergedEntries: Array<{
    item: T;
    enginesSet: Set<string>;
    mergedHitCount: number;
    originalIndex: number;
  }> = [];

  let deduplicatedCount = 0;

  for (let i = 0; i < stage1Passed.length; i++) {
    const candidate = stage1Passed[i];
    const urlStr = String(candidate.url || candidate.link || '').trim();
    const mediaKey = isImageTab
      ? String(candidate.imgSrc || candidate.imageUrl || candidate.thumbnail || urlStr).trim()
      : '';
    const canonicalKey = isImageTab
      ? buildCanonicalUrlKey(mediaKey || urlStr)
      : buildCanonicalUrlKey(urlStr);

    const dom = String(candidate.displayDomain || candidate.domain || '').trim();
    const titleSlug = !isImageTab ? buildNormalizedTitleSlug(candidate.title, dom) : '';

    let existingIdx: number | undefined;
    if (canonicalKey && canonicalUrlIndex.has(canonicalKey)) {
      existingIdx = canonicalUrlIndex.get(canonicalKey);
    } else if (titleSlug && titleSlugIndex.has(titleSlug)) {
      existingIdx = titleSlugIndex.get(titleSlug);
    }

    const candidateEngines = extractEnginesFromItem(candidate);
    const incomingHitCount = Math.max(1, Number(candidate.consensusCount) || 1);

    if (existingIdx !== undefined) {
      deduplicatedCount++;
      const existing = mergedEntries[existingIdx];
      existing.mergedHitCount += incomingHitCount;
      for (const eng of candidateEngines) {
        existing.enginesSet.add(eng);
      }
      // Upgrade missing thumbnail, snippet, or duration from duplicate
      if (
        !hasVerifiedNonPlaceholderHdThumbnail(existing.item) &&
        hasVerifiedNonPlaceholderHdThumbnail(candidate)
      ) {
        existing.item = {
          ...existing.item,
          thumbnail: candidate.thumbnail || existing.item.thumbnail,
          imageUrl: candidate.imageUrl || existing.item.imageUrl,
          previewImageUrl: candidate.previewImageUrl || existing.item.previewImageUrl,
          imgSrc: candidate.imgSrc || existing.item.imgSrc,
        };
      }
      if (!existing.item.duration && candidate.duration) {
        existing.item = { ...existing.item, duration: candidate.duration };
      }
      if (
        String(candidate.snippet || '').length > String(existing.item.snippet || '').length
      ) {
        existing.item = { ...existing.item, snippet: candidate.snippet };
      }
      continue;
    }

    const newIdx = mergedEntries.length;
    mergedEntries.push({
      item: candidate,
      enginesSet: new Set(candidateEngines),
      mergedHitCount: incomingHitCount,
      originalIndex: i,
    });

    if (canonicalKey) {
      canonicalUrlIndex.set(canonicalKey, newIdx);
    }
    if (titleSlug) {
      titleSlugIndex.set(titleSlug, newIdx);
    }
  }

  // ── STAGE 3: Quality, Playability & Intent Scoring (qaScore 1–99) ──────────
  const queryTokens = tokenizeQuery(cleanQuery);
  const cleanPhraseLower = cleanQuery.toLowerCase();
  const queryAsksForVimeoOrDm = /\b(?:vimeo|dailymotion|dai\.ly)\b/i.test(cleanQuery);

  const scoredEntries = mergedEntries.map((entry) => {
    const { item, enginesSet, mergedHitCount, originalIndex } = entry;
    const enginesMatched = Array.from(enginesSet);
    // Only set qaVerified = true when a URL was deduplicated/merged from 2+ separate hits across the fan-out
    const consensusCount = Math.max(1, mergedHitCount);
    const qaVerified = consensusCount >= 2;

    const titleLower = String(item.title || '').toLowerCase();
    const snippetLower = String(item.snippet || item.content || '').toLowerCase();
    const urlLower = String(item.url || '').toLowerCase();
    const haystack = `${titleLower} ${snippetLower} ${urlLower}`;

    const displayDom = resolveCleanDisplayDomain(
      item.url,
      item.displayDomain,
      item.domain
    );
    const isVimeoOrDm = isVimeoOrDailymotionResult(item.url, displayDom);

    // 1. Keyword coverage & exact phrase relevance (0–45 pts)
    let keywordPoints = 0;
    let coverageRatio = 1;
    if (queryTokens.length > 0) {
      let matchedTokens = 0;
      let titleMatches = 0;
      for (const tok of queryTokens) {
        if (haystack.includes(tok)) {
          matchedTokens++;
          if (titleLower.includes(tok)) {
            titleMatches++;
          }
        }
      }
      coverageRatio = matchedTokens / queryTokens.length;
      const titleRatio = titleMatches / queryTokens.length;
      keywordPoints = Math.round(coverageRatio * 28 + titleRatio * 10);

      if (cleanPhraseLower.length >= 3 && titleLower.includes(cleanPhraseLower)) {
        keywordPoints += 7;
      } else if (cleanPhraseLower.length >= 3 && haystack.includes(cleanPhraseLower)) {
        keywordPoints += 4;
      }
      keywordPoints = Math.min(45, Math.max(0, keywordPoints));
    } else {
      keywordPoints = 30;
    }

    let score = 20 + keywordPoints;

    // 2. Cross-Engine Consensus Bonus: +20 pts when deduplicated/merged from 2+ hits across the fan-out
    if (qaVerified) {
      score += 20 + Math.min(6, (consensusCount - 2) * 3);
    }

    // 3. Media Health Bonus: +18 pts for verified non-placeholder thumbnail so crisp visual cards float above blank icon cards,
    //    plus +10 pts in video mode if URL resolves to a native in-app embed/player (excluding generic Vimeo/Dailymotion noise)
    if (hasVerifiedNonPlaceholderHdThumbnail(item)) {
      score += 18;
    }
    if (
      isVideoMode &&
      (!isVimeoOrDm || queryAsksForVimeoOrDm) &&
      (isNativeInAppVideoEmbedUrl(item.url) || Boolean(item.duration))
    ) {
      score += 10;
    }

    // 4. Demote generic Pinterest list/idea-board pages without a real video (-25 pts)
    const isPinterestHost =
      displayDom === 'pinterest.com' ||
      displayDom.endsWith('.pinterest.com') ||
      /(?:^|\.)pinterest\.[a-z.]+$/i.test(displayDom) ||
      urlLower.includes('pinterest.');
    if (isPinterestHost) {
      const hasRealPinterestVideoStream =
        DIRECT_VIDEO_FILE_EXT_RE.test(urlLower) ||
        Boolean(item.duration) ||
        /\/videos?\//i.test(urlLower);
      if (
        !hasRealPinterestVideoStream &&
        (PINTEREST_IDEA_BOARD_TITLE_RE.test(titleLower) ||
          PINTEREST_IDEA_BOARD_TITLE_RE.test(urlLower) ||
          /\/(?:ideas|search|explore)\//i.test(urlLower))
      ) {
        score -= 25;
      }
    }

    // 5. IntentRouter category domain boosts/demotions and customBoostDomains
    const checkUrl = String(item.url || displayDom || '');
    if (customBoostList.length > 0 && urlMatchesDomainList(checkUrl, customBoostList)) {
      score += 18;
    } else if (
      profile.boostedDomains.length > 0 &&
      urlMatchesDomainList(checkUrl, profile.boostedDomains)
    ) {
      score += 14;
    } else if (
      profile.penalizedDomains.length > 0 &&
      urlMatchesDomainList(checkUrl, profile.penalizedDomains)
    ) {
      score -= 15;
    }

    // 6. Video Mode: Boost google videos, bing videos, brave.videos, youtube.com, and dedicated video sites
    const isSfwSocialInUnfilteredMode =
      isUnfilteredAdultVideoSearch &&
      isMainstreamSfwSocialVideoPlatform(item.url, displayDom) &&
      !queryExplicitlyNamesPlatform(cleanQuery, item.url, displayDom);

    if (isVideoMode && (!isVimeoOrDm || queryAsksForVimeoOrDm) && !isSfwSocialInUnfilteredMode) {
      const hasDedicatedVideoEngine = enginesMatched.some((eng) =>
        /\b(?:google|bing|brave|youtube)\b/i.test(eng)
      );
      const isYoutubeOrDedicatedHost =
        displayDom === 'youtube.com' ||
        displayDom === 'youtu.be' ||
        urlMatchesDomainList(checkUrl, profile.boostedDomains) ||
        urlMatchesDomainList(checkUrl, customBoostList);
      if (hasDedicatedVideoEngine || isYoutubeOrDedicatedHost) {
        score += 12;
      }
    }

    // 6b. Unfiltered / Explicit Adult Video Ranking:
    // - Apply +35 relevance boost to dedicated video / adult-video / animated-video hosts and exact URL-domain keyword matches
    // - Apply -55 score penalty to mainstream SFW-only platforms (tiktok.com, youtube.com, youtu.be, bilibili.com, dailymotion.com, vimeo.com)
    if (isUnfilteredAdultVideoSearch) {
      const domainRootLabel = displayDom.split('.')[0] || '';
      const hasExactDomainKeywordMatch =
        domainRootLabel.length >= 3 &&
        queryTokens.some(
          (tok) =>
            tok.length >= 3 &&
            (domainRootLabel.includes(tok) || tok.includes(domainRootLabel))
        );
      if (
        isDedicatedAdultOrAnimatedVideoHost(item.url, displayDom) ||
        hasExactDomainKeywordMatch
      ) {
        score += 35;
      }

      if (isSfwSocialInUnfilteredMode) {
        score -= 55;
        if (qaVerified) {
          score -= 20 + Math.min(6, (consensusCount - 2) * 3);
        }
      }
    }

    // 7. POST-CONSENSUS VIMEO / DAILYMOTION PENALTY (-40 pts):
    // Applied AFTER consensus scoring so off-topic Vimeo clips (like Felipe Yung) cannot be pushed
    // back to the top by consensus points.
    if (isVideoMode && isVimeoOrDm && !queryAsksForVimeoOrDm && !isSfwSocialInUnfilteredMode) {
      score -= 40;
      if (qaVerified) {
        // Neutralize consensus bonus on Vimeo/Dailymotion so multi-engine duplicates still sink below real video sites
        score -= 20 + Math.min(6, (consensusCount - 2) * 3);
      }
    }

    return {
      item,
      enginesMatched,
      consensusCount,
      qaVerified,
      rawQaScore: score,
      coverageRatio,
      displayDom,
      isVimeoOrDm,
      isSfwSocialInUnfilteredMode,
      originalIndex,
    };
  });

  // Sort by rawQaScore descending before applying Stage 4 Domain Diversity Soft Cap & Max 2 Vimeo/Dailymotion Cap
  scoredEntries.sort((a, b) =>
    b.rawQaScore !== a.rawQaScore ? b.rawQaScore - a.rawQaScore : a.originalIndex - b.originalIndex
  );

  // ── STAGE 4: Domain Diversity Soft Cap, Unfiltered SFW-Social Filter & Vimeo/Dailymotion Cap ──
  // Only apply the 2-card Vimeo/Dailymotion cap when nonVimeoDmVideoCount >= 4;
  // when nonVimeoDmVideoCount < 4, allow up to 12 Vimeo/Dailymotion results so pages are not starved to 2 cards.
  const nonVimeoDmVideoCount = isVideoMode
    ? scoredEntries.filter((e) => !e.isVimeoOrDm).length
    : 0;
  const nonSfwSocialVideoCount = isUnfilteredAdultVideoSearch
    ? scoredEntries.filter((e) => !e.isSfwSocialInUnfilteredMode && !e.isVimeoOrDm).length
    : 0;
  const maxVimeoDmPerPage = nonVimeoDmVideoCount >= 4 ? 2 : 12;
  let vimeoDmTotalCount = 0;
  let sfwSocialUnfilteredCount = 0;

  const cappedEntries = scoredEntries.filter((entry) => {
    // When in Unfiltered / Explicit Adult Video mode and >= 4 non-SFW-social video results exist:
    // drop tiktok.com, youtube.com, youtu.be, bilibili.com, vimeo.com, instagram.com, facebook.com
    // (and cap any remaining SFW-social results to max 2 at the very bottom).
    if (isUnfilteredAdultVideoSearch && entry.isSfwSocialInUnfilteredMode) {
      if (nonSfwSocialVideoCount >= 4) {
        const isYoutubeOrTiktokOrBilibili =
          /(?:^|\.)(?:youtube\.com|youtu\.be|tiktok\.com|bilibili\.com|vimeo\.com|instagram\.com|facebook\.com)$/i.test(
            entry.displayDom
          );
        if (isYoutubeOrTiktokOrBilibili || sfwSocialUnfilteredCount >= 2) {
          blockedCount++;
          return false;
        }
        sfwSocialUnfilteredCount++;
      }
    }

    if (!isVideoMode || !entry.isVimeoOrDm || queryAsksForVimeoOrDm) {
      return true;
    }
    // Drop off-topic Vimeo/Dailymotion clips when >= 4 non-Vimeo/Dailymotion video results exist
    if (nonVimeoDmVideoCount >= 4) {
      const textMatch = calculateKeywordMatch(
        cleanQuery,
        `${entry.item.title || ''} ${extractUrlPathSlugText(entry.item.url)}`
      );
      if (textMatch < 0.65) {
        blockedCount++;
        return false;
      }
    }
    if (vimeoDmTotalCount >= maxVimeoDmPerPage) {
      blockedCount++;
      return false;
    }
    vimeoDmTotalCount++;
    return true;
  });

  const domainCounts = new Map<string, number>();
  let verifiedCount = 0;

  const finalSeated = cappedEntries.map((entry) => {
    const countSoFar = domainCounts.get(entry.displayDom) || 0;
    domainCounts.set(entry.displayDom, countSoFar + 1);

    let adjustedScore = entry.rawQaScore;
    if (!isImageTab && countSoFar >= 3) {
      const overflowSteps = countSoFar - 2; // 1st overflow (4th item) = -12, 5th item = -18, etc.
      adjustedScore -= 12 + Math.min(12, (overflowSteps - 1) * 6);
    }

    const clampedQaScore = Math.max(1, Math.min(99, Math.round(adjustedScore)));
    if (entry.qaVerified) {
      verifiedCount++;
    }

    return {
      ...entry,
      finalScore: clampedQaScore,
    };
  });

  // Final sort after diversity penalty
  finalSeated.sort((a, b) =>
    b.finalScore !== a.finalScore ? b.finalScore - a.finalScore : a.originalIndex - b.originalIndex
  );

  const enrichedItems: Array<QaEnrichedItem<T>> = finalSeated.map((entry) => {
    const existingRel =
      typeof entry.item.relevanceScore === 'number' && (!isVideoMode || !entry.isVimeoOrDm)
        ? Math.max(entry.finalScore, Math.min(99, Math.round(entry.item.relevanceScore)))
        : entry.finalScore;

    return {
      ...entry.item,
      displayDomain: entry.displayDom,
      ...(entry.item.domain !== undefined ? { domain: entry.displayDom } : {}),
      qaScore: entry.finalScore,
      qaVerified: entry.qaVerified,
      consensusCount: entry.consensusCount,
      enginesMatched: entry.enginesMatched,
      ...(entry.item.engines !== undefined ? { engines: entry.enginesMatched } : {}),
      ...(entry.item.matchedEngines !== undefined ? { matchedEngines: entry.enginesMatched } : {}),
      ...(entry.item.relevanceScore !== undefined ? { relevanceScore: existingRel } : {}),
      ...(entry.item.keywordCoverage === undefined ? { keywordCoverage: entry.coverageRatio } : {}),
    };
  });

  return {
    items: enrichedItems,
    qaTelemetry: {
      rawCount,
      blockedCount,
      deduplicatedCount,
      verifiedCount,
    },
  };
}

/**
 * Zero-Key DuckDuckGo HTML/Lite Web & Video Fallback Scraper.
 * Used when no API keys are configured AND the remote SearXNG instance is sleeping or unreachable,
 * ensuring 100% out-of-the-box zero-key operation for any guest.
 */
export async function fetchZeroKeyDuckDuckGoFallback(params: {
  query: string;
  isVideo?: boolean;
  safeSearchOff?: boolean;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<
  Array<{
    title: string;
    url: string;
    snippet: string;
    displayDomain: string;
    engine: string;
    engines: string[];
    isVideo: boolean;
    thumbnail?: string;
  }>
> {
  const cleanQuery = String(params.query || '').trim();
  if (!cleanQuery) return [];
  const fetchFn = params.fetchImpl || fetch;
  const timeoutMs = params.timeoutMs || 8000;

  const effectiveQuery = params.isVideo
    ? /\b(video|clip|scene|youtube|watch)\b/i.test(cleanQuery)
      ? cleanQuery
      : `${cleanQuery} video clip`
    : cleanQuery;

  const ddgUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(effectiveQuery)}&kp=${
    params.safeSearchOff ? '-2' : '1'
  }`;

  try {
    const resp = await fetchFn(ddgUrl, {
      method: 'GET',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
      },
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!resp.ok) return [];
    const html = await resp.text();
    if (!html) return [];

    const results: Array<{
      title: string;
      url: string;
      snippet: string;
      displayDomain: string;
      engine: string;
      engines: string[];
      isVideo: boolean;
      thumbnail?: string;
    }> = [];

    const decodeEntities = (str: string) =>
      str
        .replace(/&amp;/g, '&')
        .replace(/&quot;/g, '"')
        .replace(/&#x27;|&#39;/g, "'")
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/<[^>]+>/g, '')
        .replace(/\s+/g, ' ')
        .trim();

    const blockRegex =
      /<a[^>]+class="[^"]*result__a[^"]*"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?(?:<a[^>]+class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>|<div[^>]+class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/div>)?/gi;

    let match: RegExpExecArray | null;
    while ((match = blockRegex.exec(html)) !== null && results.length < 24) {
      const rawHref = decodeEntities(match[1] || '');
      const withProto = rawHref.startsWith('//') ? `https:${rawHref}` : rawHref;
      const cleanUrl = unwrapSearchRedirectUrl(withProto) || withProto;
      if (!/^https?:\/\//i.test(cleanUrl) || cleanUrl.includes('duckduckgo.com')) continue;

      const title = decodeEntities(match[2] || '');
      const snippet = decodeEntities(match[3] || match[4] || '');
      const displayDomain =
        extractRegistrableDomain(cleanUrl) || extractCleanUrlHostname(cleanUrl) || 'web';

      const ytMatch = cleanUrl.match(
        /(?:v=|\/embed\/|\/shorts\/|youtu\.be\/)([a-zA-Z0-9_-]{11})/
      );
      const thumbnail = ytMatch?.[1]
        ? `https://i.ytimg.com/vi/${ytMatch[1]}/hqdefault.jpg`
        : undefined;

      const isVid =
        Boolean(params.isVideo) ||
        Boolean(ytMatch) ||
        isDirectVideoPageUrl(cleanUrl) ||
        NATIVE_IN_APP_VIDEO_EMBED_HOST_RE.test(displayDomain);

      results.push({
        title: title || displayDomain,
        url: cleanUrl,
        snippet: snippet || `Result on ${displayDomain}`,
        displayDomain,
        engine: 'duckduckgo',
        engines: ['duckduckgo'],
        isVideo: isVid,
        thumbnail,
      });
    }

    return results;
  } catch {
    return [];
  }
}
