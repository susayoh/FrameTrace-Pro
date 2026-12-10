import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  X,
  Square,
  Highlighter,
  Trash2,
  Check,
  Plus,
  RotateCcw,
  Tag,
  Crosshair,
} from 'lucide-react';
import {
  ExtractedFrame,
  FrameAnnotationColor,
  FrameAnnotationToolMode,
  FrameRegionAnnotation,
} from '../types/frametrace';
import {
  createFrameRegionAnnotation,
  formatRegionAnnotationSummary,
  normalizeDrawnAnnotationRect,
} from '../utils/frameMath';

interface FrameAnnotationModalProps {
  frame: ExtractedFrame;
  frameIndex: number;
  onClose: () => void;
  onSaveAnnotations: (frameId: string, annotations: FrameRegionAnnotation[]) => void;
}

const FORENSIC_COLOR_SWATCHES: Array<{
  color: FrameAnnotationColor;
  name: string;
}> = [
  { color: '#EF4444', name: 'Crimson Evidence' },
  { color: '#F59E0B', name: 'Amber Anomaly' },
  { color: '#10B981', name: 'Emerald Verified' },
  { color: '#3B82F6', name: 'Cobalt Reference' },
];

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) || 239;
  const g = parseInt(clean.slice(2, 4), 16) || 68;
  const b = parseInt(clean.slice(4, 6), 16) || 68;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export const FrameAnnotationModal: React.FC<FrameAnnotationModalProps> = ({
  frame,
  frameIndex,
  onClose,
  onSaveAnnotations,
}) => {
  const [annotations, setAnnotations] = useState<FrameRegionAnnotation[]>(() =>
    Array.isArray(frame.annotations) ? [...frame.annotations] : []
  );
  const [activeTool, setActiveTool] = useState<FrameAnnotationToolMode>('bbox');
  const [activeColor, setActiveColor] = useState<FrameAnnotationColor>('#EF4444');
  const [pendingLabel, setPendingLabel] = useState<string>('');
  const [selectedAnnotationId, setSelectedAnnotationId] = useState<string | null>(null);

  // Pointer drag state in canvas pixel space
  const [isDrawing, setIsDrawing] = useState<boolean>(false);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [dragCurrent, setDragCurrent] = useState<{ x: number; y: number } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const canvasWidth = frame.width || 1146;
  const canvasHeight = frame.height || 480;

  // Render all saved annotations + active drag preview onto the HTML5 <canvas>
  const renderCanvasAnnotations = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const drawRegion = (
      region: {
        tool: FrameAnnotationToolMode;
        x: number;
        y: number;
        width: number;
        height: number;
        color: FrameAnnotationColor;
        label: string;
      },
      indexNum: number,
      isSelected: boolean,
      isPreview = false
    ) => {
      const rx = region.x * w;
      const ry = region.y * h;
      const rw = region.width * w;
      const rh = region.height * h;

      ctx.save();

      if (region.tool === 'highlight') {
        // Translucent forensic highlight region
        ctx.fillStyle = hexToRgba(region.color, isSelected ? 0.36 : 0.26);
        ctx.fillRect(rx, ry, rw, rh);

        ctx.strokeStyle = region.color;
        ctx.lineWidth = isSelected ? 2.5 : 1.75;
        ctx.setLineDash([6, 4]);
        ctx.strokeRect(rx, ry, rw, rh);
      } else {
        // High-contrast forensic bounding box
        ctx.fillStyle = hexToRgba(region.color, isSelected ? 0.14 : 0.07);
        ctx.fillRect(rx, ry, rw, rh);

        ctx.strokeStyle = region.color;
        ctx.lineWidth = isSelected ? 3 : 2.25;
        ctx.setLineDash(isPreview ? [5, 3] : []);
        ctx.strokeRect(rx, ry, rw, rh);

        // Corner reticle accents
        const cornerLen = Math.min(14, rw * 0.22, rh * 0.22);
        ctx.lineWidth = 3.25;
        ctx.setLineDash([]);
        ctx.beginPath();
        // Top-left
        ctx.moveTo(rx, ry + cornerLen);
        ctx.lineTo(rx, ry);
        ctx.lineTo(rx + cornerLen, ry);
        // Top-right
        ctx.moveTo(rx + rw - cornerLen, ry);
        ctx.lineTo(rx + rw, ry);
        ctx.lineTo(rx + rw, ry + cornerLen);
        // Bottom-left
        ctx.moveTo(rx, ry + rh - cornerLen);
        ctx.lineTo(rx, ry + rh);
        ctx.lineTo(rx + cornerLen, ry + rh);
        // Bottom-right
        ctx.moveTo(rx + rw - cornerLen, ry + rh);
        ctx.lineTo(rx + rw, ry + rh);
        ctx.lineTo(rx + rw, ry + rh - cornerLen);
        ctx.stroke();
      }

      // Draw forensic badge label tag at top-left of region
      const tagText = `#${indexNum} ${region.tool === 'highlight' ? 'HIGHLIGHT' : 'BBOX'}: ${
        region.label || 'Forensic ROI'
      }`;
      ctx.font = 'bold 12px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
      const textMetrics = ctx.measureText(tagText);
      const tagW = Math.min(w - rx, textMetrics.width + 14);
      const tagH = 20;
      const tagY = ry >= tagH + 2 ? ry - tagH : ry;

      ctx.fillStyle = region.color;
      ctx.fillRect(rx, tagY, tagW, tagH);

      ctx.fillStyle = '#141311';
      ctx.textBaseline = 'middle';
      ctx.fillText(tagText, rx + 6, tagY + tagH / 2, tagW - 10);

      ctx.restore();
    };

    annotations.forEach((ann, idx) => {
      drawRegion(ann, idx + 1, ann.id === selectedAnnotationId, false);
    });

    if (isDrawing && dragStart && dragCurrent) {
      const norm = normalizeDrawnAnnotationRect({
        startX: dragStart.x,
        startY: dragStart.y,
        endX: dragCurrent.x,
        endY: dragCurrent.y,
        viewportWidth: w,
        viewportHeight: h,
      });
      drawRegion(
        {
          tool: activeTool,
          ...norm,
          color: activeColor,
          label:
            pendingLabel.trim() ||
            (activeTool === 'highlight'
              ? `Highlight Region #${annotations.length + 1}`
              : `Bounding Box #${annotations.length + 1}`),
        },
        annotations.length + 1,
        true,
        true
      );
    }
  }, [
    annotations,
    selectedAnnotationId,
    isDrawing,
    dragStart,
    dragCurrent,
    activeTool,
    activeColor,
    pendingLabel,
  ]);

  useEffect(() => {
    renderCanvasAnnotations();
  }, [renderCanvasAnnotations]);

  const getCanvasPointFromClientEvent = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 };
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: Math.max(0, Math.min(canvas.width, (clientX - rect.left) * scaleX)),
      y: Math.max(0, Math.min(canvas.height, (clientY - rect.top) * scaleY)),
    };
  };

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const pt = getCanvasPointFromClientEvent(e.clientX, e.clientY);
    setIsDrawing(true);
    setDragStart(pt);
    setDragCurrent(pt);
  };

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const pt = getCanvasPointFromClientEvent(e.clientX, e.clientY);
    setDragCurrent(pt);
  };

  const commitDragRegion = (endPoint?: { x: number; y: number }) => {
    if (!isDrawing || !dragStart) {
      setIsDrawing(false);
      return;
    }
    const finalEnd = endPoint || dragCurrent || dragStart;
    const canvas = canvasRef.current;
    const vw = canvas ? canvas.width : canvasWidth;
    const vh = canvas ? canvas.height : canvasHeight;

    // If user barely clicked without dragging, create a sensible default region around the click point
    const dist = Math.hypot(finalEnd.x - dragStart.x, finalEnd.y - dragStart.y);
    const norm =
      dist < 10
        ? normalizeDrawnAnnotationRect({
            startX: Math.max(0, dragStart.x - vw * 0.12),
            startY: Math.max(0, dragStart.y - vh * 0.12),
            endX: Math.min(vw, dragStart.x + vw * 0.12),
            endY: Math.min(vh, dragStart.y + vh * 0.12),
            viewportWidth: vw,
            viewportHeight: vh,
          })
        : normalizeDrawnAnnotationRect({
            startX: dragStart.x,
            startY: dragStart.y,
            endX: finalEnd.x,
            endY: finalEnd.y,
            viewportWidth: vw,
            viewportHeight: vh,
          });

    const defaultLabel =
      pendingLabel.trim() ||
      (activeTool === 'highlight'
        ? `Highlight Evidence #${annotations.length + 1}`
        : `Forensic ROI #${annotations.length + 1}`);

    const created = createFrameRegionAnnotation({
      tool: activeTool,
      x: norm.x,
      y: norm.y,
      width: norm.width,
      height: norm.height,
      color: activeColor,
      label: defaultLabel,
    });

    setAnnotations((prev) => [...prev, created]);
    setSelectedAnnotationId(created.id);
    setPendingLabel('');
    setIsDrawing(false);
    setDragStart(null);
    setDragCurrent(null);
  };

  const handleAddPresetRegion = (preset: 'subject_bbox' | 'watermark_highlight') => {
    const isHighlight = preset === 'watermark_highlight';
    const created = createFrameRegionAnnotation({
      tool: isHighlight ? 'highlight' : 'bbox',
      x: isHighlight ? 0.58 : 0.24,
      y: isHighlight ? 0.74 : 0.16,
      width: isHighlight ? 0.36 : 0.48,
      height: isHighlight ? 0.18 : 0.62,
      color: isHighlight ? '#F59E0B' : activeColor,
      label:
        pendingLabel.trim() ||
        (isHighlight ? 'Watermark / Lower-Third Region' : 'Primary Subject Bounding Box'),
    });
    setAnnotations((prev) => [...prev, created]);
    setSelectedAnnotationId(created.id);
    setPendingLabel('');
  };

  const handleUpdateAnnotationLabel = (id: string, nextLabel: string) => {
    setAnnotations((prev) =>
      prev.map((a) => (a.id === id ? { ...a, label: nextLabel } : a))
    );
  };

  const handleDeleteAnnotation = (id: string) => {
    setAnnotations((prev) => prev.filter((a) => a.id !== id));
    if (selectedAnnotationId === id) {
      setSelectedAnnotationId(null);
    }
  };

  const handleSaveAndClose = () => {
    onSaveAnnotations(frame.id, annotations);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Canvas Forensic Annotation Tool for Keyframe #${frameIndex + 1}`}
      data-testid="frame-annotation-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-xs"
    >
      <div className="w-full max-w-5xl bg-[#1A1917] border border-[#312F2B] rounded-lg shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Modal Header */}
        <div className="px-3.5 sm:px-5 py-3 sm:py-3.5 bg-[#22211E] border-b border-[#312F2B] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Crosshair className="w-4 h-4 text-[#D97757] shrink-0" />
            <div>
              <h2 className="text-sm font-serif-editorial font-semibold text-[#ECEAE4]">
                Canvas Forensic Annotation Tool — Keyframe #{String(frameIndex + 1).padStart(2, '0')} (TC{' '}
                {frame.formattedTime})
              </h2>
              <p className="text-[11px] font-mono text-[#A6A29A]">
                Click and drag on the canvas to draw bounding boxes or highlight regions. Saved
                regions persist in session metadata, auto-save, CSV/JSON metadata exports, and
                Markdown dossiers.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span
              data-testid="annotation-modal-count-badge"
              className="px-2.5 py-1 rounded bg-[#141311] border border-[#312F2B] text-xs font-mono text-[#D97757]"
            >
              {annotations.length} Region{annotations.length === 1 ? '' : 's'}
            </span>
            <button
              type="button"
              onClick={onClose}
              data-testid="close-frame-annotation-modal-btn"
              aria-label="Close Canvas Annotation Modal"
              className="p-1.5 rounded-md text-[#A6A29A] hover:text-[#ECEAE4] hover:bg-[#2C2A26] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Drawing Toolbar: Tool Mode (Bounding Box / Highlight Region), Color Swatches, Default Label Input & Presets */}
        <div className="px-3.5 sm:px-5 py-2.5 sm:py-3 bg-[#141311] border-b border-[#312F2B] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {/* Tool Mode Switcher */}
            <div className="inline-flex items-center p-0.5 rounded-md bg-[#1A1917] border border-[#312F2B]">
              <button
                type="button"
                data-testid="annotation-tool-bbox-btn"
                aria-pressed={activeTool === 'bbox'}
                onClick={() => setActiveTool('bbox')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium transition-colors cursor-pointer ${
                  activeTool === 'bbox'
                    ? 'bg-[#D97757] text-[#141311] font-semibold'
                    : 'text-[#A6A29A] hover:text-[#ECEAE4]'
                }`}
              >
                <Square className="w-3.5 h-3.5" />
                <span>Bounding Box</span>
              </button>
              <button
                type="button"
                data-testid="annotation-tool-highlight-btn"
                aria-pressed={activeTool === 'highlight'}
                onClick={() => setActiveTool('highlight')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium transition-colors cursor-pointer ${
                  activeTool === 'highlight'
                    ? 'bg-[#D97757] text-[#141311] font-semibold'
                    : 'text-[#A6A29A] hover:text-[#ECEAE4]'
                }`}
              >
                <Highlighter className="w-3.5 h-3.5" />
                <span>Highlight Region</span>
              </button>
            </div>

            {/* Color Swatches */}
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#1A1917] border border-[#312F2B]">
              <span className="text-[11px] font-mono text-[#A6A29A]">Color:</span>
              {FORENSIC_COLOR_SWATCHES.map((swatch) => {
                const isSelected = activeColor === swatch.color;
                return (
                  <button
                    key={swatch.color}
                    type="button"
                    data-testid={`annotation-color-swatch-${swatch.color.replace('#', '')}`}
                    onClick={() => setActiveColor(swatch.color)}
                    title={swatch.name}
                    aria-label={swatch.name}
                    style={{ backgroundColor: swatch.color }}
                    className={`w-4 h-4 rounded-full transition-transform cursor-pointer ${
                      isSelected ? 'ring-2 ring-white scale-115' : 'opacity-75 hover:opacity-100'
                    }`}
                  />
                );
              })}
            </div>

            {/* Next Region Label Input */}
            <div className="relative flex items-center min-w-[200px]">
              <Tag className="w-3.5 h-3.5 text-[#D97757] absolute left-2.5 pointer-events-none" />
              <input
                type="text"
                data-testid="annotation-next-label-input"
                value={pendingLabel}
                onChange={(e) => setPendingLabel(e.target.value)}
                placeholder="Region label (e.g., Mask Detail, Splice Artifact)..."
                className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-[#1A1917] border border-[#312F2B] focus:border-[#D97757] rounded-md text-[#ECEAE4] placeholder:text-[#6E6A63] focus:outline-none"
              />
            </div>
          </div>

          {/* Quick 1-Click Forensic ROI Presets & Clear All */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              data-testid="annotation-add-preset-bbox-btn"
              onClick={() => handleAddPresetRegion('subject_bbox')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#1A1917] hover:bg-[#2C2A26] border border-[#312F2B] hover:border-[#D97757]/60 text-xs font-mono text-[#ECEAE4] transition-colors cursor-pointer"
            >
              <Plus className="w-3 h-3 text-[#D97757]" />
              <span>Add Subject BBox</span>
            </button>
            <button
              type="button"
              data-testid="annotation-add-preset-highlight-btn"
              onClick={() => handleAddPresetRegion('watermark_highlight')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#1A1917] hover:bg-[#2C2A26] border border-[#312F2B] hover:border-[#D97757]/60 text-xs font-mono text-[#ECEAE4] transition-colors cursor-pointer"
            >
              <Highlighter className="w-3 h-3 text-amber-400" />
              <span>Highlight Watermark</span>
            </button>
            {annotations.length > 0 && (
              <button
                type="button"
                data-testid="annotation-clear-all-btn"
                onClick={() => {
                  setAnnotations([]);
                  setSelectedAnnotationId(null);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#1A1917] hover:bg-rose-950/35 border border-[#312F2B] hover:border-rose-500/40 text-xs font-mono text-[#A6A29A] hover:text-rose-300 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Clear All</span>
              </button>
            )}
          </div>
        </div>

        {/* Main Workspace: Interactive Canvas Viewport (Left) + Forensic Annotations Ledger (Right) */}
        <div className="p-4 sm:p-5 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 gap-4 items-start flex-1">
          {/* Interactive HTML5 Canvas Stage */}
          <div className="lg:col-span-8 space-y-2">
            <div
              ref={stageRef}
              className="relative w-full aspect-video rounded-md overflow-hidden bg-black border border-[#312F2B] select-none shadow-inner"
            >
              <img
                src={frame.dataUrl}
                alt={`Keyframe #${frameIndex + 1} at ${frame.formattedTime}`}
                referrerPolicy="no-referrer"
                draggable={false}
                className="absolute inset-0 w-full h-full object-fill pointer-events-none"
              />
              <canvas
                ref={canvasRef}
                width={canvasWidth}
                height={canvasHeight}
                data-testid="frame-annotation-canvas"
                onMouseDown={handleCanvasMouseDown}
                onMouseMove={handleCanvasMouseMove}
                onMouseUp={(e) => {
                  const pt = getCanvasPointFromClientEvent(e.clientX, e.clientY);
                  commitDragRegion(pt);
                }}
                onMouseLeave={() => {
                  if (isDrawing) {
                    commitDragRegion();
                  }
                }}
                className="absolute inset-0 w-full h-full cursor-crosshair"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[#A6A29A]">
              <span>
                Canvas Resolution: <strong className="text-[#ECEAE4]">{canvasWidth}×{canvasHeight} px</strong> · Mode:{' '}
                <strong className="text-[#D97757]">
                  {activeTool === 'highlight' ? 'Translucent Highlight Region' : 'Forensic Bounding Box'}
                </strong>
              </span>
              <span>Tip: Click &amp; drag across any visual clue on the canvas to mark a region.</span>
            </div>
          </div>

          {/* Saved Forensic Regions Ledger */}
          <div className="lg:col-span-4 bg-[#141311] border border-[#312F2B] rounded-md p-3.5 space-y-3 max-h-[380px] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#2A2824] pb-2">
              <span className="text-xs font-semibold text-[#ECEAE4]">
                Annotated Forensic Regions ({annotations.length})
              </span>
              <span className="text-[10px] font-mono text-[#A6A29A]">SESSION METADATA</span>
            </div>

            {annotations.length === 0 ? (
              <div
                data-testid="annotation-empty-ledger"
                className="py-8 text-center space-y-1.5 text-xs text-[#A6A29A]"
              >
                <p className="font-medium text-[#ECEAE4]">No Visual Regions Marked Yet</p>
                <p className="text-[11px] font-mono">
                  Drag on the frame canvas or use <strong className="text-[#ECEAE4]">Add Subject BBox</strong> /{' '}
                  <strong className="text-[#ECEAE4]">Highlight Watermark</strong> above.
                </p>
              </div>
            ) : (
              <div className="space-y-2" data-testid="annotation-regions-list">
                {annotations.map((ann, idx) => {
                  const isSelected = ann.id === selectedAnnotationId;
                  return (
                    <div
                      key={ann.id}
                      data-testid={`annotation-region-item-${idx}`}
                      onClick={() => setSelectedAnnotationId(ann.id)}
                      className={`p-2.5 rounded border transition-colors cursor-pointer space-y-1.5 ${
                        isSelected
                          ? 'bg-[#22211E] border-[#D97757]'
                          : 'bg-[#1A1917] border-[#2A2824] hover:border-[#3E3B36]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: ann.color }}
                          />
                          <span className="text-[11px] font-mono font-semibold text-[#ECEAE4] truncate">
                            #{idx + 1} · {ann.tool === 'highlight' ? 'Highlight' : 'Bounding Box'}
                          </span>
                        </div>
                        <button
                          type="button"
                          data-testid={`delete-annotation-region-btn-${idx}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteAnnotation(ann.id);
                          }}
                          aria-label={`Delete annotation region ${idx + 1}`}
                          className="p-1 text-[#A6A29A] hover:text-rose-400 rounded transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <input
                        type="text"
                        data-testid={`annotation-region-label-input-${idx}`}
                        value={ann.label}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => handleUpdateAnnotationLabel(ann.id, e.target.value)}
                        className="w-full px-2 py-1 text-xs bg-[#141311] border border-[#312F2B] focus:border-[#D97757] rounded text-[#ECEAE4] focus:outline-none"
                      />

                      <div className="text-[10px] font-mono text-[#A6A29A] truncate">
                        {formatRegionAnnotationSummary(ann, canvasWidth, canvasHeight)}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-3.5 sm:px-5 py-2.5 sm:py-3 bg-[#22211E] border-t border-[#312F2B] flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-mono text-[#A6A29A]">
            Keyframe TC {frame.formattedTime} · {annotations.length} visual region
            {annotations.length === 1 ? '' : 's'} ready for session metadata
          </span>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-md bg-[#1A1917] hover:bg-[#2C2A26] border border-[#312F2B] text-xs font-medium text-[#A6A29A] hover:text-[#ECEAE4] transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              data-testid="save-frame-annotations-btn"
              onClick={handleSaveAndClose}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-[#D97757] hover:bg-[#E28769] text-xs font-semibold text-[#141311] transition-colors cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Save Annotations to Session ({annotations.length})</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
