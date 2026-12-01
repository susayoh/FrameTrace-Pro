import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Sparkles,
  Trash2,
  X,
  ZoomIn,
} from 'lucide-react';
import { formatBytes } from '../../utils/fileToolsMath';

export interface LightboxImageItem {
  id: string;
  name: string;
  relativePath?: string;
  previewUrl: string;
  width: number;
  height: number;
  megapixels?: number;
  sizeBytes: number;
  sharpnessScore?: number;
  sharpnessTier?: string;
  sha256?: string;
  dHashHex?: string;
  isBestInGroup?: boolean;
  keep?: boolean;
}

interface FileImageLightboxModalProps {
  items: LightboxImageItem[];
  currentIndex: number;
  onChangeIndex: (newIndex: number) => void;
  onClose: () => void;
  keepMap?: Record<string, boolean>;
  onToggleKeep?: (id: string, currentKeep: boolean) => void;
}

export const FileImageLightboxModal: React.FC<FileImageLightboxModalProps> = ({
  items,
  currentIndex,
  onChangeIndex,
  onClose,
  keepMap,
  onToggleKeep,
}) => {
  const [isLoupeActive, setIsLoupeActive] = useState<boolean>(false);
  const [isHoldZLoupe, setIsHoldZLoupe] = useState<boolean>(false);
  const [loupeZoomFactor, setLoupeZoomFactor] = useState<2.5 | 4.0>(2.5);
  const [pointerState, setPointerState] = useState<{
    visible: boolean;
    normX: number;
    normY: number;
    clientX: number;
    clientY: number;
    boxLeft: number;
    boxTop: number;
  }>({
    visible: false,
    normX: 0.5,
    normY: 0.5,
    clientX: 0,
    clientY: 0,
    boxLeft: 0,
    boxTop: 0,
  });

  const imgRef = useRef<HTMLImageElement | null>(null);
  const loupeCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const safeIndex = Math.max(0, Math.min(items.length - 1, currentIndex));
  const currentItem = items[safeIndex];

  const effectiveLoupeEnabled = isLoupeActive || isHoldZLoupe;

  const handlePrev = useCallback(() => {
    if (items.length <= 1) return;
    onChangeIndex((safeIndex - 1 + items.length) % items.length);
  }, [items.length, onChangeIndex, safeIndex]);

  const handleNext = useCallback(() => {
    if (items.length <= 1) return;
    onChangeIndex((safeIndex + 1) % items.length);
  }, [items.length, onChangeIndex, safeIndex]);

  // Keyboard shortcuts: ArrowLeft / ArrowRight / Escape / Hold Z for Optical Loupe
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handlePrev();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleNext();
      } else if (e.key === 'z' || e.key === 'Z') {
        setIsHoldZLoupe(true);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'z' || e.key === 'Z') {
        setIsHoldZLoupe(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [handleNext, handlePrev, onClose]);

  // Paint HiDPI circular optical loupe directly from the native naturalWidth x naturalHeight buffer
  useEffect(() => {
    if (!effectiveLoupeEnabled || !pointerState.visible) return;
    const imgEl = imgRef.current;
    const canvas = loupeCanvasRef.current;
    if (!imgEl || !canvas || !imgEl.complete) return;

    const natW = imgEl.naturalWidth || imgEl.width || 1;
    const natH = imgEl.naturalHeight || imgEl.height || 1;

    const loupeCssDiameter = 188;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const backingSize = Math.round(loupeCssDiameter * dpr);

    if (canvas.width !== backingSize || canvas.height !== backingSize) {
      canvas.width = backingSize;
      canvas.height = backingSize;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, backingSize, backingSize);

    // Circular clip mask
    const radius = backingSize / 2;
    ctx.beginPath();
    ctx.arc(radius, radius, radius - 1, 0, Math.PI * 2);
    ctx.clip();

    // Fill deep obsidian backdrop
    ctx.fillStyle = '#07080A';
    ctx.fillRect(0, 0, backingSize, backingSize);

    // Sample native image region centered at (normX * natW, normY * natH)
    const imgRect = imgEl.getBoundingClientRect();
    const displayW = Math.max(1, imgRect.width);
    const displayH = Math.max(1, imgRect.height);

    // Effective source window in native pixels corresponding to loupeCssDiameter / loupeZoomFactor in display pixels
    const sampleW = (loupeCssDiameter / loupeZoomFactor) * (natW / displayW);
    const sampleH = (loupeCssDiameter / loupeZoomFactor) * (natH / displayH);
    const centerX = pointerState.normX * natW;
    const centerY = pointerState.normY * natH;

    const sx = centerX - sampleW / 2;
    const sy = centerY - sampleH / 2;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(imgEl, sx, sy, sampleW, sampleH, 0, 0, backingSize, backingSize);

    ctx.restore();
  }, [effectiveLoupeEnabled, loupeZoomFactor, pointerState, currentItem?.previewUrl]);

  if (!currentItem) return null;

  const isKept =
    keepMap && currentItem.id in keepMap
      ? keepMap[currentItem.id]
      : (currentItem.keep ?? true);

  const mp =
    currentItem.megapixels ??
    Number(((currentItem.width * currentItem.height) / 1_000_000).toFixed(2));

  const handleMouseMoveOnImage = (e: React.MouseEvent<HTMLImageElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const normX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const normY = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    setPointerState({
      visible: true,
      normX,
      normY,
      clientX: e.clientX,
      clientY: e.clientY,
      boxLeft: rect.left,
      boxTop: rect.top,
    });
  };

  return (
    <div
      data-testid="file-image-lightbox-modal"
      role="dialog"
      aria-modal="true"
      aria-label={`Inspect image ${currentItem.name}`}
      className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex flex-col justify-between p-3 sm:p-5 select-none"
      onClick={onClose}
    >
      {/* Top Toolbar */}
      <div
        className="w-full max-w-6xl mx-auto px-4 py-3 rounded-xl bg-[#0B0C0E] border border-[#2A2D38] flex flex-wrap items-center justify-between gap-3 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <span className="px-2 py-0.5 rounded bg-[#D4A853]/15 border border-[#D4A853]/45 text-[11px] font-mono font-bold text-[#D4A853]">
            {safeIndex + 1} / {items.length}
          </span>
          {currentItem.isBestInGroup && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#D4A853] text-[#0B0C0E] text-[10px] font-mono font-bold">
              <Sparkles className="w-2.5 h-2.5" />
              <span>Best / Keep</span>
            </span>
          )}
          <h3
            className="text-xs sm:text-sm font-semibold text-[#ECEAE4] truncate max-w-[260px] sm:max-w-md"
            title={currentItem.relativePath || currentItem.name}
          >
            {currentItem.relativePath || currentItem.name}
          </h3>
        </div>

        {/* Optical Loupe & Keep/Discard Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="lightbox-loupe-toggle-btn"
            onClick={() => setIsLoupeActive((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono border transition-colors cursor-pointer ${
              effectiveLoupeEnabled
                ? 'bg-[#D4A853] border-[#D4A853] text-[#0B0C0E] font-bold shadow'
                : 'bg-[#14161A] border-[#292C36] text-[#ECEAE4] hover:border-[#D4A853]/60'
            }`}
            title="Toggle HiDPI Optical Loupe (or Hold Z while hovering)"
          >
            <ZoomIn className="w-3.5 h-3.5" />
            <span>Optical Loupe (Hold Z)</span>
          </button>

          <div className="inline-flex items-center rounded-lg bg-[#14161A] border border-[#292C36] p-0.5">
            {([2.5, 4.0] as const).map((zoom) => (
              <button
                key={zoom}
                type="button"
                data-testid={`lightbox-loupe-zoom-${zoom}x`}
                onClick={() => {
                  setLoupeZoomFactor(zoom);
                  setIsLoupeActive(true);
                }}
                className={`px-2 py-1 rounded-md text-[11px] font-mono transition-colors cursor-pointer ${
                  loupeZoomFactor === zoom && effectiveLoupeEnabled
                    ? 'bg-[#D4A853] text-[#0B0C0E] font-bold'
                    : 'text-[#A6A29A] hover:text-[#ECEAE4]'
                }`}
              >
                {zoom.toFixed(1)}×
              </button>
            ))}
          </div>

          {onToggleKeep && (
            <button
              type="button"
              data-testid="lightbox-toggle-keep-btn"
              onClick={() => onToggleKeep(currentItem.id, isKept)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono font-semibold border transition-colors cursor-pointer ${
                isKept
                  ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300 hover:bg-emerald-500/25'
                  : 'bg-rose-500/15 border-rose-500/45 text-rose-300 hover:bg-rose-500/25'
              }`}
            >
              {isKept ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>KEEP</span>
                </>
              ) : (
                <>
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>DISCARD</span>
                </>
              )}
            </button>
          )}

          <a
            href={currentItem.previewUrl}
            download={currentItem.name}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#14161A] hover:bg-[#1E2128] border border-[#292C36] text-xs font-mono text-[#ECEAE4]"
            title="Download image"
          >
            <Download className="w-3.5 h-3.5 text-[#D4A853]" />
          </a>

          <button
            type="button"
            data-testid="lightbox-close-btn"
            onClick={onClose}
            aria-label="Close image viewer"
            className="p-1.5 rounded-lg bg-[#14161A] hover:bg-rose-950/60 border border-[#292C36] hover:border-rose-500/40 text-[#A6A29A] hover:text-rose-200 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Center Stage: High-Res Image + Prev/Next Buttons + Floating Circular Optical Loupe */}
      <div
        className="relative flex-1 flex items-center justify-center my-2 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {items.length > 1 && (
          <button
            type="button"
            data-testid="lightbox-prev-btn"
            onClick={handlePrev}
            aria-label="Previous image"
            className="absolute left-2 sm:left-4 z-20 p-2.5 rounded-full bg-[#0B0C0E]/90 hover:bg-[#161920] border border-[#D4A853]/40 text-[#ECEAE4] hover:text-[#D4A853] shadow-xl transition-all cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}

        <div className="relative inline-flex items-center justify-center max-w-full max-h-[75vh]">
          <img
            ref={imgRef}
            src={currentItem.previewUrl}
            alt={currentItem.name}
            onMouseMove={handleMouseMoveOnImage}
            onMouseEnter={handleMouseMoveOnImage}
            onMouseLeave={() => setPointerState((prev) => ({ ...prev, visible: false }))}
            className={`max-h-[75vh] max-w-[90vw] object-contain rounded-lg border border-[#252830] bg-[#07080A] shadow-2xl ${
              effectiveLoupeEnabled ? 'cursor-none' : 'cursor-zoom-in'
            }`}
            onClick={() => setIsLoupeActive((prev) => !prev)}
          />

          {/* Floating Circular DPR-Scaled Optical Loupe Canvas */}
          {effectiveLoupeEnabled && pointerState.visible && (
            <div
              data-testid="lightbox-optical-loupe"
              style={{
                left: `${pointerState.clientX - pointerState.boxLeft - 94}px`,
                top: `${pointerState.clientY - pointerState.boxTop - 94}px`,
              }}
              className="pointer-events-none absolute z-30 w-[188px] h-[188px] rounded-full border-2 border-[#D4A853] shadow-[0_0_30px_rgba(0,0,0,0.85)] overflow-hidden"
            >
              <canvas
                ref={loupeCanvasRef}
                className="w-full h-full block rounded-full"
              />
              <span className="absolute bottom-2 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-black/85 border border-[#D4A853]/50 text-[10px] font-mono font-bold text-[#D4A853] whitespace-nowrap">
                {loupeZoomFactor.toFixed(1)}× Native Pixel
              </span>
            </div>
          )}
        </div>

        {items.length > 1 && (
          <button
            type="button"
            data-testid="lightbox-next-btn"
            onClick={handleNext}
            aria-label="Next image"
            className="absolute right-2 sm:right-4 z-20 p-2.5 rounded-full bg-[#0B0C0E]/90 hover:bg-[#161920] border border-[#D4A853]/40 text-[#ECEAE4] hover:text-[#D4A853] shadow-xl transition-all cursor-pointer"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Bottom Forensic Metadata Bar */}
      <div
        className="w-full max-w-6xl mx-auto px-4 py-2.5 rounded-xl bg-[#0B0C0E] border border-[#2A2D38] flex flex-wrap items-center justify-between gap-3 text-xs font-mono text-[#A6A29A]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-[#ECEAE4] font-semibold">
            {currentItem.width} × {currentItem.height} px ({mp} MP)
          </span>
          <span>·</span>
          <span className="text-[#ECEAE4]">{formatBytes(currentItem.sizeBytes)}</span>
          {typeof currentItem.sharpnessScore === 'number' && (
            <>
              <span>·</span>
              <span className="text-[#D4A853] font-semibold">
                Sharpness: {currentItem.sharpnessScore}/100
                {currentItem.sharpnessTier ? ` (${currentItem.sharpnessTier})` : ''}
              </span>
            </>
          )}
          {currentItem.dHashHex && (
            <>
              <span>·</span>
              <span>dHash: {currentItem.dHashHex}</span>
            </>
          )}
          {currentItem.sha256 && (
            <>
              <span>·</span>
              <span>SHA-256: {currentItem.sha256.slice(0, 12)}…</span>
            </>
          )}
        </div>

        <div className="text-[11px] text-[#7C7972]">
          <span>← / → Navigate · Hold Z or Click Image for Loupe · Esc Close</span>
        </div>
      </div>
    </div>
  );
};
