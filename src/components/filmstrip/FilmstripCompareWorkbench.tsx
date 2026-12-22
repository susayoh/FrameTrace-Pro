/**
 * src/components/filmstrip/FilmstripCompareWorkbench.tsx
 * Multi-Frame Forensic Contact Sheet Grid and Draggable A/B Diff Slider workbench
 * extracted from Filmstrip.tsx.
 */
import React from 'react';
import {
  ArrowLeftRight,
  LayoutGrid,
  Maximize2,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  ExtractedFrame,
  ReferenceFramePixelSimilarityResult,
} from '../../types/frametrace';
import {
  computeDiffSliderClipGeometry,
  computeMultiFrameContactSheetAnalysis,
} from '../../utils/frameMath';
import { getContactSheetGridClass, swapCompareFrameOrder } from '../../utils/filmstripHelpers';

type ContactSheetAnalysis = ReturnType<typeof computeMultiFrameContactSheetAnalysis>;

export interface FilmstripCompareWorkbenchProps {
  frames: ExtractedFrame[];
  comparedFrames: ExtractedFrame[];
  compareFrameA: ExtractedFrame | null;
  compareFrameB: ExtractedFrame | null;
  compareViewMode: 'diff_slider' | 'contact_sheet';
  onChangeCompareViewMode: (mode: 'diff_slider' | 'contact_sheet') => void;
  setCompareFrameIds: React.Dispatch<React.SetStateAction<string[]>>;
  onToggleCompareFrame: (frameId: string) => void;
  onCloseCompare: () => void;
  onOpenCompareModal: () => void;
  contactSheetAnalysis: ContactSheetAnalysis;
  referenceSimilarityById: Record<string, ReferenceFramePixelSimilarityResult>;
  showSharedElementBoxes: boolean;
  onToggleSharedElementBoxes: () => void;
  activeSharedElementFilterId: string | null;
  onChangeActiveSharedElementFilterId: React.Dispatch<React.SetStateAction<string | null>>;
  diffSliderPercent: number;
  onChangeDiffSliderPercent: (val: number) => void;
  diffOverlayBlendMode: 'split' | 'difference';
  onChangeDiffOverlayBlendMode: (mode: 'split' | 'difference') => void;
  isDraggingDiffSlider: boolean;
  onChangeIsDraggingDiffSlider: (val: boolean) => void;
  diffStageRef: React.RefObject<HTMLDivElement | null>;
  onUpdateDiffSliderFromClientX: (clientX: number) => void;
}

export function FilmstripCompareWorkbench({
  frames,
  comparedFrames,
  compareFrameA,
  compareFrameB,
  compareViewMode,
  onChangeCompareViewMode,
  setCompareFrameIds,
  onToggleCompareFrame,
  onCloseCompare,
  onOpenCompareModal,
  contactSheetAnalysis,
  referenceSimilarityById,
  showSharedElementBoxes,
  onToggleSharedElementBoxes,
  activeSharedElementFilterId,
  onChangeActiveSharedElementFilterId,
  diffSliderPercent,
  onChangeDiffSliderPercent,
  diffOverlayBlendMode,
  onChangeDiffOverlayBlendMode,
  isDraggingDiffSlider,
  onChangeIsDraggingDiffSlider,
  diffStageRef,
  onUpdateDiffSliderFromClientX,
}: FilmstripCompareWorkbenchProps) {
  return (
    <div
      role="region"
      aria-label="Filmstrip Compare Mode — Multi-Frame Contact Sheet & Two-Keyframe Draggable Diff Slider"
      data-testid="compare-mode-banner"
      className="px-4 sm:px-5 py-4 bg-[#181715] border-b border-[#D97757]/50 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2 text-[#ECEAE4]">
          <SlidersHorizontal className="w-4 h-4 text-[#D97757] shrink-0" />
          <div>
            <span className="font-semibold text-[#ECEAE4]">
              Compare Mode — Multi-Frame Forensic Contact Sheet &amp; A/B Draggable &apos;Diff&apos; Slider ({comparedFrames.length} Frames Selected)
            </span>
            <p className="text-[11px] text-[#A6A29A]">
              Select 2, 3, 4, or all keyframes below to build a grid-based Contact Sheet that
              highlights shared visual elements across multiple segments simultaneously, or use
              the A/B Diff Slider to inspect pairwise splices.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-0.5 rounded-md bg-[#141311] border border-[#312F2B]">
            <button
              type="button"
              data-testid="compare-mode-contact-sheet-tab"
              aria-pressed={compareViewMode === 'contact_sheet'}
              onClick={() => onChangeCompareViewMode('contact_sheet')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-mono transition-colors cursor-pointer ${
                compareViewMode === 'contact_sheet'
                  ? 'bg-[#D97757] text-[#141311] font-semibold'
                  : 'text-[#A6A29A] hover:text-[#ECEAE4]'
              }`}
            >
              <LayoutGrid className="w-3 h-3" />
              <span>Contact Sheet Grid ({comparedFrames.length})</span>
            </button>
            <button
              type="button"
              data-testid="compare-mode-diff-slider-tab"
              aria-pressed={compareViewMode === 'diff_slider'}
              onClick={() => onChangeCompareViewMode('diff_slider')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-mono transition-colors cursor-pointer ${
                compareViewMode === 'diff_slider'
                  ? 'bg-[#D97757] text-[#141311] font-semibold'
                  : 'text-[#A6A29A] hover:text-[#ECEAE4]'
              }`}
            >
              <SlidersHorizontal className="w-3 h-3" />
              <span>A/B Diff Slider</span>
            </button>
          </div>

          {frames.length >= 2 && (
            <button
              type="button"
              data-testid="compare-select-all-frames-btn"
              onClick={() => {
                setCompareFrameIds(frames.map((f) => f.id));
                onChangeCompareViewMode('contact_sheet');
              }}
              className="px-2.5 py-1 rounded bg-[#141311] hover:bg-[#2C2A26] border border-[#D97757]/60 text-xs font-mono text-[#D97757] hover:text-[#E28769] transition-colors cursor-pointer"
            >
              Compare All {frames.length} Frames
            </button>
          )}

          {frames.length >= 2 && (
            <button
              type="button"
              data-testid="quick-compare-first-two-btn"
              onClick={() => setCompareFrameIds([frames[0].id, frames[1].id])}
              className="px-2.5 py-1 rounded bg-[#141311] hover:bg-[#2C2A26] border border-[#312F2B] text-xs font-mono text-[#ECEAE4] transition-colors cursor-pointer"
            >
              Load Frame #1 &amp; #2
            </button>
          )}
          {compareFrameA && compareFrameB && (
            <button
              type="button"
              data-testid="compare-swap-frames-btn"
              onClick={() =>
                setCompareFrameIds((prev) =>
                  swapCompareFrameOrder(
                    prev,
                    comparedFrames.map((f) => f.id)
                  )
                )
              }
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#141311] hover:bg-[#2C2A26] border border-[#312F2B] text-xs font-mono text-[#ECEAE4] transition-colors cursor-pointer"
            >
              <ArrowLeftRight className="w-3 h-3 text-[#D97757]" />
              <span>Swap A ⇄ B</span>
            </button>
          )}
          <button
            type="button"
            onClick={onCloseCompare}
            className="px-2.5 py-1 rounded bg-[#141311] hover:bg-[#2C2A26] border border-[#312F2B] text-xs font-mono text-[#A6A29A] hover:text-[#ECEAE4] transition-colors cursor-pointer"
          >
            Close Compare
          </button>
        </div>
      </div>

      {compareViewMode === 'contact_sheet' && comparedFrames.length >= 2 && (
        <div
          data-testid="filmstrip-contact-sheet-panel"
          className="rounded-lg bg-[#141311] border border-[#312F2B] p-3.5 sm:p-4 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#2A2824]">
            <div className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-mono font-bold text-[#D97757]">
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>MULTI-SHOT FORENSIC CONTACT SHEET ({comparedFrames.length} SEGMENTS)</span>
                </span>
                <span
                  data-testid="contact-sheet-consistency-badge"
                  className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[11px] font-mono font-semibold"
                >
                  Multi-Shot Consistency: {contactSheetAnalysis.multiShotConsistencyScore}%
                </span>
              </div>
              <p className="text-[11px] text-[#A6A29A]">
                {contactSheetAnalysis.summaryHeadline}. Click any shared visual element chip below
                to highlight matching regions across all compared keyframes.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="contact-sheet-toggle-boxes-btn"
                aria-pressed={showSharedElementBoxes}
                onClick={onToggleSharedElementBoxes}
                className={`px-2.5 py-1 rounded text-xs font-mono border transition-colors cursor-pointer ${
                  showSharedElementBoxes
                    ? 'bg-[#D97757]/15 border-[#D97757]/60 text-[#D97757] font-semibold'
                    : 'bg-[#1A1917] border-[#312F2B] text-[#A6A29A]'
                }`}
              >
                {showSharedElementBoxes
                  ? 'Shared Visual Overlays: ON'
                  : 'Shared Visual Overlays: OFF'}
              </button>
              <button
                type="button"
                onClick={onOpenCompareModal}
                data-testid="contact-sheet-open-modal-btn"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#D97757] hover:bg-[#E28769] text-[#141311] text-xs font-semibold transition-colors cursor-pointer"
              >
                <Maximize2 className="w-3 h-3" />
                <span>Open Full Contact Sheet Lab ({comparedFrames.length})</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-mono text-[#A6A29A]">Shared Visual Elements:</span>
            <button
              type="button"
              data-testid="contact-sheet-shared-element-all"
              aria-pressed={activeSharedElementFilterId === null}
              onClick={() => onChangeActiveSharedElementFilterId(null)}
              className={`px-2.5 py-1 rounded text-[11px] font-mono border transition-colors cursor-pointer ${
                activeSharedElementFilterId === null
                  ? 'bg-[#ECEAE4] border-[#ECEAE4] text-[#141311] font-semibold'
                  : 'bg-[#1A1917] hover:bg-[#22211E] border-[#312F2B] text-[#A6A29A] hover:text-[#ECEAE4]'
              }`}
            >
              All Shared Elements ({contactSheetAnalysis.sharedElements.length})
            </button>
            {contactSheetAnalysis.sharedElements.map((el, eIdx) => {
              const isFocused = activeSharedElementFilterId === el.id;
              return (
                <button
                  key={el.id}
                  type="button"
                  data-testid={`contact-sheet-shared-element-chip-${eIdx}`}
                  aria-pressed={isFocused}
                  onClick={() =>
                    onChangeActiveSharedElementFilterId((prev) => (prev === el.id ? null : el.id))
                  }
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-mono border transition-colors cursor-pointer ${
                    isFocused
                      ? 'bg-[#2C2A26] border-[#D97757] text-[#ECEAE4] font-semibold shadow-sm'
                      : 'bg-[#1A1917] hover:bg-[#22211E] border-[#312F2B] text-[#ECEAE4]'
                  }`}
                >
                  <span
                    style={{ backgroundColor: el.highlightBox.color }}
                    className="w-2 h-2 rounded-full shrink-0"
                  />
                  <span className="truncate max-w-[200px]">{el.label}</span>
                  <span className="px-1.5 py-0.2 rounded bg-[#141311] text-[#D97757] text-[10px]">
                    {el.occurrenceCount}/{el.totalComparedFrames} shots ({el.coveragePercent}%)
                  </span>
                </button>
              );
            })}
          </div>

          <div
            data-testid="contact-sheet-frames-grid"
            className={`grid gap-3 ${getContactSheetGridClass(comparedFrames.length)}`}
          >
            {comparedFrames.map((cFrame, cIdx) => {
              const cellMeta = contactSheetAnalysis.cellsByFrameId[cFrame.id];
              const refSim = referenceSimilarityById[cFrame.id];
              const matchingElements = contactSheetAnalysis.sharedElements.filter(
                (el) =>
                  el.matchedFrameIds.includes(cFrame.id) &&
                  (activeSharedElementFilterId === null ||
                    el.id === activeSharedElementFilterId)
              );
              const isHighlightedForElement =
                activeSharedElementFilterId === null ||
                matchingElements.some((el) => el.id === activeSharedElementFilterId);

              return (
                <div
                  key={cFrame.id}
                  data-testid={`contact-sheet-cell-${cIdx}`}
                  className={`rounded-md border overflow-hidden flex flex-col justify-between transition-all ${
                    isHighlightedForElement
                      ? 'bg-[#1A1917] border-[#D97757]/70'
                      : 'bg-[#141311] border-[#2A2824] opacity-55'
                  }`}
                >
                  <div className="px-2.5 py-1.5 bg-[#141311] border-b border-[#2A2824] flex items-center justify-between gap-2 text-[11px] font-mono">
                    <span className="text-[#D97757] font-bold">
                      {cellMeta?.slotLabel || `Shot ${String.fromCharCode(65 + cIdx)}`} · TC{' '}
                      {cFrame.formattedTime}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span className="px-1.5 py-0.2 rounded bg-sky-950/90 border border-sky-500/50 text-sky-300 text-[10px]">
                        AI Sim {refSim?.aiSimilarityScore ?? cellMeta?.aiSimilarityToFirst ?? 100}%
                      </span>
                      {comparedFrames.length > 2 && (
                        <button
                          type="button"
                          onClick={() => onToggleCompareFrame(cFrame.id)}
                          title="Remove shot from contact sheet"
                          className="text-[#A6A29A] hover:text-rose-400 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="relative aspect-video bg-black overflow-hidden">
                    <img
                      src={cFrame.dataUrl}
                      alt={`Contact sheet ${cellMeta?.slotLabel || cIdx + 1} at ${cFrame.formattedTime}`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    {showSharedElementBoxes &&
                      matchingElements.map((el) => (
                        <div
                          key={el.id}
                          data-testid={`contact-sheet-highlight-box-${cIdx}-${el.id}`}
                          style={{
                            left: `${el.highlightBox.x * 100}%`,
                            top: `${el.highlightBox.y * 100}%`,
                            width: `${el.highlightBox.width * 100}%`,
                            height: `${el.highlightBox.height * 100}%`,
                            borderColor: el.highlightBox.color,
                            backgroundColor: `${el.highlightBox.color}1A`,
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

                  <div className="p-2.5 space-y-1.5 text-[10px] font-mono">
                    <div className="flex items-center justify-between text-[#ECEAE4]">
                      <span className="truncate font-sans font-semibold text-xs">
                        {cellMeta?.label}
                      </span>
                      <span className="text-emerald-400 shrink-0">
                        {cellMeta?.consistencyScore ?? 94}% Coherent
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {matchingElements.map((el) => (
                        <span
                          key={el.id}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#141311] border border-[#312F2B] text-[#A6A29A] truncate max-w-full"
                        >
                          <span
                            style={{ backgroundColor: el.highlightBox.color }}
                            className="w-1.5 h-1.5 rounded-full shrink-0"
                          />
                          <span className="truncate">{el.category}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {compareFrameA &&
        compareFrameB &&
        (() => {
          const clipGeo = computeDiffSliderClipGeometry(diffSliderPercent);
          const idxA = frames.findIndex((f) => f.id === compareFrameA.id);
          const idxB = frames.findIndex((f) => f.id === compareFrameB.id);
          const timeDeltaSec = Math.abs(
            compareFrameB.timestamp - compareFrameA.timestamp
          ).toFixed(1);
          const sharpnessDelta = Math.abs(
            compareFrameB.sharpnessScore - compareFrameA.sharpnessScore
          ).toFixed(1);

          return (
            <div
              data-testid="filmstrip-compare-slider-panel"
              className="rounded-lg bg-[#141311] border border-[#312F2B] p-3.5 sm:p-4 space-y-3.5"
            >
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                <div className="md:col-span-4 flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-[#D97757] text-[#141311] text-[11px] font-mono font-bold shrink-0">
                    FRAME A (LEFT)
                  </span>
                  <select
                    data-testid="compare-frame-a-select"
                    aria-label="Select Frame A for Compare Mode diff slider"
                    value={compareFrameA.id}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setCompareFrameIds((prev) => [nextId, compareFrameB.id, ...prev.slice(2)]);
                    }}
                    className="flex-1 min-w-0 px-2.5 py-1.5 rounded bg-[#1A1917] border border-[#312F2B] focus:border-[#D97757] text-xs font-mono text-[#ECEAE4] focus:outline-none cursor-pointer"
                  >
                    {frames.map((f, i) => (
                      <option key={f.id} value={f.id}>
                        #{String(i + 1).padStart(2, '0')} · TC {f.formattedTime}
                        {f.label ? ` · ${f.label}` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-4 flex items-center justify-center gap-1.5">
                  <button
                    type="button"
                    data-testid="compare-blend-split-btn"
                    aria-pressed={diffOverlayBlendMode === 'split'}
                    onClick={() => onChangeDiffOverlayBlendMode('split')}
                    className={`px-2.5 py-1 rounded text-xs font-mono border transition-colors cursor-pointer ${
                      diffOverlayBlendMode === 'split'
                        ? 'bg-[#D97757] border-[#D97757] text-[#141311] font-semibold'
                        : 'bg-[#1A1917] border-[#312F2B] text-[#A6A29A] hover:text-[#ECEAE4]'
                    }`}
                  >
                    A/B Split Wipe
                  </button>
                  <button
                    type="button"
                    data-testid="compare-blend-difference-btn"
                    aria-pressed={diffOverlayBlendMode === 'difference'}
                    onClick={() => onChangeDiffOverlayBlendMode('difference')}
                    className={`px-2.5 py-1 rounded text-xs font-mono border transition-colors cursor-pointer ${
                      diffOverlayBlendMode === 'difference'
                        ? 'bg-[#D97757] border-[#D97757] text-[#141311] font-semibold'
                        : 'bg-[#1A1917] border-[#312F2B] text-[#A6A29A] hover:text-[#ECEAE4]'
                    }`}
                  >
                    Delta |A − B| Highlight
                  </button>
                </div>

                <div className="md:col-span-4 flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-sky-500 text-[#141311] text-[11px] font-mono font-bold shrink-0">
                    FRAME B (RIGHT)
                  </span>
                  <select
                    data-testid="compare-frame-b-select"
                    aria-label="Select Frame B for Compare Mode diff slider"
                    value={compareFrameB.id}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setCompareFrameIds((prev) => [compareFrameA.id, nextId, ...prev.slice(2)]);
                    }}
                    className="flex-1 min-w-0 px-2.5 py-1.5 rounded bg-[#1A1917] border border-[#312F2B] focus:border-[#D97757] text-xs font-mono text-[#ECEAE4] focus:outline-none cursor-pointer"
                  >
                    {frames.map((f, i) => (
                      <option key={f.id} value={f.id}>
                        #{String(i + 1).padStart(2, '0')} · TC {f.formattedTime}
                        {f.label ? ` · ${f.label}` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div
                ref={diffStageRef}
                data-testid="filmstrip-compare-stage"
                onMouseDown={(e) => {
                  onChangeIsDraggingDiffSlider(true);
                  onUpdateDiffSliderFromClientX(e.clientX);
                }}
                onMouseMove={(e) => {
                  if (!isDraggingDiffSlider && e.buttons !== 1) return;
                  onUpdateDiffSliderFromClientX(e.clientX);
                }}
                onMouseUp={() => onChangeIsDraggingDiffSlider(false)}
                onMouseLeave={() => onChangeIsDraggingDiffSlider(false)}
                onTouchStart={(e) => {
                  const touch = e.touches[0];
                  if (touch) {
                    onChangeIsDraggingDiffSlider(true);
                    onUpdateDiffSliderFromClientX(touch.clientX);
                  }
                }}
                onTouchMove={(e) => {
                  const touch = e.touches[0];
                  if (touch) onUpdateDiffSliderFromClientX(touch.clientX);
                }}
                onTouchEnd={() => onChangeIsDraggingDiffSlider(false)}
                className="relative w-full max-w-3xl mx-auto aspect-video rounded-md overflow-hidden bg-black border border-[#312F2B] select-none cursor-ew-resize"
              >
                <img
                  src={compareFrameB.dataUrl}
                  alt={`Frame B (#${idxB + 1} at ${compareFrameB.formattedTime})`}
                  data-testid="compare-overlay-frame-b-img"
                  referrerPolicy="no-referrer"
                  draggable={false}
                  className="absolute inset-0 w-full h-full object-contain pointer-events-none"
                />

                <div
                  data-testid="compare-overlay-frame-a-clip"
                  style={{
                    clipPath: `inset(0 ${clipGeo.clipPathInsetRightPercent}% 0 0)`,
                  }}
                  className={`absolute inset-0 w-full h-full pointer-events-none ${
                    diffOverlayBlendMode === 'difference' ? 'mix-blend-difference' : ''
                  }`}
                >
                  <img
                    src={compareFrameA.dataUrl}
                    alt={`Frame A (#${idxA + 1} at ${compareFrameA.formattedTime})`}
                    data-testid="compare-overlay-frame-a-img"
                    referrerPolicy="no-referrer"
                    draggable={false}
                    className="w-full h-full object-contain bg-black"
                  />
                </div>

                <div className="absolute top-2.5 left-2.5 z-20 pointer-events-none flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#141311]/90 border border-[#D97757] text-[11px] font-mono text-[#ECEAE4] shadow">
                  <span className="text-[#D97757] font-bold">A</span>
                  <span>
                    #{String(idxA + 1).padStart(2, '0')} · TC {compareFrameA.formattedTime}
                  </span>
                  <span className="text-[#A6A29A]">
                    ({compareFrameA.width}×{compareFrameA.height})
                  </span>
                </div>

                <div className="absolute top-2.5 right-2.5 z-20 pointer-events-none flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#141311]/90 border border-sky-400 text-[11px] font-mono text-[#ECEAE4] shadow">
                  <span className="text-sky-400 font-bold">B</span>
                  <span>
                    #{String(idxB + 1).padStart(2, '0')} · TC {compareFrameB.formattedTime}
                  </span>
                  <span className="text-[#A6A29A]">
                    ({compareFrameB.width}×{compareFrameB.height})
                  </span>
                </div>

                <div
                  data-testid="filmstrip-diff-divider-handle"
                  style={{ left: `${clipGeo.dividerLeftPercent}%` }}
                  className="absolute inset-y-0 z-25 -translate-x-1/2 flex flex-col items-center justify-center pointer-events-none"
                >
                  <div className="w-0.5 h-full bg-[#D97757] shadow-[0_0_10px_rgba(217,119,87,0.9)]" />
                  <div className="absolute top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-[#141311] border-2 border-[#D97757] shadow-xl flex items-center justify-center text-[#ECEAE4]">
                    <ArrowLeftRight className="w-3.5 h-3.5 text-[#D97757]" />
                  </div>
                  <div className="absolute bottom-2.5 px-2 py-0.5 rounded bg-[#141311]/95 border border-[#D97757]/70 text-[10px] font-mono font-semibold text-[#D97757] whitespace-nowrap shadow">
                    {Math.round(clipGeo.sliderPercent)}% / {Math.round(100 - clipGeo.sliderPercent)}%
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex items-center gap-2.5 flex-1 min-w-[220px]">
                  <label
                    htmlFor="filmstrip-diff-slider-input"
                    className="text-[11px] font-mono text-[#A6A29A] whitespace-nowrap"
                  >
                    DIFF WIPE ({Math.round(clipGeo.sliderPercent)}%):
                  </label>
                  <input
                    id="filmstrip-diff-slider-input"
                    data-testid="filmstrip-diff-slider-input"
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={diffSliderPercent}
                    onChange={(e) => onChangeDiffSliderPercent(Number(e.target.value))}
                    aria-label="Draggable keyframe comparison diff slider percentage"
                    className="flex-1 accent-[#D97757] cursor-pointer"
                  />
                  <div className="flex items-center gap-1">
                    {[25, 50, 75].map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => onChangeDiffSliderPercent(pct)}
                        className={`px-2 py-0.5 rounded text-[10px] font-mono border transition-colors cursor-pointer ${
                          Math.round(diffSliderPercent) === pct
                            ? 'bg-[#D97757] border-[#D97757] text-[#141311] font-semibold'
                            : 'bg-[#1A1917] border-[#312F2B] text-[#A6A29A] hover:text-[#ECEAE4]'
                        }`}
                      >
                        {pct}%
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-[#A6A29A]">
                  <span className="px-2 py-0.5 rounded bg-[#1A1917] border border-[#312F2B]">
                    ΔTime: <strong className="text-[#ECEAE4]">{timeDeltaSec}s</strong>
                  </span>
                  <span className="px-2 py-0.5 rounded bg-[#1A1917] border border-[#312F2B]">
                    ΔSharpness: <strong className="text-[#ECEAE4]">{sharpnessDelta}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={onOpenCompareModal}
                    data-testid="launch-fullscreen-compare-modal-btn"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#22211E] hover:bg-[#2C2A26] border border-[#D97757]/60 text-[#ECEAE4] font-sans font-medium transition-colors cursor-pointer"
                  >
                    <Maximize2 className="w-3 h-3 text-[#D97757]" />
                    <span>Full Pixel-Diff Lab</span>
                  </button>
                </div>
              </div>
            </div>
          );
        })()}
    </div>
  );
}
