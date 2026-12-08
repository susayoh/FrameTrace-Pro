import { URL } from 'url';

export type PreviewResolveResult =
  | { kind: 'video'; streamUrl: string }
  | { kind: 'iframe'; embedUrl: string }
  | {
      kind: 'unsupported';
      error?: boolean;
      message?: string;
      paragraphs?: string[];
    };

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

function isKnownPlayerUrl(urlString: string, baseUrl?: string): boolean {
  const rawLower = String(urlString || '').toLowerCase();
  if (
    rawLower.includes('/embed/') ||
    rawLower.includes('/player/') ||
    rawLower.includes('?video=') ||
    rawLower.includes('&video=')
  ) {
    return true;
  }
  try {
    const u = baseUrl ? new URL(urlString, baseUrl) : new URL(urlString);
    const lowerPath = u.pathname.toLowerCase();
    const lowerSearch = u.search.toLowerCase();
    if (
      lowerSearch.includes('?video=') ||
      lowerSearch.includes('&video=') ||
      u.searchParams.has('video')
    ) {
      return true;
    }
    return KNOWN_PLAYER_PATHS.some((p) => lowerPath.includes(p));
  } catch {
    return false;
  }
}

function resolveCandidateUrl(rawCandidate: string, baseUrl: string): string | null {
  const cleaned = String(rawCandidate || '')
    .replace(/&amp;/gi, '&')
    .trim();
  if (!cleaned) return null;
  try {
    const normalized = cleaned.startsWith('//') ? `https:${cleaned}` : cleaned;
    const resolved = new URL(normalized, baseUrl);
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') {
      return null;
    }
    return resolved.toString();
  } catch {
    return null;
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
    const directSrc = videoTag[0].match(/<video[^>]+src=["']([^"']+)["']/i);
    if (directSrc?.[1]) return directSrc[1];
    const source = videoTag[0].match(/<source[^>]+src=["']([^"']+)["']/i);
    if (source?.[1]) return source[1];
  }
  const anySource = html.match(/<source[^>]+src=["']([^"']+)["']/i);
  if (anySource?.[1]) return anySource[1];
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
    lower.includes('.m3u8?') ||
    /\.(?:mp4|webm|m3u8)(?:$|[?#&])/i.test(lower)
  );
}

function isValidMediaStreamCandidate(rawCandidate: string): string | null {
  const unescaped = String(rawCandidate || '')
    .replace(/\\\//g, '/')
    .replace(/\\u0026/gi, '&')
    .replace(/&amp;/gi, '&')
    .replace(/[\\),;\]}]+$/g, '')
    .trim();
  if (!unescaped || !/^https?:\/\//i.test(unescaped)) return null;

  try {
    const parsed = new URL(unescaped);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    const lowerUrl = parsed.toString().toLowerCase();
    const lowerPath = parsed.pathname.toLowerCase();
    // Reject obvious non-media assets (.js, .css, .jpg, .png, .gif, .svg, .woff)
    if (/\.(?:js|css|jpe?g|png|gif|svg|webp|woff2?|ttf|json|xml|html?)(?:$|[?#])/i.test(lowerPath)) {
      return null;
    }
    if (
      isDirectVideoUrl(lowerUrl) ||
      /\.(?:m3u8|mp4|webm)(?:$|[?#&/])/i.test(lowerUrl) ||
      /(?:manifest\.m3u8|master\.m3u8|index\.m3u8|playlist\.m3u8)/i.test(lowerUrl)
    ) {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Aggressively scans raw HTML and inline JavaScript payloads for embedded
 * `.m3u8`, `.mp4`, or `.webm` media stream URLs.
 */
function extractAggressiveJsVideoStream(html: string): string | null {
  const candidates: string[] = [];
  const rawRegex = /(https?:\/\/[^\s"'<>]+(?:m3u8|mp4|webm)[^\s"'<>]*)/gi;

  let match: RegExpExecArray | null;
  while ((match = rawRegex.exec(html)) !== null) {
    if (match[1]) candidates.push(match[1]);
  }

  // Also scan unescaped JS strings where slashes are escaped as `https:\/\/...`
  if (html.includes('\\/')) {
    const unescapedHtml = html.replace(/\\\//g, '/');
    const unescapedRegex = /(https?:\/\/[^\s"'<>\\]+(?:m3u8|mp4|webm)[^\s"'<>\\]*)/gi;
    while ((match = unescapedRegex.exec(unescapedHtml)) !== null) {
      if (match[1]) candidates.push(match[1]);
    }
  }

  for (const candidate of candidates) {
    const validStreamUrl = isValidMediaStreamCandidate(candidate);
    if (validStreamUrl) {
      return validStreamUrl;
    }
  }
  return null;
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
  try {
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
    let basePageUrl = parsed.toString();
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
      const resp = await fetch(basePageUrl, {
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
      if (resp.url) {
        basePageUrl = resp.url;
      }
      html = await resp.text();
    } catch {
      return { kind: 'unsupported' };
    }

    // ---- Priority 1: Direct video URL (.mp4/.webm/.m3u8) ----
    const ogVideoSecureUrl = extractMetaContent(
      html,
      /<meta[^>]+property=["']og:video:secure_url["'][^>]+content=["']([^"']+)["']/i
    );
    if (ogVideoSecureUrl && isDirectVideoUrl(ogVideoSecureUrl)) {
      const resolved = resolveCandidateUrl(ogVideoSecureUrl, basePageUrl) || ogVideoSecureUrl;
      const result: PreviewResolveResult = { kind: 'video', streamUrl: resolved };
      setCached(cacheKey, result);
      return result;
    }

    const ogVideoUrl = extractMetaContent(
      html,
      /<meta[^>]+property=["']og:video:url["'][^>]+content=["']([^"']+)["']/i
    );
    if (ogVideoUrl && isDirectVideoUrl(ogVideoUrl)) {
      const resolved = resolveCandidateUrl(ogVideoUrl, basePageUrl) || ogVideoUrl;
      const result: PreviewResolveResult = { kind: 'video', streamUrl: resolved };
      setCached(cacheKey, result);
      return result;
    }

    const ogVideo = extractMetaContent(
      html,
      /<meta[^>]+property=["']og:video["'][^>]+content=["']([^"']+)["']/i
    );
    if (ogVideo && isDirectVideoUrl(ogVideo)) {
      const resolved = resolveCandidateUrl(ogVideo, basePageUrl) || ogVideo;
      const result: PreviewResolveResult = { kind: 'video', streamUrl: resolved };
      setCached(cacheKey, result);
      return result;
    }

    const jsonLdContentUrl = extractJsonLdField(html, 'contentUrl');
    if (jsonLdContentUrl && isDirectVideoUrl(jsonLdContentUrl)) {
      const resolved = resolveCandidateUrl(jsonLdContentUrl, basePageUrl) || jsonLdContentUrl;
      const result: PreviewResolveResult = { kind: 'video', streamUrl: resolved };
      setCached(cacheKey, result);
      return result;
    }

    const videoSource = extractFirstVideoSource(html);
    if (videoSource && isDirectVideoUrl(videoSource)) {
      const resolved = resolveCandidateUrl(videoSource, basePageUrl) || videoSource;
      const result: PreviewResolveResult = { kind: 'video', streamUrl: resolved };
      setCached(cacheKey, result);
      return result;
    }

    // Aggressive raw HTML / inline JavaScript stream discovery for .m3u8, .mp4, .webm
    const jsDiscoveredStream = extractAggressiveJsVideoStream(html);
    if (jsDiscoveredStream) {
      const result: PreviewResolveResult = { kind: 'video', streamUrl: jsDiscoveredStream };
      setCached(cacheKey, result);
      return result;
    }

    // ---- Priority 2: Embed player URL ----
    const twitterPlayer = extractMetaContent(
      html,
      /<meta[^>]+name=["']twitter:player["'][^>]+content=["']([^"']+)["']/i
    );
    if (twitterPlayer && isKnownPlayerUrl(twitterPlayer, basePageUrl)) {
      const resolved = resolveCandidateUrl(twitterPlayer, basePageUrl) || twitterPlayer;
      const result: PreviewResolveResult = { kind: 'iframe', embedUrl: resolved };
      setCached(cacheKey, result);
      return result;
    }

    const jsonLdEmbedUrl = extractJsonLdField(html, 'embedUrl');
    if (jsonLdEmbedUrl && isKnownPlayerUrl(jsonLdEmbedUrl, basePageUrl)) {
      const resolved = resolveCandidateUrl(jsonLdEmbedUrl, basePageUrl) || jsonLdEmbedUrl;
      const result: PreviewResolveResult = { kind: 'iframe', embedUrl: resolved };
      setCached(cacheKey, result);
      return result;
    }

    const iframeMatches = html.match(/<iframe\b[^>]*>/gi);
    if (iframeMatches) {
      for (const tag of iframeMatches) {
        const srcMatch =
          tag.match(/\bsrc=["']([^"']+)["']/i) ||
          tag.match(/\bdata-src=["']([^"']+)["']/i);
        if (srcMatch?.[1] && isKnownPlayerUrl(srcMatch[1], basePageUrl)) {
          const resolvedEmbed = resolveCandidateUrl(srcMatch[1], basePageUrl) || srcMatch[1];
          const result: PreviewResolveResult = { kind: 'iframe', embedUrl: resolvedEmbed };
          setCached(cacheKey, result);
          return result;
        }
      }
    }

    const result: PreviewResolveResult = { kind: 'unsupported' };
    setCached(cacheKey, result);
    return result;
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Preview resolution failed';
    return {
      error: true,
      message,
      paragraphs: [],
      kind: 'unsupported',
    };
  }
}

export async function handlePreviewResolveRoute(
  req: { query?: Record<string, unknown> },
  res: { status: (code: number) => { json: (body: unknown) => void } }
): Promise<void> {
  try {
    const rawUrl = typeof req?.query?.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl) {
      res.status(200).json({
        error: true,
        message: 'Missing ?url query parameter',
        paragraphs: [],
        kind: 'unsupported',
      });
      return;
    }
    const result = await resolvePreviewTarget(rawUrl, 4000);
    res.status(200).json(result);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Preview resolution failed';
    res.status(200).json({
      error: true,
      message,
      paragraphs: [],
      kind: 'unsupported',
    });
  }
}
