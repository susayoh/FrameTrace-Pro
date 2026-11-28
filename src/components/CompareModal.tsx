import React, { useEffect, useRef, useState } from 'react';
import { X, ZoomIn, ZoomOut, ArrowLeftRight, Columns2, Crosshair } from 'lucide-react';
import { ExtractedFrame } from '../types/frametrace';

interface CompareModalProps {
  frameA: ExtractedFrame;
  frameB: ExtractedFrame;
  allFrames?: ExtractedFrame[];
  onSelectFrameA?: (frameId: string) => void;
  onSelectFrameB?: (frameId: string) => void;
  onClose: () => void;
  onSwapFrames: () => void;
}

interface PixelSample {
  r: number;
  g: number;
  b: number;
  hex: string;
  luma: number;
  pixelX: number;
  pixelY: number;
}

function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [r, g, b]
      .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

export const CompareModal: React.FC<CompareModalProps> = ({
  frameA,
  frameB,
  allFrames = [],
  onSelectFrameA,
  onSelectFrameB,
  onClose,
  onSwapFrames,
}) => {
  const [zoomLevel, setZoomLevel] = useState<1 | 2 | 4>(1);
  const [focusCoords, setFocusCoords] = useState<{ x: number; y: number }>({ x: 50, y: 50 });
  const [showGridOverlay, setShowGridOverlay] = useState<boolean>(true);
  const [pixelA, setPixelA] = useState<PixelSample>({
    r: 24,
    g: 168,
    b: 112,
    hex: '#18A870',
    luma: 129,
    pixelX: Math.round(frameA.width / 2),
    pixelY: Math.round(frameA.height / 2),
  });
  const [pixelB, setPixelB] = useState<PixelSample>({
    r: 196,
    g: 98,
    b: 64,
    hex: '#C46240',
    luma: 116,
    pixelX: Math.round(frameB.width / 2),
    pixelY: Math.round(frameB.height / 2),
  });

  const canvasARef = useRef<HTMLCanvasElement | null>(null);
  const canvasBRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const sampleCanvasAt = (
    canvas: HTMLCanvasElement | null,
    normX: number,
    normY: number
  ): PixelSample | null => {
    if (!canvas || canvas.width === 0 || canvas.height === 0) return null;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const px = Math.max(
      0,
      Math.min(canvas.width - 1, Math.floor((normX / 100) * canvas.width))
    );
    const py = Math.max(
      0,
      Math.min(canvas.height - 1, Math.floor((normY / 100) * canvas.height))
    );
    try {
      const data = ctx.getImageData(px, py, 1, 1).data;
      const r = data[0];
      const g = data[1];
      const b = data[2];
      const luma = Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b);
      return {
        r,
        g,
        b,
        hex: rgbToHex(r, g, b),
        luma,
        pixelX: px,
        pixelY: py,
      };
    } catch {
      return null;
    }
  };

  // Load Frame A and Frame B into offscreen canvases for live pixel RGB inspection
  useEffect(() => {
    let active = true;
    const loadToCanvas = (frame: ExtractedFrame, isA: boolean) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (!active) return;
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || frame.width || 1280;
        canvas.height = img.naturalHeight || frame.height || 720;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0);
        }
        if (isA) {
          canvasARef.current = canvas;
          const s = sampleCanvasAt(canvas, focusCoords.x, focusCoords.y);
          if (s) setPixelA(s);
        } else {
          canvasBRef.current = canvas;
          const s = sampleCanvasAt(canvas, focusCoords.x, focusCoords.y);
          if (s) setPixelB(s);
        }
      };
      img.src = frame.dataUrl;
    };

    loadToCanvas(frameA, true);
    loadToCanvas(frameB, false);

    return () => {
      active = false;
    };
  }, [frameA, frameB]);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
    const normX = Number(x.toFixed(1));
    const normY = Number(y.toFixed(1));
    setFocusCoords({ x: normX, y: normY });

    const sA = sampleCanvasAt(canvasARef.current, normX, normY);
    if (sA) setPixelA(sA);
    const sB = sampleCanvasAt(canvasBRef.current, normX, normY);
    if (sB) setPixelB(sB);
  };

  const kbA = (frameA.sizeBytes / 1024).toFixed(1);
  const kbB = (frameB.sizeBytes / 1024).toFixed(1);
  const origWA = frameA.originalWidth || frameA.width;
  const origHA = frameA.originalHeight || frameA.height;
  const origWB = frameB.originalWidth || frameB.width;
  const origHB = frameB.originalHeight || frameB.height;
  const timeDelta = Math.abs(frameB.timestamp - frameA.timestamp).toFixed(2);
  const sharpnessDelta = (frameB.sharpnessScore - frameA.sharpnessScore).toFixed(2);
  const rgbColorDistance = Math.hypot(
    pixelB.r - pixelA.r,
    pixelB.g - pixelA.g,
    pixelB.b - pixelA.b
  ).toFixed(1);
  const lumaDelta = pixelB.luma - pixelA.luma;

  return (
    <div
      data-testid="compare-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="compare-modal-title"
      className="fixed inset-0 z-50 bg-[#141311]/95 backdrop-blur-xs flex flex-col justify-between p-4 sm:p-6 overflow-y-auto"
    >
      {/* Top Forensic Toolbar */}
      <div className="bg-[#22211E] border border-[#312F2B] rounded-md px-5 py-3.5 flex flex-wrap items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3">
          <Columns2 className="w-4 h-4 text-[#D97757]" />
          <div>
            <h2
              id="compare-modal-title"
              className="text-sm font-semibold text-[#ECEAE4] tracking-tight"
            >
              Side-by-Side Visual Forensic Comparison
            </h2>
            <p className="text-xs font-mono text-[#A6A29A]">
              Frame A (TC {frameA.formattedTime}) vs Frame B (TC {frameB.formattedTime}) · Δt {timeDelta}s · Probe ({focusCoords.x}%, {focusCoords.y}%)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Synchronized Zoom Controls */}
          <div className="flex items-center gap-1 p-1 bg-[#141311] border border-[#312F2B] rounded">
            {([1, 2, 4] as const).map((z) => (
              <button
                key={z}
                type="button"
                data-testid={`compare-zoom-${z}x`}
                onClick={() => setZoomLevel(z)}
                className={`px-2.5 py-1 text-xs font-mono rounded-xs transition-colors whitespace-nowrap ${
                  zoomLevel === z
                    ? 'bg-[#D97757] text-[#141311] font-semibold'
                    : 'text-[#A6A29A] hover:text-[#ECEAE4]'
                }`}
              >
                {z}x Zoom
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowGridOverlay((prev) => !prev)}
            className={`px-3 py-1.5 text-xs font-medium rounded border transition-colors whitespace-nowrap ${
              showGridOverlay
                ? 'bg-[#2C2A26] border-[#D97757]/60 text-[#ECEAE4]'
                : 'bg-[#1A1917] border-[#312F2B] text-[#A6A29A]'
            }`}
          >
            Forensic Reticle
          </button>

          <button
            type="button"
            onClick={onSwapFrames}
            data-testid="compare-swap-btn"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#ECEAE4] bg-[#1A1917] hover:bg-[#2C2A26] border border-[#312F2B] rounded transition-colors whitespace-nowrap"
          >
            <ArrowLeftRight className="w-3.5 h-3.5 text-[#D97757]" />
            <span>Swap A / B</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            data-testid="close-compare-modal-btn"
            aria-label="Close side-by-side comparison"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#141311] bg-[#ECEAE4] hover:bg-white rounded transition-colors whitespace-nowrap"
          >
            <X className="w-3.5 h-3.5" />
            <span>Exit Compare</span>
          </button>
        </div>
      </div>

      {/* Main Side-by-Side Synchronized Viewport */}
      <div className="my-4 flex-1 grid grid-cols-1 lg:grid-cols-2 gap-4 min-h-[340px]">
        {[
          {
            slotKey: 'A' as const,
            label: 'FRAME A · REFERENCE',
            frame: frameA,
            kb: kbA,
            origW: origWA,
            origH: origHA,
            pixel: pixelA,
            onChangeFrame: onSelectFrameA,
          },
          {
            slotKey: 'B' as const,
            label: 'FRAME B · COMPARISON',
            frame: frameB,
            kb: kbB,
            origW: origWB,
            origH: origHB,
            pixel: pixelB,
            onChangeFrame: onSelectFrameB,
          },
        ].map((slot, idx) => (
          <div
            key={slot.frame.id + idx}
            data-testid={`compare-pane-${slot.slotKey}`}
            className="bg-[#22211E] border border-[#312F2B] rounded-md flex flex-col justify-between overflow-hidden"
          >
            <div className="px-4 py-2.5 border-b border-[#312F2B] flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
              <div className="flex items-center gap-2">
                <span className="text-[#D97757] font-semibold">{slot.label}</span>
                {allFrames.length >= 2 && slot.onChangeFrame && (
                  <select
                    aria-label={`Select keyframe for ${slot.label}`}
                    value={slot.frame.id}
                    onChange={(e) => slot.onChangeFrame?.(e.target.value)}
                    className="bg-[#141311] border border-[#312F2B] rounded px-2 py-0.5 text-[11px] text-[#ECEAE4] font-mono focus:outline-none focus:border-[#D97757]"
                  >
                    {allFrames.map((f, fIdx) => (
                      <option key={f.id} value={f.id}>
                        #{fIdx + 1} · TC {f.formattedTime}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <span className="text-[#ECEAE4]">
                TC {slot.frame.formattedTime} · {slot.origW}×{slot.origH} px · {slot.kb} KB
              </span>
            </div>

            <div
              onMouseMove={handleMouseMove}
              className="relative flex-1 bg-black overflow-hidden flex items-center justify-center cursor-crosshair min-h-[260px]"
            >
              <img
                src={slot.frame.dataUrl}
                alt={`${slot.label} at ${slot.frame.formattedTime}`}
                referrerPolicy="no-referrer"
                style={{
                  transform: `scale(${zoomLevel})`,
                  transformOrigin: `${focusCoords.x}% ${focusCoords.y}%`,
                }}
                className="max-h-[52vh] w-auto object-contain transition-transform duration-75 select-none pointer-events-none"
              />

              {showGridOverlay && (
                <div className="absolute inset-0 pointer-events-none">
                  {/* Rule of thirds forensic alignment lines */}
                  <div className="w-full h-full grid grid-cols-3 grid-rows-3">
                    <div className="border-r border-b border-[#D97757]/20" />
                    <div className="border-r border-b border-[#D97757]/20" />
                    <div className="border-b border-[#D97757]/20" />
                    <div className="border-r border-b border-[#D97757]/20" />
                    <div className="border-r border-b border-[#D97757]/20" />
                    <div className="border-b border-[#D97757]/20" />
                  </div>
                  {/* Synchronized inspection crosshair */}
                  <div
                    style={{ left: `${focusCoords.x}%`, top: `${focusCoords.y}%` }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 w-6 h-6 border border-[#D97757] rounded-full flex items-center justify-center"
                  >
                    <div className="w-1 h-1 rounded-full bg-[#D97757]" />
                  </div>
                </div>
              )}
            </div>

            {/* Per-Pane Pixel Telemetry Footer */}
            <div className="px-4 py-2.5 bg-[#1A1917] border-t border-[#312F2B] flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-[#A6A29A]">
              <div className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  style={{ backgroundColor: slot.pixel.hex }}
                  className="w-3.5 h-3.5 rounded-xs border border-white/25 inline-block shrink-0"
                />
                <span className="text-[#ECEAE4]">
                  XY({slot.pixel.pixelX}, {slot.pixel.pixelY}) · {slot.pixel.hex} · RGB({slot.pixel.r}, {slot.pixel.g}, {slot.pixel.b}) · Luma {slot.pixel.luma}
                </span>
              </div>
              <span>
                Edge Sharpness: <strong className="text-[#ECEAE4]">{slot.frame.sharpnessScore}</strong>
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* Bottom Forensic Delta Bar */}
      <div
        data-testid="compare-forensic-delta-bar"
        className="bg-[#22211E] border border-[#312F2B] rounded-md px-5 py-3 flex flex-wrap items-center justify-between gap-4 text-xs font-mono text-[#A6A29A] shrink-0"
      >
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 text-[#ECEAE4] font-semibold">
            <Crosshair className="w-3.5 h-3.5 text-[#D97757]" />
            <span>PIXEL FORENSIC DELTA</span>
          </span>
          <span aria-hidden="true">·</span>
          <span>Δt: {timeDelta}s</span>
          <span aria-hidden="true">·</span>
          <span>
            ΔRGB: <strong className="text-[#ECEAE4]">{rgbColorDistance}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            ΔLuma:{' '}
            <strong className="text-[#ECEAE4]">
              {lumaDelta >= 0 ? `+${lumaDelta}` : lumaDelta}
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Sharpness Δ: {Number(sharpnessDelta) >= 0 ? `+${sharpnessDelta}` : sharpnessDelta}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Aspect:{' '}
            {origWA === origWB && origHA === origHB ? 'Identical Source Aspect' : 'Modified / Cropped'}
          </span>
        </div>
        <div className="flex items-center gap-2 text-[#A6A29A]">
          {zoomLevel > 1 ? (
            <span className="inline-flex items-center gap-1 text-[#D97757]">
              <ZoomIn className="w-3.5 h-3.5" />
              Hover either frame to pan synchronized {zoomLevel}x pixel probe
            </span>
          ) : (
            <span className="inline-flex items-center gap-1">
              <ZoomOut className="w-3.5 h-3.5" />
              Select 2x or 4x Zoom above for synchronized pixel inspection
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
