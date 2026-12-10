/**
 * server/search/quickSearch.ts
 * Fast 0-Credit Multi-Category SearXNG Quick-Search Route.
 * No Gemini AI synthesis — purely SearXNG JSON, ~1-2s, 0 credits.
 */

import {
  extractCleanUrlHostname,
  extractRegistrableDomain,
  isUntrustedMediaOrMalwareResult,
  isUntrustedUrl,
  isWikimediaAudioOrTextNoise,
  isWikimediaImageSpam,
  UNTRUSTED_MEDIA_DOMAINS,
  unwrapSearchRedirectUrl,
  upgradeMediaThumbnailResolution,
} from './searchUtils';
import {
  CustomBoostDomainsMap,
  detectSearchIntent,
  getSearchProfile,
  isExplicitAdultVideoQuery,
  isValidSearchCategory,
  normalizeDomainList,
  SearchCategory,
  SearchProfile,
  urlMatchesDomainList,
} from './intentRouter';
import {
  buildAdultSafetyExcludedQuery,
  calculateKeywordMatch,
  extractUrlPathSlugText,
  fetchZeroKeyDuckDuckGoFallback,
  filterVisualMatchesForSafeMode,
  isAiGeneratorAdBaitOrInfographicSpam,
  isAllowedTaggedArtBooruHost,
  isAnimatedSearchQuery,
  isBlockedAnimatedOrBooruNsfw,
  isBlockedByPermanentMinorSafetyGuard,
  isBlockedByQaThreatShield,
  isEstablishedVideoHost,
  isExplicitNsfwResultOnSfwSearch,
  isGifImageUrl,
  isImageSpamResult,
  isLowQualityVideoScraperMirror,
  isMainstreamSfwSocialVideoPlatform,
  isNonArtGamingYoutubeOrGeneratorImageJunk,
  isStrictTitleOverlapSfwSocialHost,
  isUnfilteredVideoFalsePositive,
  isUnmoderatedDoujinScanDumpImageResult,
  isVimeoOrDailymotionResult,
  isVimeoResult,
  isWikimediaDomainOrVideoNoise,
  QaTelemetrySummary,
  queryExplicitlyNamesPlatform,
  runQaFusionPipeline,
} from './qaEngine';
import {
  enrichMissingThumbnails,
  isTinyOrBlurryLowResThumbnail,
} from './resultEnricher';
import {
  fetchDirectDuckDuckGoWeb,
  fetchDirectRedditSearch,
  fetchDuckDuckGoVideos,
  fetchEpornerPublicVideos,
  fetchRedtubePublicVideos,
  fetchYouTubeDataApiVideos,
  FreeProviderSearchItem,
} from './freeProviders';
import {
  classifyVideoResult,
  filterSuspiciousThumbnailsWithVision,
  isBlockedByPermanentAbuseGuard,
  isBlurredBingOvpAdultThumbnail,
  isNonVideoComicOrMangaResult,
} from './videoClassifier';

export {
  buildAdultSafetyExcludedQuery,
  classifyVideoResult,
  deduplicateResults,
  extractCleanUrlHostname,
  extractRegistrableDomain,
  filterSuspiciousThumbnailsWithVision,
  isAllowedTaggedArtBooruHost,
  isBlockedAnimatedOrBooruNsfw,
  isBlockedByPermanentAbuseGuard,
  isBlurredBingOvpAdultThumbnail,
  isEstablishedVideoHost,
  isLowQualityVideoScraperMirror,
  isNonArtGamingYoutubeOrGeneratorImageJunk,
  isUnmoderatedDoujinScanDumpImageResult,
  isUntrustedMediaOrMalwareResult,
  isUntrustedUrl,
  isWikimediaAudioOrTextNoise,
  isWikimediaImageSpam,
  normalizeImageMediaKey,
  UNTRUSTED_MEDIA_DOMAINS,
  unwrapSearchRedirectUrl,
  upgradeMediaThumbnailResolution,
};

// ─── Public types ────────────────────────────────────────────────────────────

export type QuickSearchTab = 'all' | 'images' | 'videos' | 'news';

export interface QuickSearchOptions {
  query: string;
  tab?: QuickSearchTab;
  pageno?: number;
  safeSearchOff?: boolean;
  /** Override SearXNG base URL (env fallback: process.env.SEARXNG_URL) */
  searxngUrl?: string;
  /** Optional DuckDuckGo pagination cursor (data.next) */
  nextCursor?: string;
  /** Category intent profile ('auto' | 'anime' | 'movies_tv' | 'gaming' | 'music' | 'social' | 'unfiltered') */
  category?: string;
  /** Comma/newline-separated or array of blocked domains from user settings */
  customBlockedDomains?: string[] | string;
  /** Custom boosted domains per category or flat list */
  customBoostDomains?: CustomBoostDomainsMap | string[] | string;
}

export interface QuickSearchResultItem {
  title: string;
  url: string;
  snippet: string;
  /** favicon / thumbnail for card view */
  thumbnail?: string;
  /** full image src (images tab) */
  imgSrc?: string;
  duration?: string;
  publishedDate?: string;
  engine: string;
  engines?: string[];
  enginesMatched?: string[];
  qaScore?: number;
  qaVerified?: boolean;
  consensusCount?: number;
  /** clean display domain, e.g. "bbc.com" */
  displayDomain: string;
}

export interface QuickSearchOutcome {
  results: QuickSearchResultItem[];
  query: string;
  tab: QuickSearchTab;
  pageno: number;
  unresponsiveEngines: string[];
  nextCursor?: string;
  qaTelemetry?: QaTelemetrySummary;
  error?: boolean;
  message?: string;
  paragraphs?: string[];
  kind?: 'unsupported';
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

const DEFAULT_SEARXNG_URL = 'https://my-searxng-w0oz.onrender.com';

const REALISTIC_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36 FrameTrace/1.0';

function resolveBaseUrl(override?: string): string {
  const raw =
    override ||
    (typeof process !== 'undefined' ? process.env.SEARXNG_URL : undefined) ||
    DEFAULT_SEARXNG_URL;
  return raw.replace(/\/+$/, '');
}

function tabToCategory(tab: QuickSearchTab): string {
  const map: Record<QuickSearchTab, string> = {
    all: 'general',
    images: 'images',
    videos: 'videos',
    news: 'news',
  };
  return map[tab];
}

function isMissingOrProxyThumbnail(thumb?: string): boolean {
  if (!thumb) return true;
  const trimmed = thumb.trim();
  if (!trimmed) return true;
  if (!/^https?:\/\//i.test(trimmed)) return true;
  if (/\/image_proxy\b/i.test(trimmed)) return true;
  return false;
}

function deriveVideoThumbnail(url: string, currentThumbnail?: string): string | undefined {
  if (!isMissingOrProxyThumbnail(currentThumbnail)) {
    return currentThumbnail;
  }

  const ytMatch = url.match(/(?:v=|\/embed\/|\/shorts\/|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  if (ytMatch?.[1]) {
    return `https://i.ytimg.com/vi/${ytMatch[1]}/hqdefault.jpg`;
  }

  const dmMatch = url.match(/(?:dailymotion\.com\/video\/|dai\.ly\/)([a-zA-Z0-9]+)/i) ||
    (/(?:dailymotion\.com|dai\.ly)/i.test(url) ? url.match(/(?:video\/|dai\.ly\/)([a-zA-Z0-9]+)/) : null);
  if (dmMatch?.[1]) {
    return `https://www.dailymotion.com/thumbnail/video/${dmMatch[1]}`;
  }

  return currentThumbnail;
}

function normalizeResult(raw: Record<string, unknown>): QuickSearchResultItem | null {
  const rawUrl = String(raw.url || raw.link || '');
  const url = unwrapSearchRedirectUrl(rawUrl) || rawUrl;
  const displayDomain = extractRegistrableDomain(url) || (() => {
    try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
  })();

  // Thumbnail: prefer img_src (images), then thumbnail_src, then thumbnail
  const rawImgSrc =
    typeof raw.img_src === 'string' && raw.img_src ? raw.img_src : undefined;
  const rawThumbnail =
    typeof raw.thumbnail_src === 'string' && raw.thumbnail_src
      ? raw.thumbnail_src
      : typeof raw.thumbnail === 'string' && raw.thumbnail
      ? raw.thumbnail
      : rawImgSrc;
  const imgSrc = upgradeMediaThumbnailResolution(rawImgSrc || rawThumbnail);
  const thumbnail = upgradeMediaThumbnailResolution(deriveVideoThumbnail(url, rawThumbnail), {
    preferPinterest736: true,
  });

  // Preserve full engines list from SearXNG for multi-engine consensus tracking
  const enginesList = Array.isArray(raw.engines)
    ? raw.engines.map((e) => String(e || '').trim()).filter(Boolean)
    : typeof raw.engine === 'string' && raw.engine.trim()
    ? [raw.engine.trim()]
    : ['searxng'];

  const engine = enginesList[0] || 'searxng';

  const snippet =
    typeof raw.content === 'string'
      ? raw.content
      : typeof raw.snippet === 'string'
      ? raw.snippet
      : '';

  if (isUntrustedMediaOrMalwareResult(url, imgSrc, thumbnail)) {
    return null;
  }

  return {
    title: String(raw.title || '').trim() || displayDomain,
    url,
    snippet: snippet.trim(),
    thumbnail,
    imgSrc,
    duration:
      typeof raw.length === 'string' && raw.length ? raw.length : undefined,
    publishedDate:
      typeof raw.publishedDate === 'string' && raw.publishedDate
        ? raw.publishedDate
        : undefined,
    engine,
    engines: enginesList,
    enginesMatched: enginesList,
    displayDomain,
  };
}

const GENERIC_IMAGE_SLUGS = new Set([
  'image',
  'images',
  'photo',
  'photos',
  'picture',
  'default',
  'thumbnail',
  'thumb',
  'avatar',
  'cover',
  'poster',
  'preview',
  'media',
  'original',
  'index',
]);

const IMAGE_CONCEPT_SYNONYMS: Record<string, string[]> = {
  girl: ['girl', 'girls', 'woman', 'women', 'female', 'lady', 'ladies', 'model', 'brunette', 'blonde', 'she', 'her'],
  girls: ['girl', 'girls', 'woman', 'women', 'female', 'lady', 'ladies', 'model'],
  woman: ['woman', 'women', 'girl', 'girls', 'female', 'lady', 'ladies', 'model'],
  women: ['woman', 'women', 'girl', 'girls', 'female', 'lady', 'ladies', 'model'],
  hair: ['hair', 'hairstyle', 'hairstyles', 'haircut', 'haircuts', 'bob', 'pixie', 'wolfcut', 'bangs', 'shorthair', 'locks', 'tresses', 'pelo', 'cheveux', 'coiffure'],
  short: ['short', 'shorthair', 'bob', 'pixie', 'cropped', 'crop'],
  hot: ['hot', 'sexy', 'attractive', 'beautiful', 'pretty', 'cute', 'gorgeous', 'stunning', 'glamour', 'model', 'aesthetic', 'chic', 'confident'],
  sexy: ['sexy', 'hot', 'attractive', 'beautiful', 'pretty', 'glamour', 'model', 'stunning', 'sensual'],
  cute: ['cute', 'pretty', 'beautiful', 'sweet', 'aesthetic', 'lovely', 'girl', 'woman'],
};

const SHORT_CLOTHING_OR_GRAMMAR_FALSE_POSITIVE_RE =
  /\b(?:denim\s+shorts?|bermuda\s+shorts?|jean\s+shorts?|short\s+bleu\s+en\s+jean|guide\s+to\s+shorts|summer\s+shorts|cargo\s+shorts?|running\s+shorts?|bike\s+shorts?|biker\s+shorts?|athletic\s+shorts?|mens?\s+shorts?|womens?\s+denim\s+shorts?|short\s+poems?|sentences?\s+with\s+short|short\s+in\s+a\s+sentence|short\s+stories\s+for\s+kids)\b/i;

function expandWordSynonyms(word: string): string[] {
  const lower = word.toLowerCase();
  return IMAGE_CONCEPT_SYNONYMS[lower] || [lower];
}

function haystackMatchesConcept(haystack: string, word: string): boolean {
  const syns = expandWordSynonyms(word);
  return syns.some((s) => haystack.includes(s));
}

function isRelevantImageResult(item: QuickSearchResultItem, baseQuery: string): boolean {
  const qLower = baseQuery.trim().toLowerCase();
  const haystack = `${item.title} ${item.snippet} ${item.url}`.toLowerCase();

  // 1. If the user is searching for "short hair" or "short ... girl/woman/boy/man",
  // block clothing/grammar "shorts" false positives (e.g. "Women Denim Shorts", "Denim Bermuda Short")
  const isHairOrPersonQuery =
    /\b(?:hair|hairstyle|haircut|bob|pixie|girl|girls|woman|women|lady|model|boy|man|guy|person|face|portrait)\b/i.test(
      qLower
    );
  const asksForClothingShorts = /\b(?:jeans?|denim|pants?|trousers?|bermuda|cargo|outfits?|clothing|apparel)\b/i.test(
    qLower
  );
  if (
    isHairOrPersonQuery &&
    !asksForClothingShorts &&
    SHORT_CLOTHING_OR_GRAMMAR_FALSE_POSITIVE_RE.test(haystack)
  ) {
    return false;
  }

  const words = qLower
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !/^(?:the|and|for|with|in|on|of|to|at|by)$/.test(w));

  if (words.length < 2) return true;

  // 2. SearXNG's `bing images` engine has an upstream bug where multi-word queries
  // only search `words[0]` (e.g. "short" -> Denim Shorts).
  // Require any `bing images` result on a multi-word query to match at least one concept from words[1..N].
  const isBingEngine = item.engine.toLowerCase().includes('bing');
  if (isBingEngine) {
    const nonFirstWords = words.slice(1);
    const matchesSecondaryConcept = nonFirstWords.some((w) => haystackMatchesConcept(haystack, w));
    if (!matchesSecondaryConcept) {
      return false;
    }
  }

  return true;
}

function scoreImageRelevance(item: QuickSearchResultItem, baseQuery: string): number {
  const qLower = baseQuery.trim().toLowerCase();
  const haystack = `${item.title} ${item.snippet} ${item.url}`.toLowerCase();
  const words = qLower
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !/^(?:the|and|for|with|in|on|of|to|at|by)$/.test(w));

  let score = scoreImageResolution(item);

  // Prefer engines that properly execute full multi-word image queries
  const engLower = item.engine.toLowerCase();
  if (engLower.includes('brave')) score += 25;
  else if (engLower.includes('pinterest')) score += 22;

  for (const w of words) {
    if (haystack.includes(w)) {
      score += 12;
    } else if (haystackMatchesConcept(haystack, w)) {
      score += 8;
    }
  }

  return score;
}

function extractCoreImageFilenameSlug(rawUrl?: string): string {
  if (!rawUrl) return '';
  let pathname = rawUrl;
  try {
    pathname = new URL(rawUrl).pathname;
  } catch {
    pathname = rawUrl.split('?')[0].split('#')[0];
  }
  const lastSeg = pathname.split('/').filter(Boolean).pop() || '';
  const withoutExt = lastSeg.replace(/\.(?:jpe?g|png|webp|gif|avif|bmp)$/i, '');
  const strippedRes = withoutExt
    .replace(
      /(?:^|[-_])(?:\d{2,4}x\d{2,4}|\d{2,4}px|736x|236x|150x150|170x|60x60|75x75_rs|thumb|thumbnail|small|medium|large|hqdefault|mqdefault|sddefault|maxresdefault)(?=$|[-_])/gi,
      ''
    )
    .replace(/[-_]\d{3,}$/, '');
  const slug = strippedRes
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (slug.length < 10 || GENERIC_IMAGE_SLUGS.has(slug.replace(/-/g, ''))) return '';
  return slug;
}

export function extractImageSlug(url: string, _title: string): string {
  return extractCoreImageFilenameSlug(url);
}

function scoreImageResolution(item: QuickSearchResultItem): number {
  let score = 0;
  if (item.imgSrc) score += 20;
  const media = `${item.imgSrc || ''} ${item.thumbnail || ''}`.toLowerCase();
  if (/originals|\/736x\/|name=large|name=orig|w=720|=s720|=w720|1200|1080/.test(media)) {
    score += 15;
  }
  if (/\/236x\/|\/150x150\/|name=small|name=thumb|thumb|w=160/.test(media)) {
    score -= 10;
  }
  return score;
}

function normalizeImageMediaKey(rawUrl?: string): string {
  const clean = (rawUrl || '').trim();
  if (!clean) return '';
  try {
    const parsed = new URL(clean);
    const idParam = parsed.searchParams.get('id') || parsed.searchParams.get('url');
    if (idParam && /\/th$/i.test(parsed.pathname)) {
      return `${parsed.origin}${parsed.pathname}?id=${idParam}`;
    }
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    return clean.split('?')[0].split('#')[0];
  }
}

function normalizeImageTitleSlugForDedup(rawTitle?: string): string {
  const cleaned = String(rawTitle || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned.length >= 15 ? cleaned : '';
}

function deduplicateResults(
  items: QuickSearchResultItem[],
  isImageTab = false
): QuickSearchResultItem[] {
  const seenUrls = new Set<string>();
  const seenMedia = new Set<string>();

  if (!isImageTab) {
    const deduped: QuickSearchResultItem[] = [];
    for (const item of items) {
      const urlKey = item.url.trim();
      const mediaKey = (item.imgSrc || item.thumbnail || '').trim();
      if (urlKey && seenUrls.has(urlKey)) continue;
      if (mediaKey && seenMedia.has(mediaKey)) continue;
      if (urlKey) seenUrls.add(urlKey);
      if (mediaKey) seenMedia.add(mediaKey);
      deduped.push(item);
    }
    return deduped;
  }

  // For images: deduplicate by BOTH normalizeImageMediaKey (and thumbnail key)
  // AND normalized title slug (when slug length >= 15) so the exact same image
  // doesn't appear twice via two different CDN thumbnails.
  const seenTitleSlugs = new Set<string>();
  const resultList: QuickSearchResultItem[] = [];

  for (const item of items) {
    const rawMedia = (item.imgSrc || item.thumbnail || '').trim();
    const mediaKey = normalizeImageMediaKey(rawMedia);
    const thumbKey = normalizeImageMediaKey(item.thumbnail);
    const titleSlug = normalizeImageTitleSlugForDedup(item.title);
    if (!mediaKey) continue;
    if (
      seenMedia.has(mediaKey) ||
      (thumbKey && seenMedia.has(thumbKey)) ||
      (titleSlug && seenTitleSlugs.has(titleSlug))
    ) {
      continue;
    }

    resultList.push(item);
    seenMedia.add(mediaKey);
    if (thumbKey) seenMedia.add(thumbKey);
    if (titleSlug) seenTitleSlugs.add(titleSlug);
  }

  return resultList;
}

const SUGGESTIVE_OR_BLOCKED_IMAGE_MODIFIERS_RE =
  /\b(?:hot|sexy|hottie|babe|nsfw|18\+|uncensored|nude|naked|erotic|sensual|busty|curvy|spicy|thicc)\b/i;

/**
 * Upstream image engines (Brave Images & Pinterest in SearXNG) return 0 results when
 * "girl" / "girls" is combined with suggestive adjectives like "hot" or "sexy".
 * This helper produces engine-safe companion queries (e.g. "short hair girl hot" ->
 * ["short hair woman attractive", "short hair girl"]) that return 200+ relevant photos.
 */
const ILLUSTRATED_OR_ANIME_QUERY_RE =
  /\b(?:anime|manga|art|artwork|drawing|illustration|hentai|cartoon|fanart|sketch|pixel|2d|vtuber|waifu|chibi|comic|webtoon|doujin|ecchi|hanime|animated|animation)\b/i;

const REAL_PERSON_QUERY_RE =
  /\b(?:actor|actress|celebrity|singer|musician|politician|athlete|player|president|ceo|director|author|journalist|person|people|man|woman|girl|boy|lady|guy|face|selfie|headshot|model|influencer|idol)\b/i;

function buildBraveCompatibleCompanionQueries(rawQuery: string): string[] {
  const clean = rawQuery.trim().replace(/\s+/g, ' ');
  if (!clean) return [];

  if (ILLUSTRATED_OR_ANIME_QUERY_RE.test(clean)) {
    const stripped = clean
      .replace(
        /\b(?:hot|sexy|hottie|babe|nsfw|18\+|uncensored|nude|naked|erotic|sensual|busty|curvy|spicy|thicc)\b/gi,
        ''
      )
      .replace(/\s+/g, ' ')
      .trim();
    return stripped && stripped.toLowerCase() !== clean.toLowerCase()
      ? [clean, `${stripped} illustration`]
      : [clean];
  }

  const companions: string[] = [];
  const hasGirl = /\bgirls?\b/i.test(clean);
  const hasSuggestive = SUGGESTIVE_OR_BLOCKED_IMAGE_MODIFIERS_RE.test(clean);

  if (hasGirl && hasSuggestive) {
    // 1. Replace "girl(s)" with "woman" and suggestive token with "attractive"
    const womanAttractive = clean
      .replace(/\bgirls\b/gi, 'women')
      .replace(/\bgirl\b/gi, 'woman')
      .replace(
        /\b(?:hot|sexy|hottie|babe|nsfw|18\+|uncensored|nude|naked|erotic|sensual|busty|curvy|spicy|thicc)\b/gi,
        'attractive'
      )
      .replace(/\s+/g, ' ')
      .trim();
    if (womanAttractive && womanAttractive.toLowerCase() !== clean.toLowerCase()) {
      companions.push(womanAttractive);
    }

    // 2. Keep "girl" but strip the blocked suggestive modifier
    const strippedGirl = clean
      .replace(
        /\b(?:hot|sexy|hottie|babe|nsfw|18\+|uncensored|nude|naked|erotic|sensual|busty|curvy|spicy|thicc)\b/gi,
        ''
      )
      .replace(/\s+/g, ' ')
      .trim();
    if (
      strippedGirl &&
      strippedGirl.toLowerCase() !== clean.toLowerCase() &&
      !companions.some((c) => c.toLowerCase() === strippedGirl.toLowerCase())
    ) {
      companions.push(strippedGirl);
    }
  } else if (hasSuggestive) {
    const stripped = clean
      .replace(
        /\b(?:hot|sexy|hottie|babe|nsfw|18\+|uncensored|nude|naked|erotic|sensual|busty|curvy|spicy|thicc)\b/gi,
        ''
      )
      .replace(/\s+/g, ' ')
      .trim();
    if (
      stripped &&
      stripped.toLowerCase() !== clean.toLowerCase() &&
      !companions.some((c) => c.toLowerCase() === stripped.toLowerCase())
    ) {
      companions.push(stripped);
    }
  }

  return companions;
}

/**
 * Generates a distinct image search query variant for EVERY page (pageno 1, 2, 3, 4...).
 * Because SearXNG's `brave.images` engine (which returns ~200 images per call) only runs
 * when SearXNG receives `pageno=1`, every "Load More Images" page uses a unique query angle
 * executed at SearXNG `pageno=1` to guarantee fresh batches of 150-200 images on every click.
 */
function buildImageQueryVariant(
  baseQuery: string,
  resolvedCategory: string,
  pageno: number
): string {
  const clean = baseQuery.trim();
  const companions = buildBraveCompatibleCompanionQueries(clean);
  const safeCore = companions[0] || clean;
  const altCore = companions[1] || safeCore;

  if (pageno <= 1) return safeCore;

  const isIllustratedOrAnime =
    resolvedCategory === 'anime' || ILLUSTRATED_OR_ANIME_QUERY_RE.test(clean);
  const isRealPerson = !isIllustratedOrAnime && REAL_PERSON_QUERY_RE.test(clean);

  // NEVER append "portrait" or "photoshoot" when category === 'anime' OR when the query contains
  // animation/illustration/art keywords (anime, manga, art, drawing, illustration, hentai, cartoon, fanart).
  const illustratedAngles = [
    `${safeCore} illustration`,
    `${altCore} artwork`,
    `${safeCore} wallpaper`,
    `${altCore} fanart`,
    `${safeCore} character art`,
    `${altCore} concept art`,
    `${safeCore} digital art`,
    `${altCore} key visual`,
    `${safeCore} hd artwork`,
    `${altCore} official art`,
    `${safeCore} sketch`,
    `${altCore} aesthetic`,
  ];

  const gamingAngles = [
    `${altCore} wallpaper`,
    `${safeCore} screenshot`,
    `${altCore} concept art`,
    `${safeCore} character render`,
    `${altCore} 4k wallpaper`,
    `${safeCore} fanart`,
    `${altCore} promotional art`,
    `${safeCore} key art`,
    `${altCore} hd gallery`,
    `${safeCore} poster`,
  ];

  // Skip "portrait"/"photoshoot" in general unless the user is clearly searching a real person
  const generalNonPersonAngles = [
    `${safeCore} illustration`,
    `${altCore} artwork`,
    `${safeCore} wallpaper`,
    `${altCore} aesthetic`,
    `${safeCore} hd`,
    `${altCore} gallery`,
    `${safeCore} high resolution`,
    `${altCore} visual`,
    `${safeCore} concept art`,
    `${altCore} digital art`,
    `${safeCore} background`,
    `${altCore} poster`,
  ];

  const realPersonAngles = [
    altCore !== safeCore ? altCore : `${safeCore} portrait`,
    `${safeCore} portrait`,
    `${altCore} aesthetic`,
    `${safeCore} photoshoot`,
    `${altCore} style`,
    `${safeCore} photography`,
    `${altCore} look`,
    `${safeCore} closeup`,
    `${altCore} editorial`,
    `${safeCore} gallery`,
    `${altCore} candid`,
    `${safeCore} hd photos`,
  ];

  const pool = isIllustratedOrAnime
    ? illustratedAngles
    : resolvedCategory === 'gaming'
    ? gamingAngles
    : isRealPerson
    ? realPersonAngles
    : generalNonPersonAngles;

  const angleIndex = (Math.max(2, pageno) - 2) % pool.length;
  return pool[angleIndex];
}

// ─── DuckDuckGo Direct Image Search + SearXNG Image Fallback ────────────────

export async function fetchDuckDuckGoImages(
  query: string,
  safeSearchOff = false,
  options?: { baseQueryForMatch?: string }
): Promise<QuickSearchResultItem[]> {
  const cleanQuery = String(query || '').trim();
  const matchQuery = String(options?.baseQueryForMatch || cleanQuery).trim();
  if (!cleanQuery) return [];
  if (
    isBlockedByPermanentMinorSafetyGuard({ title: matchQuery }, matchQuery) ||
    isBlockedByPermanentAbuseGuard({ title: matchQuery }, matchQuery)
  ) {
    return [];
  }

  const upstreamQuery =
    safeSearchOff && isExplicitAdultVideoQuery(matchQuery)
      ? buildAdultSafetyExcludedQuery(cleanQuery)
      : cleanQuery;

  const tokenEndpoint = `https://duckduckgo.com/?q=${encodeURIComponent(cleanQuery)}&iax=images&ia=images`;
  const tokenResp = await fetch(tokenEndpoint, {
    method: 'GET',
    headers: {
      'User-Agent': REALISTIC_UA,
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9',
    },
    signal: AbortSignal.timeout(4500),
  });

  let vqd = '';
  if (tokenResp.ok) {
    const html = await tokenResp.text();
    const vqdMatch =
      html.match(/vqd=['"]([0-9-]+)['"]/i) ||
      html.match(/vqd=([0-9-]+)\b/i) ||
      html.match(/"vqd"\s*:\s*"([0-9-]+)"/i);
    if (vqdMatch?.[1]) {
      vqd = vqdMatch[1];
    }
  }

  if (!vqd) {
    const fallbackResp = await fetch(
      `https://html.duckduckgo.com/html/?q=${encodeURIComponent(cleanQuery)}`,
      {
        method: 'GET',
        headers: {
          'User-Agent': REALISTIC_UA,
          Accept: 'text/html',
        },
        signal: AbortSignal.timeout(3500),
      }
    );
    if (fallbackResp.ok) {
      const html2 = await fallbackResp.text();
      const m2 =
        html2.match(/name="vqd"\s+value="([0-9-]+)"/i) ||
        html2.match(/vqd=['"]?([0-9-]+)['"]?/i);
      if (m2?.[1]) {
        vqd = m2[1];
      }
    }
  }

  if (!vqd) return [];

  const pParam = safeSearchOff ? '-1' : '1';
  const fetchIjs = async (qStr: string) => {
    const ijsEndpoint =
      `https://duckduckgo.com/i.js` +
      `?l=us-en&o=json&q=${encodeURIComponent(qStr)}` +
      `&vqd=${encodeURIComponent(vqd)}&f=,,,,,&p=${pParam}`;

    const imgResp = await fetch(ijsEndpoint, {
      method: 'GET',
      headers: {
        'User-Agent': REALISTIC_UA,
        Accept: 'application/json, text/javascript, */*; q=0.01',
        'Accept-Language': 'en-US,en;q=0.9',
        Referer: 'https://duckduckgo.com/',
        'X-Requested-With': 'XMLHttpRequest',
      },
      signal: AbortSignal.timeout(5000),
    });

    if (!imgResp.ok) return [];
    const rawText = await imgResp.text();
    try {
      const payload = JSON.parse(rawText) as {
        results?: Array<{
          title?: string;
          image?: string;
          thumbnail?: string;
          url?: string;
          source?: string;
        }>;
      };
      return Array.isArray(payload?.results) ? payload.results : [];
    } catch {
      return [];
    }
  };

  let rawResults = await fetchIjs(upstreamQuery);
  if (rawResults.length < 3 && upstreamQuery !== cleanQuery) {
    rawResults = await fetchIjs(cleanQuery);
  }

  const items: QuickSearchResultItem[] = [];
  for (const r of rawResults) {
    const pageUrl = unwrapSearchRedirectUrl(r.url) || String(r.url || r.image || '').trim();
    if (!pageUrl || !/^https?:\/\//i.test(pageUrl)) continue;
    const rawImgSrc = typeof r.image === 'string' && r.image.trim() ? r.image.trim() : undefined;
    const rawThumb =
      typeof r.thumbnail === 'string' && r.thumbnail.trim()
        ? r.thumbnail.trim()
        : rawImgSrc;
    const imgSrc = upgradeMediaThumbnailResolution(rawImgSrc || rawThumb);
    const thumbnail = upgradeMediaThumbnailResolution(rawThumb || rawImgSrc, {
      preferPinterest736: true,
    });
    if (!imgSrc && !thumbnail) continue;
    if (isUntrustedMediaOrMalwareResult(pageUrl, imgSrc, thumbnail)) continue;

    const displayDomain =
      extractRegistrableDomain(pageUrl) || extractCleanUrlHostname(pageUrl) || 'web';
    const title = String(r.title || r.source || displayDomain).trim();

    const candidateItem: QuickSearchResultItem = {
      title,
      url: pageUrl,
      snippet: String(r.source || title || displayDomain).trim(),
      thumbnail,
      imgSrc,
      engine: 'duckduckgo_images',
      engines: ['duckduckgo_images'],
      enginesMatched: ['duckduckgo_images'],
      displayDomain,
    };

    if (
      isBlockedAnimatedOrBooruNsfw(candidateItem, matchQuery) ||
      isBlockedByPermanentMinorSafetyGuard(candidateItem, matchQuery) ||
      isBlockedByPermanentAbuseGuard(candidateItem, matchQuery) ||
      (!safeSearchOff &&
        isExplicitNsfwResultOnSfwSearch(candidateItem, pageUrl, displayDomain))
    ) {
      continue;
    }

    items.push(candidateItem);
  }

  return items;
}

// ─── Main exported function ───────────────────────────────────────────────────

async function querySearxngCategory(opts: {
  query: string;
  baseQueryForMatch?: string;
  tab: QuickSearchTab;
  pageno: number;
  safeSearchOff: boolean;
  searxngUrl?: string;
  searchCategory?: string;
}): Promise<{ results: QuickSearchResultItem[]; unresponsiveEngines: string[] }> {
  const {
    query,
    baseQueryForMatch,
    tab,
    pageno,
    safeSearchOff,
    searxngUrl,
    searchCategory,
  } = opts;
  const matchQuery = baseQueryForMatch || query;
  const baseUrl = resolveBaseUrl(searxngUrl);
  const category = tabToCategory(tab);
  const safeSearch = safeSearchOff ? 0 : 1;
  const upstreamQuery =
    safeSearchOff &&
    (isExplicitAdultVideoQuery(matchQuery) ||
      String(searchCategory || '').toLowerCase() === 'unfiltered')
      ? buildAdultSafetyExcludedQuery(query)
      : query;

  const searchUrl =
    `${baseUrl}/search` +
    `?q=${encodeURIComponent(upstreamQuery)}` +
    `&format=json` +
    `&categories=${encodeURIComponent(category)}` +
    `&pageno=${pageno}` +
    `&safesearch=${safeSearch}`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 25_000);

  let rawJson: Record<string, unknown>;
  try {
    const resp = await fetch(searchUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent': REALISTIC_UA,
        Accept: 'application/json',
      },
    });
    if (!resp.ok) {
      throw new Error(`SearXNG returned HTTP ${resp.status}`);
    }
    const rawText = await resp.text();
    try {
      rawJson = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      throw new Error('SearXNG returned non-JSON payload');
    }
  } finally {
    clearTimeout(timeoutId);
  }

  const rawResults = Array.isArray(rawJson.results) ? rawJson.results : [];
  const normalized: QuickSearchResultItem[] = (
    rawResults as Record<string, unknown>[]
  )
    .map(normalizeResult)
    .filter((item): item is QuickSearchResultItem => item !== null);

  let filtered = normalized.filter(
    (item) =>
      !isBlockedAnimatedOrBooruNsfw(item, matchQuery) &&
      !isBlockedByPermanentMinorSafetyGuard(item, matchQuery) &&
      !isBlockedByPermanentAbuseGuard(item, matchQuery)
  );
  if (tab === 'videos') {
    const preFilterCandidates = filtered.filter((item) => {
      if (!item.displayDomain || item.displayDomain.toLowerCase() === 'web') return false;
      if (isAiGeneratorAdBaitOrInfographicSpam(item)) return false;
      if (isWikimediaAudioOrTextNoise(item)) return false;
      if (isWikimediaDomainOrVideoNoise(item, item.url, item.displayDomain)) return false;
      return true;
    });
    const nonVimeoDmCount = preFilterCandidates.filter(
      (item) => !isVimeoOrDailymotionResult(item.url, item.displayDomain)
    ).length;
    const shouldDropVimeo =
      nonVimeoDmCount >= 4 &&
      (safeSearch === 0 ||
        safeSearchOff ||
        String(searchCategory || '').toLowerCase() === 'anime');

    filtered = preFilterCandidates.filter((item) => {
      if (shouldDropVimeo && isVimeoResult(item.url, item.displayDomain)) return false;
      const isVimeoOrDm = isVimeoOrDailymotionResult(item.url, item.displayDomain);
      const isSfwSocialHost = isStrictTitleOverlapSfwSocialHost(item.url, item.displayDomain);
      const explicitPlatform = queryExplicitlyNamesPlatform(
        matchQuery,
        item.url,
        item.displayDomain
      );

      // For SFW social/short-form hosts (youtube.com, youtu.be, tiktok.com, dailymotion.com, instagram.com, facebook.com),
      // require strict title overlap (>= 0.5) unless the user explicitly included that platform name in the query.
      if (isSfwSocialHost && !explicitPlatform) {
        const titleOnlyMatch = calculateKeywordMatch(matchQuery, item.title);
        if (titleOnlyMatch < 0.5) {
          return false;
        }
      }

      // Check ONLY item.title and URL path slug (NEVER item.snippet — snippets contain TikTok background music names
      // and YouTube boilerplate channel bios that cause massive false positives).
      const textMatch = calculateKeywordMatch(
        matchQuery,
        `${item.title} ${extractUrlPathSlugText(item.url)}`
      );
      const minThreshold = isVimeoOrDm && nonVimeoDmCount >= 4 ? 0.65 : 0.25;
      if (
        textMatch < minThreshold &&
        (preFilterCandidates.length > 12 || (isVimeoOrDm && nonVimeoDmCount >= 4))
      ) {
        return false;
      }
      if (
        safeSearch === 0 &&
        isUnfilteredVideoFalsePositive(
          item,
          matchQuery,
          item.url,
          item.displayDomain,
          nonVimeoDmCount
        )
      ) {
        return false;
      }
      return true;
    });
  } else if (tab === 'images') {
    filtered = filtered
      .filter(
        (item) =>
          Boolean(item.imgSrc || item.thumbnail) &&
          !isAiGeneratorAdBaitOrInfographicSpam(item) &&
          (safeSearchOff ||
            !isExplicitNsfwResultOnSfwSearch(item, item.url, item.displayDomain)) &&
          !isImageSpamResult(item, matchQuery) &&
          !isWikimediaImageSpam(item, matchQuery) &&
          isRelevantImageResult(item, matchQuery)
      )
      .map((item, idx) => ({
        item,
        score: scoreImageRelevance(item, matchQuery),
        idx,
      }))
      .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.idx - b.idx))
      .map((entry) => entry.item);
  }

  const unresponsiveEngines: string[] = Array.isArray(rawJson.unresponsive_engines)
    ? (rawJson.unresponsive_engines as unknown[]).map((e) =>
        Array.isArray(e) ? String(e[0]) : String(e)
      )
    : [];

  return {
    results: deduplicateResults(filtered, tab === 'images'),
    unresponsiveEngines,
  };
}

function applyIntentProfileAndBlocklist(
  items: QuickSearchResultItem[],
  profile: SearchProfile,
  blockedDomains: string[]
): QuickSearchResultItem[] {
  const unblocked =
    blockedDomains.length > 0
      ? items.filter(
          (item) =>
            !urlMatchesDomainList(item.url, blockedDomains) &&
            (!item.imgSrc || !urlMatchesDomainList(item.imgSrc, blockedDomains))
        )
      : items;

  if (profile.boostedDomains.length === 0 && profile.penalizedDomains.length === 0) {
    return unblocked;
  }

  return unblocked
    .map((item, idx) => {
      let score = unblocked.length - idx;
      if (urlMatchesDomainList(item.url, profile.boostedDomains)) {
        score += 20;
      } else if (
        profile.penalizedDomains.length > 0 &&
        urlMatchesDomainList(item.url, profile.penalizedDomains)
      ) {
        score -= 15;
      }
      return { item, score, idx };
    })
    .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.idx - b.idx))
    .map((entry) => entry.item);
}

export async function runQuickSearch(
  opts: QuickSearchOptions
): Promise<QuickSearchOutcome> {
  const { query, tab = 'all', pageno = 1 } = opts;

  try {
    // Permanent Non-Bypassable Minor/CSAM, Animated/Booru NSFW & Abuse Safety Guard (always active regardless of Global Safe Mode)
    if (
      isBlockedAnimatedOrBooruNsfw(query) ||
      isBlockedByPermanentMinorSafetyGuard({ title: query }, query) ||
      isBlockedByPermanentAbuseGuard({ title: query }, query)
    ) {
      return {
        results: [],
        query,
        tab,
        pageno,
        unresponsiveEngines: [],
        qaTelemetry: {
          rawCount: 0,
          blockedCount: 1,
          deduplicatedCount: 0,
          verifiedCount: 0,
        },
      };
    }

    // Respect Global Safe Mode across all tabs: only allow unfiltered results when safeSearchOff === true
    const effectiveSafeSearchOff = opts.safeSearchOff === true;
    const isExplicitAdultQuery = isExplicitAdultVideoQuery(query);
    const requestedCategory: SearchCategory = isValidSearchCategory(opts.category)
      ? !effectiveSafeSearchOff && opts.category === 'unfiltered'
        ? 'auto'
        : opts.category
      : 'auto';
    const intent = await detectSearchIntent(query, {
      requestedCategory,
      useGeminiFallback: false,
      safeSearchOff: effectiveSafeSearchOff,
    });
    const effectiveCategory =
      !effectiveSafeSearchOff && intent.resolvedCategory === 'unfiltered'
        ? 'general'
        : effectiveSafeSearchOff &&
          (requestedCategory === 'unfiltered' ||
            intent.resolvedCategory === 'unfiltered' ||
            isExplicitAdultQuery)
        ? 'unfiltered'
        : intent.resolvedCategory;
    const profile = getSearchProfile(effectiveCategory);
    const blockedDomains = normalizeDomainList(opts.customBlockedDomains);

    if (tab === 'images') {
      const activeVariant = buildImageQueryVariant(query, intent.resolvedCategory, pageno);
      const backupVariant = buildImageQueryVariant(query, intent.resolvedCategory, pageno + 1);

      let ddgImages: QuickSearchResultItem[] = [];
      let ddgFailed = false;
      try {
        const rawDdg = await fetchDuckDuckGoImages(activeVariant, effectiveSafeSearchOff, {
          baseQueryForMatch: query,
        });
        ddgImages = rawDdg.filter(
          (item) =>
            Boolean(item.imgSrc || item.thumbnail) &&
            !isBlockedAnimatedOrBooruNsfw(item, query) &&
            !isBlockedByPermanentMinorSafetyGuard(item, query) &&
            !isBlockedByPermanentAbuseGuard(item, query) &&
            !isAiGeneratorAdBaitOrInfographicSpam(item) &&
            !isUnmoderatedDoujinScanDumpImageResult(item) &&
            !isNonArtGamingYoutubeOrGeneratorImageJunk(item, query) &&
            (effectiveSafeSearchOff ||
              !isExplicitNsfwResultOnSfwSearch(item, item.url, item.displayDomain)) &&
            !isImageSpamResult(item, query) &&
            !isWikimediaImageSpam(item, query) &&
            isRelevantImageResult(item, query)
        );
      } catch {
        ddgFailed = true;
      }

      let combinedResults: QuickSearchResultItem[] = [...ddgImages];
      let unresponsiveEngines: string[] = [];

      // If fetchDuckDuckGoImages throws an error or returns < 5 images,
      // await a parallel fallback to SearXNG with categories=images, merging the results.
      if (ddgFailed || ddgImages.length < 5) {
        const searxTasks: Array<
          Promise<{ results: QuickSearchResultItem[]; unresponsiveEngines: string[] }>
        > = [
          querySearxngCategory({
            query: activeVariant,
            baseQueryForMatch: query,
            tab: 'images',
            pageno: 1,
            safeSearchOff: effectiveSafeSearchOff,
            searxngUrl: opts.searxngUrl,
            searchCategory: effectiveCategory,
          }),
        ];
        if (backupVariant !== activeVariant) {
          searxTasks.push(
            querySearxngCategory({
              query: backupVariant,
              baseQueryForMatch: query,
              tab: 'images',
              pageno: 1,
              safeSearchOff: effectiveSafeSearchOff,
              searxngUrl: opts.searxngUrl,
              searchCategory: effectiveCategory,
            })
          );
        }

        const settledFallbacks = await Promise.allSettled(searxTasks);
        for (const s of settledFallbacks) {
          if (s.status === 'fulfilled') {
            combinedResults.push(...s.value.results);
            if (unresponsiveEngines.length === 0) {
              unresponsiveEngines = s.value.unresponsiveEngines;
            }
          }
        }
      } else {
        // Even when DDG returns >= 5 images, enrich with SearXNG images in parallel for deep result pools
        try {
          const searxng = await querySearxngCategory({
            query: activeVariant,
            baseQueryForMatch: query,
            tab: 'images',
            pageno: 1,
            safeSearchOff: effectiveSafeSearchOff,
            searxngUrl: opts.searxngUrl,
            searchCategory: effectiveCategory,
          });
          combinedResults.push(...searxng.results);
          unresponsiveEngines = searxng.unresponsiveEngines;
        } catch {
          // keep DDG images
        }
      }

      // Apply Stage 1 Threat Shield + Permanent Minor Safety Guard + High-Risk Doujin/Booru Guard + Image Spam Filter + customBlockedDomains + Safe Mode filtering to images
      const rawImageCount = combinedResults.length;
      const animatedQuery = isAnimatedSearchQuery(query);
      const shieldFiltered = combinedResults.filter((item) => {
        if (!item.imgSrc && !item.thumbnail) return false;
        if (
          isBlockedAnimatedOrBooruNsfw(item, query) ||
          isBlockedByPermanentMinorSafetyGuard(item, query) ||
          isBlockedByPermanentAbuseGuard(item, query)
        ) {
          return false;
        }
        if (isAiGeneratorAdBaitOrInfographicSpam(item)) return false;
        if (isUnmoderatedDoujinScanDumpImageResult(item)) return false;
        if (isNonArtGamingYoutubeOrGeneratorImageJunk(item, query)) return false;
        if (
          !animatedQuery &&
          (isGifImageUrl(item.url) || isGifImageUrl(item.imgSrc) || isGifImageUrl(item.thumbnail))
        ) {
          return false;
        }
        const isTaggedArtBooru = isAllowedTaggedArtBooruHost(item);
        const matchTarget = isTaggedArtBooru
          ? `${item.title || ''} ${item.snippet || ''} ${extractUrlPathSlugText(item.url)} ${item.displayDomain || ''}`
          : `${item.title || ''} ${extractUrlPathSlugText(item.url)}`;
        if (calculateKeywordMatch(query, matchTarget) < 0.35) {
          return false;
        }
        if (isBlockedByQaThreatShield(item, blockedDomains, query)) {
          return false;
        }
        if (
          !effectiveSafeSearchOff &&
          isExplicitNsfwResultOnSfwSearch(item, item.url, item.displayDomain)
        ) {
          return false;
        }
        return true;
      });
      const filteredImagePool = filterVisualMatchesForSafeMode(
        shieldFiltered,
        effectiveSafeSearchOff
      );
      const blockedCount = rawImageCount - filteredImagePool.length;
      const merged = deduplicateResults(filteredImagePool, true);
      const deduplicatedCount = filteredImagePool.length - merged.length;
      let ranked = applyIntentProfileAndBlocklist(merged, profile, blockedDomains).map(
        (item) => {
          const enginesMatched =
            Array.isArray(item.enginesMatched) && item.enginesMatched.length > 0
              ? item.enginesMatched
              : Array.isArray(item.engines) && item.engines.length > 0
              ? item.engines
              : [item.engine || 'searxng'];
          const consensusCount = Math.max(1, enginesMatched.length);
          const qaVerified = consensusCount >= 2;
          return {
            ...item,
            enginesMatched,
            consensusCount,
            qaVerified,
            qaScore: Math.max(
              1,
              Math.min(99, 60 + scoreImageResolution(item) + (qaVerified ? 15 : 0))
            ),
          };
        }
      );

      if (
        effectiveSafeSearchOff &&
        (isExplicitAdultQuery || effectiveCategory === 'unfiltered') &&
        Boolean(process.env.GEMINI_API_KEY) &&
        ranked.length > 0
      ) {
        ranked = await filterSuspiciousThumbnailsWithVision(ranked, query, {
          timeoutMs: 3500,
          safeSearchOff: effectiveSafeSearchOff,
          effectiveCategory,
        });
      }

      return {
        results: ranked,
        query,
        tab,
        pageno,
        unresponsiveEngines,
        qaTelemetry: {
          rawCount: rawImageCount,
          blockedCount,
          deduplicatedCount,
          verifiedCount: ranked.filter((r) => r.qaVerified).length,
        },
      };
    }

    const mapFreeItemToQuickResult = (item: FreeProviderSearchItem): QuickSearchResultItem => ({
      title: item.title,
      url: item.url,
      snippet: item.snippet,
      thumbnail: item.thumbnail,
      imgSrc: item.imgSrc,
      duration: item.duration,
      publishedDate: item.publishedDate,
      engine: item.engine,
      engines: item.engines,
      enginesMatched: item.enginesMatched,
      displayDomain: item.displayDomain,
    });

    let combinedResults: QuickSearchResultItem[] = [];
    let unresponsiveEngines: string[] = [];
    let videoNextCursor: string | undefined;
    const isUnfiltered =
      effectiveSafeSearchOff &&
      (effectiveCategory === 'unfiltered' || isExplicitAdultQuery);
    const queryExplicitlyNamesYouTube = /\b(?:youtube|youtu\.be)\b/i.test(query);
    const queryExplicitlyNamesSocialOrDm =
      /\b(?:youtube|youtu\.be|tiktok|twitter|x\.com|dailymotion|dai\.ly)\b/i.test(query);
    const shouldExcludeSocialFromDdgVideos =
      isUnfiltered && !queryExplicitlyNamesSocialOrDm;
    const initialDdgVideoQuery = shouldExcludeSocialFromDdgVideos
      ? `${buildAdultSafetyExcludedQuery(query)} -site:youtube.com -site:tiktok.com -site:x.com -site:twitter.com -site:dailymotion.com`
      : query;
    let activeDdgVideoQuery = initialDdgVideoQuery;

    if (tab === 'all') {
      const [searxSettled, ddgSettled, redditSettled] = await Promise.allSettled([
        querySearxngCategory({
          query,
          tab: 'all',
          pageno,
          safeSearchOff: effectiveSafeSearchOff,
          searxngUrl: opts.searxngUrl,
        }),
        fetchDirectDuckDuckGoWeb(query, effectiveSafeSearchOff),
        fetchDirectRedditSearch(query, effectiveSafeSearchOff),
      ]);

      if (searxSettled.status === 'fulfilled') {
        combinedResults.push(...searxSettled.value.results);
        unresponsiveEngines = searxSettled.value.unresponsiveEngines;
      }
      if (ddgSettled.status === 'fulfilled' && ddgSettled.value.length > 0) {
        combinedResults.push(...ddgSettled.value.map(mapFreeItemToQuickResult));
      }
      if (redditSettled.status === 'fulfilled' && redditSettled.value.length > 0) {
        combinedResults.push(...redditSettled.value.map(mapFreeItemToQuickResult));
      }
    } else if (tab === 'videos') {
      const fetchDdgVideosWithFallback = async () => {
        const primary = await fetchDuckDuckGoVideos(
          initialDdgVideoQuery,
          effectiveSafeSearchOff,
          {
            baseQueryForMatch: query,
            pageno,
            nextCursor: opts.nextCursor,
          }
        );
        if (shouldExcludeSocialFromDdgVideos && primary.items.length < 5) {
          activeDdgVideoQuery = query;
          return fetchDuckDuckGoVideos(query, effectiveSafeSearchOff, {
            baseQueryForMatch: query,
            pageno,
            nextCursor: opts.nextCursor,
          });
        }
        return primary;
      };

      const [
        searxSettled,
        ddgVideosSettled,
        ytSettled,
        redditSettled,
        epornerSettled,
        redtubeSettled,
      ] = await Promise.allSettled([
        querySearxngCategory({
          query,
          tab: 'videos',
          pageno,
          safeSearchOff: effectiveSafeSearchOff,
          searxngUrl: opts.searxngUrl,
          searchCategory: effectiveCategory,
        }),
        fetchDdgVideosWithFallback(),
        isUnfiltered && !queryExplicitlyNamesYouTube
          ? Promise.resolve([] as FreeProviderSearchItem[])
          : fetchYouTubeDataApiVideos(query, effectiveSafeSearchOff, { pageno }),
        pageno === 1
          ? fetchDirectRedditSearch(query, effectiveSafeSearchOff)
          : Promise.resolve([] as FreeProviderSearchItem[]),
        isUnfiltered
          ? fetchEpornerPublicVideos(query, effectiveSafeSearchOff, { pageno })
          : Promise.resolve([] as FreeProviderSearchItem[]),
        isUnfiltered
          ? fetchRedtubePublicVideos(query, effectiveSafeSearchOff, { pageno })
          : Promise.resolve([] as FreeProviderSearchItem[]),
      ]);

      if (searxSettled.status === 'fulfilled') {
        combinedResults.push(...searxSettled.value.results);
        unresponsiveEngines = searxSettled.value.unresponsiveEngines;
      }
      if (epornerSettled.status === 'fulfilled' && epornerSettled.value.length > 0) {
        combinedResults.push(...epornerSettled.value.map(mapFreeItemToQuickResult));
      }
      if (redtubeSettled.status === 'fulfilled' && redtubeSettled.value.length > 0) {
        combinedResults.push(...redtubeSettled.value.map(mapFreeItemToQuickResult));
      }
      if (ddgVideosSettled.status === 'fulfilled') {
        if (ddgVideosSettled.value.items.length > 0) {
          combinedResults.push(...ddgVideosSettled.value.items.map(mapFreeItemToQuickResult));
        }
        if (ddgVideosSettled.value.nextCursor) {
          videoNextCursor = ddgVideosSettled.value.nextCursor;
        }
      }
      if (ytSettled.status === 'fulfilled' && ytSettled.value.length > 0) {
        combinedResults.push(...ytSettled.value.map(mapFreeItemToQuickResult));
      }
      if (redditSettled.status === 'fulfilled' && redditSettled.value.length > 0) {
        const videoRedditItems = redditSettled.value.filter((item) => item.isVideo);
        if (videoRedditItems.length > 0) {
          combinedResults.push(...videoRedditItems.map(mapFreeItemToQuickResult));
        }
      }
    } else {
      try {
        const searxng = await querySearxngCategory({
          query,
          tab,
          pageno,
          safeSearchOff: effectiveSafeSearchOff,
          searxngUrl: opts.searxngUrl,
          searchCategory: effectiveCategory,
        });
        combinedResults = searxng.results;
        unresponsiveEngines = searxng.unresponsiveEngines;
      } catch {
        // SearXNG failed or timed out — fall back to Zero-Key DuckDuckGo below
      }
    }

    // Zero-key DuckDuckGo fallback if all primary engines returned 0 results
    // (In tab === 'videos', NEVER fall back to general text-only web links)
    if (combinedResults.length === 0 && tab !== 'videos') {
      const ddgFallback = await fetchZeroKeyDuckDuckGoFallback({
        query,
        isVideo: false,
        safeSearchOff: effectiveSafeSearchOff,
      });
      combinedResults = ddgFallback.map((d) => ({
        title: d.title,
        url: d.url,
        snippet: d.snippet,
        thumbnail: d.thumbnail,
        engine: d.engine,
        engines: d.engines,
        enginesMatched: d.engines,
        displayDomain: d.displayDomain,
      }));
    }

    const qaOutcome = runQaFusionPipeline(combinedResults, {
      query,
      category: effectiveCategory,
      tab,
      isVideoSearch: tab === 'videos',
      safeSearchOff: effectiveSafeSearchOff,
      customBlockedDomains: opts.customBlockedDomains,
      customBoostDomains: opts.customBoostDomains,
    });

    let finalResults = qaOutcome.items;

    if (tab === 'videos' && finalResults.length > 0) {
      // Only apply the 2-card Vimeo/Dailymotion cap and shouldDropVimeo when nonVimeoDmCount >= 4;
      // when nonVimeoDmCount < 4, allow up to 12 Vimeo/Dailymotion results so pages are not starved to 2 cards.
      // Exception: in isUnfiltered mode, always cap dailymotion.com at max 2 per page unless explicitly searched.
      const nonVimeoDmCount = finalResults.filter(
        (r) => !isVimeoOrDailymotionResult(r.url, r.displayDomain)
      ).length;
      const nonSfwSocialCount = finalResults.filter(
        (r) => !isMainstreamSfwSocialVideoPlatform(r.url, r.displayDomain)
      ).length;
      const shouldDropVimeo =
        nonVimeoDmCount >= 4 &&
        (effectiveSafeSearchOff ||
          requestedCategory === 'anime' ||
          effectiveCategory === 'anime' ||
          intent.resolvedCategory === 'anime' ||
          String(opts.category || '').toLowerCase() === 'anime');
      const queryAsksForVimeoOrDm = /\b(?:vimeo|dailymotion|dai\.ly)\b/i.test(query);
      const queryExplicitlyNamesDailymotion = /\b(?:dailymotion|dai\.ly)\b/i.test(query);
      const maxVimeoDmPerPage = nonVimeoDmCount >= 4 ? 2 : 12;
      let vimeoDmPageCount = 0;
      let dailymotionUnfilteredCount = 0;

      const filterVideoCandidate = (item: QuickSearchResultItem): boolean => {
        if (
          isBlockedAnimatedOrBooruNsfw(item, query) ||
          isBlockedByPermanentMinorSafetyGuard(item, query) ||
          isBlockedByPermanentAbuseGuard(item, query)
        ) {
          return false;
        }
        if (isAiGeneratorAdBaitOrInfographicSpam(item)) {
          return false;
        }
        if (
          isNonVideoComicOrMangaResult(
            item.url,
            item.displayDomain,
            item.title,
            item.snippet
          )
        ) {
          return false;
        }
        if (!item.displayDomain || item.displayDomain.toLowerCase() === 'web') {
          return false;
        }
        if (isWikimediaDomainOrVideoNoise(item, item.url, item.displayDomain)) {
          return false;
        }
        if (shouldDropVimeo && isVimeoResult(item.url, item.displayDomain)) {
          return false;
        }
        const host = extractCleanUrlHostname(item.url || item.displayDomain || '');
        const reg = extractRegistrableDomain(item.url || item.displayDomain || '');
        const isDailymotionHost =
          host === 'dailymotion.com' ||
          host.endsWith('.dailymotion.com') ||
          host === 'dai.ly' ||
          reg === 'dailymotion.com' ||
          reg === 'dai.ly';
        if (isUnfiltered && !queryExplicitlyNamesDailymotion && isDailymotionHost) {
          if (dailymotionUnfilteredCount >= 2) {
            return false;
          }
          dailymotionUnfilteredCount++;
        }

        const explicitPlatform = queryExplicitlyNamesPlatform(
          query,
          item.url,
          item.displayDomain
        );
        if (
          isStrictTitleOverlapSfwSocialHost(item.url, item.displayDomain) &&
          !explicitPlatform
        ) {
          if (calculateKeywordMatch(query, item.title) < 0.5) {
            return false;
          }
        }
        if (
          isUnfiltered &&
          nonSfwSocialCount >= 4 &&
          (isMainstreamSfwSocialVideoPlatform(item.url, item.displayDomain) ||
            host === 'x.com' ||
            host.endsWith('.x.com') ||
            reg === 'x.com' ||
            host === 'twitter.com' ||
            host.endsWith('.twitter.com') ||
            reg === 'twitter.com') &&
          !explicitPlatform
        ) {
          if (
            host === 'tiktok.com' ||
            host.endsWith('.tiktok.com') ||
            reg === 'tiktok.com' ||
            host === 'youtube.com' ||
            host.endsWith('.youtube.com') ||
            host === 'youtu.be' ||
            reg === 'youtube.com' ||
            reg === 'youtu.be' ||
            host === 'bilibili.com' ||
            host.endsWith('.bilibili.com') ||
            reg === 'bilibili.com' ||
            host === 'vimeo.com' ||
            host.endsWith('.vimeo.com') ||
            reg === 'vimeo.com' ||
            host === 'x.com' ||
            host.endsWith('.x.com') ||
            reg === 'x.com' ||
            host === 'twitter.com' ||
            host.endsWith('.twitter.com') ||
            reg === 'twitter.com'
          ) {
            return false;
          }
        }
        const isVimeoOrDm = isVimeoOrDailymotionResult(item.url, item.displayDomain);
        if (!isVimeoOrDm || queryAsksForVimeoOrDm) {
          return true;
        }
        // Check ONLY item.title and URL path slug (NEVER item.snippet)
        const textOverlap = calculateKeywordMatch(
          query,
          `${item.title} ${extractUrlPathSlugText(item.url)}`
        );
        const minOverlap = nonVimeoDmCount >= 4 ? 0.65 : 0.25;
        if (
          textOverlap < minOverlap &&
          (combinedResults.length > 12 || nonVimeoDmCount >= 4)
        ) {
          return false;
        }
        if (vimeoDmPageCount >= maxVimeoDmPerPage) {
          return false;
        }
        vimeoDmPageCount++;
        return true;
      };

      const preFilteredVideoCandidates = finalResults.filter(filterVideoCandidate);

      // Run Video Classifier Engine (`classifyVideoResult`) on all merged candidates,
      // drop `'drop'` items (preserving `-80` short_form_social fallback only if < 4 items survive),
      // sort using `scoreAdjustment`, and flag `thumbNeedsReplacement` (including blurred Bing OVP thumbs).
      type QaVideoItem = (typeof finalResults)[number];
      type ClassifiedVideoEntry = {
        item: QaVideoItem & {
          thumbNeedsReplacement?: boolean;
        };
        sortScore: number;
        originalIdx: number;
      };
      const keptOrDemotedEntries: ClassifiedVideoEntry[] = [];
      const fallbackEntries: ClassifiedVideoEntry[] = [];

      const classifyAndCollect = (
        candidates: QaVideoItem[],
        idxOffset = 0
      ) => {
        candidates.forEach((candidate, idx) => {
          const classification = classifyVideoResult(candidate, {
            query,
            safeSearchOff: effectiveSafeSearchOff,
            effectiveCategory,
          });

          if (
            classification.videoKind === 'safety_blocked' ||
            classification.videoKind === 'snippet_only_spam'
          ) {
            return;
          }

          const baseScore =
            typeof candidate.qaScore === 'number' ? candidate.qaScore : 50;
          const enrichedCandidate = {
            ...candidate,
            ...(classification.thumbNeedsReplacement
              ? { thumbNeedsReplacement: true }
              : {}),
          };

          if (classification.action === 'drop') {
            if (classification.videoKind === 'short_form_social') {
              fallbackEntries.push({
                item: enrichedCandidate,
                sortScore: baseScore - 80,
                originalIdx: idxOffset + idx,
              });
            }
            return;
          }

          keptOrDemotedEntries.push({
            item: enrichedCandidate,
            sortScore: baseScore + classification.scoreAdjustment,
            originalIdx: idxOffset + idx,
          });
        });
      };

      classifyAndCollect(preFilteredVideoCandidates, 0);

      // If surviving video results after classification are < 10,
      // fetch 1 more fetchDuckDuckGoVideos cursor batch (and an unfiltered companion -site: batch if still < 10)
      // and merge/dedupe so every page has 12-24 videos with sharp tse*.explicit.bing.net thumbnails.
      const seenVideoUrls = new Set(
        keptOrDemotedEntries.map((e) => e.item.url.trim())
      );

      const mergeSupplementaryDdgBatch = (
        batchItems: FreeProviderSearchItem[],
        idxBase: number
      ) => {
        if (batchItems.length === 0) return;
        const rawExtraMapped = batchItems
          .map(mapFreeItemToQuickResult)
          .filter((item) => !seenVideoUrls.has(item.url.trim()));
        if (rawExtraMapped.length === 0) return;
        const extraQa = runQaFusionPipeline(rawExtraMapped, {
          query,
          category: effectiveCategory,
          tab,
          isVideoSearch: true,
          safeSearchOff: effectiveSafeSearchOff,
          customBlockedDomains: opts.customBlockedDomains,
          customBoostDomains: opts.customBoostDomains,
        });
        const extraFiltered = extraQa.items.filter((item) => {
          if (seenVideoUrls.has(item.url.trim())) return false;
          const ok = filterVideoCandidate(item);
          if (ok) seenVideoUrls.add(item.url.trim());
          return ok;
        });
        classifyAndCollect(extraFiltered, idxBase);
      };

      const countSharpKeptEntries = () =>
        keptOrDemotedEntries.filter((e) => !e.item.thumbNeedsReplacement).length;

      if (
        (keptOrDemotedEntries.length < 10 || countSharpKeptEntries() < 10) &&
        videoNextCursor
      ) {
        try {
          const extraBatch = await fetchDuckDuckGoVideos(
            activeDdgVideoQuery,
            effectiveSafeSearchOff,
            {
              baseQueryForMatch: query,
              pageno: pageno + 1,
              nextCursor: videoNextCursor,
            }
          );
          if (extraBatch.nextCursor) {
            videoNextCursor = extraBatch.nextCursor;
          }
          mergeSupplementaryDdgBatch(
            extraBatch.items,
            preFilteredVideoCandidates.length + keptOrDemotedEntries.length
          );
        } catch {
          // Keep existing classified entries if supplementary batch fails
        }
      }

      if (
        (keptOrDemotedEntries.length < 10 || countSharpKeptEntries() < 10) &&
        shouldExcludeSocialFromDdgVideos
      ) {
        const companionModifiers =
          pageno % 2 === 1 ? ['uncensored', 'episode'] : ['episode', 'uncensored'];
        for (const mod of companionModifiers) {
          if (countSharpKeptEntries() >= 12) break;
          if (new RegExp(`\\b${mod}\\b`, 'i').test(query)) continue;
          const companionDdgQuery = `${query} ${mod} -site:youtube.com -site:tiktok.com -site:x.com -site:twitter.com -site:dailymotion.com`;
          try {
            const compBatch = await fetchDuckDuckGoVideos(
              companionDdgQuery,
              effectiveSafeSearchOff,
              {
                baseQueryForMatch: query,
                pageno: 1,
              }
            );
            if (!videoNextCursor && compBatch.nextCursor) {
              videoNextCursor = compBatch.nextCursor;
            }
            mergeSupplementaryDdgBatch(
              compBatch.items,
              preFilteredVideoCandidates.length + keptOrDemotedEntries.length
            );
          } catch {
            // ignore companion batch failure
          }
        }
      }

      const activeVideoEntries =
        keptOrDemotedEntries.length >= 4
          ? keptOrDemotedEntries
          : [...keptOrDemotedEntries, ...fallbackEntries];

      activeVideoEntries.sort((a, b) =>
        b.sortScore !== a.sortScore
          ? b.sortScore - a.sortScore
          : a.originalIdx - b.originalIdx
      );

      // Enforce a strict max 2 results per domain per page on tab === 'videos' in unfiltered/adult mode
      // (while allowing normal SFW searches dominated by mainstream video hosts like YouTube to return >= 12 results).
      const maxPerDomainVideoCap = isUnfiltered ? 2 : 12;

      const preEnrichDomainCounts = new Map<string, number>();
      const diverseVideoEntries = activeVideoEntries.filter((entry) => {
        const domKey = (
          entry.item.displayDomain ||
          extractRegistrableDomain(entry.item.url) ||
          ''
        )
          .trim()
          .toLowerCase();
        if (!domKey) return true;
        const count = preEnrichDomainCounts.get(domKey) || 0;
        if (count >= maxPerDomainVideoCap) return false;
        preEnrichDomainCounts.set(domKey, count + 1);
        return true;
      });

      const classifiedVideoResults = diverseVideoEntries.map((entry) => entry.item);

      // Upgrade up to top 24 video results missing a crisp thumbnail (or flagged with thumbNeedsReplacement,
      // including blurred Bing OVP thumbnails) to og:image / twitter:image / <video poster> covers,
      // while ALWAYS preserving the original thumbnail if scraping fails, times out, or returns a placeholder/403.
      const topSlice = classifiedVideoResults.slice(0, 24);
      const originalThumbs = topSlice.map((item) => item.thumbnail || item.imgSrc);
      const restSlice = classifiedVideoResults.slice(24);
      const enrichedTop = await enrichMissingThumbnails(topSlice, 24, { timeoutMs: 2800 });
      const preservedTop = enrichedTop.map((item, idx) => {
        const origThumb = originalThumbs[idx];
        if (!item.thumbnail && origThumb) {
          return { ...item, thumbnail: origThumb };
        }
        return item;
      });
      const mergedAfterEnrich = [...preservedTop, ...restSlice];

      // Post-enrichment thumbnail quality & host tier pass:
      // - Never delete hanime.tv or major video sites just because Google returned encrypted-tbn;
      //   instead sort sharp-thumbnail videos ahead of encrypted-tbn items with a mild -15 penalty.
      // - Demote low-quality scraper/aggregator mirrors (lewdvault.com, mejav.tv, hdongman.me, brasilhentai.club)
      //   by -30 below established video hosts (hanime.tv, eporner.com, pornhub.com, xvideos.com, spankbang.com,
      //   redtube.com, rule34video.com, hentaiporn.tube, saradahentai.com).
      const ENCRYPTED_TBN_THUMB_RE =
        /^https?:\/\/(?:encrypted-tbn\d*\.gstatic\.com|www\.gstatic\.com\/images\?q=tbn:)/i;

      const postEnrichScored = mergedAfterEnrich.map((item, idx) => {
        const origThumb = idx < originalThumbs.length ? originalThumbs[idx] : item.thumbnail;
        const currentThumb = (item.thumbnail || item.imgSrc || '').trim();
        const wasReplacedWithNewThumb = Boolean(
          currentThumb && origThumb && currentThumb !== origThumb
        );
        const isEncryptedTbn = ENCRYPTED_TBN_THUMB_RE.test(currentThumb);
        const isStillLowResOrBlurry =
          !currentThumb ||
          isEncryptedTbn ||
          isTinyOrBlurryLowResThumbnail(currentThumb) ||
          isBlurredBingOvpAdultThumbnail(
            currentThumb,
            item.url,
            item.displayDomain,
            item,
            isUnfiltered
          );
        const stillNeedsReplacement =
          isStillLowResOrBlurry ||
          (Boolean(item.thumbNeedsReplacement) && !wasReplacedWithNewThumb);

        const isLowQualityScraper = isLowQualityVideoScraperMirror(
          item.url,
          item.displayDomain
        );
        const isEstablishedHost = isEstablishedVideoHost(
          item.url,
          item.displayDomain
        );

        const baseQaScore = typeof item.qaScore === 'number' ? item.qaScore : 50;
        const thumbPenalty = stillNeedsReplacement ? 15 : 0;
        const scraperPenalty = isLowQualityScraper ? 30 : 0;
        const adjustedQaScore = Math.max(
          1,
          Math.min(99, baseQaScore - thumbPenalty - scraperPenalty)
        );
        const baseSortScore =
          idx < diverseVideoEntries.length
            ? diverseVideoEntries[idx].sortScore
            : baseQaScore;
        const adjustedSortScore =
          baseSortScore -
          thumbPenalty -
          scraperPenalty +
          (isEstablishedHost ? 15 : 0);

        return {
          item: {
            ...item,
            qaScore: adjustedQaScore,
            thumbNeedsReplacement: stillNeedsReplacement,
          },
          adjustedSortScore,
          isEncryptedTbn,
          stillNeedsReplacement,
          idx,
        };
      });

      postEnrichScored.sort((a, b) =>
        b.adjustedSortScore !== a.adjustedSortScore
          ? b.adjustedSortScore - a.adjustedSortScore
          : a.idx - b.idx
      );

      // Final per-domain diversity enforcement on tab === 'videos'
      const postEnrichDomainCounts = new Map<string, number>();
      const finalPostEnrichEntries = postEnrichScored.filter((entry) => {
        const domKey = (
          entry.item.displayDomain ||
          extractRegistrableDomain(entry.item.url) ||
          ''
        )
          .trim()
          .toLowerCase();
        if (!domKey) return true;
        const count = postEnrichDomainCounts.get(domKey) || 0;
        if (count >= maxPerDomainVideoCap) return false;
        postEnrichDomainCounts.set(domKey, count + 1);
        return true;
      });

      finalResults = finalPostEnrichEntries.map((entry) => entry.item);
    }

    // Optional Visual Minor-Safety Batch Filter ONLY when effectiveSafeSearchOff === true and query is explicit adult or unfiltered
    if (
      tab === 'videos' &&
      effectiveSafeSearchOff &&
      (isExplicitAdultQuery || effectiveCategory === 'unfiltered') &&
      Boolean(process.env.GEMINI_API_KEY) &&
      finalResults.length > 0
    ) {
      finalResults = await filterSuspiciousThumbnailsWithVision(finalResults, query, {
        timeoutMs: 3500,
        safeSearchOff: effectiveSafeSearchOff,
        effectiveCategory,
      });
    }

    return {
      results: finalResults,
      query,
      tab,
      pageno,
      unresponsiveEngines,
      ...(videoNextCursor ? { nextCursor: videoNextCursor } : {}),
      qaTelemetry: qaOutcome.qaTelemetry,
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Quick search failed';
    return {
      error: true,
      message,
      paragraphs: [],
      kind: 'unsupported',
      results: [],
      query,
      tab,
      pageno,
      unresponsiveEngines: [],
    };
  }
}

export async function handleQuickSearchRoute(
  req: { body?: Record<string, unknown> },
  res: { status: (code: number) => { json: (body: unknown) => void } }
): Promise<void> {
  try {
    const body = req?.body || {};
    const query = typeof body.query === 'string' ? body.query.trim() : '';
    if (!query) {
      res.status(200).json({
        error: true,
        message: 'Missing query',
        paragraphs: [],
        kind: 'unsupported',
        results: [],
      });
      return;
    }
    const outcome = await runQuickSearch({
      query,
      tab: (body.tab as QuickSearchTab) || 'all',
      pageno: typeof body.pageno === 'number' ? body.pageno : 1,
      safeSearchOff: Boolean(body.safeSearchOff),
      searxngUrl: typeof body.searxngUrl === 'string' ? body.searxngUrl : undefined,
      nextCursor: typeof body.nextCursor === 'string' ? body.nextCursor : undefined,
      category: typeof body.category === 'string' ? body.category : undefined,
      customBlockedDomains: body.customBlockedDomains as string[] | string | undefined,
    });
    res.status(200).json(outcome);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Quick search failed';
    res.status(200).json({
      error: true,
      message,
      paragraphs: [],
      kind: 'unsupported',
      results: [],
    });
  }
}
