import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { X, Play, ArrowLeft, ArrowRight, Video, ExternalLink, Loader2 } from 'lucide-react';

export interface SearchVideoPreviewResultItem {
  id: string;
  title: string;
  url: string;
  thumbnail?: string;
  duration?: string;
  domain?: string;
  snippet?: string;
  isVideo?: boolean;
}

export interface SearchVideoPreviewModalProps {
  results: SearchVideoPreviewResultItem[];
  currentIndex: number;
  onChangeIndex: (index: number) => void;
  onClose: () => void;
}

export interface VideoPreviewTarget {
  kind: 'iframe' | 'video' | 'remote_resolvable' | 'unsupported';
  embedUrl?: string;
  streamUrl?: string;
  platformLabel?: string;
  providerLabel?: string;
}

const DIRECT_VIDEO_EXTENSIONS = ['.mp4', '.webm', '.mov', '.m4v'];

const KNOWN_BLOCKED_OR_NON_VIDEO_PREVIEW_HOST_RE =
  /(?:^|\.)(?:localhost|127\.0\.0\.1|0\.0\.0\.0|wikipedia\.org|wikimedia\.org|wikidata\.org|wiktionary\.org|fandom\.com|goodreads\.com|amazon\.[a-z.]+|ebay\.[a-z.]+|walmart\.com|etsy\.com|github\.com|stackoverflow\.com|quora\.com|medium\.com|linkedin\.com|pinterest\.[a-z.]+|nhentai\.[a-z.]+|hitomi\.[a-z.]+|e-hentai\.org|exhentai\.org|tsumino\.com|imhentai\.[a-z.]+|asmhentai\.com|9hentai\.[a-z.]+|hentai2read\.com|xlecx\.[a-z.]+)$/i;

const STATIC_NON_VIDEO_ASSET_EXT_RE =
  /\.(?:jpe?g|png|gif|webp|svg|avif|bmp|ico|pdf|zip|rar|7z|tar|gz|mp3|wav|ogg|flac|txt|json|xml|css|js)(?:$|[?#])/i;

function extractDomain(url: string): string {
  try {
    return new URL(url.startsWith('http') ? url : `https://${url}`).hostname
      .toLowerCase()
      .replace(/^(?:www\d*|m|mobile)\./, '');
  } catch {
    return url;
  }
}

export function resolveVideoPreviewTarget(url: string): VideoPreviewTarget {
  const trimmed = String(url || '').trim();
  if (!trimmed) return { kind: 'unsupported' };

  try {
    const parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    const host = parsed.hostname.toLowerCase().replace(/^(?:www\d*|m|mobile)\./, '');
    const path = parsed.pathname;
    const searchParams = parsed.searchParams;

    if (host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtube-nocookie.com') {
      const v = searchParams.get('v');
      if (v && /^[A-Za-z0-9_-]{6,}$/.test(v)) {
        return { kind: 'iframe', embedUrl: `https://www.youtube.com/embed/${v}?autoplay=1&rel=0`, platformLabel: 'YouTube' };
      }
      const parts = path.split('/').filter(Boolean);
      const pIdx = parts.findIndex((p) => ['shorts', 'embed', 'live', 'v'].includes(p.toLowerCase()));
      if (pIdx !== -1 && parts[pIdx + 1] && /^[A-Za-z0-9_-]{6,}$/.test(parts[pIdx + 1])) {
        return { kind: 'iframe', embedUrl: `https://www.youtube.com/embed/${parts[pIdx + 1]}?autoplay=1&rel=0`, platformLabel: 'YouTube' };
      }
    }
    if (host === 'youtu.be') {
      const seg = path.split('/').filter(Boolean)[0];
      if (seg && /^[A-Za-z0-9_-]{6,}$/.test(seg)) {
        return { kind: 'iframe', embedUrl: `https://www.youtube.com/embed/${seg}?autoplay=1&rel=0`, platformLabel: 'YouTube' };
      }
    }

    if (host === 'vimeo.com' || host.endsWith('.vimeo.com')) {
      const m = path.match(/(?:video\/)?(\d{5,})/i);
      if (m?.[1]) {
        return { kind: 'iframe', embedUrl: `https://player.vimeo.com/video/${m[1]}?autoplay=1`, platformLabel: 'Vimeo' };
      }
    }

    if (host === 'dailymotion.com' || host.endsWith('.dailymotion.com') || host === 'dai.ly') {
      const m = path.match(/(?:video\/)?([a-z0-9]{6,})/i);
      if (m?.[1]) {
        return { kind: 'iframe', embedUrl: `https://www.dailymotion.com/embed/video/${m[1]}?autoplay=1`, platformLabel: 'Dailymotion' };
      }
    }

    if (host === 'twitch.tv' || host.endsWith('.twitch.tv')) {
      const m = path.match(/\/videos\/(\d{5,})/i);
      if (m?.[1]) {
        return { kind: 'iframe', embedUrl: `https://player.twitch.tv/?video=${m[1]}&parent=${window.location.hostname}`, platformLabel: 'Twitch' };
      }
    }

    if (host === 'xvideos.com' || host.endsWith('.xvideos.com')) {
      const m = path.match(/\/(?:video\.|video)([a-z0-9]{5,})/i);
      if (m?.[1]) {
        return { kind: 'iframe', embedUrl: `https://www.xvideos.com/embedframe/${m[1]}`, platformLabel: 'XVideos' };
      }
    }

    if (host === 'pornhub.com' || host.endsWith('.pornhub.com')) {
      const key = searchParams.get('viewkey');
      if (key && /^[a-z0-9]{6,}$/i.test(key)) {
        return { kind: 'iframe', embedUrl: `https://www.pornhub.com/embed/${key}`, platformLabel: 'Pornhub' };
      }
    }

    if (host === 'xhamster.com' || host.endsWith('.xhamster.com')) {
      const m = path.match(/-([a-z0-9]{6,})(?:\.html)?$/i) || path.match(/\/(\d{6,})(?:\/|$)/i);
      if (m?.[1]) {
        return { kind: 'iframe', embedUrl: `https://xhamster.com/embed/${m[1]}`, platformLabel: 'xHamster' };
      }
    }

    if (host === 'eporner.com' || host.endsWith('.eporner.com')) {
      const m = path.match(/(?:video-|hd-porn\/)([a-z0-9]{6,})/i);
      if (m?.[1]) {
        return { kind: 'iframe', embedUrl: `https://www.eporner.com/embed/${m[1]}/`, platformLabel: 'Eporner' };
      }
    }

    if (host === 'redtube.com' || host.endsWith('.redtube.com')) {
      const m = path.match(/\/(\d{4,})(?:\/|$)/i) || searchParams.get('id')?.match(/^(\d{4,})$/);
      if (m?.[1]) {
        return { kind: 'iframe', embedUrl: `https://embed.redtube.com/?id=${m[1]}`, platformLabel: 'RedTube' };
      }
    }

    if (host === 'spankbang.com' || host.endsWith('.spankbang.com')) {
      const m = path.match(/^\/([a-z0-9]{4,})\/video\//i);
      if (m?.[1]) {
        return { kind: 'iframe', embedUrl: `https://spankbang.com/${m[1]}/embed/`, platformLabel: 'SpankBang' };
      }
    }

    if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) {
      const m = path.match(/\/video\/(\d+)/i);
      if (m?.[1]) {
        return {
          kind: 'iframe',
          embedUrl: `https://www.tiktok.com/embed/v2/${m[1]}`,
          platformLabel: 'TikTok',
          providerLabel: 'TikTok Embed Player',
        };
      }
    }

    if (host === 'streamable.com' || host.endsWith('.streamable.com')) {
      const m = path.match(/^\/([a-z0-9]{4,})(?:\/|$)/i);
      if (m?.[1]) {
        return { kind: 'iframe', embedUrl: `https://streamable.com/e/${m[1]}`, platformLabel: 'Streamable' };
      }
    }

    if (host === 'redgifs.com' || host.endsWith('.redgifs.com')) {
      const m = path.match(/\/watch\/([a-z0-9]+)/i);
      if (m?.[1]) {
        return { kind: 'iframe', embedUrl: `https://www.redgifs.com/ifr/${m[1]}`, platformLabel: 'RedGifs' };
      }
    }

    if (host === 'rumble.com' || host.endsWith('.rumble.com')) {
      const m = path.match(/\/embed\/([a-z0-9]+)/i);
      if (m?.[1]) {
        return { kind: 'iframe', embedUrl: `https://rumble.com/embed/${m[1]}`, platformLabel: 'Rumble' };
      }
      const embedUrlParam = searchParams.get('embedUrl');
      if (embedUrlParam && /^https?:\/\//i.test(embedUrlParam)) {
        return { kind: 'iframe', embedUrl: embedUrlParam, platformLabel: 'Rumble' };
      }
    }

    if (host === 'bilibili.com' || host.endsWith('.bilibili.com')) {
      const m = path.match(/\/video\/([A-Za-z0-9]+)/i);
      if (m?.[1]) {
        return { kind: 'iframe', embedUrl: `https://player.bilibili.com/player.html?bvid=${m[1]}&autoplay=1`, platformLabel: 'Bilibili' };
      }
    }

    if (host === 'xnxx.com' || host.endsWith('.xnxx.com')) {
      const m = path.match(/\/video-([a-z0-9]+)/i);
      if (m?.[1]) {
        return { kind: 'iframe', embedUrl: `https://www.xnxx.com/embedframe/${m[1]}`, platformLabel: 'XNXX' };
      }
    }

    if (host === 'youporn.com' || host.endsWith('.youporn.com')) {
      const m = path.match(/\/watch\/(\d+)/i);
      if (m?.[1]) {
        return { kind: 'iframe', embedUrl: `https://www.youporn.com/embed/${m[1]}/`, platformLabel: 'YouPorn' };
      }
    }

    if (host === 'tube8.com' || host.endsWith('.tube8.com')) {
      const m = path.match(/\/(\d+)(?:\/|$)/i);
      if (m?.[1]) {
        return { kind: 'iframe', embedUrl: `https://www.tube8.com/embed/${m[1]}/`, platformLabel: 'Tube8' };
      }
    }

    if (host === 'tnaflix.com' || host.endsWith('.tnaflix.com')) {
      const m = path.match(/\/video\/?([a-z0-9]+)/i) || path.match(/(\d{6,})$/i);
      if (m?.[1]) {
        return { kind: 'iframe', embedUrl: `https://player.tnaflix.com/video/${m[1]}`, platformLabel: 'Tnaflix' };
      }
    }

    if (host === 'ok.ru' || host.endsWith('.ok.ru')) {
      const m = path.match(/\/video\/([a-z0-9]+)/i);
      if (m?.[1]) {
        return { kind: 'iframe', embedUrl: `https://ok.ru/videoembed/${m[1]}`, platformLabel: 'OK.ru' };
      }
    }

    const lowerPath = path.toLowerCase();
    if (DIRECT_VIDEO_EXTENSIONS.some((ext) => lowerPath.endsWith(ext))) {
      return { kind: 'video', streamUrl: trimmed, embedUrl: trimmed, platformLabel: extractDomain(trimmed) };
    }

    if (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      host &&
      host.includes('.') &&
      !KNOWN_BLOCKED_OR_NON_VIDEO_PREVIEW_HOST_RE.test(host) &&
      !STATIC_NON_VIDEO_ASSET_EXT_RE.test(lowerPath) &&
      path &&
      path !== '/'
    ) {
      return {
        kind: 'remote_resolvable',
        platformLabel: host,
      };
    }
  } catch {
    const lower = trimmed.toLowerCase();
    if (DIRECT_VIDEO_EXTENSIONS.some((ext) => lower.endsWith(ext))) {
      return { kind: 'video', streamUrl: trimmed, embedUrl: trimmed, platformLabel: extractDomain(trimmed) };
    }
  }

  return { kind: 'unsupported' };
}

export const SearchVideoPreviewModal: React.FC<SearchVideoPreviewModalProps> = ({
  results,
  currentIndex,
  onChangeIndex,
  onClose,
}) => {
  const safeIndex = Math.max(0, Math.min(currentIndex, Math.max(0, results.length - 1)));
  const item = results[safeIndex];

  const [showBlockedFallback, setShowBlockedFallback] = useState(false);
  const [resolvingServer, setResolvingServer] = useState(false);
  const [serverTarget, setServerTarget] = useState<VideoPreviewTarget | null>(null);

  const localTarget = useMemo(
    () => (item ? resolveVideoPreviewTarget(item.url) : { kind: 'unsupported' as const }),
    [item]
  );

  useEffect(() => {
    setShowBlockedFallback(false);
    setServerTarget(null);

    if (
      !item?.url ||
      (localTarget.kind !== 'unsupported' && localTarget.kind !== 'remote_resolvable')
    ) {
      setResolvingServer(false);
      return;
    }

    let cancelled = false;
    setResolvingServer(true);

    fetch(`/api/preview-resolve?url=${encodeURIComponent(item.url)}`)
      .then((res) => (res.ok ? res.json() : { kind: 'unsupported' }))
      .then((data: VideoPreviewTarget) => {
        if (!cancelled && data && (data.kind === 'video' || data.kind === 'iframe')) {
          setServerTarget(data);
        }
      })
      .catch(() => {
        // Silent fallback to card view
      })
      .finally(() => {
        if (!cancelled) setResolvingServer(false);
      });

    return () => {
      cancelled = true;
    };
  }, [item?.url, localTarget.kind]);

  const effectiveTarget =
    localTarget.kind === 'iframe' || localTarget.kind === 'video'
      ? localTarget
      : serverTarget ?? localTarget;

  const goPrev = useCallback(() => {
    if (safeIndex > 0) onChangeIndex(safeIndex - 1);
  }, [safeIndex, onChangeIndex]);

  const goNext = useCallback(() => {
    if (safeIndex < results.length - 1) onChangeIndex(safeIndex + 1);
  }, [safeIndex, results.length, onChangeIndex]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowLeft') goPrev();
      else if (e.key === 'ArrowRight') goNext();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, goPrev, goNext]);

  if (!item) return null;

  const displayDomain = item.domain || extractDomain(item.url);
  const videoSrc = effectiveTarget.streamUrl || effectiveTarget.embedUrl;
  const isTikTokEmbed =
    effectiveTarget.providerLabel === 'TikTok Embed Player' ||
    effectiveTarget.platformLabel === 'TikTok' ||
    Boolean(effectiveTarget.embedUrl && effectiveTarget.embedUrl.includes('tiktok.com/embed'));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-xl bg-[#0B0C0E] border border-[#2A2926] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-[#23221F] bg-[#111215] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Video className="w-4 h-4 text-[#D4A853] shrink-0" />
            <span className="text-xs font-mono font-semibold text-[#ECEAE4] truncate">
              In-App Video Preview
            </span>
            {effectiveTarget.platformLabel && (
              <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-[#1A1916] text-[#D4A853] border border-[#D4A853]/40 shrink-0">
                {effectiveTarget.platformLabel}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowBlockedFallback((v) => !v)}
              className="px-2.5 py-1 rounded text-[11px] font-mono border border-[#2E2D29] text-[#A8A49B] hover:text-[#ECEAE4] hover:border-[#D4A853]/50 transition-colors cursor-pointer"
            >
              {showBlockedFallback ? 'Try Player Again' : 'Player blank / blocked?'}
            </button>
            <a
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-mono bg-[#181714] border border-[#D4A853]/40 text-[#D4A853] hover:bg-[#D4A853]/10 transition-colors"
            >
              <span>Open Source</span>
              <ExternalLink className="w-3 h-3" />
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close preview"
              className="p-1.5 rounded text-[#A8A49B] hover:text-[#ECEAE4] hover:bg-[#1E1D1A] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Player / Fallback Area */}
        <div
          className={`relative w-full ${
            isTikTokEmbed
              ? 'flex items-center justify-center py-2 max-h-[72vh]'
              : 'aspect-video max-h-[68vh]'
          } bg-black overflow-hidden shrink-0`}
        >
          {!showBlockedFallback && effectiveTarget.kind === 'iframe' && effectiveTarget.embedUrl ? (
            isTikTokEmbed ? (
              <div className="w-full max-w-[360px] mx-auto aspect-[9/16] max-h-[68vh] bg-black rounded-lg overflow-hidden">
                <iframe
                  key={effectiveTarget.embedUrl}
                  src={effectiveTarget.embedUrl}
                  title={item.title}
                  className="w-full h-full border-0 bg-black"
                  referrerPolicy="strict-origin-when-cross-origin"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
                  allowFullScreen
                />
              </div>
            ) : (
              <iframe
                key={effectiveTarget.embedUrl}
                src={effectiveTarget.embedUrl}
                title={item.title}
                className="absolute inset-0 w-full h-full border-0 bg-black"
                referrerPolicy="strict-origin-when-cross-origin"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
                allowFullScreen
              />
            )
          ) : !showBlockedFallback && effectiveTarget.kind === 'video' && videoSrc ? (
            <video
              key={videoSrc}
              src={videoSrc}
              controls
              autoPlay
              playsInline
              className="absolute inset-0 w-full h-full bg-black"
            />
          ) : resolvingServer && !showBlockedFallback ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#0E0F12] text-[#A8A49B]">
              <Loader2 className="w-7 h-7 animate-spin text-[#D4A853]" />
              <span className="text-xs font-mono">Checking page for playable stream...</span>
            </div>
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 bg-[#0E0F12] overflow-y-auto">
              {item.thumbnail && (
                <img
                  src={item.thumbnail}
                  alt={item.title}
                  referrerPolicy="no-referrer"
                  className="max-h-56 w-auto rounded-lg border border-[#2A2926] object-contain mb-4 shadow-lg"
                />
              )}
              <p className="text-sm font-semibold text-[#ECEAE4] text-center max-w-2xl mb-1.5">
                {item.title}
              </p>
              <p className="text-xs font-mono text-[#8A867E] mb-2">
                {displayDomain}
                {item.duration ? ` · ${item.duration}` : ''}
              </p>
              {item.snippet && (
                <p className="text-xs text-[#A8A49B] text-center max-w-xl line-clamp-3 mb-4">
                  {item.snippet}
                </p>
              )}
              <a
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-mono font-semibold bg-[#D4A853] text-[#0B0C0E] hover:bg-[#E2BA6B] transition-colors"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Open Source Video</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-4 px-4 py-3 border-t border-[#23221F] bg-[#111215] shrink-0">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#ECEAE4] truncate">{item.title}</p>
            <p className="text-[11px] font-mono text-[#8A867E] truncate">
              {displayDomain}
              {item.duration ? ` · ${item.duration}` : ''}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="px-2 py-1 rounded text-[11px] font-mono bg-[#181714] border border-[#2A2926] text-[#A8A49B] whitespace-nowrap shrink-0">
              {safeIndex + 1} / {results.length}
            </span>
            <button
              type="button"
              onClick={goPrev}
              disabled={safeIndex <= 0}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded text-xs font-mono border border-[#2A2926] text-[#ECEAE4] hover:border-[#D4A853]/50 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Previous</span>
            </button>
            <button
              type="button"
              onClick={goNext}
              disabled={safeIndex >= results.length - 1}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded text-xs font-mono font-semibold bg-[#D4A853] text-[#0B0C0E] hover:bg-[#E2BA6B] disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Next</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};