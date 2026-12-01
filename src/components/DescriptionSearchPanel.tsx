import React, { useState, useEffect } from 'react';
import {
  Sparkles,
  Search,
  User,
  Film,
  Box,
  Gamepad2,
  Flame,
  Layers,
  ExternalLink,
  Check,
  Quote,
  Calendar,
  Eye,
  Compass,
  ShieldCheck,
  Globe,
  Play,
  Video,
  AlertTriangle,
  Clock,
  Wand2,
  Filter,
  Copy,
  Users,
  Newspaper,
  Tag,
} from 'lucide-react';
import {
  AggregatedLensMatch,
  DescriptionCandidateEntity,
  DescriptionQueryHistorySnapshot,
  DescriptionSubjectCategory,
  GeminiDetectiveReport,
} from '../types/frametrace';
import {
  buildDeterministicDescriptionSearchResult,
  buildEnrichedWebIntelligence,
  computeSearchProgressStepInfo,
  computeVideoContentAutoTags,
} from '../utils/frameMath';
import {
  SearchVideoPreviewModal,
  resolveVideoPreviewTarget,
  type SearchVideoPreviewResultItem,
} from './SearchVideoPreviewModal';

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
  // Preserve valid YouTube video frame thumbnails (`hqdefault.jpg`, `maxresdefault.jpg`, `sddefault.jpg`, `mqdefault.jpg`)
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
    // Full HD 1920x1080 -> 1280x720 chain without ?sqp= downscaling parameters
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

  // 6. Always prioritize SearXNG's native thumbnail / img_src field FIRST before attempting HTML og:image proxy scraping,
  // unless the raw thumbnail is a tiny Google SERP encrypted-tbn snippet.
  if (!isTinyEncryptedSerpThumb) {
    pushUnique(trimmed);
  }

  if (isClientLowResOrHotlinkProtectedThumb(trimmed, page) && effectiveProxy) {
    pushUnique(effectiveProxy);
  }

  // Ensure original direct URL is included as final candidate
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

interface DescriptionSearchPanelProps {
  restoredSnapshot?: {
    token: number;
    snapshot: DescriptionQueryHistorySnapshot;
    geminiReport: GeminiDetectiveReport | null;
    lensMatches: AggregatedLensMatch[];
  } | null;
  onRecordHistoryTrace?: (payload: {
    queryTitle: string;
    geminiReport: GeminiDetectiveReport | null;
    lensMatches: AggregatedLensMatch[];
    descriptionSnapshot: DescriptionQueryHistorySnapshot;
  }) => void;
}

const CATEGORY_OPTIONS: Array<{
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

const ENGINE_OPTIONS: Array<{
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

const PROVIDER_SELECTOR_OPTIONS: Array<{
  value: DescriptionProviderOption;
  label: string;
  shortBadge: string;
}> = [
  { value: 'auto', label: 'Auto', shortBadge: 'SearXNG 1st → Serper → SerpApi' },
  { value: 'searxng', label: 'SearXNG (Free)', shortBadge: '0 Credits' },
  { value: 'serper', label: 'Serper', shortBadge: '2,500 Free' },
  { value: 'serpapi', label: 'SerpApi', shortBadge: '250/mo' },
];

const EXAMPLE_SUBJECT_PRESETS: Array<{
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

const clientDescriptionCache = new Map<
  string,
  {
    report: GeminiDetectiveReport;
    candidateEntities: DescriptionCandidateEntity[];
    matches: AggregatedLensMatch[];
    serpResults: DescriptionSerpSearchResultItem[];
    serpapiStatus: DescriptionSerpApiStatusTelemetry | null;
  }
>();

export const DescriptionSearchPanel: React.FC<DescriptionSearchPanelProps> = ({
  restoredSnapshot,
  onRecordHistoryTrace,
}) => {
  const [subjectCategory, setSubjectCategory] = useState<DescriptionSubjectCategory>('any');
  const [description, setDescription] = useState<string>('');
  const [eraOrYearHint, setEraOrYearHint] = useState<string>('');
  const [quoteOrDialogueHint, setQuoteOrDialogueHint] = useState<string>('');
  const [visualDetailsHint, setVisualDetailsHint] = useState<string>('');

  // Multi-Engine SearXNG / Serper.dev / SerpApi controls — default to 'all' (All Engines)
  const [engineMode, setEngineMode] = useState<DescriptionSearchEngineMode>('all');
  const [safeSearchOff, setSafeSearchOff] = useState<boolean>(() => {
    try {
      return localStorage.getItem('frametrace_safesearch_off_v1') === 'true';
    } catch {
      return false;
    }
  });
  const [excludeEncyclopedia, setExcludeEncyclopedia] = useState<boolean>(true);
  const [smartQueryMode, setSmartQueryMode] = useState<boolean>(true);
  const [smartQueryBoost, setSmartQueryBoost] = useState<boolean>(true);
  const [intentCategory, setIntentCategory] = useState<SearchIntentCategory>('auto');
  const [strictRelevance, setStrictRelevance] = useState<boolean>(true);
  const [hasThumbnailOnly, setHasThumbnailOnly] = useState<boolean>(false);
  const [searchDepth, setSearchDepth] = useState<SearchDepthMode>(() => {
    try {
      const saved = localStorage.getItem('frametrace_desc_search_depth_v1');
      return saved === 'deep' ? 'deep' : 'standard';
    } catch {
      return 'standard';
    }
  });
  const [seenUrlsByQuery, setSeenUrlsByQuery] = useState<Record<string, SeenQueryHistoryEntry>>(
    () => loadSeenUrlsByQueryFromStorage()
  );
  const [activeSearchRound, setActiveSearchRound] = useState<number>(1);
  const [lastExecutedQueryKey, setLastExecutedQueryKey] = useState<string>('');

  const [isSearching, setIsSearching] = useState(false);
  const [searchStepText, setSearchStepText] = useState('');
  const [progressPercent, setProgressPercent] = useState(0);
  const [geminiReport, setGeminiReport] = useState<GeminiDetectiveReport | null>(null);
  const [candidateEntities, setCandidateEntities] = useState<DescriptionCandidateEntity[]>([]);
  const [lensMatches, setLensMatches] = useState<AggregatedLensMatch[]>([]);
  const [serpResults, setSerpResults] = useState<DescriptionSerpSearchResultItem[]>([]);
  const [serpapiStatus, setSerpapiStatus] = useState<DescriptionSerpApiStatusTelemetry | null>(null);
  const [serverSerpApiConfigured, setServerSerpApiConfigured] = useState<boolean | null>(null);
  const [describeDossierCopied, setDescribeDossierCopied] = useState<boolean>(false);
  const [activeProviderPref, setActiveProviderPref] = useState<DescriptionProviderOption>(() => {
    try {
      const raw = (localStorage.getItem('frametrace_search_provider_v1') || 'auto')
        .trim()
        .toLowerCase();
      if (raw === 'searxng' || raw === 'serper' || raw === 'serpapi' || raw === 'auto') {
        return raw;
      }
      return 'auto';
    } catch {
      return 'auto';
    }
  });
  const [searxngUrl, setSearxngUrl] = useState<string>(() => {
    try {
      return (
        localStorage.getItem('frametrace_searxng_url_v1') || DEFAULT_SEARXNG_INSTANCE_URL
      ).replace(/\/+$/, '');
    } catch {
      return DEFAULT_SEARXNG_INSTANCE_URL;
    }
  });
  const [isTestingSearxng, setIsTestingSearxng] = useState<boolean>(false);
  const [searxngTestResult, setSearxngTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [activePhotoIndexByCard, setActivePhotoIndexByCard] = useState<Record<string, number>>({});
  const [failedImageUrls, setFailedImageUrls] = useState<Record<string, boolean>>({});
  const [loadedImageDims, setLoadedImageDims] = useState<Record<string, { w: number; h: number }>>(
    {}
  );
  const [activeInlineVideoCardId, setActiveInlineVideoCardId] = useState<string | null>(null);
  const [lightboxPhoto, setLightboxPhoto] = useState<{
    url: string;
    title: string;
    subtitle: string;
    primaryUrl: string;
  } | null>(null);
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
const [previewItems, setPreviewItems] = useState<SearchVideoPreviewResultItem[] | null>(null);
const openPreviewAt = (
  list: Array<{
    id: string;
    title: string;
    url: string;
    thumbnail?: string;
    imageUrl?: string;
    previewImageUrl?: string;
    duration?: string;
    domain?: string;
    snippet?: string;
    isVideo?: boolean;
  }>,
  idx: number
) => {
  setPreviewItems(
    list.map((entry) => {
      const cleanUrl = unwrapClientSearchRedirectUrl(entry.url) || entry.url;
      return {
        id: entry.id,
        title: entry.title,
        url: cleanUrl,
        thumbnail: entry.imageUrl || entry.previewImageUrl || entry.thumbnail,
        duration: entry.duration,
        domain: computeDisplayDomain(cleanUrl, entry.domain),
        snippet: entry.snippet,
        isVideo: entry.isVideo,
      };
    })
  );
  setPreviewIndex(idx);
};

  // Sync initial SearXNG / Serper.dev / SerpApi configuration & SafeSearch state
  useEffect(() => {
    let active = true;
    const checkSerpApiStatus = async () => {
      try {
        const clientSerpKey = localStorage.getItem('frametrace_serpapi_key_v1') || '';
        const clientSerperKey = localStorage.getItem('frametrace_serper_key_v1') || '';
        const storedSearxng = localStorage.getItem('frametrace_searxng_url_v1');
        const clientSearxng = (storedSearxng || DEFAULT_SEARXNG_INSTANCE_URL).replace(
          /\/+$/,
          ''
        );
        if (!storedSearxng) {
          localStorage.setItem('frametrace_searxng_url_v1', clientSearxng);
        }
        setSearxngUrl(clientSearxng);
        const storedProvider = (localStorage.getItem('frametrace_search_provider_v1') || 'auto')
          .trim()
          .toLowerCase();
        if (
          storedProvider === 'searxng' ||
          storedProvider === 'serper' ||
          storedProvider === 'serpapi' ||
          storedProvider === 'auto'
        ) {
          setActiveProviderPref(storedProvider);
        }
        const [resp, sxResp] = await Promise.all([
          fetch('/api/config/serpapi').catch(() => null),
          fetch('/api/config/searxng').catch(() => null),
        ]);
        if (!active) return;
        const data = resp && resp.ok ? await resp.json().catch(() => null) : null;
        const sxData = sxResp && sxResp.ok ? await sxResp.json().catch(() => null) : null;
        setServerSerpApiConfigured(
          Boolean(
            data?.configured ||
              data?.serperConfigured ||
              sxData?.searxngConfigured ||
              sxData?.hasServerSearxngUrl ||
              clientSearxng.length > 5 ||
              clientSerpKey.trim().length > 5 ||
              clientSerperKey.trim().length > 5
          )
        );
      } catch {
        // Ignore network errors on initial check
      }
    };
    void checkSerpApiStatus();
    const handleConfigUpdate = () => {
      void checkSerpApiStatus();
    };
    window.addEventListener('frametrace-serp-config-updated', handleConfigUpdate);
    return () => {
      active = false;
      window.removeEventListener('frametrace-serp-config-updated', handleConfigUpdate);
    };
  }, []);

  const handleSelectProvider = (nextProvider: DescriptionProviderOption) => {
    setActiveProviderPref(nextProvider);
    try {
      localStorage.setItem('frametrace_search_provider_v1', nextProvider);
      window.dispatchEvent(new Event('frametrace-serp-config-updated'));
    } catch {
      // ignore storage errors
    }
    void fetch('/api/config/searxng', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        clientSearxngUrl: searxngUrl.trim().replace(/\/+$/, ''),
        descriptionProvider: nextProvider,
      }),
    }).catch(() => {});
  };

  const handleSaveAndTestSearxngInline = async () => {
    const cleanUrl = searxngUrl.trim().replace(/\/+$/, '');
    setSearxngUrl(cleanUrl);
    setIsTestingSearxng(true);
    setSearxngTestResult(null);
    try {
      localStorage.setItem('frametrace_searxng_url_v1', cleanUrl);
      window.dispatchEvent(new Event('frametrace-serp-config-updated'));
    } catch {
      // ignore
    }
    try {
      await fetch('/api/config/searxng', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientSearxngUrl: cleanUrl,
          descriptionProvider: activeProviderPref,
        }),
      }).catch(() => {});
      const resp = await fetch('/api/searxng/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ searxngUrl: cleanUrl }),
      });
      const data = await resp.json().catch(() => null);
      if (data && typeof data.ok === 'boolean') {
        setSearxngTestResult({
          ok: data.ok,
          message:
            data.message ||
            (data.ok
              ? `Connected to ${data.url || cleanUrl} (0 credits)`
              : `Connection failed: ${data.error || 'Unreachable'}`),
        });
      } else {
        setSearxngTestResult({
          ok: false,
          message: `SearXNG connection check failed (HTTP ${resp.status}).`,
        });
      }
    } catch (err: unknown) {
      setSearxngTestResult({
        ok: false,
        message:
          err instanceof Error
            ? `Failed to test SearXNG connection: ${err.message}`
            : 'Failed to test SearXNG connection.',
      });
    } finally {
      setIsTestingSearxng(false);
    }
  };

  const handleToggleSafeSearchOff = () => {
    setSafeSearchOff((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('frametrace_safesearch_off_v1', next ? 'true' : 'false');
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  };

  useEffect(() => {
    if (!restoredSnapshot) return;
    const snap = restoredSnapshot.snapshot;
    setDescription(snap.description);
    setSubjectCategory(snap.subjectCategory);
    setEraOrYearHint(snap.eraOrYearHint || '');
    setQuoteOrDialogueHint(snap.quoteOrDialogueHint || '');
    setVisualDetailsHint(snap.visualDetailsHint || '');
    setCandidateEntities(snap.candidateEntities || []);
    setGeminiReport(restoredSnapshot.geminiReport);
    setLensMatches(restoredSnapshot.lensMatches);
    setActivePhotoIndexByCard({});
  }, [restoredSnapshot]);

  const handleSelectIntentCategory = (nextCat: SearchIntentCategory) => {
    setIntentCategory(nextCat);
    if (nextCat === 'unfiltered') {
      setSafeSearchOff(true);
      setExcludeEncyclopedia(true);
      try {
        localStorage.setItem('frametrace_safesearch_off_v1', 'true');
      } catch {
        // ignore
      }
    } else if (nextCat === 'social' || nextCat === 'music') {
      setExcludeEncyclopedia(true);
    }
  };

  const handleSelectSearchDepth = (nextDepth: SearchDepthMode) => {
    setSearchDepth(nextDepth);
    try {
      localStorage.setItem('frametrace_desc_search_depth_v1', nextDepth);
    } catch {
      // ignore storage errors
    }
  };

  const handleResetSeenForCurrentQuery = () => {
    const cleanDesc = description.trim();
    const targetKey =
      lastExecutedQueryKey || buildSeenQueryKey(cleanDesc, intentCategory, subjectCategory);
    const alsoBaseKey = buildSeenQueryKey(cleanDesc, intentCategory, subjectCategory);
    const nextMap = { ...loadSeenUrlsByQueryFromStorage(), ...seenUrlsByQuery };
    delete nextMap[targetKey];
    delete nextMap[alsoBaseKey];
    const saved = saveSeenUrlsByQueryToStorage(nextMap);
    setSeenUrlsByQuery(saved);
    setActiveSearchRound(1);
    setSerpapiStatus((prev) =>
      prev
        ? {
            ...prev,
            searchRound: 1,
            previouslySeenHiddenCount: 0,
            exhaustedFreshResults: false,
            exhaustedFreshMessage: undefined,
          }
        : null
    );
    clientDescriptionCache.clear();
    if (cleanDesc) {
      void handleRunDescriptionSearch(undefined, cleanDesc, {
        forcedRound: 1,
        resetSeen: true,
      });
    }
  };

  const handleLoadFreshWave = () => {
    const cleanDesc = description.trim();
    if (!cleanDesc || isSearching) return;
    const nextRound = Math.max(2, activeSearchRound + 1);
    void handleRunDescriptionSearch(undefined, cleanDesc, {
      forcedRound: nextRound,
    });
  };

  const handleClearForm = () => {
    setDescription('');
    setEraOrYearHint('');
    setQuoteOrDialogueHint('');
    setVisualDetailsHint('');
    setSubjectCategory('any');
    setIntentCategory('auto');
    setActiveSearchRound(1);
    setLastExecutedQueryKey('');
    setGeminiReport(null);
    setCandidateEntities([]);
    setLensMatches([]);
    setSerpResults([]);
    setSerpapiStatus(null);
    setActivePhotoIndexByCard({});
    setLightboxPhoto(null);
  };

  const handleRunDescriptionSearch = async (
    e?: React.FormEvent,
    customDescription?: string,
    roundOptions?: {
      forcedRound?: number;
      resetSeen?: boolean;
    }
  ) => {
    if (e) e.preventDefault();
    const cleanDesc = (customDescription ?? description).trim();
    if (!cleanDesc) return;
    if (customDescription !== undefined) {
      setDescription(cleanDesc);
    }

    const cleanEra = eraOrYearHint.trim();
    const cleanQuote = quoteOrDialogueHint.trim();
    const cleanVisual = visualDetailsHint.trim();
    const clientSerpApiKey =
      typeof window !== 'undefined'
        ? localStorage.getItem('frametrace_serpapi_key_v1') || ''
        : '';
    const clientSerperApiKey =
      typeof window !== 'undefined'
        ? localStorage.getItem('frametrace_serper_key_v1') || ''
        : '';
    const clientSearxngUrl = (
      searxngUrl ||
      (typeof window !== 'undefined'
        ? localStorage.getItem('frametrace_searxng_url_v1') || DEFAULT_SEARXNG_INSTANCE_URL
        : DEFAULT_SEARXNG_INSTANCE_URL)
    )
      .trim()
      .replace(/\/+$/, '');
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('frametrace_searxng_url_v1', clientSearxngUrl);
      }
    } catch {
      // ignore
    }
    const searchProvider: DescriptionProviderOption = activeProviderPref;

    let customBoostDomains: Record<string, string> = {};
    let customBlockedDomains = '';
    try {
      if (typeof window !== 'undefined') {
        const rawBoost = localStorage.getItem('frametrace_custom_boost_domains_v1');
        if (rawBoost) {
          const parsed = JSON.parse(rawBoost);
          if (parsed && typeof parsed === 'object') {
            customBoostDomains = parsed as Record<string, string>;
          }
        }
        customBlockedDomains = localStorage.getItem('frametrace_custom_blocked_domains_v1') || '';
      }
    } catch {
      // ignore localStorage read errors
    }

    // Check seenUrlsByQuery for this query + category so repeat searches automatically advance searchRound and exclude previously seen URLs
    const currentSeenMap = roundOptions?.resetSeen
      ? {}
      : loadSeenUrlsByQueryFromStorage();
    const querySignature = buildSeenQueryKey(cleanDesc, intentCategory, subjectCategory);
    const existingSeenEntry = roundOptions?.resetSeen
      ? undefined
      : currentSeenMap[querySignature] || seenUrlsByQuery[querySignature];

    const effectiveRound =
      roundOptions?.forcedRound !== undefined
        ? Math.max(1, roundOptions.forcedRound)
        : existingSeenEntry && existingSeenEntry.urls.length > 0
          ? Math.max(2, (existingSeenEntry.round || 1) + 1)
          : 1;

    const excludeUrls: string[] =
      effectiveRound > 1 && existingSeenEntry && Array.isArray(existingSeenEntry.urls)
        ? existingSeenEntry.urls
        : [];

    setActiveSearchRound(effectiveRound);
    setLastExecutedQueryKey(querySignature);

    const packedSubjectCategory = `${subjectCategory}||__FT_INTENT__||${JSON.stringify({
      category: intentCategory,
      smartQueryBoost,
      customBoostDomains,
      customBlockedDomains,
      searchDepth,
      searchRound: effectiveRound,
      excludeUrls,
    })}`;

    const cacheKey = [
      cleanDesc.toLowerCase(),
      subjectCategory,
      intentCategory,
      searchDepth,
      `round:${effectiveRound}`,
      `seen:${excludeUrls.length}`,
      smartQueryBoost ? 'boost:1' : 'boost:0',
      JSON.stringify(customBoostDomains),
      customBlockedDomains.toLowerCase(),
      cleanEra.toLowerCase(),
      cleanQuote.toLowerCase(),
      cleanVisual.toLowerCase(),
      engineMode,
      searchProvider,
      clientSearxngUrl.toLowerCase(),
      safeSearchOff ? 'safe:off' : 'safe:on',
      excludeEncyclopedia ? 'nowiki:1' : 'nowiki:0',
      smartQueryMode ? 'smart:1' : 'smart:0',
      clientSerpApiKey ? 'ckey:1' : 'ckey:0',
      clientSerperApiKey ? 'skey:1' : 'skey:0',
    ].join('||');

    const recordTrace = (
      report: GeminiDetectiveReport,
      entities: DescriptionCandidateEntity[],
      matches: AggregatedLensMatch[]
    ) => {
      if (onRecordHistoryTrace) {
        onRecordHistoryTrace({
          queryTitle: `Search: "${report.likelyTitle.slice(0, 48)}${report.likelyTitle.length > 48 ? '…' : ''}"`,
          geminiReport: report,
          lensMatches: matches,
          descriptionSnapshot: {
            description: cleanDesc,
            subjectCategory,
            eraOrYearHint: cleanEra || undefined,
            quoteOrDialogueHint: cleanQuote || undefined,
            visualDetailsHint: cleanVisual || undefined,
            candidateEntities: entities,
          },
        });
      }
    };

    const cached = clientDescriptionCache.get(cacheKey);
    if (cached && cached.serpapiStatus?.called) {
      setActivePhotoIndexByCard({});
      setGeminiReport(cached.report);
      setCandidateEntities(cached.candidateEntities);
      setLensMatches(cached.matches);
      setSerpResults(cached.serpResults);
      setSerpapiStatus(cached.serpapiStatus);
      recordTrace(cached.report, cached.candidateEntities, cached.matches);
      return;
    }

    const fallback = buildDeterministicDescriptionSearchResult({
      description: cleanDesc,
      subjectCategory,
      eraOrYearHint: cleanEra,
      quoteOrDialogueHint: cleanQuote,
      visualDetailsHint: cleanVisual,
    });

    setIsSearching(true);
    setProgressPercent(28);
    const providerDisplayLabel =
      searchProvider === 'searxng'
        ? 'SearXNG (0 credits)'
        : searchProvider === 'serper'
          ? 'Serper.dev'
          : searchProvider === 'serpapi'
            ? 'SerpApi'
            : clientSearxngUrl
              ? 'Auto (SearXNG 0-credit first → Serper.dev → SerpApi)'
              : 'Auto (Serper.dev → SerpApi)';
    setSearchStepText(
      `Querying ${providerDisplayLabel} (${engineMode === 'all' ? 'Google Videos + Google Web + Yandex' : engineMode}) for real video & web matches...`
    );

    // 50,000ms client timeout so SearXNG free-tier Render hosts (45,000ms backend timeout) have time to wake up from sleep
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 50000);

    const enrichSubjectReportWithResults = (
      baseReport: GeminiDetectiveReport,
      items: DescriptionSerpSearchResultItem[]
    ): GeminiDetectiveReport => {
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
    };

    try {
      const resp = await fetch('/api/search/describe', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(clientSerpApiKey.trim() ? { 'x-serpapi-key': clientSerpApiKey.trim() } : {}),
          ...(clientSerperApiKey.trim() ? { 'x-serper-key': clientSerperApiKey.trim() } : {}),
          ...(clientSearxngUrl ? { 'x-searxng-url': clientSearxngUrl } : {}),
          'x-search-provider': searchProvider,
          'x-description-provider': searchProvider,
        },
        body: JSON.stringify({
          description: cleanDesc,
          subjectCategory: packedSubjectCategory,
          category: intentCategory,
          smartQueryBoost,
          customBoostDomains,
          customBlockedDomains,
          eraOrYearHint: cleanEra,
          quoteOrDialogueHint: cleanQuote,
          visualDetailsHint: cleanVisual,
          engine: engineMode,
          safeSearchOff: intentCategory === 'unfiltered' ? true : safeSearchOff,
          excludeEncyclopedia:
            intentCategory === 'unfiltered' ||
            intentCategory === 'social' ||
            intentCategory === 'music'
              ? true
              : excludeEncyclopedia,
          smartQueryMode,
          searchDepth,
          searchRound: effectiveRound,
          excludeUrls,
          clientSerpApiKey: clientSerpApiKey.trim() || undefined,
          clientSerperApiKey: clientSerperApiKey.trim() || undefined,
          clientSearxngUrl: clientSearxngUrl || undefined,
          searxngUrl: clientSearxngUrl || undefined,
          searchProvider,
          descriptionProvider: searchProvider,
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);
      setProgressPercent(88);
      setSearchStepText('Ranking real video & web results...');

      let report = enrichSubjectReportWithResults(fallback.report, []);
      let entities = fallback.candidateEntities;
      let matches = fallback.matches;
      let nextSerpResults: DescriptionSerpSearchResultItem[] = [];
      let nextSerpapiStatus: DescriptionSerpApiStatusTelemetry | null = null;

      if (resp.ok) {
        const data = await resp.json();
        if (data) {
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
          // Unwrap all Bing & Google tracking redirect URLs into true destination URLs and normalize displayDomain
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
            .filter(
              (it) => !/dailymotion\.com|dai\.ly/i.test(`${it.url || ''} ${it.domain || ''}`)
            );
          if (data.report) {
            report = enrichSubjectReportWithResults(data.report, nextSerpResults);
          } else {
            report = enrichSubjectReportWithResults(fallback.report, nextSerpResults);
          }
          if (Array.isArray(data.candidateEntities)) {
            entities = data.candidateEntities.filter(
              (c: DescriptionCandidateEntity) =>
                !/dailymotion\.com|dai\.ly/i.test(c.primaryUrl || '')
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
            if (rawStatus.autoSafeSearchOff && !safeSearchOff) {
              setSafeSearchOff(true);
            }
            nextSerpapiStatus = {
              configured: Boolean(rawStatus.configured ?? true),
              serperConfigured: Boolean(rawStatus.serperConfigured),
              searxngConfigured: Boolean(rawStatus.searxngConfigured),
              searxngUrl: rawStatus.searxngUrl,
              providerMode: rawStatus.providerMode || searchProvider,
              providerUsed:
                rawStatus.providerUsed || rawStatus.activeProvider || searchProvider,
              matchedEngines: Array.isArray(rawStatus.matchedEngines)
                ? rawStatus.matchedEngines
                : [],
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
              googleVideosCount: Number(
                rawStatus.googleVideosCount ?? nextSerpResults.length
              ),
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
              excludeEncyclopedia: Boolean(
                rawStatus.excludeEncyclopedia ?? excludeEncyclopedia
              ),
              smartQueryRewritten: Boolean(
                rawStatus.smartQueryRewritten ?? rawStatus.smartQueryUsed
              ),
              executedQueries: Array.isArray(rawStatus.executedQueries)
                ? rawStatus.executedQueries
                : Array.isArray(data.rewrittenQueries)
                  ? data.rewrittenQueries
                  : [cleanDesc],
              searchDepth: rawStatus.searchDepth === 'deep' ? 'deep' : searchDepth,
              searchRound: Number(rawStatus.searchRound || effectiveRound),
              anglesSearched: Number(
                rawStatus.anglesSearched ||
                  (Array.isArray(rawStatus.executedQueries)
                    ? rawStatus.executedQueries.length
                    : 1)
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
              yandexSkippedInSearxngOnlyMode: Boolean(
                rawStatus.yandexSkippedInSearxngOnlyMode
              ),
              yandexSkipNote:
                rawStatus.yandexSkipNote ||
                ((rawStatus.providerUsed === 'searxng' || searchProvider === 'searxng') &&
                Number(rawStatus.yandexWebCount ?? 0) === 0
                  ? 'Yan: skipped in SearXNG-only mode — switch to Auto or enable SerpApi Yandex to include Yandex Web'
                  : undefined),
              fallbackUsed: Boolean(rawStatus.fallbackUsed ?? rawStatus.fallbackTriggered),
              error: rawStatus.error,
            };
            setServerSerpApiConfigured(
              Boolean(
                nextSerpapiStatus.configured ||
                  nextSerpapiStatus.serperConfigured ||
                  nextSerpapiStatus.searxngConfigured
              )
            );
          }
        }
      }

      // Stamp isFresh on Round 2+ results (unless exhausted fallback occurred) and record newly seen URLs
      const isExhaustedFallback = Boolean(nextSerpapiStatus?.exhaustedFreshResults);
      if (effectiveRound > 1 && !isExhaustedFallback) {
        nextSerpResults = nextSerpResults.map((item) => ({
          ...item,
          isFresh: item.isFresh ?? true,
          searchRound: item.searchRound || effectiveRound,
        }));
      }

      if (nextSerpResults.length > 0) {
        const returnedUrls = nextSerpResults
          .map((r) => String(r.url || '').trim())
          .filter(Boolean);
        setSeenUrlsByQuery((prev) => {
          const baseMap = roundOptions?.resetSeen ? {} : { ...prev };
          const priorUrls = baseMap[querySignature]?.urls || excludeUrls;
          const mergedUrls = Array.from(new Set([...priorUrls, ...returnedUrls]));
          const updatedMap: Record<string, SeenQueryHistoryEntry> = {
            ...baseMap,
            [querySignature]: {
              round: effectiveRound,
              urls: mergedUrls,
              updatedAt: Date.now(),
            },
          };
          return saveSeenUrlsByQueryToStorage(updatedMap);
        });
      }

      const finalResult = {
        report,
        candidateEntities: entities,
        matches,
        serpResults: nextSerpResults,
        serpapiStatus: nextSerpapiStatus,
      };
      if (nextSerpapiStatus?.called && nextSerpResults.length > 0 && effectiveRound === 1) {
        clientDescriptionCache.set(cacheKey, finalResult);
      }

      setActivePhotoIndexByCard({});
      setProgressPercent(100);
      setGeminiReport(report);
      setCandidateEntities(entities);
      setLensMatches(matches);
      setSerpResults(nextSerpResults);
      setSerpapiStatus(nextSerpapiStatus);
      recordTrace(report, entities, matches);
    } catch (err: any) {
      clearTimeout(timeoutId);
      const enrichedFallbackReport = enrichSubjectReportWithResults(fallback.report, []);
      setActivePhotoIndexByCard({});
      setGeminiReport(enrichedFallbackReport);
      setCandidateEntities(fallback.candidateEntities);
      setLensMatches(fallback.matches);
      setSerpResults([]);
      setSerpapiStatus({
        configured: Boolean(serverSerpApiConfigured || clientSearxngUrl),
        searxngConfigured: Boolean(clientSearxngUrl),
        providerMode: searchProvider,
        called: false,
        engine: engineMode,
        enginesExecuted: [],
        callsMade: 0,
        totalResults: 0,
        googleVideosCount: 0,
        googleWebCount: 0,
        yandexWebCount: 0,
        safeSearchOff,
        excludeEncyclopedia,
        smartQueryRewritten: false,
        executedQueries: [],
        error: err?.message || 'Description search request timed out or failed',
      });
      recordTrace(enrichedFallbackReport, fallback.candidateEntities, fallback.matches);
    } finally {
      setIsSearching(false);
      setSearchStepText('');
      setProgressPercent(0);
    }
  };

  const handleApplyExampleSubjectPreset = (preset: (typeof EXAMPLE_SUBJECT_PRESETS)[number]) => {
    setSubjectCategory(preset.category);
    setDescription(preset.description);
    setVisualDetailsHint(preset.visualHint);
    setQuoteOrDialogueHint(preset.quoteHint);
    setEraOrYearHint(preset.eraHint);
    void handleRunDescriptionSearch(undefined, preset.description);
  };

  const handleCopyDescribeDossierMarkdown = async () => {
    if (!geminiReport) return;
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

    const md = lines.join('\n');
    try {
      await navigator.clipboard.writeText(md);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = md;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setDescribeDossierCopied(true);
    window.setTimeout(() => setDescribeDossierCopied(false), 2400);
  };

  const progressInfo = computeSearchProgressStepInfo({
    progressPercent,
    searchStepText,
    isDescriptionSearch: true,
  });

  const groundedLinks = geminiReport?.groundedLinks || [];
  const visibleClues = [
    ...(geminiReport?.visualClues?.peopleOrCharacters || []),
    ...(geminiReport?.visualClues?.locationsOrSettings || []),
    ...(geminiReport?.visualClues?.mediaOrGameElements || []),
    ...(geminiReport?.visibleTextAndLogos || []),
  ].filter(Boolean);

  const wordCount = description
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;

  const isSerpApiMissing =
    (serpapiStatus &&
      !serpapiStatus.configured &&
      !serpapiStatus.serperConfigured &&
      !serpapiStatus.searxngConfigured &&
      !searxngUrl.trim()) ||
    (!serpapiStatus && serverSerpApiConfigured === false && !searxngUrl.trim());

  const formatEngineBadgeLabel = (eng: 'google_videos' | 'google' | 'yandex') => {
    if (eng === 'google_videos') return 'Google Videos';
    if (eng === 'yandex') return 'Yandex Web';
    return 'Google Web';
  };

  const formatProviderBadgeLabel = (status: DescriptionSerpApiStatusTelemetry) => {
    const used = status.providerUsed || status.providerMode || activeProviderPref;
    if (used === 'searxng') {
      return 'SearXNG (0 credits)';
    }
    if (used === 'serper') {
      return 'Serper.dev';
    }
    if (used === 'serpapi') {
      return 'SerpApi';
    }
    if (used === 'hybrid') {
      return 'Multi-Provider Hybrid';
    }
    return String(used);
  };

  return (
    <section
      data-testid="description-search-panel"
      className="bg-[#22211F] border border-[#D97757]/30 rounded-xl overflow-hidden shadow-xl"
    >
      {/* Header Bar with SearXNG / Serper.dev / SerpApi Live Status Badge */}
      <div className="px-4 py-3 border-b border-[#33312E] bg-[#181715]/95 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-[#D97757]/15 border border-[#D97757]/40 flex items-center justify-center">
            <Compass className="w-3.5 h-3.5 text-[#D97757]" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#ECEAE4]">
                Search Engine
              </h2>
              <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-[#D97757]/15 text-[#D97757] border border-[#D97757]/30">
                SearXNG (0 Credits) · Serper.dev · SerpApi Multi-Engine Finder
              </span>
            </div>
            <p className="text-[11px] text-[#A6A29A] mt-0.5">
              Zero-credit primary SearXNG video &amp; web search with automatic Serper.dev &rarr; SerpApi failover.
            </p>
          </div>
        </div>

        {/* SearXNG / Serper.dev / SerpApi Status Telemetry Badge */}
        <div
          data-testid="describe-serpapi-status-badge"
          className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-mono flex flex-wrap items-center gap-2 ${
            serpapiStatus?.error || (serpapiStatus?.searxngError && serpapiStatus.totalResults === 0)
              ? 'bg-[#C85A5A]/15 border-[#C85A5A]/40 text-[#F2B8B8]'
              : serpapiStatus?.called && serpapiStatus.totalResults > 0
                ? 'bg-[#6B9E78]/15 border-[#6B9E78]/40 text-[#CBE3D0]'
                : isSerpApiMissing
                  ? 'bg-[#E5A93C]/15 border-[#E5A93C]/40 text-[#F5D99B]'
                  : 'bg-[#22211E] border-[#383632] text-[#C7C4BC]'
          }`}
        >
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              serpapiStatus?.error || (serpapiStatus?.searxngError && serpapiStatus.totalResults === 0)
                ? 'bg-[#C85A5A]'
                : serpapiStatus?.called
                  ? 'bg-[#6B9E78]'
                  : isSerpApiMissing
                    ? 'bg-[#E5A93C]'
                    : 'bg-[#D97757]'
            }`}
          />
          {serpapiStatus ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-semibold" data-testid="describe-status-provider-label">
                Provider: {formatProviderBadgeLabel(serpapiStatus)}
              </span>
              <span>·</span>
              <span className="font-semibold" data-testid="describe-status-engines-label">
                {serpapiStatus.matchedEngines && serpapiStatus.matchedEngines.length > 0
                  ? `Engines: ${serpapiStatus.matchedEngines.join(', ')}`
                  : serpapiStatus.called
                    ? `Fired (${serpapiStatus.enginesExecuted.join(' + ') || serpapiStatus.engine})`
                    : serpapiStatus.configured
                      ? 'Standby'
                      : 'Not Configured'}
              </span>
              <span>·</span>
              <span>callsMade: {serpapiStatus.callsMade}</span>
              <span>·</span>
              <span className="font-semibold text-[#ECEAE4]" data-testid="describe-status-results-count">
                Results: {serpapiStatus.totalResults}
              </span>
              {(serpapiStatus.googleVideosCount > 0 ||
                serpapiStatus.googleWebCount > 0 ||
                serpapiStatus.yandexWebCount > 0) && (
                <span className="text-[10px] text-[#A6A29A]" data-testid="describe-status-counts-breakdown">
                  (Vid:{serpapiStatus.googleVideosCount} / Web:{serpapiStatus.googleWebCount} / Yan:{serpapiStatus.yandexWebCount})
                </span>
              )}
              {(serpapiStatus.yandexSkipNote ||
                (serpapiStatus.providerUsed === 'searxng' &&
                  serpapiStatus.yandexWebCount === 0)) && (
                <span
                  data-testid="describe-yandex-skip-note"
                  className="text-[10px] text-[#D8C59A] bg-[#E5A93C]/10 border border-[#E5A93C]/30 px-1.5 py-0.5 rounded"
                >
                  {serpapiStatus.yandexSkipNote ||
                    'Yan: skipped in SearXNG-only mode — switch to Auto or enable SerpApi Yandex to include Yandex Web'}
                </span>
              )}
              {serpapiStatus.searxngError && serpapiStatus.fallbackUsed && (
                <span className="text-amber-300 font-semibold">
                  · SearXNG Fallback: {serpapiStatus.searxngError}
                </span>
              )}
              {(serpapiStatus.error || (serpapiStatus.searxngError && !serpapiStatus.fallbackUsed)) && (
                <span className="text-[#F2B8B8] font-semibold" data-testid="describe-status-error-text">
                  · Error: {serpapiStatus.error || serpapiStatus.searxngError}
                </span>
              )}
            </div>
          ) : (
            <span>
              Provider:{' '}
              {activeProviderPref === 'searxng' || (activeProviderPref === 'auto' && searxngUrl.trim())
                ? 'SearXNG (0 credits)'
                : activeProviderPref}{' '}
              ·{' '}
              {isSerpApiMissing
                ? 'Key / SearXNG URL Missing (Grounding Fallback)'
                : `Ready (${engineMode})`}
            </span>
          )}
        </div>
      </div>

      <div className="p-4 space-y-5">
        {/* Missing Search API Key Warning Banner */}
        {isSerpApiMissing && (
          <div
            data-testid="describe-serpapi-required-banner"
            className="rounded-xl bg-[#E5A93C]/12 border border-[#E5A93C]/40 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-[#F5D99B]"
          >
            <AlertTriangle className="w-4 h-4 text-[#E5A93C] shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-semibold text-[#ECEAE4]">
                Configure a SearXNG Instance URL (0 Credits) or Serper.dev / SerpApi Key
              </p>
              <p className="text-[11px] text-[#D8C59A] leading-relaxed">
                Enter your <code className="font-mono text-[#ECEAE4]">SEARXNG_URL</code> below (e.g.{' '}
                <code className="font-mono text-[#ECEAE4]">https://my-searxng-w0oz.onrender.com</code>) for zero-credit searches, or add a <code className="font-mono text-[#ECEAE4]">SERPER_API_KEY</code> / <code className="font-mono text-[#ECEAE4]">SERPAPI_KEY</code> in Settings.
              </p>
            </div>
          </div>
        )}

        {/* Form Area */}
        <form onSubmit={(e) => void handleRunDescriptionSearch(e)} className="space-y-4">
          {/* Provider Selector (Auto | SearXNG (Free) | Serper | SerpApi) + SearXNG Instance URL Bar */}
          <div className="bg-[#181715] border border-[#2E2C29] rounded-xl p-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-mono uppercase tracking-wider text-[#A6A29A]">
                  Description Search Provider:
                </span>
                <span className="px-1.5 py-0.5 rounded bg-[#121110] border border-[#33312E] text-[10px] font-mono text-emerald-400">
                  {activeProviderPref === 'searxng' ||
                  (activeProviderPref === 'auto' && searxngUrl.trim())
                    ? 'SearXNG Primary (0 Credits)'
                    : activeProviderPref === 'auto'
                      ? 'Auto Failover (Serper → SerpApi)'
                      : activeProviderPref.toUpperCase()}
                </span>
              </div>

              <div
                role="radiogroup"
                aria-label="Description Search Provider"
                data-testid="describe-provider-selector"
                className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 bg-[#121110] border border-[#33312E] rounded-lg"
              >
                {PROVIDER_SELECTOR_OPTIONS.map((opt) => {
                  const isSelected = activeProviderPref === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      data-testid={`describe-provider-option-${opt.value}`}
                      onClick={() => handleSelectProvider(opt.value)}
                      className={`px-2.5 py-1 rounded text-xs font-mono font-medium transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[#D97757] text-[#141311] font-semibold'
                          : 'text-[#A6A29A] hover:text-[#ECEAE4]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Inline SearXNG Instance URL & Test Connection Bar */}
            <div className="pt-2 border-t border-[#262421] space-y-2">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <label
                  htmlFor="describe-searxng-url-input"
                  className="text-[11px] font-mono text-[#ECEAE4] shrink-0"
                >
                  SearXNG Instance URL:
                </label>
                <div className="flex-1 flex items-center gap-2">
                  <input
                    id="describe-searxng-url-input"
                    data-testid="describe-searxng-url-input"
                    type="url"
                    value={searxngUrl}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSearxngUrl(val);
                      if (searxngTestResult) setSearxngTestResult(null);
                      try {
                        localStorage.setItem(
                          'frametrace_searxng_url_v1',
                          val.trim().replace(/\/+$/, '')
                        );
                      } catch {
                        // ignore
                      }
                    }}
                    placeholder="https://my-searxng-w0oz.onrender.com"
                    className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono bg-[#121110] border border-[#33312E] rounded-lg text-[#ECEAE4] placeholder:text-[#6E6A63] focus:outline-none focus:border-[#D97757]"
                  />
                  <button
                    type="button"
                    data-testid="describe-searxng-test-btn"
                    disabled={isTestingSearxng}
                    onClick={() => void handleSaveAndTestSearxngInline()}
                    className="px-3 py-1.5 rounded-lg text-xs font-mono font-semibold bg-[#22211E] hover:bg-[#2C2A26] border border-[#383632] hover:border-[#D97757]/60 text-[#ECEAE4] disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer shrink-0"
                  >
                    {isTestingSearxng ? 'Testing...' : 'Test Connection'}
                  </button>
                </div>
              </div>

              {searxngTestResult && (
                <div
                  data-testid="describe-searxng-test-status"
                  className={`px-3 py-1.5 rounded-lg border text-[11px] font-mono flex items-center gap-2 ${
                    searxngTestResult.ok
                      ? 'bg-[#6B9E78]/15 border-[#6B9E78]/40 text-[#CBE3D0]'
                      : 'bg-[#C85A5A]/15 border-[#C85A5A]/40 text-[#F2B8B8]'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      searxngTestResult.ok ? 'bg-[#6B9E78]' : 'bg-[#C85A5A]'
                    }`}
                  />
                  <span className="break-all">{searxngTestResult.message}</span>
                </div>
              )}
            </div>
          </div>

          {/* Engine Selector Pills + Compact Toggles Bar */}
          <div className="bg-[#181715] border border-[#2E2C29] rounded-xl p-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-[10px] font-mono uppercase tracking-wider text-[#A6A29A] flex items-center gap-1.5">
                <Video className="w-3.5 h-3.5 text-[#D97757]" />
                1. Select Live Search Engine
              </label>
              <span className="text-[10px] font-mono text-[#78756E]">
                Direct SearXNG / Serper / SerpApi video &amp; web indexing — never defaults to Wikipedia bios
              </span>
            </div>

            {/* Engine Selector Pills: Google Videos | Google Web | Yandex Web | All Engines */}
            <div
              data-testid="describe-engine-selector"
              className="grid grid-cols-2 sm:grid-cols-4 gap-2"
            >
              {ENGINE_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = engineMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`describe-engine-${opt.id}`}
                    onClick={() => setEngineMode(opt.id)}
                    className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs border transition-all cursor-pointer text-left ${
                      active
                        ? 'bg-[#D97757] text-[#1A1917] border-[#D97757] font-semibold shadow-sm'
                        : 'bg-[#121110] text-[#C7C4BC] hover:text-[#ECEAE4] border-[#33312E] hover:border-[#4A4742]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{opt.label}</span>
                      </div>
                      <span
                        className={`block text-[10px] font-mono truncate mt-0.5 ${
                          active ? 'text-[#1A1917]/80' : 'text-[#78756E]'
                        }`}
                      >
                        {opt.badge}
                      </span>
                    </div>
                    {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                  </button>
                );
              })}
            </div>

            {/* Subtle Tip when Google Web alone is selected on Unfiltered */}
            {engineMode === 'google' &&
              (intentCategory === 'unfiltered' ||
                serpapiStatus?.resolvedCategory === 'unfiltered' ||
                detectClientPreviewCategory(
                  [description, visualDetailsHint, quoteOrDialogueHint, eraOrYearHint]
                    .filter(Boolean)
                    .join(' '),
                  subjectCategory
                ) === 'unfiltered') && (
                <div
                  data-testid="describe-google-web-unfiltered-tip"
                  className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-[#D97757]/10 border border-[#D97757]/30 text-[11px] font-mono text-[#E6C7BA]"
                >
                  <span>Tip: Switch to All Engines for more video thumbnails</span>
                  <button
                    type="button"
                    onClick={() => setEngineMode('all')}
                    className="px-2 py-0.5 rounded bg-[#D97757]/20 hover:bg-[#D97757]/35 text-[#F4E3DC] border border-[#D97757]/45 text-[10px] font-semibold transition-colors cursor-pointer shrink-0"
                  >
                    Switch to All Engines
                  </button>
                </div>
              )}

            {/* Compact Search Filter Toggles */}
            <div className="pt-2 border-t border-[#262421] flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {/* Hide Wikipedia / Bios Toggle (ON by default) */}
                <button
                  type="button"
                  data-testid="describe-exclude-encyclopedia-toggle"
                  onClick={() => setExcludeEncyclopedia((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono border transition-colors cursor-pointer ${
                    excludeEncyclopedia
                      ? 'bg-[#6B9E78]/15 text-[#CBE3D0] border-[#6B9E78]/40'
                      : 'bg-[#141311] text-[#8E8A82] border-[#2E2C29] hover:text-[#ECEAE4]'
                  }`}
                  title="Filters out Wikipedia, Wikimedia, and IMDb biography pages in post-processing without appending -site: operators"
                >
                  <Filter className="w-3 h-3" />
                  <span>Hide Wikipedia/Bios: {excludeEncyclopedia ? 'ON' : 'OFF'}</span>
                </button>

                {/* SafeSearch Off Toggle */}
                <button
                  type="button"
                  data-testid="describe-safesearch-off-toggle"
                  onClick={handleToggleSafeSearchOff}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono border transition-colors cursor-pointer ${
                    safeSearchOff
                      ? 'bg-[#D97757]/15 text-[#F4E3DC] border-[#D97757]/40'
                      : 'bg-[#141311] text-[#8E8A82] border-[#2E2C29] hover:text-[#ECEAE4]'
                  }`}
                  title="Passes safesearch=0 to SearXNG and safe=off to Serper / SerpApi"
                >
                  <span>SafeSearch Off: {safeSearchOff ? 'ON (safesearch=0)' : 'OFF'}</span>
                </button>

                {/* Smart Query Mode Toggle */}
                <button
                  type="button"
                  data-testid="describe-smart-query-toggle"
                  onClick={() => setSmartQueryMode((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono border transition-colors cursor-pointer ${
                    smartQueryMode
                      ? 'bg-[#252422] text-[#ECEAE4] border-[#4A4742]'
                      : 'bg-[#141311] text-[#8E8A82] border-[#2E2C29]'
                  }`}
                  title="When description is > 6 words, uses Gemini 2.5 Flash only to rewrite it into 1–2 crisp search queries"
                >
                  <Wand2 className="w-3 h-3 text-[#D97757]" />
                  <span>
                    Smart Query Rewrite (&gt;6 words): {smartQueryMode ? 'ON' : 'OFF'}
                  </span>
                </button>

                {/* Smart Query Boost Toggle (ON by default) */}
                <button
                  type="button"
                  data-testid="describe-smart-query-boost-toggle"
                  onClick={() => setSmartQueryBoost((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono border transition-colors cursor-pointer ${
                    smartQueryBoost
                      ? 'bg-[#D97757]/15 text-[#F4E3DC] border-[#D97757]/45'
                      : 'bg-[#141311] text-[#8E8A82] border-[#2E2C29] hover:text-[#ECEAE4]'
                  }`}
                  title="Lightly appends a category suffix (e.g. 'anime clip', 'scene clip', 'gameplay clip') in video mode when your query is a short name without video keywords"
                >
                  <Sparkles className="w-3 h-3 text-[#D97757]" />
                  <span>Smart Query Boost: {smartQueryBoost ? 'ON' : 'OFF'}</span>
                </button>

                {/* Strict Relevance Toggle (ON by default) */}
                <button
                  type="button"
                  data-testid="describe-strict-relevance-toggle"
                  onClick={() => setStrictRelevance((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono border transition-colors cursor-pointer ${
                    strictRelevance
                      ? 'bg-[#6B9E78]/15 text-[#CBE3D0] border-[#6B9E78]/40'
                      : 'bg-[#141311] text-[#8E8A82] border-[#2E2C29] hover:text-[#ECEAE4]'
                  }`}
                  title="Requires >= 50% keyword coverage when enabled (or >= 40% when off) so off-topic 1-word junk disappears"
                >
                  <Filter className="w-3 h-3 text-[#6B9E78]" />
                  <span>Strict Relevance: {strictRelevance ? 'ON' : 'OFF'}</span>
                </button>

                {/* Has Thumbnail Only Toggle (OFF by default) */}
                <button
                  type="button"
                  data-testid="describe-has-thumbnail-only-toggle"
                  onClick={() => setHasThumbnailOnly((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono border transition-colors cursor-pointer ${
                    hasThumbnailOnly
                      ? 'bg-[#D97757]/15 text-[#F4E3DC] border-[#D97757]/40'
                      : 'bg-[#141311] text-[#8E8A82] border-[#2E2C29] hover:text-[#ECEAE4]'
                  }`}
                  title="Shows only results that have a valid, non-failed visual thumbnail"
                >
                  <Eye className="w-3 h-3 text-[#D97757]" />
                  <span>Has Thumbnail Only: {hasThumbnailOnly ? 'ON' : 'OFF'}</span>
                </button>
              </div>

              {wordCount > 6 && smartQueryMode && (
                <span className="text-[10px] font-mono text-[#D97757]">
                  Long description ({wordCount} words) — Smart Query will distill 1–2 crisp search queries
                </span>
              )}
            </div>
          </div>

          {/* Subject Category Selector */}
          <div>
            <label className="block text-[10px] font-mono uppercase tracking-wider text-[#A6A29A] mb-1.5">
              2. Subject Category (Optional Context)
            </label>
            <div className="flex flex-wrap items-center gap-1.5">
              {CATEGORY_OPTIONS.map((cat) => {
                const Icon = cat.icon;
                const active = subjectCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    data-testid={`describe-category-${cat.id}`}
                    onClick={() => setSubjectCategory(cat.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-all cursor-pointer ${
                      active
                        ? 'bg-[#D97757] text-[#1A1917] border-[#D97757] font-semibold shadow-sm'
                        : 'bg-[#1A1917] text-[#C7C4BC] hover:text-[#ECEAE4] border-[#33312E] hover:border-[#4A4742]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {cat.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Main Description Input */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="describe-search-textarea"
                className="text-[10px] font-mono uppercase tracking-wider text-[#A6A29A]"
              >
                3. Describe the Video, Scene, Clip, or Subject
              </label>
              <span className="text-[10px] font-mono text-[#78756E]">
                Type keywords or a natural-language scene description
              </span>
            </div>
            <textarea
              id="describe-search-textarea"
              data-testid="describe-search-textarea"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g., Interstellar docking scene spinning station No Time for Caution clip, or guy explaining retro CRT monitors on YouTube, or stainless-steel DeLorean time machine test drive..."
              className="w-full rounded-xl bg-[#161513] border border-[#383632] focus:border-[#D97757] focus:outline-none px-3.5 py-2.5 text-xs text-[#ECEAE4] placeholder-[#6E6B64] leading-relaxed"
            />

            {/* Sleek Horizontal Intent Category Selector Bar right below the search input */}
            {(() => {
              const combinedPreviewText = [
                description,
                visualDetailsHint,
                quoteOrDialogueHint,
                eraOrYearHint,
              ]
                .filter(Boolean)
                .join(' ');
              const livePreviewDetected = detectClientPreviewCategory(
                combinedPreviewText,
                subjectCategory
              );
              const activeDetectedCategory =
                intentCategory === 'auto'
                  ? livePreviewDetected ||
                    (serpapiStatus?.resolvedCategory &&
                    serpapiStatus.resolvedCategory !== 'general'
                      ? serpapiStatus.resolvedCategory
                      : null)
                  : null;
              const detectedLabel = formatResolvedCategoryDisplayLabel(activeDetectedCategory);

              return (
                <div
                  data-testid="describe-intent-category-bar"
                  className="mt-2.5 p-2 rounded-lg bg-[#161513] border border-[#2E2C29] flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-[#8E8A82] mr-1">
                      Search Profile:
                    </span>
                    {INTENT_CATEGORY_OPTIONS.map((opt) => {
                      const isSelected = intentCategory === opt.id;
                      const isUnfiltered = opt.id === 'unfiltered';
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          data-testid={`describe-intent-cat-${opt.id}`}
                          onClick={() => handleSelectIntentCategory(opt.id)}
                          className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-all cursor-pointer ${
                            isSelected
                              ? isUnfiltered
                                ? 'bg-rose-500/20 text-rose-200 border-rose-400/60 font-semibold shadow-xs'
                                : 'bg-[#D97757] text-[#1A1917] border-[#D97757] font-semibold shadow-xs'
                              : 'bg-[#1D1C19] text-[#C7C4BC] hover:text-[#ECEAE4] border-[#33312E] hover:border-[#4A4742]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                    {intentCategory === 'general' && (
                      <button
                        type="button"
                        data-testid="describe-intent-cat-general"
                        onClick={() => handleSelectIntentCategory('auto')}
                        className="px-2.5 py-1 rounded-md text-xs font-semibold border bg-[#6B9E78]/20 text-[#CBE3D0] border-[#6B9E78]/50 cursor-pointer"
                        title="Click to return to Auto intent detection"
                      >
                        🌐 General (Pinned)
                      </button>
                    )}
                  </div>

                  {/* Detected Category Badge with 1-Click Reset to General */}
                  {intentCategory === 'auto' && activeDetectedCategory && detectedLabel && (
                    <button
                      type="button"
                      data-testid="describe-detected-category-badge"
                      onClick={() => handleSelectIntentCategory('general')}
                      title={
                        serpapiStatus?.intentReason
                          ? `${serpapiStatus.intentReason} — Click to reset to General`
                          : `Auto-detected ${detectedLabel} profile — Click to reset to General`
                      }
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono bg-[#6B9E78]/15 hover:bg-[#6B9E78]/25 text-[#CBE3D0] border border-[#6B9E78]/40 transition-colors cursor-pointer"
                    >
                      <span>Detected: {detectedLabel}</span>
                      <span className="text-[10px] text-[#A6A29A] underline decoration-dotted">
                        (Reset to General)
                      </span>
                    </button>
                  )}
                </div>
              );
            })()}
          </div>

          {/* Optional Clue Filters */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="bg-[#181715] border border-[#2E2C29] rounded-lg p-2.5">
              <label className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[#A6A29A] mb-1">
                <Eye className="w-3 h-3 text-[#D97757]" />
                Distinctive Visual Trait (Optional)
              </label>
              <input
                type="text"
                data-testid="describe-visual-hint-input"
                value={visualDetailsHint}
                onChange={(e) => setVisualDetailsHint(e.target.value)}
                placeholder="e.g., Gull-wing doors, red cheeks, green hood..."
                className="w-full bg-[#121110] border border-[#2E2C29] focus:border-[#D97757] rounded px-2.5 py-1.5 text-xs text-[#ECEAE4] placeholder-[#6E6B64] focus:outline-none"
              />
            </div>

            <div className="bg-[#181715] border border-[#2E2C29] rounded-lg p-2.5">
              <label className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[#A6A29A] mb-1">
                <Quote className="w-3 h-3 text-[#6B9E78]" />
                Remembered Quote / Lyric / Text (Optional)
              </label>
              <input
                type="text"
                data-testid="describe-quote-hint-input"
                value={quoteOrDialogueHint}
                onChange={(e) => setQuoteOrDialogueHint(e.target.value)}
                placeholder="e.g., Remembered line of dialogue, lyric, or caption..."
                className="w-full bg-[#121110] border border-[#2E2C29] focus:border-[#D97757] rounded px-2.5 py-1.5 text-xs text-[#ECEAE4] placeholder-[#6E6B64] focus:outline-none"
              />
            </div>

            <div className="bg-[#181715] border border-[#2E2C29] rounded-lg p-2.5">
              <label className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[#A6A29A] mb-1">
                <Calendar className="w-3 h-3 text-[#E5A93C]" />
                Approximate Era or Year (Optional)
              </label>
              <input
                type="text"
                data-testid="describe-era-hint-input"
                value={eraOrYearHint}
                onChange={(e) => setEraOrYearHint(e.target.value)}
                placeholder="e.g., 1980s, 1999, 2023..."
                className="w-full bg-[#121110] border border-[#2E2C29] focus:border-[#D97757] rounded px-2.5 py-1.5 text-xs text-[#ECEAE4] placeholder-[#6E6B64] focus:outline-none"
              />
            </div>
          </div>

          {/* Submit Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2 text-[11px] text-[#A6A29A]">
              <ShieldCheck className="w-3.5 h-3.5 text-[#6B9E78]" />
              <span>
                Queries real video &amp; web indexes directly ({engineMode}) and builds a complete Subject Forensic Dossier.
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Standard | Deep Search Toggle right next to Find Matches */}
              <div
                role="radiogroup"
                aria-label="Search Depth Mode"
                data-testid="describe-depth-toggle"
                className="inline-flex items-center p-0.5 rounded-lg bg-[#141311] border border-[#383632]"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={searchDepth === 'standard'}
                  data-testid="describe-depth-standard-btn"
                  onClick={() => handleSelectSearchDepth('standard')}
                  title="Standard Search (2–3 sub-query angles, up to 25 top matches)"
                  className={`px-2.5 py-1.5 rounded-md text-xs font-mono transition-colors cursor-pointer ${
                    searchDepth === 'standard'
                      ? 'bg-[#2C2A26] text-[#ECEAE4] font-semibold border border-[#4A4742]'
                      : 'text-[#A6A29A] hover:text-[#ECEAE4]'
                  }`}
                >
                  Standard
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={searchDepth === 'deep'}
                  data-testid="describe-depth-deep-btn"
                  onClick={() => handleSelectSearchDepth('deep')}
                  title="Deep Multi-Angle Fan-Out (4–5 sub-queries across pages & angles on SearXNG for 0 credits, up to 55 matches)"
                  className={`px-2.5 py-1.5 rounded-md text-xs font-mono transition-colors cursor-pointer ${
                    searchDepth === 'deep'
                      ? 'bg-[#D97757]/25 text-[#F4E3DC] font-semibold border border-[#D97757]/60'
                      : 'text-[#A6A29A] hover:text-[#ECEAE4]'
                  }`}
                >
                  Deep Search
                </button>
              </div>

              <button
                type="button"
                data-testid="describe-clear-btn"
                onClick={handleClearForm}
                className="px-3 py-2 rounded-lg text-xs font-medium bg-[#252422] hover:bg-[#2E2C29] text-[#A6A29A] hover:text-[#ECEAE4] border border-[#383632] transition-colors cursor-pointer"
              >
                Clear
              </button>
              <button
                type="submit"
                data-testid="run-description-search-btn"
                disabled={isSearching || !description.trim()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-[#D97757] hover:bg-[#C46547] disabled:opacity-45 text-[#1A1917] transition-all shadow-md cursor-pointer"
              >
                <Search className="w-3.5 h-3.5" />
                {isSearching ? 'Searching & Building Dossier...' : 'Find Matches'}
              </button>
            </div>
          </div>

          {/* 1-Click Example Subject Dossier Presets (Mirroring Standalone Image Example Photos) */}
          <div className="pt-2.5 border-t border-[#2A2824] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="px-1.5 py-0.5 rounded bg-[#E5A93C]/15 border border-[#E5A93C]/35 text-[#E5A93C] text-[10px] font-semibold">
                Example Subject Dossiers (1-Click):
              </span>
              {EXAMPLE_SUBJECT_PRESETS.map((preset, idx) => (
                <button
                  key={preset.id}
                  type="button"
                  data-testid={`describe-preset-btn-${preset.id}`}
                  onClick={() => handleApplyExampleSubjectPreset(preset)}
                  className={`px-2 py-0.5 rounded border transition-colors cursor-pointer ${
                    description.trim() === preset.description
                      ? 'bg-[#2C2A26] border-[#D97757] text-[#ECEAE4] font-semibold'
                      : 'bg-[#141311] hover:bg-[#2C2A26] border-[#312F2B] text-[#A6A29A] hover:text-[#ECEAE4]'
                  }`}
                >
                  Example #{idx + 1}: {preset.label}
                </button>
              ))}
            </div>
            <span className="text-[10px] text-[#6E6A63]">
              Full Subject Dossier + Live Web Intelligence
            </span>
          </div>
        </form>

        {/* Sleek Editorial 4-Step Progress Bar */}
        {isSearching && (
          <div
            data-testid="description-search-progress-bar"
            className="bg-[#181715] border border-[#33312E] rounded-xl p-3.5 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-2 h-2 rounded-full bg-[#D97757] animate-ping shrink-0" />
                <span className="text-xs font-medium text-[#ECEAE4] truncate">
                  {progressInfo.detailMessage}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="px-2 py-0.5 rounded bg-[#252422] border border-[#383632] text-[10px] font-mono text-[#A6A29A]">
                  {progressInfo.stepBadgeText}
                </span>
                <span className="text-xs font-mono font-semibold text-[#D97757] tabular-nums">
                  {Math.round(progressPercent)}%
                </span>
              </div>
            </div>

            {/* Smooth Continuous Overall Progress Bar */}
            <div className="h-1.5 w-full rounded-full bg-[#262421] overflow-hidden">
              <div
                data-testid="description-overall-progress-fill"
                className="h-full rounded-full bg-gradient-to-r from-[#D97757] via-[#E59866] to-[#6B9E78]"
                style={{
                  width: `${Math.max(2, Math.min(100, progressPercent))}%`,
                  transition: 'width 520ms cubic-bezier(0.22, 1, 0.36, 1)',
                }}
              />
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {progressInfo.steps.map((step) => {
                const isDone = step.status === 'completed';
                const isCurrent = step.status === 'active';
                const stageWidthPct =
                  typeof step.fillPercent === 'number'
                    ? step.fillPercent
                    : isDone
                      ? 100
                      : isCurrent
                        ? 66
                        : 0;
                return (
                  <div key={step.stepNumber} className="space-y-1">
                    <div className="h-1.5 w-full rounded-full bg-[#262421] overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          isDone
                            ? 'bg-[#6B9E78]'
                            : isCurrent
                              ? 'bg-[#D97757]'
                              : 'bg-transparent'
                        }`}
                        style={{
                          width: `${stageWidthPct}%`,
                          transition:
                            'width 520ms cubic-bezier(0.22, 1, 0.36, 1), background-color 350ms ease',
                        }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[10px] font-mono">
                      <span
                        className={
                          isCurrent
                            ? 'text-[#ECEAE4] font-semibold'
                            : isDone
                              ? 'text-[#6B9E78]'
                              : 'text-[#6E6B64]'
                        }
                      >
                        {step.shortLabel}
                      </span>
                      {isDone && <Check className="w-2.5 h-2.5 text-[#6B9E78]" />}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Clean Empty Slate when no description search has been run yet */}
        {!isSearching &&
          serpResults.length === 0 &&
          candidateEntities.length === 0 &&
          !geminiReport && (
            <div
              data-testid="describe-clean-slate-empty"
              className="rounded-xl bg-[#181715] border border-[#2E2C29] p-6 text-center space-y-2"
            >
              <p className="text-xs font-semibold text-[#ECEAE4]">
                Ready for Real SerpApi Video &amp; Web Search
              </p>
              <p className="text-xs text-[#A6A29A] max-w-lg mx-auto leading-relaxed">
                Select an engine above (<strong className="text-[#ECEAE4]">Google Videos</strong>,{' '}
                <strong className="text-[#ECEAE4]">Google Web</strong>,{' '}
                <strong className="text-[#ECEAE4]">Yandex Web</strong>, or{' '}
                <strong className="text-[#ECEAE4]">All Engines</strong>), describe the video or scene, and click{' '}
                <strong className="text-[#ECEAE4]">Find Matches</strong>.
              </p>
            </div>
          )}

        {/* Executed Queries & Accuracy Intent Gearing Bar */}
        {serpapiStatus && serpapiStatus.executedQueries.length > 0 && (
          <div
            data-testid="describe-executed-queries-bar"
            className="bg-[#181715] border border-[#2E2C29] rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
          >
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-mono uppercase tracking-wider text-[#A6A29A]">
                {serpapiStatus.smartQueryRewritten
                  ? 'Smart Rewritten Search Queries:'
                  : 'Executed Search Query:'}
              </span>
              {serpapiStatus.executedQueries.map((q, idx) => (
                <span
                  key={idx}
                  className="px-2 py-0.5 rounded bg-[#252422] border border-[#383632] text-[11px] font-mono text-[#D97757]"
                >
                  {q}
                </span>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
              <span
                data-testid="describe-depth-fresh-telemetry"
                className="px-2 py-0.5 rounded bg-[#22211E] border border-[#383632] text-[#ECEAE4] font-semibold"
              >
                Depth: {(serpapiStatus.searchDepth || searchDepth) === 'deep' ? 'Deep' : 'Standard'} · Round{' '}
                {serpapiStatus.searchRound || activeSearchRound} ·{' '}
                {serpapiStatus.anglesSearched || serpapiStatus.executedQueries.length} angles searched ·{' '}
                {serpapiStatus.freshResultsCount ?? serpResults.length} fresh results (
                {serpapiStatus.previouslySeenHiddenCount ?? 0} previously seen hidden)
              </span>
              {serpapiStatus.intentLabel && (
                <span
                  data-testid="describe-intent-gearing-badge"
                  className="px-2 py-0.5 rounded bg-[#6B9E78]/15 border border-[#6B9E78]/40 text-[#6B9E78] font-semibold"
                >
                  Accuracy Geared: {serpapiStatus.intentLabel}
                </span>
              )}
              {serpapiStatus.autoSafeSearchOff && (
                <span className="px-2 py-0.5 rounded bg-[#E5A93C]/15 border border-[#E5A93C]/40 text-[#E5A93C]">
                  SafeSearch Off Auto-Enabled
                </span>
              )}
              {typeof serpapiStatus.irrelevantFilteredCount === 'number' &&
                serpapiStatus.irrelevantFilteredCount > 0 && (
                  <span className="px-2 py-0.5 rounded bg-[#252422] border border-[#383632] text-[#A6A29A]">
                    {serpapiStatus.irrelevantFilteredCount} irrelevant filtered
                  </span>
                )}
            </div>
          </div>
        )}

        {/* Graceful End-of-Fresh-Results Notice */}
        {serpapiStatus?.exhaustedFreshResults && (
          <div
            data-testid="describe-exhausted-fresh-banner"
            className="rounded-xl bg-[#E5A93C]/12 border border-[#E5A93C]/40 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#F5D99B]"
          >
            <span className="font-mono">
              {serpapiStatus.exhaustedFreshMessage ||
                'Reached end of fresh results — click Reset Seen to view all'}
            </span>
            <button
              type="button"
              onClick={handleResetSeenForCurrentQuery}
              className="px-2.5 py-1 rounded bg-[#E5A93C]/20 hover:bg-[#E5A93C]/35 border border-[#E5A93C]/50 text-[#ECEAE4] text-[11px] font-mono font-semibold cursor-pointer"
            >
              Reset Seen
            </button>
          </div>
        )}

        {/* PRIMARY SECTION: Real Video & Web Result Cards */}
        {serpResults.length > 0 && (() => {
          const activeCategoryProfile =
            intentCategory !== 'auto'
              ? intentCategory
              : serpapiStatus?.resolvedCategory ||
                detectClientPreviewCategory(
                  [description, visualDetailsHint, quoteOrDialogueHint, eraOrYearHint]
                    .filter(Boolean)
                    .join(' ')
                ) ||
                'general';
          const dynamicTargetPlatformsSubtitle = getTargetPlatformsSubtitleForCategory(
            activeCategoryProfile,
            serpapiStatus?.targetPlatformsLabel
          );
          const queryStopWords = new Set([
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
          ]);
          const activeQueryTokens = Array.from(
            new Set(
              description
                .toLowerCase()
                .replace(/[^a-z0-9\s]+/g, ' ')
                .split(/\s+/)
                .filter((w) => (w.length >= 2 || /^\d+$/.test(w)) && !queryStopWords.has(w))
            )
          );
          const strictCoverageGate =
            activeQueryTokens.length === 2
              ? 1.0
              : activeQueryTokens.length >= 3
                ? 0.65
                : 0.5;

          const displayedSerpResults = serpResults.filter((item) => {
            const bestRawImage = item.imageUrl || item.previewImageUrl || item.thumbnail;
            const candidateChain = buildDescribeHighResThumbnailChain(
              bestRawImage,
              item.url,
              item.proxyImageUrl
            );
            const resolvedThumb = candidateChain.find((u) => !failedImageUrls[u]);
            if (hasThumbnailOnly && !resolvedThumb) {
              return false;
            }
            if (strictRelevance) {
              if (
                typeof item.keywordCoverage === 'number' &&
                item.keywordCoverage + 1e-6 < strictCoverageGate
              ) {
                return false;
              }
              if (
                item.keywordCoverage === undefined &&
                typeof item.relevanceScore === 'number' &&
                item.relevanceScore < 40
              ) {
                return false;
              }
            } else {
              if (typeof item.keywordCoverage === 'number' && item.keywordCoverage < 0.4) {
                return false;
              }
            }
            return true;
          });

          const effectiveSerpResults =
            displayedSerpResults.length > 0 || hasThumbnailOnly || strictRelevance
              ? displayedSerpResults
              : serpResults;

          const currentRoundNum = serpapiStatus?.searchRound || activeSearchRound || 1;
          const currentQuerySig =
            lastExecutedQueryKey ||
            buildSeenQueryKey(description.trim(), intentCategory, subjectCategory);
          const seenCountForCurrentQuery =
            seenUrlsByQuery[currentQuerySig]?.urls?.length ||
            serpapiStatus?.previouslySeenHiddenCount ||
            0;

          return (
            <div className="space-y-3.5" data-testid="describe-serpapi-results-section">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2E2C29] pb-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Video className="w-4 h-4 text-[#D97757]" />
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#ECEAE4]">
                    Live Video &amp; Web Results ({effectiveSerpResults.length}
                    {effectiveSerpResults.length !== serpResults.length
                      ? ` of ${serpResults.length}`
                      : ''}
                    )
                  </h3>
                  {currentRoundNum > 1 && (
                    <span
                      data-testid="describe-active-round-pill"
                      className="px-2 py-0.5 rounded bg-[#6B9E78]/20 border border-[#6B9E78]/50 text-[#CBE3D0] text-[10px] font-mono font-semibold"
                    >
                      Wave Round {currentRoundNum}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span
                    data-testid="describe-geared-toward-subtitle"
                    className="text-[11px] font-mono text-[#A6A29A]"
                  >
                    {dynamicTargetPlatformsSubtitle
                      ? `Geared toward ${dynamicTargetPlatformsSubtitle}`
                      : 'Direct relevance-ranked results — click any card to watch or open source'}
                  </span>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      data-testid="describe-load-fresh-wave-btn"
                      disabled={isSearching || !description.trim()}
                      onClick={handleLoadFreshWave}
                      title="Fetch brand-new unseen results from deeper pages & rotated query angles"
                      className="px-2.5 py-1 rounded-md text-[11px] font-mono font-semibold bg-[#D97757]/20 hover:bg-[#D97757]/30 text-[#F4E3DC] border border-[#D97757]/50 disabled:opacity-45 transition-colors cursor-pointer"
                    >
                      + Load Fresh Wave (Round {currentRoundNum + 1})
                    </button>
                    <button
                      type="button"
                      data-testid="describe-reset-seen-btn"
                      disabled={isSearching}
                      onClick={handleResetSeenForCurrentQuery}
                      title={`Clear seen URL history (${seenCountForCurrentQuery} tracked) for this query and reset to Round 1`}
                      className="px-2.5 py-1 rounded-md text-[11px] font-mono bg-[#22211E] hover:bg-[#2C2A26] text-[#C7C4BC] hover:text-[#ECEAE4] border border-[#383632] disabled:opacity-45 transition-colors cursor-pointer"
                    >
                      Reset Seen
                    </button>
                  </div>
                </div>
              </div>

              <div
                data-testid="describe-serpapi-results-grid"
                className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5"
              >
                {effectiveSerpResults.map((item, idx) => {
                  const cleanItemUrl = unwrapClientSearchRedirectUrl(item.url) || item.url;
                  const cardKey = `${item.id || cleanItemUrl}_${idx}`;
                  const bestRawImage = item.imageUrl || item.previewImageUrl || item.thumbnail;
                  const candidateChain = buildDescribeHighResThumbnailChain(
                    bestRawImage,
                    cleanItemUrl,
                    item.proxyImageUrl
                  );
                  const resolvedThumb = candidateChain.find((u) => !failedImageUrls[u]);
                  const hasThumb = Boolean(resolvedThumb);
                  const rawHost = extractCleanClientHostname(cleanItemUrl || item.domain);
                  const displayDomain = computeDisplayDomain(cleanItemUrl, item.domain);
                  const hostname = displayDomain || rawHost;
                  const resolvedPlatform = resolveCardPlatformBadge(cleanItemUrl, item.domain);
                  const engineBadgeMeta = getSearchEngineSourceBadgeMeta(
                    item,
                    serpapiStatus?.providerUsed
                  );
                  const faviconUrl = hostname
                    ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(hostname)}&sz=64`
                    : '';
                  const matchPercent = Math.max(
                    1,
                    Math.min(100, Math.round(item.relevanceScore ?? Math.max(68, 96 - idx * 3)))
                  );
                  const embedVideoUrl = resolveEmbeddableHdVideoUrl(cleanItemUrl, bestRawImage);
                  const previewTarget = resolveVideoPreviewTarget(cleanItemUrl);
                  const showPlayerBadge = previewTarget.kind !== 'unsupported';
                  const isPlayingInline =
                    activeInlineVideoCardId === cardKey && Boolean(embedVideoUrl);
                  const imgDims = resolvedThumb ? loadedImageDims[resolvedThumb] : undefined;
                  const hasLoadedThumb = Boolean(
                    hasThumb && resolvedThumb && imgDims && imgDims.w > 0
                  );
                  // Render normal-aspect thumbnails (naturalWidth >= 160 and ratio <= 2.4) full-bleed with object-cover;
                  // only use object-contain for extreme wide banners (ratio > 2.4) or small 120-159px thumbs.
                  const isUltraLowResThumb = Boolean(
                    imgDims &&
                      imgDims.w > 0 &&
                      (imgDims.w < 160 || (imgDims.h > 0 && imgDims.w / imgDims.h > 2.4))
                  );
                  const isHdPreviewEligible = Boolean(
                    hasLoadedThumb &&
                      !isUltraLowResThumb &&
                      imgDims &&
                      imgDims.w >= 480
                  );
                  const isUnfilteredNonBoostedSocialOrYt =
                    activeCategoryProfile === 'unfiltered' &&
                    (hostname === 'youtube.com' ||
                      hostname.endsWith('.youtube.com') ||
                      hostname === 'youtu.be' ||
                      hostname === 'instagram.com' ||
                      hostname.endsWith('.instagram.com') ||
                      hostname === 'x.com' ||
                      hostname.endsWith('.x.com') ||
                      hostname === 'twitter.com' ||
                      hostname.endsWith('.twitter.com'));
                  const showMatchedIntentBadge = Boolean(
                    item.intentMatched &&
                      !item.domainPenalized &&
                      !isUnfilteredNonBoostedSocialOrYt
                  );
                  const cleanCardChannel = stripClientSearchEngineNames([
                    item.channelOrAuthor,
                  ])[0];

                  return (
                    <div
                      key={cardKey}
                      data-testid={`describe-result-card-${idx}`}
                      className="rounded-xl overflow-hidden bg-[#181715] border border-[#2E2C29] hover:border-[#D97757]/60 flex flex-col justify-between transition-all shadow-md group"
                    >
                      <div>
                        {/* Video / Web 16:9 HD Thumbnail or Inline 1080p Video Player Header */}
                        <div className="relative aspect-video w-full bg-[#100F0E] border-b border-[#2A2825] overflow-hidden">
                          {isPlayingInline && embedVideoUrl ? (
                            <div className="relative w-full h-full bg-black">
                              <iframe
                                src={embedVideoUrl}
                                title={item.title}
                                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                                allowFullScreen
                                className="w-full h-full border-0"
                              />
                              <button
                                type="button"
                                onClick={() => setActiveInlineVideoCardId(null)}
                                className="absolute top-2 right-2 z-30 px-2 py-0.5 rounded bg-black/85 hover:bg-[#D97757] text-[#ECEAE4] hover:text-[#1A1917] border border-[#383632] text-[10px] font-mono font-semibold transition-colors cursor-pointer"
                              >
                                Close Player ✕
                              </button>
                            </div>
                          ) : (
                            <a
                              href={cleanItemUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => {
                                if (previewTarget.kind !== 'unsupported') {
                                  e.preventDefault();
                                  openPreviewAt(effectiveSerpResults, idx);
                                } else if (embedVideoUrl) {
                                  e.preventDefault();
                                  setActiveInlineVideoCardId(cardKey);
                                }
                              }}
                              className="relative w-full h-full block"
                            >
                              {hasThumb ? (
                                isUltraLowResThumb ? (
                                  <div
                                    data-testid={`describe-result-lowres-frame-${idx}`}
                                    className="w-full h-full flex flex-col items-center justify-center p-3 gap-1.5 bg-gradient-to-br from-[#1A1916] to-[#11100E]"
                                  >
                                    <div className="rounded-lg border border-[#33312E] bg-[#141311] p-1.5 shadow-inner flex items-center justify-center max-w-[220px] max-h-[118px] overflow-hidden">
                                      <img
                                        src={resolvedThumb}
                                        alt={item.title}
                                        loading="lazy"
                                        decoding="async"
                                        referrerPolicy="no-referrer"
                                        onLoad={(e) => {
                                          const nw = e.currentTarget.naturalWidth;
                                          const nh = e.currentTarget.naturalHeight;
                                          if (resolvedThumb && nw > 0 && nw < 120) {
                                            setFailedImageUrls((prev) => ({
                                              ...prev,
                                              [resolvedThumb]: true,
                                            }));
                                            return;
                                          }
                                          if (resolvedThumb && nw > 0) {
                                            setLoadedImageDims((prev) => ({
                                              ...prev,
                                              [resolvedThumb]: { w: nw, h: nh },
                                            }));
                                          }
                                        }}
                                        onError={() => {
                                          if (resolvedThumb) {
                                            setFailedImageUrls((prev) => ({
                                              ...prev,
                                              [resolvedThumb]: true,
                                            }));
                                          }
                                        }}
                                        className="max-w-full max-h-[100px] w-auto h-auto object-contain rounded"
                                      />
                                    </div>
                                    <span className="text-[10px] font-mono text-[#A6A29A] truncate max-w-full px-2">
                                      {resolvedPlatform}
                                    </span>
                                  </div>
                                ) : (
                                  <>
                                    {hasLoadedThumb && (
                                      <img
                                        src={resolvedThumb}
                                        alt=""
                                        aria-hidden="true"
                                        loading="lazy"
                                        referrerPolicy="no-referrer"
                                        onError={() => {
                                          if (resolvedThumb) {
                                            setFailedImageUrls((prev) => ({
                                              ...prev,
                                              [resolvedThumb]: true,
                                            }));
                                          }
                                        }}
                                        className="absolute inset-0 w-full h-full object-cover opacity-20 scale-105"
                                      />
                                    )}
                                    <img
                                      src={resolvedThumb}
                                      alt={item.title}
                                      loading="lazy"
                                      decoding="async"
                                      referrerPolicy="no-referrer"
                                      onLoad={(e) => {
                                        const nw = e.currentTarget.naturalWidth;
                                        const nh = e.currentTarget.naturalHeight;
                                        // Swap to clean fallback card only for tiny micro-icons (< 120px wide, <= 64x64) or YouTube 120x90 gray placeholder
                                        if (
                                          resolvedThumb &&
                                          nw > 0 &&
                                          (nw < 120 ||
                                            (nw <= 64 && nh <= 64) ||
                                            (nw <= 120 &&
                                              resolvedThumb.includes('ytimg.com') &&
                                              !resolvedThumb.includes('hqdefault.jpg')))
                                        ) {
                                          setFailedImageUrls((prev) => ({
                                            ...prev,
                                            [resolvedThumb]: true,
                                          }));
                                          return;
                                        }
                                        if (resolvedThumb && nw > 0) {
                                          setLoadedImageDims((prev) => ({
                                            ...prev,
                                            [resolvedThumb]: { w: nw, h: nh },
                                          }));
                                        }
                                      }}
                                      onError={() => {
                                        if (resolvedThumb) {
                                          setFailedImageUrls((prev) => ({
                                            ...prev,
                                            [resolvedThumb]: true,
                                          }));
                                        }
                                      }}
                                      className="relative z-10 w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                    />
                                  </>
                                )
                              ) : (
                                <div
                                  data-testid={`describe-result-thumb-fallback-${idx}`}
                                  className="w-full h-full flex flex-col items-center justify-center p-4 text-center gap-2 bg-gradient-to-br from-[#1A1916] to-[#121110]"
                                >
                                  <div className="w-11 h-11 rounded-xl bg-[#1F1E1B] border border-[#33312E] flex items-center justify-center shadow-inner">
                                    {faviconUrl ? (
                                      <img
                                        src={faviconUrl}
                                        alt={`${resolvedPlatform} favicon`}
                                        loading="lazy"
                                        referrerPolicy="no-referrer"
                                        className="w-6 h-6 object-contain rounded-sm"
                                        onError={(e) => {
                                          (e.currentTarget as HTMLImageElement).style.display =
                                            'none';
                                        }}
                                      />
                                    ) : (
                                      <Globe className="w-5 h-5 text-[#A6A29A]" />
                                    )}
                                  </div>
                                  <span className="text-xs font-mono font-semibold text-[#ECEAE4] truncate max-w-full">
                                    {resolvedPlatform}
                                  </span>
                                  <span className="text-[10px] font-mono text-[#A6A29A] line-clamp-1 max-w-full px-2">
                                    {item.title}
                                  </span>
                                </div>
                              )}

                              {/* Play Button Overlay for Video Results — hidden when a card has no loaded thumbnail or is in low-res/banner framed state */}
                              {hasLoadedThumb &&
                                !isUltraLowResThumb &&
                                (item.isVideo || Boolean(embedVideoUrl)) && (
                                  <div
                                    data-testid={`describe-result-play-overlay-${idx}`}
                                    className="absolute inset-0 z-20 flex items-center justify-center"
                                    onClick={(e) => {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      openPreviewAt(effectiveSerpResults, idx);
                                    }} >
                                    <div className="w-11 h-11 rounded-full bg-[#161513]/85 border border-[#D97757]/80 flex items-center justify-center shadow-lg group-hover:scale-110 group-hover:bg-[#D97757] transition-all">
                                      <Play className="w-4 h-4 text-[#ECEAE4] group-hover:text-[#1A1917] fill-current ml-0.5" />
                                    </div>
                                  </div>
                                )}

                              {/* Duration Badge */}
                              {item.duration && (
                                <div
                                  data-testid={`describe-result-duration-badge-${idx}`}
                                  className="absolute bottom-2 right-2 z-20 px-2 py-0.5 rounded bg-black/85 border border-[#383632] text-[10px] font-mono font-semibold text-[#ECEAE4] inline-flex items-center gap-1"
                                >
                                  <Clock className="w-2.5 h-2.5 text-[#D97757]" />
                                  <span>{item.duration}</span>
                                </div>
                              )}
                            </a>
                          )}

                          {/* Full-Res Lightbox Inspect Button — only shown when a real non-banner thumbnail loaded with naturalWidth >= 480 */}
                          {!isPlayingInline &&
                            hasLoadedThumb &&
                            resolvedThumb &&
                            isHdPreviewEligible && (
                              <button
                                type="button"
                                data-testid={`describe-result-hd-preview-btn-${idx}`}
                                onClick={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  setLightboxPhoto({
                                    url: resolvedThumb,
                                    title: item.title,
                                    subtitle: `${resolvedPlatform}${imgDims ? ` · ${imgDims.w}×${imgDims.h} px` : ''}`,
                                    primaryUrl: cleanItemUrl,
                                  });
                                }}
                                title="Inspect full-resolution preview"
                                className="absolute bottom-2 left-2 z-20 px-2 py-0.5 rounded bg-black/80 hover:bg-[#D97757] text-[#ECEAE4] hover:text-[#1A1917] border border-[#383632] text-[10px] font-mono transition-colors cursor-pointer"
                              >
                                HD Preview
                              </button>
                            )}
                        </div>

                        {/* Card Body (Badges moved out of thumbnail corner so pills never overlap image text) */}
                        <div className="p-3.5 space-y-2">
                          <div
                            data-testid={`describe-result-badges-row-${idx}`}
                            className="flex items-center justify-between gap-1.5 flex-wrap"
                          >
                            <div className="flex items-center gap-1 flex-wrap">
                              <span
                                data-testid={`describe-result-provider-pill-${idx}`}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-semibold border truncate max-w-[165px] ${engineBadgeMeta.badgeClassName}`}
                                title={`Search engine source: ${engineBadgeMeta.fullLabel}`}
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${engineBadgeMeta.dotClassName}`}
                                />
                                <span className="truncate">{engineBadgeMeta.fullLabel}</span>
                              </span>
                              <span
                                data-testid={`describe-result-match-pill-${idx}`}
                                className="px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold bg-[#181715] text-[#CBE3D0] border border-[#6B9E78]/50"
                              >
                                {matchPercent}% Match
                              </span>
                              {(item.isFresh || (item.searchRound && item.searchRound > 1)) && (
                                <span
                                  data-testid={`describe-result-new-pill-${idx}`}
                                  className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-400/50"
                                >
                                  NEW
                                </span>
                              )}
                              {isHdPreviewEligible && (
                                <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-[#6B9E78]/90 text-[#121110]">
                                  HD
                                </span>
                              )}
                              {showPlayerBadge && (
                                <span
                                  data-testid={`describe-result-inapp-player-badge-${idx}`}
                                  className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-[#14151A] text-[#D4A853] border border-[#D4A853]/50"
                                >
                                  In-App Player
                                </span>
                              )}
                              {showMatchedIntentBadge && (
                                <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-semibold bg-[#181715] text-[#6B9E78] border border-[#6B9E78]/50">
                                  Matched Intent
                                </span>
                              )}
                            </div>

                            {item.publishedDate && (
                              <span className="text-[10px] font-mono text-[#8E8A82] shrink-0">
                                {item.publishedDate}
                              </span>
                            )}
                          </div>

                          <div
                            data-testid={`describe-result-domain-row-${idx}`}
                            className="flex items-center justify-between gap-2 text-[11px] font-mono"
                          >
                            <span
                              data-testid={`describe-result-platform-pill-${idx}`}
                              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#141311] text-[#ECEAE4] border border-[#33312E] truncate max-w-[200px]"
                              title={`Platform: ${resolvedPlatform}`}
                            >
                              {faviconUrl ? (
                                <img
                                  src={faviconUrl}
                                  alt={`${resolvedPlatform} icon`}
                                  data-testid={`describe-result-favicon-${idx}`}
                                  loading="lazy"
                                  referrerPolicy="no-referrer"
                                  className="w-3.5 h-3.5 object-contain rounded-sm shrink-0"
                                  onError={(e) => {
                                    (e.currentTarget as HTMLImageElement).style.display = 'none';
                                  }}
                                />
                              ) : (
                                <Globe className="w-3.5 h-3.5 text-[#A6A29A] shrink-0" />
                              )}
                              <span className="truncate font-semibold text-[#D97757]">
                                {resolvedPlatform}
                              </span>
                            </span>
                            {cleanCardChannel &&
                              cleanCardChannel.toLowerCase() !== resolvedPlatform.toLowerCase() && (
                                <span className="text-[10px] text-[#A6A29A] truncate">
                                  {cleanCardChannel}
                                </span>
                              )}
                          </div>

                          <div className="flex items-start justify-between gap-2">
                            <a
                              href={cleanItemUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="block flex-1 min-w-0 group-hover:text-[#D97757] transition-colors"
                            >
                              <h4
                                data-testid={`describe-result-title-${idx}`}
                                className="text-xs font-semibold text-[#ECEAE4] leading-snug line-clamp-2"
                              >
                                {item.title}
                              </h4>
                            </a>
                            <span
                              data-testid={`describe-result-title-source-badge-${idx}`}
                              title={`Indexed via ${engineBadgeMeta.fullLabel}`}
                              className={`shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-mono font-semibold border ${engineBadgeMeta.badgeClassName}`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full shrink-0 ${engineBadgeMeta.dotClassName}`}
                              />
                              <span>{engineBadgeMeta.shortLabel}</span>
                            </span>
                          </div>

                          {item.snippet && (
                            <p className="text-[11px] text-[#C7C4BC] leading-relaxed line-clamp-3">
                              {item.snippet}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Direct Clickable Link Footer */}
                      <div className="px-3.5 py-2.5 border-t border-[#2A2825] bg-[#161513]/70 flex items-center justify-between gap-2">
                        <a
                          href={cleanItemUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          data-testid={`describe-result-link-${idx}`}
                          className="inline-flex items-center gap-1.5 text-[11px] font-mono font-semibold text-[#D97757] hover:underline truncate"
                        >
                          <span>{item.isVideo ? 'Watch Video' : 'Open Source'}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                        
                          <button
                            type="button"
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              openPreviewAt(effectiveSerpResults, idx);
                            }}
                            data-testid={`describe-result-preview-btn-${idx}`}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-mono font-semibold border border-[#D4A853]/50 text-[#D4A853] bg-[#14151A] hover:bg-[#D4A853]/10 transition-colors cursor-pointer shrink-0"
                          >
                            Preview
                          </button>
                        
                        <span className="text-[10px] font-mono text-[#6E6B64] truncate max-w-[140px]">
                          #{idx + 1}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}

        {/* Fallback Candidate Entities Grid (Only shown when SerpApi is unavailable / returns 0 results) */}
        {serpResults.length === 0 && candidateEntities.length > 0 && (
          <div className="space-y-4" data-testid="description-candidate-matches">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2E2C29] pb-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#D97757]" />
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#ECEAE4]">
                  Fallback Candidate Matches ({candidateEntities.length})
                </h3>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
              {candidateEntities.map((entity, idx) => {
                const isPrimary = idx === 0;
                const validPhotos = Array.from(
                  new Set(
                    [
                      ...(entity.thumbnailUrl ? [entity.thumbnailUrl] : []),
                      ...(entity.imageGallery || []),
                    ].filter((u) => Boolean(u && !failedImageUrls[u]))
                  )
                );
                const selectedIdx = Math.min(
                  activePhotoIndexByCard[entity.id] ?? 0,
                  Math.max(0, validPhotos.length - 1)
                );
                const activePhotoUrl = validPhotos[selectedIdx];
                const entityHostname = extractHostnameForFavicon(entity.primaryUrl);
                const entityFriendlyLabel = formatFriendlyDomainLabel(entity.primaryUrl);

                return (
                  <div
                    key={`${entity.id}_${idx}`}
                    data-testid={`description-candidate-card-${idx + 1}`}
                    className={`rounded-xl overflow-hidden border flex flex-col justify-between transition-all ${
                      isPrimary
                        ? 'bg-[#1D1B18] border-[#D97757]/60 shadow-lg'
                        : 'bg-[#181715] border-[#2E2C29]'
                    }`}
                  >
                    <div>
                      <div className="relative h-44 w-full bg-[#121110] border-b border-[#2A2825] overflow-hidden">
                        {activePhotoUrl ? (
                          <img
                            src={activePhotoUrl}
                            alt={entity.name}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setFailedImageUrls((prev) => ({
                                ...prev,
                                [activePhotoUrl]: true,
                              }))
                            }
                            className="w-full h-full object-contain p-2"
                          />
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center gap-2 bg-gradient-to-br from-[#1A1916] to-[#121110]">
                            <img
                              src={`https://www.google.com/s2/favicons?domain=${entityHostname}&sz=64`}
                              alt={`${entityFriendlyLabel} favicon`}
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              className="w-7 h-7 object-contain rounded-sm"
                              onError={(e) => {
                                (e.currentTarget as HTMLImageElement).style.display = 'none';
                              }}
                            />
                            <span className="text-xs font-mono font-semibold text-[#ECEAE4]">
                              {entityFriendlyLabel}
                            </span>
                          </div>
                        )}
                      </div>
                      <div className="p-3.5 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="text-sm font-semibold text-[#ECEAE4]">{entity.name}</h4>
                          <span className="px-1.5 py-0.5 rounded bg-[#6B9E78]/15 border border-[#6B9E78]/40 text-[10px] font-mono text-[#CBE3D0] shrink-0">
                            {entity.confidencePercent}% Match
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 text-[11px] font-mono text-[#D97757]">
                          <img
                            src={`https://www.google.com/s2/favicons?domain=${entityHostname}&sz=64`}
                            alt=""
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="w-3.5 h-3.5 object-contain rounded-sm shrink-0"
                            onError={(e) => {
                              (e.currentTarget as HTMLImageElement).style.display = 'none';
                            }}
                          />
                          <span className="truncate">
                            {entityFriendlyLabel} · {entity.creatorOrOrigin} · {entity.releaseYearOrEra}
                          </span>
                        </div>
                        <p className="text-xs text-[#C7C4BC] leading-relaxed">
                          {entity.whyItMatches}
                        </p>
                      </div>
                    </div>
                    <div className="px-3.5 py-2.5 border-t border-[#2A2825] bg-[#161513]/60 flex items-center justify-between">
                      <a
                        href={entity.primaryUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[#D97757] hover:underline"
                      >
                        Open Link
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Search Engine Subject Forensic Dossier (Mirroring Standalone Image Forensic Dossier) */}
        {geminiReport && (() => {
          const subjectAutoTags =
            geminiReport.contentAutoTags ||
            computeVideoContentAutoTags({
              geminiReport,
              videoFilename: description.trim() || geminiReport.likelyTitle || 'subject-search',
            });
          const subjectWebIntel =
            geminiReport.webIntelligence || buildEnrichedWebIntelligence(geminiReport);
          const confScore = geminiReport.confidenceScore ?? 92;
          const confLevel =
            confScore >= 80 ? 'High' : confScore >= 60 ? 'Medium' : 'Exploratory';

          return (
            <div
              data-testid="describe-findings-dossier"
              className="pt-4 border-t border-[#2E2C29] space-y-4"
            >
              <div className="bg-[#181715] border border-[#2E2C29] rounded-xl p-5 space-y-4">
                {/* Attribution Header & Executive Summary */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#262421]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono uppercase tracking-wider bg-[#D97757]/15 text-[#D97757] border border-[#D97757]/30">
                      Search Engine Subject Forensic Dossier
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold border ${
                        confLevel === 'High'
                          ? 'bg-[#6B9E78]/15 text-[#6B9E78] border-[#6B9E78]/30'
                          : confLevel === 'Medium'
                          ? 'bg-[#E5A93C]/15 text-[#E5A93C] border-[#E5A93C]/30'
                          : 'bg-[#A6A29A]/15 text-[#A6A29A] border-[#A6A29A]/30'
                      }`}
                    >
                      Confidence: {confLevel} ({confScore}%)
                    </span>
                    {subjectAutoTags && (
                      <span
                        data-testid="describe-subject-category-badge"
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-medium bg-[#1F1E1B] text-[#ECEAE4] border border-[#383632]"
                        title={`Secondary tags: ${subjectAutoTags.secondaryTags.join(', ')}`}
                      >
                        <Tag className="w-3 h-3 text-[#D97757]" />
                        <span>{subjectAutoTags.primaryCategory}</span>
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-mono text-[#6B9E78] flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Provenance Verified
                    </span>
                    <button
                      type="button"
                      data-testid="copy-describe-dossier-btn"
                      onClick={() => void handleCopyDescribeDossierMarkdown()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#22211E] hover:bg-[#2C2A26] border border-[#383632] text-[10px] font-mono text-[#ECEAE4] transition-colors cursor-pointer"
                    >
                      {describeDossierCopied ? (
                        <>
                          <Check className="w-3 h-3 text-[#6B9E78]" />
                          <span className="text-[#6B9E78]">Copied Dossier</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3 text-[#D97757]" />
                          <span>Copy Subject Dossier</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <h3
                    data-testid="describe-dossier-title"
                    className="text-lg font-serif-editorial font-semibold text-[#ECEAE4]"
                  >
                    {geminiReport.likelyTitle}
                  </h3>
                  <p
                    data-testid="describe-dossier-creator"
                    className="text-xs font-mono text-[#A6A29A] mt-0.5"
                  >
                    Attributed Creator / Source:{' '}
                    <span className="text-[#ECEAE4]">{geminiReport.likelyCreatorOrSource}</span>
                  </p>
                </div>

                <p
                  data-testid="describe-dossier-summary"
                  className="text-xs text-[#C7C4BC] leading-relaxed"
                >
                  {geminiReport.executiveSummary}
                </p>

                {/* Subject Provenance & Source Verification Assessment */}
                {geminiReport.authenticityAssessment && (
                  <div
                    data-testid="describe-authenticity-assessment"
                    className="p-3 rounded-lg bg-[#22211E] border border-[#33312E] flex items-start gap-2.5"
                  >
                    <Sparkles className="w-4 h-4 text-[#E5A93C] shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <span className="block text-[10px] font-mono uppercase tracking-wider text-[#E5A93C]">
                        Subject Provenance &amp; Source Verification Assessment
                      </span>
                      <p className="text-xs text-[#ECEAE4] leading-relaxed">
                        {geminiReport.authenticityAssessment}
                      </p>
                    </div>
                  </div>
                )}

                {/* 3-Column Evidence Breakdown (Mirroring Standalone Image Forensic Dossier) */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2">
                  {/* Col 1: Detected Subject Entities, Clues & Quotes */}
                  <div
                    data-testid="describe-dossier-clues-col"
                    className="p-3 rounded-lg bg-[#1F1E1B] border border-[#2E2C29] space-y-2.5"
                  >
                    <h4 className="text-[11px] font-mono uppercase tracking-wider text-[#D97757] font-semibold">
                      Detected Subject Entities, Traits &amp; Quotes
                    </h4>

                    {stripClientSearchEngineNames(geminiReport.visibleTextAndLogos || []).length >
                      0 && (
                      <div className="space-y-1">
                        <span className="block text-[10px] font-mono text-[#A6A29A]">
                          Key Identifiers / Channels / Logos:
                        </span>
                        <div className="flex flex-wrap gap-1">
                          {stripClientSearchEngineNames(geminiReport.visibleTextAndLogos || []).map(
                            (txt, idx) => (
                              <span
                                key={idx}
                                className="px-2 py-0.5 rounded bg-[#2A2825] border border-[#383632] text-[10px] font-mono text-[#ECEAE4]"
                              >
                                {txt}
                              </span>
                            )
                          )}
                        </div>
                      </div>
                    )}

                    {(geminiReport.spokenQuotesOrLyrics || []).length > 0 && (
                      <div className="space-y-1 pt-1 border-t border-[#262421]">
                        <span className="block text-[10px] font-mono text-[#A6A29A]">
                          Notable Quotes / Dialogue / Context:
                        </span>
                        <ul className="space-y-1">
                          {geminiReport.spokenQuotesOrLyrics!.slice(0, 3).map((quote, idx) => (
                            <li
                              key={idx}
                              className="text-[11px] italic text-[#ECEAE4] bg-[#262421]/60 px-2 py-1 rounded border-l-2 border-[#D97757]"
                            >
                              &ldquo;{quote}&rdquo;
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <div className="space-y-1.5 text-[11px] text-[#C7C4BC] pt-1 border-t border-[#262421]">
                      {stripClientSearchEngineNames(
                        geminiReport.visualClues?.peopleOrCharacters || []
                      ).length > 0 && (
                        <div>
                          <span className="font-mono text-[10px] text-[#A6A29A]">Subjects: </span>
                          {stripClientSearchEngineNames(
                            geminiReport.visualClues?.peopleOrCharacters || []
                          ).join(' · ')}
                        </div>
                      )}
                      {stripClientSearchEngineNames(
                        geminiReport.visualClues?.locationsOrSettings || []
                      ).length > 0 && (
                        <div>
                          <span className="font-mono text-[10px] text-[#A6A29A]">Setting: </span>
                          {stripClientSearchEngineNames(
                            geminiReport.visualClues?.locationsOrSettings || []
                          ).join(' · ')}
                        </div>
                      )}
                      {stripClientSearchEngineNames(
                        geminiReport.visualClues?.mediaOrGameElements || []
                      ).length > 0 && (
                        <div>
                          <span className="font-mono text-[10px] text-[#A6A29A]">Medium: </span>
                          {stripClientSearchEngineNames(
                            geminiReport.visualClues?.mediaOrGameElements || []
                          ).join(' · ')}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Col 2: Grounded Web Origins & Suggested Searches */}
                  <div
                    data-testid="describe-dossier-grounded-col"
                    className="p-3 rounded-lg bg-[#1F1E1B] border border-[#2E2C29] space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-[11px] font-mono uppercase tracking-wider text-[#D97757] font-semibold">
                        Grounded Web Origins &amp; Queries
                      </h4>
                      <span className="text-[10px] font-mono text-[#A6A29A]">
                        {groundedLinks.length} links
                      </span>
                    </div>

                    <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                      {groundedLinks.map((link, idx) => {
                        const linkHost = extractHostnameForFavicon(link.uri, link.domain);
                        const linkFriendlyDomain = formatFriendlyDomainLabel(link.uri, link.domain);
                        return (
                          <a
                            key={idx}
                            href={link.uri}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block p-2 rounded bg-[#262421] hover:bg-[#2F2D29] border border-[#33312E] hover:border-[#D97757]/40 transition-colors"
                          >
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="text-[11px] font-medium text-[#ECEAE4] line-clamp-1">
                                {link.title}
                              </span>
                              <ExternalLink className="w-3 h-3 text-[#D97757] shrink-0" />
                            </div>
                            <div className="flex items-center gap-1.5 mt-1">
                              <img
                                src={`https://www.google.com/s2/favicons?domain=${linkHost}&sz=64`}
                                alt={`${linkFriendlyDomain} icon`}
                                loading="lazy"
                                referrerPolicy="no-referrer"
                                className="w-3.5 h-3.5 object-contain rounded-sm shrink-0"
                                onError={(e) => {
                                  (e.currentTarget as HTMLImageElement).style.display = 'none';
                                }}
                              />
                              <span className="text-[10px] font-mono text-[#A6A29A] truncate">
                                {linkFriendlyDomain}
                              </span>
                            </div>
                          </a>
                        );
                      })}
                    </div>

                    {(geminiReport.searchQueriesSuggested || []).length > 0 && (
                      <div className="pt-1.5 border-t border-[#2E2C29] space-y-1.5">
                        <span className="block text-[10px] font-mono text-[#A6A29A]">
                          1-Click Verification &amp; Pivot Searches:
                        </span>
                        <div className="flex flex-wrap gap-1">
                          {geminiReport.searchQueriesSuggested.map((q, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => void handleRunDescriptionSearch(undefined, q)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#262421] hover:bg-[#32302B] border border-[#383632] hover:border-[#D97757]/50 text-[10px] font-mono text-[#D97757] transition-colors cursor-pointer"
                              title="Click to re-run description search with this query"
                            >
                              <Search className="w-2.5 h-2.5" />
                              <span className="truncate max-w-[175px]">{q}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Col 3: Visual & Video Web Matches */}
                  <div
                    data-testid="describe-dossier-matches-col"
                    className="p-3 rounded-lg bg-[#1F1E1B] border border-[#2E2C29] space-y-2.5"
                  >
                    <h4 className="text-[11px] font-mono uppercase tracking-wider text-[#D97757] font-semibold">
                      Top Video &amp; Visual Web Matches (
                      {serpResults.length > 0 ? serpResults.length : lensMatches.length})
                    </h4>
                    <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                      {serpResults.length > 0
                        ? serpResults.slice(0, 6).map((item, idx) => {
                            const cleanMiniUrl =
                              unwrapClientSearchRedirectUrl(item.url) || item.url;
                            const miniHost = extractHostnameForFavicon(
                              cleanMiniUrl,
                              item.domain
                            );
                            const miniPlatform = formatFriendlyDomainLabel(
                              cleanMiniUrl || item.domain,
                              item.platform
                            );
                            const miniBadgeMeta = getSearchEngineSourceBadgeMeta(
                              item,
                              serpapiStatus?.providerUsed
                            );
                            const miniThumbValid =
                              item.thumbnail && !failedImageUrls[item.thumbnail];
                            return (
                              <a
                                key={item.id || idx}
                                href={cleanMiniUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-center gap-2.5 p-2 rounded bg-[#262421] hover:bg-[#2F2D29] border border-[#33312E] hover:border-[#D97757]/40 transition-colors"
                              >
                                {miniThumbValid ? (
                                  <img
                                    src={item.thumbnail}
                                    alt={item.title}
                                    loading="lazy"
                                    referrerPolicy="no-referrer"
                                    className="w-11 h-11 rounded object-cover border border-[#383632] shrink-0"
                                    onError={() => {
                                      if (item.thumbnail) {
                                        setFailedImageUrls((prev) => ({
                                          ...prev,
                                          [item.thumbnail!]: true,
                                        }));
                                      }
                                    }}
                                  />
                                ) : (
                                  <div className="w-11 h-11 rounded bg-[#181715] border border-[#383632] flex flex-col items-center justify-center shrink-0 p-1">
                                    <img
                                      src={`https://www.google.com/s2/favicons?domain=${miniHost}&sz=64`}
                                      alt={`${miniPlatform} favicon`}
                                      loading="lazy"
                                      referrerPolicy="no-referrer"
                                      className="w-4 h-4 object-contain"
                                      onError={(e) => {
                                        (e.currentTarget as HTMLImageElement).style.display =
                                          'none';
                                      }}
                                    />
                                    <span className="text-[8px] font-mono text-[#A6A29A] truncate max-w-full">
                                      {miniPlatform}
                                    </span>
                                  </div>
                                )}
                                <div className="min-w-0 flex-1 space-y-0.5">
                                  <div className="flex items-center justify-between gap-1.5">
                                    <span className="text-[11px] font-medium text-[#ECEAE4] line-clamp-1">
                                      {item.title}
                                    </span>
                                    <span
                                      className={`shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-mono font-semibold border ${miniBadgeMeta.badgeClassName}`}
                                    >
                                      <span
                                        className={`w-1 h-1 rounded-full ${miniBadgeMeta.dotClassName}`}
                                      />
                                      <span>{miniBadgeMeta.shortLabel}</span>
                                    </span>
                                  </div>
                                  <div className="flex items-center justify-between gap-1.5 text-[10px] font-mono text-[#A6A29A]">
                                    <span className="inline-flex items-center gap-1 truncate">
                                      <img
                                        src={`https://www.google.com/s2/favicons?domain=${miniHost}&sz=64`}
                                        alt=""
                                        loading="lazy"
                                        referrerPolicy="no-referrer"
                                        className="w-3 h-3 object-contain rounded-sm shrink-0"
                                        onError={(e) => {
                                          (e.currentTarget as HTMLImageElement).style.display =
                                            'none';
                                        }}
                                      />
                                      <span className="truncate text-[#D97757] font-semibold">
                                        {miniPlatform}
                                      </span>
                                      {item.channelOrAuthor &&
                                      item.channelOrAuthor.toLowerCase() !==
                                        miniPlatform.toLowerCase() ? (
                                        <span className="truncate">· {item.channelOrAuthor}</span>
                                      ) : null}
                                    </span>
                                    {item.duration && (
                                      <span className="text-[#6B9E78] shrink-0">
                                        {item.duration}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </a>
                            );
                          })
                        : lensMatches.slice(0, 6).map((m, idx) => {
                            const miniHost = extractHostnameForFavicon(m.domain || m.url, m.domain);
                            const miniFriendlyDomain = formatFriendlyDomainLabel(
                              m.url || m.domain,
                              m.platform
                            );
                            const miniThumbValid = m.thumbnail && !failedImageUrls[m.thumbnail];
                            return (
                              <a
                                key={idx}
                                href={m.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-center gap-2.5 p-2 rounded bg-[#262421] hover:bg-[#2F2D29] border border-[#33312E] hover:border-[#D97757]/40 transition-colors"
                              >
                                {miniThumbValid ? (
                                  <img
                                    src={m.thumbnail}
                                    alt={m.title}
                                    className="w-11 h-11 rounded object-cover border border-[#383632] shrink-0"
                                    onError={() => {
                                      if (m.thumbnail) {
                                        setFailedImageUrls((prev) => ({
                                          ...prev,
                                          [m.thumbnail!]: true,
                                        }));
                                      }
                                    }}
                                  />
                                ) : (
                                  <div className="w-11 h-11 rounded bg-[#181715] border border-[#383632] flex flex-col items-center justify-center shrink-0 p-1">
                                    <img
                                      src={`https://www.google.com/s2/favicons?domain=${miniHost}&sz=64`}
                                      alt={`${miniFriendlyDomain} favicon`}
                                      className="w-4 h-4 object-contain"
                                      onError={(e) => {
                                        (e.currentTarget as HTMLImageElement).style.display =
                                          'none';
                                      }}
                                    />
                                    <span className="text-[8px] font-mono text-[#A6A29A] truncate max-w-full">
                                      {miniFriendlyDomain}
                                    </span>
                                  </div>
                                )}
                                <div className="min-w-0 flex-1 space-y-0.5">
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="text-[11px] font-medium text-[#ECEAE4] line-clamp-1">
                                      {m.title}
                                    </span>
                                    <span className="text-[10px] font-mono text-[#6B9E78] shrink-0">
                                      {m.verifiedVisualMatchPercent ??
                                        Math.round((m.similarityScore ?? 0.94) * 100)}
                                      %
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-1 text-[10px] font-mono text-[#A6A29A] truncate">
                                    <img
                                      src={`https://www.google.com/s2/favicons?domain=${miniHost}&sz=64`}
                                      alt=""
                                      className="w-3 h-3 object-contain rounded-sm shrink-0"
                                      onError={(e) => {
                                        (e.currentTarget as HTMLImageElement).style.display =
                                          'none';
                                      }}
                                    />
                                    <span className="truncate text-[#D97757] font-semibold">
                                      {miniFriendlyDomain}
                                    </span>
                                  </div>
                                </div>
                              </a>
                            );
                          })}
                    </div>
                  </div>
                </div>

                {/* Expanded Web Intelligence & Cross-Platform Footprint */}
                {subjectWebIntel && (
                  <div
                    data-testid="describe-web-intelligence"
                    className="pt-3 border-t border-[#2E2C29] space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <Globe className="w-3.5 h-3.5 text-[#D97757]" />
                        <h4 className="text-[11px] font-mono uppercase tracking-wider text-[#ECEAE4] font-semibold">
                          Expanded Web Intelligence &amp; Online Footprint
                        </h4>
                      </div>
                      <span className="text-[10px] font-mono text-[#A6A29A]">
                        Release Context · Key Credits · Multi-Platform Search Links
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                      <div className="p-2.5 rounded-lg bg-[#1F1E1B] border border-[#2E2C29]">
                        <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase text-[#A6A29A] mb-1">
                          <Calendar className="w-3 h-3 text-[#D97757]" />
                          <span>First Seen / Release Date</span>
                        </div>
                        <p className="text-xs font-medium text-[#ECEAE4]">
                          {subjectWebIntel.firstSeenOrReleaseDate}
                        </p>
                        <p className="text-[11px] font-mono text-[#A6A29A] mt-0.5">
                          Distributor: {subjectWebIntel.officialDistributorOrNetwork}
                        </p>
                      </div>

                      <div className="p-2.5 rounded-lg bg-[#1F1E1B] border border-[#2E2C29]">
                        <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase text-[#A6A29A] mb-1">
                          <Film className="w-3 h-3 text-[#D97757]" />
                          <span>Format &amp; Genre</span>
                        </div>
                        <p className="text-xs font-medium text-[#ECEAE4]">
                          {subjectWebIntel.mediaFormatAndGenre}
                        </p>
                      </div>

                      <div className="p-2.5 rounded-lg bg-[#1F1E1B] border border-[#2E2C29]">
                        <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase text-[#A6A29A] mb-1">
                          <Users className="w-3 h-3 text-[#D97757]" />
                          <span>Cast &amp; Key Credits</span>
                        </div>
                        <p className="text-[11px] text-[#ECEAE4] line-clamp-2">
                          {stripClientSearchEngineNames(
                            subjectWebIntel.castAndKeyCredits || []
                          ).join(' · ') || geminiReport.likelyCreatorOrSource}
                        </p>
                      </div>
                    </div>

                    {subjectWebIntel.publicReceptionOrViralContext && (
                      <div className="p-2.5 rounded-lg bg-[#1F1E1B] border border-[#2E2C29] flex items-start gap-2">
                        <Newspaper className="w-3.5 h-3.5 text-[#D97757] shrink-0 mt-0.5" />
                        <div className="text-xs text-[#C7C4BC] leading-relaxed">
                          <span className="font-mono text-[10px] uppercase tracking-wider text-[#A6A29A] block mb-0.5">
                            Web Circulation &amp; Public Reception
                          </span>
                          {subjectWebIntel.publicReceptionOrViralContext}
                        </div>
                      </div>
                    )}

                    {(subjectWebIntel.crossPlatformFootprint || []).length > 0 && (
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-7 gap-2">
                        {subjectWebIntel.crossPlatformFootprint.map((fp, idx) => (
                          <a
                            key={idx}
                            href={fp.searchUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-2 rounded-lg bg-[#1F1E1B] hover:bg-[#282622] border border-[#2E2C29] hover:border-[#D97757]/50 transition-colors flex flex-col justify-between gap-1 group"
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[11px] font-mono font-semibold text-[#ECEAE4] group-hover:text-[#D97757]">
                                {fp.platform}
                              </span>
                              <ExternalLink className="w-2.5 h-2.5 text-[#A6A29A] group-hover:text-[#D97757] shrink-0" />
                            </div>
                            <span className="text-[10px] text-[#A6A29A] line-clamp-1">
                              {fp.status} · {fp.matchCountEstimate}
                            </span>
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })()}
      </div>

      {/* Full-Resolution Photo Lightbox Modal */}
      {lightboxPhoto && (
        <div
          data-testid="describe-photo-lightbox"
          onClick={() => setLightboxPhoto(null)}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#1A1917] border border-[#383632] rounded-xl max-w-2xl w-full overflow-hidden shadow-2xl"
          >
            <div className="px-4 py-3 border-b border-[#2E2C29] flex items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-semibold text-[#ECEAE4]">
                  {lightboxPhoto.title}
                </h4>
                <p className="text-[11px] font-mono text-[#A6A29A]">
                  {lightboxPhoto.subtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLightboxPhoto(null)}
                className="px-2.5 py-1 rounded bg-[#252422] hover:bg-[#33312E] text-xs font-mono text-[#ECEAE4] cursor-pointer"
              >
                Close
              </button>
            </div>
            <div className="bg-[#100F0E] max-h-[65vh] flex items-center justify-center p-4">
              <img
                src={lightboxPhoto.url}
                alt={lightboxPhoto.title}
                className="max-h-[58vh] w-auto object-contain rounded"
              />
            </div>
            <div className="px-4 py-2.5 border-t border-[#2E2C29] bg-[#161513] flex items-center justify-between gap-2">
              <a
                href={lightboxPhoto.primaryUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-mono text-[#D97757] hover:underline"
              >
                Open Original Source Page
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <a
                href={lightboxPhoto.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-mono text-[#A6A29A] hover:text-[#ECEAE4]"
              >
                Open Raw Image URL
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>
      )}

      {/* In-App Video Preview Modal */}
      {previewIndex !== null && previewItems && (
  <SearchVideoPreviewModal
    results={previewItems}
    currentIndex={previewIndex}
    onChangeIndex={setPreviewIndex}
    onClose={() => {
      setPreviewIndex(null);
      setPreviewItems(null);
    }}
  />
)}
    </section>
  );
};
