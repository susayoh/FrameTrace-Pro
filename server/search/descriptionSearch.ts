import { GoogleGenAI, Type } from '@google/genai';
import {
  AggregatedLensMatch,
  DescriptionCandidateEntity,
  DescriptionSubjectCategory,
  GeminiDetectiveReport,
  GroundedSourceLink,
} from '../../src/types/frametrace';
import {
  buildEnrichedWebIntelligence,
  classifyMatchVariant,
  classifyPlatform,
  computeVideoContentAutoTags,
  extractDomain,
} from '../../src/utils/frameMath';
import {
  buildHighResProxyImageUrl,
  extractBestSerperImageCandidates,
  isLowResSerpThumbnail,
  isProviderQuotaOrFailoverError,
  resolveHighResPreviewImageFromSourcePage,
  sanitizeSerperQuery,
  scoreImageUrlQuality,
  SearchProviderMode,
  SearchProviderUsed,
  SerperProviderError,
  serperVideoSearch,
  serperWebSearch,
  upgradeResultImageToHighRes,
} from './serperProvider';

function normalizeUrlForDedup(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    parsed.hash = '';
    const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();
    const path = parsed.pathname.replace(/\/+$/, '') || '/';
    return `${host}${path}${parsed.search}`;
  } catch {
    return rawUrl.trim().toLowerCase();
  }
}

export type DescriptionSearchEngineMode = 'google_videos' | 'google' | 'yandex' | 'all';

export interface DescriptionSerpApiStatusTelemetry {
  configured: boolean;
  serperConfigured?: boolean;
  called: boolean;
  providerMode?: SearchProviderMode;
  providerUsed?: SearchProviderUsed;
  engine: DescriptionSearchEngineMode;
  enginesExecuted: Array<'google_videos' | 'google' | 'yandex'>;
  callsMade: number;
  totalResults: number;
  googleVideosCount: number;
  googleWebCount: number;
  yandexWebCount: number;
  safeSearchOff: boolean;
  excludeEncyclopedia: boolean;
  smartQueryUsed: boolean;
  executedQueries: string[];
  fallbackUsed?: boolean;
  error?: string;
}

export interface DescriptionSerpSearchResultItem {
  id: string;
  position: number;
  title: string;
  url: string;
  normalizedUrl: string;
  domain: string;
  platform: string;
  engine: 'google_videos' | 'google' | 'yandex';
  provider?: 'serper' | 'serpapi';
  isVideo: boolean;
  thumbnail?: string;
  imageUrl?: string;
  previewImageUrl?: string;
  proxyImageUrl?: string;
  thumbnailQuality?: '1080p+' | 'hd' | 'standard';
  duration?: string;
  publishedDate?: string;
  channelOrAuthor?: string;
  snippet: string;
  queryExecuted: string;
}

function classifyThumbnailQualityTier(
  imgUrl?: string | null
): '1080p+' | 'hd' | 'standard' {
  const score = scoreImageUrlQuality(imgUrl);
  if (score >= 95) return '1080p+';
  if (score >= 70) return 'hd';
  return 'standard';
}

const ENCYCLOPEDIA_BIO_DOMAINS = [
  'wikipedia.org',
  'wikimedia.org',
  'wikidata.org',
  'imdb.com',
  'britannica.com',
];

/**
 * Checks whether a URL or domain belongs to Wikipedia (`wikipedia.org`), Wikimedia (`wikimedia.org`),
 * IMDb (`imdb.com`), or generic encyclopedia bio sites.
 */
export function isEncyclopediaOrBioUrl(urlOrDomain: string): boolean {
  const lower = String(urlOrDomain || '').toLowerCase();
  if (!lower) return false;
  const domain = extractDomain(lower).toLowerCase();
  return ENCYCLOPEDIA_BIO_DOMAINS.some(
    (d) =>
      domain === d ||
      domain.endsWith(`.${d}`) ||
      lower.includes(d)
  );
}

/**
 * Counts words in a natural-language description.
 */
export function countDescriptionWords(text: string): number {
  const cleaned = String(text || '').trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

/**
 * Formats and sanitizes an outgoing search query.
 * Never appends `-site:wikipedia.org`, `-site:imdb.com`, or any `site:` / `-site:` operators
 * (which trigger "Query pattern not allowed for free accounts" on Serper.dev).
 * The "Hide Wikipedia/Bios" (`excludeEncyclopedia`) toggle is handled strictly in post-processing
 * by filtering out results whose domain matches `wikipedia.org`, `wikimedia.org`, or `imdb.com`.
 */
export function formatOutgoingQueryForEngine(params: {
  baseQuery: string;
  engine: 'google_videos' | 'google' | 'yandex';
  excludeEncyclopedia: boolean;
}): string {
  return sanitizeSerperQuery(params.baseQuery);
}

/**
 * Builds 1-2 crisp heuristic search queries when description is <= 6 words or Gemini rewrite is skipped/unavailable.
 */
export function buildBaselineSearchQueries(params: {
  description: string;
  subjectCategory?: DescriptionSubjectCategory;
  eraOrYearHint?: string;
  quoteOrDialogueHint?: string;
  visualDetailsHint?: string;
}): string[] {
  const cleanDesc = String(params.description || '').trim();
  const cleanEra = String(params.eraOrYearHint || '').trim();
  const cleanQuote = String(params.quoteOrDialogueHint || '').trim();
  const cleanVisual = String(params.visualDetailsHint || '').trim();

  const parts = [cleanDesc];
  if (cleanVisual && !cleanDesc.toLowerCase().includes(cleanVisual.toLowerCase())) {
    parts.push(cleanVisual);
  }
  if (cleanQuote && !cleanDesc.toLowerCase().includes(cleanQuote.toLowerCase())) {
    parts.push(`"${cleanQuote}"`);
  }
  if (cleanEra && !cleanDesc.toLowerCase().includes(cleanEra.toLowerCase())) {
    parts.push(cleanEra);
  }

  const primaryQuery = parts.join(' ').replace(/\s+/g, ' ').trim();
  const queries: string[] = [primaryQuery];

  // If word count > 6 and no Gemini rewrite was used, also add a compact keyword-focused secondary query
  const stopWords = new Set([
    'a',
    'an',
    'the',
    'in',
    'on',
    'at',
    'of',
    'for',
    'to',
    'with',
    'and',
    'or',
    'that',
    'this',
    'is',
    'was',
    'were',
    'are',
    'looking',
    'trying',
    'find',
    'video',
    'clip',
    'where',
    'someone',
    'somebody',
    'there',
  ]);
  const words = cleanDesc
    .replace(/[^\w\s'-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !stopWords.has(w.toLowerCase()));

  if (words.length >= 4) {
    const compact = [
      words.slice(0, 6).join(' '),
      cleanQuote ? `"${cleanQuote}"` : '',
      cleanEra,
    ]
      .filter(Boolean)
      .join(' ')
      .trim();
    if (compact && compact.toLowerCase() !== primaryQuery.toLowerCase()) {
      queries.push(compact);
    }
  }

  return queries.slice(0, 2);
}

/**
 * Smart Query Mode: If description has > 6 words, uses Gemini (gemini-2.5-flash / gemini-4-hydrogen / gemini-3.1-flash-lite)
 * ONLY to rewrite the natural-language description into 1-2 crisp search queries for SerpApi.
 */
export async function rewriteLongDescriptionIntoCrispQueries(params: {
  description: string;
  subjectCategory?: DescriptionSubjectCategory;
  eraOrYearHint?: string;
  quoteOrDialogueHint?: string;
  visualDetailsHint?: string;
  aiClient?: GoogleGenAI | null;
}): Promise<{ queries: string[]; smartQueryUsed: boolean }> {
  const baseline = buildBaselineSearchQueries(params);
  const wordCount = countDescriptionWords(params.description);

  if (wordCount <= 6 || !params.aiClient) {
    return { queries: baseline, smartQueryUsed: false };
  }

  const prompt = `Rewrite the user's natural-language video/web search description into 1 or 2 crisp, high-recall search engine queries designed to find the specific video clip, scene, episode, upload, or source webpage (NOT a generic Wikipedia biography).
If you recognize the exact movie, show, meme, viral clip, creator, or song from the description, include its exact title/name in Query 1 and the specific scene/clip keywords in Query 2.
Keep each query concise (3 to 8 words). Do NOT include -site: operators (those are added separately).

User Description: "${params.description.trim()}"
Category: "${params.subjectCategory || 'any'}"${params.visualDetailsHint ? `\nVisual Details: "${params.visualDetailsHint.trim()}"` : ''}${params.quoteOrDialogueHint ? `\nSpoken Quote / Text: "${params.quoteOrDialogueHint.trim()}"` : ''}${params.eraOrYearHint ? `\nEra / Year: "${params.eraOrYearHint.trim()}"` : ''}`;

  const responseSchema = {
    type: Type.OBJECT,
    properties: {
      queries: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
        description: '1 or 2 crisp search queries to execute on Google Videos / Web / Yandex',
      },
    },
    required: ['queries'],
  };

  // Try gemini-2.5-flash first as requested, with fallback to gemini-4-hydrogen and gemini-3.1-flash-lite
  const candidateModels = ['gemini-2.5-flash', 'gemini-4-hydrogen', 'gemini-3.1-flash-lite'];

  for (const modelName of candidateModels) {
    try {
      const timeoutPromise = new Promise<null>((resolve) =>
        setTimeout(() => resolve(null), 2200)
      );
      const response = await Promise.race([
        params.aiClient.models.generateContent({
          model: modelName,
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          config: {
            responseMimeType: 'application/json',
            responseSchema,
          },
        }),
        timeoutPromise,
      ]);

      if (response && response.text) {
        const raw = response.text.trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
        const parsed = JSON.parse(raw) as { queries?: unknown[] };
        if (Array.isArray(parsed.queries)) {
          const cleaned = parsed.queries
            .map((q) => String(q || '').trim())
            .filter((q) => q.length > 1)
            .slice(0, 2);
          if (cleaned.length > 0) {
            return { queries: cleaned, smartQueryUsed: true };
          }
        }
      }
    } catch {
      // Try next model or fall back to baseline
    }
  }

  return { queries: baseline, smartQueryUsed: false };
}

/**
 * Formats friendly platform display name from domain or source string.
 */
export function resolveFriendlyPlatformName(url: string, rawSource?: string): string {
  const domain = extractDomain(url).toLowerCase();
  if (domain.includes('youtube.com') || domain.includes('youtu.be')) return 'YouTube';
  if (domain.includes('tiktok.com')) return 'TikTok';
  if (domain.includes('reddit.com') || domain.includes('redd.it')) return 'Reddit';
  if (domain.includes('vimeo.com')) return 'Vimeo';
  if (domain.includes('dailymotion.com')) return 'Dailymotion';
  if (domain.includes('twitch.tv')) return 'Twitch';
  if (domain.includes('x.com') || domain.includes('twitter.com')) return 'X / Twitter';
  if (domain.includes('instagram.com')) return 'Instagram';
  if (domain.includes('facebook.com') || domain.includes('fb.watch')) return 'Facebook Video';
  if (domain.includes('archive.org')) return 'Internet Archive';
  if (domain.includes('bilibili.com')) return 'Bilibili';
  if (rawSource && rawSource.trim()) return rawSource.trim();
  return extractDomain(url);
}

/**
 * Parses SerpApi `engine=google_videos` response JSON into DescriptionSerpSearchResultItem[].
 */
export function parseGoogleVideosSerpResponse(
  payload: Record<string, unknown>,
  queryExecuted: string,
  excludeEncyclopedia: boolean
): DescriptionSerpSearchResultItem[] {
  const videoResults = Array.isArray(payload.video_results)
    ? (payload.video_results as Array<Record<string, unknown>>)
    : [];

  const items: DescriptionSerpSearchResultItem[] = [];

  for (let i = 0; i < videoResults.length; i++) {
    const item = videoResults[i];
    const link = String(item.link || '').trim();
    if (!link) continue;
    if (excludeEncyclopedia && isEncyclopediaOrBioUrl(link)) continue;

    const title = String(item.title || extractDomain(link)).trim();
    const domain = extractDomain(link);
    const rawSource = String(item.source || item.displayed_link || '').trim();
    const channelObj = item.channel as Record<string, unknown> | string | undefined;
    const channelName =
      typeof channelObj === 'string'
        ? channelObj
        : typeof channelObj?.name === 'string'
          ? channelObj.name
          : rawSource;

    const { primaryImage, secondaryThumbnail } = extractBestSerperImageCandidates(
      item,
      { link }
    );
    const highResThumb = upgradeResultImageToHighRes({
      link,
      primaryImage,
      secondaryThumbnail,
      targetWidth: 2048,
      quality: 'high',
    });
    const proxyImageUrl = buildHighResProxyImageUrl({
      imageUrl: highResThumb || primaryImage || secondaryThumbnail,
      sourceUrl: link,
      width: 2048,
      quality: 'high',
    });

    items.push({
      id: `gv_${i + 1}_${normalizeUrlForDedup(link).slice(0, 32)}`,
      position: Number(item.position) || i + 1,
      title,
      url: link,
      normalizedUrl: normalizeUrlForDedup(link),
      domain,
      platform: resolveFriendlyPlatformName(link, rawSource),
      engine: 'google_videos',
      provider: 'serpapi',
      isVideo: true,
      thumbnail: highResThumb || undefined,
      imageUrl: highResThumb || primaryImage || undefined,
      previewImageUrl: highResThumb || secondaryThumbnail || undefined,
      proxyImageUrl: proxyImageUrl || undefined,
      thumbnailQuality: classifyThumbnailQualityTier(highResThumb),
      duration: typeof item.duration === 'string' ? item.duration.trim() : undefined,
      publishedDate: typeof item.date === 'string' ? item.date.trim() : undefined,
      channelOrAuthor: channelName ? String(channelName).trim() : undefined,
      snippet: String(item.snippet || item.description || `Video match on ${domain}`).trim(),
      queryExecuted,
    });
  }

  return items;
}

/**
 * Parses SerpApi `engine=google` (Web) response JSON into DescriptionSerpSearchResultItem[].
 * Extracts both `inline_videos` and `organic_results`.
 */
export function parseGoogleWebSerpResponse(
  payload: Record<string, unknown>,
  queryExecuted: string,
  excludeEncyclopedia: boolean
): DescriptionSerpSearchResultItem[] {
  const items: DescriptionSerpSearchResultItem[] = [];
  const topLevelImages = Array.isArray(payload.inline_images)
    ? (payload.inline_images as Array<Record<string, any>>)
    : Array.isArray(payload.images_results)
      ? (payload.images_results as Array<Record<string, any>>)
      : [];

  // 1. Check inline_videos if present
  const inlineVideos = Array.isArray(payload.inline_videos)
    ? (payload.inline_videos as Array<Record<string, unknown>>)
    : [];

  for (let i = 0; i < inlineVideos.length; i++) {
    const vid = inlineVideos[i];
    const link = String(vid.link || '').trim();
    if (!link) continue;
    if (excludeEncyclopedia && isEncyclopediaOrBioUrl(link)) continue;

    const domain = extractDomain(link);
    const platform = resolveFriendlyPlatformName(link, String(vid.platform || vid.channel || ''));
    const { primaryImage, secondaryThumbnail } = extractBestSerperImageCandidates(
      vid,
      { link, topLevelImages }
    );
    const highResThumb = upgradeResultImageToHighRes({
      link,
      primaryImage,
      secondaryThumbnail,
      targetWidth: 2048,
      quality: 'high',
    });
    const proxyImageUrl = buildHighResProxyImageUrl({
      imageUrl: highResThumb || primaryImage || secondaryThumbnail,
      sourceUrl: link,
      width: 2048,
      quality: 'high',
    });
    items.push({
      id: `gw_vid_${i + 1}_${normalizeUrlForDedup(link).slice(0, 32)}`,
      position: i + 1,
      title: String(vid.title || domain).trim(),
      url: link,
      normalizedUrl: normalizeUrlForDedup(link),
      domain,
      platform,
      engine: 'google',
      provider: 'serpapi',
      isVideo: true,
      thumbnail: highResThumb || undefined,
      imageUrl: highResThumb || primaryImage || undefined,
      previewImageUrl: highResThumb || secondaryThumbnail || undefined,
      proxyImageUrl: proxyImageUrl || undefined,
      thumbnailQuality: classifyThumbnailQualityTier(highResThumb),
      duration: typeof vid.duration === 'string' ? vid.duration.trim() : undefined,
      publishedDate: typeof vid.date === 'string' ? vid.date.trim() : undefined,
      channelOrAuthor: typeof vid.channel === 'string' ? vid.channel.trim() : undefined,
      snippet: String(vid.snippet || `Inline video result from ${platform}`).trim(),
      queryExecuted,
    });
  }

  // 2. Check organic_results
  const organicResults = Array.isArray(payload.organic_results)
    ? (payload.organic_results as Array<Record<string, unknown>>)
    : [];

  for (let i = 0; i < organicResults.length; i++) {
    const item = organicResults[i];
    const link = String(item.link || '').trim();
    if (!link) continue;
    if (excludeEncyclopedia && isEncyclopediaOrBioUrl(link)) continue;

    const domain = extractDomain(link);
    const rawSource = String(item.source || '').trim();
    const isVideoDomain =
      domain.includes('youtube.com') ||
      domain.includes('youtu.be') ||
      domain.includes('tiktok.com') ||
      domain.includes('vimeo.com') ||
      domain.includes('dailymotion.com') ||
      domain.includes('twitch.tv') ||
      link.includes('/watch') ||
      link.includes('/video');
    const { primaryImage, secondaryThumbnail } = extractBestSerperImageCandidates(
      item,
      {
        link,
        topLevelImages,
        topLevelVideos: inlineVideos as Array<Record<string, any>>,
      }
    );
    const highResThumb = upgradeResultImageToHighRes({
      link,
      primaryImage,
      secondaryThumbnail,
      targetWidth: 2048,
      quality: 'high',
    });
    const proxyImageUrl = buildHighResProxyImageUrl({
      imageUrl: highResThumb || primaryImage || secondaryThumbnail,
      sourceUrl: link,
      width: 2048,
      quality: 'high',
    });

    items.push({
      id: `gw_org_${i + 1}_${normalizeUrlForDedup(link).slice(0, 32)}`,
      position: Number(item.position) || items.length + 1,
      title: String(item.title || domain).trim(),
      url: link,
      normalizedUrl: normalizeUrlForDedup(link),
      domain,
      platform: resolveFriendlyPlatformName(link, rawSource),
      engine: 'google',
      provider: 'serpapi',
      isVideo: isVideoDomain,
      thumbnail: highResThumb || undefined,
      imageUrl: highResThumb || primaryImage || undefined,
      previewImageUrl: highResThumb || secondaryThumbnail || undefined,
      proxyImageUrl: proxyImageUrl || undefined,
      thumbnailQuality: classifyThumbnailQualityTier(highResThumb),
      duration: typeof item.duration === 'string' ? item.duration.trim() : undefined,
      publishedDate: typeof item.date === 'string' ? item.date.trim() : undefined,
      channelOrAuthor: rawSource || undefined,
      snippet: String(item.snippet || `Web match on ${domain}`).trim(),
      queryExecuted,
    });
  }

  return items;
}

/**
 * Parses SerpApi `engine=yandex` (Yandex Web search via `text=...`) response JSON into DescriptionSerpSearchResultItem[].
 */
export function parseYandexWebSerpResponse(
  payload: Record<string, unknown>,
  queryExecuted: string,
  excludeEncyclopedia: boolean
): DescriptionSerpSearchResultItem[] {
  const organicResults = Array.isArray(payload.organic_results)
    ? (payload.organic_results as Array<Record<string, unknown>>)
    : [];

  const items: DescriptionSerpSearchResultItem[] = [];

  for (let i = 0; i < organicResults.length; i++) {
    const item = organicResults[i];
    const link = String(item.link || item.url || '').trim();
    if (!link) continue;
    if (excludeEncyclopedia && isEncyclopediaOrBioUrl(link)) continue;

    const domain = extractDomain(link);
    const isVideoDomain =
      domain.includes('youtube.com') ||
      domain.includes('youtu.be') ||
      domain.includes('tiktok.com') ||
      domain.includes('vimeo.com') ||
      domain.includes('dailymotion.com') ||
      domain.includes('rutube.ru') ||
      domain.includes('vk.com/video') ||
      link.includes('/watch') ||
      link.includes('/video');

    const { primaryImage, secondaryThumbnail } = extractBestSerperImageCandidates(
      item,
      { link }
    );
    const highResThumb = upgradeResultImageToHighRes({
      link,
      primaryImage,
      secondaryThumbnail,
      targetWidth: 2048,
      quality: 'high',
    });
    const proxyImageUrl = buildHighResProxyImageUrl({
      imageUrl: highResThumb || primaryImage || secondaryThumbnail,
      sourceUrl: link,
      width: 2048,
      quality: 'high',
    });

    items.push({
      id: `yw_${i + 1}_${normalizeUrlForDedup(link).slice(0, 32)}`,
      position: Number(item.position) || i + 1,
      title: String(item.title || domain).trim(),
      url: link,
      normalizedUrl: normalizeUrlForDedup(link),
      domain,
      platform: resolveFriendlyPlatformName(link, String(item.displayed_link || '')),
      engine: 'yandex',
      provider: 'serpapi',
      isVideo: isVideoDomain,
      thumbnail: highResThumb || undefined,
      imageUrl: highResThumb || primaryImage || undefined,
      previewImageUrl: highResThumb || secondaryThumbnail || undefined,
      proxyImageUrl: proxyImageUrl || undefined,
      thumbnailQuality: classifyThumbnailQualityTier(highResThumb),
      publishedDate: typeof item.date === 'string' ? item.date.trim() : undefined,
      snippet: String(item.snippet || `Yandex Web result on ${domain}`).trim(),
      queryExecuted,
    });
  }

  return items;
}

/**
 * Deduplicates and ranks merged SerpApi/Serper results across engines, prioritizing results with video thumbnails/durations
 * and preserving engine ordering while guaranteeing strictly unique item IDs.
 */
export function mergeAndDeduplicateDescriptionResults(
  allItems: DescriptionSerpSearchResultItem[],
  excludeEncyclopedia: boolean
): DescriptionSerpSearchResultItem[] {
  const byKey = new Map<string, DescriptionSerpSearchResultItem>();

  for (const item of allItems) {
    if (!item.url) continue;
    if (excludeEncyclopedia && isEncyclopediaOrBioUrl(item.url)) continue;

    const normUrl = item.normalizedUrl || normalizeUrlForDedup(item.url);
    // Google Videos sometimes wraps identical videos in per-request google.com/goto?url=... opaque tokens across queries
    const isOpaqueGoogleGoto = normUrl.startsWith('google.com/goto');
    const dedupKey = isOpaqueGoogleGoto
      ? `goto::${item.title.trim().toLowerCase()}::${(item.channelOrAuthor || '').trim().toLowerCase()}::${(item.duration || '').trim()}`
      : normUrl;

    const existing = byKey.get(dedupKey);
    if (!existing) {
      byKey.set(dedupKey, { ...item, normalizedUrl: normUrl });
    } else {
      // Compare image quality scores and keep whichever entry has the highest-resolution >=1080p/2048px image
      const existingBestImg = existing.imageUrl || existing.previewImageUrl || existing.thumbnail;
      const incomingBestImg = item.imageUrl || item.previewImageUrl || item.thumbnail;
      if (
        incomingBestImg &&
        scoreImageUrlQuality(incomingBestImg) > scoreImageUrlQuality(existingBestImg)
      ) {
        existing.thumbnail = item.thumbnail || incomingBestImg;
        existing.imageUrl = item.imageUrl || incomingBestImg;
        existing.previewImageUrl = item.previewImageUrl || incomingBestImg;
        existing.proxyImageUrl = item.proxyImageUrl || existing.proxyImageUrl;
        existing.thumbnailQuality = classifyThumbnailQualityTier(incomingBestImg);
      }
      if (!existing.duration && item.duration) existing.duration = item.duration;
      if (!existing.publishedDate && item.publishedDate) existing.publishedDate = item.publishedDate;
      if (!existing.channelOrAuthor && item.channelOrAuthor) {
        existing.channelOrAuthor = item.channelOrAuthor;
      }
      if (item.isVideo) existing.isVideo = true;
    }
  }

  const sorted = Array.from(byKey.values()).sort((a, b) => {
    // Prioritize actual video results with thumbnails or durations when google_videos / all is selected
    const aVideoScore = (a.engine === 'google_videos' ? 2 : 0) + (a.isVideo ? 1 : 0);
    const bVideoScore = (b.engine === 'google_videos' ? 2 : 0) + (b.isVideo ? 1 : 0);
    if (bVideoScore !== aVideoScore) return bVideoScore - aVideoScore;
    return a.position - b.position;
  });

  // Assign a guaranteed-unique id per merged result so React keys never collide across multi-query runs
  return sorted.map((item, idx) => ({
    ...item,
    id: `${item.engine === 'google_videos' ? 'gv' : item.engine === 'yandex' ? 'yw' : 'gw'}_${idx + 1}_${item.normalizedUrl.slice(0, 40)}`,
  }));
}

/**
 * Executes a single SerpApi query against one engine (`google_videos`, `google`, or `yandex`).
 */
export async function querySingleSerpApiTextEngine(params: {
  engine: 'google_videos' | 'google' | 'yandex';
  query: string;
  apiKey: string;
  safeSearchOff: boolean;
  excludeEncyclopedia: boolean;
  fetchImpl?: typeof fetch;
}): Promise<{
  engine: 'google_videos' | 'google' | 'yandex';
  provider: 'serpapi';
  formattedQuery: string;
  items: DescriptionSerpSearchResultItem[];
  callsMade: number;
  isQuotaOrFailoverError?: boolean;
  error?: string;
}> {
  const fetchFn = params.fetchImpl || fetch;
  const formattedQuery = formatOutgoingQueryForEngine({
    baseQuery: params.query,
    engine: params.engine,
    excludeEncyclopedia: params.excludeEncyclopedia,
  });

  if (!params.apiKey || !params.apiKey.trim()) {
    return {
      engine: params.engine,
      provider: 'serpapi',
      formattedQuery,
      items: [],
      callsMade: 0,
      isQuotaOrFailoverError: true,
      error: 'SERPAPI_KEY is not configured.',
    };
  }

  const url = new URL('https://serpapi.com/search.json');
  url.searchParams.set('engine', params.engine);
  url.searchParams.set('api_key', params.apiKey);

  if (params.engine === 'yandex') {
    url.searchParams.set('text', formattedQuery);
  } else {
    url.searchParams.set('q', formattedQuery);
    url.searchParams.set('hl', 'en');
    url.searchParams.set('gl', 'us');
    if (params.safeSearchOff) {
      url.searchParams.set('safe', 'off');
    }
  }

  try {
    const res = await fetchFn(url.toString(), {
      method: 'GET',
      signal: AbortSignal.timeout(25000),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      const errMsg = `SerpApi ${params.engine} failed (${res.status}): ${errBody.slice(0, 140)}`;
      return {
        engine: params.engine,
        provider: 'serpapi',
        formattedQuery,
        items: [],
        callsMade: 1,
        isQuotaOrFailoverError: isProviderQuotaOrFailoverError(res.status, errBody),
        error: errMsg,
      };
    }

    const data = (await res.json()) as Record<string, unknown>;
    if (typeof data.error === 'string' && data.error) {
      return {
        engine: params.engine,
        provider: 'serpapi',
        formattedQuery,
        items: [],
        callsMade: 1,
        isQuotaOrFailoverError: isProviderQuotaOrFailoverError(res.status, data.error),
        error: `SerpApi ${params.engine}: ${data.error}`,
      };
    }

    if (params.engine === 'google_videos') {
      return {
        engine: params.engine,
        provider: 'serpapi',
        formattedQuery,
        items: parseGoogleVideosSerpResponse(data, formattedQuery, params.excludeEncyclopedia),
        callsMade: 1,
      };
    }
    if (params.engine === 'google') {
      return {
        engine: params.engine,
        provider: 'serpapi',
        formattedQuery,
        items: parseGoogleWebSerpResponse(data, formattedQuery, params.excludeEncyclopedia),
        callsMade: 1,
      };
    }
    return {
      engine: params.engine,
      provider: 'serpapi',
      formattedQuery,
      items: parseYandexWebSerpResponse(data, formattedQuery, params.excludeEncyclopedia),
      callsMade: 1,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : `SerpApi ${params.engine} network error`;
    return {
      engine: params.engine,
      provider: 'serpapi',
      formattedQuery,
      items: [],
      callsMade: 1,
      isQuotaOrFailoverError: true,
      error: msg,
    };
  }
}

/**
 * Executes a single Serper.dev query against `google_videos` (serperVideoSearch) or `google` (serperWebSearch).
 */
export async function querySingleSerperTextEngine(params: {
  engine: 'google_videos' | 'google';
  query: string;
  serperApiKey: string;
  safeSearchOff: boolean;
  excludeEncyclopedia: boolean;
  fetchImpl?: typeof fetch;
}): Promise<{
  engine: 'google_videos' | 'google';
  provider: 'serper';
  formattedQuery: string;
  items: DescriptionSerpSearchResultItem[];
  callsMade: number;
  isQuotaOrFailoverError?: boolean;
  error?: string;
}> {
  const formattedQuery = sanitizeSerperQuery(params.query);

  const cleanSerperKey = (params.serperApiKey || '').trim();
  if (!cleanSerperKey) {
    return {
      engine: params.engine,
      provider: 'serper',
      formattedQuery,
      items: [],
      callsMade: 0,
      isQuotaOrFailoverError: true,
      error: 'SERPER_API_KEY is not configured.',
    };
  }

  try {
    if (params.engine === 'google_videos') {
      const videos = await serperVideoSearch(formattedQuery, 20, {
        apiKey: cleanSerperKey,
        safeSearchOff: params.safeSearchOff,
        fetchImpl: params.fetchImpl,
      });

      const items: DescriptionSerpSearchResultItem[] = [];
      for (let i = 0; i < videos.length; i++) {
        const vid = videos[i];
        if (!vid.link) continue;
        const domain = extractDomain(vid.link);
        if (
          params.excludeEncyclopedia &&
          (isEncyclopediaOrBioUrl(vid.link) || isEncyclopediaOrBioUrl(domain))
        ) {
          continue;
        }

        const platform = resolveFriendlyPlatformName(vid.link, vid.source);
        const highResThumb = upgradeResultImageToHighRes({
          link: vid.link,
          primaryImage: vid.imageUrl || vid.sourceImageUrl,
          secondaryThumbnail: vid.thumbnailUrl,
          targetWidth: 2048,
          quality: 'high',
        });
        const proxyImageUrl =
          vid.proxyImageUrl ||
          buildHighResProxyImageUrl({
            imageUrl: highResThumb || vid.imageUrl || vid.thumbnailUrl,
            sourceUrl: vid.link,
            width: 2048,
            quality: 'high',
          });

        items.push({
          id: `gv_serper_${i + 1}_${normalizeUrlForDedup(vid.link).slice(0, 32)}`,
          position: vid.position || i + 1,
          title: vid.title || domain,
          url: vid.link,
          normalizedUrl: normalizeUrlForDedup(vid.link),
          domain,
          platform,
          engine: 'google_videos',
          provider: 'serper',
          isVideo: true,
          thumbnail: highResThumb || undefined,
          imageUrl: highResThumb || vid.imageUrl || undefined,
          previewImageUrl: highResThumb || vid.sourceImageUrl || vid.thumbnailUrl || undefined,
          proxyImageUrl: proxyImageUrl || undefined,
          thumbnailQuality: classifyThumbnailQualityTier(highResThumb),
          duration: vid.duration,
          publishedDate: vid.date,
          channelOrAuthor: vid.channel || vid.source,
          snippet: vid.snippet || `Video match on ${domain}`,
          queryExecuted: formattedQuery,
        });
      }

      return {
        engine: 'google_videos',
        provider: 'serper',
        formattedQuery,
        items,
        callsMade: 1,
      };
    }

    // params.engine === 'google'
    const webResults = await serperWebSearch(formattedQuery, 20, {
      apiKey: cleanSerperKey,
      safeSearchOff: params.safeSearchOff,
      fetchImpl: params.fetchImpl,
    });

    const items: DescriptionSerpSearchResultItem[] = [];
    for (let i = 0; i < webResults.length; i++) {
      const item = webResults[i];
      if (!item.link) continue;
      const domain = extractDomain(item.link);
      if (
        params.excludeEncyclopedia &&
        (isEncyclopediaOrBioUrl(item.link) || isEncyclopediaOrBioUrl(domain))
      ) {
        continue;
      }
      const isVideoDomain =
        domain.includes('youtube.com') ||
        domain.includes('youtu.be') ||
        domain.includes('tiktok.com') ||
        domain.includes('vimeo.com') ||
        domain.includes('dailymotion.com') ||
        domain.includes('twitch.tv') ||
        item.link.includes('/watch') ||
        item.link.includes('/video');
      const highResThumb = upgradeResultImageToHighRes({
        link: item.link,
        primaryImage: item.imageUrl || item.sourceImageUrl,
        secondaryThumbnail: item.thumbnailUrl,
        targetWidth: 2048,
        quality: 'high',
      });
      const proxyImageUrl =
        item.proxyImageUrl ||
        buildHighResProxyImageUrl({
          imageUrl: highResThumb || item.imageUrl || item.thumbnailUrl,
          sourceUrl: item.link,
          width: 2048,
          quality: 'high',
        });

      items.push({
        id: `gw_serper_${i + 1}_${normalizeUrlForDedup(item.link).slice(0, 32)}`,
        position: item.position || i + 1,
        title: item.title || domain,
        url: item.link,
        normalizedUrl: normalizeUrlForDedup(item.link),
        domain,
        platform: resolveFriendlyPlatformName(item.link, item.source),
        engine: 'google',
        provider: 'serper',
        isVideo: isVideoDomain,
        thumbnail: highResThumb || undefined,
        imageUrl: highResThumb || item.imageUrl || undefined,
        previewImageUrl: highResThumb || item.sourceImageUrl || item.thumbnailUrl || undefined,
        proxyImageUrl: proxyImageUrl || undefined,
        thumbnailQuality: classifyThumbnailQualityTier(highResThumb),
        publishedDate: item.date,
        channelOrAuthor: item.source,
        snippet: item.snippet || `Web match on ${domain}`,
        queryExecuted: formattedQuery,
      });
    }

    return {
      engine: 'google',
      provider: 'serper',
      formattedQuery,
      items,
      callsMade: 1,
    };
  } catch (err: unknown) {
    const isFailover =
      err instanceof SerperProviderError
        ? err.isQuotaOrAuthError
        : isProviderQuotaOrFailoverError(
            undefined,
            err instanceof Error ? err.message : String(err)
          );
    const msg =
      err instanceof Error ? err.message : `Serper ${params.engine} network error`;
    return {
      engine: params.engine,
      provider: 'serper',
      formattedQuery,
      items: [],
      callsMade: 1,
      isQuotaOrFailoverError: isFailover,
      error: `Serper ${params.engine}: ${msg}`,
    };
  }
}

/**
 * Routes a single text engine query (`google_videos`, `google`, or `yandex`) according to `providerMode`:
 * - `auto` (default): Uses Serper.dev first for Description Search (`google_videos` / `google`) to preserve
 *   SerpApi's 250/mo quota, auto-falling over to SerpApi if Serper key is missing or hits a 429/quota error;
 *   uses SerpApi whenever `yandex` is enabled.
 * - `serper`: Forces Serper.dev for `google_videos` and `google` (and if `yandex` is queried in `serper` mode
 *   without a SerpApi key, runs `serperWebSearch` so results are still returned).
 * - `serpapi`: Forces SerpApi only.
 */
async function executeRoutedTextEngineTask(params: {
  engine: 'google_videos' | 'google' | 'yandex';
  query: string;
  apiKey: string;
  serperApiKey: string;
  providerMode: SearchProviderMode;
  safeSearchOff: boolean;
  excludeEncyclopedia: boolean;
  fetchImpl?: typeof fetch;
}): Promise<{
  engine: 'google_videos' | 'google' | 'yandex';
  providersUsed: Array<'serper' | 'serpapi'>;
  formattedQuery: string;
  items: DescriptionSerpSearchResultItem[];
  callsMade: number;
  error?: string;
}> {
  const cleanSerpKey = (params.apiKey || '').trim();
  const cleanSerperKey = (params.serperApiKey || '').trim();

  // Yandex Web uses SerpApi (unless providerMode === 'serper' or cleanSerpKey is missing and cleanSerperKey is present)
  if (params.engine === 'yandex') {
    if (params.providerMode !== 'serper' && cleanSerpKey) {
      const yandexRes = await querySingleSerpApiTextEngine({
        engine: 'yandex',
        query: params.query,
        apiKey: cleanSerpKey,
        safeSearchOff: params.safeSearchOff,
        excludeEncyclopedia: params.excludeEncyclopedia,
        fetchImpl: params.fetchImpl,
      });
      return {
        engine: 'yandex',
        providersUsed: yandexRes.callsMade > 0 ? ['serpapi'] : [],
        formattedQuery: yandexRes.formattedQuery,
        items: yandexRes.items,
        callsMade: yandexRes.callsMade,
        error: yandexRes.error,
      };
    }

    // If providerMode === 'serper' or only Serper key is available when engineMode === 'all' / 'yandex'
    if (cleanSerperKey && params.providerMode === 'serper') {
      const serperFallback = await querySingleSerperTextEngine({
        engine: 'google',
        query: params.query,
        serperApiKey: cleanSerperKey,
        safeSearchOff: params.safeSearchOff,
        excludeEncyclopedia: params.excludeEncyclopedia,
        fetchImpl: params.fetchImpl,
      });
      return {
        engine: 'yandex',
        providersUsed: serperFallback.callsMade > 0 ? ['serper'] : [],
        formattedQuery: serperFallback.formattedQuery,
        items: serperFallback.items.map((it) => ({ ...it, engine: 'yandex' })),
        callsMade: serperFallback.callsMade,
        error: serperFallback.error,
      };
    }

    return {
      engine: 'yandex',
      providersUsed: [],
      formattedQuery: params.query,
      items: [],
      callsMade: 0,
      error: 'SERPAPI_KEY is required for Yandex Web Search.',
    };
  }

  // Engine is 'google_videos' or 'google'
  if (params.providerMode === 'serper') {
    const serperRes = await querySingleSerperTextEngine({
      engine: params.engine,
      query: params.query,
      serperApiKey: cleanSerperKey,
      safeSearchOff: params.safeSearchOff,
      excludeEncyclopedia: params.excludeEncyclopedia,
      fetchImpl: params.fetchImpl,
    });
    return {
      engine: params.engine,
      providersUsed: serperRes.callsMade > 0 ? ['serper'] : [],
      formattedQuery: serperRes.formattedQuery,
      items: serperRes.items,
      callsMade: serperRes.callsMade,
      error: serperRes.error,
    };
  }

  if (params.providerMode === 'serpapi') {
    const serpRes = await querySingleSerpApiTextEngine({
      engine: params.engine,
      query: params.query,
      apiKey: cleanSerpKey,
      safeSearchOff: params.safeSearchOff,
      excludeEncyclopedia: params.excludeEncyclopedia,
      fetchImpl: params.fetchImpl,
    });
    return {
      engine: params.engine,
      providersUsed: serpRes.callsMade > 0 ? ['serpapi'] : [],
      formattedQuery: serpRes.formattedQuery,
      items: serpRes.items,
      callsMade: serpRes.callsMade,
      error: serpRes.error,
    };
  }

  // providerMode === 'auto' (Default):
  // Uses Serper.dev first for Description Search (google_videos / google) to preserve SerpApi's 250/mo quota,
  // auto-falling over to SerpApi if Serper key is missing or hits a 429/quota error!
  if (cleanSerperKey) {
    const serperRes = await querySingleSerperTextEngine({
      engine: params.engine,
      query: params.query,
      serperApiKey: cleanSerperKey,
      safeSearchOff: params.safeSearchOff,
      excludeEncyclopedia: params.excludeEncyclopedia,
      fetchImpl: params.fetchImpl,
    });

    if (!serperRes.error) {
      return {
        engine: params.engine,
        providersUsed: serperRes.callsMade > 0 ? ['serper'] : [],
        formattedQuery: serperRes.formattedQuery,
        items: serperRes.items,
        callsMade: serperRes.callsMade,
      };
    }

    // Automatic failover to SerpApi if cleanSerpKey is configured and Serper failed / hit quota
    if (cleanSerpKey && (serperRes.isQuotaOrFailoverError || serperRes.items.length === 0)) {
      const serpFallback = await querySingleSerpApiTextEngine({
        engine: params.engine,
        query: params.query,
        apiKey: cleanSerpKey,
        safeSearchOff: params.safeSearchOff,
        excludeEncyclopedia: params.excludeEncyclopedia,
        fetchImpl: params.fetchImpl,
      });

      const used: Array<'serper' | 'serpapi'> = [];
      if (!serperRes.error && serperRes.callsMade > 0) used.push('serper');
      if (serpFallback.callsMade > 0) used.push('serpapi');
      if (used.length === 0 && serperRes.callsMade > 0) used.push('serper');

      return {
        engine: params.engine,
        providersUsed: used,
        formattedQuery: serpFallback.formattedQuery,
        items: serpFallback.items,
        callsMade: serperRes.callsMade + serpFallback.callsMade,
        error: serpFallback.error
          ? `${serperRes.error} | Failover: ${serpFallback.error}`
          : undefined,
      };
    }

    return {
      engine: params.engine,
      providersUsed: serperRes.callsMade > 0 ? ['serper'] : [],
      formattedQuery: serperRes.formattedQuery,
      items: serperRes.items,
      callsMade: serperRes.callsMade,
      error: serperRes.error,
    };
  }

  // If Serper key is not configured in 'auto' mode, use SerpApi (and if SerpApi fails and Serper key exists, we already handled above)
  const serpRes = await querySingleSerpApiTextEngine({
    engine: params.engine,
    query: params.query,
    apiKey: cleanSerpKey,
    safeSearchOff: params.safeSearchOff,
    excludeEncyclopedia: params.excludeEncyclopedia,
    fetchImpl: params.fetchImpl,
  });

  return {
    engine: params.engine,
    providersUsed: serpRes.callsMade > 0 ? ['serpapi'] : [],
    formattedQuery: serpRes.formattedQuery,
    items: serpRes.items,
    callsMade: serpRes.callsMade,
    error: serpRes.error,
  };
}

/**
 * Executes the full Multi-Engine Description Search against Serper.dev and/or SerpApi (`google_videos`, `google`, `yandex`, or `all`).
 */
export async function executeMultiEngineDescriptionSerpSearch(params: {
  description: string;
  subjectCategory?: DescriptionSubjectCategory;
  eraOrYearHint?: string;
  quoteOrDialogueHint?: string;
  visualDetailsHint?: string;
  engineMode?: DescriptionSearchEngineMode;
  engine?: DescriptionSearchEngineMode;
  safeSearchOff?: boolean;
  excludeEncyclopedia?: boolean;
  smartQueryMode?: boolean;
  apiKey?: string;
  serpApiKey?: string;
  serperApiKey?: string;
  providerMode?: SearchProviderMode;
  aiClient?: GoogleGenAI | null;
  fetchImpl?: typeof fetch;
}): Promise<{
  results: DescriptionSerpSearchResultItem[];
  serpapiStatus: DescriptionSerpApiStatusTelemetry;
  candidateEntities: DescriptionCandidateEntity[];
  report: GeminiDetectiveReport;
  matches: AggregatedLensMatch[];
}> {
  const engineMode: DescriptionSearchEngineMode =
    params.engineMode || params.engine || 'google_videos';
  const safeSearchOff = Boolean(params.safeSearchOff);
  const excludeEncyclopedia = params.excludeEncyclopedia !== false; // ON by default
  const smartQueryEnabled = params.smartQueryMode !== false;
  const cleanSerpKey = (params.apiKey || params.serpApiKey || '').trim();
  const cleanSerperKey = (params.serperApiKey || '').trim();
  const providerMode: SearchProviderMode = params.providerMode || 'auto';

  const enginesToRun: Array<'google_videos' | 'google' | 'yandex'> =
    engineMode === 'all'
      ? cleanSerpKey || providerMode === 'serper'
        ? ['google_videos', 'google', 'yandex']
        : ['google_videos', 'google']
      : [engineMode];

  // 1. Determine 1-2 crisp search queries (using Gemini ONLY to rewrite if > 6 words and smartQueryEnabled)
  const queryPlan = smartQueryEnabled
    ? await rewriteLongDescriptionIntoCrispQueries({
        description: params.description,
        subjectCategory: params.subjectCategory,
        eraOrYearHint: params.eraOrYearHint,
        quoteOrDialogueHint: params.quoteOrDialogueHint,
        visualDetailsHint: params.visualDetailsHint,
        aiClient: params.aiClient,
      })
    : {
        queries: buildBaselineSearchQueries(params),
        smartQueryUsed: false,
      };

  // When engineMode === 'all', execute the primary query across all selected engines in parallel
  // When a single engine is selected, execute up to 2 crisp queries in parallel against that engine (1-2 calls)
  const queryTasks: Array<{
    engine: 'google_videos' | 'google' | 'yandex';
    query: string;
  }> = [];

  if (engineMode === 'all') {
    const primaryQ = queryPlan.queries[0] || params.description.trim();
    for (const eng of enginesToRun) {
      queryTasks.push({ engine: eng, query: primaryQ });
    }
  } else {
    for (const q of queryPlan.queries.slice(0, 2)) {
      queryTasks.push({ engine: engineMode, query: q });
    }
  }

  const outcomes = await Promise.all(
    queryTasks.map((task) =>
      executeRoutedTextEngineTask({
        engine: task.engine,
        query: task.query,
        apiKey: cleanSerpKey,
        serperApiKey: cleanSerperKey,
        providerMode,
        safeSearchOff,
        excludeEncyclopedia,
        fetchImpl: params.fetchImpl,
      })
    )
  );

  let googleVideosCount = 0;
  let googleWebCount = 0;
  let yandexWebCount = 0;
  let totalCallsMade = 0;
  const providersUsedSet = new Set<'serper' | 'serpapi'>();
  const errors: string[] = [];
  const rawCollected: DescriptionSerpSearchResultItem[] = [];
  const executedQueries: string[] = [];

  for (const outcome of outcomes) {
    totalCallsMade += outcome.callsMade;
    for (const p of outcome.providersUsed) {
      providersUsedSet.add(p);
    }
    if (outcome.formattedQuery && !executedQueries.includes(outcome.formattedQuery)) {
      executedQueries.push(outcome.formattedQuery);
    }
    if (outcome.error) {
      errors.push(outcome.error);
    }
    if (outcome.engine === 'google_videos') {
      googleVideosCount += outcome.items.length;
    } else if (outcome.engine === 'google') {
      googleWebCount += outcome.items.length;
    } else if (outcome.engine === 'yandex') {
      yandexWebCount += outcome.items.length;
    }
    rawCollected.push(...outcome.items);
  }

  const mergedResults = mergeAndDeduplicateDescriptionResults(rawCollected, excludeEncyclopedia);

  // Enrich top results whose SERP thumbnail is missing or a tiny 116x65 encrypted-tbn / data: thumbnail
  // with full-resolution >=1080p og:image / twitter:image / oEmbed HD preview images
  if (!params.fetchImpl && mergedResults.length > 0) {
    await Promise.all(
      mergedResults.slice(0, 12).map(async (item) => {
        const currentBest = item.imageUrl || item.previewImageUrl || item.thumbnail;
        if (isLowResSerpThumbnail(currentBest)) {
          const hdImg = await resolveHighResPreviewImageFromSourcePage(
            item.url,
            currentBest
          );
          if (hdImg) {
            const scaledHd = upgradeResultImageToHighRes({
              link: item.url,
              primaryImage: hdImg,
              targetWidth: 2048,
              quality: 'high',
            });
            item.thumbnail = scaledHd || hdImg;
            item.imageUrl = scaledHd || hdImg;
            item.previewImageUrl = scaledHd || hdImg;
            item.proxyImageUrl = buildHighResProxyImageUrl({
              imageUrl: scaledHd || hdImg,
              sourceUrl: item.url,
              width: 2048,
              quality: 'high',
            });
            item.thumbnailQuality = classifyThumbnailQualityTier(scaledHd || hdImg);
          }
        }
      })
    );
  }

  let providerUsed: SearchProviderUsed =
    providerMode === 'serper'
      ? 'serper'
      : providerMode === 'serpapi'
        ? 'serpapi'
        : cleanSerperKey
          ? 'serper'
          : 'serpapi';

  if (providersUsedSet.has('serper') && providersUsedSet.has('serpapi')) {
    providerUsed = 'hybrid';
  } else if (providersUsedSet.has('serper')) {
    providerUsed = 'serper';
  } else if (providersUsedSet.has('serpapi')) {
    providerUsed = 'serpapi';
  }

  const serpapiStatus: DescriptionSerpApiStatusTelemetry = {
    configured: Boolean(cleanSerpKey || cleanSerperKey),
    serperConfigured: Boolean(cleanSerperKey),
    called: totalCallsMade > 0,
    providerMode,
    providerUsed,
    engine: engineMode,
    enginesExecuted: enginesToRun,
    callsMade: totalCallsMade,
    totalResults: mergedResults.length,
    googleVideosCount,
    googleWebCount,
    yandexWebCount,
    safeSearchOff,
    excludeEncyclopedia,
    smartQueryUsed: queryPlan.smartQueryUsed,
    executedQueries,
    ...(errors.length > 0 ? { error: errors[0] } : {}),
  };

  // Build compatibility candidateEntities, report, and matches directly from the real search results (never overwriting with Wikipedia bios)
  const topItem = mergedResults[0];
  const candidateEntities: DescriptionCandidateEntity[] = mergedResults
    .slice(0, 6)
    .map((item, idx) => {
      const bestImage = item.imageUrl || item.previewImageUrl || item.thumbnail;
      return {
        id: `serp_desc_cand_${idx + 1}`,
        name: item.title,
        entityType: item.isVideo ? `${item.platform} Video` : `${item.platform} Result`,
        creatorOrOrigin: item.channelOrAuthor || item.platform || item.domain,
        releaseYearOrEra: item.publishedDate || (item.duration ? `Duration ${item.duration}` : 'Live Web'),
        confidencePercent: Math.max(72, 98 - idx * 4),
        whyItMatches: item.snippet,
        matchingTraits: [
          item.platform,
          ...(item.duration ? [`Duration: ${item.duration}`] : []),
          ...(item.publishedDate ? [item.publishedDate] : []),
          `Engine: ${item.engine}`,
        ],
        primaryUrl: item.url,
        verificationQueries: [item.queryExecuted],
        thumbnailUrl: bestImage,
        referenceImageUrl: bestImage,
        imageGallery: bestImage ? [bestImage] : [],
        imageCaption: item.title,
      };
    });

  const groundedLinks: GroundedSourceLink[] = mergedResults.slice(0, 10).map((item) => ({
    title: item.title,
    uri: item.url,
    domain: item.domain,
  }));

  const providerLabel =
    providerUsed === 'serper'
      ? 'Serper.dev'
      : providerUsed === 'hybrid'
        ? 'Serper.dev + SerpApi Hybrid'
        : 'SerpApi';

  const report: GeminiDetectiveReport = {
    likelyTitle: topItem ? topItem.title : `Search: "${params.description.trim()}"`,
    likelyCreatorOrSource: topItem
      ? `${topItem.channelOrAuthor || topItem.platform} (${topItem.domain})`
      : `${providerLabel} Multi-Engine Search`,
    confidenceLevel: mergedResults.length > 0 ? 'High' : 'Exploratory',
    confidenceScore: mergedResults.length > 0 ? 96 : 60,
    executiveSummary:
      mergedResults.length > 0
        ? `${providerLabel} (${enginesToRun.join(' + ')}) returned ${mergedResults.length} direct video and web matches for ${executedQueries.map((q) => `"${q}"`).join(', ')}. Top match: "${topItem.title}" on ${topItem.platform}${topItem.duration ? ` (${topItem.duration})` : ''}.`
        : `No direct ${providerLabel} results returned for ${executedQueries.map((q) => `"${q}"`).join(', ')}. Try broadening your description or toggling search engines.`,
    visibleTextAndLogos: mergedResults
      .slice(0, 4)
      .map((r) => r.channelOrAuthor || r.platform)
      .filter(Boolean),
    spokenQuotesOrLyrics: params.quoteOrDialogueHint ? [params.quoteOrDialogueHint] : [],
    visualClues: {
      peopleOrCharacters: mergedResults
        .slice(0, 3)
        .map((r) => r.channelOrAuthor || r.platform)
        .filter(Boolean),
      locationsOrSettings: params.visualDetailsHint ? [params.visualDetailsHint] : [],
      mediaOrGameElements: enginesToRun.map((e) => e.toUpperCase()),
    },
    searchQueriesSuggested: executedQueries,
    groundedLinks,
    analyzedWithVideoAudio: false,
    searchMode: 'standard',
  };

  report.webIntelligence = buildEnrichedWebIntelligence(report);
  report.contentAutoTags = computeVideoContentAutoTags({
    geminiReport: report,
    videoFilename: report.likelyTitle,
  });

  const matches: AggregatedLensMatch[] = mergedResults.slice(0, 12).map((item, idx) => ({
    normalizedUrl: item.normalizedUrl,
    url: item.url,
    title: item.title,
    domain: item.domain,
    platform: classifyPlatform(item.url, item.platform),
    thumbnail:
      item.imageUrl ||
      item.previewImageUrl ||
      item.thumbnail ||
      '/sample/frames/doomsday_1.jpg',
    hits: Math.max(1, 3 - Math.floor(idx / 3)),
    totalFrames: 3,
    matchedTimestamps: [item.duration || '00:00.0'],
    matchedFrameIds: [`describe_${idx + 1}`],
    bestPosition: item.position || idx + 1,
    matchClassification: classifyMatchVariant(3, 3, item.title, item.url),
    publishedDate: item.publishedDate,
  }));

  return {
    results: mergedResults,
    serpapiStatus,
    candidateEntities,
    report,
    matches,
  };
}
