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

function matchesStrictMultiWordQuery(item: QuickSearchResultItem, query: string): boolean {
  if (item.title.trim().length <= 30) return true;
  const words = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 2);
  if (words.length < 2) return true;
  const haystack = `${item.title} ${item.snippet} ${item.url}`.toLowerCase();
  return words.every((w) => haystack.includes(w));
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
  if (slug.length < 5 || GENERIC_IMAGE_SLUGS.has(slug.replace(/-/g, ''))) return '';
  return slug;
}

function normalizeImageTitleSlug(title: string): string {
  const words = title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
  if (words.length < 3) return '';
  const threeWordSlug = words.slice(0, 3).join('-');
  return threeWordSlug.length >= 8 ? threeWordSlug : '';
}

export function extractImageSlug(url: string, title: string): string {
  return extractCoreImageFilenameSlug(url) || normalizeImageTitleSlug(title);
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

  // For images: also deduplicate across domains by core filename slug & 3-word title slug,
  // keeping only the highest-resolution copy.
  const resultList: QuickSearchResultItem[] = [];
  const slugToIndex = new Map<string, number>();
  const titleToIndex = new Map<string, number>();

  for (const item of items) {
    const urlKey = item.url.trim();
    const mediaKey = (item.imgSrc || item.thumbnail || '').trim();
    if (urlKey && seenUrls.has(urlKey)) continue;
    if (mediaKey && seenMedia.has(mediaKey)) continue;

    const fileSlug = extractCoreImageFilenameSlug(item.imgSrc || item.thumbnail || '');
    const titleSlug = normalizeImageTitleSlug(item.title);
    const combinedSlug = extractImageSlug(item.imgSrc || item.thumbnail || item.url, item.title);
    const existingIdx =
      (fileSlug && slugToIndex.has(fileSlug) ? slugToIndex.get(fileSlug) : undefined) ??
      (titleSlug && titleToIndex.has(titleSlug) ? titleToIndex.get(titleSlug) : undefined) ??
      (combinedSlug && slugToIndex.has(combinedSlug) ? slugToIndex.get(combinedSlug) : undefined);

    if (existingIdx !== undefined) {
      const existing = resultList[existingIdx];
      if (scoreImageResolution(item) > scoreImageResolution(existing)) {
        resultList[existingIdx] = item;
        if (urlKey) seenUrls.add(urlKey);
        if (mediaKey) seenMedia.add(mediaKey);
      }
      continue;
    }

    const nextIdx = resultList.length;
    resultList.push(item);
    if (urlKey) seenUrls.add(urlKey);
    if (mediaKey) seenMedia.add(mediaKey);
    if (fileSlug) slugToIndex.set(fileSlug, nextIdx);
    if (titleSlug) titleToIndex.set(titleSlug, nextIdx);
    if (combinedSlug) slugToIndex.set(combinedSlug, nextIdx);
  }

  return resultList;
}

const ddgNextCursorCache = new Map<string, string>();

function makeDdgCursorCacheKey(query: string, safeSearchOff: boolean, pageno: number): string {
  return `${query.trim().toLowerCase()}::${safeSearchOff ? 0 : 1}::${pageno}`;
}

function buildImageQueryVariant(
  baseQuery: string,
  resolvedCategory: string,
  pageno: number
): string {
  const clean = baseQuery.trim();
  if (pageno <= 2) return clean;
  if (pageno <= 4) {
    if (resolvedCategory === 'anime') return `${clean} fanart`;
    if (resolvedCategory === 'gaming') return `${clean} wallpaper`;
    if (resolvedCategory === 'unfiltered') return `${clean} photoshoot`;
    return `${clean} photos`;
  }
  if (pageno <= 6) {
    if (resolvedCategory === 'anime') return `${clean} illustration`;
    if (resolvedCategory === 'unfiltered') return `${clean} high res`;
    return `${clean} gallery`;
  }
  if (pageno <= 8) return `${clean} aesthetic`;
  if (pageno <= 10) return `${clean} portrait`;

  const deepAngles =
    resolvedCategory === 'anime'
      ? ['pixiv', 'wallpaper', 'character art', 'artwork']
      : resolvedCategory === 'unfiltered'
      ? ['glamour', 'editorial', 'studio', 'model']
      : ['hd', 'editorial', 'wallpaper', 'stills'];
  const idx = Math.floor((pageno - 11) / 2) % deepAngles.length;
  return `${clean} ${deepAngles[idx]}`;
}

async function fetchDuckDuckGoImages(opts: {
  query: string;
  pageno: number;
  safeSearchOff: boolean;
  nextCursor?: string;
}): Promise<{ items: QuickSearchResultItem[]; nextCursor?: string }> {
  const { query, pageno, safeSearchOff, nextCursor } = opts;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 12_000);

  try {
    const safeParam = safeSearchOff ? '-2' : '1';
    // Each 2-page query angle variant starts a fresh DDG session (localPage 1 -> s=0, localPage 2 -> s=35)
    const localPage = ((Math.max(1, pageno) - 1) % 2) + 1;
    const localOffset = ((Math.max(1, pageno) - 1) % 2) * 35;

    const cachedNext =
      localPage > 1
        ? nextCursor || ddgNextCursorCache.get(makeDdgCursorCacheKey(query, safeSearchOff, localPage))
        : undefined;

    let imagesUrl: string;
    if (cachedNext) {
      const resolved = new URL(cachedNext, 'https://duckduckgo.com');
      resolved.searchParams.set('safesearch', safeParam);
      imagesUrl = resolved.toString();
    } else {
      const tokenUrl = `https://duckduckgo.com/?q=${encodeURIComponent(query)}`;
      const htmlResp = await fetch(tokenUrl, {
        signal: controller.signal,
        headers: {
          'User-Agent': REALISTIC_UA,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      });
      if (!htmlResp.ok) {
        throw new Error(`DDG token HTTP ${htmlResp.status}`);
      }
      const html = await htmlResp.text();
      const vqdMatch = html.match(/vqd=['"]?([^'"&]+)/i);
      const vqd = vqdMatch?.[1]?.trim();
      if (!vqd) {
        throw new Error('DDG vqd token not found');
      }

      imagesUrl =
        `https://duckduckgo.com/i.js?l=us-en&o=json` +
        `&q=${encodeURIComponent(query)}` +
        `&vqd=${encodeURIComponent(vqd)}` +
        `&f=,,,,,&p=${localPage}&s=${localOffset}&safesearch=${safeParam}`;
    }

    const jsonResp = await fetch(imagesUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent': REALISTIC_UA,
        Referer: 'https://duckduckgo.com/',
        Accept: 'application/json',
      },
    });
    if (!jsonResp.ok) {
      throw new Error(`DDG i.js HTTP ${jsonResp.status}`);
    }
    const json = (await jsonResp.json()) as {
      results?: Array<Record<string, unknown>>;
      next?: string;
    };
    const rawList = Array.isArray(json.results) ? json.results : [];
    const returnedNext = typeof json.next === 'string' && json.next.trim() ? json.next.trim() : undefined;
    if (returnedNext && localPage === 1) {
      ddgNextCursorCache.set(
        makeDdgCursorCacheKey(query, safeSearchOff, 2),
        returnedNext
      );
      if (ddgNextCursorCache.size > 300) {
        const oldest = ddgNextCursorCache.keys().next().value;
        if (oldest !== undefined) ddgNextCursorCache.delete(oldest);
      }
    }

    const mapped: QuickSearchResultItem[] = [];
    for (const r of rawList) {
      const rawUrl = String(r.url || '');
      const url = unwrapSearchRedirectUrl(rawUrl) || rawUrl;
      const rawImg = typeof r.image === 'string' && r.image ? r.image : undefined;
      const rawThumb = typeof r.thumbnail === 'string' && r.thumbnail ? r.thumbnail : rawImg;
      const imgSrc = upgradeMediaThumbnailResolution(rawImg || rawThumb);
      const thumbnail = upgradeMediaThumbnailResolution(rawThumb, {
        preferPinterest736: true,
      });
      if (!imgSrc && !thumbnail) continue;

      const displayDomain =
        extractRegistrableDomain(url) ||
        (() => {
          try {
            return new URL(url).hostname.replace(/^www\./, '');
          } catch {
            return '';
          }
        })();

      const item: QuickSearchResultItem = {
        title: String(r.title || '').trim() || query,
        url,
        snippet: typeof r.source === 'string' ? r.source.trim() : '',
        thumbnail,
        imgSrc,
        engine: 'web images (free)',
        displayDomain,
      };

      if (isUntrustedMediaOrMalwareResult(url, imgSrc, thumbnail)) continue;
      if (isWikimediaImageSpam(item, query)) continue;
      mapped.push(item);
    }

    return {
      items: deduplicateResults(mapped, true),
      nextCursor: localPage === 1 ? returnedNext : undefined,
    };
  } finally {
    clearTimeout(timeoutId);
  }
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
  const timeoutId = setTimeout(() => controller.abort(), 45_000);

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
    filtered = normalized.filter(
      (item) =>
        !isWikimediaImageSpam(item, matchQuery) &&
        matchesStrictMultiWordQuery(item, matchQuery)
    );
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
  const { query, tab = 'all', pageno = 1, nextCursor } = opts;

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
    (intent.resolvedCategory === 'unfiltered' && profile.safesearchOff);

  if (tab === 'images') {
    const activeQuery = buildImageQueryVariant(query, intent.resolvedCategory, pageno);
    const localPage = ((Math.max(1, pageno) - 1) % 2) + 1;

    if (pageno === 1) {
      let ddgResults: QuickSearchResultItem[] = [];
      let nextDdgCursor: string | undefined;
      try {
        const ddg = await fetchDuckDuckGoImages({
          query: activeQuery,
          pageno: 1,
          safeSearchOff: effectiveSafeSearchOff,
          nextCursor,
        });
        ddgResults = ddg.items;
        nextDdgCursor = ddg.nextCursor;
      } catch {
        // Fall back to SearXNG images
      }

      if (ddgResults.length >= 10) {
        const ranked = applyIntentProfileAndBlocklist(ddgResults, profile, blockedDomains);
        return {
          results: ranked,
          query,
          tab,
          pageno,
          unresponsiveEngines: [],
          nextCursor: nextDdgCursor,
        };
      }

      let searxngResults: QuickSearchResultItem[] = [];
      let unresponsiveEngines: string[] = [];
      try {
        const searxng = await querySearxngCategory({
          query: activeQuery,
          baseQueryForMatch: query,
          tab: 'images',
          pageno: 1,
          safeSearchOff: effectiveSafeSearchOff,
          searxngUrl: opts.searxngUrl,
        });
        searxngResults = searxng.results;
        unresponsiveEngines = searxng.unresponsiveEngines;
      } catch {
        // Keep whatever ddgResults we have
      }

      const merged = deduplicateResults([...ddgResults, ...searxngResults], true);
      return {
        results: applyIntentProfileAndBlocklist(merged, profile, blockedDomains),
        query,
        tab,
        pageno,
        unresponsiveEngines,
        nextCursor: nextDdgCursor,
      };
    }

    // Dual-Engine Stream with Deep-Page Query Rotation for pageno >= 2:
    // Each 2-page block rotates query angle so DDG receives a fresh search session
    // with localOffset ((pageno - 1) % 2) * 35, paired in parallel with SearXNG.
    const [ddgSettled, searxngSettled] = await Promise.allSettled([
      fetchDuckDuckGoImages({
        query: activeQuery,
        pageno,
        safeSearchOff: effectiveSafeSearchOff,
        nextCursor,
      }),
      querySearxngCategory({
        query: activeQuery,
        baseQueryForMatch: query,
        tab: 'images',
        pageno: localPage,
        safeSearchOff: effectiveSafeSearchOff,
        searxngUrl: opts.searxngUrl,
      }),
    ]);

    const ddgResults =
      ddgSettled.status === 'fulfilled' ? ddgSettled.value.items : [];
    const nextDdgCursor =
      ddgSettled.status === 'fulfilled' ? ddgSettled.value.nextCursor : undefined;
    const searxngResults =
      searxngSettled.status === 'fulfilled' ? searxngSettled.value.results : [];
    const unresponsiveEngines =
      searxngSettled.status === 'fulfilled'
        ? searxngSettled.value.unresponsiveEngines
        : [];

    const merged = deduplicateResults([...ddgResults, ...searxngResults], true);
    const ranked = applyIntentProfileAndBlocklist(merged, profile, blockedDomains);

    return {
      results: ranked,
      query,
      tab,
      pageno,
      unresponsiveEngines,
      nextCursor: nextDdgCursor,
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
