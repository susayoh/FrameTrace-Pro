import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  ZoomIn,
  ZoomOut,
  ArrowLeftRight,
  Columns2,
  Crosshair,
  Eye,
  CheckCircle2,
  Layers,
  Sliders,
  Sparkles,
  LayoutGrid,
  Plus,
} from 'lucide-react';
import { DiffBlendMode, ExtractedFrame, GeminiDetectiveReport } from '../types/frametrace';
import {
  computeMultiFrameContactSheetAnalysis,
  computePixelDiffBuffer,
} from '../utils/frameMath';

interface CompareModalProps {
  frames?: ExtractedFrame[];
  frameA?: ExtractedFrame;
  frameB?: ExtractedFrame;
  allFrames?: ExtractedFrame[];
  geminiReport?: GeminiDetectiveReport | null;
  onSelectFrameA?: (frameId: string) => void;
  onSelectFrameB?: (frameId: string) => void;
  onUpdateCompareFrames?: (frameIds: string[]) => void;
  onClose: () => void;
  onSwapFrames?: () => void;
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

interface FrameDiffMetrics {
  changedPixelsCount: number;
  changedPixelsPercent: number;
  meanRgbDistance: number;
  maxRgbDistance: number;
  psnrDb: number;
  similarityPercent: number;
  blendMode: DiffBlendMode;
  diffDataUrl: string | null;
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

const DEFAULT_PIXEL_SAMPLE: PixelSample = {
  r: 24,
  g: 168,
  b: 112,
  hex: '#18A870',
  luma: 129,
  pixelX: 573,
  pixelY: 240,
};

const DIFF_BLEND_MODE_OPTIONS: Array<{
  mode: DiffBlendMode;
  label: string;
  shortFormula: string;
  description: string;
}> = [
  {
    mode: 'subtraction',
    label: 'Pixel Subtraction (|A − B|)',
    shortFormula: '|R₁−R₂|, |G₁−G₂|, |B₁−B₂|',
    description:
      'Per-channel absolute pixel subtraction where identical pixels cancel to pure black (#000000) and altered regions illuminate proportionally.',
  },
  {
    mode: 'heatmap',
    label: 'Forensic Delta Heatmap',
    shortFormula: 'ΔRGB > Threshold → Thermal',
    description:
      'Highlights pixels exceeding the ΔRGB threshold in vivid forensic terracotta over a dimmed 26% luminance baseline.',
  },
  {
    mode: 'exclusion',
    label: 'Exclusion Blend',
    shortFormula: 'A + B − 2AB/255',
    description:
      'Photographic exclusion blending mode that inverts divergent color channels while darkening matching midtones.',
  },
  {
    mode: 'onion_skin',
    label: 'Onion Skin (50/50 Blend)',
    shortFormula: '0.5·A + 0.5·B + Edge Δ',
    description:
      'Superimposes Baseline and Target frames at 50/50 alpha opacity with warm edge boost on displaced contours.',
  },
];

export const CompareModal: React.FC<CompareModalProps> = ({
  frames: propFrames,
  frameA,
  frameB,
  allFrames = [],
  geminiReport = null,
  onSelectFrameA,
  onSelectFrameB,
  onUpdateCompareFrames,
  onClose,
  onSwapFrames,
}) => {
  const activeFrames = useMemo<ExtractedFrame[]>(() => {
    if (propFrames && propFrames.length > 0) {
      return propFrames;
    }
    const pair: ExtractedFrame[] = [];
    if (frameA) pair.push(frameA);
    if (frameB) pair.push(frameB);
    return pair;
  }, [propFrames, frameA, frameB]);

  const [zoomLevel, setZoomLevel] = useState<1 | 2 | 4>(1);
  const [focusCoords, setFocusCoords] = useState<{ x: number; y: number }>({ x: 50, y: 50 });
  const [showGridOverlay, setShowGridOverlay] = useState<boolean>(true);
  const [showSharedElementsOverlay, setShowSharedElementsOverlay] = useState<boolean>(true);
  const [activeSharedElementId, setActiveSharedElementId] = useState<string | null>(null);
  const [isDiffViewActive, setIsDiffViewActive] = useState<boolean>(false);
  const [diffBlendMode, setDiffBlendMode] = useState<DiffBlendMode>('subtraction');
  const [diffGain, setDiffGain] = useState<1 | 2 | 4>(2);
  const [diffThreshold, setDiffThreshold] = useState<16 | 28 | 48>(28);
  const [showBaselineCompositeBlend, setShowBaselineCompositeBlend] = useState<boolean>(true);

  const [referenceIndex, setReferenceIndex] = useState<number>(0);
  const [pixelSamples, setPixelSamples] = useState<Record<string, PixelSample>>({});
  const [diffMetricsById, setDiffMetricsById] = useState<Record<string, FrameDiffMetrics>>({});

  const contactSheetAnalysis = useMemo(
    () =>
      computeMultiFrameContactSheetAnalysis({
        selectedFrames: activeFrames,
        allFrames: allFrames.length > 0 ? allFrames : activeFrames,
        geminiReport,
      }),
    [activeFrames, allFrames, geminiReport]
  );

  const canvasesRef = useRef<Record<string, HTMLCanvasElement>>({});

  useEffect(() => {
    if (referenceIndex >= activeFrames.length) {
      setReferenceIndex(0);
    }
  }, [activeFrames.length, referenceIndex]);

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
    canvas: HTMLCanvasElement | undefined | null,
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

  // Load all compared frames into offscreen canvases for live pixel RGB inspection and Diff View pixel subtraction/blending
  useEffect(() => {
    let active = true;

    const loadAllCanvases = async () => {
      const loadedMap: Record<string, HTMLCanvasElement> = {};
      const initialSamples: Record<string, PixelSample> = {};

      await Promise.all(
        activeFrames.map(
          (frame) =>
            new Promise<void>((resolve) => {
              const img = new Image();
              img.crossOrigin = 'anonymous';
              img.onload = () => {
                if (!active) {
                  resolve();
                  return;
                }
                const canvas = document.createElement('canvas');
                canvas.width = img.naturalWidth || frame.width || 1146;
                canvas.height = img.naturalHeight || frame.height || 480;
                const ctx = canvas.getContext('2d');
                if (ctx) {
                  ctx.drawImage(img, 0, 0);
                }
                loadedMap[frame.id] = canvas;
                const sample = sampleCanvasAt(canvas, focusCoords.x, focusCoords.y);
                if (sample) {
                  initialSamples[frame.id] = sample;
                }
                resolve();
              };
              img.onerror = () => resolve();
              img.src = frame.dataUrl;
            })
        )
      );

      if (!active) return;
      canvasesRef.current = loadedMap;
      setPixelSamples((prev) => ({ ...prev, ...initialSamples }));

      // Compute pairwise pixel-level subtraction or blending against the Reference Frame
      const refFrame = activeFrames[referenceIndex] || activeFrames[0];
      const refCanvas = refFrame ? loadedMap[refFrame.id] : null;
      if (!refFrame || !refCanvas) return;

      const compareW = 420;
      const compareH = Math.max(160, Math.round((refCanvas.height / refCanvas.width) * compareW));

      const refSmall = document.createElement('canvas');
      refSmall.width = compareW;
      refSmall.height = compareH;
      const refCtx = refSmall.getContext('2d');
      if (!refCtx) return;
      refCtx.drawImage(refCanvas, 0, 0, compareW, compareH);
      const refData = refCtx.getImageData(0, 0, compareW, compareH).data;

      const nextDiffs: Record<string, FrameDiffMetrics> = {};

      for (const frame of activeFrames) {
        if (frame.id === refFrame.id) {
          nextDiffs[frame.id] = {
            changedPixelsCount: 0,
            changedPixelsPercent: 0,
            meanRgbDistance: 0,
            maxRgbDistance: 0,
            psnrDb: 99.0,
            similarityPercent: 100,
            blendMode: diffBlendMode,
            diffDataUrl: null,
          };
          continue;
        }

        const targetCanvas = loadedMap[frame.id];
        if (!targetCanvas) continue;

        const targetSmall = document.createElement('canvas');
        targetSmall.width = compareW;
        targetSmall.height = compareH;
        const tCtx = targetSmall.getContext('2d');
        if (!tCtx) continue;
        tCtx.drawImage(targetCanvas, 0, 0, compareW, compareH);
        const tImg = tCtx.getImageData(0, 0, compareW, compareH);

        const diffResult = computePixelDiffBuffer({
          refRgba: refData,
          targetRgba: tImg.data,
          width: compareW,
          height: compareH,
          blendMode: diffBlendMode,
          threshold: diffThreshold,
          gain: diffGain,
        });

        const diffOut = tCtx.createImageData(compareW, compareH);
        diffOut.data.set(diffResult.outputRgba);
        tCtx.putImageData(diffOut, 0, 0);

        nextDiffs[frame.id] = {
          changedPixelsCount: diffResult.changedPixelsCount,
          changedPixelsPercent: diffResult.changedPixelsPercent,
          meanRgbDistance: diffResult.meanRgbDistance,
          maxRgbDistance: diffResult.maxRgbDistance,
          psnrDb: diffResult.psnrDb,
          similarityPercent: diffResult.similarityPercent,
          blendMode: diffBlendMode,
          diffDataUrl: targetSmall.toDataURL('image/jpeg', 0.9),
        };
      }

      if (active) {
        setDiffMetricsById(nextDiffs);
      }
    };

    loadAllCanvases();

    return () => {
      active = false;
    };
  }, [activeFrames, referenceIndex, diffBlendMode, diffGain, diffThreshold]);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
    const normX = Number(x.toFixed(1));
    const normY = Number(y.toFixed(1));
    setFocusCoords({ x: normX, y: normY });

    const updatedSamples: Record<string, PixelSample> = {};
    for (const frame of activeFrames) {
      const sample = sampleCanvasAt(canvasesRef.current[frame.id], normX, normY);
      if (sample) {
        updatedSamples[frame.id] = sample;
      }
    }
    setPixelSamples((prev) => ({ ...prev, ...updatedSamples }));
  };

  if (activeFrames.length === 0) return null;

  const refFrame = activeFrames[referenceIndex] || activeFrames[0];
  const secondFrame =
    activeFrames[referenceIndex === 0 ? 1 : 0] || activeFrames[0];

  const refPixel = pixelSamples[refFrame.id] || {
    ...DEFAULT_PIXEL_SAMPLE,
    pixelX: Math.round(refFrame.width / 2),
    pixelY: Math.round(refFrame.height / 2),
  };
  const secondPixel = pixelSamples[secondFrame.id] || {
    r: 196,
    g: 98,
    b: 64,
    hex: '#C46240',
    luma: 116,
    pixelX: Math.round(secondFrame.width / 2),
    pixelY: Math.round(secondFrame.height / 2),
  };

  const firstTs = activeFrames[0].timestamp;
  const lastTs = activeFrames[activeFrames.length - 1].timestamp;
  const timeDelta = Math.abs(secondFrame.timestamp - refFrame.timestamp).toFixed(2);
  const totalTimeSpan = Math.abs(lastTs - firstTs).toFixed(2);
  const sharpnessDelta = (secondFrame.sharpnessScore - refFrame.sharpnessScore).toFixed(2);
  const rgbColorDistance = Math.hypot(
    secondPixel.r - refPixel.r,
    secondPixel.g - refPixel.g,
    secondPixel.b - refPixel.b
  ).toFixed(1);
  const lumaDelta = secondPixel.luma - refPixel.luma;
  const activeModeMeta =
    DIFF_BLEND_MODE_OPTIONS.find((m) => m.mode === diffBlendMode) ||
    DIFF_BLEND_MODE_OPTIONS[0];
  const secondFrameDiff = diffMetricsById[secondFrame.id];

  const gridColsClass =
    activeFrames.length <= 2
      ? 'grid-cols-1 lg:grid-cols-2'
      : activeFrames.length === 3
        ? 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3'
        : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4';

  const handleChangeSlotFrame = (slotIndex: number, newFrameId: string) => {
    if (slotIndex === 0 && onSelectFrameA) {
      onSelectFrameA(newFrameId);
    } else if (slotIndex === 1 && onSelectFrameB) {
      onSelectFrameB(newFrameId);
    }
    if (onUpdateCompareFrames) {
      const nextIds = activeFrames.map((f, idx) => (idx === slotIndex ? newFrameId : f.id));
      onUpdateCompareFrames(nextIds);
    }
  };

  const handleSwapOrCycleReference = () => {
    if (activeFrames.length === 2 && onSwapFrames) {
      onSwapFrames();
    } else {
      setReferenceIndex((prev) => (prev + 1) % activeFrames.length);
    }
  };

  // CSS mix-blend-mode for live composite overlay on Baseline Reference when Diff View is active
  const cssMixBlendClass =
    diffBlendMode === 'subtraction'
      ? 'mix-blend-difference'
      : diffBlendMode === 'exclusion'
        ? 'mix-blend-exclusion'
        : 'opacity-50';

  return (
    <div
      data-testid="compare-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="compare-modal-title"
      className="fixed inset-0 z-50 bg-[#141311]/95 backdrop-blur-xs flex flex-col justify-between p-2.5 sm:p-6 overflow-y-auto"
    >
      {/* Top Forensic Toolbar */}
      <div className="bg-[#22211E] border border-[#312F2B] rounded-md px-3.5 sm:px-5 py-3 sm:py-3.5 flex flex-wrap items-center justify-between gap-3 sm:gap-4 shrink-0">
        <div className="flex items-center gap-3">
          <Columns2 className="w-4 h-4 text-[#D97757]" />
          <div>
            <h2
              id="compare-modal-title"
              className="text-sm font-semibold text-[#ECEAE4] tracking-tight"
            >
              Side-by-Side Visual Forensic Comparison ({activeFrames.length} Selected Keyframes)
            </h2>
            <p className="text-xs font-mono text-[#A6A29A]">
              Baseline: Frame #{referenceIndex + 1} (TC {refFrame.formattedTime}) · Span {totalTimeSpan}s · Δt {timeDelta}s · Probe ({focusCoords.x}%, {focusCoords.y}%)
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

          {/* Diff View Mode Toggle Button (Pixel-Level Subtraction & Blending Modes) */}
          <button
            type="button"
            data-testid="compare-diff-overlay-btn"
            aria-pressed={isDiffViewActive}
            onClick={() => setIsDiffViewActive((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border transition-colors whitespace-nowrap cursor-pointer ${
              isDiffViewActive
                ? 'bg-[#D97757] border-[#D97757] text-[#141311] font-semibold shadow-[0_0_14px_rgba(217,119,87,0.3)]'
                : 'bg-[#1A1917] hover:bg-[#2C2A26] border-[#312F2B] text-[#ECEAE4]'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            <span>
              {isDiffViewActive
                ? `Diff View: ON (${activeModeMeta.label})`
                : 'Diff View (Pixel Subtraction & Blending)'}
            </span>
          </button>

          <button
            type="button"
            data-testid="compare-shared-elements-toggle-btn"
            aria-pressed={showSharedElementsOverlay}
            onClick={() => setShowSharedElementsOverlay((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border transition-colors whitespace-nowrap cursor-pointer ${
              showSharedElementsOverlay
                ? 'bg-[#2C2A26] border-[#D97757] text-[#ECEAE4] font-semibold'
                : 'bg-[#1A1917] border-[#312F2B] text-[#A6A29A]'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5 text-[#D97757]" />
            <span>
              Contact Sheet Shared Elements ({contactSheetAnalysis.sharedElements.length})
            </span>
          </button>

          {allFrames.length > activeFrames.length && onUpdateCompareFrames && (
            <button
              type="button"
              data-testid="compare-add-frame-slot-btn"
              onClick={() => {
                const usedIds = new Set(activeFrames.map((f) => f.id));
                const nextCandidate = allFrames.find((f) => !usedIds.has(f.id));
                if (nextCandidate) {
                  onUpdateCompareFrames([...activeFrames.map((f) => f.id), nextCandidate.id]);
                }
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-mono text-[#D97757] bg-[#141311] hover:bg-[#2C2A26] border border-[#D97757]/60 rounded transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Frame to Contact Sheet</span>
            </button>
          )}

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
            onClick={handleSwapOrCycleReference}
            data-testid="compare-swap-btn"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#ECEAE4] bg-[#1A1917] hover:bg-[#2C2A26] border border-[#312F2B] rounded transition-colors whitespace-nowrap"
          >
            <ArrowLeftRight className="w-3.5 h-3.5 text-[#D97757]" />
            <span>
              {activeFrames.length === 2 ? 'Swap A / B' : 'Cycle Reference Frame'}
            </span>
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

      {/* Contact Sheet Shared Visual Elements Bar */}
      {showSharedElementsOverlay && contactSheetAnalysis.sharedElements.length > 0 && (
        <div
          data-testid="compare-modal-shared-elements-bar"
          className="mt-3 bg-[#1A1917] border border-[#312F2B] rounded-md px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 shrink-0"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-mono font-bold text-[#D97757]">
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>CONTACT SHEET SHARED VISUAL ELEMENTS:</span>
            </span>
            <button
              type="button"
              onClick={() => setActiveSharedElementId(null)}
              className={`px-2 py-0.5 rounded text-[11px] font-mono border transition-colors cursor-pointer ${
                activeSharedElementId === null
                  ? 'bg-[#ECEAE4] border-[#ECEAE4] text-[#141311] font-semibold'
                  : 'bg-[#141311] border-[#312F2B] text-[#A6A29A] hover:text-[#ECEAE4]'
              }`}
            >
              All ({contactSheetAnalysis.sharedElements.length})
            </button>
            {contactSheetAnalysis.sharedElements.map((el, eIdx) => {
              const isFocused = activeSharedElementId === el.id;
              return (
                <button
                  key={el.id}
                  type="button"
                  data-testid={`compare-modal-shared-chip-${eIdx}`}
                  onClick={() =>
                    setActiveSharedElementId((prev) => (prev === el.id ? null : el.id))
                  }
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded text-[11px] font-mono border transition-colors cursor-pointer ${
                    isFocused
                      ? 'bg-[#2C2A26] border-[#D97757] text-[#ECEAE4] font-semibold'
                      : 'bg-[#141311] hover:bg-[#22211E] border-[#312F2B] text-[#ECEAE4]'
                  }`}
                >
                  <span
                    style={{ backgroundColor: el.highlightBox.color }}
                    className="w-2 h-2 rounded-full shrink-0"
                  />
                  <span className="truncate max-w-[190px]">{el.label}</span>
                  <span className="text-[#D97757] text-[10px]">
                    ({el.occurrenceCount}/{el.totalComparedFrames})
                  </span>
                </button>
              );
            })}
          </div>
          <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[11px] font-mono font-semibold">
            Consistency Score: {contactSheetAnalysis.multiShotConsistencyScore}%
          </span>
        </div>
      )}

      {/* Diff View Pixel Subtraction & Blending Controls Deck (Visible when Diff View is ON) */}
      {isDiffViewActive && (
        <div
          data-testid="compare-diff-controls-bar"
          className="mt-3 bg-[#1A1917] border border-[#D97757]/50 rounded-md px-4 py-3 flex flex-col xl:flex-row xl:items-center justify-between gap-3 shrink-0"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-[#D97757] mr-1">
              <Layers className="w-3.5 h-3.5" />
              <span>DIFF VIEW MODE:</span>
            </span>

            {DIFF_BLEND_MODE_OPTIONS.map((opt) => {
              const isSelected = diffBlendMode === opt.mode;
              return (
                <button
                  key={opt.mode}
                  type="button"
                  data-testid={`diff-blend-mode-${opt.mode}`}
                  aria-pressed={isSelected}
                  onClick={() => setDiffBlendMode(opt.mode)}
                  className={`px-2.5 py-1 rounded text-xs font-mono border transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#D97757] border-[#D97757] text-[#141311] font-semibold'
                      : 'bg-[#141311] hover:bg-[#22211E] border-[#312F2B] text-[#ECEAE4]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs font-mono">
            {/* Signal Amplification Gain */}
            <div className="inline-flex items-center gap-1.5 bg-[#141311] border border-[#312F2B] rounded px-2.5 py-1">
              <Sliders className="w-3 h-3 text-[#D97757]" />
              <label htmlFor="compare-diff-gain-select" className="text-[#A6A29A] text-[11px]">
                Subtraction Gain:
              </label>
              <select
                id="compare-diff-gain-select"
                data-testid="compare-diff-gain-select"
                value={diffGain}
                onChange={(e) => setDiffGain(Number(e.target.value) as 1 | 2 | 4)}
                className="bg-transparent text-[#ECEAE4] font-semibold focus:outline-none cursor-pointer"
              >
                <option value={1} className="bg-[#141311]">
                  1× Native
                </option>
                <option value={2} className="bg-[#141311]">
                  2× Boost
                </option>
                <option value={4} className="bg-[#141311]">
                  4× Forensic
                </option>
              </select>
            </div>

            {/* Delta Sensitivity Threshold */}
            <div className="inline-flex items-center gap-1.5 bg-[#141311] border border-[#312F2B] rounded px-2.5 py-1">
              <label htmlFor="compare-diff-threshold-select" className="text-[#A6A29A] text-[11px]">
                ΔRGB Threshold:
              </label>
              <select
                id="compare-diff-threshold-select"
                data-testid="compare-diff-threshold-select"
                value={diffThreshold}
                onChange={(e) => setDiffThreshold(Number(e.target.value) as 16 | 28 | 48)}
                className="bg-transparent text-[#ECEAE4] font-semibold focus:outline-none cursor-pointer"
              >
                <option value={16} className="bg-[#141311]">
                  ±16 (High Sensitivity)
                </option>
                <option value={28} className="bg-[#141311]">
                  ±28 (Balanced)
                </option>
                <option value={48} className="bg-[#141311]">
                  ±48 (Major Edits)
                </option>
              </select>
            </div>

            {/* Baseline CSS Composite Overlay Toggle */}
            <button
              type="button"
              data-testid="compare-baseline-composite-toggle"
              aria-pressed={showBaselineCompositeBlend}
              onClick={() => setShowBaselineCompositeBlend((prev) => !prev)}
              className={`px-2.5 py-1 rounded border text-[11px] transition-colors cursor-pointer ${
                showBaselineCompositeBlend
                  ? 'bg-[#D97757]/15 border-[#D97757]/50 text-[#D97757] font-semibold'
                  : 'bg-[#141311] border-[#312F2B] text-[#A6A29A]'
              }`}
            >
              {showBaselineCompositeBlend
                ? 'Baseline Pane: Live CSS Blend Stack'
                : 'Baseline Pane: Original Reference'}
            </button>

            {secondFrameDiff && (
              <span
                data-testid="compare-diff-summary-badge"
                className="px-2.5 py-1 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-[11px]"
              >
                Changed: {secondFrameDiff.changedPixelsPercent}% · PSNR: {secondFrameDiff.psnrDb} dB · Mean ΔRGB: {secondFrameDiff.meanRgbDistance}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Main Side-by-Side Synchronized Viewport for All Selected Keyframes */}
      <div className={`my-4 flex-1 grid ${gridColsClass} gap-4 min-h-[340px]`}>
        {activeFrames.map((frame, idx) => {
          const isReference = idx === referenceIndex;
          const slotLetter = String.fromCharCode(65 + idx); // A, B, C, D...
          const kb = (frame.sizeBytes / 1024).toFixed(1);
          const origW = frame.originalWidth || frame.width;
          const origH = frame.originalHeight || frame.height;
          const pixel = pixelSamples[frame.id] || {
            ...DEFAULT_PIXEL_SAMPLE,
            pixelX: Math.round(frame.width / 2),
            pixelY: Math.round(frame.height / 2),
          };
          const diffInfo = diffMetricsById[frame.id];
          const frameTimeDelta = frame.timestamp - refFrame.timestamp;
          const framePixelRgbDelta = Math.hypot(
            pixel.r - refPixel.r,
            pixel.g - refPixel.g,
            pixel.b - refPixel.b
          ).toFixed(1);
          const frameLumaDelta = pixel.luma - refPixel.luma;
          const displaySrc =
            isDiffViewActive && !isReference && diffInfo?.diffDataUrl
              ? diffInfo.diffDataUrl
              : frame.dataUrl;
          const paneSharedElements = contactSheetAnalysis.sharedElements.filter(
            (el) =>
              el.matchedFrameIds.includes(frame.id) &&
              (activeSharedElementId === null || el.id === activeSharedElementId)
          );

          return (
            <div
              key={`${frame.id}_${idx}`}
              data-testid={idx === 0 ? 'compare-pane-A' : idx === 1 ? 'compare-pane-B' : `compare-pane-${slotLetter}`}
              className={`bg-[#22211E] border rounded-md flex flex-col justify-between overflow-hidden transition-colors ${
                isReference ? 'border-[#D97757]' : 'border-[#312F2B]'
              }`}
            >
              {/* Frame Header with Reference Badge & Diff Summary */}
              <div className="px-4 py-2.5 border-b border-[#312F2B] flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[#D97757] font-semibold">
                    FRAME {slotLetter} ·{' '}
                    {isReference
                      ? isDiffViewActive && showBaselineCompositeBlend
                        ? `COMPOSITE BLEND (A ⊕ B)`
                        : 'REFERENCE'
                      : isDiffViewActive
                        ? `DIFF: ${activeModeMeta.shortFormula}`
                        : `Δt ${frameTimeDelta >= 0 ? `+${frameTimeDelta.toFixed(1)}s` : `${frameTimeDelta.toFixed(1)}s`}`}
                  </span>
                  {allFrames.length >= 2 && (onUpdateCompareFrames || onSelectFrameA || onSelectFrameB) && (
                    <select
                      aria-label={`Select keyframe for Frame ${slotLetter}`}
                      value={frame.id}
                      onChange={(e) => handleChangeSlotFrame(idx, e.target.value)}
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

                <div className="flex items-center gap-2">
                  {!isReference && diffInfo && (
                    <span
                      data-testid={`compare-pane-diff-badge-${slotLetter}`}
                      title="Percentage of pixels with significant visual change from Reference frame"
                      className="px-2 py-0.5 rounded bg-[#141311] border border-[#3E3B36] text-[#D97757] text-[11px] font-mono"
                    >
                      Diff {diffInfo.changedPixelsPercent}% · PSNR {diffInfo.psnrDb}dB
                    </span>
                  )}
                  {!isReference ? (
                    <button
                      type="button"
                      onClick={() => setReferenceIndex(idx)}
                      className="px-2 py-0.5 rounded bg-[#1A1917] hover:bg-[#2C2A26] border border-[#312F2B] text-[11px] text-[#A6A29A] hover:text-[#ECEAE4] transition-colors"
                    >
                      Set Baseline
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#D97757]/15 border border-[#D97757]/40 text-[#D97757] text-[11px]">
                      <CheckCircle2 className="w-3 h-3" />
                      <span>Baseline</span>
                    </span>
                  )}
                  <span className="text-[#ECEAE4]">
                    TC {frame.formattedTime} · {origW}×{origH} · {kb} KB
                  </span>
                </div>
              </div>

              {/* Synchronized Image Viewport */}
              <div
                onMouseMove={handleMouseMove}
                className="relative flex-1 bg-black overflow-hidden flex items-center justify-center cursor-crosshair min-h-[240px]"
              >
                <div
                  style={{
                    transform: `scale(${zoomLevel})`,
                    transformOrigin: `${focusCoords.x}% ${focusCoords.y}%`,
                  }}
                  className="relative inline-flex items-center justify-center transition-transform duration-75 select-none pointer-events-none"
                >
                  <img
                    src={displaySrc}
                    data-testid={`compare-frame-img-${slotLetter}`}
                    alt={`Frame ${slotLetter} at ${frame.formattedTime}`}
                    referrerPolicy="no-referrer"
                    className="max-h-[48vh] w-auto object-contain block"
                  />

                  {/* When Diff View & Live CSS Blend Stack are active on the Reference Pane, superimpose Target Frame with CSS mix-blend-difference/exclusion */}
                  {isReference &&
                    isDiffViewActive &&
                    showBaselineCompositeBlend &&
                    secondFrame &&
                    secondFrame.id !== frame.id && (
                      <img
                        src={secondFrame.dataUrl}
                        data-testid="compare-css-blend-overlay-img"
                        alt={`CSS blend overlay of Frame at ${secondFrame.formattedTime}`}
                        referrerPolicy="no-referrer"
                        className={`absolute inset-0 w-full h-full object-contain ${cssMixBlendClass}`}
                      />
                    )}

                  {/* Shared Visual Elements Contact Sheet Highlight Overlays */}
                  {showSharedElementsOverlay &&
                    paneSharedElements.map((el) => (
                      <div
                        key={el.id}
                        style={{
                          left: `${el.highlightBox.x * 100}%`,
                          top: `${el.highlightBox.y * 100}%`,
                          width: `${el.highlightBox.width * 100}%`,
                          height: `${el.highlightBox.height * 100}%`,
                          borderColor: el.highlightBox.color,
                          backgroundColor: `${el.highlightBox.color}18`,
                        }}
                        className="absolute border border-dashed pointer-events-none flex items-start justify-start p-0.5"
                      >
                        <span
                          style={{ backgroundColor: el.highlightBox.color }}
                          className="px-1 py-0.2 rounded-xs text-[8px] font-mono font-bold text-[#141311] truncate max-w-full"
                        >
                          {el.category}
                        </span>
                      </div>
                    ))}
                </div>

                {/* Floating Diff Mode Formula Pill inside Target Panes when Diff View is active */}
                {isDiffViewActive && !isReference && (
                  <div
                    data-testid={`compare-diff-mode-indicator-${slotLetter}`}
                    className="absolute top-2.5 left-2.5 z-10 pointer-events-none px-2.5 py-1 rounded bg-[#141311]/90 border border-[#D97757]/60 text-[11px] font-mono text-[#ECEAE4] flex items-center gap-1.5 shadow-lg"
                  >
                    <Sparkles className="w-3 h-3 text-[#D97757]" />
                    <span>
                      {activeModeMeta.label} · {diffGain}× Gain · Thr ±{diffThreshold}
                    </span>
                  </div>
                )}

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

              {/* Per-Pane Pixel Telemetry & Delta Footer */}
              <div className="px-4 py-2.5 bg-[#1A1917] border-t border-[#312F2B] flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-[#A6A29A]">
                <div className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    style={{ backgroundColor: pixel.hex }}
                    className="w-3.5 h-3.5 rounded-xs border border-white/25 inline-block shrink-0"
                  />
                  <span className="text-[#ECEAE4]">
                    XY({pixel.pixelX}, {pixel.pixelY}) · {pixel.hex} · RGB({pixel.r}, {pixel.g}, {pixel.b}) · Luma {pixel.luma}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {!isReference && (
                    <span className="text-[#D97757]">
                      |A−B| RGB({Math.abs(pixel.r - refPixel.r)}, {Math.abs(pixel.g - refPixel.g)}, {Math.abs(pixel.b - refPixel.b)}) · ΔRGB {framePixelRgbDelta} · ΔLuma {frameLumaDelta >= 0 ? `+${frameLumaDelta}` : frameLumaDelta}
                    </span>
                  )}
                  <span>
                    Edge: <strong className="text-[#ECEAE4]">{frame.sharpnessScore}</strong>
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Bottom Forensic Delta Bar */}
      <div
        data-testid="compare-forensic-delta-bar"
        className="bg-[#22211E] border border-[#312F2B] rounded-md px-3.5 sm:px-5 py-2.5 sm:py-3 flex flex-wrap items-center justify-between gap-3 sm:gap-4 text-xs font-mono text-[#A6A29A] shrink-0"
      >
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 text-[#ECEAE4] font-semibold">
            <Crosshair className="w-3.5 h-3.5 text-[#D97757]" />
            <span>PIXEL FORENSIC DELTA ({activeFrames.length} FRAMES)</span>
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
          {secondFrameDiff && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-[#D97757]">
                Pixel Similarity: <strong>{secondFrameDiff.similarityPercent}%</strong>
              </span>
            </>
          )}
        </div>
        <div className="flex items-center gap-2 text-[#A6A29A]">
          {zoomLevel > 1 ? (
            <span className="inline-flex items-center gap-1 text-[#D97757]">
              <ZoomIn className="w-3.5 h-3.5" />
              Hover any frame to pan synchronized {zoomLevel}x pixel probe across all {activeFrames.length} frames
            </span>
          ) : (
            <span className="inline-flex items-center gap-1">
              <ZoomOut className="w-3.5 h-3.5" />
              Select 2x or 4x Zoom or Diff View above for pixel-level subtraction and blending inspection
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
