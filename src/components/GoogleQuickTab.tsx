/**
 * src/components/GoogleQuickTab.tsx
 * Fast 0-Credit Google-style SearXNG Quick Search Tab for FrameTrace Pro.
 * Dark obsidian + gold theme. Reuses SearchVideoPreviewModal for video previews.
 */
import React, { useState, useRef, useCallback, useEffect } from 'react';
import {
  Search,
  Globe,
  Image as ImageIcon,
  Video,
  Newspaper,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  X,
  Eye,
  Shield,
  ShieldOff,
  Loader2,
  BookOpen,
  History,
  ZoomIn,
} from 'lucide-react';
import {
  SearchVideoPreviewModal,
  SearchVideoPreviewResultItem,
  resolveVideoPreviewTarget,
} from './SearchVideoPreviewModal';
import { SearchWebReaderModal } from './SearchWebReaderModal';
import {
  GoogleQuickHistoryDrawer,
  GoogleQuickHistoryStore,
  QuickHistoryViewedEntry,
  loadGoogleQuickHistory,
  saveGoogleQuickHistory,
  recordQuickSearchHistory,
  recordQuickViewedHistory,
} from './GoogleQuickHistoryDrawer';

// ─── Types ───────────────────────────────────────────────────────────────────

type QuickTab = 'all' | 'images' | 'videos' | 'news';

type QuickCategory =
  | 'auto'
  | 'anime'
  | 'movies_tv'
  | 'gaming'
  | 'music'
  | 'social'
  | 'unfiltered';

const CATEGORY_PILLS: { id: QuickCategory; label: string }[] = [
  { id: 'auto', label: '✨ Auto' },
  { id: 'anime', label: '🎌 Anime' },
  { id: 'movies_tv', label: '🎬 Movies/TV' },
  { id: 'gaming', label: '🎮 Gaming' },
  { id: 'music', label: '🎵 Music' },
  { id: 'social', label: '📱 Social' },
  { id: 'unfiltered', label: '🔓 Unfiltered (18+)' },
];

function getSavedCustomBlockedDomains(): string {
  try {
    return localStorage.getItem('frametrace_custom_blocked_domains_v1') || '';
  } catch {
    return '';
  }
}

function parseBlockedDomainSet(raw: string): string[] {
  return raw
    .split(/[\s,;]+/)
    .map((d) => d.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, ''))
    .filter(Boolean);
}

function isResultBlocked(result: QuickResult, blockedDomains: string[]): boolean {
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

function normalizeMediaDedupKey(rawUrl: string): string {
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

function extractClientImageSlug(rawUrl: string, title: string): string {
  let pathname = rawUrl;
  try {
    pathname = new URL(rawUrl).pathname;
  } catch {
    pathname = rawUrl.split('?')[0].split('#')[0];
  }
  const lastSeg = pathname.split('/').filter(Boolean).pop() || '';
  const withoutExt = lastSeg.replace(/\.(?:jpe?g|png|webp|gif|avif|bmp)$/i, '');
  const stripped = withoutExt
    .replace(
      /(?:^|[-_])(?:\d{2,4}x\d{2,4}|\d{2,4}px|736x|236x|150x150|170x|60x60|75x75_rs|thumb|thumbnail|small|medium|large|hqdefault|mqdefault|sddefault|maxresdefault)(?=$|[-_])/gi,
      ''
    )
    .replace(/[-_]\d{3,}$/, '');
  const fileSlug = stripped
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (
    fileSlug.length >= 5 &&
    !/^(?:image|images|photo|photos|picture|default|thumbnail|thumb|avatar|cover|poster|preview|media|original|index)$/.test(
      fileSlug.replace(/-/g, '')
    )
  ) {
    return `slug:${fileSlug}`;
  }
  const words = title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
  if (words.length >= 3) {
    const titleSlug = words.slice(0, 3).join('-');
    if (titleSlug.length >= 8) return `tslug:${titleSlug}`;
  }
  return '';
}

interface QuickResult {
  title: string;
  url: string;
  snippet: string;
  thumbnail?: string;
  imgSrc?: string;
  duration?: string;
  publishedDate?: string;
  engine: string;
  displayDomain: string;
}

interface QuickSearchResponse {
  results: QuickResult[];
  query: string;
  tab: QuickTab;
  pageno: number;
  unresponsiveEngines: string[];
  nextCursor?: string;
}

export interface GoogleQuickTabProps {
  /** SearXNG base URL from settings (optional — server falls back to env) */
  searxngUrl?: string;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function openGoogleCompanion(targetUrl: string) {
  window.open(
    targetUrl,
    'frametrace_google_companion',
    'width=1180,height=820,noopener'
  );
}

function getFaviconUrl(domain: string): string {
  if (!domain) return '';
  return `https://www.google.com/s2/favicons?sz=32&domain=${encodeURIComponent(domain)}`;
}

function formatDate(raw?: string): string {
  if (!raw) return '';
  try {
    const d = new Date(raw);
    if (isNaN(d.getTime())) return raw;
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  } catch {
    return raw;
  }
}

function buildGoogleSearchUrl(q: string, tab: QuickTab): string {
  const base = 'https://www.google.com/search?q=' + encodeURIComponent(q);
  if (tab === 'images') return base + '&tbm=isch';
  if (tab === 'videos') return base + '&tbm=vid';
  if (tab === 'news') return base + '&tbm=nws';
  return base;
}

// ─── Sub-components ───────────────────────────────────────────────────────────

interface ImagePreviewGalleryItem {
  src: string;
  fallbackSrc?: string;
  title: string;
  url: string;
  displayDomain?: string;
}

function ImagePreviewModal({
  items,
  currentIndex,
  onChangeIndex,
  onClose,
}: {
  items: ImagePreviewGalleryItem[];
  currentIndex: number;
  onChangeIndex: (index: number) => void;
  onClose: () => void;
}) {
  const item = items[currentIndex];
  const [activeSrc, setActiveSrc] = useState(item?.src || '');
  const [triedFallback, setTriedFallback] = useState(false);
  const [naturalDims, setNaturalDims] = useState<{ width: number; height: number } | null>(null);
  const [loupeEnabled, setLoupeEnabled] = useState(false);
  const [loupeZoom, setLoupeZoom] = useState<2.5 | 4.0>(2.5);
  const [loupePos, setLoupePos] = useState<{
    lensLeft: number;
    lensTop: number;
    normX: number;
    normY: number;
    imgWidth: number;
    imgHeight: number;
  } | null>(null);

  const viewportRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const zKeyDownAtRef = useRef<number>(0);

  const canPrev = currentIndex > 0;
  const canNext = currentIndex < items.length - 1;

  useEffect(() => {
    if (!item) return;
    setActiveSrc(item.src);
    setTriedFallback(false);
    setNaturalDims(null);
    setLoupePos(null);
  }, [currentIndex, item?.src]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowLeft' && canPrev) {
        e.preventDefault();
        onChangeIndex(currentIndex - 1);
      } else if (e.key === 'ArrowRight' && canNext) {
        e.preventDefault();
        onChangeIndex(currentIndex + 1);
      } else if (!e.repeat && (e.key === 'z' || e.key === 'Z')) {
        e.preventDefault();
        zKeyDownAtRef.current = Date.now();
        setLoupeEnabled((prev) => {
          if (prev) setLoupePos(null);
          return !prev;
        });
      }
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      if ((e.key === 'z' || e.key === 'Z') && zKeyDownAtRef.current > 0) {
        const heldMs = Date.now() - zKeyDownAtRef.current;
        zKeyDownAtRef.current = 0;
        if (heldMs > 250) {
          setLoupeEnabled(false);
          setLoupePos(null);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [onClose, onChangeIndex, currentIndex, canPrev, canNext]);

  // Draw HiDPI native pixels directly onto the hardware-accelerated canvas loupe
  useEffect(() => {
    if (!loupeEnabled || !loupePos || !canvasRef.current || !imgRef.current) return;
    const imgEl = imgRef.current;
    const natW = imgEl.naturalWidth;
    const natH = imgEl.naturalHeight;
    if (!natW || !natH || loupePos.imgWidth <= 0 || loupePos.imgHeight <= 0) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const cssSize = 208; // w-52 h-52 = 208px
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const targetPx = Math.round(cssSize * dpr);
    if (canvas.width !== targetPx || canvas.height !== targetPx) {
      canvas.width = targetPx;
      canvas.height = targetPx;
    }

    ctx.clearRect(0, 0, targetPx, targetPx);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const srcW = (cssSize / loupeZoom) * (natW / loupePos.imgWidth);
    const srcH = (cssSize / loupeZoom) * (natH / loupePos.imgHeight);
    const cx = loupePos.normX * natW;
    const cy = loupePos.normY * natH;
    const sx = cx - srcW / 2;
    const sy = cy - srcH / 2;

    const clampLeft = Math.max(0, sx);
    const clampTop = Math.max(0, sy);
    const clampRight = Math.min(natW, sx + srcW);
    const clampBottom = Math.min(natH, sy + srcH);
    const validW = clampRight - clampLeft;
    const validH = clampBottom - clampTop;

    if (validW > 0 && validH > 0) {
      const dx = ((clampLeft - sx) / srcW) * targetPx;
      const dy = ((clampTop - sy) / srcH) * targetPx;
      const dw = (validW / srcW) * targetPx;
      const dh = (validH / srcH) * targetPx;
      ctx.drawImage(imgEl, clampLeft, clampTop, validW, validH, dx, dy, dw, dh);
    }
  }, [loupeEnabled, loupePos, loupeZoom, activeSrc]);

  if (!item) return null;

  const lensUrl = `https://lens.google.com/uploadbyurl?url=${encodeURIComponent(activeSrc || item.src)}`;

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!loupeEnabled || !imgRef.current || !viewportRef.current) {
      if (loupePos) setLoupePos(null);
      return;
    }
    const imgRect = imgRef.current.getBoundingClientRect();
    const vpRect = viewportRef.current.getBoundingClientRect();
    if (
      imgRect.width <= 0 ||
      imgRect.height <= 0 ||
      e.clientX < imgRect.left ||
      e.clientX > imgRect.right ||
      e.clientY < imgRect.top ||
      e.clientY > imgRect.bottom
    ) {
      setLoupePos(null);
      return;
    }

    const lensRadius = 104; // w-52 h-52 = 208px -> radius 104px
    const normX = Math.min(1, Math.max(0, (e.clientX - imgRect.left) / imgRect.width));
    const normY = Math.min(1, Math.max(0, (e.clientY - imgRect.top) / imgRect.height));

    setLoupePos({
      lensLeft: e.clientX - vpRect.left - lensRadius,
      lensTop: e.clientY - vpRect.top - lensRadius,
      normX,
      normY,
      imgWidth: imgRect.width,
      imgHeight: imgRect.height,
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={item.title}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-5xl max-h-[92vh] flex flex-col rounded-xl bg-[#0B0C0E] border border-[#2A2926] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-[#121316] border-b border-[#2A2926] shrink-0">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm text-[#ECEAE4] font-medium truncate max-w-md">{item.title}</p>
              {naturalDims && (
                <span className="inline-flex items-center px-2 py-0.5 text-[10px] font-mono font-semibold rounded-full bg-[#D4A853]/15 text-[#D4A853] border border-[#D4A853]/40 shrink-0">
                  {naturalDims.width} × {naturalDims.height} px • HD Master
                </span>
              )}
            </div>
            {item.displayDomain && (
              <p className="text-[11px] font-mono text-[#6B6965] truncate mt-0.5">
                {item.displayDomain}
              </p>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setLoupeEnabled((prev) => {
                  if (prev) setLoupePos(null);
                  return !prev;
                });
              }}
              title="Toggle or Hold Z for Optical Loupe"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-mono rounded-lg border transition-colors ${
                loupeEnabled
                  ? 'bg-[#D4A853]/20 text-[#D4A853] border-[#D4A853]/60 font-semibold'
                  : 'bg-[#1A1B1F] hover:bg-[#25262B] text-[#A6A29A] hover:text-[#ECEAE4] border-[#2A2926]'
              }`}
            >
              <ZoomIn className="w-3.5 h-3.5" />
              <span>Loupe</span>
            </button>
            {([2.5, 4.0] as const).map((zoomLevel) => {
              const isSelected = loupeZoom === zoomLevel;
              return (
                <button
                  key={zoomLevel}
                  type="button"
                  onClick={() => {
                    setLoupeZoom(zoomLevel);
                    setLoupeEnabled(true);
                  }}
                  title={`Set Optical Loupe zoom to ${zoomLevel.toFixed(1)}x`}
                  className={`px-2 py-1.5 text-[11px] font-mono rounded-lg border transition-colors ${
                    loupeEnabled && isSelected
                      ? 'bg-[#D4A853]/25 text-[#D4A853] border-[#D4A853]/70 font-semibold'
                      : isSelected
                      ? 'bg-[#1A1B1F] text-[#D4A853] border-[#D4A853]/35'
                      : 'bg-[#1A1B1F] hover:bg-[#25262B] text-[#A6A29A] hover:text-[#ECEAE4] border-[#2A2926]'
                  }`}
                >
                  {zoomLevel.toFixed(1)}x
                </button>
              );
            })}
            <button
              type="button"
              onClick={onClose}
              title="Close (Esc)"
              aria-label="Close image preview"
              className="ml-1 p-1.5 rounded text-[#A6A29A] hover:text-[#ECEAE4] hover:bg-[#1A1B1F] transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Image Viewport */}
        <div
          ref={viewportRef}
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setLoupePos(null)}
          className="relative flex-1 min-h-[350px] max-h-[74vh] flex items-center justify-center p-4 bg-black/60 overflow-hidden select-none"
        >
          <img
            ref={imgRef}
            src={activeSrc}
            alt={item.title}
            referrerPolicy="no-referrer"
            draggable={false}
            className="max-h-[70vh] w-auto max-w-full object-contain rounded-lg shadow-xl cursor-crosshair"
            onLoad={(e) => {
              const el = e.currentTarget;
              if (el.naturalWidth > 0 && el.naturalHeight > 0) {
                setNaturalDims({ width: el.naturalWidth, height: el.naturalHeight });
              }
            }}
            onError={() => {
              if (!triedFallback && item.fallbackSrc && item.fallbackSrc !== activeSrc) {
                setTriedFallback(true);
                setNaturalDims(null);
                setActiveSrc(item.fallbackSrc);
              }
            }}
          />

          {/* HiDPI Hardware Canvas Optical Loupe */}
          {loupeEnabled && loupePos && activeSrc && (
            <div
              className="absolute w-52 h-52 rounded-full border-2 border-[#D4A853] shadow-[0_0_35px_rgba(0,0,0,0.85)] pointer-events-none overflow-hidden bg-[#0B0C0E]"
              style={{
                left: `${loupePos.lensLeft}px`,
                top: `${loupePos.lensTop}px`,
              }}
            >
              <canvas ref={canvasRef} className="w-full h-full block" />
              {/* Subtle Gold Precision Crosshairs (+) */}
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="w-5 h-px bg-[#D4A853]/75 shadow" />
              </div>
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="h-5 w-px bg-[#D4A853]/75 shadow" />
              </div>
              <span className="absolute bottom-2 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-mono text-[#D4A853] border border-[#D4A853]/40">
                {loupeZoom.toFixed(1)}x
              </span>
            </div>
          )}
        </div>

        {/* Footer: Prev / Next Gallery Navigation + External Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-[#121316] border-t border-[#2A2926] shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => canPrev && onChangeIndex(currentIndex - 1)}
              disabled={!canPrev}
              title="Previous Photo (←)"
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-mono rounded-lg bg-[#1A1B1F] hover:bg-[#25262B] text-[#A6A29A] hover:text-[#ECEAE4] border border-[#2A2926] disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Previous
            </button>
            <span className="text-xs font-mono text-[#A6A29A] px-1">
              Photo {currentIndex + 1} of {items.length}
            </span>
            <button
              type="button"
              onClick={() => canNext && onChangeIndex(currentIndex + 1)}
              disabled={!canNext}
              title="Next Photo (→)"
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-mono rounded-lg bg-[#1A1B1F] hover:bg-[#25262B] text-[#A6A29A] hover:text-[#ECEAE4] border border-[#2A2926] disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            >
              Next
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href={item.url}
              target="frametrace_browser_window"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#1A1B1F] hover:bg-[#25262B] text-[#ECEAE4] border border-[#2A2926] transition-colors"
            >
              <ExternalLink className="w-3 h-3" />
              Open Full Image ↗
            </a>
            <button
              type="button"
              onClick={() => openGoogleCompanion(lensUrl)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#D4A853]/15 hover:bg-[#D4A853]/25 text-[#D4A853] border border-[#D4A853]/35 transition-colors"
            >
              <Search className="w-3 h-3" />
              Search with Google Lens ↗
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function ImageGridTile({
  result,
  onSelect,
}: {
  result: QuickResult;
  onSelect: (src: string) => void;
}) {
  const primarySrc = result.imgSrc || result.thumbnail || '';
  const fallbackSrc =
    result.imgSrc && result.thumbnail && result.thumbnail !== result.imgSrc
      ? result.thumbnail
      : '';
  const [activeSrc, setActiveSrc] = useState<string>(primarySrc);
  const [triedFallback, setTriedFallback] = useState(false);
  const [hidden, setHidden] = useState(!primarySrc);

  if (hidden || !activeSrc) {
    return null;
  }

  return (
    <button
      onClick={() => onSelect(activeSrc)}
      className="group relative rounded-lg overflow-hidden border border-[#312F2B] bg-[#1A1917] hover:border-[#C8A44A]/50 transition-colors aspect-square"
      title={result.title}
    >
      <img
        src={activeSrc}
        alt={result.title}
        referrerPolicy="no-referrer"
        className="w-full h-full object-cover transition-transform group-hover:scale-105"
        onError={() => {
          if (!triedFallback && fallbackSrc) {
            setTriedFallback(true);
            setActiveSrc(fallbackSrc);
          } else {
            setHidden(true);
          }
        }}
      />
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
        <p className="text-[10px] text-white truncate">{result.title}</p>
        <p className="text-[9px] text-[#A6A29A] truncate">{result.displayDomain}</p>
      </div>
    </button>
  );
}

function VideoResultCard({
  result,
  onPreview,
}: {
  result: QuickResult;
  onPreview: (result: QuickResult) => void;
}) {
  const previewTarget = resolveVideoPreviewTarget(result.url);
  const canPreview = previewTarget.kind !== 'unsupported';
  const [thumbFailed, setThumbFailed] = useState(false);
  const hasThumb = Boolean(result.thumbnail) && !thumbFailed;

  return (
    <div className="flex gap-3 py-3 border-b border-[#1E1D1A]">
      {/* Thumbnail with duration badge — omitted cleanly when no thumbnail is available */}
      {hasThumb && (
        <div
          className={`relative shrink-0 w-32 h-20 rounded-md overflow-hidden bg-[#1A1917] border border-[#312F2B] ${canPreview ? 'cursor-pointer hover:border-[#C8A44A]/60 hover:ring-1 hover:ring-[#C8A44A]/30 transition-all' : ''}`}
          onClick={canPreview ? () => onPreview(result) : undefined}
          title={canPreview ? 'Preview in-app' : undefined}
        >
          <img
            src={result.thumbnail}
            alt={result.title}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-top"
            onError={() => setThumbFailed(true)}
          />
          {result.duration && (
            <span className="absolute bottom-1 right-1 px-1 py-0.5 text-[10px] font-mono font-bold bg-black/80 text-white rounded">
              {result.duration}
            </span>
          )}
        </div>
      )}

      {/* Info */}
      <div className="flex-1 min-w-0">
        {/* Compact platform favicon + domain + duration row when no thumbnail is shown */}
        {!hasThumb && (
          <div className="flex items-center gap-1.5 mb-1">
            <img
              src={getFaviconUrl(result.displayDomain)}
              alt=""
              width={14}
              height={14}
              referrerPolicy="no-referrer"
              className="w-3.5 h-3.5 rounded-sm shrink-0"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = 'none';
              }}
            />
            <span className="text-xs text-[#6B6965] font-mono truncate">
              {result.displayDomain}
            </span>
            {result.duration && (
              <span className="px-1.5 py-0.5 text-[10px] font-mono font-semibold bg-[#1E1D1A] text-[#A6A29A] border border-[#312F2B] rounded">
                {result.duration}
              </span>
            )}
          </div>
        )}

        {/* Title — click opens in-app modal if embeddable, else named browser window */}
        {canPreview ? (
          <button
            onClick={() => onPreview(result)}
            className="text-sm font-semibold text-[#C8A44A] hover:text-[#E5C97A] hover:underline underline-offset-2 transition-colors line-clamp-2 text-left"
          >
            {result.title}
          </button>
        ) : (
          <a
            href={result.url}
            target="frametrace_browser_window"
            rel="noopener noreferrer"
            className="text-sm font-semibold text-[#C8A44A] hover:text-[#E5C97A] hover:underline underline-offset-2 transition-colors line-clamp-2"
          >
            {result.title}
          </a>
        )}

        {hasThumb && (
          <p className="text-xs text-[#6B6965] mt-0.5 font-mono">{result.displayDomain}</p>
        )}
        {result.snippet && (
          <p className="text-xs text-[#A6A29A] mt-1 line-clamp-2">{result.snippet}</p>
        )}
        <div className="flex items-center gap-2 mt-1.5">
          {/* Watch ↗ always opens in the named browser window */}
          <a
            href={result.url}
            target="frametrace_browser_window"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[11px] font-mono text-[#A6A29A] hover:text-[#ECEAE4] transition-colors"
          >
            <ExternalLink className="w-3 h-3" />
            Watch ↗
          </a>
          {/* Preview button as secondary CTA when in-app playback is available */}
          {canPreview && (
            <button
              onClick={() => onPreview(result)}
              className="inline-flex items-center gap-1 text-[11px] font-mono text-[#D97757] hover:text-[#F09070] transition-colors"
            >
              <Eye className="w-3 h-3" />
              Preview
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export function GoogleQuickTab({ searxngUrl }: GoogleQuickTabProps) {
  const [inputValue, setInputValue] = useState('');
  const [activeTab, setActiveTab] = useState<QuickTab>('all');
  const [category, setCategory] = useState<QuickCategory>('auto');
  const [safeSearchOff, setSafeSearchOff] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<QuickResult[] | null>(null);
  const [currentQuery, setCurrentQuery] = useState('');
  const [pageno, setPageno] = useState(1);
  const [hasSearched, setHasSearched] = useState(false);
  const [endOfResultsReached, setEndOfResultsReached] = useState(false);

  // Video preview modal state
  const [previewItems, setPreviewItems] = useState<SearchVideoPreviewResultItem[]>([]);
  const [previewIndex, setPreviewIndex] = useState(0);
  const [previewOpen, setPreviewOpen] = useState(false);

  // Web reader modal state
  const [readerItems, setReaderItems] = useState<QuickResult[]>([]);
  const [readerIndex, setReaderIndex] = useState(0);
  const [readerOpen, setReaderOpen] = useState(false);

  // Image preview modal state
  const [imgPreview, setImgPreview] = useState<{
    items: ImagePreviewGalleryItem[];
    index: number;
  } | null>(null);

  // Persistent Quick Search & Viewed History state
  const [history, setHistory] = useState<GoogleQuickHistoryStore>(() => loadGoogleQuickHistory());
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const seenMediaKeysRef = useRef<Map<string, number>>(new Map());
  const seenQueryKeyRef = useRef<string>('');
  const nextCursorRef = useRef<string | undefined>(undefined);
  const consecutiveEmptyImagesRef = useRef<number>(0);

  // Record viewed video when previewOpen / previewIndex changes
  useEffect(() => {
    if (!previewOpen || previewItems.length === 0) return;
    const item = previewItems[previewIndex];
    if (!item?.url) return;
    setHistory((prev) =>
      recordQuickViewedHistory(prev, {
        title: item.title,
        url: item.url,
        domain: item.domain || '',
        type: 'video',
        thumbnail: item.thumbnail,
      })
    );
  }, [previewOpen, previewItems, previewIndex]);

  // Record viewed article when readerOpen / readerIndex changes
  useEffect(() => {
    if (!readerOpen || readerItems.length === 0) return;
    const item = readerItems[readerIndex];
    if (!item?.url) return;
    setHistory((prev) =>
      recordQuickViewedHistory(prev, {
        title: item.title,
        url: item.url,
        domain: item.displayDomain || '',
        type: 'article',
        thumbnail: item.thumbnail,
      })
    );
  }, [readerOpen, readerItems, readerIndex]);

  // Record viewed image when imgPreview opens or navigates
  useEffect(() => {
    if (!imgPreview || imgPreview.items.length === 0) return;
    const activeItem = imgPreview.items[imgPreview.index];
    if (!activeItem?.url) return;
    let domain = activeItem.displayDomain || '';
    if (!domain) {
      try {
        domain = new URL(activeItem.url).hostname.replace(/^www\./, '');
      } catch {
        domain = '';
      }
    }
    setHistory((prev) =>
      recordQuickViewedHistory(prev, {
        title: activeItem.title,
        url: activeItem.url,
        domain,
        type: 'image',
        thumbnail: activeItem.src,
      })
    );
  }, [imgPreview]);

  const resolvedSearxng =
    searxngUrl ||
    (() => {
      try {
        return localStorage.getItem('frametrace_searxng_url_v1') || undefined;
      } catch {
        return undefined;
      }
    })();

  const doSearch = useCallback(
    async (
      query: string,
      tab: QuickTab,
      page: number,
      overrides?: { safeSearchOff?: boolean; category?: QuickCategory }
    ) => {
      const trimmed = query.trim();
      if (!trimmed) return;
      const effectiveCategory = overrides?.category ?? category;
      const effectiveSafeSearch =
        effectiveCategory === 'unfiltered'
          ? true
          : (overrides?.safeSearchOff ?? safeSearchOff);

      setLoading(true);
      setError(null);
      setEndOfResultsReached(false);
      try {
        const queryKey = `${trimmed.toLowerCase()}::${tab}::${effectiveCategory}`;
        if (page === 1 || seenQueryKeyRef.current !== queryKey) {
          seenMediaKeysRef.current = new Map();
          seenQueryKeyRef.current = queryKey;
          nextCursorRef.current = undefined;
          consecutiveEmptyImagesRef.current = 0;
        }

        const customBlockedDomains = getSavedCustomBlockedDomains();
        const blockedList = parseBlockedDomainSet(customBlockedDomains);

        const resp = await fetch('/api/quick-search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query: trimmed,
            tab,
            pageno: page,
            safeSearchOff: effectiveSafeSearch,
            searxngUrl: resolvedSearxng,
            category: effectiveCategory,
            customBlockedDomains,
          }),
        });
        if (!resp.ok) {
          const err = await resp.json().catch(() => ({ error: `HTTP ${resp.status}` }));
          throw new Error(err.error || `HTTP ${resp.status}`);
        }
        const data: QuickSearchResponse = await resp.json();
        const effectivePage = data.pageno || page;
        nextCursorRef.current = data.nextCursor;

        let finalResults: QuickResult[] = data.results.filter(
          (item) => !isResultBlocked(item, blockedList)
        );

        if (tab === 'images') {
          const deduped: QuickResult[] = [];
          for (const item of finalResults) {
            const rawKey = (item.imgSrc || item.thumbnail || item.url || '').trim();
            const key = normalizeMediaDedupKey(rawKey);
            if (!key) continue;
            const slugKey = extractClientImageSlug(
              item.imgSrc || item.thumbnail || item.url,
              item.title
            );
            const firstPage = seenMediaKeysRef.current.get(key);
            const firstSlugPage = slugKey ? seenMediaKeysRef.current.get(slugKey) : undefined;
            if (firstPage !== undefined && firstPage !== effectivePage) continue;
            if (firstSlugPage !== undefined && firstSlugPage !== effectivePage) continue;
            seenMediaKeysRef.current.set(key, effectivePage);
            if (slugKey) seenMediaKeysRef.current.set(slugKey, effectivePage);
            deduped.push(item);
          }
          finalResults = deduped;
        }

        if (effectivePage > 1 && finalResults.length === 0) {
          setEndOfResultsReached(true);
          setPageno(effectivePage);
          setHasSearched(true);
        } else {
          setResults(finalResults);
          setCurrentQuery(data.query || trimmed);
          setPageno(effectivePage);
          setHasSearched(true);
          setHistory((prev) =>
            recordQuickSearchHistory(prev, {
              query: data.query || trimmed,
              tab,
              resultCount: finalResults.length,
            })
          );
        }
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Search failed');
        if (page <= 1) {
          setResults([]);
        }
      } finally {
        setLoading(false);
      }
    },
    [safeSearchOff, resolvedSearxng, category]
  );

  const handleLoadMoreImages = async () => {
    if (loading || loadingMore || endOfResultsReached || !currentQuery) return;
    setLoadingMore(true);
    setError(null);
    try {
      const effectiveSafeSearch = category === 'unfiltered' ? true : safeSearchOff;
      const customBlockedDomains = getSavedCustomBlockedDomains();
      const blockedList = parseBlockedDomainSet(customBlockedDomains);

      // Extract existing image URLs/keys + slugs from current results state
      const existingKeys = new Set<string>();
      for (const r of results || []) {
        const rawKey = (r.imgSrc || r.thumbnail || r.url || '').trim();
        const normKey = normalizeMediaDedupKey(rawKey);
        if (rawKey) existingKeys.add(rawKey);
        if (normKey) existingKeys.add(normKey);
        const slugKey = extractClientImageSlug(r.imgSrc || r.thumbnail || r.url, r.title);
        if (slugKey) existingKeys.add(slugKey);
      }

      const fetchImagePage = async (targetPage: number): Promise<QuickSearchResponse> => {
        const resp = await fetch('/api/quick-search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query: currentQuery,
            tab: 'images',
            pageno: targetPage,
            safeSearchOff: effectiveSafeSearch,
            searxngUrl: resolvedSearxng,
            nextCursor: nextCursorRef.current,
            category,
            customBlockedDomains,
          }),
        });
        if (!resp.ok) {
          const err = await resp.json().catch(() => ({ error: `HTTP ${resp.status}` }));
          throw new Error(err.error || `HTTP ${resp.status}`);
        }
        return (await resp.json()) as QuickSearchResponse;
      };

      const filterIncoming = (items: QuickResult[]): QuickResult[] => {
        const unique: QuickResult[] = [];
        for (const item of items) {
          if (isResultBlocked(item, blockedList)) continue;
          const rawKey = (item.imgSrc || item.thumbnail || item.url || '').trim();
          const normKey = normalizeMediaDedupKey(rawKey);
          if (!rawKey && !normKey) continue;
          const slugKey = extractClientImageSlug(
            item.imgSrc || item.thumbnail || item.url,
            item.title
          );
          if (existingKeys.has(rawKey) || existingKeys.has(normKey)) continue;
          if (slugKey && existingKeys.has(slugKey)) continue;
          if (rawKey) existingKeys.add(rawKey);
          if (normKey) existingKeys.add(normKey);
          if (slugKey) existingKeys.add(slugKey);
          unique.push(item);
        }
        return unique;
      };

      let targetPage = pageno + 1;
      let data = await fetchImagePage(targetPage);
      let effectivePage = data.pageno || targetPage;
      nextCursorRef.current = data.nextCursor;
      let uniqueNewItems = filterIncoming(data.results);
      let totalRawCount = data.results.length;

      // If a batch has fewer than 6 new unique items and pageno < 15,
      // automatically increment pageno and fetch the next query angle once behind the scenes.
      if (uniqueNewItems.length < 6 && effectivePage < 15) {
        targetPage = effectivePage + 1;
        const nextData = await fetchImagePage(targetPage);
        effectivePage = nextData.pageno || targetPage;
        nextCursorRef.current = nextData.nextCursor;
        totalRawCount += nextData.results.length;
        const extraUnique = filterIncoming(nextData.results);
        uniqueNewItems = [...uniqueNewItems, ...extraUnique];
      }

      if (totalRawCount === 0 && uniqueNewItems.length === 0) {
        setEndOfResultsReached(true);
      } else if (uniqueNewItems.length > 0) {
        setResults((prev) => [...(prev || []), ...uniqueNewItems]);
      }
      setPageno(effectivePage);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load more images');
    } finally {
      setLoadingMore(false);
    }
  };

  const handleCategoryChange = (nextCategory: QuickCategory) => {
    setCategory(nextCategory);
    const nextSafe = nextCategory === 'unfiltered' ? true : safeSearchOff;
    if (nextCategory === 'unfiltered') {
      setSafeSearchOff(true);
    }
    if (hasSearched && currentQuery) {
      setPageno(1);
      doSearch(currentQuery, activeTab, 1, {
        category: nextCategory,
        safeSearchOff: nextSafe,
      });
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputValue.trim()) return;
    setPageno(1);
    doSearch(inputValue, activeTab, 1);
  };

  const handleTabChange = (tab: QuickTab) => {
    setActiveTab(tab);
    if (hasSearched && currentQuery) {
      setPageno(1);
      doSearch(currentQuery, tab, 1);
    }
  };

  const handlePrevPage = () => {
    if (pageno <= 1) return;
    const next = pageno - 1;
    setPageno((p) => Math.max(1, p - 1));
    doSearch(currentQuery, activeTab, next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNextPage = () => {
    const next = pageno + 1;
    setPageno((p) => p + 1);
    doSearch(currentQuery, activeTab, next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openVideoPreview = (result: QuickResult) => {
    const item: SearchVideoPreviewResultItem = {
      id: result.url,
      title: result.title,
      url: result.url,
      thumbnail: result.thumbnail,
      duration: result.duration,
      domain: result.displayDomain,
      snippet: result.snippet,
      isVideo: true,
    };
    setPreviewItems([item]);
    setPreviewIndex(0);
    setPreviewOpen(true);
  };

  const openWebReader = (idx: number) => {
    if (!results || results.length === 0) return;
    setReaderItems(results);
    setReaderIndex(idx);
    setReaderOpen(true);
  };

  const handleSelectHistorySearch = (query: string, tab: QuickTab) => {
    setInputValue(query);
    setActiveTab(tab);
    setPageno(1);
    doSearch(query, tab, 1);
  };

  const handleSelectHistoryViewed = (item: QuickHistoryViewedEntry) => {
    if (item.type === 'video') {
      setPreviewItems([
        {
          id: item.url,
          title: item.title,
          url: item.url,
          thumbnail: item.thumbnail,
          domain: item.domain,
          isVideo: true,
        },
      ]);
      setPreviewIndex(0);
      setPreviewOpen(true);
    } else if (item.type === 'image') {
      setImgPreview({
        items: [
          {
            src: item.thumbnail || item.url,
            title: item.title,
            url: item.url,
            displayDomain: item.domain,
          },
        ],
        index: 0,
      });
    } else {
      setReaderItems([
        {
          title: item.title,
          url: item.url,
          displayDomain: item.domain,
          thumbnail: item.thumbnail,
          snippet: '',
          engine: 'history',
        },
      ]);
      setReaderIndex(0);
      setReaderOpen(true);
    }
  };

  const handleRemoveSearchHistory = (id: string) => {
    setHistory((prev) => {
      const next = { ...prev, searches: prev.searches.filter((s) => s.id !== id) };
      saveGoogleQuickHistory(next);
      return next;
    });
  };

  const handleRemoveViewedHistory = (id: string) => {
    setHistory((prev) => {
      const next = { ...prev, viewedItems: prev.viewedItems.filter((v) => v.id !== id) };
      saveGoogleQuickHistory(next);
      return next;
    });
  };

  const handleClearAllHistory = () => {
    const empty: GoogleQuickHistoryStore = { searches: [], viewedItems: [] };
    saveGoogleQuickHistory(empty);
    setHistory(empty);
  };

  // Deduplicated recent queries for quick chips when search input is empty
  const recentChipSearches = history.searches
    .filter((entry, idx, arr) =>
      arr.findIndex((x) => x.query.toLowerCase() === entry.query.toLowerCase()) === idx
    )
    .slice(0, 6);

  const historyTotalCount = history.searches.length + history.viewedItems.length;

  // ─── Companion bar buttons ────────────────────────────────────────────────
  const companionQuery = hasSearched ? currentQuery : inputValue;

  const CompanionBar = () => (
    <div className="flex flex-wrap items-center gap-1.5 mt-2">
      <span className="text-[10px] text-[#6B6965] font-mono uppercase tracking-wider mr-1">Live Google</span>
      {(
        [
          { label: 'Google ↗', tab: 'all' as QuickTab },
          { label: 'Images ↗', tab: 'images' as QuickTab },
          { label: 'Videos ↗', tab: 'videos' as QuickTab },
          { label: 'Lens ↗', tab: null },
        ] as { label: string; tab: QuickTab | null }[]
      ).map(({ label, tab: btnTab }) => {
        const url =
          btnTab === null
            ? `https://lens.google.com/?q=${encodeURIComponent(companionQuery)}`
            : buildGoogleSearchUrl(companionQuery, btnTab);
        return (
          <button
            key={label}
            onClick={() => openGoogleCompanion(url)}
            title={`Open in companion window`}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-mono rounded bg-[#1E1D1A] hover:bg-[#2C2A26] text-[#A6A29A] hover:text-[#ECEAE4] border border-[#312F2B] transition-colors"
          >
            <Globe className="w-3 h-3" />
            {label}
          </button>
        );
      })}
    </div>
  );

  // ─── Tab buttons ──────────────────────────────────────────────────────────
  const TAB_CONFIG: { id: QuickTab; label: string; Icon: React.FC<{ className?: string }> }[] = [
    { id: 'all', label: 'All', Icon: Search },
    { id: 'images', label: 'Images', Icon: ImageIcon },
    { id: 'videos', label: 'Videos', Icon: Video },
    { id: 'news', label: 'News', Icon: Newspaper },
  ];

  // ─── Result renderers ────────────────────────────────────────────────────

  const renderWebResult = (result: QuickResult, idx: number) => {
    const previewTarget = resolveVideoPreviewTarget(result.url);
    const canPreview = previewTarget.kind !== 'unsupported';
    return (
      <div
        key={`${result.url}-${idx}`}
        className="flex gap-3 py-4 border-b border-[#1E1D1A] group"
      >
        {/* Favicon + domain breadcrumb */}
        <div className="shrink-0 mt-0.5">
          <img
            src={getFaviconUrl(result.displayDomain)}
            alt=""
            width={16}
            height={16}
            referrerPolicy="no-referrer"
            className="w-4 h-4 rounded-sm"
            onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
          />
        </div>
        <div className="flex-1 min-w-0">
          {/* Domain + URL breadcrumb */}
          <div className="flex items-center gap-1.5 mb-0.5">
            <span className="text-xs text-[#6B6965] font-mono truncate max-w-xs">
              {result.displayDomain}
            </span>
            {result.engine && (
              <span className="text-[10px] text-[#4A4845] font-mono">· {result.engine}</span>
            )}
          </div>
          {/* Title — opens in-app video preview if embeddable, else in-app web reader */}
          {canPreview ? (
            <button
              onClick={() => openVideoPreview(result)}
              className="text-sm font-semibold text-[#C8A44A] hover:text-[#E5C97A] hover:underline underline-offset-2 transition-colors line-clamp-2 leading-snug text-left"
            >
              {result.title}
            </button>
          ) : (
            <a
              href={result.url}
              target="frametrace_browser_window"
              rel="noopener noreferrer"
              onClick={(e) => {
                e.preventDefault();
                openWebReader(idx);
              }}
              className="text-sm font-semibold text-[#C8A44A] hover:text-[#E5C97A] hover:underline underline-offset-2 transition-colors line-clamp-2 leading-snug cursor-pointer"
            >
              {result.title}
            </a>
          )}
          {/* Snippet + date */}
          <p className="mt-1 text-xs text-[#A6A29A] leading-relaxed line-clamp-2">
            {result.snippet}
            {result.publishedDate && (
              <span className="ml-1.5 text-[#6B6965]">· {formatDate(result.publishedDate)}</span>
            )}
          </p>
          {/* Actions — Read In-App + external fallback when NOT video-previewable */}
          {!canPreview && (
            <div className="flex items-center gap-3 mt-1.5">
              <button
                type="button"
                onClick={() => openWebReader(idx)}
                className="inline-flex items-center gap-1 text-[11px] font-mono text-[#D4A853] hover:text-[#E5C97A] transition-colors"
              >
                <BookOpen className="w-3 h-3" />
                Read In-App
              </button>
              <a
                href={result.url}
                target="frametrace_browser_window"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-mono text-[#A6A29A] hover:text-[#ECEAE4] transition-colors"
              >
                <ExternalLink className="w-3 h-3" />
                Open ↗
              </a>
            </div>
          )}
        </div>
        {/* Right thumbnail — click to preview video in-app, else open in-app web reader */}
        {result.thumbnail && (
          <div className="shrink-0">
            {canPreview ? (
              <button
                onClick={() => openVideoPreview(result)}
                className="block"
                title="Preview in-app"
              >
                <img
                  src={result.thumbnail}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-16 h-16 object-cover rounded border border-[#312F2B] opacity-80 group-hover:opacity-100 hover:border-[#C8A44A]/60 transition-all"
                  onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                />
              </button>
            ) : (
              <a
                href={result.url}
                target="frametrace_browser_window"
                rel="noopener noreferrer"
                onClick={(e) => {
                  e.preventDefault();
                  openWebReader(idx);
                }}
                title="Read in-app"
              >
                <img
                  src={result.thumbnail}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-16 h-16 object-cover rounded border border-[#312F2B] opacity-80 group-hover:opacity-100 hover:border-[#C8A44A]/60 transition-all"
                  onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                />
              </a>
            )}
          </div>
        )}
      </div>
    );
  };

  const renderImageResult = (result: QuickResult, idx: number) => (
    <ImageGridTile
      key={`${result.url}-${result.imgSrc || result.thumbnail || idx}-${idx}`}
      result={result}
      onSelect={(src) => {
        const galleryItems: ImagePreviewGalleryItem[] = [];
        let clickedGalleryIdx = 0;
        for (let i = 0; i < (results || []).length; i++) {
          const r = results![i];
          const primary = i === idx ? src : r.imgSrc || r.thumbnail || '';
          if (!primary) continue;
          const fallback =
            r.imgSrc && r.thumbnail && r.thumbnail !== primary ? r.thumbnail : undefined;
          if (i === idx) {
            clickedGalleryIdx = galleryItems.length;
          }
          galleryItems.push({
            src: primary,
            fallbackSrc: fallback,
            title: r.title,
            url: r.url,
            displayDomain: r.displayDomain,
          });
        }
        if (galleryItems.length === 0) {
          galleryItems.push({
            src,
            title: result.title,
            url: result.url,
            displayDomain: result.displayDomain,
          });
          clickedGalleryIdx = 0;
        }
        setImgPreview({ items: galleryItems, index: clickedGalleryIdx });
      }}
    />
  );

  const renderVideoResult = (result: QuickResult, idx: number) => (
    <VideoResultCard
      key={`${result.url}-${idx}`}
      result={result}
      onPreview={openVideoPreview}
    />
  );

  // ─── Render ───────────────────────────────────────────────────────────────

  const renderCategoryPills = (centered = false) => (
    <div
      className={`flex flex-wrap items-center gap-1.5 ${centered ? 'justify-center mt-3 max-w-xl w-full' : ''}`}
    >
      {CATEGORY_PILLS.map((pill) => {
        const isActive = category === pill.id;
        return (
          <button
            key={pill.id}
            type="button"
            onClick={() => handleCategoryChange(pill.id)}
            className={`px-2.5 py-1 text-[11px] font-mono rounded-full border transition-colors ${
              isActive
                ? 'bg-[#D4A853]/20 text-[#D4A853] border-[#D4A853]/60 font-semibold'
                : 'bg-[#1A1917] text-[#A6A29A] hover:text-[#ECEAE4] border-[#2C2A26] hover:border-[#3A3733]'
            }`}
          >
            {pill.label}
          </button>
        );
      })}
    </div>
  );

  const isPreSearch = !hasSearched;

  return (
    <div className="w-full min-h-[400px] flex flex-col">

      {/* ── Pre-search centered hero ── */}
      {isPreSearch && (
        <div className="flex flex-col items-center justify-center flex-1 py-16 px-4">
          <div className="flex items-center gap-2 mb-6">
            <Globe className="w-7 h-7 text-[#C8A44A]" />
            <span className="text-2xl font-bold text-[#ECEAE4] tracking-tight">
              Google<span className="text-[#C8A44A]">Quick</span>
            </span>
            <span className="ml-1 px-2 py-0.5 text-[10px] font-mono font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 rounded">
              0 CREDITS
            </span>
            <button
              type="button"
              onClick={() => setIsHistoryOpen(true)}
              className="ml-2 inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono rounded-lg bg-[#1A1917] hover:bg-[#2C2A26] text-[#A6A29A] hover:text-[#D4A853] border border-[#312F2B] transition-colors"
              title="Open Search & Viewed History"
            >
              <History className="w-3.5 h-3.5 text-[#D4A853]" />
              <span>History</span>
              {historyTotalCount > 0 && (
                <span className="px-1.5 py-0.2 rounded bg-[#D4A853]/15 text-[#D4A853] text-[10px]">
                  {historyTotalCount}
                </span>
              )}
            </button>
          </div>
          <form onSubmit={handleSubmit} className="w-full max-w-xl">
            <div className="relative flex items-center">
              <Search className="absolute left-4 w-4 h-4 text-[#6B6965] pointer-events-none" />
              <input
                ref={inputRef}
                type="text"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                placeholder="Search anything…"
                className="w-full pl-11 pr-4 py-3.5 rounded-xl bg-[#1A1917] border border-[#312F2B] focus:border-[#C8A44A]/60 focus:outline-none text-[#ECEAE4] placeholder-[#4A4845] text-sm transition-colors"
                autoFocus
              />
              <button
                type="submit"
                disabled={loading}
                className="absolute right-3 px-3 py-1.5 rounded-lg bg-[#C8A44A]/20 hover:bg-[#C8A44A]/30 text-[#C8A44A] text-xs font-semibold transition-colors disabled:opacity-50"
              >
                {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Search'}
              </button>
            </div>
          </form>
          {/* Category Pills Bar */}
          {renderCategoryPills(true)}
          {/* Recent search chips when input is empty */}
          {!inputValue.trim() && recentChipSearches.length > 0 && (
            <div className="w-full max-w-xl flex flex-wrap items-center justify-center gap-1.5 mt-3">
              <span className="text-[11px] font-mono text-[#6B6965] mr-1">Recent:</span>
              {recentChipSearches.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => handleSelectHistorySearch(entry.query, entry.tab)}
                  className="px-2.5 py-1 text-xs font-mono rounded-full bg-[#1A1917] hover:bg-[#2C2A26] text-[#A6A29A] hover:text-[#D4A853] border border-[#312F2B] hover:border-[#D4A853]/40 transition-colors"
                >
                  {entry.query}
                </button>
              ))}
            </div>
          )}
          {/* Companion bar */}
          <div className="mt-4">
            <CompanionBar />
          </div>
        </div>
      )}

      {/* ── Post-search compact header ── */}
      {hasSearched && (
        <div className="sticky top-0 z-10 bg-[#141311]/95 backdrop-blur-sm border-b border-[#312F2B] px-4 py-3 space-y-2">
          {/* Search bar row */}
          <form onSubmit={handleSubmit} className="flex items-center gap-2">
            <div className="relative flex-1 flex items-center">
              <Search className="absolute left-3 w-3.5 h-3.5 text-[#6B6965] pointer-events-none" />
              <input
                type="text"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                placeholder="Search…"
                className="w-full pl-9 pr-4 py-2 rounded-lg bg-[#1A1917] border border-[#312F2B] focus:border-[#C8A44A]/60 focus:outline-none text-[#ECEAE4] placeholder-[#4A4845] text-sm transition-colors"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="px-3 py-2 rounded-lg bg-[#C8A44A]/20 hover:bg-[#C8A44A]/30 text-[#C8A44A] text-xs font-semibold transition-colors shrink-0 disabled:opacity-50"
            >
              {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Go'}
            </button>
            <button
              type="button"
              onClick={() => setIsHistoryOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg bg-[#1A1917] hover:bg-[#2C2A26] text-[#A6A29A] hover:text-[#D4A853] border border-[#312F2B] text-xs font-mono transition-colors shrink-0"
              title="Open Search & Viewed History"
            >
              <History className="w-3.5 h-3.5 text-[#D4A853]" />
              <span className="hidden sm:inline">History</span>
              {historyTotalCount > 0 && (
                <span className="px-1.5 py-0.2 rounded bg-[#D4A853]/15 text-[#D4A853] text-[10px]">
                  {historyTotalCount}
                </span>
              )}
            </button>
          </form>
          {/* Category Pills Bar */}
          {renderCategoryPills(true)}
          {/* Recent search chips when input is empty */}
          {!inputValue.trim() && recentChipSearches.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-mono text-[#6B6965] mr-1">Recent:</span>
              {recentChipSearches.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => handleSelectHistorySearch(entry.query, entry.tab)}
                  className="px-2.5 py-0.5 text-[11px] font-mono rounded-full bg-[#1A1917] hover:bg-[#2C2A26] text-[#A6A29A] hover:text-[#D4A853] border border-[#312F2B] hover:border-[#D4A853]/40 transition-colors"
                >
                  {entry.query}
                </button>
              ))}
            </div>
          )}

          {/* Category Pills Bar */}
          {renderCategoryPills(false)}

          {/* Sub-tabs + SafeSearch toggle + companion bar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-0.5">
              {TAB_CONFIG.map(({ id, label, Icon }) => (
                <button
                  key={id}
                  onClick={() => handleTabChange(id)}
                  className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    activeTab === id
                      ? 'bg-[#C8A44A]/20 text-[#C8A44A] border border-[#C8A44A]/40'
                      : 'text-[#A6A29A] hover:text-[#ECEAE4] hover:bg-[#1E1D1A]'
                  }`}
                >
                  <Icon className="w-3 h-3" />
                  {label}
                </button>
              ))}
              <button
                onClick={() => {
                  const next = !safeSearchOff;
                  setSafeSearchOff(next);
                  if (hasSearched && currentQuery) {
                    doSearch(currentQuery, activeTab, pageno, { safeSearchOff: next });
                  }
                }}
                className={`ml-2 inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-mono rounded-md border transition-colors ${
                  safeSearchOff
                    ? 'bg-orange-500/15 text-orange-400 border-orange-500/30'
                    : 'bg-[#1E1D1A] text-[#6B6965] border-[#2C2A26] hover:text-[#A6A29A]'
                }`}
                title={safeSearchOff ? 'SafeSearch: OFF' : 'SafeSearch: ON'}
              >
                {safeSearchOff ? (
                  <ShieldOff className="w-3 h-3" />
                ) : (
                  <Shield className="w-3 h-3" />
                )}
                {safeSearchOff ? 'Safe: Off' : 'Safe: On'}
              </button>
            </div>
            <CompanionBar />
          </div>
        </div>
      )}

      {/* ── Results area ── */}
      {hasSearched && (
        <div className="flex-1 px-4 pt-2 pb-6">
          {/* Error */}
          {error && (
            <div className="mt-4 px-4 py-3 rounded-lg bg-red-500/10 border border-red-500/30 text-sm text-red-400">
              {error}
            </div>
          )}

          {/* Loading shimmer */}
          {loading && (
            <div className="mt-6 space-y-4">
              {[...Array(5)].map((_, i) => (
                <div key={i} className="flex gap-3 py-3 border-b border-[#1E1D1A] animate-pulse">
                  <div className="w-4 h-4 bg-[#2C2A26] rounded mt-1 shrink-0" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3 bg-[#2C2A26] rounded w-1/4" />
                    <div className="h-4 bg-[#2C2A26] rounded w-3/4" />
                    <div className="h-3 bg-[#2C2A26] rounded w-full" />
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* No results (only on page 1 when nothing was returned) */}
          {!loading && !error && results && results.length === 0 && pageno <= 1 && (
            <div className="mt-10 text-center text-sm text-[#6B6965]">
              No results found for <span className="text-[#A6A29A] font-mono">"{currentQuery}"</span>
            </div>
          )}

          {/* Gentle end-of-results badge when non-image page > 1 returns empty */}
          {!loading && activeTab !== 'images' && endOfResultsReached && (
            <div className="mt-4 flex justify-center">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-mono rounded-full bg-[#1A1917] text-[#D4A853] border border-[#D4A853]/35">
                End of results reached
              </span>
            </div>
          )}

          {/* Results */}
          {!loading && results && results.length > 0 && (
            <>
              {/* Images grid */}
              {activeTab === 'images' && (
                <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2">
                  {results.map((r, i) => renderImageResult(r, i))}
                </div>
              )}

              {/* Video cards */}
              {activeTab === 'videos' && (
                <div className="mt-3 max-w-2xl">
                  {results.map((r, i) => renderVideoResult(r, i))}
                </div>
              )}

              {/* All / News single-column */}
              {(activeTab === 'all' || activeTab === 'news') && (
                <div className="mt-2 max-w-2xl">
                  {results.map((r, i) => renderWebResult(r, i))}
                </div>
              )}

              {/* Pagination / Load More */}
              {activeTab === 'images' ? (
                <div className="flex flex-wrap items-center justify-center gap-4 mt-8 py-4 border-t border-[#1E1D1A]">
                  <span className="text-xs font-mono text-[#A6A29A]">
                    Showing {results.length} images · Click to load more
                  </span>
                  {endOfResultsReached ? (
                    <span className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-mono rounded-full bg-[#1A1917] text-[#D4A853] border border-[#D4A853]/35">
                      All available images loaded
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={handleLoadMoreImages}
                      disabled={loadingMore}
                      className="w-full max-w-md inline-flex items-center justify-center gap-2 px-6 py-2.5 text-xs font-mono font-semibold rounded-lg bg-[#1A1917] hover:bg-[#2C2A26] text-[#D4A853] border border-[#D4A853]/35 hover:border-[#D4A853]/60 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                    >
                      {loadingMore ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          Loading more images…
                        </>
                      ) : (
                        'Load More Images'
                      )}
                    </button>
                  )}
                </div>
              ) : (
                <div className="flex items-center justify-center gap-4 mt-8 py-4 border-t border-[#1E1D1A]">
                  <button
                    onClick={handlePrevPage}
                    disabled={pageno <= 1 || loading}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-mono rounded-lg bg-[#1A1917] hover:bg-[#2C2A26] text-[#A6A29A] hover:text-[#ECEAE4] border border-[#312F2B] disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    Previous Page
                  </button>
                  <span className="text-xs font-mono text-[#6B6965] min-w-[4rem] text-center">
                    Page {pageno}
                  </span>
                  <button
                    onClick={handleNextPage}
                    disabled={loading || endOfResultsReached}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-mono rounded-lg bg-[#1A1917] hover:bg-[#2C2A26] text-[#A6A29A] hover:text-[#ECEAE4] border border-[#312F2B] disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                  >
                    Next Page
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* ── Video Preview Modal ── */}
      {previewOpen && previewItems.length > 0 && (
        <SearchVideoPreviewModal
          results={previewItems}
          currentIndex={previewIndex}
          onChangeIndex={setPreviewIndex}
          onClose={() => setPreviewOpen(false)}
        />
      )}

      {/* ── In-App Web Reader Modal ── */}
      {readerOpen && readerItems.length > 0 && (
        <SearchWebReaderModal
          items={readerItems}
          currentIndex={readerIndex}
          onChangeIndex={setReaderIndex}
          onClose={() => setReaderOpen(false)}
        />
      )}

      {/* ── Image Preview Modal ── */}
      {imgPreview && imgPreview.items.length > 0 && (
        <ImagePreviewModal
          items={imgPreview.items}
          currentIndex={imgPreview.index}
          onChangeIndex={(nextIdx) =>
            setImgPreview((prev) => (prev ? { ...prev, index: nextIdx } : null))
          }
          onClose={() => setImgPreview(null)}
        />
      )}

      {/* ── Persistent Search & Viewed History Drawer ── */}
      <GoogleQuickHistoryDrawer
        isOpen={isHistoryOpen}
        onClose={() => setIsHistoryOpen(false)}
        history={history}
        onSelectSearch={handleSelectHistorySearch}
        onSelectViewed={handleSelectHistoryViewed}
        onRemoveSearch={handleRemoveSearchHistory}
        onRemoveViewed={handleRemoveViewedHistory}
        onClearAll={handleClearAllHistory}
      />
    </div>
  );
}
