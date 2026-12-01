/**
 * server/search/quickSearch.ts
 * Fast 0-Credit Multi-Category SearXNG Quick-Search Route.
 * No Gemini AI synthesis — purely SearXNG JSON, ~1-2s, 0 credits.
 */

import { unwrapSearchRedirectUrl, extractRegistrableDomain } from './resultEnricher';
import {
  detectSearchIntent,
  getSearchProfile,
  isValidSearchCategory,
  normalizeDomainList,
  SearchCategory,
  SearchProfile,
  urlMatchesDomainList,
} from './intentRouter';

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

export function upgradeMediaThumbnailResolution(
  url?: string,
  options: { preferPinterest736?: boolean } = {}
): string | undefined {
  if (!url) return undefined;
  let u = url;
  // 1. Pinterest direct CDN: upgrade to /originals/ master (or /736x/ fallback)
  if (u.includes('pinimg.com')) {
    const targetSegment = options.preferPinterest736 ? '/736x/' : '/originals/';
    u = u.replace(/\/(?:236x|736x|150x150|150x|170x|60x60|75x75_RS)\//g, targetSegment);
  }
  // 2. Bing Video & Image Thumbnail CDN: strip downscaling w= and h= query clamps
  if (u.includes('bing.net') || u.includes('bing.com')) {
    try {
      const parsed = new URL(u);
      parsed.searchParams.delete('w');
      parsed.searchParams.delete('h');
      u = parsed.toString();
    } catch {
      u = u.replace(/([?&])(?:w|h)=\d+&?/g, '$1').replace(/[?&]$/, '');
    }
  }
  // 3. Google Encrypted / User Content thumbnails: upgrade to unconstrained master (=s0)
  if (u.includes('googleusercontent.com') || u.includes('gstatic.com') || u.includes('ggpht.com')) {
    u = u
      .replace(/=w\d+-h\d+(?:-[a-z0-9-]+)*/gi, '=s0')
      .replace(/=s\d+(?:-[a-z0-9-]+)*/gi, '=s0');
    try {
      const parsed = new URL(u);
      parsed.searchParams.delete('w');
      parsed.searchParams.delete('h');
      parsed.searchParams.delete('s');
      u = parsed.toString();
    } catch {
      // keep string replacement result
    }
  }
  // 4. Twitter / X: upgrade to uncompressed master (name=orig)
  if (u.includes('twimg.com') && u.includes('name=')) {
    u = u.replace(/name=[a-z0-9_]+/i, 'name=orig');
  }
  return u;
}

const UNTRUSTED_MEDIA_DOMAINS = new Set([
  'perfektdamen.co',
  'static.perfektdamen.co',
]);

const SUSPICIOUS_AD_NETWORK_RE =
  /\b(?:perfektdamen\.co|popads\.net|popcash\.net|propellerads|exoclick|juicyads|trafficjunky|clickadu|hilltopads|adsterra|adnxs\.com|taboola\.com|outbrain\.com|mgid\.com|revcontent\.com|doubleclick\.net|googlesyndication\.com|adservice\.google)\b/i;

function isUntrustedUrl(rawUrl?: string): boolean {
  if (!rawUrl) return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  if (SUSPICIOUS_AD_NETWORK_RE.test(trimmed)) return true;
  try {
    const host = new URL(trimmed).hostname.toLowerCase().replace(/^www\./, '');
    for (const bad of UNTRUSTED_MEDIA_DOMAINS) {
      if (host === bad || host.endsWith(`.${bad}`)) return true;
    }
  } catch {
    // ignore unparseable URL
  }
  return false;
}

function isUntrustedMediaOrMalwareResult(
  url?: string,
  imgSrc?: string,
  thumbnail?: string
): boolean {
  return isUntrustedUrl(url) || isUntrustedUrl(imgSrc) || isUntrustedUrl(thumbnail);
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

  // Engine: use first item of engines array, or engine string
  const engine =
    Array.isArray(raw.engines) && raw.engines.length > 0
      ? String(raw.engines[0])
      : typeof raw.engine === 'string'
      ? raw.engine
      : 'searxng';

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
    displayDomain,
  };
}

const PLAYABLE_VIDEO_EXT_RE = /\.(?:mp4|webm|mov|m4v|ogv)(?:$|\?|#)/i;
const WIKIMEDIA_HOST_RE = /(?:^|\.)(?:wikimedia|wikipedia)\.org$/i;

function isWikimediaAudioOrTextNoise(item: QuickSearchResultItem): boolean {
  let host = item.displayDomain;
  try {
    host = new URL(item.url).hostname;
  } catch {
    // fallback to displayDomain
  }
  if (!WIKIMEDIA_HOST_RE.test(host) && !WIKIMEDIA_HOST_RE.test(item.displayDomain)) {
    return false;
  }
  return !PLAYABLE_VIDEO_EXT_RE.test(item.url);
}

function isWikimediaImageSpam(item: QuickSearchResultItem, query: string): boolean {
  if (/\bwiki/i.test(query)) return false;
  const candidates = [item.displayDomain, item.url, item.imgSrc, item.thumbnail];
  for (const candidate of candidates) {
    if (!candidate) continue;
    let host = candidate;
    if (/^https?:\/\//i.test(candidate)) {
      try {
        host = new URL(candidate).hostname;
      } catch {
        host = candidate;
      }
    }
    if (WIKIMEDIA_HOST_RE.test(host)) return true;
  }
  return false;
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

  // For images: deduplicate strictly by normalized media URL (and thumbnail URL)
  // so distinct photos across different sites that happen to share an SEO filename
  // like "short-hair-woman.jpg" are never erroneously collapsed into a single result.
  const resultList: QuickSearchResultItem[] = [];

  for (const item of items) {
    const rawMedia = (item.imgSrc || item.thumbnail || '').trim();
    const mediaKey = normalizeImageMediaKey(rawMedia);
    const thumbKey = normalizeImageMediaKey(item.thumbnail);
    if (!mediaKey) continue;
    if (seenMedia.has(mediaKey) || (thumbKey && seenMedia.has(thumbKey))) continue;

    resultList.push(item);
    seenMedia.add(mediaKey);
    if (thumbKey) seenMedia.add(thumbKey);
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
function buildBraveCompatibleCompanionQueries(rawQuery: string): string[] {
  const clean = rawQuery.trim().replace(/\s+/g, ' ');
  if (!clean) return [];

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
    const softened = clean
      .replace(
        /\b(?:hot|sexy|hottie|babe|nsfw|18\+|uncensored|nude|naked|erotic|sensual|busty|curvy|spicy|thicc)\b/gi,
        'attractive model'
      )
      .replace(/\s+/g, ' ')
      .trim();
    if (softened && softened.toLowerCase() !== clean.toLowerCase()) {
      companions.push(softened);
    }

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

  const animeAngles = [
    `${altCore} fanart`,
    `${safeCore} illustration`,
    `${altCore} character art`,
    `${safeCore} wallpaper`,
    `${altCore} aesthetic`,
    `${safeCore} official art`,
    `${altCore} key visual`,
    `${safeCore} anime portrait`,
    `${altCore} hd artwork`,
    `${safeCore} sketch`,
    `${altCore} studio art`,
    `${safeCore} concept art`,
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

  const generalOrPortraitAngles = [
    altCore !== safeCore ? altCore : `${safeCore} portrait`,
    `${safeCore} portrait`,
    `${altCore} aesthetic`,
    `${safeCore} photoshoot`,
    `${altCore} model`,
    `${safeCore} style`,
    `${altCore} photography`,
    `${safeCore} look`,
    `${altCore} closeup`,
    `${safeCore} fashion`,
    `${altCore} studio`,
    `${safeCore} editorial`,
    `${altCore} beauty`,
    `${safeCore} gallery`,
    `${altCore} inspiration`,
    `${safeCore} glamour`,
    `${altCore} candid`,
    `${safeCore} street style`,
    `${altCore} hd photos`,
  ];

  const pool =
    resolvedCategory === 'anime'
      ? animeAngles
      : resolvedCategory === 'gaming'
      ? gamingAngles
      : generalOrPortraitAngles;

  const angleIndex = (Math.max(2, pageno) - 2) % pool.length;
  return pool[angleIndex];
}

// ─── Main exported function ───────────────────────────────────────────────────

async function querySearxngCategory(opts: {
  query: string;
  baseQueryForMatch?: string;
  tab: QuickSearchTab;
  pageno: number;
  safeSearchOff: boolean;
  searxngUrl?: string;
}): Promise<{ results: QuickSearchResultItem[]; unresponsiveEngines: string[] }> {
  const { query, baseQueryForMatch, tab, pageno, safeSearchOff, searxngUrl } = opts;
  const matchQuery = baseQueryForMatch || query;
  const baseUrl = resolveBaseUrl(searxngUrl);
  const category = tabToCategory(tab);
  const safeSearch = safeSearchOff ? 0 : 1;

  const searchUrl =
    `${baseUrl}/search` +
    `?q=${encodeURIComponent(query)}` +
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
    rawJson = (await resp.json()) as Record<string, unknown>;
  } finally {
    clearTimeout(timeoutId);
  }

  const rawResults = Array.isArray(rawJson.results) ? rawJson.results : [];
  const normalized: QuickSearchResultItem[] = (
    rawResults as Record<string, unknown>[]
  )
    .map(normalizeResult)
    .filter((item): item is QuickSearchResultItem => item !== null);

  let filtered = normalized;
  if (tab === 'videos') {
    filtered = normalized.filter((item) => !isWikimediaAudioOrTextNoise(item));
  } else if (tab === 'images') {
    filtered = normalized
      .filter(
        (item) =>
          Boolean(item.imgSrc || item.thumbnail) &&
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

  const requestedCategory: SearchCategory = isValidSearchCategory(opts.category)
    ? opts.category
    : 'auto';
  const intent = await detectSearchIntent(query, {
    requestedCategory,
    useGeminiFallback: false,
  });
  const profile = getSearchProfile(intent.resolvedCategory);
  const blockedDomains = normalizeDomainList(opts.customBlockedDomains);
  const effectiveSafeSearchOff =
    opts.category === 'unfiltered' ||
    Boolean(opts.safeSearchOff) ||
    (intent.resolvedCategory === 'unfiltered' && profile.safesearchOff) ||
    SUGGESTIVE_OR_BLOCKED_IMAGE_MODIFIERS_RE.test(query);

  if (tab === 'images') {
    // Execute 1 clean SearXNG query per call (at SearXNG pageno=1 so `brave.images` and `pinterest`
    // both run without triggering Brave's concurrent-request rate limiter).
    const activeVariant = buildImageQueryVariant(query, intent.resolvedCategory, pageno);
    let searxng = await querySearxngCategory({
      query: activeVariant,
      baseQueryForMatch: query,
      tab: 'images',
      pageno: 1,
      safeSearchOff: effectiveSafeSearchOff,
      searxngUrl: opts.searxngUrl,
    });

    let combinedResults = [...searxng.results];

    // If the first angle returned fewer than 15 results, try the next rotated angle sequentially
    if (combinedResults.length < 15) {
      const backupVariant = buildImageQueryVariant(query, intent.resolvedCategory, pageno + 1);
      if (backupVariant !== activeVariant) {
        try {
          const backup = await querySearxngCategory({
            query: backupVariant,
            baseQueryForMatch: query,
            tab: 'images',
            pageno: 1,
            safeSearchOff: effectiveSafeSearchOff,
            searxngUrl: opts.searxngUrl,
          });
          combinedResults.push(...backup.results);
        } catch {
          // keep combinedResults
        }
      }
    }

    const merged = deduplicateResults(combinedResults, true);
    const ranked = applyIntentProfileAndBlocklist(merged, profile, blockedDomains);

    return {
      results: ranked,
      query,
      tab,
      pageno,
      unresponsiveEngines: searxng.unresponsiveEngines,
    };
  }

  const searxng = await querySearxngCategory({
    query,
    tab,
    pageno,
    safeSearchOff: effectiveSafeSearchOff,
    searxngUrl: opts.searxngUrl,
  });

  return {
    results: applyIntentProfileAndBlocklist(searxng.results, profile, blockedDomains),
    query,
    tab,
    pageno,
    unresponsiveEngines: searxng.unresponsiveEngines,
  };
}
