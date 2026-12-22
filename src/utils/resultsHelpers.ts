/**
 * src/utils/resultsHelpers.ts
 * Pure thumbnail-upgrading, domain-counting, filtering, and sorting helpers
 * extracted from ResultsDashboard.tsx for reuse and unit testing.
 */
import { AggregatedLensMatch } from '../types/frametrace';

export type ResultSortMode = 'default' | 'hits_desc' | 'domain_asc' | 'title_asc';

export interface DomainFilterOption {
  domain: string;
  count: number;
}

export interface MatchFilterAndSortOptions {
  query: string;
  domain: string;
  sortMode: ResultSortMode;
}

/**
 * Upgrades low-resolution thumbnail URLs (YouTube, Dailymotion, Vimeo, Google/Blogger,
 * Wikimedia) to full high-resolution variants when possible.
 */
export function upgradeClientMatchThumbnailToHighRes(
  rawThumbUrl: string,
  targetLink?: string
): string {
  const thumb = (rawThumbUrl || '').trim();
  const link = (targetLink || '').trim();

  const extractYtId = (u: string): string | null => {
    if (!u) return null;
    const m =
      u.match(
        /(?:youtube\.com\/(?:watch\?.*v=|shorts\/|embed\/|live\/)|youtu\.be\/)([a-zA-Z0-9_-]{6,})/i
      ) || u.match(/ytimg\.com\/vi(?:_webp)?\/([a-zA-Z0-9_-]{6,})\//i);
    return m ? m[1] : null;
  };

  const ytId = extractYtId(link) || extractYtId(thumb);
  const isLowResEncrypted = thumb.toLowerCase().includes('encrypted-tbn');

  if (ytId) {
    if (!thumb || isLowResEncrypted || thumb.includes('ytimg.com/')) {
      return `https://i.ytimg.com/vi/${ytId}/maxresdefault.jpg`;
    }
  }

  const dmMatch =
    link.match(/dailymotion\.com\/(?:embed\/)?video\/([a-zA-Z0-9]+)/i) ||
    link.match(/dai\.ly\/([a-zA-Z0-9]+)/i);
  if (dmMatch?.[1] && (!thumb || isLowResEncrypted)) {
    return `https://www.dailymotion.com/thumbnail/video/${dmMatch[1]}`;
  }

  if (thumb.includes('i.vimeocdn.com/video/')) {
    return thumb
      .replace(/_\d+x\d+(\.(?:jpg|webp|png))/i, '_1920x1080$1')
      .replace(/_\d+(\.(?:jpg|webp|png))/i, '_1920$1');
  }

  if (
    thumb.includes('googleusercontent.com/') ||
    thumb.includes('ggpht.com/') ||
    thumb.includes('lh3.google.com/') ||
    thumb.includes('bp.blogspot.com/')
  ) {
    return thumb
      .replace(/=w\d+(-h\d+)?(-[a-zA-Z0-9-]+)?$/i, '=w2048')
      .replace(/=s\d+(-[a-zA-Z0-9-]+)?$/i, '=s2048');
  }

  if (/upload\.wikimedia\.org\/wikipedia\/commons\/thumb\//i.test(thumb)) {
    return thumb.replace(/\/\d+px-([^/]+)$/i, '/2048px-$1');
  }

  return thumb;
}

/**
 * Extracts normalized unique domains with counts, sorted by count descending then domain A-Z.
 */
export function extractMatchDomainOptions(
  matches: Pick<AggregatedLensMatch, 'domain'>[]
): DomainFilterOption[] {
  const counts = new Map<string, number>();
  for (const match of matches) {
    const clean = (match.domain || '').trim().toLowerCase().replace(/^www\./, '');
    if (!clean) continue;
    counts.set(clean, (counts.get(clean) || 0) + 1);
  }
  return Array.from(counts.entries())
    .map(([domain, count]) => ({ domain, count }))
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return a.domain.localeCompare(b.domain);
    });
}

/**
 * Filters matched sources by free-text query and optional domain, then applies
 * stable sorting without mutating the source array.
 */
export function filterAndSortMatchedSources<
  T extends Pick<
    AggregatedLensMatch,
    'title' | 'url' | 'domain' | 'platform' | 'hits' | 'matchedTimestamps'
  >
>(matches: T[], options: MatchFilterAndSortOptions): T[] {
  const q = (options.query || '').trim().toLowerCase();
  const domainFilter = (options.domain || 'All').trim().toLowerCase().replace(/^www\./, '');

  const filtered = matches.filter((match) => {
    const cleanDomain = (match.domain || '').trim().toLowerCase().replace(/^www\./, '');
    if (domainFilter && domainFilter !== 'all' && cleanDomain !== domainFilter) {
      return false;
    }
    if (!q) return true;
    const haystack = [
      match.title,
      match.domain,
      match.platform,
      match.url,
      ...(match.matchedTimestamps || []),
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });

  if (options.sortMode === 'default') {
    return filtered;
  }

  return filtered
    .map((item, idx) => ({ item, idx }))
    .sort((a, b) => {
      if (options.sortMode === 'hits_desc') {
        const diff = (b.item.hits || 0) - (a.item.hits || 0);
        return diff !== 0 ? diff : a.idx - b.idx;
      }
      if (options.sortMode === 'domain_asc') {
        const da = (a.item.domain || '').trim().toLowerCase().replace(/^www\./, '');
        const db = (b.item.domain || '').trim().toLowerCase().replace(/^www\./, '');
        const cmp = da.localeCompare(db);
        return cmp !== 0 ? cmp : a.idx - b.idx;
      }
      if (options.sortMode === 'title_asc') {
        const ta = (a.item.title || '').trim().toLowerCase();
        const tb = (b.item.title || '').trim().toLowerCase();
        const cmp = ta.localeCompare(tb);
        return cmp !== 0 ? cmp : a.idx - b.idx;
      }
      return a.idx - b.idx;
    })
    .map((entry) => entry.item);
}
