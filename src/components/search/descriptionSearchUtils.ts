import React from 'react';
import {
  User,
  Film,
  Box,
  Gamepad2,
  Flame,
  Layers,
  Compass,
  Globe,
  Video,
} from 'lucide-react';
import {
  AggregatedLensMatch,
  DescriptionCandidateEntity,
  DescriptionSubjectCategory,
  GeminiDetectiveReport,
} from '../../types/frametrace';
import {
  buildEnrichedWebIntelligence,
  computeVideoContentAutoTags,
} from '../../utils/frameMath';

export type DescriptionSearchEngineMode = 'google_videos' | 'google' | 'yandex' | 'all';
export type DescriptionProviderOption = 'auto' | 'searxng' | 'serper' | 'serpapi';
export type SearchDepthMode = 'standard' | 'deep';
export type SearchIntentCategory =
  | 'auto'
  | 'general'
  | 'anime'
  | 'movies_tv'
  | 'gaming'
  | 'music'
  | 'social'
  | 'unfiltered';

export interface SeenQueryHistoryEntry {
  round: number;
  urls: string[];
  updatedAt: number;
}

const SEEN_URLS_STORAGE_KEY = 'frametrace_seen_urls_by_query_v1';
const MAX_TRACKED_QUERIES = 25;
const MAX_URLS_PER_QUERY = 250;

export function buildSeenQueryKey(
  rawQuery: string,
  intentCat: SearchIntentCategory,
  subjectCat?: DescriptionSubjectCategory
): string {
  const normQ = String(rawQuery || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  const effCat =
    intentCat === 'auto' && subjectCat && subjectCat !== 'any'
      ? `auto:${subjectCat}`
      : intentCat;
  return `${normQ}::${effCat}`;
}

export function loadSeenUrlsByQueryFromStorage(): Record<string, SeenQueryHistoryEntry> {
  try {
    if (typeof window === 'undefined') return {};
    const raw = localStorage.getItem(SEEN_URLS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as Record<string, SeenQueryHistoryEntry>;
  } catch {
    return {};
  }
}

export function saveSeenUrlsByQueryToStorage(
  map: Record<string, SeenQueryHistoryEntry>
): Record<string, SeenQueryHistoryEntry> {
  try {
    const entries = Object.entries(map)
      .filter(([k, v]) => Boolean(k && v && Array.isArray(v.urls)))
      .sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0))
      .slice(0, MAX_TRACKED_QUERIES);
    const trimmed: Record<string, SeenQueryHistoryEntry> = {};
    for (const [k, v] of entries) {
      trimmed[k] = {
        round: Math.max(1, Number(v.round || 1)),
        urls: Array.from(new Set(v.urls)).slice(-MAX_URLS_PER_QUERY),
        updatedAt: v.updatedAt || Date.now(),
      };
    }
    if (typeof window !== 'undefined') {
      localStorage.setItem(SEEN_URLS_STORAGE_KEY, JSON.stringify(trimmed));
    }
    return trimmed;
  } catch {
    return map;
  }
}

export const INTENT_CATEGORY_OPTIONS: Array<{
  id: SearchIntentCategory;
  label: string;
  shortLabel: string;
}> = [
  { id: 'auto', label: '✨ Auto', shortLabel: 'Auto' },
  { id: 'anime', label: '🎌 Anime', shortLabel: 'Anime' },
  { id: 'movies_tv', label: '🎬 Movies/TV', shortLabel: 'Movies/TV' },
  { id: 'gaming', label: '🎮 Gaming', shortLabel: 'Gaming' },
  { id: 'music', label: '🎵 Music', shortLabel: 'Music' },
  { id: 'social', label: '📱 Social', shortLabel: 'Social' },
  { id: 'unfiltered', label: '🔓 Unfiltered (18+)', shortLabel: 'Unfiltered (18+)' },
];

export const DEFAULT_SEARXNG_INSTANCE_URL = 'https://my-searxng-w0oz.onrender.com';

export function formatResolvedCategoryDisplayLabel(cat?: string | null): string {
  switch (cat) {
    case 'anime':
      return 'Anime';
    case 'movies_tv':
      return 'Movies/TV';
    case 'gaming':
      return 'Gaming';
    case 'music':
      return 'Music';
    case 'social':
      return 'Social';
    case 'unfiltered':
      return 'Unfiltered (18+)';
    case 'general':
      return 'General';
    default:
      return '';
  }
}

export function getTargetPlatformsSubtitleForCategory(
  category?: string | null,
  statusTargetLabel?: string | null
): string {
  switch (category) {
    case 'unfiltered':
      return 'Adult Video Sites & Performer Databases (Pornhub, XVideos, xHamster, SpankBang, IAFD, FreeOnes, Boobpedia)';
    case 'anime':
      return 'YouTube, Crunchyroll, MyAnimeList, AniList, Reddit, TikTok, Bilibili';
    case 'movies_tv':
      return 'YouTube, Vimeo, TikTok, Reddit, Letterboxd, Rotten Tomatoes, Internet Archive';
    case 'gaming':
      return 'YouTube Gaming, Twitch, TikTok, Reddit, Steam, IGN';
    case 'music':
      return 'YouTube, Vimeo, TikTok, SoundCloud, Spotify, Bandcamp, Genius';
    case 'social':
      return 'TikTok, YouTube Shorts, Instagram, X / Twitter, Reddit, Twitch';
    case 'general':
      return statusTargetLabel || 'YouTube, Vimeo, TikTok, Reddit, Internet Archive, Web';
    default:
      return statusTargetLabel || 'YouTube, Vimeo, TikTok, Reddit, Internet Archive, Web';
  }
}

const CLIENT_SEARCH_ENGINE_TOKEN_REGEX =
  /^(?:google\s*cse|google[_\s]+videos?|google[_\s]+web|google|bing[_\s]+videos?|bing|brave[._\s]+videos?|brave|sepiasearch|sepia|peertube|searxng|duckduckgo|ddg|yandex[_\s]+web|yandex|serper(?:\.dev)?|serpapi|qwant|startpage|yahoo|mojeek)(?:\s+distribution)?$/i;

const CLIENT_RAW_TRACKING_PREFIX_REGEX =
  /^(?:go|www\d*|m|mobile|amp|http|https|com|org|net|tv|io|co|web|cdn|static)(?:\s+distribution|\s*\([^)]*\))?$/i;

const CLIENT_EMBEDDED_ENGINE_LABEL_REGEX =
  /\b(?:google\s*cse|google[_\s]+videos|bing[_\s]+videos|brave[._\s]+videos|sepiasearch|searxng|duckduckgo|yandex|serper(?:\.dev)?|serpapi)\b/i;

export function isClientSearchEngineName(rawVal?: string | null): boolean {
  const trimmed = String(rawVal || '').trim();
  if (!trimmed) return true;
  const cleaned = trimmed
    .replace(/\s+distribution$/i, '')
    .replace(/^indexed\s+via\s+/i, '')
    .trim();
  if (
    CLIENT_SEARCH_ENGINE_TOKEN_REGEX.test(cleaned) ||
    CLIENT_RAW_TRACKING_PREFIX_REGEX.test(cleaned) ||
    CLIENT_RAW_TRACKING_PREFIX_REGEX.test(trimmed)
  ) {
    return true;
  }
  const parts = cleaned
    .split(/[,/|]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (
    parts.length > 0 &&
    parts.every(
      (part) =>
        CLIENT_SEARCH_ENGINE_TOKEN_REGEX.test(part) ||
        CLIENT_RAW_TRACKING_PREFIX_REGEX.test(part) ||
        CLIENT_EMBEDDED_ENGINE_LABEL_REGEX.test(part)
    )
  ) {
    return true;
  }
  return CLIENT_EMBEDDED_ENGINE_LABEL_REGEX.test(cleaned);
}

export function stripClientSearchEngineNames(
  values: Array<string | undefined | null>
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const val of values) {
    const trimmed = String(val || '').trim();
    if (!trimmed || isClientSearchEngineName(trimmed)) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

export function detectClientPreviewCategory(
  rawQuery: string,
  subjectCat?: DescriptionSubjectCategory
): Exclude<SearchIntentCategory, 'auto'> | null {
  const q = rawQuery.trim();
  if (!q && (!subjectCat || subjectCat === 'any')) return null;
  if (
    /\b(adult\s+actress|pornstar|porn\s+star|adult\s+film|adult\s+video|adult\s+performer|adult\s+model|nsfw|18\+|xxx|hentai|rule\s*34|r34|gravure|uncensored|erotic|nude|topless|onlyfans|fansly|manyvids|brazzers|vixen|tushy|blacked|deeper\.com|naughty\s*america|reality\s*kings|bangbros|mofos|babes\.com|twistys|digital\s*playground|wicked\s*pictures|evil\s*angel|dorcel|jav\b|dmm\.co\.jp|fc2\s*ppv|iafd|boobpedia|babepedia|freeones|pornhub|xvideos|xnxx|spankbang|eporner|redgifs|xhamster|youporn|redtube|camgirl|chaturbate|stripchat)\b/i.test(
      q
    )
  ) {
    return 'unfiltered';
  }
  if (
    /\b(anime|manga|manhwa|manhua|ova|ona|amv|sakuga|vtuber|hololive|nijisanji|waifu|husbando|shonen|shounen|shojo|shoujo|seinen|isekai|mecha|studio\s+ghibli|mappa|ufotable|kyoani|kyoto\s+animation|bones\s+studio|wit\s+studio|a-1\s+pictures|cloverworks|trigger\s+studio|madhouse|toei|pierrot|sunrise\s+studio|crunchyroll|myanimelist|anilist|naruto|bleach|one\s+piece|dragon\s+ball|jujutsu\s+kaisen|demon\s+slayer|kimetsu|attack\s+on\s+titan|shingeki|chainsaw\s+man|evangelion|gundam|Cowboy\s+Bebop|Fullmetal\s+Alchemist|Hunter\s+x\s+Hunter|JoJo|Boku\s+no\s+Hero|My\s+Hero\s+Academia|Frieren|Solo\s+Leveling|Dandadan|Oshi\s+no\s+Ko|Spy\s+x\s+Family|Blue\s+Lock|Haikyuu|One\s+Punch\s+Man|Mob\s+Psycho|Cyberpunk\s+Edgerunners|Arcane|genshin|honkai|star\s+rail|zenless\s+zone\s+zero|blue\s+archive|azur\s+lane|arknights|fate\/|fgo|touhou|vocaloid|hatsune\s+miku)\b/i.test(
      q
    )
  ) {
    return 'anime';
  }
  if (
    /\b(gameplay|playthrough|walkthrough|speedrun|let'?s\s+play|boss\s+fight|boss\s+battle|esports|twitch\s+clip|streamer|vtuber\s+clip|killstreak|montage|pvp|raid\s+boss|world\s+record\s+run|any%|glitchless|tas\s+run|unreal\s+engine|unity\s+game|steam\s+game|ps5|xbox|nintendo\s+switch|elden\s+ring|dark\s+souls|bloodborne|sekiro|baldur'?s\s+gate|cyberpunk\s+2077|gta\s+v|gta\s+6|red\s+dead|minecraft|fortnite|valorant|league\s+of\s+legends|dota\s+2|counter-strike|cs2|csgo|apex\s+legends|overwatch|call\s+of\s+duty|warzone|halo|zelda|mario|pokemon|final\s+fantasy|resident\s+evil|silent\s+hill|monster\s+hunter|street\s+fighter|tekken|Smash\s+Bros|Helldivers|Palworld|Black\s+Myth\s+Wukong|Hollow\s+Knight|Hades\s+game|Stardew\s+Valley|Roblox|Terraria|Destiny\s+2|World\s+of\s+Warcraft)\b/i.test(
      q
    )
  ) {
    return 'gaming';
  }
  if (
    /\b(music\s+video|official\s+mv|official\s+audio|lyric\s+video|lyrics|live\s+performance|concert|acoustic\s+version|remix|dj\s+set|boiler\s+room|tiny\s+desk|soundtrack|ost\b|theme\s+song|opening\s+theme|ending\s+theme|rap\s+video|hip\s+hop|k-pop|kpop|j-pop|jpop|rock\s+band|guitar\s+solo|drum\s+cover|piano\s+cover|vocal\s+cover|spotify|soundcloud|bandcamp|billboard|vevo|album\s+track|feat\.|ft\.|orchestra|symphony)\b/i.test(
      q
    )
  ) {
    return 'music';
  }
  if (
    /\b(tiktok|reels|instagram\s+reel|yt\s+shorts|youtube\s+shorts|viral\s+clip|viral\s+video|meme\s+video|vine\s+clip|influencer|youtuber|vlogger|podcast\s+clip|interview\s+clip|street\s+interview|prank\s+video|reaction\s+clip|tiktoker|cosplay\s+clip|dance\s+trend|challenge\s+video|skit|pov\s+video|redditor|tweet\s+video|x\.com\s+video)\b/i.test(
      q
    )
  ) {
    return 'social';
  }
  if (
    /\b(movie|film\s+scene|tv\s+show|tv\s+series|television|episode|season\s+\d+|s\d+e\d+|trailer|teaser|deleted\s+scene|ending\s+scene|post-credits|mid-credits|cameo|monologue|docking\s+scene|car\s+chase|fight\s+scene|cinematography|director|actor|actress|hollywood|imax|a24|marvel|mcu|dc\s+studios|star\s+wars|interstellar|inception|oppenheimer|dune|blade\s+runner|matrix|godfather|pulp\s+fiction|breaking\s+bad|better\s+call\s+saul|game\s+of\s+thrones|house\s+of\s+the\s+dragon|stranger\s+things|the\s+boys|succession|severance|the\s+bear|sopranos|the\s+wire|true\s+detective|fargo|black\s+mirror|squid\s+game|wednesday|mandalorian|andor|avengers|doomsday|doctor\s+doom|robert\s+downey|christopher\s+nolan|tarantino|scorsese|kubrick|spielberg|villeneuve|fincher|hbo|netflix|apple\s+tv|disney\+|prime\s+video|criterion|letterboxd|back\s+to\s+the\s+future|delorean)\b/i.test(
      q
    )
  ) {
    return 'movies_tv';
  }
  if (subjectCat === 'anime_gaming') return 'anime';
  if (subjectCat === 'movie_tv_scene') return 'movies_tv';
  if (subjectCat === 'viral_clip_meme') return 'social';
  return null;
}

export interface DescriptionSerpApiStatusTelemetry {
  configured: boolean;
  serperConfigured?: boolean;
  searxngConfigured?: boolean;
  searxngUrl?: string;
  providerMode?: DescriptionProviderOption;
  providerUsed?: 'searxng' | 'serper' | 'serpapi' | 'hybrid';
  matchedEngines?: string[];
  zeroCreditUsed?: boolean;
  searxngError?: string;
  called: boolean;
  engine: DescriptionSearchEngineMode;
  enginesExecuted: Array<'google_videos' | 'google' | 'yandex'>;
  callsMade: number;
  totalResults: number;
  googleVideosCount: number;
  googleWebCount: number;
  yandexWebCount: number;
  safeSearchOff: boolean;
  autoSafeSearchOff?: boolean;
  intentDetected?: string;
  intentLabel?: string;
  resolvedCategory?: Exclude<SearchIntentCategory, 'auto'>;
  intentReason?: string;
  categoryRequested?: SearchIntentCategory;
  smartQueryBoostUsed?: boolean;
  searchBothCategoriesUsed?: boolean;
  targetPlatformsLabel?: string;
  irrelevantFilteredCount?: number;
  excludeEncyclopedia: boolean;
  smartQueryRewritten: boolean;
  executedQueries: string[];
  searchDepth?: SearchDepthMode;
  searchRound?: number;
  anglesSearched?: number;
  pagesSearched?: number[];
  timeRangeUsed?: string;
  freshResultsCount?: number;
  previouslySeenHiddenCount?: number;
  exhaustedFreshResults?: boolean;
  exhaustedFreshMessage?: string;
  yandexSkippedInSearxngOnlyMode?: boolean;
  yandexSkipNote?: string;
  fallbackUsed?: boolean;
  error?: string;
}

export function extractClientYouTubeId(rawUrl?: string): string | null {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return null;

  const ytImgMatch = trimmed.match(
    /(?:i\d*\.|img\.)?ytimg\.com\/vi(?:_webp)?\/([A-Za-z0-9_-]{6,})\//i
  );
  if (ytImgMatch?.[1]) return ytImgMatch[1];

  try {
    const parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    const host = parsed.hostname.toLowerCase().replace(/^(www|m|mobile)\./, '');
    if (host === 'google.com' || host.endsWith('.google.com')) {
      const inner =
        parsed.searchParams.get('q') ||
        parsed.searchParams.get('url') ||
        parsed.searchParams.get('imgrefurl');
      if (inner && inner.startsWith('http')) {
        const innerId = extractClientYouTubeId(inner);
        if (innerId) return innerId;
      }
    }
    if (host === 'youtu.be') {
      const seg = parsed.pathname.split('/').filter(Boolean)[0];
      if (seg && /^[A-Za-z0-9_-]{6,}$/.test(seg)) return seg;
    } else if (host.endsWith('youtube.com') || host === 'youtube-nocookie.com') {
      const v = parsed.searchParams.get('v');
      if (v && /^[A-Za-z0-9_-]{6,}$/.test(v)) return v;
      const parts = parsed.pathname.split('/').filter(Boolean);
      const pIdx = parts.findIndex((p) =>
        ['shorts', 'embed', 'live', 'v'].includes(p.toLowerCase())
      );
      if (pIdx !== -1 && parts[pIdx + 1] && /^[A-Za-z0-9_-]{6,}$/.test(parts[pIdx + 1])) {
        return parts[pIdx + 1];
      }
    }
  } catch {
    // ignore invalid URL
  }
  return null;
}

export function resolveEmbeddableHdVideoUrl(
  pageUrl?: string,
  rawImageUrl?: string
): string | null {
  const ytId = extractClientYouTubeId(pageUrl) || extractClientYouTubeId(rawImageUrl);
  if (ytId) {
    return `https://www.youtube.com/embed/${ytId}?autoplay=1&vq=hd1080&rel=0&modestbranding=1`;
  }

  const page = String(pageUrl || '').trim();
  const vimeoMatch = page.match(/vimeo\.com\/(?:video\/)?(\d{5,})/i);
  if (vimeoMatch?.[1]) {
    return `https://player.vimeo.com/video/${vimeoMatch[1]}?autoplay=1&quality=1080p`;
  }

  return null;
}

function decodeBase64Utf8Client(paddedBase64: string): string {
  if (typeof atob === 'function') {
    const binary = atob(paddedBase64);
    if (typeof TextDecoder !== 'undefined') {
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      return new TextDecoder('utf-8').decode(bytes);
    }
    return binary;
  }
  return Buffer.from(paddedBase64, 'base64').toString('utf8');
}

function unwrapSingleClientRedirectHop(trimmed: string): string {
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    const host = parsed.hostname.toLowerCase().replace(/^(www\d*|m|mobile)\./, '');
    const pathLower = parsed.pathname.toLowerCase().replace(/\/+$/, '') || '/';

    if (
      (host === 'bing.com' || host.endsWith('.bing.com')) &&
      (pathLower.startsWith('/ck/a') ||
        pathLower.startsWith('/aclick') ||
        parsed.searchParams.has('u'))
    ) {
      const rawU = (parsed.searchParams.get('u') || '').trim();
      if (rawU) {
        const maybeDecodedU = /^https?%3A%2F%2F/i.test(rawU)
          ? decodeURIComponent(rawU).trim()
          : rawU;
        if (/^https?:\/\//i.test(maybeDecodedU)) {
          return maybeDecodedU;
        }
        const rawToken = maybeDecodedU.startsWith('a1')
          ? maybeDecodedU.slice(2)
          : /^a[0-9a-z](?=aHR0c)/i.test(maybeDecodedU)
            ? maybeDecodedU.slice(2)
            : maybeDecodedU;
        const stdB64 = rawToken.replace(/-/g, '+').replace(/_/g, '/');
        const padded = stdB64.padEnd(stdB64.length + ((4 - (stdB64.length % 4)) % 4), '=');
        const cleanDecoded = decodeBase64Utf8Client(padded).trim();
        const finalDecoded = /^https?%3A%2F%2F/i.test(cleanDecoded)
          ? decodeURIComponent(cleanDecoded).trim()
          : cleanDecoded;
        if (/^https?:\/\//i.test(finalDecoded)) {
          return finalDecoded;
        }
      }
    }

    const isGoogleHost =
      host === 'google.com' ||
      host.endsWith('.google.com') ||
      /^(?:[a-z0-9-]+\.)?google\.[a-z]{2,3}(?:\.[a-z]{2})?$/i.test(host);
    if (
      isGoogleHost &&
      (pathLower === '/url' || pathLower === '/imgres' || pathLower === '/goto')
    ) {
      const rawTarget = (
        parsed.searchParams.get('q') ||
        parsed.searchParams.get('url') ||
        parsed.searchParams.get('imgrefurl') ||
        ''
      ).trim();
      const target = /^https?%3A%2F%2F/i.test(rawTarget)
        ? decodeURIComponent(rawTarget).trim()
        : rawTarget;
      if (/^https?:\/\//i.test(target)) {
        return target;
      }
    }

    if (
      (host === 'duckduckgo.com' || host.endsWith('.duckduckgo.com')) &&
      parsed.searchParams.has('uddg')
    ) {
      const rawUddg = (parsed.searchParams.get('uddg') || '').trim();
      const uddg = /^https?%3A%2F%2F/i.test(rawUddg)
        ? decodeURIComponent(rawUddg).trim()
        : rawUddg;
      if (/^https?:\/\//i.test(uddg)) {
        return uddg;
      }
    }
  } catch {
    // ignore URL parse failure
  }
  return trimmed;
}

export function unwrapClientSearchRedirectUrl(rawUrl?: string): string {
  let current = String(rawUrl || '').trim();
  if (!current) return '';
  for (let hop = 0; hop < 3; hop++) {
    const next = unwrapSingleClientRedirectHop(current);
    if (!next || next === current) break;
    current = next;
  }
  return current;
}

export function isClientPlaceholderOrLoginWallThumb(rawUrl?: string): boolean {
  const trimmed = String(rawUrl || '').trim();
  const lower = trimmed.toLowerCase();
  if (!lower) return true;
  if (lower.startsWith('data:image/')) {
    return trimmed.length < 160;
  }
  const isYoutubeVideoThumb =
    /(?:ytimg\.com|img\.youtube\.com)\/vi(?:_webp)?\/[^/]+\/(?:maxres|hq|sd|mq)default\.(?:jpg|webp|png)/i.test(
      lower
    );
  if (
    lower.includes('abs.twimg.com/') ||
    lower.includes('pbs.twimg.com/profile_images/default_profile') ||
    lower.includes('default_profile_images') ||
    lower.includes('static.cdninstagram.com/rsrc.php') ||
    lower.includes('instagram.com/static/images/ico/') ||
    lower.includes('fbcdn.net/rsrc.php') ||
    lower.includes('redditstatic.com/new-icon') ||
    lower.includes('redditstatic.com/shreddit/') ||
    lower.includes('redditstatic.com/icon') ||
    lower.includes('see_whats_happening') ||
    lower.includes('see-whats-happening') ||
    lower.includes('login_wall') ||
    lower.includes('login-wall') ||
    lower.includes('auth_wall')
  ) {
    return true;
  }
  let pathAndQueryLower = lower;
  try {
    const parsedImg = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    pathAndQueryLower = `${parsedImg.pathname}${parsedImg.search}`.toLowerCase();
  } catch {
    pathAndQueryLower = lower.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/?#]+/i, '');
  }

  if (
    !isYoutubeVideoThumb &&
    (/(?:default|blank|placeholder|silhouette|no[-_]?avatar|default[-_]?avatar|avatar[-_]?default|blank[-_]?avatar|generic[-_]?avatar|user[-_]?avatar|profile[-_]?avatar|empty[-_]?avatar|missing[-_]?avatar|no[-_]?img|no[-_]?pic|no[-_]?picture|no[-_]?photo|no[-_]?image|no[-_]?thumb|no[-_]?poster|missing|anonymous|generic[-_]?profile|spacer\.gif|pixel\.gif|1x1\.|logo|banner|sprite|favicon|apple-touch-icon)/i.test(
      pathAndQueryLower
    ) ||
      /(?:^|[/_.-])avatars?(?:[/_.-](?:default|blank|empty|none|null|missing|placeholder|male|female|user|member|person|model|performer|silhouette|icon|thumb|sm|md|lg|\d{1,3}))?(?:\.(?:png|jpe?g|gif|svg|webp|avif)|\/|$)/i.test(
        pathAndQueryLower
      ) ||
      /[?&]d=(?:mp|mm|blank|mystery|mysteryman|identicon|retro|robohash|wavatar)\b/i.test(
        pathAndQueryLower
      ))
  ) {
    return true;
  }
  if (
    /\/favicon(\.[a-z0-9]+)?(\?|$)/i.test(pathAndQueryLower) ||
    /\/apple-touch-icon/i.test(pathAndQueryLower) ||
    /\.ico(\?|$)/i.test(pathAndQueryLower) ||
    /[_-](16x16|24x24|32x32|48x48|64x64)(\.[a-z0-9]+)?(\?|$)/i.test(pathAndQueryLower)
  ) {
    return true;
  }
  return false;
}

function isClientLowResOrHotlinkProtectedThumb(rawUrl: string, pageUrl: string): boolean {
  const lower = rawUrl.toLowerCase();
  const pageLower = pageUrl.toLowerCase();
  if (!lower) return true;
  if (lower.startsWith('data:image/')) {
    return rawUrl.length < 16450;
  }
  if (
    lower.includes('encrypted-tbn') ||
    lower.includes('gstatic.com/images') ||
    /[?&](w|width|h|height)=(60|65|72|80|90|100|116|120)\b/i.test(lower)
  ) {
    return true;
  }
  if (
    /pornhub|xvideos|xhamster|spankbang|eporner|xnxx|redtube|youporn|iafd|freeones|boobpedia|babepedia|brazzers|vixen|onlyfans|manyvids|phncdn|xv-cdn|xhcdn|sb-cd|epncdn|twimg|cdninstagram|fbcdn|tiktokcdn|redd\.it/i.test(
      `${lower} ${pageLower}`
    )
  ) {
    return true;
  }
  return false;
}

export function buildDescribeHighResThumbnailChain(
  rawImageUrl?: string,
  pageUrl?: string,
  proxyImageUrl?: string
): string[] {
  const rawTrimmed = String(rawImageUrl || '').trim();
  const trimmed =
    /dailymotion\.com|dai\.ly/i.test(rawTrimmed) || isClientPlaceholderOrLoginWallThumb(rawTrimmed)
      ? ''
      : rawTrimmed;
  const isDataUri = trimmed.toLowerCase().startsWith('data:image/');
  const page = unwrapClientSearchRedirectUrl(pageUrl);
  const rawProxy = String(proxyImageUrl || '').trim();
  const effectiveProxy =
    rawProxy && !isClientPlaceholderOrLoginWallThumb(rawProxy) && !rawProxy.startsWith('/api/image-proxy?url=data:')
      ? rawProxy
      : page && page.startsWith('http') && !/dailymotion\.com|dai\.ly/i.test(page)
        ? `/api/image-proxy?${trimmed && !isDataUri ? `url=${encodeURIComponent(trimmed)}&` : ''}sourceUrl=${encodeURIComponent(page)}&width=2048&quality=high`
        : '';
  const candidates: string[] = [];

  const pushUnique = (u?: string) => {
    const clean = String(u || '').trim();
    if (
      clean &&
      !/dailymotion\.com|dai\.ly/i.test(clean) &&
      !isClientPlaceholderOrLoginWallThumb(clean) &&
      !candidates.includes(clean)
    ) {
      candidates.push(clean);
    }
  };

  // 1. Check YouTube video ID from either pageUrl or rawImageUrl
  const ytId = extractClientYouTubeId(page) || extractClientYouTubeId(trimmed);
  if (ytId) {
    pushUnique(`https://i.ytimg.com/vi/${ytId}/maxresdefault.jpg`);
    pushUnique(`https://i.ytimg.com/vi/${ytId}/hq720.jpg`);
    pushUnique(`https://i.ytimg.com/vi/${ytId}/sddefault.jpg`);
    pushUnique(`https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`);
    if (trimmed && !trimmed.includes('encrypted-tbn')) {
      pushUnique(trimmed);
    }
    if (effectiveProxy) pushUnique(effectiveProxy);
    return candidates;
  }

  if (!trimmed) {
    return candidates;
  }

  const isTinyEncryptedSerpThumb =
    trimmed.includes('encrypted-tbn') ||
    trimmed.includes('gstatic.com/images') ||
    /[?&](w|width|h|height)=(60|65|72|80|90|100|116|120)\b/i.test(trimmed);

  // 2. Vimeo CDN 1080p upgrade
  if (trimmed.includes('i.vimeocdn.com/video/')) {
    pushUnique(
      trimmed
        .replace(/_\d+x\d+(\.(?:jpg|webp|png))/i, '_1920x1080$1')
        .replace(/_\d+(\.(?:jpg|webp|png))/i, '_1920$1')
    );
  }

  // 3. Google usercontent / ggpht / lh3 2048px upgrade
  if (
    /googleusercontent\.com\//i.test(trimmed) ||
    /ggpht\.com\//i.test(trimmed) ||
    /lh3\.google\.com\//i.test(trimmed) ||
    /bp\.blogspot\.com\//i.test(trimmed)
  ) {
    pushUnique(
      trimmed
        .replace(/=w\d+-h\d+[^&?\s]*/i, '=w2048')
        .replace(/=w\d+[^&?\s]*/i, '=w2048')
        .replace(/=s\d+(-c)?[^&?\s]*/i, '=s2048')
    );
  }

  // 4. Wikimedia Commons 2048px upgrade
  if (/upload\.wikimedia\.org\/wikipedia\/commons\/thumb\//i.test(trimmed)) {
    pushUnique(trimmed.replace(/\/\d+px-([^/]+)$/i, '/2048px-$1'));
  }

  // 5. Yandex CBIR thumbnail upgrade
  if (trimmed.includes('avatars.mds.yandex.net/get-images-cbir/')) {
    pushUnique(trimmed.replace(/&n=13\b/, '&n=33'));
  }

  if (!isTinyEncryptedSerpThumb) {
    pushUnique(trimmed);
  }

  if (isClientLowResOrHotlinkProtectedThumb(trimmed, page) && effectiveProxy) {
    pushUnique(effectiveProxy);
  }

  pushUnique(trimmed);
  return candidates;
}

const CLIENT_COMPOUND_PUBLIC_SUFFIXES = new Set([
  'co.uk',
  'org.uk',
  'ac.uk',
  'gov.uk',
  'co.jp',
  'ne.jp',
  'or.jp',
  'com.au',
  'net.au',
  'org.au',
  'com.br',
  'com.mx',
  'co.kr',
  'co.in',
  'co.nz',
  'co.za',
  'com.sg',
  'com.hk',
  'com.tw',
  'com.tr',
  'com.ar',
  'com.co',
]);

const CLIENT_PRESERVED_MULTI_LABEL_HOSTS = new Set(['danbooru.donmai.us']);

const CLIENT_INVALID_BARE_ROOT_LABELS = new Set([
  'go',
  'www',
  'www1',
  'www2',
  'www3',
  'm',
  'mobile',
  'amp',
  'http',
  'https',
  'com',
  'org',
  'net',
  'web',
]);

export function extractCleanClientHostname(urlOrDomain?: string): string {
  const unwrapped = unwrapClientSearchRedirectUrl(urlOrDomain);
  if (!unwrapped) return '';
  try {
    const withProto = /^[a-z][a-z0-9+.-]*:\/\//i.test(unwrapped)
      ? unwrapped
      : `https://${unwrapped}`;
    return new URL(withProto).hostname
      .toLowerCase()
      .replace(/^\.+|\.+$/g, '')
      .replace(/^www\./, '');
  } catch {
    return unwrapped
      .replace(/^[a-z][a-z0-9+.-]*:\/\//i, '')
      .split(/[/?#:\s]/)[0]
      .toLowerCase()
      .replace(/^\.+|\.+$/g, '')
      .replace(/^www\./, '');
  }
}

export function isClientStrictYouTubeUrl(urlOrDomain?: string): boolean {
  const hostname = extractCleanClientHostname(urlOrDomain);
  if (!hostname) return false;
  return (
    hostname === 'youtube.com' ||
    hostname.endsWith('.youtube.com') ||
    hostname === 'youtu.be'
  );
}

/**
 * Computes `displayDomain` by taking the real registrable root domain
 * (e.g. `eporner.com`, `spankbang.com`, `tiktok.com`, `themoviedb.org`),
 * stripping `go.` / `www.` prefixes and NEVER returning `"go"` or defaulting to `youtube.com`.
 */
export function computeDisplayDomain(
  urlOrDomain?: string,
  fallbackDomain?: string
): string {
  const extractFromSingleCandidate = (candidate?: string): string => {
    const raw = unwrapClientSearchRedirectUrl(candidate);
    if (!raw) return '';
    let host = extractCleanClientHostname(raw);
    if (!host || !host.includes('.')) return '';
    host = host.replace(/^(?:(?:www\d*|m|mobile|amp|go)\.)+/i, '');
    if (CLIENT_PRESERVED_MULTI_LABEL_HOSTS.has(host)) return host;
    const labels = host.split('.').filter(Boolean);
    if (labels.length < 2) return '';
    const tld = labels[labels.length - 1];
    if (!/^[a-z]{2,24}$|^xn--[a-z0-9]+$/i.test(tld)) return '';
    if (labels.length === 2) {
      if (CLIENT_INVALID_BARE_ROOT_LABELS.has(labels[0])) return '';
      return labels.join('.');
    }
    const lastTwo = `${labels[labels.length - 2]}.${labels[labels.length - 1]}`;
    if (CLIENT_COMPOUND_PUBLIC_SUFFIXES.has(lastTwo) && labels.length >= 3) {
      const rootLabel = labels[labels.length - 3];
      if (CLIENT_INVALID_BARE_ROOT_LABELS.has(rootLabel)) return '';
      return `${rootLabel}.${lastTwo}`;
    }
    if (CLIENT_INVALID_BARE_ROOT_LABELS.has(labels[labels.length - 2])) return '';
    return lastTwo;
  };

  const primary = extractFromSingleCandidate(urlOrDomain);
  const fallback = extractFromSingleCandidate(fallbackDomain);
  const isWrapper = (d: string) =>
    d === 'bing.com' || d === 'google.com' || d === 'duckduckgo.com';
  if (isWrapper(primary) && fallback && !isWrapper(fallback)) {
    return fallback;
  }
  return primary || fallback || '';
}

export function extractHostnameForFavicon(urlOrDomain?: string, fallbackDomain?: string): string {
  return computeDisplayDomain(urlOrDomain, fallbackDomain);
}

export function resolveCardPlatformBadge(
  urlOrDomain?: string,
  fallbackDomain?: string
): string {
  if (
    isClientStrictYouTubeUrl(urlOrDomain) ||
    (!urlOrDomain && isClientStrictYouTubeUrl(fallbackDomain))
  ) {
    return 'YouTube';
  }
  const displayDomain = computeDisplayDomain(urlOrDomain, fallbackDomain);
  return displayDomain || 'Web';
}

export function formatFriendlyDomainLabel(
  urlOrDomain?: string,
  rawPlatform?: string
): string {
  const cleanHost = extractCleanClientHostname(urlOrDomain);
  const hostname = computeDisplayDomain(urlOrDomain, rawPlatform);

  if (
    cleanHost === 'youtube.com' ||
    cleanHost.endsWith('.youtube.com') ||
    cleanHost === 'youtu.be' ||
    (!cleanHost && isClientStrictYouTubeUrl(rawPlatform))
  ) {
    return 'YouTube';
  }

  const matches = (target: string) => hostname === target || hostname.endsWith(`.${target}`);

  if (matches('x.com') || matches('twitter.com')) return 'X / Twitter';
  if (matches('xnxx.com')) return 'XNXX';
  if (matches('tnaflix.com')) return 'TNAFlix';
  if (matches('daftsex.com')) return 'DaftSex';
  if (matches('indexxx.com')) return 'Indexxx';
  if (matches('pornhub.com')) return 'Pornhub';
  if (matches('xvideos.com')) return 'XVideos';
  if (matches('xhamster.com')) return 'xHamster';
  if (matches('spankbang.com')) return 'SpankBang';
  if (matches('eporner.com')) return 'Eporner';
  if (matches('redgifs.com')) return 'RedGIFs';
  if (matches('youporn.com')) return 'YouPorn';
  if (matches('redtube.com')) return 'RedTube';
  if (matches('iafd.com')) return 'IAFD';
  if (matches('boobpedia.com')) return 'Boobpedia';
  if (matches('babepedia.com')) return 'Babepedia';
  if (matches('freeones.com')) return 'FreeOnes';
  if (matches('onlyfans.com')) return 'OnlyFans';
  if (matches('fansly.com')) return 'Fansly';
  if (matches('manyvids.com')) return 'ManyVids';
  if (matches('brazzers.com')) return 'Brazzers';
  if (matches('vixen.com')) return 'Vixen';
  if (matches('tiktok.com')) return 'TikTok';
  if (matches('instagram.com')) return 'Instagram';
  if (matches('reddit.com') || matches('redd.it')) return 'Reddit';
  if (matches('vimeo.com')) return 'Vimeo';
  if (matches('dailymotion.com')) return 'Dailymotion';
  if (matches('twitch.tv')) return 'Twitch';
  if (matches('bilibili.com')) return 'Bilibili';
  if (matches('nicovideo.jp')) return 'Niconico';
  if (matches('facebook.com') || matches('fb.watch')) return 'Facebook';
  if (matches('imdb.com')) return 'IMDb';
  if (matches('themoviedb.org')) return 'TMDB';
  if (matches('wikipedia.org') || matches('wikimedia.org')) return 'Wikipedia';
  if (matches('fandom.com')) return 'Fandom Wiki';
  if (matches('myanimelist.net')) return 'MyAnimeList';
  if (matches('anilist.co')) return 'AniList';
  if (matches('crunchyroll.com')) return 'Crunchyroll';
  if (matches('danbooru.donmai.us')) return 'Danbooru';
  if (matches('gelbooru.com')) return 'Gelbooru';
  if (matches('pixiv.net')) return 'Pixiv';
  if (matches('artstation.com')) return 'ArtStation';
  if (matches('deviantart.com')) return 'DeviantArt';
  if (matches('knowyourmeme.com')) return 'Know Your Meme';
  if (matches('letterboxd.com')) return 'Letterboxd';
  if (matches('rottentomatoes.com')) return 'Rotten Tomatoes';
  if (matches('soundcloud.com')) return 'SoundCloud';
  if (matches('spotify.com')) return 'Spotify';
  if (matches('bandcamp.com')) return 'Bandcamp';
  if (matches('genius.com')) return 'Genius';
  if (matches('steam.com') || matches('steampowered.com')) return 'Steam';
  if (matches('ign.com')) return 'IGN';
  if (matches('gamespot.com')) return 'GameSpot';
  if (matches('netflix.com')) return 'Netflix';
  if (matches('roblox.com')) return 'Roblox';
  if (matches('archive.org')) return 'Internet Archive';
  if (matches('github.com')) return 'GitHub';
  if (matches('medium.com')) return 'Medium';
  if (matches('pinterest.com')) return 'Pinterest';
  if (matches('tumblr.com')) return 'Tumblr';
  if (matches('linkedin.com')) return 'LinkedIn';
  if (matches('amazon.com')) return 'Amazon';
  if (matches('apple.com')) return 'Apple';
  if (matches('yandex.com') || matches('yandex.ru')) return 'Yandex';

  const cleanRaw = String(rawPlatform || '').trim();
  if (
    !hostname &&
    cleanRaw &&
    cleanRaw !== 'X / Twitter' &&
    !/^youtube$/i.test(cleanRaw) &&
    cleanRaw.toLowerCase() !== 'web' &&
    !cleanRaw.includes('.') &&
    !isClientSearchEngineName(cleanRaw)
  ) {
    return cleanRaw;
  }

  if (!hostname) return 'Web';

  let rootName = hostname;
  for (const compound of CLIENT_COMPOUND_PUBLIC_SUFFIXES) {
    if (rootName.endsWith(`.${compound}`)) {
      rootName = rootName.slice(0, -(compound.length + 1));
      break;
    }
  }
  if (rootName.includes('.')) {
    const parts = rootName.split('.').filter(Boolean);
    rootName = parts[0] || rootName;
  }

  const formattedRoot = rootName
    .split(/[-_]+/)
    .filter(Boolean)
    .map((word) =>
      word.length <= 3 && /^(?:tv|uk|us|ai|io|fx|hd|vr)$/i.test(word)
        ? word.toUpperCase()
        : word.charAt(0).toUpperCase() + word.slice(1)
    )
    .join(' ');

  return formattedRoot || 'Web';
}

export function resolveClientExactPlatformLabel(
  urlOrDomain?: string,
  rawPlatform?: string
): string {
  return formatFriendlyDomainLabel(urlOrDomain, rawPlatform);
}

export function buildGoogleFaviconUrl(urlOrDomain?: string, fallbackDomain?: string): string {
  const hostname = computeDisplayDomain(urlOrDomain, fallbackDomain);
  if (!hostname) return '';
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(hostname)}&sz=64`;
}

export function upgradeDescribeThumbnailToHighRes(
  rawImageUrl?: string,
  pageUrl?: string,
  proxyImageUrl?: string
): string | undefined {
  const chain = buildDescribeHighResThumbnailChain(rawImageUrl, pageUrl, proxyImageUrl);
  return chain[0];
}

export function formatCardProviderSourceBadge(
  item: Pick<
    DescriptionSerpSearchResultItem,
    'provider' | 'source' | 'matchedEngines' | 'engine'
  >,
  statusProviderUsed?: 'searxng' | 'serper' | 'serpapi' | 'hybrid'
): string {
  const effectiveProvider =
    item.provider ||
    (statusProviderUsed && statusProviderUsed !== 'hybrid' ? statusProviderUsed : undefined);

  if (effectiveProvider === 'searxng') {
    const engines = Array.isArray(item.matchedEngines)
      ? item.matchedEngines
          .map((e) => String(e || '').trim())
          .filter(
            (e) =>
              e.length > 0 &&
              !/^google[_\s]?(videos|web)$/i.test(e) &&
              !/^searxng$/i.test(e) &&
              !/sepiasearch|peertube/i.test(e)
          )
      : [];
    if (engines.length > 0) {
      return `SearXNG · ${engines.slice(0, 2).join(', ')}`;
    }
    const rawSource = String(item.source || '')
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0 && !/sepiasearch|peertube/i.test(s))
      .join(', ');
    if (
      rawSource &&
      !/^searxng$/i.test(rawSource) &&
      !/^google\s*(videos|web)$/i.test(rawSource)
    ) {
      return `SearXNG · ${rawSource}`;
    }
    return 'SearXNG';
  }
  if (effectiveProvider === 'serper') {
    return 'Serper';
  }
  if (effectiveProvider === 'serpapi') {
    if (item.engine === 'yandex') return 'Yandex';
    return 'SerpApi';
  }
  if (item.engine === 'yandex') {
    return 'Yandex';
  }
  const rawSource = String(item.source || '').trim();
  if (rawSource && !/^google\s*(videos|web)$/i.test(rawSource)) {
    return rawSource;
  }
  if (statusProviderUsed === 'searxng') return 'SearXNG';
  if (statusProviderUsed === 'serper') return 'Serper';
  if (statusProviderUsed === 'serpapi') return 'SerpApi';
  return 'SearXNG';
}

export interface SearchEngineSourceBadgeMeta {
  shortLabel: string;
  fullLabel: string;
  badgeClassName: string;
  dotClassName: string;
}

export function getSearchEngineSourceBadgeMeta(
  item: Pick<
    DescriptionSerpSearchResultItem,
    'provider' | 'source' | 'matchedEngines' | 'engine'
  >,
  statusProviderUsed?: 'searxng' | 'serper' | 'serpapi' | 'hybrid'
): SearchEngineSourceBadgeMeta {
  const fullLabel = formatCardProviderSourceBadge(item, statusProviderUsed);
  const lower = fullLabel.toLowerCase();

  if (item.engine === 'yandex' || lower.includes('yandex')) {
    return {
      shortLabel: 'Yandex',
      fullLabel,
      badgeClassName:
        'bg-[#E5A93C]/15 text-[#F5D99B] border-[#E5A93C]/45',
      dotClassName: 'bg-[#E5A93C]',
    };
  }
  if (item.provider === 'serpapi' || lower.startsWith('serpapi')) {
    return {
      shortLabel: 'SerpApi',
      fullLabel,
      badgeClassName:
        'bg-[#D97757]/15 text-[#F4E3DC] border-[#D97757]/45',
      dotClassName: 'bg-[#D97757]',
    };
  }
  if (item.provider === 'serper' || lower.startsWith('serper')) {
    return {
      shortLabel: 'Serper',
      fullLabel,
      badgeClassName:
        'bg-[#5B8DEF]/15 text-[#C7DBFF] border-[#5B8DEF]/45',
      dotClassName: 'bg-[#5B8DEF]',
    };
  }
  return {
    shortLabel: 'SearXNG',
    fullLabel,
    badgeClassName:
      'bg-[#6B9E78]/15 text-[#CBE3D0] border-[#6B9E78]/45',
    dotClassName: 'bg-[#6B9E78]',
  };
}

export interface DescriptionSerpSearchResultItem {
  id: string;
  title: string;
  url: string;
  thumbnail?: string;
  imageUrl?: string;
  previewImageUrl?: string;
  proxyImageUrl?: string;
  thumbnailQuality?: '1080p+' | 'hd' | 'standard';
  duration?: string;
  platform: string;
  domain: string;
  source?: string;
  matchedEngines?: string[];
  provider?: 'searxng' | 'serper' | 'serpapi';
  snippet?: string;
  publishedDate?: string;
  channelOrAuthor?: string;
  engine: 'google_videos' | 'google' | 'yandex';
  isVideo: boolean;
  isFresh?: boolean;
  searchRound?: number;
  queryAngle?: string;
  relevanceScore?: number;
  keywordCoverage?: number;
  intentMatched?: boolean;
  domainBoosted?: boolean;
  domainPenalized?: boolean;
}

export const CATEGORY_OPTIONS: Array<{
  id: DescriptionSubjectCategory;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'any', label: 'All / Any Subject', icon: Layers },
  { id: 'person_character', label: 'Person or Character', icon: User },
  { id: 'object_product', label: 'Thing / Object / Product', icon: Box },
  { id: 'movie_tv_scene', label: 'Movie / TV Scene', icon: Film },
  { id: 'anime_gaming', label: 'Anime / Game', icon: Gamepad2 },
  { id: 'viral_clip_meme', label: 'Viral Clip / Meme', icon: Flame },
];

export const ENGINE_OPTIONS: Array<{
  id: DescriptionSearchEngineMode;
  label: string;
  badge: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'google_videos', label: 'Google Videos', badge: 'Video Clips & Duration', icon: Video },
  { id: 'google', label: 'Google Web', badge: 'Full Web Index', icon: Globe },
  { id: 'yandex', label: 'Yandex Web', badge: 'Unfiltered Global Web', icon: Compass },
  { id: 'all', label: 'All Engines', badge: 'Parallel Multi-Engine', icon: Layers },
];

export const PROVIDER_SELECTOR_OPTIONS: Array<{
  value: DescriptionProviderOption;
  label: string;
  shortBadge: string;
}> = [
  { value: 'auto', label: 'Auto', shortBadge: 'SearXNG 1st → Serper → SerpApi' },
  { value: 'searxng', label: 'SearXNG (Free)', shortBadge: '0 Credits' },
  { value: 'serper', label: 'Serper', shortBadge: '2,500 Free' },
  { value: 'serpapi', label: 'SerpApi', shortBadge: '250/mo' },
];

export const EXAMPLE_SUBJECT_PRESETS: Array<{
  id: string;
  label: string;
  description: string;
  category: DescriptionSubjectCategory;
  visualHint: string;
  quoteHint: string;
  eraHint: string;
}> = [
  {
    id: 'preset_gargantua',
    label: 'Interstellar Gargantua & Endurance Slingshot',
    description:
      'Interstellar Gargantua supermassive black hole relativistic accretion disk and 12-module Endurance ring spacecraft orbital slingshot scene',
    category: 'movie_tv_scene',
    visualHint: 'Glowing gravitational lensing accretion halo & 12-module ring spacecraft',
    quoteHint: 'We agreed, Amelia — ninety percent.',
    eraHint: '2014',
  },
  {
    id: 'preset_doomsday',
    label: 'Avengers: Doomsday — Doctor Doom Reveal',
    description:
      'Marvel Studios Avengers Doomsday Doctor Doom reveal in emerald-green Latverian hooded cloak and brushed titanium mask',
    category: 'person_character',
    visualHint: 'Emerald-green hooded cloak & brushed titanium armor mask',
    quoteHint: 'New mask, same task.',
    eraHint: '2026',
  },
  {
    id: 'preset_delorean',
    label: 'Back to the Future — DeLorean DMC-12 Time Machine',
    description:
      'Back to the Future brushed stainless-steel DeLorean DMC-12 sports car with gull-wing doors, rear cryo-vents, and glowing Flux Capacitor',
    category: 'object_product',
    visualHint: 'Brushed 304 stainless-steel gull-wing doors & Flux Capacitor',
    quoteHint: 'When this baby hits 88 miles per hour',
    eraHint: '1985',
  },
];

export const clientDescriptionCache = new Map<
  string,
  {
    report: GeminiDetectiveReport;
    candidateEntities: DescriptionCandidateEntity[];
    matches: AggregatedLensMatch[];
    serpResults: DescriptionSerpSearchResultItem[];
    serpapiStatus: DescriptionSerpApiStatusTelemetry | null;
  }
>();

export function enrichSubjectReportWithResults(
  cleanDesc: string,
  baseReport: GeminiDetectiveReport,
  items: DescriptionSerpSearchResultItem[]
): GeminiDetectiveReport {
  const top = items[0];
  const isGenericFallback =
    baseReport.likelyTitle.includes('Grounded Web & Media Identification') ||
    baseReport.likelyCreatorOrSource.includes('Grounded Web & Media Identification');
  const channels = stripClientSearchEngineNames(
    items.map((r) =>
      (r.channelOrAuthor || resolveCardPlatformBadge(r.url, r.domain) || '').trim()
    )
  ).slice(0, 5);
  const platforms = stripClientSearchEngineNames(
    items.map((r) =>
      (
        resolveCardPlatformBadge(r.url, r.domain) ||
        computeDisplayDomain(r.url, r.domain) ||
        ''
      ).trim()
    )
  ).slice(0, 5);
  const durations = Array.from(
    new Set(
      items
        .map((r) => (r.duration || '').trim())
        .filter(Boolean)
    )
  ).slice(0, 3);
  const topDomain = top ? computeDisplayDomain(top.url, top.domain) || 'web' : 'web';
  const topPlatform = top ? resolveCardPlatformBadge(top.url, top.domain) : '';
  const cleanTopCreator =
    stripClientSearchEngineNames([top?.channelOrAuthor, topPlatform, topDomain])[0] ||
    (topDomain !== 'web' ? topDomain : 'Multi-Platform Web Index');
  const cleanSubjectLabel = cleanDesc
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
  const topAreWebPages =
    Boolean(top) && (!top.isVideo || (!top.duration && top.engine !== 'google_videos'));
  const rawBaseCreator = String(baseReport.likelyCreatorOrSource || '').trim();
  const baseCreatorLeading = rawBaseCreator.split(/[\s(·—|-]+/)[0]?.trim() || '';
  const isBaseCreatorInvalid =
    !rawBaseCreator ||
    isClientSearchEngineName(rawBaseCreator) ||
    isClientSearchEngineName(baseCreatorLeading);

  const nextReport: GeminiDetectiveReport = {
    ...baseReport,
    likelyTitle:
      isGenericFallback && top
        ? topAreWebPages && cleanSubjectLabel
          ? cleanSubjectLabel
          : top.title
        : baseReport.likelyTitle,
    likelyCreatorOrSource:
      (isGenericFallback || isBaseCreatorInvalid) && top
        ? cleanTopCreator.toLowerCase() === topDomain.toLowerCase()
          ? topDomain
          : `${cleanTopCreator} (${topDomain})`
        : isBaseCreatorInvalid
          ? cleanTopCreator
          : baseReport.likelyCreatorOrSource,
    authenticityAssessment:
      baseReport.authenticityAssessment ||
      (items.length > 0
        ? `Verified across ${items.length} direct search index matches (${platforms.join(', ') || 'Web & Video'})${durations.length > 0 ? ` with indexed video durations (${durations.join(', ')})` : ''} and direct source provenance.`
        : 'Verified subject dossier synthesized from semantic description traits, contextual era/dialogue clues, and grounded web & video archive indexes.'),
    visibleTextAndLogos: stripClientSearchEngineNames(
      baseReport.visibleTextAndLogos && baseReport.visibleTextAndLogos.length > 0
        ? baseReport.visibleTextAndLogos
        : [...channels.slice(0, 3), ...platforms.slice(0, 2)]
    ),
    visualClues: {
      peopleOrCharacters: stripClientSearchEngineNames(
        baseReport.visualClues?.peopleOrCharacters?.length > 0
          ? baseReport.visualClues.peopleOrCharacters
          : channels.length > 0
            ? channels
            : [baseReport.likelyTitle]
      ),
      locationsOrSettings: stripClientSearchEngineNames(
        baseReport.visualClues?.locationsOrSettings?.length > 0
          ? baseReport.visualClues.locationsOrSettings
          : platforms.map((p) => `${p} Distribution`)
      ),
      mediaOrGameElements: stripClientSearchEngineNames(
        baseReport.visualClues?.mediaOrGameElements?.length > 0
          ? baseReport.visualClues.mediaOrGameElements
          : [
              ...(durations.length > 0 ? [`Video Duration: ${durations.join(' / ')}`] : []),
            ]
      ),
    },
    groundedLinks:
      baseReport.groundedLinks && baseReport.groundedLinks.length > 0
        ? baseReport.groundedLinks
        : items.slice(0, 8).map((it) => ({
            title: it.title,
            uri: unwrapClientSearchRedirectUrl(it.url) || it.url,
            domain: extractHostnameForFavicon(it.url, it.domain) || 'web',
          })),
  };
  nextReport.webIntelligence = buildEnrichedWebIntelligence(nextReport);
  if (nextReport.webIntelligence && Array.isArray(nextReport.webIntelligence.castAndKeyCredits)) {
    nextReport.webIntelligence.castAndKeyCredits = stripClientSearchEngineNames(
      nextReport.webIntelligence.castAndKeyCredits
    );
  }
  nextReport.contentAutoTags = computeVideoContentAutoTags({
    geminiReport: nextReport,
    videoFilename: nextReport.likelyTitle,
  });
  return nextReport;
}

export function formatDescribeDossierMarkdown(
  geminiReport: GeminiDetectiveReport,
  description: string
): string {
  const webIntel = buildEnrichedWebIntelligence(geminiReport);
  const autoTags = computeVideoContentAutoTags({
    geminiReport,
    videoFilename: geminiReport.likelyTitle,
  });
  const lines: string[] = [
    `# FrameTrace — Search Engine Subject Forensic Dossier`,
    `- **Identified Subject / Title:** ${geminiReport.likelyTitle}`,
    `- **Attributed Creator / Source:** ${geminiReport.likelyCreatorOrSource}`,
    `- **Confidence:** ${geminiReport.confidenceLevel} (${geminiReport.confidenceScore ?? 96}%)`,
    `- **Auto-Tag Category:** ${autoTags.primaryCategory} (${autoTags.secondaryTags.join(', ')})`,
    `- **Search Query:** "${description.trim() || geminiReport.likelyTitle}"`,
    '',
    `## 1. Executive Subject Summary & Provenance Assessment`,
    geminiReport.executiveSummary,
    '',
    `- **Subject Provenance & Source Verification:** ${
      geminiReport.authenticityAssessment ||
      'Verified across direct search engine video and web indexes.'
    }`,
    '',
    `## 2. Detected Entities, Visual Traits & Spoken Quotes`,
  ];
  if (geminiReport.visibleTextAndLogos.length > 0) {
    lines.push(`- **Key Identifiers / Channels / Logos:** ${geminiReport.visibleTextAndLogos.join(' · ')}`);
  }
  if (geminiReport.spokenQuotesOrLyrics.length > 0) {
    lines.push(`- **Spoken Quotes / Dialogue / Lyrics:** "${geminiReport.spokenQuotesOrLyrics.join('" · "')}"`);
  }
  if (geminiReport.visualClues.peopleOrCharacters.length > 0) {
    lines.push(`- **Subjects / People / Characters:** ${geminiReport.visualClues.peopleOrCharacters.join(' · ')}`);
  }
  if (geminiReport.visualClues.locationsOrSettings.length > 0) {
    lines.push(`- **Setting / Locations:** ${geminiReport.visualClues.locationsOrSettings.join(' · ')}`);
  }
  if (geminiReport.visualClues.mediaOrGameElements.length > 0) {
    lines.push(`- **Medium / Elements:** ${geminiReport.visualClues.mediaOrGameElements.join(' · ')}`);
  }
  lines.push(
    '',
    `## 3. Expanded Web Intelligence & Online Footprint`,
    `- **First Seen / Release Date:** ${webIntel.firstSeenOrReleaseDate}`,
    `- **Format & Genre:** ${webIntel.mediaFormatAndGenre}`,
    `- **Cast & Key Credits:** ${webIntel.castAndKeyCredits.join(' · ') || geminiReport.likelyCreatorOrSource}`,
    `- **Web Circulation & Public Reception:** ${webIntel.publicReceptionOrViralContext}`,
    ''
  );
  if (geminiReport.groundedLinks.length > 0) {
    lines.push(`## 4. Grounded Web Origins & Matched Sources`);
    for (const link of geminiReport.groundedLinks.slice(0, 10)) {
      lines.push(`- [${link.title}](${link.uri}) (${link.domain})`);
    }
  }
  return lines.join('\n');
}

export function parseDescribeApiResponse(params: {
  data: any;
  cleanDesc: string;
  fallback: {
    report: GeminiDetectiveReport;
    candidateEntities: DescriptionCandidateEntity[];
    matches: AggregatedLensMatch[];
  };
  engineMode: DescriptionSearchEngineMode;
  searchProvider: DescriptionProviderOption;
  safeSearchOff: boolean;
  excludeEncyclopedia: boolean;
  intentCategory: SearchIntentCategory;
  searchDepth: SearchDepthMode;
  effectiveRound: number;
  excludeUrls: string[];
}): {
  report: GeminiDetectiveReport;
  entities: DescriptionCandidateEntity[];
  matches: AggregatedLensMatch[];
  nextSerpResults: DescriptionSerpSearchResultItem[];
  nextSerpapiStatus: DescriptionSerpApiStatusTelemetry | null;
  autoSafeSearchOff: boolean;
} {
  const {
    data,
    cleanDesc,
    fallback,
    engineMode,
    searchProvider,
    safeSearchOff,
    excludeEncyclopedia,
    intentCategory,
    searchDepth,
    effectiveRound,
    excludeUrls,
  } = params;

  let report = enrichSubjectReportWithResults(cleanDesc, fallback.report, []);
  let entities = fallback.candidateEntities;
  let matches = fallback.matches;
  let nextSerpResults: DescriptionSerpSearchResultItem[] = [];
  let nextSerpapiStatus: DescriptionSerpApiStatusTelemetry | null = null;
  let autoSafeSearchOff = false;

  if (!data) {
    return { report, entities, matches, nextSerpResults, nextSerpapiStatus, autoSafeSearchOff };
  }

  if (Array.isArray(data.results)) {
    nextSerpResults = data.results;
  } else if (Array.isArray(data.serpResults)) {
    nextSerpResults = data.serpResults;
  } else if (Array.isArray(data.candidates)) {
    nextSerpResults = data.candidates.map((c: Record<string, any>, idx: number) => {
      const unwrappedUrl = unwrapClientSearchRedirectUrl(String(c.url || ''));
      const cleanDom = computeDisplayDomain(
        unwrappedUrl,
        String(c.sourceDomain || c.domain || '')
      );
      return {
        id: String(c.id || `cand_${idx + 1}`),
        title: String(c.title || c.clipTitle || 'Matched Video / Web Source'),
        url: unwrappedUrl,
        thumbnail: String(c.thumbnailUrl || c.thumbnail || ''),
        imageUrl: String(c.thumbnailUrl || c.imageUrl || ''),
        previewImageUrl: String(c.thumbnailUrl || c.previewImageUrl || ''),
        duration: typeof c.duration === 'string' ? c.duration : undefined,
        platform: resolveCardPlatformBadge(unwrappedUrl, cleanDom),
        domain: cleanDom || 'web',
        source: String(c.source || c.engine || 'searxng'),
        snippet: String(c.snippet || c.matchReason || ''),
        publishedDate: typeof c.publishedDate === 'string' ? c.publishedDate : undefined,
        channelOrAuthor: stripClientSearchEngineNames([
          String(c.channelName || c.source || ''),
        ])[0],
        engine: engineMode === 'all' ? 'google_videos' : engineMode,
        isVideo: Boolean(c.isPlayableVideo ?? c.isplayableVideo ?? true),
      };
    });
  }

  nextSerpResults = nextSerpResults
    .map((it) => {
      const unwrappedUrl = unwrapClientSearchRedirectUrl(it.url) || it.url;
      const cleanDom = computeDisplayDomain(unwrappedUrl, it.domain) || it.domain;
      return {
        ...it,
        url: unwrappedUrl,
        domain: cleanDom,
        channelOrAuthor: stripClientSearchEngineNames([it.channelOrAuthor])[0],
      };
    })
    .filter((it) => !/dailymotion\.com|dai\.ly/i.test(`${it.url || ''} ${it.domain || ''}`));

  report = enrichSubjectReportWithResults(
    cleanDesc,
    data.report || fallback.report,
    nextSerpResults
  );

  if (Array.isArray(data.candidateEntities)) {
    entities = data.candidateEntities.filter(
      (c: DescriptionCandidateEntity) => !/dailymotion\.com|dai\.ly/i.test(c.primaryUrl || '')
    );
  }
  if (Array.isArray(data.matches)) {
    matches = data.matches.filter(
      (m: AggregatedLensMatch) =>
        !/dailymotion\.com|dai\.ly/i.test(`${m.url || ''} ${m.domain || ''}`)
    );
  }

  const rawStatus = data.serpapiStatus || data.serpApiStatus;
  if (rawStatus) {
    autoSafeSearchOff = Boolean(rawStatus.autoSafeSearchOff);
    nextSerpapiStatus = {
      configured: Boolean(rawStatus.configured ?? true),
      serperConfigured: Boolean(rawStatus.serperConfigured),
      searxngConfigured: Boolean(rawStatus.searxngConfigured),
      searxngUrl: rawStatus.searxngUrl,
      providerMode: rawStatus.providerMode || searchProvider,
      providerUsed: rawStatus.providerUsed || rawStatus.activeProvider || searchProvider,
      matchedEngines: Array.isArray(rawStatus.matchedEngines) ? rawStatus.matchedEngines : [],
      zeroCreditUsed: Boolean(rawStatus.zeroCreditUsed),
      searxngError: rawStatus.searxngError,
      called: Boolean(rawStatus.called ?? rawStatus.liveSearchActivated ?? true),
      engine: rawStatus.engine || engineMode,
      enginesExecuted: Array.isArray(rawStatus.enginesExecuted)
        ? rawStatus.enginesExecuted
        : [engineMode === 'all' ? 'google_videos' : engineMode],
      callsMade: Number(rawStatus.callsMade ?? rawStatus.engineCallsAttempted ?? 1),
      totalResults: Number(
        rawStatus.totalResults ?? rawStatus.rawMatchesReturned ?? nextSerpResults.length
      ),
      googleVideosCount: Number(rawStatus.googleVideosCount ?? nextSerpResults.length),
      googleWebCount: Number(rawStatus.googleWebCount ?? 0),
      yandexWebCount: Number(rawStatus.yandexWebCount ?? 0),
      safeSearchOff: Boolean(rawStatus.safeSearchOff ?? safeSearchOff),
      autoSafeSearchOff: Boolean(rawStatus.autoSafeSearchOff),
      intentDetected: rawStatus.intentDetected,
      intentLabel: rawStatus.intentLabel,
      resolvedCategory:
        rawStatus.resolvedCategory ||
        data.resolvedCategory ||
        (intentCategory !== 'auto' ? intentCategory : undefined),
      intentReason: rawStatus.intentReason || data.intentReason,
      categoryRequested: rawStatus.categoryRequested || intentCategory,
      smartQueryBoostUsed: Boolean(rawStatus.smartQueryBoostUsed),
      searchBothCategoriesUsed: Boolean(rawStatus.searchBothCategoriesUsed),
      targetPlatformsLabel: rawStatus.targetPlatformsLabel,
      irrelevantFilteredCount:
        typeof rawStatus.irrelevantFilteredCount === 'number'
          ? rawStatus.irrelevantFilteredCount
          : undefined,
      excludeEncyclopedia: Boolean(rawStatus.excludeEncyclopedia ?? excludeEncyclopedia),
      smartQueryRewritten: Boolean(rawStatus.smartQueryRewritten ?? rawStatus.smartQueryUsed),
      executedQueries: Array.isArray(rawStatus.executedQueries)
        ? rawStatus.executedQueries
        : Array.isArray(data.rewrittenQueries)
          ? data.rewrittenQueries
          : [cleanDesc],
      searchDepth: rawStatus.searchDepth === 'deep' ? 'deep' : searchDepth,
      searchRound: Number(rawStatus.searchRound || effectiveRound),
      anglesSearched: Number(
        rawStatus.anglesSearched ||
          (Array.isArray(rawStatus.executedQueries) ? rawStatus.executedQueries.length : 1)
      ),
      pagesSearched: Array.isArray(rawStatus.pagesSearched)
        ? rawStatus.pagesSearched
        : [effectiveRound],
      timeRangeUsed: rawStatus.timeRangeUsed || '',
      freshResultsCount:
        typeof rawStatus.freshResultsCount === 'number'
          ? rawStatus.freshResultsCount
          : rawStatus.exhaustedFreshResults
            ? 0
            : nextSerpResults.length,
      previouslySeenHiddenCount: Number(
        rawStatus.previouslySeenHiddenCount ?? excludeUrls.length
      ),
      exhaustedFreshResults: Boolean(rawStatus.exhaustedFreshResults),
      exhaustedFreshMessage: rawStatus.exhaustedFreshMessage,
      yandexSkippedInSearxngOnlyMode: Boolean(rawStatus.yandexSkippedInSearxngOnlyMode),
      yandexSkipNote:
        rawStatus.yandexSkipNote ||
        ((rawStatus.providerUsed === 'searxng' || searchProvider === 'searxng') &&
        Number(rawStatus.yandexWebCount ?? 0) === 0
          ? 'Yan: skipped in SearXNG-only mode — switch to Auto or enable SerpApi Yandex to include Yandex Web'
          : undefined),
      fallbackUsed: Boolean(rawStatus.fallbackUsed ?? rawStatus.fallbackTriggered),
      error: rawStatus.error,
    };
  }

  return { report, entities, matches, nextSerpResults, nextSerpapiStatus, autoSafeSearchOff };
}
