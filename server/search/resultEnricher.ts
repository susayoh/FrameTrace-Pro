import { extractDomain } from '../../src/utils/frameMath';
import {
  CustomBoostDomainsMap,
  detectSearchIntentHeuristics,
  extractNormalizedHostname,
  getSearchProfile,
  isDirectVideoPageUrl,
  isProfileOnlySocialLink,
  isValidSearchCategory,
  isYoutubeDomainUrl,
  normalizeDomainList,
  ResolvedSearchCategory,
  resolveCustomBoostDomainsForCategory,
  SearchCategory,
  SearchProfile,
  urlMatchesDomainList,
} from './intentRouter';

export type ResultEnricherSearchMode =
  | 'video'
  | 'videos'
  | 'web'
  | 'general'
  | 'google_videos'
  | 'google'
  | 'yandex'
  | 'all';

export interface EnrichableSearchResult {
  title?: string;
  url?: string;
  link?: string;
  snippet?: string;
  content?: string;
  thumbnail?: string;
  imageUrl?: string;
  previewImageUrl?: string;
  proxyImageUrl?: string;
  duration?: string;
  source?: string;
  engine?: string;
  engines?: string[];
  matchedEngines?: string[];
  publishedDate?: string;
  channelOrAuthor?: string;
  isVideo?: boolean;
  normalizedUrl?: string;
  relevanceScore?: number;
  keywordCoverage?: number;
  domainBoosted?: boolean;
  domainPenalized?: boolean;
  [key: string]: any;
}

export interface RankAndFilterOptions {
  mode?: ResultEnricherSearchMode | string;
  strictMatch?: boolean;
  category?: SearchCategory | ResolvedSearchCategory | string;
  profile?: SearchProfile;
  customBoostDomains?: CustomBoostDomainsMap | string[] | string;
  customBlockedDomains?: string[] | string;
}

export interface ThumbnailEnricherOptions {
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export const QUERY_STOP_WORDS = new Set([
  'the',
  'a',
  'an',
  'of',
  'in',
  'to',
  'for',
  'video',
  'videos',
  'clip',
  'clips',
  'watch',
  'watching',
  'on',
  'at',
  'by',
  'with',
  'from',
  'as',
  'is',
  'are',
  'was',
  'were',
  'be',
  'been',
  'and',
  'or',
  'that',
  'this',
  'it',
  'its',
  'into',
  'about',
  'find',
  'looking',
  'trying',
  'searching',
  'show',
  'me',
  'where',
  'when',
  'who',
  'what',
  'which',
]);

export const MAJOR_VIDEO_HOSTS = [
  'youtube.com',
  'youtu.be',
  'vimeo.com',
  'dailymotion.com',
  'dai.ly',
  'tiktok.com',
  'twitch.tv',
  'reddit.com',
  'redd.it',
  'rumble.com',
  'odysee.com',
];

const LOW_SIGNAL_PEERTUBE_OR_AGGREGATOR_PATTERNS = [
  'peertube',
  'sepia',
  'tilvids.com',
  'framatube.org',
  'diode.zone',
  'tube.tchncs.de',
  'piped.video',
  'piped.kavin.rocks',
  'invidious',
  'yewtu.be',
  'bitchute.com',
  'vidlii.com',
  'metacafe.com',
  'veoh.com',
  '/videos/watch/',
  '/w/p/',
];

const TRACKING_QUERY_PARAMS = new Set([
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
]);

/**
 * Tokenizes a raw search query: lowercases, strips punctuation, and removes common stop words
 * (`the`, `a`, `an`, `of`, `in`, `to`, `for`, `video`, `clip`, `watch`, etc.).
 */
export function tokenizeSearchQuery(rawQuery: string): string[] {
  const cleaned = String(rawQuery || '')
    .toLowerCase()
    .replace(/[^\w\s]+/g, ' ')
    .trim();
  if (!cleaned) return [];

  const tokens = cleaned
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => (t.length >= 2 || /^\d+$/.test(t)) && !QUERY_STOP_WORDS.has(t));

  return Array.from(new Set(tokens));
}

/**
 * Extracts a YouTube video ID from `youtube.com/watch?v=`, `youtu.be/`, `/shorts/`, `/embed/`, or `/live/` URLs.
 */
export function extractYouTubeIdFromUrl(rawUrl?: string | null): string | null {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    const host = parsed.hostname.toLowerCase().replace(/^(www|m|mobile)\./, '');

    if (host === 'youtu.be') {
      const id = parsed.pathname.split('/').filter(Boolean)[0];
      if (id && /^[A-Za-z0-9_-]{6,15}$/.test(id)) return id;
    }

    if (host.endsWith('youtube.com') || host === 'youtube-nocookie.com') {
      const v = parsed.searchParams.get('v');
      if (v && /^[A-Za-z0-9_-]{6,15}$/.test(v)) return v;

      const segments = parsed.pathname.split('/').filter(Boolean);
      const prefixIdx = segments.findIndex((seg) =>
        ['shorts', 'embed', 'live', 'v'].includes(seg.toLowerCase())
      );
      if (
        prefixIdx !== -1 &&
        segments[prefixIdx + 1] &&
        /^[A-Za-z0-9_-]{6,15}$/.test(segments[prefixIdx + 1])
      ) {
        return segments[prefixIdx + 1];
      }
    }
  } catch {
    // Fall back to regex check
  }

  const regexMatch = trimmed.match(
    /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/|v\/)|youtu\.be\/)([A-Za-z0-9_-]{6,15})/i
  );
  return regexMatch?.[1] || null;
}

/**
 * Extracts a Dailymotion video ID from `dailymotion.com/video/${id}` or `dai.ly/${id}` URLs.
 */
export function extractDailymotionIdFromUrl(rawUrl?: string | null): string | null {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return null;

  const match = trimmed.match(
    /(?:dailymotion\.com\/(?:embed\/)?video\/|dai\.ly\/)([a-zA-Z0-9]+)/i
  );
  if (!match?.[1]) return null;
  // Strip any trailing `_slug` title suffix often appended to Dailymotion video IDs
  return match[1].split('_')[0] || null;
}

/**
 * Normalizes a result URL for deduplication, merging YouTube `watch?v=`, `youtu.be/`, and `/shorts/` IDs
 * into a single canonical key (`youtube.com/watch?v=${videoId}`).
 */
export function normalizeUrlForEnricher(rawUrl: string): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';

  const ytId = extractYouTubeIdFromUrl(trimmed);
  if (ytId) {
    return `youtube.com/watch?v=${ytId}`;
  }

  const dmId = extractDailymotionIdFromUrl(trimmed);
  if (dmId) {
    return `dailymotion.com/video/${dmId}`;
  }

  try {
    const parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    parsed.hash = '';
    for (const key of Array.from(parsed.searchParams.keys())) {
      if (TRACKING_QUERY_PARAMS.has(key.toLowerCase())) {
        parsed.searchParams.delete(key);
      }
    }
    const host = parsed.hostname.toLowerCase().replace(/^(www|m)\./, '');
    const path = parsed.pathname.replace(/\/+$/, '') || '/';
    const search = parsed.searchParams.toString();
    return `${host}${path}${search ? `?${search}` : ''}`;
  } catch {
    return trimmed.toLowerCase().replace(/\/+$/, '');
  }
}

/**
 * Detects generic placeholder, silhouette, login-wall, or tiny favicon/icon images
 * (e.g., `abs.twimg.com` / "see what's happening" login banners, default profile silhouettes,
 * or 16x16/32x32/64x64 favicons) so cards fall back cleanly to the styled domain card.
 */
export function isGenericPlaceholderOrLoginWallThumbnail(
  rawImgUrl?: string | null,
  metaAltOrContext?: string | null
): boolean {
  const trimmed = String(rawImgUrl || '').trim();
  if (!trimmed) return true;
  const lower = trimmed.toLowerCase();
  const contextLower = String(metaAltOrContext || '').toLowerCase();

  // 1. Known Twitter/X, Instagram, Reddit, Facebook login-wall or site-wide placeholder assets
  if (
    lower.includes('abs.twimg.com/') ||
    lower.includes('default_profile_images') ||
    lower.includes('static.cdninstagram.com/rsrc.php') ||
    lower.includes('instagram.com/static/images/ico/') ||
    lower.includes('fbcdn.net/rsrc.php') ||
    lower.includes('redditstatic.com/new-icon') ||
    lower.includes('redditstatic.com/shreddit/') ||
    lower.includes('redditstatic.com/icon')
  ) {
    return true;
  }

  // 2. Login-wall banners ("See what's happening", authwall, sign-in banners)
  if (
    /see[_-]?what'?s?[_-]?happening|login[_-]?(?:wall|banner|card|promo)|authwall|sign[_-]?in[_-]?(?:banner|card)/i.test(
      `${lower} ${contextLower}`
    )
  ) {
    return true;
  }

  // 3. Generic default silhouettes, blank avatars, and missing image placeholders
  if (
    /(?:^|[/_.-])(default[_-]?profile|default[_-]?avatar|default[_-]?user|default[_-]?thumb|default[_-]?image|default[_-]?video|no[_-]?avatar|no[_-]?image|noimage|no[_-]?thumb|missing[_-]?avatar|missing[_-]?image|blank[_-]?avatar|blank[_-]?profile|user[_-]?silhouette|avatar[_-]?silhouette|silhouette|placeholder|image[_-]?not[_-]?found|spacer|pixel|1x1|transparent)(?:[/_.-]|$)/i.test(
      lower
    )
  ) {
    return true;
  }

  // 4. Tiny icons, favicons, and touch icons masquerading as og:image
  if (
    /(?:^|[/_.-])(favicon|apple-touch-icon|android-chrome-\d+x\d+|mstile-\d+x\d+|safari-pinned-tab|site-icon)(?:[/_.-]|$)/i.test(
      lower
    ) ||
    /\.(?:ico|cur)(?:[?#]|$)/i.test(lower) ||
    /[?&](?:w|width|h|height|s|sz|size)=(?:16|20|24|32|40|48|50|60|64)\b/i.test(lower) ||
    /(?:^|[/_.-])(?:16x16|24x24|32x32|48x48|64x64)(?:[/_.-]|$)/i.test(lower)
  ) {
    return true;
  }

  return false;
}

/**
 * Checks whether a thumbnail URL is a valid absolute HTTP(S) image URL (not empty, relative, broken,
 * or a known placeholder/login-wall/favicon image).
 */
export function isValidAbsoluteThumbnailUrl(rawThumb?: string | null): boolean {
  const trimmed = String(rawThumb || '').trim();
  if (!trimmed) return false;
  if (!/^https?:\/\//i.test(trimmed)) return false;
  if (isGenericPlaceholderOrLoginWallThumbnail(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return Boolean(parsed.hostname && parsed.hostname.includes('.'));
  } catch {
    return false;
  }
}

/**
 * Resolves a clean platform display label using exact normalized hostname matching
 * (`hostname === 'x.com' || hostname.endsWith('.x.com') || hostname === 'twitter.com'`)
 * so domains containing the letter 'x' (such as `xnxx.com`, `tnaflix.com`, `daftsex.com`,
 * `indexxx.com`, `netflix.com`, `roblox.com`, `yandex.com`) are never mislabeled as X / Twitter.
 */
export function resolveExactPlatformNameFromHost(
  urlOrDomain?: string | null,
  rawPlatform?: string | null
): string {
  const host = extractNormalizedHostname(urlOrDomain);
  const matches = (target: string) => host === target || host.endsWith(`.${target}`);

  if (matches('x.com') || matches('twitter.com')) return 'X / Twitter';
  if (matches('youtube.com') || matches('youtu.be')) return 'YouTube';
  if (matches('tiktok.com')) return 'TikTok';
  if (matches('instagram.com')) return 'Instagram';
  if (matches('reddit.com') || matches('redd.it')) return 'Reddit';
  if (matches('vimeo.com')) return 'Vimeo';
  if (matches('twitch.tv')) return 'Twitch';
  if (matches('kick.com')) return 'Kick';
  if (matches('dailymotion.com') || matches('dai.ly')) return 'Dailymotion';
  if (matches('bilibili.com')) return 'Bilibili';
  if (matches('nicovideo.jp')) return 'Niconico';
  if (matches('rumble.com')) return 'Rumble';
  if (matches('odysee.com')) return 'Odysee';
  if (matches('soundcloud.com')) return 'SoundCloud';
  if (matches('spotify.com')) return 'Spotify';
  if (matches('bandcamp.com')) return 'Bandcamp';
  if (matches('genius.com')) return 'Genius';
  if (matches('myanimelist.net')) return 'MyAnimeList';
  if (matches('anilist.co')) return 'AniList';
  if (matches('crunchyroll.com')) return 'Crunchyroll';
  if (matches('sakugabooru.com')) return 'Sakugabooru';
  if (matches('letterboxd.com')) return 'Letterboxd';
  if (matches('rottentomatoes.com')) return 'Rotten Tomatoes';
  if (matches('archive.org')) return 'Internet Archive';
  if (matches('pornhub.com')) return 'Pornhub';
  if (matches('xvideos.com')) return 'XVideos';
  if (matches('xhamster.com')) return 'xHamster';
  if (matches('spankbang.com')) return 'SpankBang';
  if (matches('eporner.com')) return 'Eporner';
  if (matches('xnxx.com')) return 'XNXX';
  if (matches('redtube.com')) return 'RedTube';
  if (matches('youporn.com')) return 'YouPorn';
  if (matches('tube8.com')) return 'Tube8';
  if (matches('beeg.com')) return 'Beeg';
  if (matches('tnaflix.com')) return 'TNAFlix';
  if (matches('daftsex.com')) return 'DaftSex';
  if (matches('motherless.com')) return 'Motherless';
  if (matches('hqporner.com')) return 'HQPorner';
  if (matches('sxyprn.com')) return 'SxyPrn';
  if (matches('iafd.com')) return 'IAFD';
  if (matches('freeones.com')) return 'FreeOnes';
  if (matches('boobpedia.com')) return 'Boobpedia';
  if (matches('babepedia.com')) return 'Babepedia';
  if (matches('indexxx.com')) return 'Indexxx';
  if (matches('thenude.com')) return 'TheNude';
  if (matches('data18.com')) return 'Data18';
  if (matches('brazzers.com')) return 'Brazzers';
  if (matches('vixen.com')) return 'Vixen';
  if (matches('blacked.com')) return 'Blacked';
  if (matches('tushy.com')) return 'Tushy';
  if (matches('deeper.com')) return 'Deeper';
  if (matches('adulttime.com')) return 'Adult Time';
  if (matches('naughtyamerica.com')) return 'Naughty America';
  if (matches('realitykings.com')) return 'Reality Kings';
  if (matches('bangbros.com')) return 'BangBros';
  if (matches('teamskeet.com')) return 'TeamSkeet';
  if (matches('mofos.com')) return 'Mofos';
  if (matches('evilangel.com')) return 'Evil Angel';
  if (matches('kink.com')) return 'Kink';
  if (matches('manyvids.com')) return 'ManyVids';
  if (matches('onlyfans.com')) return 'OnlyFans';
  if (matches('fansly.com')) return 'Fansly';
  if (matches('chaturbate.com')) return 'Chaturbate';
  if (matches('stripchat.com')) return 'Stripchat';
  if (matches('javhd.com')) return 'JAVHD';
  if (matches('javlibrary.com')) return 'JAVLibrary';
  if (matches('javdb.com')) return 'JavDB';
  if (matches('r18.com')) return 'R18';
  if (matches('dmm.co.jp')) return 'DMM';
  if (matches('netflix.com')) return 'Netflix';
  if (matches('roblox.com')) return 'Roblox';

  const cleanRaw = String(rawPlatform || '').trim();
  // Never allow a non-x.com/twitter.com domain to retain an 'X / Twitter' label from loose substring matching
  if (cleanRaw && !/^x\s*\/\s*twitter$/i.test(cleanRaw)) {
    return cleanRaw;
  }
  return host || cleanRaw || 'Web';
}

/**
 * Instant Pattern Derivation (0ms):
 * Derives `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` for YouTube URLs
 * and `https://www.dailymotion.com/thumbnail/video/${id}` for Dailymotion URLs.
 */
export function deriveInstantVideoThumbnail(pageUrl?: string | null): string | undefined {
  const trimmed = String(pageUrl || '').trim();
  if (!trimmed) return undefined;

  const ytId = extractYouTubeIdFromUrl(trimmed);
  if (ytId) {
    return `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;
  }

  const dmId = extractDailymotionIdFromUrl(trimmed);
  if (dmId) {
    return `https://www.dailymotion.com/thumbnail/video/${dmId}`;
  }

  return undefined;
}

function collectResultEngines(item: EnrichableSearchResult): string[] {
  const set = new Set<string>();
  const addEngine = (val?: unknown) => {
    const clean = String(val || '').trim();
    if (!clean) return;
    for (const part of clean.split(',')) {
      const trimmed = part.trim();
      if (trimmed) set.add(trimmed);
    }
  };

  if (Array.isArray(item.engines)) {
    for (const e of item.engines) addEngine(e);
  }
  if (Array.isArray(item.matchedEngines)) {
    for (const e of item.matchedEngines) addEngine(e);
  }
  if (set.size === 0) {
    if (typeof item.source === 'string' && item.source.includes(',')) {
      addEngine(item.source);
    } else if (typeof item.engine === 'string' && item.engine.trim()) {
      addEngine(item.engine);
    } else if (typeof item.source === 'string' && item.source.trim()) {
      addEngine(item.source);
    }
  }
  return Array.from(set);
}

function isMajorVideoHost(urlOrDomain: string): boolean {
  const host = extractNormalizedHostname(urlOrDomain);
  if (!host) return false;
  return MAJOR_VIDEO_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
}

function isLowSignalPeerTubeOrAggregatorSpam(item: EnrichableSearchResult, url: string): boolean {
  if (isMajorVideoHost(url)) return false;
  const enginesStr = collectResultEngines(item).join(' ').toLowerCase();
  const sourceStr = String(item.source || '').toLowerCase();
  const combined = `${url.toLowerCase()} ${enginesStr} ${sourceStr}`;
  return LOW_SIGNAL_PEERTUBE_OR_AGGREGATOR_PATTERNS.some((pattern) =>
    combined.includes(pattern)
  );
}

function tokenMatchesText(token: string, rawText: string, wordSet: Set<string>): boolean {
  if (wordSet.has(token)) return true;
  if (rawText.includes(token)) return true;
  // Handle simple plural/singular inflection for tokens >= 4 chars
  if (token.length >= 4) {
    const singular = token.endsWith('s') ? token.slice(0, -1) : '';
    const plural = !token.endsWith('s') ? `${token}s` : '';
    if (singular && (wordSet.has(singular) || rawText.includes(singular))) return true;
    if (plural && (wordSet.has(plural) || rawText.includes(plural))) return true;
  }
  return false;
}

/**
 * Relevance Scorer & Junk Filter:
 * - Tokenizes `rawQuery` (lowercased, common stop words removed).
 * - Deduplicates results by normalized URL (merging YouTube `watch?v=`, `youtu.be/`, and `/shorts/` IDs
 *   and combining their engine lists).
 * - Computes Keyword Coverage (0–1) across `title + snippet + url` and filters out results with `< 0.40`
 *   coverage when the query has 2+ keywords (or `< 0.50` when `strictMatch` is enabled).
 * - Applies Exact Phrase Bonus (+40 in title, +20 in snippet), Multi-Engine Consensus Bonus (+15 per additional engine),
 *   and Video Platform Bonus (+15 for major video hosts, -25 penalty for noisy PeerTube/aggregator spam unless coverage >= 0.8).
 * - Attaches a clean `relevanceScore` (0–100) to each result and sorts highest-first.
 */
export function rankAndFilterResults<T extends EnrichableSearchResult>(
  results: T[],
  rawQuery: string,
  mode: ResultEnricherSearchMode | string | RankAndFilterOptions = 'video',
  options?: RankAndFilterOptions | boolean
): T[] {
  if (!Array.isArray(results) || results.length === 0) {
    return [];
  }

  let modeStr = 'video';
  let strictMatch = false;
  let requestedCategory: SearchCategory | string | undefined;
  let customProfile: SearchProfile | undefined;
  let customBoostInput: CustomBoostDomainsMap | string[] | string | undefined;
  let customBlockedInput: string[] | string | undefined;

  if (typeof mode === 'object' && mode !== null) {
    modeStr = String(mode.mode || 'video').toLowerCase();
    strictMatch =
      mode.strictMatch ??
      (typeof options === 'boolean' ? options : Boolean(options?.strictMatch));
    requestedCategory = mode.category;
    customProfile = mode.profile;
    customBoostInput = mode.customBoostDomains;
    customBlockedInput = mode.customBlockedDomains;
  } else {
    modeStr = String(mode || 'video').toLowerCase();
    if (typeof options === 'boolean') {
      strictMatch = options;
    } else if (options && typeof options === 'object') {
      strictMatch = Boolean(options.strictMatch);
      requestedCategory = options.category;
      customProfile = options.profile;
      customBoostInput = options.customBoostDomains;
      customBlockedInput = options.customBlockedDomains;
    }
  }

  // Resolve active category profile (explicit or heuristic auto-detect)
  const resolvedCategory: ResolvedSearchCategory = customProfile?.category
    ? customProfile.category
    : isValidSearchCategory(requestedCategory) && requestedCategory !== 'auto'
      ? requestedCategory
      : detectSearchIntentHeuristics(rawQuery, 'auto').resolvedCategory;

  const activeProfile: SearchProfile =
    customProfile || getSearchProfile(resolvedCategory);

  const userCustomBoostDomains = resolveCustomBoostDomainsForCategory(
    resolvedCategory,
    customBoostInput
  );
  const profileBoostDomains = normalizeDomainList(activeProfile.boostedDomains);
  const effectiveBoostDomains = Array.from(
    new Set([...profileBoostDomains, ...userCustomBoostDomains])
  );
  const userCustomBlockedDomains = normalizeDomainList(customBlockedInput);
  const effectivePenalizedDomains = normalizeDomainList(
    activeProfile.penalizedDomains
  ).filter((d) => !userCustomBoostDomains.includes(d));

  const isVideoMode =
    modeStr === 'video' ||
    modeStr === 'videos' ||
    modeStr === 'google_videos' ||
    modeStr === 'all';

  // 1. Deduplicate results by normalized URL (merging YouTube watch?v=, youtu.be/, and /shorts/ IDs)
  //    and hard-filter any customBlockedDomains
  const dedupMap = new Map<string, { item: T; engines: Set<string>; firstIdx: number }>();

  for (let i = 0; i < results.length; i++) {
    const rawItem = results[i];
    if (!rawItem) continue;
    const rawUrl = String(rawItem.url || rawItem.link || '').trim();
    if (!rawUrl) continue;

    // Hard-filter any customBlockedDomains
    if (
      userCustomBlockedDomains.length > 0 &&
      (urlMatchesDomainList(rawUrl, userCustomBlockedDomains) ||
        urlMatchesDomainList(String(rawItem.domain || ''), userCustomBlockedDomains))
    ) {
      continue;
    }

    const normKey = normalizeUrlForEnricher(rawUrl);
    const itemEngines = collectResultEngines(rawItem);
    const existing = dedupMap.get(normKey);

    if (!existing) {
      const cloned = { ...rawItem, normalizedUrl: normKey } as T;
      // Prioritize SearXNG native thumbnail / img_src if valid, and strip any placeholder/login-wall thumbnail
      const nativeSearxThumb = String(rawItem.thumbnail || rawItem.img_src || '').trim();
      const normNativeThumb = nativeSearxThumb.startsWith('//')
        ? `https:${nativeSearxThumb}`
        : nativeSearxThumb;
      if (isValidAbsoluteThumbnailUrl(normNativeThumb)) {
        cloned.thumbnail = normNativeThumb;
      } else if (cloned.thumbnail && !isValidAbsoluteThumbnailUrl(cloned.thumbnail)) {
        cloned.thumbnail = undefined;
      }
      if (cloned.imageUrl && !isValidAbsoluteThumbnailUrl(cloned.imageUrl)) {
        cloned.imageUrl = cloned.thumbnail;
      }
      if (cloned.previewImageUrl && !isValidAbsoluteThumbnailUrl(cloned.previewImageUrl)) {
        cloned.previewImageUrl = cloned.thumbnail;
      }
      const engineSet = new Set<string>(itemEngines);
      dedupMap.set(normKey, {
        item: cloned,
        engines: engineSet,
        firstIdx: i,
      });
    } else {
      for (const eng of itemEngines) {
        existing.engines.add(eng);
      }
      const cur = existing.item;
      const candidateNativeThumb = String(rawItem.thumbnail || rawItem.img_src || '').trim();
      const normCandidateNative = candidateNativeThumb.startsWith('//')
        ? `https:${candidateNativeThumb}`
        : candidateNativeThumb;
      if (!isValidAbsoluteThumbnailUrl(cur.thumbnail) && isValidAbsoluteThumbnailUrl(normCandidateNative)) {
        cur.thumbnail = normCandidateNative;
      }
      if (!isValidAbsoluteThumbnailUrl(cur.imageUrl) && isValidAbsoluteThumbnailUrl(rawItem.imageUrl)) {
        cur.imageUrl = rawItem.imageUrl;
      }
      if (!isValidAbsoluteThumbnailUrl(cur.previewImageUrl) && isValidAbsoluteThumbnailUrl(rawItem.previewImageUrl)) {
        cur.previewImageUrl = rawItem.previewImageUrl;
      }
      if (!cur.proxyImageUrl && rawItem.proxyImageUrl) {
        cur.proxyImageUrl = rawItem.proxyImageUrl;
      }
      if (!cur.duration && rawItem.duration) {
        cur.duration = rawItem.duration;
      }
      if (!cur.publishedDate && rawItem.publishedDate) {
        cur.publishedDate = rawItem.publishedDate;
      }
      if (!cur.channelOrAuthor && rawItem.channelOrAuthor) {
        cur.channelOrAuthor = rawItem.channelOrAuthor;
      }
      if (
        String(rawItem.snippet || rawItem.content || '').length >
        String(cur.snippet || cur.content || '').length
      ) {
        cur.snippet = rawItem.snippet ?? rawItem.content;
      }
      if (rawItem.isVideo) {
        cur.isVideo = true;
      }
    }
  }

  const queryTokens = tokenizeSearchQuery(rawQuery);
  const rawPhraseLower = String(rawQuery || '')
    .toLowerCase()
    .replace(/[^\w\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const tokenPhraseLower = queryTokens.join(' ');
  const minCoverageThreshold = strictMatch ? 0.5 : 0.4;

  const isUnfiltered = resolvedCategory === 'unfiltered';
  const queryExplicitlyMentionsYoutube = /\b(youtube|youtu\.be|yt)\b/i.test(rawQuery);
  const queryExplicitlyMentionsSocialProfile =
    /\b(twitter|x\.com|tweet|instagram|insta|ig|threads)\b/i.test(rawQuery);

  const scoredEntries: Array<{
    item: T;
    rawScore: number;
    relevanceScore: number;
    keywordCoverage: number;
    hasDuration: boolean;
    firstIdx: number;
  }> = [];

  for (const entry of dedupMap.values()) {
    const item = entry.item;
    const mergedEngines = Array.from(entry.engines);
    const urlStr = String(item.url || item.link || '');
    const titleLower = String(item.title || '').toLowerCase();
    const snippetLower = String(item.snippet ?? item.content ?? '').toLowerCase();
    const urlLower = urlStr.toLowerCase();

    const normTitle = titleLower.replace(/[^\w\s]+/g, ' ').replace(/\s+/g, ' ').trim();
    const normSnippet = snippetLower.replace(/[^\w\s]+/g, ' ').replace(/\s+/g, ' ').trim();
    const normCombined = `${normTitle} ${normSnippet} ${urlLower.replace(/[^\w\s]+/g, ' ')}`;
    const wordSet = new Set(normCombined.split(/\s+/).filter(Boolean));
    const titleWords = normTitle.split(/\s+/).filter(Boolean);
    const titleWordSet = new Set(titleWords);

    // Compute Keyword Coverage (0–1)
    let matchedCount = 0;
    let titleMatchedCount = 0;

    if (queryTokens.length > 0) {
      for (const token of queryTokens) {
        if (tokenMatchesText(token, normCombined, wordSet)) {
          matchedCount += 1;
        }
        if (tokenMatchesText(token, normTitle, titleWordSet)) {
          titleMatchedCount += 1;
        }
      }
    }

    let keywordCoverage =
      queryTokens.length > 0 ? matchedCount / queryTokens.length : 1;

    // If the item also carries an executed query from a long-description rewrite (> 6 words),
    // compute coverage against the executed query as well and take the higher coverage
    if (
      queryTokens.length > 6 &&
      typeof item.queryExecuted === 'string' &&
      item.queryExecuted.trim()
    ) {
      const execTokens = tokenizeSearchQuery(item.queryExecuted);
      if (execTokens.length >= 2) {
        let execMatched = 0;
        for (const token of execTokens) {
          if (tokenMatchesText(token, normCombined, wordSet)) {
            execMatched += 1;
          }
        }
        const execCoverage = execMatched / execTokens.length;
        if (execCoverage > keywordCoverage) {
          keywordCoverage = execCoverage;
        }
      }
    }

    // Filter out off-topic / 1-word junk when query has 2+ keywords
    if (queryTokens.length >= 2 && keywordCoverage < minCoverageThreshold) {
      continue;
    }
    if (queryTokens.length === 1 && keywordCoverage === 0) {
      continue;
    }

    const titleCoverage =
      queryTokens.length > 0 ? titleMatchedCount / queryTokens.length : 1;

    // Check phrase matching
    const hasPhraseCandidate =
      (rawPhraseLower.length >= 3 && rawPhraseLower.includes(' ')) ||
      (tokenPhraseLower.length >= 3 && queryTokens.length >= 2);

    const exactPhraseInTitle = hasPhraseCandidate
      ? (rawPhraseLower.length >= 3 &&
          (titleLower.includes(rawPhraseLower) || normTitle.includes(rawPhraseLower))) ||
        (queryTokens.length >= 2 &&
          tokenPhraseLower.length >= 3 &&
          normTitle.includes(tokenPhraseLower))
      : queryTokens.length === 1 && titleMatchedCount === 1;

    const exactPhraseInSnippet = hasPhraseCandidate
      ? (rawPhraseLower.length >= 3 &&
          (snippetLower.includes(rawPhraseLower) || normSnippet.includes(rawPhraseLower))) ||
        (queryTokens.length >= 2 &&
          tokenPhraseLower.length >= 3 &&
          normSnippet.includes(tokenPhraseLower))
      : queryTokens.length === 1 && normSnippet.includes(queryTokens[0]);

    // 1. High-resolution rawScore for deterministic sorting tie-breaks
    let rawScore = keywordCoverage * 60 + titleCoverage * 10;
    if (hasPhraseCandidate) {
      if (exactPhraseInTitle) rawScore += 40;
      if (exactPhraseInSnippet) rawScore += 20;
    }

    const additionalEngines = Math.max(0, mergedEngines.length - 1);
    if (additionalEngines > 0) {
      rawScore += additionalEngines * 15;
    }

    const isYtUrl = isYoutubeDomainUrl(urlStr);
    const isSocialProfileOnly = isProfileOnlySocialLink(urlStr);
    const isDirectVideoPage = isDirectVideoPageUrl(urlStr, item);
    const isUserCustomBoosted = urlMatchesDomainList(urlStr, userCustomBoostDomains);
    const isProfileBoosted =
      !isSocialProfileOnly && urlMatchesDomainList(urlStr, profileBoostDomains);
    const isBoostedDomain = isUserCustomBoosted || isProfileBoosted;
    let isPenalizedDomain =
      !isBoostedDomain && urlMatchesDomainList(urlStr, effectivePenalizedDomains);

    // 2. Smoothly Calibrated Score (0–99, or 100 on exact multi-engine consensus):
    //    - Base keyword & phrase match: max 70
    //    - Multi-engine consensus: up to 15
    //    - Direct video/media page with valid thumbnail: up to 10
    //    - Intent / domain match: +5 (plus user customBoostDomains bonus), minus demotions
    const titleFocusRatio =
      titleWords.length > 0
        ? Math.min(1, Math.max(queryTokens.length, 1) / Math.max(titleWords.length, 2))
        : 0.5;
    const baseKeywordAndPhraseScore = Math.min(
      70,
      keywordCoverage * 46 +
        titleCoverage * 11 +
        (exactPhraseInTitle ? 8 : 0) +
        (exactPhraseInSnippet ? 3 : 0) +
        titleFocusRatio * 2
    );

    const consensusScore = Math.min(15, additionalEngines * 8);

    const hasValidThumb = Boolean(
      isValidAbsoluteThumbnailUrl(
        item.thumbnail || item.img_src || item.imageUrl || item.previewImageUrl
      ) || deriveInstantVideoThumbnail(urlStr)
    );

    let videoAndThumbScore = 0;
    let intentAndDomainScore = 0;

    if (isUnfiltered) {
      // UNFILTERED (18+) RANKING:
      // - Do NOT apply the default youtube.com video-platform bonus
      // - Demote mainstream SFW interview/biography YouTube links (-25 points) unless explicitly searched
      // - Demote profile-only social links (x.com, instagram.com) (-25 points) unless explicitly searched
      // - Boost direct video-page URLs and user-defined customBoostDomains
      if (isYtUrl && !queryExplicitlyMentionsYoutube) {
        rawScore -= 25;
        intentAndDomainScore -= 25;
        isPenalizedDomain = true;
      } else if (isSocialProfileOnly && !queryExplicitlyMentionsSocialProfile && !isUserCustomBoosted) {
        rawScore -= 25;
        intentAndDomainScore -= 25;
        isPenalizedDomain = true;
      } else {
        if (isDirectVideoPage) {
          videoAndThumbScore += 5;
          rawScore += 18;
        } else if (item.isVideo && !isSocialProfileOnly) {
          videoAndThumbScore += 2;
          rawScore += 6;
        }
        if (hasValidThumb) {
          videoAndThumbScore += 3;
          rawScore += 6;
        }
        if (Boolean(item.duration)) {
          videoAndThumbScore += 2;
          rawScore += 8;
        }
      }

      if (isUserCustomBoosted) {
        rawScore += 35;
        intentAndDomainScore += 12;
      } else if (isProfileBoosted) {
        rawScore += 25;
        intentAndDomainScore += 5;
      } else if (isPenalizedDomain && urlMatchesDomainList(urlStr, effectivePenalizedDomains)) {
        rawScore -= 30;
        intentAndDomainScore -= 30;
      }
    } else {
      // Standard categories (general, anime, movies_tv, gaming, music, social)
      if (isVideoMode) {
        const isMajorHost = isMajorVideoHost(urlStr);
        if (isMajorHost) {
          rawScore += 15;
        } else if (
          isLowSignalPeerTubeOrAggregatorSpam(item, urlStr) &&
          keywordCoverage < 0.8
        ) {
          rawScore -= 25;
          intentAndDomainScore -= 25;
        }
      }

      if (isDirectVideoPage) {
        videoAndThumbScore += 5;
        rawScore += 12;
      } else if (item.isVideo) {
        videoAndThumbScore += 2;
        rawScore += 5;
      }
      if (hasValidThumb) {
        videoAndThumbScore += 3;
        rawScore += 6;
      }
      if (Boolean(item.duration)) {
        videoAndThumbScore += 2;
        rawScore += 10;
      }

      if (isUserCustomBoosted) {
        rawScore += 30;
        intentAndDomainScore += 10;
      } else if (isBoostedDomain) {
        rawScore += 25;
        intentAndDomainScore += 5;
      } else if (isPenalizedDomain) {
        rawScore -= 30;
        intentAndDomainScore -= 30;
      }
    }

    videoAndThumbScore = Math.min(10, Math.max(0, videoAndThumbScore));

    const calibratedTotal =
      baseKeywordAndPhraseScore +
      consensusScore +
      videoAndThumbScore +
      intentAndDomainScore;

    const hasExactMultiEngineConsensus =
      additionalEngines >= 1 && exactPhraseInTitle && !isPenalizedDomain;
    const maxAllowedScore = hasExactMultiEngineConsensus ? 100 : 99;
    const relevanceScore = Math.max(
      1,
      Math.min(maxAllowedScore, Math.round(calibratedTotal))
    );

    const exactPlatform = resolveExactPlatformNameFromHost(
      item.domain || urlStr,
      item.platform
    );

    const enrichedItem: T = {
      ...item,
      platform: exactPlatform,
      normalizedUrl: normalizeUrlForEnricher(urlStr),
      engines: mergedEngines,
      matchedEngines: mergedEngines,
      ...(mergedEngines.length > 1 && (!item.source || item.source.includes(','))
        ? { source: mergedEngines.join(', ') }
        : {}),
      keywordCoverage: Number(keywordCoverage.toFixed(3)),
      relevanceScore,
      ...(isBoostedDomain ? { domainBoosted: true } : {}),
      ...(isPenalizedDomain ? { domainPenalized: true } : {}),
    };

    scoredEntries.push({
      item: enrichedItem,
      rawScore,
      relevanceScore,
      keywordCoverage,
      hasDuration: Boolean(item.duration),
      firstIdx: entry.firstIdx,
    });
  }

  scoredEntries.sort((a, b) => {
    if (b.relevanceScore !== a.relevanceScore) {
      return b.relevanceScore - a.relevanceScore;
    }
    if (b.rawScore !== a.rawScore) {
      return b.rawScore - a.rawScore;
    }
    if (b.keywordCoverage !== a.keywordCoverage) {
      return b.keywordCoverage - a.keywordCoverage;
    }
    if (b.hasDuration !== a.hasDuration) {
      return b.hasDuration ? 1 : -1;
    }
    return a.firstIdx - b.firstIdx;
  });

  return scoredEntries.map((entry, idx) => ({
    ...entry.item,
    position: idx + 1,
  }));
}

/**
 * Extracts `<meta property="og:image">` or `<meta name="twitter:image">` from an HTML string,
 * resolves relative URLs against `pageUrl`, and rejects known placeholder/login-wall/favicon images.
 */
export function extractMetaImageFromHtml(
  html: string,
  pageUrl: string
): string | undefined {
  if (!html || typeof html !== 'string') return undefined;

  const headSlice = html.slice(0, 160000);
  const titleMatch = headSlice.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const pageTitleText = titleMatch?.[1] ? titleMatch[1].trim() : '';

  const metaTagRegex = /<meta\b[^>]*>/gi;
  const tags = headSlice.match(metaTagRegex) || [];

  const ogCandidates: string[] = [];
  const twitterCandidates: string[] = [];
  const metaContextParts: string[] = [pageTitleText];
  let declaredWidth = 0;
  let declaredHeight = 0;

  for (const tag of tags) {
    const propMatch = tag.match(/\b(?:property|name|itemprop)\s*=\s*["']([^"']+)["']/i);
    const contentMatch = tag.match(/\bcontent\s*=\s*["']([^"']+)["']/i);
    if (!propMatch?.[1] || !contentMatch?.[1]) continue;

    const key = propMatch[1].trim().toLowerCase();
    const rawVal = contentMatch[1]
      .trim()
      .replace(/&amp;/g, '&')
      .replace(/&#38;/g, '&');
    if (!rawVal || rawVal.startsWith('data:')) continue;

    if (
      key === 'og:image:alt' ||
      key === 'twitter:image:alt' ||
      key === 'og:title' ||
      key === 'twitter:title' ||
      key === 'og:description'
    ) {
      metaContextParts.push(rawVal);
      continue;
    }

    if (key === 'og:image:width' || key === 'twitter:image:width') {
      const n = Number(rawVal);
      if (Number.isFinite(n) && n > 0) declaredWidth = n;
      continue;
    }

    if (key === 'og:image:height' || key === 'twitter:image:height') {
      const n = Number(rawVal);
      if (Number.isFinite(n) && n > 0) declaredHeight = n;
      continue;
    }

    if (
      key === 'og:image' ||
      key === 'og:image:secure_url' ||
      key === 'og:image:url'
    ) {
      const resolved = resolveRelativeImageAgainstOrigin(rawVal, pageUrl);
      if (resolved) ogCandidates.push(resolved);
    } else if (
      key === 'twitter:image' ||
      key === 'twitter:image:src' ||
      key === 'thumbnailurl'
    ) {
      const resolved = resolveRelativeImageAgainstOrigin(rawVal, pageUrl);
      if (resolved) twitterCandidates.push(resolved);
    }
  }

  // Reject tiny icon dimensions declared via og:image:width / og:image:height
  if (
    declaredWidth > 0 &&
    declaredHeight > 0 &&
    declaredWidth <= 96 &&
    declaredHeight <= 96
  ) {
    return undefined;
  }

  const metaContext = metaContextParts.filter(Boolean).join(' ');

  for (const candidate of [...ogCandidates, ...twitterCandidates]) {
    if (!isGenericPlaceholderOrLoginWallThumbnail(candidate, metaContext)) {
      return candidate;
    }
  }

  return undefined;
}

function resolveRelativeImageAgainstOrigin(
  rawImgUrl: string,
  pageUrl: string
): string | undefined {
  const trimmed = String(rawImgUrl || '').trim();
  if (!trimmed) return undefined;

  try {
    if (trimmed.startsWith('//')) {
      return `https:${trimmed}`;
    }
    const resolved = new URL(trimmed, pageUrl).toString();
    if (/^https?:\/\//i.test(resolved)) {
      return resolved;
    }
  } catch {
    // ignore invalid URL
  }
  return undefined;
}

function assignEnrichedThumbnail<T extends EnrichableSearchResult>(
  item: T,
  thumbUrl: string
): void {
  item.thumbnail = thumbUrl;
  if (!isValidAbsoluteThumbnailUrl(item.imageUrl)) {
    item.imageUrl = thumbUrl;
  }
  if (!isValidAbsoluteThumbnailUrl(item.previewImageUrl)) {
    item.previewImageUrl = thumbUrl;
  }
}

/**
 * Fast Thumbnail Enricher:
 * 1. SearXNG Native Priority (0ms): Always prioritizes SearXNG's native `thumbnail` / `img_src` field first
 *    (rejecting any known placeholder/login-wall images).
 * 2. Instant Pattern Derivation (0ms): If a result has no valid native thumbnail,
 *    derives `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` for YouTube URLs and
 *    `https://www.dailymotion.com/thumbnail/video/${id}` for Dailymotion URLs.
 * 3. Parallel OpenGraph Fetch: For up to the top `limit` (default 16) results still missing a thumbnail,
 *    runs `Promise.allSettled` with a 2500ms timeout per URL to fetch the HTML and extract
 *    `<meta property="og:image">` or `<meta name="twitter:image">` (rejecting placeholder/login-wall banners).
 */
export async function enrichMissingThumbnails<T extends EnrichableSearchResult>(
  results: T[],
  limit = 16,
  options: ThumbnailEnricherOptions = {}
): Promise<T[]> {
  if (!Array.isArray(results) || results.length === 0) {
    return [];
  }

  const timeoutMs =
    typeof options.timeoutMs === 'number' && options.timeoutMs > 0
      ? options.timeoutMs
      : 2500;
  const fetchFn = options.fetchImpl || fetch;

  // Step 1: Prioritize SearXNG native thumbnail / img_src first, then 0ms pattern derivation
  const missingOpenGraphIndices: number[] = [];

  for (let i = 0; i < results.length; i++) {
    const item = results[i];
    if (!item) continue;
    const pageUrl = String(item.url || item.link || '').trim();

    // Check SearXNG native thumbnail / img_src first
    const nativeCandidates = [
      item.thumbnail,
      item.img_src,
      item.imageUrl,
      item.previewImageUrl,
    ];
    let preservedNativeThumb: string | undefined;

    for (const rawCandidate of nativeCandidates) {
      const trimmed = String(rawCandidate || '').trim();
      if (!trimmed || trimmed.startsWith('data:')) continue;
      const resolved =
        trimmed.startsWith('//')
          ? `https:${trimmed}`
          : /^https?:\/\//i.test(trimmed)
            ? trimmed
            : pageUrl.startsWith('http')
              ? resolveRelativeImageAgainstOrigin(trimmed, pageUrl)
              : undefined;
      if (resolved && isValidAbsoluteThumbnailUrl(resolved)) {
        preservedNativeThumb = resolved;
        break;
      }
    }

    if (preservedNativeThumb) {
      assignEnrichedThumbnail(item, preservedNativeThumb);
      continue;
    }

    // Clear any invalid or placeholder thumbnail fields so cards don't display fake placeholders
    if (item.thumbnail && !isValidAbsoluteThumbnailUrl(item.thumbnail)) {
      item.thumbnail = undefined;
    }
    if (item.imageUrl && !isValidAbsoluteThumbnailUrl(item.imageUrl)) {
      item.imageUrl = undefined;
    }
    if (item.previewImageUrl && !isValidAbsoluteThumbnailUrl(item.previewImageUrl)) {
      item.previewImageUrl = undefined;
    }

    // Step 2: Instant pattern derivation for YouTube & Dailymotion URLs (0ms)
    const derived = deriveInstantVideoThumbnail(pageUrl);
    if (derived && isValidAbsoluteThumbnailUrl(derived)) {
      assignEnrichedThumbnail(item, derived);
      continue;
    }

    // Step 3: Otherwise mark this result for parallel OpenGraph fetch (up to `limit`)
    if (pageUrl.startsWith('http') && missingOpenGraphIndices.length < Math.max(0, limit)) {
      missingOpenGraphIndices.push(i);
    }
  }

  if (missingOpenGraphIndices.length === 0) {
    return results;
  }

  // Parallel OpenGraph Fetch with Promise.allSettled & 2500ms timeout
  await Promise.allSettled(
    missingOpenGraphIndices.map(async (resultIdx) => {
      const item = results[resultIdx];
      const pageUrl = String(item?.url || item?.link || '').trim();
      if (!pageUrl) return;

      const resp = await fetchFn(pageUrl, {
        method: 'GET',
        headers: {
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36 FrameTrace/1.0',
        },
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (!resp.ok) return;
      const contentType = String(resp.headers.get('content-type') || '').toLowerCase();
      if (contentType && !contentType.includes('html') && !contentType.includes('xml')) {
        return;
      }

      const html = await resp.text();
      const metaImage = extractMetaImageFromHtml(html, pageUrl);
      if (metaImage && isValidAbsoluteThumbnailUrl(metaImage)) {
        assignEnrichedThumbnail(item, metaImage);
      }
    })
  );

  return results;
}
