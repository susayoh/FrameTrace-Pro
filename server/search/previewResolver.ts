import { URL } from 'url';

export type PreviewResolveResult =
  | { kind: 'video'; streamUrl: string }
  | { kind: 'iframe'; embedUrl: string }
  | { kind: 'unsupported' };

interface CacheEntry {
  result: PreviewResolveResult;
  expiresAt: number;
}

const resolveCache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 15 * 60 * 1000;

function getCached(url: string): PreviewResolveResult | null {
  const entry = resolveCache.get(url);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    resolveCache.delete(url);
    return null;
  }
  return entry.result;
}

function setCached(url: string, result: PreviewResolveResult): void {
  resolveCache.set(url, { result, expiresAt: Date.now() + CACHE_TTL_MS });
  if (resolveCache.size > 200) {
    const oldestKey = resolveCache.keys().next().value;
    if (oldestKey !== undefined) resolveCache.delete(oldestKey);
  }
}

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const KNOWN_PLAYER_PATHS = [
  '/embed/',
  '/embed/v2/',
  '/embedframe/',
  '/embed/video/',
  '/player/',
  '/player.html',
  '/ifr/',
  '/e/',
  '/videos/',
  '/watch/',
];

function isKnownPlayerUrl(urlString: string): boolean {
  try {
    const u = new URL(urlString);
    const lower = u.pathname.toLowerCase();
    return KNOWN_PLAYER_PATHS.some((p) => lower.includes(p));
  } catch {
    return false;
  }
}

function isPrivateIp(ip: string): boolean {
  if (/^127\.(\d{1,3}\.){2}\d{1,3}$/.test(ip)) return true;
  if (/^10\.(\d{1,3}\.){2}\d{1,3}$/.test(ip)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])(\.\d{1,3}){2}$/.test(ip)) return true;
  if (/^192\.168\.(\d{1,3}\.){2}\d{1,3}$/.test(ip)) return true;
  if (/^169\.254\.(\d{1,3}\.){2}\d{1,3}$/.test(ip)) return true;
  if (/^0\.0\.0\.0$/.test(ip)) return true;
  if (ip === '::1') return true;
  if (ip.startsWith('fe80:')) return true;
  if (ip.startsWith('fc') || ip.startsWith('fd')) return true;
  if (ip === '::') return true;
  return false;
}

function extractMetaContent(html: string, pattern: RegExp): string | null {
  const m = html.match(pattern);
  return m ? m[1] : null;
}

function extractFirstVideoSource(html: string): string | null {
  const videoTag = html.match(/<video[\s\S]*?<\/video>/i);
  if (videoTag) {
    const source = videoTag[0].match(/<source[^>]+src=["']([^"']+)["']/i);
    if (source) return source[1];
  }
  const anySource = html.match(/<source[^>]+src=["']([^"']+)["']/i);
  if (anySource) return anySource[1];
  return null;
}

function isDirectVideoUrl(urlString: string): boolean {
  const lower = urlString.toLowerCase();
  return (
    lower.endsWith('.mp4') ||
    lower.endsWith('.webm') ||
    lower.endsWith('.m3u8') ||
    lower.includes('.mp4?') ||
    lower.includes('.webm?') ||
    lower.includes('.m3u8?')
  );
}

function extractJsonLdField(html: string, field: string): string | null {
  const scripts = html.match(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
  if (!scripts) return null;
  for (const script of scripts) {
    const content = script.replace(/<script[^>]*>|<\/script>/gi, '');
    const fieldRegex = new RegExp(`"${field}"\\s*:\\s*"([^"]+)"`, 'i');
    const m = content.match(fieldRegex);
    if (m) return m[1];
  }
  return null;
}

/**
 * Resolve a video page URL to a playable stream or embed by fetching the page HTML
 * and scanning for playable media in priority order.
 *
 * SSRF safety: only http:/https: allowed, private/localhost IPs blocked.
 * Timeout: 4000ms. Realistic browser User-Agent sent.
 * Results cached in-memory with 15-minute TTL.
 */
export async function resolvePreviewTarget(
  url: string,
  timeoutMs = 4000
): Promise<PreviewResolveResult> {
  const trimmed = String(url || '').trim();
  if (!trimmed) return { kind: 'unsupported' };

  let parsed: URL;
  try {
    parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
  } catch {
    return { kind: 'unsupported' };
  }

  const protocol = parsed.protocol.toLowerCase();
  if (protocol !== 'http:' && protocol !== 'https:') {
    return { kind: 'unsupported' };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.invalid')
  ) {
    return { kind: 'unsupported' };
  }

  const cacheKey = trimmed;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  let ip = '';
  try {
    const { lookup } = await import('dns/promises');
    const resolved = await lookup(parsed.hostname, { family: 0 });
    ip = resolved.address;
    if (isPrivateIp(ip)) {
      return { kind: 'unsupported' };
    }
  } catch {
    // If DNS fails, proceed — the fetch will fail and return unsupported
  }

  let html: string;
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    const resp = await fetch(trimmed, {
      signal: controller.signal,
      headers: {
        'User-Agent': BROWSER_UA,
        Accept: 'text/html,application/xhtml+xml',
      },
      redirect: 'follow',
    });
    clearTimeout(timeoutId);
    if (!resp.ok) {
      return { kind: 'unsupported' };
    }
    html = await resp.text();
  } catch {
    return { kind: 'unsupported' };
  }

  // ---- Priority 1: Direct video URL (.mp4/.webm/.m3u8) ----
  const ogVideoSecureUrl = extractMetaContent(html, /<meta[^>]+property=["']og:video:secure_url["'][^>]+content=["']([^"']+)["']/i);
  if (ogVideoSecureUrl && isDirectVideoUrl(ogVideoSecureUrl)) {
    const result: PreviewResolveResult = { kind: 'video', streamUrl: ogVideoSecureUrl };
    setCached(cacheKey, result);
    return result;
  }

  const ogVideoUrl = extractMetaContent(html, /<meta[^>]+property=["']og:video:url["'][^>]+content=["']([^"']+)["']/i);
  if (ogVideoUrl && isDirectVideoUrl(ogVideoUrl)) {
    const result: PreviewResolveResult = { kind: 'video', streamUrl: ogVideoUrl };
    setCached(cacheKey, result);
    return result;
  }

  const ogVideo = extractMetaContent(html, /<meta[^>]+property=["']og:video["'][^>]+content=["']([^"']+)["']/i);
  if (ogVideo && isDirectVideoUrl(ogVideo)) {
    const result: PreviewResolveResult = { kind: 'video', streamUrl: ogVideo };
    setCached(cacheKey, result);
    return result;
  }

  const jsonLdContentUrl = extractJsonLdField(html, 'contentUrl');
  if (jsonLdContentUrl && isDirectVideoUrl(jsonLdContentUrl)) {
    const result: PreviewResolveResult = { kind: 'video', streamUrl: jsonLdContentUrl };
    setCached(cacheKey, result);
    return result;
  }

  const videoSource = extractFirstVideoSource(html);
  if (videoSource && isDirectVideoUrl(videoSource)) {
    const result: PreviewResolveResult = { kind: 'video', streamUrl: videoSource };
    setCached(cacheKey, result);
    return result;
  }

  // ---- Priority 2: Embed player URL ----
  const twitterPlayer = extractMetaContent(html, /<meta[^>]+name=["']twitter:player["'][^>]+content=["']([^"']+)["']/i);
  if (twitterPlayer && isKnownPlayerUrl(twitterPlayer)) {
    const result: PreviewResolveResult = { kind: 'iframe', embedUrl: twitterPlayer };
    setCached(cacheKey, result);
    return result;
  }

  const jsonLdEmbedUrl = extractJsonLdField(html, 'embedUrl');
  if (jsonLdEmbedUrl && isKnownPlayerUrl(jsonLdEmbedUrl)) {
    const result: PreviewResolveResult = { kind: 'iframe', embedUrl: jsonLdEmbedUrl };
    setCached(cacheKey, result);
    return result;
  }

  const iframeMatches = html.match(/<iframe[^>]+src=["']([^"']+)["']/gi);
  if (iframeMatches) {
    for (const tag of iframeMatches) {
      const srcMatch = tag.match(/src=["']([^"']+)["']/i);
      if (srcMatch && isKnownPlayerUrl(srcMatch[1])) {
        const result: PreviewResolveResult = { kind: 'iframe', embedUrl: srcMatch[1] };
        setCached(cacheKey, result);
        return result;
      }
    }
  }

  const result: PreviewResolveResult = { kind: 'unsupported' };
  setCached(cacheKey, result);
  return result;
}
