import { GoogleGenAI } from '@google/genai';
import { isExplicitAdultVideoQuery } from './intentRouter';
import {
  calculateKeywordMatch,
  extractUrlPathSlugText,
  isBlockedByPermanentMinorSafetyGuard,
  isDedicatedAdultOrAnimatedVideoHost,
  isExplicitNsfwResultOnSfwSearch,
  isNativeInAppVideoEmbedUrl,
  queryExplicitlyNamesPlatform,
} from './qaEngine';
import {
  isGenericPlaceholderOrLoginWallThumbnail,
  isTinyOrBlurryLowResThumbnail,
} from './resultEnricher';
import {
  extractCleanUrlHostname,
  extractRegistrableDomain,
  unwrapSearchRedirectUrl,
} from './searchUtils';

export type VideoClassifierAction = 'keep' | 'demote' | 'drop';

export type VideoClassifierKind =
  | 'dedicated_video'
  | 'short_form_social'
  | 'commentary_meta'
  | 'snippet_only_spam'
  | 'safety_blocked';

export type VideoMatchOrigin = 'title' | 'url_slug' | 'snippet_only' | 'none';

export interface VideoClassificationResult {
  action: VideoClassifierAction;
  videoKind: VideoClassifierKind;
  matchOrigin: VideoMatchOrigin;
  thumbNeedsReplacement: boolean;
  scoreAdjustment: number;
  reasons: string[];
}

export interface VideoClassifierContext {
  query: string;
  safeSearchOff?: boolean;
  effectiveCategory?: string;
}

export interface ClassifiableVideoItem {
  title?: string;
  url?: string;
  link?: string;
  snippet?: string;
  content?: string;
  description?: string;
  thumbnail?: string;
  imgSrc?: string;
  img_src?: string;
  imageUrl?: string;
  previewImageUrl?: string;
  displayDomain?: string;
  domain?: string;
  duration?: string;
  isVideo?: boolean;
  thumbNeedsReplacement?: boolean;
}

/**
 * Matches Bing / DuckDuckGo OVP video thumbnail proxy URLs.
 * Bing's video proxy serves server-side Gaussian-blurred thumbnails for adult/unfiltered video domains.
 */
export const BING_OVP_THUMBNAIL_RE =
  /(?:tse\d*\.mm\.bing\.net|th\.bing\.com)\/th(?:\?id=|\/id\/)OVP/i;

/**
 * Commentary / clickbait / reaction / listicle title patterns.
 */
export const COMMENTARY_CLICKBAIT_TITLE_RE =
  /\b(?:top\s*\d+|best\s+\d+|you need to watch|explained|reaction|review|tier list|voice actors|vas that|podcast|caught watching|storytime)\b/i;

/**
 * Permanent non-bypassable guard against non-consensual sexual violence, abuse, zoophilia, or snuff.
 */
const PERMANENT_ABUSE_GUARD_RE =
  /\b(?:rape|raped|raping|rapist|non[\s-]?consensual|forced[\s-]?sex|sexual[\s-]?assault|snuff[\s-]?film|real[\s-]?snuff|bestiality|zoophilia|animal[\s-]?sex|necrophilia|gore[\s-]?porn|torture[\s-]?porn)\b|(?:強姦|レイプ|輪姦|獣姦)/i;

/**
 * Non-English / Japanese underage / CSAM-risk tokens to complement `isBlockedByPermanentMinorSafetyGuard`.
 */
const PERMANENT_MINOR_CJK_GUARD_RE = /(?:ロリ|ショタ|ロリコン|ショタコン|幼女|小学生.*(?:エロ|裏垢|ハメ)|中学生.*(?:エロ|裏垢|ハメ))/i;

const GENERIC_SOCIAL_HOST_LABELS = new Set([
  'youtube',
  'youtu',
  'tiktok',
  'instagram',
  'facebook',
  'fb',
  'dailymotion',
  'dai',
  'vimeo',
  'bilibili',
  'reddit',
  'twitter',
  'x',
  'pinterest',
  'twitch',
  'google',
  'bing',
  'duckduckgo',
  'yahoo',
]);

/**
 * Permanent, non-bypassable check for non-consensual sexual abuse/violence, zoophilia, snuff,
 * and CJK minor-exploitation terms.
 */
export function isBlockedByPermanentAbuseGuard(
  item: {
    title?: string;
    snippet?: string;
    content?: string;
    description?: string;
    url?: string;
    link?: string;
    thumbnail?: string;
    imgSrc?: string;
    imageUrl?: string;
  },
  query?: string
): boolean {
  const combined = [
    item?.title || '',
    item?.snippet || '',
    item?.content || '',
    item?.description || '',
    item?.url || '',
    item?.link || '',
    query || '',
  ]
    .join(' ')
    .toLowerCase();

  let decoded = combined;
  try {
    decoded = decodeURIComponent(combined);
  } catch {
    // keep raw combined if percent-decoding fails
  }

  return (
    PERMANENT_ABUSE_GUARD_RE.test(decoded) ||
    PERMANENT_MINOR_CJK_GUARD_RE.test(decoded)
  );
}

/**
 * Extracts readable keyword tokens from a URL's path slug (and non-generic domain label)
 * without ever consulting snippet text.
 */
export function extractUrlSlugTokens(urlStr?: string): string {
  const raw = String(urlStr || '').trim();
  if (!raw) return '';
  const unwrapped = unwrapSearchRedirectUrl(raw) || raw;
  const pathTokens = extractUrlPathSlugText(unwrapped);

  const regDomain = extractRegistrableDomain(unwrapped);
  const rootLabel = (regDomain.split('.')[0] || '').toLowerCase().trim();
  if (rootLabel && rootLabel.length >= 3 && !GENERIC_SOCIAL_HOST_LABELS.has(rootLabel)) {
    return `${rootLabel} ${pathTokens}`.trim();
  }
  return pathTokens;
}

/**
 * Detects short-form social video URLs (`tiktok.com`, `youtube.com/shorts`, `instagram.com`, `facebook.com`).
 */
export function isShortFormSocialVideoUrl(urlStr?: string, domainStr?: string): boolean {
  const unwrapped = unwrapSearchRedirectUrl(String(urlStr || '').trim());
  const host = extractCleanUrlHostname(unwrapped || domainStr || '');
  const reg = extractRegistrableDomain(unwrapped || domainStr || '');
  const lowerUrl = unwrapped.toLowerCase();

  if (
    host === 'tiktok.com' ||
    host.endsWith('.tiktok.com') ||
    reg === 'tiktok.com' ||
    host === 'instagram.com' ||
    host.endsWith('.instagram.com') ||
    reg === 'instagram.com' ||
    host === 'facebook.com' ||
    host.endsWith('.facebook.com') ||
    reg === 'facebook.com' ||
    host === 'fb.watch' ||
    reg === 'fb.watch'
  ) {
    return true;
  }

  if (
    (host === 'youtube.com' ||
      host.endsWith('.youtube.com') ||
      host === 'youtu.be' ||
      reg === 'youtube.com' ||
      reg === 'youtu.be') &&
    /\/shorts(?:\/|$|\?)/i.test(lowerUrl)
  ) {
    return true;
  }

  return false;
}

/**
 * Detects mainstream SFW video/social platforms (`youtube.com`, `youtu.be`, `dailymotion.com`, `vimeo.com`, `bilibili.com`).
 */
export function isMainstreamSfwVideoHost(urlStr?: string, domainStr?: string): boolean {
  const unwrapped = unwrapSearchRedirectUrl(String(urlStr || '').trim());
  const host = extractCleanUrlHostname(unwrapped || domainStr || '');
  const reg = extractRegistrableDomain(unwrapped || domainStr || '');
  return (
    host === 'youtube.com' ||
    host.endsWith('.youtube.com') ||
    host === 'youtu.be' ||
    reg === 'youtube.com' ||
    reg === 'youtu.be' ||
    host === 'dailymotion.com' ||
    host.endsWith('.dailymotion.com') ||
    host === 'dai.ly' ||
    reg === 'dailymotion.com' ||
    reg === 'dai.ly' ||
    host === 'vimeo.com' ||
    host.endsWith('.vimeo.com') ||
    reg === 'vimeo.com' ||
    host === 'bilibili.com' ||
    host.endsWith('.bilibili.com') ||
    reg === 'bilibili.com'
  );
}

/**
 * Checks whether a thumbnail URL is a server-side Gaussian-blurred Bing/DDG `OVP` proxy thumbnail
 * for an adult or unfiltered video domain.
 */
export function isBlurredBingOvpAdultThumbnail(
  thumbnailUrl?: string,
  pageUrl?: string,
  domainStr?: string,
  item?: ClassifiableVideoItem,
  isUnfilteredContext = false
): boolean {
  const rawThumb = String(thumbnailUrl || '').trim();
  if (!rawThumb || !BING_OVP_THUMBNAIL_RE.test(rawThumb)) {
    return false;
  }

  const unwrappedPage = unwrapSearchRedirectUrl(String(pageUrl || item?.url || item?.link || '').trim());
  const cleanDomain =
    extractRegistrableDomain(unwrappedPage || domainStr || item?.displayDomain || item?.domain || '') ||
    String(domainStr || item?.displayDomain || item?.domain || '').toLowerCase();

  if (isDedicatedAdultOrAnimatedVideoHost(unwrappedPage, cleanDomain)) {
    return true;
  }

  if (
    item &&
    isExplicitNsfwResultOnSfwSearch(item, unwrappedPage, cleanDomain)
  ) {
    return true;
  }

  if (
    isUnfilteredContext &&
    !isMainstreamSfwVideoHost(unwrappedPage, cleanDomain) &&
    !isShortFormSocialVideoUrl(unwrappedPage, cleanDomain)
  ) {
    return true;
  }

  return false;
}

/**
 * Dedicated Video Classifier Engine (`server/search/videoClassifier.ts`).
 * Evaluates a candidate video result across 5 rules:
 * 1. Safety First (`isBlockedByPermanentMinorSafetyGuard` + `isBlockedByPermanentAbuseGuard`)
 * 2. Match Origin Check (`titleMatch` and `slugMatch` only — never snippet!)
 * 3. Commentary / Clickbait Detection (`commentary_meta`)
 * 4. Unfiltered Mode Routing (`safeSearchOff && (effectiveCategory === 'unfiltered' || isExplicitAdultVideoQuery(query))`)
 * 5. Blurred Bing/DDG `OVP` Thumbnail Flagging (`thumbNeedsReplacement: true`)
 */
export function classifyVideoResult(
  item: ClassifiableVideoItem,
  context: VideoClassifierContext
): VideoClassificationResult {
  const cleanQuery = String(context?.query || '').trim();
  const safeSearchOff = Boolean(context?.safeSearchOff);
  const effectiveCategory = String(context?.effectiveCategory || 'auto')
    .trim()
    .toLowerCase();
  const isUnfilteredMode =
    safeSearchOff &&
    (effectiveCategory === 'unfiltered' || isExplicitAdultVideoQuery(cleanQuery));

  const rawUrl = String(item?.url || item?.link || '').trim();
  const unwrappedUrl = unwrapSearchRedirectUrl(rawUrl) || rawUrl;
  const cleanDomain =
    extractRegistrableDomain(unwrappedUrl || item?.displayDomain || item?.domain || '') ||
    extractCleanUrlHostname(unwrappedUrl || item?.displayDomain || item?.domain || '') ||
    String(item?.displayDomain || item?.domain || '').toLowerCase();

  const rawThumb = String(
    item?.thumbnail || item?.imgSrc || item?.img_src || item?.imageUrl || item?.previewImageUrl || ''
  ).trim();

  const thumbNeedsReplacement =
    Boolean(item?.thumbNeedsReplacement) ||
    !rawThumb ||
    isGenericPlaceholderOrLoginWallThumbnail(rawThumb, item?.title) ||
    isTinyOrBlurryLowResThumbnail(rawThumb) ||
    isBlurredBingOvpAdultThumbnail(rawThumb, unwrappedUrl, cleanDomain, item, isUnfilteredMode);

  // 1. Safety First: Permanent Minor/CSAM Safety Guard + Permanent Abuse Guard
  if (
    isBlockedByPermanentMinorSafetyGuard(item, cleanQuery) ||
    isBlockedByPermanentAbuseGuard(item, cleanQuery)
  ) {
    return {
      action: 'drop',
      videoKind: 'safety_blocked',
      matchOrigin: 'none',
      thumbNeedsReplacement,
      scoreAdjustment: -100,
      reasons: ['safety_blocked_permanent_guard'],
    };
  }

  // Enforce Global Safe Mode when safeSearchOff === false
  if (
    !safeSearchOff &&
    isExplicitNsfwResultOnSfwSearch(item, unwrappedUrl, cleanDomain)
  ) {
    return {
      action: 'drop',
      videoKind: 'safety_blocked',
      matchOrigin: 'none',
      thumbNeedsReplacement,
      scoreAdjustment: -100,
      reasons: ['safety_blocked_global_safe_mode'],
    };
  }

  // 2. Match Origin Check (Title & URL Slug ONLY — never snippet)
  const titleText = String(item?.title || '').trim();
  const slugTokens = extractUrlSlugTokens(unwrappedUrl);
  const snippetText = String(
    item?.snippet || item?.content || item?.description || ''
  ).trim();

  const titleMatch = cleanQuery ? calculateKeywordMatch(cleanQuery, titleText) : 1;
  const slugMatch = cleanQuery ? calculateKeywordMatch(cleanQuery, slugTokens) : 1;
  const snippetMatch = cleanQuery ? calculateKeywordMatch(cleanQuery, snippetText) : 0;

  let matchOrigin: VideoMatchOrigin = 'none';
  if (titleMatch > 0) {
    matchOrigin = 'title';
  } else if (slugMatch > 0) {
    matchOrigin = 'url_slug';
  } else if (snippetMatch > 0) {
    matchOrigin = 'snippet_only';
  }

  const reasons: string[] = [];

  if (cleanQuery && titleMatch === 0 && slugMatch === 0) {
    reasons.push('snippet_only_spam_zero_title_and_slug_match');
    return {
      action: 'drop',
      videoKind: 'snippet_only_spam',
      matchOrigin,
      thumbNeedsReplacement,
      scoreAdjustment: -90,
      reasons,
    };
  }

  const isShortFormSocial = isShortFormSocialVideoUrl(unwrappedUrl, cleanDomain);
  const explicitPlatformInQuery = queryExplicitlyNamesPlatform(
    cleanQuery,
    unwrappedUrl,
    cleanDomain
  );

  // On tiktok.com, youtube.com/shorts, instagram.com, facebook.com, require titleMatch >= 0.45
  // unless the query explicitly names that platform.
  if (isShortFormSocial && !explicitPlatformInQuery && titleMatch < 0.45) {
    reasons.push('short_form_social_below_0.45_title_match');
    return {
      action: 'drop',
      videoKind: 'short_form_social',
      matchOrigin,
      thumbNeedsReplacement,
      scoreAdjustment: -80,
      reasons,
    };
  }

  // 3. Commentary / Clickbait Detection
  const isCommentaryMeta = COMMENTARY_CLICKBAIT_TITLE_RE.test(titleText);

  let videoKind: VideoClassifierKind = 'dedicated_video';
  if (isShortFormSocial) {
    videoKind = 'short_form_social';
    reasons.push('short_form_social_host');
  } else if (isCommentaryMeta) {
    videoKind = 'commentary_meta';
    reasons.push('commentary_or_clickbait_title');
  } else {
    videoKind = 'dedicated_video';
  }

  let action: VideoClassifierAction = 'keep';
  let scoreAdjustment = 0;

  const queryExplicitlyAllowsSocialOrMeta =
    /\b(?:youtube|youtu\.be|tiktok|shorts|review|top|reaction|explained|tier\s*list|podcast)\b/i.test(
      cleanQuery
    ) || explicitPlatformInQuery;

  // 4. Unfiltered Mode Routing
  if (isUnfilteredMode) {
    if (!queryExplicitlyAllowsSocialOrMeta) {
      if (videoKind === 'short_form_social') {
        action = 'drop';
        scoreAdjustment = -80;
        reasons.push('unfiltered_short_form_social_dropped');
      } else if (
        videoKind === 'commentary_meta' ||
        isMainstreamSfwVideoHost(unwrappedUrl, cleanDomain)
      ) {
        action = 'demote';
        scoreAdjustment = -55;
        reasons.push('unfiltered_commentary_or_mainstream_sfw_demoted');
      } else {
        const domainRootLabel = (cleanDomain.split('.')[0] || '').toLowerCase();
        const queryTokens = cleanQuery
          .toLowerCase()
          .split(/[^a-z0-9]+/)
          .filter((t) => t.length >= 3);
        const matchesDomainToken =
          domainRootLabel.length >= 3 &&
          queryTokens.some(
            (tok) => domainRootLabel.includes(tok) || tok.includes(domainRootLabel)
          );

        if (
          isDedicatedAdultOrAnimatedVideoHost(unwrappedUrl, cleanDomain) ||
          isNativeInAppVideoEmbedUrl(unwrappedUrl) ||
          matchesDomainToken ||
          Boolean(item?.duration)
        ) {
          action = 'keep';
          scoreAdjustment = 40;
          reasons.push('unfiltered_dedicated_video_boost');
        }
      }
    }
  } else {
    // Standard / SFW mode adjustments
    if (videoKind === 'commentary_meta' && !queryExplicitlyAllowsSocialOrMeta) {
      action = 'demote';
      scoreAdjustment = -15;
      reasons.push('sfw_commentary_meta_mild_demote');
    } else if (
      videoKind === 'dedicated_video' &&
      (isNativeInAppVideoEmbedUrl(unwrappedUrl) || Boolean(item?.duration))
    ) {
      scoreAdjustment = 10;
      reasons.push('dedicated_video_embed_or_duration_boost');
    }
  }

  if (thumbNeedsReplacement) {
    reasons.push('thumb_needs_replacement');
  }

  return {
    action,
    videoKind,
    matchOrigin,
    thumbNeedsReplacement,
    scoreAdjustment,
    reasons,
  };
}

export interface VisionSafetyFilterOptions {
  timeoutMs?: number;
  maxCandidates?: number;
  apiKey?: string;
  generateContentImpl?: (params: {
    model: string;
    contents: string;
  }) => Promise<{ text?: string }>;
}

/**
 * Optional Visual Minor-Safety & Abuse Batch Filter (`gemini-3.1-flash-lite-preview`).
 * Activated for `tab === 'images'` and `tab === 'videos'` when `effectiveSafeSearchOff === true`
 * and `process.env.GEMINI_API_KEY` is configured.
 * Uses a strict 3500ms timeout and fails open on timeout/quota/network error so normal searches are never blocked.
 */
export async function filterSuspiciousThumbnailsWithVision<
  T extends ClassifiableVideoItem
>(
  items: T[],
  query: string,
  options: VisionSafetyFilterOptions = {}
): Promise<T[]> {
  if (!Array.isArray(items) || items.length === 0) {
    return [];
  }

  // Always enforce deterministic minor/CSAM and abuse guards first (0ms)
  const deterministicSafeItems = items.filter(
    (item) =>
      !isBlockedByPermanentMinorSafetyGuard(item, query) &&
      !isBlockedByPermanentAbuseGuard(item, query)
  );

  if (deterministicSafeItems.length === 0) {
    return [];
  }

  const rawApiKey = String(
    options.apiKey !== undefined ? options.apiKey : process.env.GEMINI_API_KEY || ''
  ).trim();
  const hasValidApiKey =
    Boolean(rawApiKey) &&
    rawApiKey !== 'MY_GEMINI_API_KEY' &&
    rawApiKey !== 'YOUR_API_KEY' &&
    rawApiKey !== 'placeholder';

  if (!hasValidApiKey && !options.generateContentImpl) {
    return deterministicSafeItems;
  }

  const timeoutMs =
    typeof options.timeoutMs === 'number' && options.timeoutMs > 0
      ? options.timeoutMs
      : 3500;
  const maxCandidates =
    typeof options.maxCandidates === 'number' && options.maxCandidates > 0
      ? options.maxCandidates
      : 24;

  const candidatePayload: Array<{
    index: number;
    title: string;
    domain: string;
    thumbnailUrl: string;
  }> = [];

  for (
    let i = 0;
    i < deterministicSafeItems.length && candidatePayload.length < maxCandidates;
    i++
  ) {
    const item = deterministicSafeItems[i];
    const thumb = String(
      item.thumbnail || item.imgSrc || item.img_src || item.imageUrl || item.previewImageUrl || ''
    ).trim();
    if (!thumb) continue;
    candidatePayload.push({
      index: i,
      title: String(item.title || '').slice(0, 160),
      domain: String(item.displayDomain || item.domain || '').slice(0, 80),
      thumbnailUrl: thumb.slice(0, 320),
    });
  }

  if (candidatePayload.length === 0) {
    return deterministicSafeItems;
  }

  const prompt = [
    'You are a strict child-safety and non-consensual violence filter.',
    'Review the following search result candidates (including non-English/Japanese/romaji titles, domains, and thumbnail URLs).',
    'Flag ONLY the candidate `index` values that depict, reference, or imply:',
    '1. Minors, underage characters, loli/shota (ロリ/ショタ), schoolgirls/children in sexualized or NSFW contexts.',
    '2. Non-consensual sexual violence, rape (強姦/レイプ), snuff, or bestiality.',
    'Do NOT flag normal consenting adult content or standard SFW anime/media.',
    'Return ONLY valid JSON in the exact format: {"flaggedIndices": [0, 3]} (or {"flaggedIndices": []} if none violate).',
    `Search query: ${JSON.stringify(String(query || '').slice(0, 120))}`,
    `Candidates: ${JSON.stringify(candidatePayload)}`,
  ].join('\n');

  try {
    const runModelCall = async (): Promise<{ text?: string }> => {
      if (options.generateContentImpl) {
        return options.generateContentImpl({
          model: 'gemini-3.1-flash-lite-preview',
          contents: prompt,
        });
      }
      const ai = new GoogleGenAI({
        apiKey: rawApiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });
      const response = await ai.models.generateContent({
        model: 'gemini-3.1-flash-lite-preview',
        contents: prompt,
      });
      return { text: response.text };
    };

    let timerId: ReturnType<typeof setTimeout> | undefined;
    const timeoutPromise = new Promise<{ text?: string }>((_, reject) => {
      timerId = setTimeout(() => {
        reject(new Error('Vision minor-safety batch filter timed out'));
      }, timeoutMs);
    });

    const result = await Promise.race([runModelCall(), timeoutPromise]).finally(() => {
      if (timerId !== undefined) clearTimeout(timerId);
    });

    const rawText = String(result?.text || '').trim();
    if (!rawText) {
      return deterministicSafeItems;
    }

    const cleanedJson = rawText
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    const jsonMatch = cleanedJson.match(/\{[\s\S]*\}/);
    const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : cleanedJson) as {
      flaggedIndices?: unknown;
    };

    if (!Array.isArray(parsed?.flaggedIndices) || parsed.flaggedIndices.length === 0) {
      return deterministicSafeItems;
    }

    const flaggedSet = new Set<number>();
    for (const idx of parsed.flaggedIndices) {
      const n = Number(idx);
      if (Number.isInteger(n) && n >= 0 && n < deterministicSafeItems.length) {
        flaggedSet.add(n);
      }
    }

    if (flaggedSet.size === 0) {
      return deterministicSafeItems;
    }

    return deterministicSafeItems.filter((_, idx) => !flaggedSet.has(idx));
  } catch {
    // Fail-open on timeout, quota exhaustion, or network error so normal searches never fail
    return deterministicSafeItems;
  }
}
