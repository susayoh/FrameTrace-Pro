/**
 * src/components/quicksearch/QuickImageModals.tsx
 * Camera Roll photo preparation/download helpers, PhotoLibrarySaveModal,
 * and ImagePreviewModal (with HiDPI optical loupe) extracted from GoogleQuickTab.tsx.
 */
import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  Search,
  Share2,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  buildProxiedImageUrl,
  ImagePreviewGalleryItem,
  openGoogleCompanion,
} from './quickTabTypes';

export interface PreparedPhotoAsset {
  blob: Blob;
  file: File;
  objectUrl: string;
  proxyUrl: string;
  filename: string;
  mimeType: string;
}

export const preparedPhotoCache = new Map<string, PreparedPhotoAsset>();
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

export async function prepareQuickSearchPhotoAsset(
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

export async function downloadQuickSearchImageFile(imageUrl: string, title?: string) {
  if (!imageUrl) return;
  const asset = await prepareQuickSearchPhotoAsset(imageUrl, title);
  if (asset) {
    triggerDirectAnchorDownload(asset.objectUrl, asset.filename);
    return;
  }
  const baseName = sanitizePhotoBaseName(title);
  triggerDirectAnchorDownload(buildProxiedImageUrl(imageUrl), `${baseName}.jpg`);
}

export function PhotoLibrarySaveModal({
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

export function ImagePreviewModal({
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
