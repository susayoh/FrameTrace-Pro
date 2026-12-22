/**
 * src/components/quicksearch/quickTabTypes.ts
 * Shared types, constants, blocked-domain filtering, URL/date/favicon helpers,
 * and media deduplication utilities for GoogleQuickTab.
 */

export type QuickTab = 'all' | 'images' | 'videos' | 'news';

export type QuickCategory =
  | 'auto'
  | 'anime'
  | 'movies_tv'
  | 'gaming'
  | 'music'
  | 'social'
  | 'unfiltered';

export const CATEGORY_PILLS: { id: QuickCategory; label: string }[] = [
  { id: 'auto', label: 'Auto' },
  { id: 'anime', label: 'Anime' },
  { id: 'movies_tv', label: 'Movies/TV' },
  { id: 'gaming', label: 'Gaming' },
  { id: 'music', label: 'Music' },
  { id: 'social', label: 'Social' },
];

export const IMAGES_PAGE_BATCH_SIZE = 50;
export const MIN_IMAGES_PER_LOAD = 50;
export const MAX_IMAGES_PER_LOAD_BEFORE_BUFFER = 60;

export interface QuickResult {
  title: string;
  url: string;
  snippet: string;
  thumbnail?: string;
  imgSrc?: string;
  duration?: string;
  publishedDate?: string;
  engine: string;
  displayDomain: string;
  qaScore?: number;
  qaVerified?: boolean;
  consensusCount?: number;
  enginesMatched?: string[];
}

export interface BlockedAiImageRecord {
  title: string;
  url: string;
  thumbnail?: string;
  imgSrc?: string;
  displayDomain: string;
  reason: string;
  source: 'vision' | 'domain_or_tag';
}

export interface AiVisionScreenerStatus {
  ran: boolean;
  modelUsed?: string;
  imagesInspected: number;
  flaggedCount: number;
  error?: string;
}

export interface QuickSearchResponse {
  results: QuickResult[];
  query: string;
  tab: QuickTab;
  pageno: number;
  unresponsiveEngines: string[];
  nextCursor?: string;
  blockedAiImages?: BlockedAiImageRecord[];
  aiVisionStatus?: AiVisionScreenerStatus;
}

export interface GoogleQuickTabProps {
  /** SearXNG base URL from settings (optional — server falls back to env) */
  searxngUrl?: string;
}

export interface ImagePreviewGalleryItem {
  src: string;
  fallbackSrc?: string;
  title: string;
  url: string;
  displayDomain?: string;
  aiReason?: string;
  aiSource?: 'vision' | 'domain_or_tag';
}

export function getSavedCustomBlockedDomains(): string {
  try {
    return localStorage.getItem('frametrace_custom_blocked_domains_v1') || '';
  } catch {
    return '';
  }
}

export function parseBlockedDomainSet(raw: string): string[] {
  return raw
    .split(/[\s,;]+/)
    .map((d) =>
      d
        .trim()
        .toLowerCase()
        .replace(/^https?:\/\//, '')
        .replace(/^www\./, '')
        .replace(/\/.*$/, '')
    )
    .filter(Boolean);
}

export function isResultBlocked(result: QuickResult, blockedDomains: string[]): boolean {
  if (blockedDomains.length === 0) return false;
  const hostCandidates = [result.displayDomain, result.url, result.imgSrc || ''];
  for (const raw of hostCandidates) {
    if (!raw) continue;
    let host = raw.toLowerCase();
    if (/^https?:\/\//i.test(raw)) {
      try {
        host = new URL(raw).hostname.toLowerCase();
      } catch {
        host = raw.toLowerCase();
      }
    }
    host = host.replace(/^www\./, '');
    if (blockedDomains.some((b) => host === b || host.endsWith(`.${b}`))) {
      return true;
    }
  }
  return false;
}

export function normalizeMediaDedupKey(rawUrl: string): string {
  const clean = rawUrl.trim();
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

export function extractClientImageSlug(_rawUrl: string, _title: string): string {
  return '';
}

export function openGoogleCompanion(targetUrl: string) {
  window.open(
    targetUrl,
    'frametrace_google_companion',
    'width=1180,height=820,noopener'
  );
}

export function getFaviconUrl(domain: string): string {
  if (!domain) return '';
  return `https://www.google.com/s2/favicons?sz=32&domain=${encodeURIComponent(domain)}`;
}

export function formatDate(raw?: string): string {
  if (!raw) return '';
  try {
    const d = new Date(raw);
    if (isNaN(d.getTime())) return raw;
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  } catch {
    return raw;
  }
}

export function buildGoogleSearchUrl(q: string, tab: QuickTab): string {
  const base = 'https://www.google.com/search?q=' + encodeURIComponent(q);
  if (tab === 'images') return base + '&tbm=isch';
  if (tab === 'videos') return base + '&tbm=vid';
  if (tab === 'news') return base + '&tbm=nws';
  return base;
}

export function buildProxiedImageUrl(imageUrl: string): string {
  if (!imageUrl) return '';
  if (
    imageUrl.startsWith('data:') ||
    imageUrl.startsWith('blob:') ||
    imageUrl.startsWith('/api/image-proxy')
  ) {
    return imageUrl;
  }
  return `/api/image-proxy?url=${encodeURIComponent(imageUrl)}&width=2048&quality=high`;
}
