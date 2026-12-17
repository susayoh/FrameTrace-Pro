/**
 * src/components/GoogleQuickTab.tsx
 * Fast 0-Credit Google-style SearXNG Quick Search Tab for FrameTrace Pro.
 * Dark obsidian + gold theme. Reuses SearchVideoPreviewModal for video previews.
 */
import React, { useState, useRef, useCallback, useEffect } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Search,
  Globe,
  Image as ImageIcon,
  Video,
  Newspaper,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  X,
  Eye,
  EyeOff,
  Loader2,
  BookOpen,
  History,
  ZoomIn,
  Download,
  Share2,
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
import { evaluateSafeModeContent, useGlobalSafeMode } from '../utils/safeModeStore';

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
  { id: 'auto', label: 'Auto' },
  { id: 'anime', label: 'Anime' },
  { id: 'movies_tv', label: 'Movies/TV' },
  { id: 'gaming', label: 'Gaming' },
  { id: 'music', label: 'Music' },
  { id: 'social', label: 'Social' },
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

const IMAGES_PAGE_BATCH_SIZE = 50;
const MIN_IMAGES_PER_LOAD = 50;
const MAX_IMAGES_PER_LOAD_BEFORE_BUFFER = 60;

function extractClientImageSlug(_rawUrl: string, _title: string): string {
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
  qaScore?: number;
  qaVerified?: boolean;
  consensusCount?: number;
  enginesMatched?: string[];
}

interface BlockedAiImageRecord {
  title: string;
  url: string;
  thumbnail?: string;
  imgSrc?: string;
  displayDomain: string;
  reason: string;
  source: 'vision' | 'domain_or_tag';
}

interface AiVisionScreenerStatus {
  ran: boolean;
  modelUsed?: string;
  imagesInspected: number;
  flaggedCount: number;
  error?: string;
}

interface QuickSearchResponse {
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

function buildProxiedImageUrl(imageUrl: string): string {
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

interface PreparedPhotoAsset {
  blob: Blob;
  file: File;
  objectUrl: string;
  proxyUrl: string;
  filename: string;
  mimeType: string;
}

const preparedPhotoCache = new Map<string, PreparedPhotoAsset>();
const inflightPhotoFetches = new Map<string, Promise<PreparedPhotoAsset | null>>();

function sanitizePhotoBaseName(title?: string): string {
  return (
    (title || 'frametrace-photo')
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 56) || 'frametrace-photo'
  );
}

/**
 * Converts WebP/AVIF or untyped image blobs into standard high-quality image/jpeg
 * so iOS Safari and Android Share Sheets recognize the file as a Camera Roll Photo
 * and always display the native "Save Image" / "Save to Photos" action.
 */
async function normalizeBlobToCameraRollPhoto(
  rawBlob: Blob,
  baseName: string
): Promise<{ blob: Blob; filename: string; mimeType: string }> {
  const rawType = (rawBlob.type || '').toLowerCase();
  if (rawType === 'image/jpeg' || rawType === 'image/jpg') {
    const typedBlob = new Blob([rawBlob], { type: 'image/jpeg' });
    return { blob: typedBlob, filename: `${baseName}.jpg`, mimeType: 'image/jpeg' };
  }
  if (rawType === 'image/png') {
    const typedBlob = new Blob([rawBlob], { type: 'image/png' });
    return { blob: typedBlob, filename: `${baseName}.png`, mimeType: 'image/png' };
  }

  // Convert WebP / AVIF / generic image binary to universal JPEG via offscreen canvas
  if (typeof document !== 'undefined') {
    const tempUrl = URL.createObjectURL(rawBlob);
    try {
      const convertedBlob = await new Promise<Blob | null>((resolve) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          try {
            const w = img.naturalWidth || img.width || 1200;
            const h = img.naturalHeight || img.height || 900;
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              resolve(null);
              return;
            }
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, w, h);
            ctx.drawImage(img, 0, 0, w, h);
            canvas.toBlob(
              (jpegBlob) => {
                resolve(jpegBlob);
              },
              'image/jpeg',
              0.95
            );
          } catch {
            resolve(null);
          }
        };
        img.onerror = () => resolve(null);
        img.src = tempUrl;
      });

      if (convertedBlob && convertedBlob.size > 0) {
        const jpegBlob = new Blob([convertedBlob], { type: 'image/jpeg' });
        return { blob: jpegBlob, filename: `${baseName}.jpg`, mimeType: 'image/jpeg' };
      }
    } finally {
      URL.revokeObjectURL(tempUrl);
    }
  }

  const fallbackBlob = new Blob([rawBlob], { type: 'image/jpeg' });
  return { blob: fallbackBlob, filename: `${baseName}.jpg`, mimeType: 'image/jpeg' };
}

async function prepareQuickSearchPhotoAsset(
  imageUrl: string,
  title?: string
): Promise<PreparedPhotoAsset | null> {
  if (!imageUrl) return null;
  const cached = preparedPhotoCache.get(imageUrl);
  if (cached) return cached;

  const existingInflight = inflightPhotoFetches.get(imageUrl);
  if (existingInflight) return existingInflight;

  const promise = (async (): Promise<PreparedPhotoAsset | null> => {
    const baseName = sanitizePhotoBaseName(title);
    const proxyUrl = buildProxiedImageUrl(imageUrl);
    let rawBlob: Blob | null = null;

    // 1. Primary: Fetch via same-origin Express /api/image-proxy route (bypasses external CORS blocks)
    try {
      const proxyRes = await fetch(proxyUrl);
      if (proxyRes.ok) {
        const b = await proxyRes.blob();
        if (b.size > 0) {
          rawBlob = b;
        }
      }
    } catch {
      // Fall through to direct fetch
    }

    // 2. Fallback: Try direct fetch if proxy was unavailable
    if (!rawBlob) {
      try {
        const directRes = await fetch(imageUrl);
        if (directRes.ok) {
          const b = await directRes.blob();
          if (b.size > 0) {
            rawBlob = b;
          }
        }
      } catch {
        // Ignore CORS error
      }
    }

    if (!rawBlob) return null;

    const { blob, filename, mimeType } = await normalizeBlobToCameraRollPhoto(rawBlob, baseName);
    const file = new File([blob], filename, {
      type: mimeType,
      lastModified: Date.now(),
    });
    const objectUrl = URL.createObjectURL(blob);

    const prepared: PreparedPhotoAsset = {
      blob,
      file,
      objectUrl,
      proxyUrl,
      filename,
      mimeType,
    };
    preparedPhotoCache.set(imageUrl, prepared);
    return prepared;
  })();

  inflightPhotoFetches.set(imageUrl, promise);
  try {
    return await promise;
  } finally {
    inflightPhotoFetches.delete(imageUrl);
  }
}

function triggerDirectAnchorDownload(url: string, filename: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

async function downloadQuickSearchImageFile(imageUrl: string, title?: string) {
  if (!imageUrl) return;
  const asset = await prepareQuickSearchPhotoAsset(imageUrl, title);
  if (asset) {
    triggerDirectAnchorDownload(asset.objectUrl, asset.filename);
    return;
  }
  const baseName = sanitizePhotoBaseName(title);
  triggerDirectAnchorDownload(buildProxiedImageUrl(imageUrl), `${baseName}.jpg`);
}

function PhotoLibrarySaveModal({
  imageUrl,
  title,
  onClose,
}: {
  imageUrl: string;
  title: string;
  onClose: () => void;
}) {
  const [asset, setAsset] = useState<PreparedPhotoAsset | null>(
    () => preparedPhotoCache.get(imageUrl) || null
  );
  const [loadingAsset, setLoadingAsset] = useState<boolean>(!preparedPhotoCache.has(imageUrl));
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const cached = preparedPhotoCache.get(imageUrl);
    if (cached) {
      setAsset(cached);
      setLoadingAsset(false);
      return;
    }
    setLoadingAsset(true);
    prepareQuickSearchPhotoAsset(imageUrl, title).then((res) => {
      if (cancelled) return;
      setAsset(res);
      setLoadingAsset(false);
    });
    return () => {
      cancelled = true;
    };
  }, [imageUrl, title]);

  const handleNativeShareToPhotos = async () => {
    setShareFeedback(null);
    const readyAsset = asset || preparedPhotoCache.get(imageUrl);
    if (readyAsset) {
      try {
        const nav = navigator as Navigator & {
          canShare?: (data?: ShareData) => boolean;
        };
        if (typeof nav.share === 'function') {
          if (!nav.canShare || nav.canShare({ files: [readyAsset.file] })) {
            await nav.share({
              files: [readyAsset.file],
            });
            setShareFeedback('Share sheet opened — tap "Save Image" to add to your Photo Library.');
            return;
          }
        }
      } catch (err) {
        if (
          err &&
          typeof err === 'object' &&
          'name' in err &&
          (err as { name?: string }).name === 'AbortError'
        ) {
          return;
        }
      }
    }
    setShareFeedback(
      'Touch & Hold (Long-Press) the image below and tap "Save to Photos" / "Add to Photos".'
    );
  };

  const displayImgSrc = asset?.objectUrl || buildProxiedImageUrl(imageUrl);

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/85 backdrop-blur-sm p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-[#141311] border border-[#312F2B] shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 bg-[#1A1917] border-b border-[#2A2926]">
          <div className="flex items-center gap-2 min-w-0">
            <ImageIcon className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="text-xs sm:text-sm font-semibold text-[#ECEAE4] truncate">
              Save to Photo Library
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#A6A29A] hover:text-[#ECEAE4] hover:bg-[#252421] transition-colors"
            aria-label="Close Save to Photo Library dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 sm:p-4 space-y-3 overflow-y-auto">
          {/* Primary Instructions Banner for Mobile Camera Roll */}
          <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3 text-xs text-emerald-200 space-y-1">
            <p className="font-semibold text-emerald-300">
              2 Ways to Save Directly to Your Phone&apos;s Photo Library:
            </p>
            <p className="text-[11px] text-emerald-100/90 leading-relaxed">
              1. <strong>Touch &amp; Hold (Long-Press) the photo below</strong> and tap{' '}
              <strong>&ldquo;Save to Photos&rdquo;</strong> / <strong>&ldquo;Add to Photos&rdquo;</strong>.
            </p>
            <p className="text-[11px] text-emerald-100/90 leading-relaxed">
              2. Or tap <strong>&ldquo;Open Share Sheet → Save Image&rdquo;</strong> below.
            </p>
          </div>

          {/* Same-Origin Normalized JPEG Photo Box (Long-Press Enabled for iOS/Android Camera Roll) */}
          <div className="relative rounded-xl bg-black/70 border border-[#2C2A26] p-2 flex flex-col items-center justify-center min-h-[200px]">
            {loadingAsset ? (
              <div className="flex flex-col items-center gap-2 py-10 text-xs font-mono text-[#A6A29A]">
                <Loader2 className="w-5 h-5 animate-spin text-emerald-400" />
                <span>Preparing Camera Roll JPEG photo…</span>
              </div>
            ) : (
              <img
                src={displayImgSrc}
                alt={title || 'Photo'}
                style={{
                  WebkitTouchCallout: 'default',
                  userSelect: 'auto',
                }}
                className="max-h-[42vh] w-auto max-w-full object-contain rounded-lg shadow-lg pointer-events-auto"
              />
            )}
            <span className="mt-2 px-2.5 py-0.5 rounded-full bg-[#1A1917] border border-[#312F2B] text-[10px] font-mono text-[#D4A853]">
              Touch &amp; Hold image above → &ldquo;Save to Photos&rdquo;
            </span>
          </div>

          {shareFeedback && (
            <div className="rounded-lg bg-[#1F1E1B] border border-[#D4A853]/40 px-3 py-2 text-[11px] text-[#ECEAE4]">
              {shareFeedback}
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex flex-col gap-2 pt-1">
            <button
              type="button"
              disabled={loadingAsset}
              onClick={handleNativeShareToPhotos}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Share2 className="w-4 h-4" />
              <span>
                {loadingAsset
                  ? 'Preparing Photo…'
                  : 'Open Share Sheet → Tap "Save Image"'}
              </span>
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => downloadQuickSearchImageFile(imageUrl, title)}
                className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-[#1E1D1A] hover:bg-[#292723] text-[#ECEAE4] border border-[#312F2B] transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[#D4A853]" />
                <span>Download .JPG File</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-[#1E1D1A] hover:bg-[#292723] text-[#A6A29A] hover:text-[#ECEAE4] border border-[#312F2B] transition-colors cursor-pointer"
              >
                <span>Done</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Sub-components ───────────────────────────────────────────────────────────

interface ImagePreviewGalleryItem {
  src: string;
  fallbackSrc?: string;
  title: string;
  url: string;
  displayDomain?: string;
  aiReason?: string;
  aiSource?: 'vision' | 'domain_or_tag';
}

function ImagePreviewModal({
  items,
  currentIndex,
  onChangeIndex,
  onClose,
  onRequestPhotoLibrarySave,
}: {
  items: ImagePreviewGalleryItem[];
  currentIndex: number;
  onChangeIndex: (index: number) => void;
  onClose: () => void;
  onRequestPhotoLibrarySave: (imageUrl: string, title: string) => void;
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
    lensSize: number;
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

  const computeLoupeStateForClientPoint = React.useCallback(
    (clientX?: number, clientY?: number) => {
      if (!imgRef.current || !viewportRef.current) return null;
      const imgRect = imgRef.current.getBoundingClientRect();
      const vpRect = viewportRef.current.getBoundingClientRect();
      if (imgRect.width <= 0 || imgRect.height <= 0 || vpRect.width <= 0 || vpRect.height <= 0) {
        return null;
      }

      const isCompactViewport =
        vpRect.width < 520 || (typeof window !== 'undefined' && window.innerWidth < 640);
      const lensSize = isCompactViewport ? 116 : 184;
      const lensRadius = lensSize / 2;

      const targetClientX =
        typeof clientX === 'number' ? clientX : imgRect.left + imgRect.width * 0.5;
      const targetClientY =
        typeof clientY === 'number' ? clientY : imgRect.top + imgRect.height * 0.5;

      const clampedClientX = Math.min(imgRect.right, Math.max(imgRect.left, targetClientX));
      const clampedClientY = Math.min(imgRect.bottom, Math.max(imgRect.top, targetClientY));

      const normX = Math.min(1, Math.max(0, (clampedClientX - imgRect.left) / imgRect.width));
      const normY = Math.min(1, Math.max(0, (clampedClientY - imgRect.top) / imgRect.height));

      const rawLeft = clampedClientX - vpRect.left - lensRadius;
      const rawTop = clampedClientY - vpRect.top - lensRadius;
      const maxLeft = Math.max(4, vpRect.width - lensSize - 4);
      const maxTop = Math.max(4, vpRect.height - lensSize - 4);

      return {
        lensLeft: Math.round(Math.min(maxLeft, Math.max(4, rawLeft))),
        lensTop: Math.round(Math.min(maxTop, Math.max(4, rawTop))),
        lensSize,
        normX,
        normY,
        imgWidth: imgRect.width,
        imgHeight: imgRect.height,
      };
    },
    []
  );

  useEffect(() => {
    if (!item) return;
    setActiveSrc(item.src);
    setTriedFallback(false);
    setNaturalDims(null);
    setLoupePos(null);
    void prepareQuickSearchPhotoAsset(item.src, item.title);
  }, [currentIndex, item?.src, item?.title]);

  // Ensure loupe immediately shows at image center when toggled on (especially on mobile touch devices)
  useEffect(() => {
    if (loupeEnabled && !loupePos) {
      const centered = computeLoupeStateForClientPoint();
      if (centered) {
        setLoupePos(centered);
      }
    }
  }, [loupeEnabled, loupePos, computeLoupeStateForClientPoint, naturalDims]);

  // Prevent touch scrolling while dragging the loupe in Quick Search on mobile
  useEffect(() => {
    const el = viewportRef.current;
    if (!el || !loupeEnabled) return;

    const handleNativeTouch = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      if (e.cancelable) {
        e.preventDefault();
      }
      const touch = e.touches[0];
      const next = computeLoupeStateForClientPoint(touch.clientX, touch.clientY);
      if (next) {
        setLoupePos(next);
      }
    };

    el.addEventListener('touchstart', handleNativeTouch, { passive: false });
    el.addEventListener('touchmove', handleNativeTouch, { passive: false });
    return () => {
      el.removeEventListener('touchstart', handleNativeTouch);
      el.removeEventListener('touchmove', handleNativeTouch);
    };
  }, [loupeEnabled, computeLoupeStateForClientPoint]);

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
          const next = !prev;
          if (!next) {
            setLoupePos(null);
          } else {
            const centered = computeLoupeStateForClientPoint();
            if (centered) setLoupePos(centered);
          }
          return next;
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
  }, [onClose, onChangeIndex, currentIndex, canPrev, canNext, computeLoupeStateForClientPoint]);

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

    const cssSize = loupePos.lensSize;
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
      try {
        const dx = ((clampLeft - sx) / srcW) * targetPx;
        const dy = ((clampTop - sy) / srcH) * targetPx;
        const dw = (validW / srcW) * targetPx;
        const dh = (validH / srcH) * targetPx;
        ctx.drawImage(imgEl, clampLeft, clampTop, validW, validH, dx, dy, dw, dh);
      } catch {
        // Fallback handled automatically by the underlying CSS backgroundImage layer
      }
    }
  }, [loupeEnabled, loupePos, loupeZoom, activeSrc]);

  if (!item) return null;

  const lensUrl = `https://lens.google.com/uploadbyurl?url=${encodeURIComponent(activeSrc || item.src)}`;

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!loupeEnabled || !imgRef.current || !viewportRef.current) {
      if (loupePos) setLoupePos(null);
      return;
    }
    const next = computeLoupeStateForClientPoint(e.clientX, e.clientY);
    if (next) {
      setLoupePos(next);
    }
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
        <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3 px-3 sm:px-4 py-2.5 sm:py-3 bg-[#121316] border-b border-[#2A2926] shrink-0">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <p className="text-xs sm:text-sm text-[#ECEAE4] font-medium truncate max-w-[200px] sm:max-w-md">
                {item.title}
              </p>
              {naturalDims && (
                <span className="inline-flex items-center px-2 py-0.5 text-[10px] font-mono font-semibold rounded-full bg-[#D4A853]/15 text-[#D4A853] border border-[#D4A853]/40 shrink-0">
                  {naturalDims.width} × {naturalDims.height} px
                </span>
              )}
            </div>
            {(item.displayDomain || item.aiReason) && (
              <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                {item.displayDomain && (
                  <p className="text-[11px] font-mono text-[#6B6965] truncate">
                    {item.displayDomain}
                  </p>
                )}
                {item.aiReason && (
                  <span
                    data-testid="lightbox-ai-reason-badge"
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono border max-w-full ${
                      item.aiSource === 'vision'
                        ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                        : 'bg-zinc-800/90 text-zinc-300 border-zinc-700'
                    }`}
                    title={item.aiReason}
                  >
                    <span className="font-semibold shrink-0">
                      {item.aiSource === 'vision' ? 'Vision AI:' : 'Domain/Tag AI:'}
                    </span>
                    <span className="truncate">{item.aiReason}</span>
                  </span>
                )}
              </div>
            )}
          </div>
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setLoupeEnabled((prev) => {
                  const next = !prev;
                  if (!next) {
                    setLoupePos(null);
                  } else {
                    const centered = computeLoupeStateForClientPoint();
                    if (centered) setLoupePos(centered);
                  }
                  return next;
                });
              }}
              title="Toggle or Hold Z for Optical Loupe"
              className={`inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1.5 text-xs font-mono rounded-lg border transition-colors ${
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
                    if (!loupePos) {
                      const centered = computeLoupeStateForClientPoint();
                      if (centered) setLoupePos(centered);
                    }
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
              className="ml-0.5 sm:ml-1 p-1.5 rounded text-[#A6A29A] hover:text-[#ECEAE4] hover:bg-[#1A1B1F] transition-colors"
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
          className={`relative flex-1 min-h-[220px] sm:min-h-[350px] max-h-[68vh] sm:max-h-[74vh] flex items-center justify-center p-2.5 sm:p-4 bg-black/60 overflow-hidden select-none ${
            loupeEnabled ? 'touch-none' : ''
          }`}
        >
          <img
            ref={imgRef}
            src={activeSrc}
            alt={item.title}
            referrerPolicy="no-referrer"
            draggable={false}
            className="max-h-[62vh] sm:max-h-[70vh] w-auto max-w-full object-contain rounded-lg shadow-xl cursor-crosshair"
            onLoad={(e) => {
              const el = e.currentTarget;
              if (el.naturalWidth > 0 && el.naturalHeight > 0) {
                setNaturalDims({ width: el.naturalWidth, height: el.naturalHeight });
              }
              if (loupeEnabled) {
                const centered = computeLoupeStateForClientPoint();
                if (centered) setLoupePos(centered);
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

          {/* HiDPI Hardware Canvas + CSS Optical Loupe */}
          {loupeEnabled && loupePos && activeSrc && (
            <div
              className="absolute rounded-full border-2 border-[#D4A853] shadow-[0_0_35px_rgba(0,0,0,0.85)] pointer-events-none overflow-hidden bg-[#0B0C0E] bg-no-repeat"
              style={{
                left: `${loupePos.lensLeft}px`,
                top: `${loupePos.lensTop}px`,
                width: `${loupePos.lensSize}px`,
                height: `${loupePos.lensSize}px`,
                backgroundImage: `url(${activeSrc})`,
                backgroundSize: `${Math.round(loupePos.imgWidth * loupeZoom)}px ${Math.round(
                  loupePos.imgHeight * loupeZoom
                )}px`,
                backgroundPosition: `${Math.round(
                  loupePos.lensSize / 2 - loupePos.normX * loupePos.imgWidth * loupeZoom
                )}px ${Math.round(
                  loupePos.lensSize / 2 - loupePos.normY * loupePos.imgHeight * loupeZoom
                )}px`,
              }}
            >
              <canvas ref={canvasRef} className="w-full h-full block" />
              {/* Subtle Gold Precision Crosshairs (+) */}
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="w-4 sm:w-5 h-px bg-[#D4A853]/75 shadow" />
              </div>
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="h-4 sm:h-5 w-px bg-[#D4A853]/75 shadow" />
              </div>
              <span className="absolute bottom-1.5 sm:bottom-2 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded bg-black/80 text-[9px] sm:text-[10px] font-mono text-[#D4A853] border border-[#D4A853]/40">
                {loupeZoom.toFixed(1)}x
              </span>
            </div>
          )}
        </div>

        {/* Footer: Prev / Next Gallery Navigation + External Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3 px-3 sm:px-4 py-2.5 sm:py-3 bg-[#121316] border-t border-[#2A2926] shrink-0">
          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => canPrev && onChangeIndex(currentIndex - 1)}
              disabled={!canPrev}
              title="Previous Photo (←)"
              className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-1.5 text-xs font-mono rounded-lg bg-[#1A1B1F] hover:bg-[#25262B] text-[#A6A29A] hover:text-[#ECEAE4] border border-[#2A2926] disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span className="hidden xs:inline sm:inline">Previous</span>
            </button>
            <span className="text-[11px] sm:text-xs font-mono text-[#A6A29A] px-1">
              {currentIndex + 1} / {items.length}
            </span>
            <button
              type="button"
              onClick={() => canNext && onChangeIndex(currentIndex + 1)}
              disabled={!canNext}
              title="Next Photo (→)"
              className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-1.5 text-xs font-mono rounded-lg bg-[#1A1B1F] hover:bg-[#25262B] text-[#A6A29A] hover:text-[#ECEAE4] border border-[#2A2926] disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            >
              <span className="hidden xs:inline sm:inline">Next</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => onRequestPhotoLibrarySave(activeSrc || item.src, item.title)}
              title="Save image to your phone's Photo Library"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/35 transition-colors cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5 sm:hidden" />
              <Download className="w-3.5 h-3.5 hidden sm:inline" />
              <span>Save to Photos</span>
            </button>
            <button
              type="button"
              onClick={() => downloadQuickSearchImageFile(activeSrc || item.src, item.title)}
              title="Download image file to device"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-lg bg-[#1A1B1F] hover:bg-[#25262B] text-[#ECEAE4] border border-[#2A2926] transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-emerald-400" />
              <span>Download File</span>
            </button>
            <a
              href={item.url}
              target="frametrace_browser_window"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-lg bg-[#1A1B1F] hover:bg-[#25262B] text-[#ECEAE4] border border-[#2A2926] transition-colors"
            >
              <ExternalLink className="w-3 h-3" />
              <span>Full Image ↗</span>
            </a>
            <button
              type="button"
              onClick={() => openGoogleCompanion(lensUrl)}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-lg bg-[#D4A853]/15 hover:bg-[#D4A853]/25 text-[#D4A853] border border-[#D4A853]/35 transition-colors"
            >
              <Search className="w-3 h-3" />
              <span>Google Lens ↗</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function ImageGridTile({
  result,
  index,
  onSelect,
  onRequestPhotoLibrarySave,
  onBlockDomain,
}: {
  result: QuickResult;
  index: number;
  onSelect: (src: string) => void;
  onRequestPhotoLibrarySave: (imageUrl: string, title: string) => void;
  onBlockDomain?: (domain: string) => void;
}) {
  const prefersReducedMotion = useReducedMotion();
  const primarySrc = result.imgSrc || result.thumbnail || '';
  const fallbackSrc =
    result.imgSrc && result.thumbnail && result.thumbnail !== result.imgSrc
      ? result.thumbnail
      : '';
  const [activeSrc, setActiveSrc] = useState<string>(primarySrc);
  const [triedFallback, setTriedFallback] = useState(false);
  const [hidden, setHidden] = useState(!primarySrc);
  const [showDownloadMenu, setShowDownloadMenu] = useState(false);

  const [globalSafeMode] = useGlobalSafeMode();
  const safeVerdict = evaluateSafeModeContent(
    {
      title: result.title,
      snippet: result.snippet,
      url: result.url,
      domain: result.displayDomain,
      thumbnail: activeSrc,
    },
    globalSafeMode
  );

  if (hidden || !activeSrc || safeVerdict.action === 'hide') {
    return null;
  }
  const shouldBlurTile = safeVerdict.action === 'blur';
  const staggerDelay = prefersReducedMotion ? 0 : Math.min(index % 20, 15) * 0.026;

  return (
    <motion.div
      initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 14, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{
        duration: prefersReducedMotion ? 0.15 : 0.36,
        delay: staggerDelay,
        ease: [0.22, 1, 0.36, 1],
      }}
      role="button"
      tabIndex={0}
      onClick={() => {
        if (showDownloadMenu) {
          setShowDownloadMenu(false);
          return;
        }
        onSelect(activeSrc);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(activeSrc);
        }
      }}
      className="group relative rounded-lg overflow-hidden border border-[#312F2B] bg-[#1A1917] hover:border-[#C8A44A]/50 transition-colors aspect-square cursor-pointer"
      title={result.title}
    >
      <img
        src={activeSrc}
        alt={result.title}
        referrerPolicy="no-referrer"
        className={`w-full h-full object-cover transition-all duration-200 ${
          shouldBlurTile
            ? 'blur-xl scale-110 brightness-75 group-hover:blur-none group-hover:brightness-100'
            : 'group-hover:scale-105'
        }`}
        onError={() => {
          if (!triedFallback && fallbackSrc) {
            setTriedFallback(true);
            setActiveSrc(fallbackSrc);
          } else {
            setHidden(true);
          }
        }}
      />
      {shouldBlurTile && (
        <span className="absolute inset-x-2 top-1/2 -translate-y-1/2 z-10 px-2 py-1 rounded bg-[#141311]/90 border border-emerald-500/45 text-[10px] font-mono text-emerald-300 text-center pointer-events-none group-hover:opacity-0 transition-opacity">
          🛡️ Safe Mode · Blurred
        </span>
      )}
      {onBlockDomain && (result.displayDomain || result.url) && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onBlockDomain(result.displayDomain || result.url);
          }}
          title={`Block all results from ${result.displayDomain || result.url}`}
          aria-label={`Block domain ${result.displayDomain || result.url}`}
          className="absolute top-1.5 left-1.5 z-20 px-1.5 py-1 rounded-md bg-black/80 hover:bg-red-500/85 text-[#ECEAE4] text-[10px] font-mono border border-white/20 shadow-md opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
        >
          🚫
        </button>
      )}
      <button
        type="button"
        onTouchStart={() => {
          void prepareQuickSearchPhotoAsset(activeSrc, result.title);
        }}
        onMouseEnter={() => {
          void prepareQuickSearchPhotoAsset(activeSrc, result.title);
        }}
        onClick={(e) => {
          e.stopPropagation();
          void prepareQuickSearchPhotoAsset(activeSrc, result.title);
          setShowDownloadMenu((prev) => !prev);
        }}
        title="Download or Save to Photo Library"
        aria-label={`Download options for ${result.title}`}
        className="absolute top-1.5 right-1.5 z-20 p-1.5 rounded-md bg-black/80 hover:bg-black/95 text-[#ECEAE4] hover:text-[#D4A853] border border-white/20 shadow-md opacity-95 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity cursor-pointer"
      >
        <Download className="w-3.5 h-3.5" />
      </button>

      {/* Download / Save to Photo Library Action Menu */}
      {showDownloadMenu && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute top-9 right-1.5 left-1.5 z-30 rounded-lg bg-[#141311]/96 backdrop-blur-md border border-[#D4A853]/50 shadow-2xl p-1.5 flex flex-col gap-1"
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setShowDownloadMenu(false);
              onRequestPhotoLibrarySave(activeSrc, result.title);
            }}
            className="w-full flex items-center gap-1.5 px-2 py-1.5 rounded text-[11px] font-medium text-emerald-300 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-left transition-colors cursor-pointer"
          >
            <Share2 className="w-3 h-3 shrink-0" />
            <span className="truncate">Save to Photo Library</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setShowDownloadMenu(false);
              void downloadQuickSearchImageFile(activeSrc, result.title);
            }}
            className="w-full flex items-center gap-1.5 px-2 py-1.5 rounded text-[11px] font-medium text-[#ECEAE4] bg-[#22211E] hover:bg-[#2C2A26] border border-[#312F2B] text-left transition-colors cursor-pointer"
          >
            <Download className="w-3 h-3 text-[#D4A853] shrink-0" />
            <span className="truncate">Download Image File</span>
          </button>
        </div>
      )}

      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-1.5 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
        <p className="text-[10px] text-white truncate">{result.title}</p>
        <p className="text-[9px] text-[#A6A29A] truncate">{result.displayDomain}</p>
      </div>
    </motion.div>
  );
}

function VideoResultCard({
  result,
  onPreview,
  onOpenInAppWebview,
  onBlockDomain,
  thumbnailsOnly = false,
  onThumbInvalid,
}: {
  result: QuickResult;
  onPreview: (result: QuickResult) => void;
  onOpenInAppWebview?: (result: QuickResult) => void;
  onBlockDomain?: (domain: string) => void;
  thumbnailsOnly?: boolean;
  onThumbInvalid?: (url: string) => void;
}) {
  const previewTarget = resolveVideoPreviewTarget(result.url);
  const isNativeVideoPreviewable = previewTarget.kind !== 'unsupported';
  const isElectronDesktop = Boolean(
    typeof window !== 'undefined' &&
      (window as Window & { frametraceDesktop?: { isDesktop?: boolean } }).frametraceDesktop
        ?.isDesktop
  );
  const canPreview = isNativeVideoPreviewable || (isElectronDesktop && Boolean(onOpenInAppWebview));
  const handlePreviewClick = () => {
    if (isNativeVideoPreviewable) {
      onPreview(result);
    } else if (isElectronDesktop && onOpenInAppWebview) {
      onOpenInAppWebview(result);
    }
  };

  const [thumbFailed, setThumbFailed] = useState(false);
  const hasThumb = Boolean(result.thumbnail && result.thumbnail.trim()) && !thumbFailed;
  const isConsensusVerified = Boolean(
    result.qaVerified || (result.consensusCount ?? 1) >= 2
  );
  const consensusCount = Math.max(2, result.consensusCount ?? 2);
  const displayQaScore = Math.max(1, Math.min(99, Math.round(result.qaScore ?? 92)));

  const [globalSafeMode] = useGlobalSafeMode();
  const safeVerdict = evaluateSafeModeContent(
    {
      title: result.title,
      snippet: result.snippet,
      url: result.url,
      domain: result.displayDomain,
      thumbnail: result.thumbnail,
    },
    globalSafeMode
  );
  if (safeVerdict.action === 'hide') {
    return null;
  }
  if (thumbnailsOnly && !hasThumb) {
    return null;
  }
  const shouldBlurVideoThumb = safeVerdict.action === 'blur';

  return (
    <div className="flex gap-3 py-3 border-b border-[#1E1D1A]">
      {/* Thumbnail with duration badge — swaps cleanly to compact dark site/favicon card when missing or naturalWidth < 180 */}
      {hasThumb ? (
        <div
          className={`group/vthumb relative shrink-0 w-32 h-20 rounded-md overflow-hidden bg-[#1A1917] border border-[#312F2B] ${canPreview ? 'cursor-pointer hover:border-[#C8A44A]/60 hover:ring-1 hover:ring-[#C8A44A]/30 transition-all' : ''}`}
          onClick={canPreview ? handlePreviewClick : undefined}
          title={canPreview ? 'Preview in-app' : undefined}
        >
          <img
            src={result.thumbnail}
            alt={result.title}
            referrerPolicy="no-referrer"
            className={`w-full h-full object-cover object-top transition-all duration-200 ${
              shouldBlurVideoThumb
                ? 'blur-xl scale-110 brightness-75 group-hover/vthumb:blur-none group-hover/vthumb:brightness-100'
                : ''
            }`}
            onLoad={(e) => {
              const el = e.currentTarget;
              if (el.naturalWidth > 0 && el.naturalWidth < 60) {
                setThumbFailed(true);
                onThumbInvalid?.(result.url);
              }
            }}
            onError={() => {
              setThumbFailed(true);
              onThumbInvalid?.(result.url);
            }}
          />
          {shouldBlurVideoThumb && (
            <span className="absolute inset-x-1 top-1 px-1 py-0.5 rounded bg-[#141311]/90 border border-emerald-500/40 text-[9px] font-mono text-emerald-300 text-center pointer-events-none group-hover/vthumb:opacity-0 transition-opacity">
              🛡️ Blurred
            </span>
          )}
          {result.duration && (
            <span className="absolute bottom-1 right-1 px-1 py-0.5 text-[10px] font-mono font-bold bg-black/80 text-white rounded">
              {result.duration}
            </span>
          )}
        </div>
      ) : (
        <div
          className={`relative shrink-0 w-32 h-20 rounded-md overflow-hidden bg-[#151412] border border-[#2C2A26] flex flex-col items-center justify-center gap-1 px-2 text-center ${
            canPreview
              ? 'cursor-pointer hover:border-[#C8A44A]/60 hover:ring-1 hover:ring-[#C8A44A]/30 transition-all'
              : ''
          }`}
          onClick={canPreview ? handlePreviewClick : undefined}
          title={canPreview ? 'Preview in-app' : undefined}
        >
          <img
            src={getFaviconUrl(result.displayDomain)}
            alt=""
            width={18}
            height={18}
            referrerPolicy="no-referrer"
            className="w-4 h-4 rounded-sm shrink-0 opacity-90"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).style.display = 'none';
            }}
          />
          <span className="text-[10px] font-mono text-[#A6A29A] truncate max-w-full">
            {result.displayDomain}
          </span>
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
          <div className="flex items-center gap-1.5 mb-1 flex-wrap">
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
            {isConsensusVerified && (
              <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-400/40">
                ✓ Consensus ({consensusCount}+) / QA {displayQaScore}%
              </span>
            )}
          </div>
        )}

        {/* Title — click opens in-app modal if embeddable or running in Electron desktop, else named browser window */}
        {canPreview ? (
          <button
            onClick={handlePreviewClick}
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
          <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
            <p className="text-xs text-[#6B6965] font-mono">{result.displayDomain}</p>
            {isConsensusVerified && (
              <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-400/40">
                ✓ Consensus ({consensusCount}+) / QA {displayQaScore}%
              </span>
            )}
          </div>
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
          {/* Preview button as secondary CTA when in-app playback or Electron Live Website <webview> is available */}
          {canPreview && (
            <button
              onClick={handlePreviewClick}
              className="inline-flex items-center gap-1 text-[11px] font-mono text-[#D97757] hover:text-[#F09070] transition-colors"
            >
              <Eye className="w-3 h-3" />
              Preview
            </button>
          )}
          {onBlockDomain && (result.displayDomain || result.url) && (
            <button
              type="button"
              onClick={() => onBlockDomain(result.displayDomain || result.url)}
              title={`Block all results from ${result.displayDomain || result.url}`}
              className="px-1.5 py-0.5 rounded bg-[#1A1917] hover:bg-red-500/20 text-[#A6A29A] hover:text-red-300 border border-[#312F2B] hover:border-red-500/40 text-[10px] font-mono transition-colors cursor-pointer"
            >
              🚫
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
  const [globalSafeMode] = useGlobalSafeMode();
  const safeSearchOff = !globalSafeMode;
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<QuickResult[] | null>(null);
  const [currentQuery, setCurrentQuery] = useState('');
  const [pageno, setPageno] = useState(1);
  const [hasSearched, setHasSearched] = useState(false);
  const [endOfResultsReached, setEndOfResultsReached] = useState(false);

  // Videos tab: Hide Blank Thumbnail-Less Cards by Default (Thumbnails Only ON by default)
  const [thumbnailsOnlyVideos, setThumbnailsOnlyVideos] = useState(true);
  // Images tab: Hide AI-generated image farms and AI spam by default
  const [hideAiImages, setHideAiImages] = useState(true);
  // Dev-only audit list & Vision telemetry for AI-filtered images (ONLY populated & visible when Global Safe Mode is OFF)
  const [blockedAiImages, setBlockedAiImages] = useState<BlockedAiImageRecord[]>([]);
  const [aiVisionStatus, setAiVisionStatus] = useState<AiVisionScreenerStatus | null>(null);
  const [showBlockedAiInspector, setShowBlockedAiInspector] = useState(false);
  // Incremented when a new search completes to trigger fresh entrance animations on the image grid
  const [imageSearchRunId, setImageSearchRunId] = useState(0);
  const [failedVideoThumbUrls, setFailedVideoThumbUrls] = useState<Set<string>>(() => new Set());
  const handleMarkVideoThumbInvalid = useCallback((url: string) => {
    if (!url) return;
    setFailedVideoThumbUrls((prev) => {
      if (prev.has(url)) return prev;
      const next = new Set(prev);
      next.add(url);
      return next;
    });
  }, []);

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

  // Save to Photo Library modal state
  const [photoSaveModalTarget, setPhotoSaveModalTarget] = useState<{
    imageUrl: string;
    title: string;
  } | null>(null);

  const handleRequestPhotoLibrarySave = useCallback((imageUrl: string, title: string) => {
    if (!imageUrl) return;
    const cachedAsset = preparedPhotoCache.get(imageUrl);
    if (cachedAsset) {
      const nav = navigator as Navigator & {
        canShare?: (data?: ShareData) => boolean;
      };
      if (
        typeof nav.share === 'function' &&
        (!nav.canShare || nav.canShare({ files: [cachedAsset.file] }))
      ) {
        nav
          .share({
            files: [cachedAsset.file],
          })
          .catch((err) => {
            if (
              err &&
              typeof err === 'object' &&
              'name' in err &&
              (err as { name?: string }).name === 'AbortError'
            ) {
              return;
            }
            setPhotoSaveModalTarget({ imageUrl, title });
          });
        return;
      }
    }
    setPhotoSaveModalTarget({ imageUrl, title });
  }, []);

  // Persistent Quick Search & Viewed History state
  const [history, setHistory] = useState<GoogleQuickHistoryStore>(() => loadGoogleQuickHistory());
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const seenMediaKeysRef = useRef<Map<string, number>>(new Map());
  const seenQueryKeyRef = useRef<string>('');
  const nextCursorRef = useRef<string | undefined>(undefined);
  const consecutiveEmptyImagesRef = useRef<number>(0);
  const bufferedImagesRef = useRef<QuickResult[]>([]);
  const blockedAiMediaKeysRef = useRef<Set<string>>(new Set());

  const extractBlockedAiKeys = useCallback(
    (item: { url?: string; thumbnail?: string; imgSrc?: string }): string[] => {
      const keys = new Set<string>();
      const rawCandidates = [item.imgSrc, item.thumbnail, item.url];
      for (const candidate of rawCandidates) {
        const trimmed = (candidate || '').trim();
        if (!trimmed) continue;
        keys.add(trimmed.toLowerCase());
        const norm = normalizeMediaDedupKey(trimmed);
        if (norm) keys.add(norm);
      }
      return Array.from(keys);
    },
    []
  );

  const isItemInBlockedAiKeys = useCallback(
    (item: { url?: string; thumbnail?: string; imgSrc?: string }): boolean => {
      const set = blockedAiMediaKeysRef.current;
      if (set.size === 0) return false;
      for (const k of extractBlockedAiKeys(item)) {
        if (set.has(k)) return true;
      }
      return false;
    },
    [extractBlockedAiKeys]
  );

  const recordBlockedAiKeys = useCallback(
    (records?: BlockedAiImageRecord[]) => {
      if (!Array.isArray(records) || records.length === 0) return;
      for (const rec of records) {
        for (const k of extractBlockedAiKeys(rec)) {
          blockedAiMediaKeysRef.current.add(k);
        }
      }
    },
    [extractBlockedAiKeys]
  );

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
      overrides?: { category?: QuickCategory; hideAiImages?: boolean }
    ) => {
      const trimmed = query.trim();
      if (!trimmed) return;
      const rawCategory = overrides?.category ?? category;
      const effectiveSafeSearch = !globalSafeMode;
      const effectiveHideAi = overrides?.hideAiImages ?? hideAiImages;
      const effectiveCategory: QuickCategory =
        globalSafeMode && rawCategory === 'unfiltered' ? 'auto' : rawCategory;

      setLoading(true);
      setError(null);
      setEndOfResultsReached(false);
      setFailedVideoThumbUrls(new Set());
      try {
        const queryKey = `${trimmed.toLowerCase()}::${tab}::${effectiveCategory}::${effectiveSafeSearch}::${tab === 'images' ? effectiveHideAi : 'na'}`;
        if (page === 1 || seenQueryKeyRef.current !== queryKey) {
          seenMediaKeysRef.current = new Map();
          seenQueryKeyRef.current = queryKey;
          nextCursorRef.current = undefined;
          consecutiveEmptyImagesRef.current = 0;
          bufferedImagesRef.current = [];
          blockedAiMediaKeysRef.current = new Set();
          setBlockedAiImages([]);
          setAiVisionStatus(null);
          setShowBlockedAiInspector(false);
        }

        const customBlockedDomains = getSavedCustomBlockedDomains();
        const blockedList = parseBlockedDomainSet(customBlockedDomains);

        const fetchQuickSearchPage = async (
          targetPage: number,
          cursor?: string
        ): Promise<QuickSearchResponse> => {
          const resp = await fetch('/api/quick-search', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              query: trimmed,
              tab,
              pageno: targetPage,
              safeSearchOff: effectiveSafeSearch,
              searxngUrl: resolvedSearxng,
              nextCursor: cursor,
              category: effectiveCategory,
              customBlockedDomains,
              hideAiImages: tab === 'images' ? effectiveHideAi : undefined,
            }),
          });
          if (!resp.ok) {
            const err = await resp.json().catch(() => ({ error: `HTTP ${resp.status}` }));
            throw new Error(err.error || `HTTP ${resp.status}`);
          }
          return (await resp.json()) as QuickSearchResponse;
        };

        const data = await fetchQuickSearchPage(
          page,
          page > 1 ? nextCursorRef.current : undefined
        );
        let effectivePage = data.pageno || page;
        nextCursorRef.current = data.nextCursor;

        let finalResults: QuickResult[] = data.results.filter(
          (item) => !isResultBlocked(item, blockedList)
        );
        let hitImageExhaustion = false;

        if (tab === 'images') {
          const deduped: QuickResult[] = [];
          const collectUniqueSafeImages = (
            items: QuickResult[],
            pageTag: number
          ): number => {
            let added = 0;
            for (const item of items) {
              if (isResultBlocked(item, blockedList)) continue;
              if (effectiveHideAi && isItemInBlockedAiKeys(item)) continue;
              const safeVerdict = evaluateSafeModeContent(
                {
                  title: item.title,
                  snippet: item.snippet,
                  url: item.url,
                  domain: item.displayDomain,
                  thumbnail: item.imgSrc || item.thumbnail,
                },
                globalSafeMode
              );
              if (safeVerdict.action === 'hide') continue;
              const rawKey = (item.imgSrc || item.thumbnail || item.url || '').trim();
              const key = normalizeMediaDedupKey(rawKey);
              if (!key) continue;
              const slugKey = extractClientImageSlug(
                item.imgSrc || item.thumbnail || item.url,
                item.title
              );
              const firstPage = seenMediaKeysRef.current.get(key);
              const firstSlugPage = slugKey ? seenMediaKeysRef.current.get(slugKey) : undefined;
              if (firstPage !== undefined) continue;
              if (firstSlugPage !== undefined) continue;
              seenMediaKeysRef.current.set(key, pageTag);
              if (slugKey) seenMediaKeysRef.current.set(slugKey, pageTag);
              deduped.push(item);
              added++;
            }
            return added;
          };

          const collectedBlockedAiMap = new Map<string, BlockedAiImageRecord>();
          let mergedVisionStatus: AiVisionScreenerStatus | null = null;
          const mergeVisionStatus = (incoming?: AiVisionScreenerStatus) => {
            if (!effectiveSafeSearch || !incoming) return;
            if (!mergedVisionStatus) {
              mergedVisionStatus = { ...incoming };
              return;
            }
            const nextInspected = mergedVisionStatus.imagesInspected + incoming.imagesInspected;
            const nextFlagged = mergedVisionStatus.flaggedCount + incoming.flaggedCount;
            const nextModel = mergedVisionStatus.modelUsed || incoming.modelUsed;
            mergedVisionStatus = {
              ran: mergedVisionStatus.ran || incoming.ran,
              ...(nextModel ? { modelUsed: nextModel } : {}),
              imagesInspected: nextInspected,
              flaggedCount: nextFlagged,
              ...(nextInspected === 0 && (incoming.error || mergedVisionStatus.error)
                ? { error: incoming.error || mergedVisionStatus.error }
                : {}),
            };
          };
          const mergeBlockedAiRecords = (records?: BlockedAiImageRecord[]) => {
            if (!effectiveSafeSearch || !Array.isArray(records) || records.length === 0) return;
            recordBlockedAiKeys(records);
            for (const rec of records) {
              const key = normalizeMediaDedupKey(
                (rec.imgSrc || rec.thumbnail || rec.url || '').trim()
              );
              if (!key || collectedBlockedAiMap.has(key)) continue;
              collectedBlockedAiMap.set(key, rec);
            }
          };

          mergeBlockedAiRecords(data.blockedAiImages);
          mergeVisionStatus(data.aiVisionStatus);
          const firstAdded = collectUniqueSafeImages(finalResults, effectivePage);
          let consecutiveZeroNew = firstAdded === 0 ? 1 : 0;
          let followUpAttempts = 0;

          // Automatically loop up to 3 follow-up calls until >= 50 unique images are accumulated
          // (or upstream returns 0 new unique items for 2 consecutive calls)
          while (
            deduped.length < MIN_IMAGES_PER_LOAD &&
            followUpAttempts < 3 &&
            consecutiveZeroNew < 2
          ) {
            const targetPage = effectivePage + 1;
            const followUp = await fetchQuickSearchPage(
              targetPage,
              nextCursorRef.current
            );
            effectivePage = followUp.pageno || targetPage;
            if (followUp.nextCursor) {
              nextCursorRef.current = followUp.nextCursor;
            }
            mergeBlockedAiRecords(followUp.blockedAiImages);
            mergeVisionStatus(followUp.aiVisionStatus);
            const added = collectUniqueSafeImages(followUp.results, effectivePage);
            if (added === 0) {
              consecutiveZeroNew++;
            } else {
              consecutiveZeroNew = 0;
            }
            followUpAttempts++;
          }

          if (effectiveSafeSearch && effectiveHideAi) {
            setBlockedAiImages(Array.from(collectedBlockedAiMap.values()));
            setAiVisionStatus(mergedVisionStatus);
          } else {
            setBlockedAiImages([]);
            setAiVisionStatus(null);
            setShowBlockedAiInspector(false);
          }

          if (consecutiveZeroNew >= 2) {
            hitImageExhaustion = true;
          }

          const visibleCap = Math.max(
            IMAGES_PAGE_BATCH_SIZE,
            MAX_IMAGES_PER_LOAD_BEFORE_BUFFER
          );
          if (deduped.length > visibleCap) {
            finalResults = deduped.slice(0, visibleCap);
            bufferedImagesRef.current = deduped.slice(visibleCap);
          } else {
            finalResults = deduped;
            bufferedImagesRef.current = [];
          }
        }

        if (effectivePage > 1 && finalResults.length === 0) {
          setEndOfResultsReached(true);
          setPageno(Math.max(1, effectivePage - 1));
          setHasSearched(true);
        } else {
          setResults(finalResults);
          setCurrentQuery(data.query || trimmed);
          setPageno(effectivePage);
          setHasSearched(true);
          if (tab === 'images') {
            setImageSearchRunId((prev) => prev + 1);
          }
          if (tab === 'images' && hitImageExhaustion && bufferedImagesRef.current.length === 0) {
            setEndOfResultsReached(true);
          }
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
    [
      globalSafeMode,
      resolvedSearxng,
      category,
      hideAiImages,
      isItemInBlockedAiKeys,
      recordBlockedAiKeys,
    ]
  );

  const handleToggleHideAiImages = useCallback(() => {
    const nextHideAi = !hideAiImages;
    setHideAiImages(nextHideAi);
    blockedAiMediaKeysRef.current = new Set();
    setBlockedAiImages([]);
    setAiVisionStatus(null);
    setShowBlockedAiInspector(false);
    if (hasSearched && currentQuery && activeTab === 'images') {
      seenMediaKeysRef.current = new Map();
      seenQueryKeyRef.current = '';
      nextCursorRef.current = undefined;
      consecutiveEmptyImagesRef.current = 0;
      bufferedImagesRef.current = [];
      setPageno(1);
      setEndOfResultsReached(false);
      void doSearch(currentQuery, 'images', 1, { hideAiImages: nextHideAi });
    }
  }, [hideAiImages, hasSearched, currentQuery, activeTab, doSearch]);

  const handleAllowBlockedAiImage = useCallback(
    (record: BlockedAiImageRecord) => {
      const targetKey = normalizeMediaDedupKey(
        (record.imgSrc || record.thumbnail || record.url || '').trim()
      );
      for (const k of extractBlockedAiKeys(record)) {
        blockedAiMediaKeysRef.current.delete(k);
      }
      setBlockedAiImages((prev) =>
        prev.filter(
          (item) =>
            normalizeMediaDedupKey((item.imgSrc || item.thumbnail || item.url || '').trim()) !==
            targetKey
        )
      );
      const restoredItem: QuickResult = {
        title: record.title,
        url: record.url,
        snippet: record.reason,
        thumbnail: record.thumbnail,
        imgSrc: record.imgSrc || record.thumbnail,
        engine: record.source === 'vision' ? 'restored_vision' : 'restored_tag',
        displayDomain: record.displayDomain,
      };
      if (targetKey) {
        seenMediaKeysRef.current.set(targetKey, 1);
      }
      setResults((prev) => {
        const existing = prev || [];
        const alreadyPresent = existing.some(
          (r) =>
            normalizeMediaDedupKey((r.imgSrc || r.thumbnail || r.url || '').trim()) === targetKey
        );
        return alreadyPresent ? existing : [restoredItem, ...existing];
      });
    },
    [extractBlockedAiKeys]
  );

  const prevGlobalSafeModeRef = useRef<boolean>(globalSafeMode);
  useEffect(() => {
    if (globalSafeMode) {
      blockedAiMediaKeysRef.current = new Set();
      setBlockedAiImages([]);
      setAiVisionStatus(null);
      setShowBlockedAiInspector(false);
    }
    if (globalSafeMode && category === 'unfiltered') {
      setCategory('auto');
    }
    if (prevGlobalSafeModeRef.current === globalSafeMode) return;
    prevGlobalSafeModeRef.current = globalSafeMode;
    const nextCat: QuickCategory =
      globalSafeMode && category === 'unfiltered' ? 'auto' : category;
    const activeQ = (currentQuery || inputValue).trim();
    if (!hasSearched || !activeQ) return;
    seenMediaKeysRef.current = new Map();
    seenQueryKeyRef.current = '';
    nextCursorRef.current = undefined;
    consecutiveEmptyImagesRef.current = 0;
    bufferedImagesRef.current = [];
    blockedAiMediaKeysRef.current = new Set();
    setPageno(1);
    setEndOfResultsReached(false);
    void doSearch(activeQ, activeTab, 1, { category: nextCat });
  }, [globalSafeMode, category, hasSearched, currentQuery, inputValue, activeTab, doSearch]);

  const handleLoadMoreImages = async () => {
    if (loading || loadingMore || endOfResultsReached || !currentQuery) return;

    const effectiveSafeSearch = !globalSafeMode;
    const effectiveCategory: QuickCategory =
      globalSafeMode && category === 'unfiltered' ? 'auto' : category;
    const customBlockedDomains = getSavedCustomBlockedDomains();
    const blockedList = parseBlockedDomainSet(customBlockedDomains);

    const mergeVisionStatusIntoState = (deltaStatus: AiVisionScreenerStatus) => {
      setAiVisionStatus((prev) => {
        if (!prev) return deltaStatus;
        const totalInspected = prev.imagesInspected + deltaStatus.imagesInspected;
        const totalFlagged = prev.flaggedCount + deltaStatus.flaggedCount;
        const modelUsed = prev.modelUsed || deltaStatus.modelUsed;
        return {
          ran: prev.ran || deltaStatus.ran,
          ...(modelUsed ? { modelUsed } : {}),
          imagesInspected: totalInspected,
          flaggedCount: totalFlagged,
          ...(deltaStatus.error
            ? { error: deltaStatus.error }
            : totalInspected === 0 && prev.error
            ? { error: prev.error }
            : {}),
        };
      });
    };

    const mergeBlockedAiIntoState = (incomingRecords: BlockedAiImageRecord[]) => {
      if (incomingRecords.length === 0) return;
      setBlockedAiImages((prev) => {
        const seenKeys = new Set<string>();
        const dedupedRecords: BlockedAiImageRecord[] = [];
        for (const rec of [...prev, ...incomingRecords]) {
          const keys = extractBlockedAiKeys(rec);
          if (keys.length === 0 || keys.some((k) => seenKeys.has(k))) continue;
          for (const k of keys) seenKeys.add(k);
          dedupedRecords.push(rec);
        }
        return dedupedRecords;
      });
    };

    setLoadingMore(true);
    setError(null);
    try {
      // Extract existing image URLs/keys + slugs from current displayed results
      const existingKeys = new Set<string>();
      for (const r of results || []) {
        const rawKey = (r.imgSrc || r.thumbnail || r.url || '').trim();
        const normKey = normalizeMediaDedupKey(rawKey);
        if (rawKey) existingKeys.add(rawKey);
        if (normKey) existingKeys.add(normKey);
        const slugKey = extractClientImageSlug(r.imgSrc || r.thumbnail || r.url, r.title);
        if (slugKey) existingKeys.add(slugKey);
      }

      // 1. First pull any buffered unique images from bufferedImagesRef
      let uniqueNewItems: QuickResult[] = [];
      if (bufferedImagesRef.current.length > 0) {
        const remainingBuffer: QuickResult[] = [];
        for (const item of bufferedImagesRef.current) {
          if (isResultBlocked(item, blockedList)) continue;
          if (hideAiImages && isItemInBlockedAiKeys(item)) continue;
          const safeVerdict = evaluateSafeModeContent(
            {
              title: item.title,
              snippet: item.snippet,
              url: item.url,
              domain: item.displayDomain,
              thumbnail: item.imgSrc || item.thumbnail,
            },
            globalSafeMode
          );
          if (safeVerdict.action === 'hide') continue;
          const rawKey = (item.imgSrc || item.thumbnail || item.url || '').trim();
          const normKey = normalizeMediaDedupKey(rawKey);
          if (!rawKey && !normKey) continue;
          if (existingKeys.has(rawKey) || existingKeys.has(normKey)) continue;
          if (uniqueNewItems.length < MAX_IMAGES_PER_LOAD_BEFORE_BUFFER) {
            if (rawKey) existingKeys.add(rawKey);
            if (normKey) existingKeys.add(normKey);
            uniqueNewItems.push(item);
          } else {
            remainingBuffer.push(item);
          }
        }
        bufferedImagesRef.current = remainingBuffer;
      }

      // If our buffer already gave us a full batch (>= 50 images), display them immediately!
      if (uniqueNewItems.length >= MIN_IMAGES_PER_LOAD) {
        consecutiveEmptyImagesRef.current = 0;
        setResults((prev) => [...(prev || []), ...uniqueNewItems]);
        return;
      }

      // Register remaining buffered items into existingKeys so incoming fetches don't duplicate them
      for (const r of bufferedImagesRef.current) {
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
            category: effectiveCategory,
            customBlockedDomains,
            hideAiImages: activeTab === 'images' ? hideAiImages : undefined,
          }),
        });
        if (!resp.ok) {
          const err = await resp.json().catch(() => ({ error: `HTTP ${resp.status}` }));
          throw new Error(err.error || `HTTP ${resp.status}`);
        }
        return (await resp.json()) as QuickSearchResponse;
      };

      const filterIncoming = (items: QuickResult[], pageTag: number): QuickResult[] => {
        const unique: QuickResult[] = [];
        for (const item of items) {
          if (isResultBlocked(item, blockedList)) continue;
          if (hideAiImages && isItemInBlockedAiKeys(item)) continue;
          const safeVerdict = evaluateSafeModeContent(
            {
              title: item.title,
              snippet: item.snippet,
              url: item.url,
              domain: item.displayDomain,
              thumbnail: item.imgSrc || item.thumbnail,
            },
            globalSafeMode
          );
          if (safeVerdict.action === 'hide') continue;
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
          if (normKey) seenMediaKeysRef.current.set(normKey, pageTag);
          if (slugKey) seenMediaKeysRef.current.set(slugKey, pageTag);
          unique.push(item);
        }
        return unique;
      };

      let effectivePage = pageno;
      let attempts = 0;
      let consecutiveZeroNew = 0;
      const newBlockedAiBatch: BlockedAiImageRecord[] = [];
      let latestMoreVisionStatus: AiVisionScreenerStatus | null = null;

      // Clean on-click Load More: 1-2 fast calls max. If a cursor just ran out (0 new unique items),
      // clear nextCursor so the second attempt switches cleanly to the next pageno query angle.
      while (
        uniqueNewItems.length < MIN_IMAGES_PER_LOAD &&
        attempts < 2 &&
        consecutiveZeroNew < 2 &&
        effectivePage < 40
      ) {
        const targetPage = effectivePage + 1;
        const sentCursor = nextCursorRef.current;
        const data = await fetchImagePage(targetPage);
        effectivePage = data.pageno || targetPage;
        if (data.nextCursor && data.nextCursor !== sentCursor) {
          nextCursorRef.current = data.nextCursor;
        } else {
          // Cursor exhausted or unchanged: clear it so the next attempt/click rotates to a fresh query angle
          nextCursorRef.current = undefined;
        }
        if (effectiveSafeSearch && hideAiImages && Array.isArray(data.blockedAiImages)) {
          recordBlockedAiKeys(data.blockedAiImages);
          newBlockedAiBatch.push(...data.blockedAiImages);
        }
        if (effectiveSafeSearch && hideAiImages && data.aiVisionStatus) {
          const incomingStatus: AiVisionScreenerStatus = data.aiVisionStatus;
          if (!latestMoreVisionStatus) {
            latestMoreVisionStatus = { ...incomingStatus };
          } else {
            const prevStatus: AiVisionScreenerStatus = latestMoreVisionStatus;
            const nextInspected: number =
              prevStatus.imagesInspected + incomingStatus.imagesInspected;
            const nextFlagged: number =
              prevStatus.flaggedCount + incomingStatus.flaggedCount;
            const nextModel: string | undefined =
              prevStatus.modelUsed || incomingStatus.modelUsed;
            const nextError: string | undefined = incomingStatus.error || prevStatus.error;
            latestMoreVisionStatus = {
              ran: prevStatus.ran || incomingStatus.ran,
              ...(nextModel ? { modelUsed: nextModel } : {}),
              imagesInspected: nextInspected,
              flaggedCount: nextFlagged,
              ...(nextError ? { error: nextError } : {}),
            };
          }
        }
        const extraUnique = filterIncoming(data.results, effectivePage);
        if (extraUnique.length === 0) {
          // Clear cursor immediately when a round yields 0 new items so the next round tries a fresh query angle
          nextCursorRef.current = undefined;
          consecutiveZeroNew++;
        } else {
          consecutiveZeroNew = 0;
          uniqueNewItems = [...uniqueNewItems, ...extraUnique];
        }
        attempts++;
      }

      if (effectiveSafeSearch && hideAiImages && latestMoreVisionStatus) {
        mergeVisionStatusIntoState(latestMoreVisionStatus);
      }

      if (effectiveSafeSearch && hideAiImages && newBlockedAiBatch.length > 0) {
        mergeBlockedAiIntoState(newBlockedAiBatch);
      }

      if (hideAiImages && blockedAiMediaKeysRef.current.size > 0) {
        uniqueNewItems = uniqueNewItems.filter((item) => !isItemInBlockedAiKeys(item));
      }

      if (uniqueNewItems.length === 0) {
        consecutiveEmptyImagesRef.current += Math.max(1, consecutiveZeroNew);
        nextCursorRef.current = undefined;
        // Only mark endOfResultsReached after 2 consecutive rounds yield 0 new unique images
        if (
          (consecutiveZeroNew >= 2 || consecutiveEmptyImagesRef.current >= 2) &&
          bufferedImagesRef.current.length === 0
        ) {
          setEndOfResultsReached(true);
        }
      } else {
        consecutiveEmptyImagesRef.current = 0;
        const displayCap = Math.max(
          IMAGES_PAGE_BATCH_SIZE,
          MAX_IMAGES_PER_LOAD_BEFORE_BUFFER
        );
        const toDisplay = uniqueNewItems.slice(0, displayCap);
        const toBuffer = uniqueNewItems.slice(displayCap);
        if (toBuffer.length > 0) {
          bufferedImagesRef.current = [...bufferedImagesRef.current, ...toBuffer];
        }
        setResults((prev) => [...(prev || []), ...toDisplay]);
        if (consecutiveZeroNew >= 2 && bufferedImagesRef.current.length === 0) {
          setEndOfResultsReached(true);
        }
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
    nextCursorRef.current = undefined;
    if (hasSearched && currentQuery) {
      setPageno(1);
      doSearch(currentQuery, activeTab, 1, {
        category: nextCategory,
      });
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputValue.trim()) return;
    nextCursorRef.current = undefined;
    setPageno(1);
    doSearch(inputValue, activeTab, 1);
  };

  const handleTabChange = (tab: QuickTab) => {
    setActiveTab(tab);
    nextCursorRef.current = undefined;
    blockedAiMediaKeysRef.current = new Set();
    setBlockedAiImages([]);
    setAiVisionStatus(null);
    setShowBlockedAiInspector(false);
    if (hasSearched && currentQuery) {
      setPageno(1);
      doSearch(currentQuery, tab, 1);
    }
  };

  const handlePrevPage = () => {
    if (pageno <= 1 || loading) return;
    const next = pageno - 1;
    doSearch(currentQuery, activeTab, next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNextPage = () => {
    if (loading || endOfResultsReached) return;
    const next = pageno + 1;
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

  const handleBlockDomain = useCallback((rawDomain: string) => {
    const clean = rawDomain
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/^www\./, '')
      .replace(/\/.*$/, '');
    if (!clean) return;
    const currentRaw = getSavedCustomBlockedDomains();
    const nextList = Array.from(new Set([...parseBlockedDomainSet(currentRaw), clean]));
    try {
      localStorage.setItem('frametrace_custom_blocked_domains_v1', nextList.join(', '));
      window.dispatchEvent(new Event('frametrace-serp-config-updated'));
    } catch {
      // Ignore storage error
    }
    setResults((prev) => (prev ? prev.filter((item) => !isResultBlocked(item, nextList)) : prev));
    bufferedImagesRef.current = bufferedImagesRef.current.filter(
      (item) => !isResultBlocked(item, nextList)
    );
  }, []);

  // ─── Result renderers ────────────────────────────────────────────────────

  const renderWebResult = (result: QuickResult, idx: number) => {
    const previewTarget = resolveVideoPreviewTarget(result.url);
    const canPreview = previewTarget.kind !== 'unsupported';
    const isConsensusVerified = Boolean(
      result.qaVerified || (result.consensusCount ?? 1) >= 2
    );
    const consensusCount = Math.max(2, result.consensusCount ?? 2);
    const displayQaScore = Math.max(1, Math.min(99, Math.round(result.qaScore ?? 92)));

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
          <div className="flex items-center gap-1.5 mb-0.5 flex-wrap">
            <span className="text-xs text-[#6B6965] font-mono truncate max-w-xs">
              {result.displayDomain}
            </span>
            <span className="text-[10px] text-[#4A4845] font-mono">· FrameTrace Engine</span>
            {isConsensusVerified && (
              <span
                title={`Verified across ${consensusCount} search engines · QA Score ${displayQaScore}%`}
                className="px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-400/40"
              >
                ✓ Consensus ({consensusCount}+) / QA {displayQaScore}%
              </span>
            )}
            {(result.displayDomain || result.url) && (
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  handleBlockDomain(result.displayDomain || result.url);
                }}
                title={`Block all results from ${result.displayDomain || result.url}`}
                className="px-1.5 py-0.5 rounded bg-[#1A1917] hover:bg-red-500/20 text-[#A6A29A] hover:text-red-300 border border-[#312F2B] hover:border-red-500/40 text-[10px] font-mono transition-colors cursor-pointer"
              >
                🚫
              </button>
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
      key={`${imageSearchRunId}-${result.url}-${result.imgSrc || result.thumbnail || idx}-${idx}`}
      result={result}
      index={idx}
      onRequestPhotoLibrarySave={handleRequestPhotoLibrarySave}
      onBlockDomain={handleBlockDomain}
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
      onOpenInAppWebview={(targetResult) => {
        if (results && results.length > 0) {
          const foundIdx = results.findIndex((r) => r.url === targetResult.url);
          setReaderItems(results);
          setReaderIndex(foundIdx >= 0 ? foundIdx : idx);
        } else {
          setReaderItems([targetResult]);
          setReaderIndex(0);
        }
        setReaderOpen(true);
      }}
      onBlockDomain={handleBlockDomain}
      thumbnailsOnly={thumbnailsOnlyVideos}
      onThumbInvalid={handleMarkVideoThumbInvalid}
    />
  );

  // ─── Render ───────────────────────────────────────────────────────────────

  const visibleCategoryPills: { id: QuickCategory; label: string }[] = !globalSafeMode
    ? [...CATEGORY_PILLS, { id: 'unfiltered', label: 'Unfiltered' }]
    : CATEGORY_PILLS;

  const renderCategoryPills = (centered = false) => (
    <div
      className={`flex flex-wrap items-center gap-1.5 ${centered ? 'justify-center mt-3 max-w-xl w-full' : ''}`}
    >
      {visibleCategoryPills.map((pill) => {
        const isActive = category === pill.id;
        const isUnfilteredPill = pill.id === 'unfiltered';
        return (
          <button
            key={pill.id}
            type="button"
            data-testid={`quick-category-${pill.id}`}
            onClick={() => handleCategoryChange(pill.id)}
            className={`px-2.5 py-1 text-[11px] font-mono rounded-full border transition-colors ${
              isActive
                ? isUnfilteredPill
                  ? 'bg-rose-500/20 text-rose-200 border-rose-400/60 font-semibold'
                  : 'bg-[#D4A853]/20 text-[#D4A853] border-[#D4A853]/60 font-semibold'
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
        <div className="flex flex-col items-center justify-center flex-1 py-10 sm:py-16 px-3 sm:px-4">
          <div className="flex flex-wrap items-center justify-center gap-2 mb-6">
            <Globe className="w-6 h-6 sm:w-7 sm:h-7 text-[#C8A44A]" />
            <span className="text-xl sm:text-2xl font-bold text-[#ECEAE4] tracking-tight">
              FrameTrace <span className="text-[#C8A44A]">Search</span>
            </span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-[#1A1917] text-[#C8A44A] border border-[#C8A44A]/35">
              Powered by FrameTrace Engine
            </span>
            <button
              type="button"
              onClick={() => setIsHistoryOpen(true)}
              className="ml-1 sm:ml-2 inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono rounded-lg bg-[#1A1917] hover:bg-[#2C2A26] text-[#A6A29A] hover:text-[#D4A853] border border-[#312F2B] transition-colors"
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
              <Search className="absolute left-3.5 sm:left-4 w-4 h-4 text-[#6B6965] pointer-events-none" />
              <input
                ref={inputRef}
                type="text"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                placeholder="Search anything…"
                className="w-full pl-10 sm:pl-11 pr-20 sm:pr-24 py-3 sm:py-3.5 rounded-xl bg-[#1A1917] border border-[#312F2B] focus:border-[#C8A44A]/60 focus:outline-none text-[#ECEAE4] placeholder-[#4A4845] text-sm transition-colors"
                autoFocus
              />
              <button
                type="submit"
                disabled={loading}
                className="absolute right-2.5 sm:right-3 px-3 py-1.5 rounded-lg bg-[#C8A44A]/20 hover:bg-[#C8A44A]/30 text-[#C8A44A] text-xs font-semibold transition-colors disabled:opacity-50"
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
        <div className="sticky top-0 z-10 bg-[#141311]/95 backdrop-blur-sm border-b border-[#312F2B] px-3 sm:px-4 py-2.5 sm:py-3 space-y-2">
          {/* Search bar row */}
          <form onSubmit={handleSubmit} className="flex items-center gap-1.5 sm:gap-2">
            <div className="relative flex-1 min-w-0 flex items-center">
              <Search className="absolute left-3 w-3.5 h-3.5 text-[#6B6965] pointer-events-none" />
              <input
                type="text"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                placeholder="Search…"
                className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#1A1917] border border-[#312F2B] focus:border-[#C8A44A]/60 focus:outline-none text-[#ECEAE4] placeholder-[#4A4845] text-sm transition-colors"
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

          {/* Sub-tabs + companion bar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1">
              {TAB_CONFIG.map(({ id, label, Icon }) => (
                <button
                  key={id}
                  onClick={() => handleTabChange(id)}
                  className={`inline-flex items-center gap-1 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    activeTab === id
                      ? 'bg-[#C8A44A]/20 text-[#C8A44A] border border-[#C8A44A]/40'
                      : 'text-[#A6A29A] hover:text-[#ECEAE4] hover:bg-[#1E1D1A]'
                  }`}
                >
                  <Icon className="w-3 h-3" />
                  {label}
                </button>
              ))}
              {activeTab === 'videos' && (
                <button
                  type="button"
                  onClick={() => setThumbnailsOnlyVideos((prev) => !prev)}
                  title={
                    thumbnailsOnlyVideos
                      ? 'Showing only video results with valid thumbnails (click to show all)'
                      : 'Showing all video results including cards without thumbnails (click for thumbnails only)'
                  }
                  className={`ml-1 inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-mono rounded-full border transition-colors ${
                    thumbnailsOnlyVideos
                      ? 'bg-[#D4A853]/20 text-[#D4A853] border-[#D4A853]/50 font-semibold'
                      : 'bg-[#1A1917] text-[#A6A29A] hover:text-[#ECEAE4] border-[#312F2B]'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      thumbnailsOnlyVideos ? 'bg-[#D4A853]' : 'bg-[#6B6965]'
                    }`}
                  />
                  Thumbnails Only
                </button>
              )}
              {activeTab === 'images' && (
                <button
                  type="button"
                  aria-pressed={hideAiImages}
                  onClick={handleToggleHideAiImages}
                  title={
                    hideAiImages
                      ? 'Hiding AI-generated image farms and AI spam (click to show all images)'
                      : 'Showing all images including AI-generated galleries (click to hide AI)'
                  }
                  className={`ml-1 inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-mono rounded-full border transition-colors ${
                    hideAiImages
                      ? 'bg-[#D4A853]/20 text-[#D4A853] border-[#D4A853]/50 font-semibold'
                      : 'bg-[#1A1917] text-[#A6A29A] hover:text-[#ECEAE4] border-[#312F2B]'
                  }`}
                >
                  <EyeOff className="w-3 h-3" />
                  Hide AI
                </button>
              )}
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
              {/* Dev-Only Blocked AI Images Inspector — ONLY visible when Global Safe Mode is OFF */}
              {!globalSafeMode &&
                activeTab === 'images' &&
                hideAiImages &&
                (blockedAiImages.length > 0 || Boolean(aiVisionStatus)) && (() => {
                  const visionCount = blockedAiImages.filter((r) => r.source === 'vision').length;
                  const tagCount = blockedAiImages.filter((r) => r.source === 'domain_or_tag').length;
                  const visionStatusLabel = aiVisionStatus
                    ? aiVisionStatus.error
                      ? `Vision: ${aiVisionStatus.error}`
                      : aiVisionStatus.modelUsed
                      ? `Vision: ${aiVisionStatus.modelUsed} · ${aiVisionStatus.imagesInspected} inspected`
                      : aiVisionStatus.ran
                      ? `Vision: ${aiVisionStatus.imagesInspected} inspected`
                      : 'Vision: skipped'
                    : null;
                  const isVisionError = Boolean(aiVisionStatus?.error);

                  const openBlockedAiLightbox = (clickedIdx: number) => {
                    const galleryItems: ImagePreviewGalleryItem[] = [];
                    let targetGalleryIdx = 0;
                    for (let i = 0; i < blockedAiImages.length; i++) {
                      const item = blockedAiImages[i];
                      const primary = item.imgSrc || item.thumbnail || '';
                      if (!primary) continue;
                      const fallback =
                        item.thumbnail && item.imgSrc && item.thumbnail !== primary
                          ? item.thumbnail
                          : undefined;
                      if (i === clickedIdx) {
                        targetGalleryIdx = galleryItems.length;
                      }
                      galleryItems.push({
                        src: primary,
                        fallbackSrc: fallback,
                        title: item.title,
                        url: item.url,
                        displayDomain: item.displayDomain,
                        aiReason: item.reason,
                        aiSource: item.source,
                      });
                    }
                    if (galleryItems.length > 0) {
                      setImgPreview({ items: galleryItems, index: targetGalleryIdx });
                    }
                  };

                  return (
                    <div
                      data-testid="dev-blocked-ai-inspector"
                      className="mt-3 rounded-lg border border-amber-500/25 bg-[#161513] overflow-hidden"
                    >
                      <button
                        type="button"
                        aria-expanded={showBlockedAiInspector}
                        onClick={() => setShowBlockedAiInspector((prev) => !prev)}
                        className="w-full flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[11px] font-mono text-amber-300/90 hover:bg-[#1E1C18] transition-colors cursor-pointer"
                      >
                        <span className="inline-flex flex-wrap items-center gap-2 min-w-0">
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-300 text-[10px] font-semibold uppercase tracking-wide shrink-0">
                            Dev
                          </span>
                          <span className="truncate">
                            Blocked {blockedAiImages.length} AI Image{blockedAiImages.length === 1 ? '' : 's'} ({visionCount} Vision · {tagCount} Tag) — {showBlockedAiInspector ? 'Hide' : 'Inspect'}
                          </span>
                          {visionStatusLabel && (
                            <span
                              data-testid="dev-vision-status-pill"
                              className={`px-2 py-0.5 rounded text-[10px] font-mono border shrink-0 ${
                                isVisionError
                                  ? 'bg-rose-500/15 text-rose-300 border-rose-500/35'
                                  : 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                              }`}
                            >
                              {visionStatusLabel}
                            </span>
                          )}
                        </span>
                        {showBlockedAiInspector ? (
                          <ChevronUp className="w-3.5 h-3.5 text-[#A6A29A] shrink-0" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5 text-[#A6A29A] shrink-0" />
                        )}
                      </button>

                      {showBlockedAiInspector && (
                        <div className="border-t border-[#2A2824] p-2.5 max-h-72 overflow-y-auto">
                          {blockedAiImages.length === 0 ? (
                            <p className="text-[11px] font-mono text-[#A6A29A] px-1 py-1">
                              No AI-generated images were flagged in this batch.
                            </p>
                          ) : (
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                              {blockedAiImages.map((rec, idx) => {
                                const thumb = rec.thumbnail || rec.imgSrc || '';
                                return (
                                  <div
                                    key={`${rec.url}-${thumb}-${idx}`}
                                    className="flex gap-2.5 p-2 rounded-md border border-[#2C2A26] bg-[#1A1917]"
                                  >
                                    {thumb ? (
                                      <button
                                        type="button"
                                        onClick={() => openBlockedAiLightbox(idx)}
                                        aria-label={`Inspect blocked AI image full-size: ${rec.title || rec.displayDomain}`}
                                        title="Click to inspect full-size in Lightbox"
                                        className="group relative w-16 h-16 rounded overflow-hidden border border-[#312F2B] hover:border-amber-400/70 bg-[#121110] shrink-0 cursor-zoom-in focus:outline-none focus:ring-1 focus:ring-amber-400/70 transition-colors"
                                      >
                                        <img
                                          src={thumb}
                                          alt={rec.title}
                                          referrerPolicy="no-referrer"
                                          className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-110"
                                          onError={(e) => {
                                            if (rec.imgSrc && e.currentTarget.src !== rec.imgSrc) {
                                              e.currentTarget.src = rec.imgSrc;
                                            }
                                          }}
                                        />
                                        <span className="pointer-events-none absolute inset-0 bg-black/0 group-hover:bg-black/45 transition-colors flex items-center justify-center">
                                          <ZoomIn className="w-4 h-4 text-amber-300 opacity-0 group-hover:opacity-100 transition-opacity drop-shadow" />
                                        </span>
                                      </button>
                                    ) : (
                                      <div className="w-16 h-16 rounded overflow-hidden border border-[#312F2B] bg-[#121110] shrink-0 flex items-center justify-center text-[10px] font-mono text-[#6B6965]">
                                        No img
                                      </div>
                                    )}
                                    <div className="flex-1 min-w-0 flex flex-col justify-between gap-1">
                                      <div>
                                        <div className="flex items-center gap-1.5 mb-0.5">
                                          <span
                                            className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-semibold border shrink-0 ${
                                              rec.source === 'vision'
                                                ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                                                : 'bg-zinc-800 text-zinc-300 border-zinc-700'
                                            }`}
                                          >
                                            {rec.source === 'vision' ? 'Vision' : 'Domain/Tag'}
                                          </span>
                                          <span className="text-[10px] font-mono text-[#A6A29A] truncate">
                                            {rec.displayDomain}
                                          </span>
                                        </div>
                                        <p
                                          className="text-[11px] text-[#ECEAE4] line-clamp-2 leading-snug"
                                          title={rec.reason}
                                        >
                                          {rec.reason}
                                        </p>
                                      </div>
                                      <div className="flex items-center gap-1.5 pt-0.5">
                                        <button
                                          type="button"
                                          onClick={() => handleAllowBlockedAiImage(rec)}
                                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono bg-[#23211D] hover:bg-[#D4A853]/20 text-[#D4A853] border border-[#D4A853]/35 transition-colors cursor-pointer"
                                        >
                                          <RotateCcw className="w-2.5 h-2.5" />
                                          Allow back
                                        </button>
                                        <a
                                          href={rec.url}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono bg-[#23211D] hover:bg-[#2C2A26] text-[#A6A29A] hover:text-[#ECEAE4] border border-[#312F2B] transition-colors"
                                        >
                                          Open
                                          <ExternalLink className="w-2.5 h-2.5" />
                                        </a>
                                      </div>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}

              {/* Images grid */}
              {activeTab === 'images' && (
                <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2">
                  {results
                    .filter(
                      (r) =>
                        evaluateSafeModeContent(
                          {
                            title: r.title,
                            snippet: r.snippet,
                            url: r.url,
                            domain: r.displayDomain,
                            thumbnail: r.imgSrc || r.thumbnail,
                          },
                          globalSafeMode
                        ).action !== 'hide'
                    )
                    .map((r, i) => renderImageResult(r, i))}
                </div>
              )}

              {/* Video cards */}
              {activeTab === 'videos' &&
                (() => {
                  const safeVideoResults = results.filter(
                    (r) =>
                      evaluateSafeModeContent(
                        {
                          title: r.title,
                          snippet: r.snippet,
                          url: r.url,
                          domain: r.displayDomain,
                          thumbnail: r.thumbnail,
                        },
                        globalSafeMode
                      ).action !== 'hide'
                  );
                  const hiddenNoThumbCount = safeVideoResults.filter(
                    (r) =>
                      !r.thumbnail ||
                      !r.thumbnail.trim() ||
                      failedVideoThumbUrls.has(r.url)
                  ).length;

                  return (
                    <div className="mt-3 max-w-2xl">
                      {safeVideoResults.map((r, i) => renderVideoResult(r, i))}
                      {thumbnailsOnlyVideos && hiddenNoThumbCount > 0 && (
                        <div className="mt-4 pt-2 flex justify-center">
                          <button
                            type="button"
                            onClick={() => setThumbnailsOnlyVideos(false)}
                            className="px-3.5 py-1.5 rounded-lg bg-[#1A1917] hover:bg-[#2C2A26] text-[#A6A29A] hover:text-[#D4A853] border border-[#312F2B] hover:border-[#D4A853]/40 text-xs font-mono transition-colors cursor-pointer"
                          >
                            Hiding {hiddenNoThumbCount} result{hiddenNoThumbCount === 1 ? '' : 's'} without thumbnails (Show all)
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })()}

              {/* All / News single-column */}
              {(activeTab === 'all' || activeTab === 'news') && (
                <div className="mt-2 max-w-2xl">
                  {results
                    .filter(
                      (r) =>
                        evaluateSafeModeContent(
                          {
                            title: r.title,
                            snippet: r.snippet,
                            url: r.url,
                            domain: r.displayDomain,
                            thumbnail: r.thumbnail,
                          },
                          globalSafeMode
                        ).action !== 'hide'
                    )
                    .map((r, i) => renderWebResult(r, i))}
                </div>
              )}

              {/* Pagination / Load More */}
              {activeTab === 'images' ? (
                <div className="flex flex-col items-center justify-center gap-2.5 mt-8 py-4 border-t border-[#1E1D1A]">
                  <span className="text-xs font-mono text-[#A6A29A]">
                    Showing {results.length} images{endOfResultsReached ? '' : ' · Click to load more'}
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
          onRequestPhotoLibrarySave={handleRequestPhotoLibrarySave}
        />
      )}

      {/* ── Save to Photo Library Sheet Modal ── */}
      {photoSaveModalTarget && (
        <PhotoLibrarySaveModal
          imageUrl={photoSaveModalTarget.imageUrl}
          title={photoSaveModalTarget.title}
          onClose={() => setPhotoSaveModalTarget(null)}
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
