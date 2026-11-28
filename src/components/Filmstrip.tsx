import React, { useState } from 'react';
import {
  Crop,
  Download,
  Trash2,
  Check,
  Archive,
  Info,
  Columns2,
} from 'lucide-react';
import { ExtractedFrame } from '../types/frametrace';
import { createZipArchive, dataUrlToUint8Array } from '../utils/zipBuilder';
import { CompareModal } from './CompareModal';

interface FilmstripProps {
  frames: ExtractedFrame[];
  videoFilename?: string;
  onToggleSelect: (frameId: string) => void;
  onSelectAll: (select: boolean) => void;
  onOpenCrop: (frame: ExtractedFrame) => void;
  onDeleteFrame: (frameId: string) => void;
  onBulkDeleteSelected: () => void;
  onSeekToTimestamp?: (timestamp: number) => void;
}

export const Filmstrip: React.FC<FilmstripProps> = ({
  frames,
  videoFilename = 'frametrace',
  onToggleSelect,
  onSelectAll,
  onOpenCrop,
  onDeleteFrame,
  onBulkDeleteSelected,
  onSeekToTimestamp,
}) => {
  const [hoveredFrameId, setHoveredFrameId] = useState<string | null>(null);
  const [isZipping, setIsZipping] = useState<boolean>(false);
  const [isCompareMode, setIsCompareMode] = useState<boolean>(false);
  const [compareFrameIds, setCompareFrameIds] = useState<string[]>([]);
  const [isCompareModalOpen, setIsCompareModalOpen] = useState<boolean>(false);

  const selectedFrames = frames.filter((f) => f.selected);
  const selectedCount = selectedFrames.length;

  const handleToggleCompareMode = () => {
    setIsCompareMode((prev) => {
      const next = !prev;
      if (!next) {
        setIsCompareModalOpen(false);
      }
      return next;
    });
  };

  const handleToggleCompareFrame = (frameId: string) => {
    setCompareFrameIds((prev) => {
      if (prev.includes(frameId)) {
        return prev.filter((id) => id !== frameId);
      }
      const next = prev.length >= 2 ? [prev[1], frameId] : [...prev, frameId];
      if (next.length === 2) {
        setIsCompareModalOpen(true);
      }
      return next;
    });
  };

  const handleBulkRemoveClick = () => {
    if (selectedCount === 0) return;
    const removedIds = new Set(selectedFrames.map((f) => f.id));
    setCompareFrameIds((prev) => prev.filter((id) => !removedIds.has(id)));
    setIsCompareModalOpen(false);
    onBulkDeleteSelected();
  };

  const compareFrameA = frames.find((f) => f.id === compareFrameIds[0]) || null;
  const compareFrameB = frames.find((f) => f.id === compareFrameIds[1]) || null;

  const handleDownloadJpg = (frame: ExtractedFrame) => {
    const link = document.createElement('a');
    link.href = frame.dataUrl;
    const safeTime = frame.formattedTime.replace(/[:.]/g, '-');
    link.download = `frametrace_${safeTime}.jpg`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleBulkDownloadZip = () => {
    if (selectedFrames.length === 0) return;
    setIsZipping(true);
    try {
      const baseSlug =
        videoFilename
          .replace(/\.[^/.]+$/, '')
          .replace(/[^a-zA-Z0-9_-]/g, '_')
          .toLowerCase() || 'keyframes';

      const zipEntries = selectedFrames.map((frame, idx) => {
        const safeTime = frame.formattedTime.replace(/[:.]/g, '-');
        const indexStr = String(idx + 1).padStart(2, '0');
        return {
          filename: `${baseSlug}_frame_${indexStr}_${safeTime}.jpg`,
          data: dataUrlToUint8Array(frame.dataUrl),
        };
      });

      const zipBytes = createZipArchive(zipEntries);
      const blob = new Blob([zipBytes.buffer as ArrayBuffer], { type: 'application/zip' });
      const url = URL.createObjectURL(blob);

      const link = document.createElement('a');
      link.href = url;
      link.download = `${baseSlug}_keyframes_${selectedFrames.length}.zip`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } finally {
      setIsZipping(false);
    }
  };

  return (
    <section
      id="filmstrip"
      aria-label="Extracted Keyframes Filmstrip"
      className="bg-[#22211E] border border-[#312F2B] rounded-lg overflow-hidden"
    >
      {/* Filmstrip Toolbar Header */}
      <div className="px-5 py-3.5 border-b border-[#312F2B] flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-baseline gap-3">
          <h2 className="text-base font-serif-editorial font-semibold text-[#ECEAE4] tracking-tight">
            Extracted Keyframe Filmstrip
          </h2>
          <span className="text-xs font-mono text-[#A6A29A]">
            {selectedCount} of {frames.length} active · Max 1280px · JPEG &lt; 450 KB
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Compare Mode Toggle Button */}
          <button
            type="button"
            disabled={frames.length < 2}
            onClick={handleToggleCompareMode}
            aria-pressed={isCompareMode}
            data-testid="toggle-compare-mode-btn"
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 disabled:opacity-40 ${
              isCompareMode
                ? 'bg-[#D97757] border-[#D97757] text-[#141311] font-semibold'
                : 'bg-[#1A1917] hover:bg-[#2C2A26] border-[#312F2B] text-[#ECEAE4]'
            }`}
          >
            <Columns2 className="w-3.5 h-3.5" />
            <span>
              {isCompareMode
                ? `Compare Mode (${compareFrameIds.length}/2)`
                : 'Compare Mode'}
            </span>
          </button>

          {compareFrameA && compareFrameB && (
            <button
              type="button"
              onClick={() => setIsCompareModalOpen(true)}
              data-testid="open-compare-overlay-btn"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#141311] bg-[#ECEAE4] hover:bg-white rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <span>View Side-by-Side</span>
            </button>
          )}

          <button
            type="button"
            disabled={selectedCount === 0 || isZipping}
            onClick={handleBulkDownloadZip}
            aria-label={`Download ZIP of ${selectedCount} selected keyframes`}
            className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-[#ECEAE4] bg-[#1A1917] hover:bg-[#2C2A26] border border-[#312F2B] disabled:opacity-40 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Archive className="w-3.5 h-3.5 text-[#D97757]" />
            <span>
              {isZipping
                ? 'Archiving ZIP...'
                : `Download Selected ZIP (${selectedCount})`}
            </span>
          </button>

          {/* Bulk Remove Selected Button */}
          <button
            type="button"
            disabled={selectedCount === 0}
            onClick={handleBulkRemoveClick}
            data-testid="bulk-remove-selected-btn"
            aria-label={`Bulk remove ${selectedCount} selected keyframes`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#ECEAE4] hover:text-rose-300 bg-[#1A1917] hover:bg-rose-950/35 border border-[#312F2B] hover:border-rose-500/40 disabled:opacity-40 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5 text-rose-400" />
            <span>Bulk Remove Selected ({selectedCount})</span>
          </button>

          <div className="h-4 w-px bg-[#312F2B] mx-0.5 hidden sm:block" />

          <button
            type="button"
            disabled={frames.length === 0}
            onClick={() => onSelectAll(true)}
            className="px-2.5 py-1.5 text-xs font-medium text-[#A6A29A] hover:text-[#ECEAE4] bg-[#1A1917] hover:bg-[#2C2A26] border border-[#312F2B] disabled:opacity-40 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            Select All
          </button>
          <button
            type="button"
            disabled={frames.length === 0}
            onClick={() => onSelectAll(false)}
            className="px-2.5 py-1.5 text-xs font-medium text-[#A6A29A] hover:text-[#ECEAE4] bg-[#1A1917] hover:bg-[#2C2A26] border border-[#312F2B] disabled:opacity-40 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            Clear
          </button>
        </div>
      </div>

      {/* Compare Mode Banner */}
      {isCompareMode && (
        <div
          role="status"
          data-testid="compare-mode-banner"
          className="px-5 py-2.5 bg-[#1A1917] border-b border-[#312F2B] flex flex-wrap items-center justify-between gap-3 text-xs"
        >
          <div className="flex items-center gap-2 text-[#ECEAE4]">
            <Columns2 className="w-3.5 h-3.5 text-[#D97757] shrink-0" />
            <span>
              <strong>Compare Mode Active:</strong> Select any two keyframes below to launch the full-screen side-by-side forensic overlay ({compareFrameIds.length}/2 selected).
            </span>
          </div>
          <div className="flex items-center gap-3">
            {compareFrameIds.length < 2 && frames.length >= 2 && (
              <button
                type="button"
                data-testid="quick-compare-first-two-btn"
                onClick={() => {
                  setCompareFrameIds([frames[0].id, frames[1].id]);
                  setIsCompareModalOpen(true);
                }}
                className="text-xs font-mono text-[#D97757] hover:text-[#E28769] underline underline-offset-4"
              >
                Compare Frame #1 &amp; #2
              </button>
            )}
            {compareFrameIds.length > 0 && (
              <button
                type="button"
                onClick={() => setCompareFrameIds([])}
                className="text-xs font-mono text-[#A6A29A] hover:text-[#ECEAE4] underline underline-offset-4"
              >
                Reset Pair
              </button>
            )}
          </div>
        </div>
      )}

      {/* Horizontal Filmstrip Grid or Empty State */}
      {frames.length === 0 ? (
        <div
          data-testid="filmstrip-empty-state"
          className="p-8 text-center space-y-2 bg-[#1A1917]/50"
        >
          <p className="text-sm font-medium text-[#ECEAE4]">
            No Keyframes in Filmstrip
          </p>
          <p className="text-xs font-mono text-[#A6A29A]">
            Press <strong className="text-[#D97757]">C</strong> or click{' '}
            <strong className="text-[#ECEAE4]">+ Capture Current Frame</strong> above to add frames, or choose an Auto-Extract density (3, 4, or 6 Frames).
          </p>
        </div>
      ) : (
        <div className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {frames.map((frame, index) => {
            const kbSize = (frame.sizeBytes / 1024).toFixed(1);
            const origW = frame.originalWidth || frame.width;
            const origH = frame.originalHeight || frame.height;
            const isHovered = hoveredFrameId === frame.id;
            const compareSlotIndex = compareFrameIds.indexOf(frame.id);
            const isPickedForCompare = compareSlotIndex !== -1;
            const compareSlotLabel =
              compareSlotIndex === 0 ? 'Frame A' : compareSlotIndex === 1 ? 'Frame B' : null;

          return (
            <div
              key={frame.id}
              data-testid={`filmstrip-card-${index}`}
              onMouseEnter={() => setHoveredFrameId(frame.id)}
              onMouseLeave={() => setHoveredFrameId(null)}
              onFocus={() => setHoveredFrameId(frame.id)}
              onBlur={() => setHoveredFrameId(null)}
              className={`group relative flex flex-col justify-between rounded-md border transition-colors ${
                isPickedForCompare
                  ? 'bg-[#1A1917] border-[#D97757] ring-1 ring-[#D97757]/60'
                  : frame.selected
                  ? 'bg-[#1A1917] border-[#3E3B36]'
                  : 'bg-[#1A1917]/60 border-[#2A2824] opacity-65'
              }`}
            >
              {/* Frame Preview Container */}
              <div className="relative aspect-video bg-black overflow-hidden rounded-t-md">
                <img
                  src={frame.dataUrl}
                  alt={`Keyframe ${index + 1} at ${frame.formattedTime}`}
                  referrerPolicy="no-referrer"
                  onClick={() => {
                    if (isCompareMode) {
                      handleToggleCompareFrame(frame.id);
                    } else {
                      onSeekToTimestamp?.(frame.timestamp);
                    }
                  }}
                  className="w-full h-full object-cover cursor-pointer"
                />

                {/* Measured gradient scrim for bottom telemetry */}
                <div className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/90 via-black/45 to-transparent pointer-events-none" />

                {/* Hover-Over Transparency Tooltip (Original Dimensions & Current Compressed File Size in KB) */}
                <div
                  role="tooltip"
                  data-testid={`frame-tooltip-${index}`}
                  className={`absolute inset-x-2 top-11 z-20 px-2.5 py-2 rounded bg-[#141311]/95 border border-[#3E3B36] shadow-xl text-[11px] font-mono transition-opacity duration-150 pointer-events-none ${
                    isHovered ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                  }`}
                >
                  <div className="flex items-center justify-between text-[#A6A29A] pb-1 mb-1 border-b border-[#2A2824] whitespace-nowrap">
                    <span>FRAME TELEMETRY</span>
                    <span>#{String(index + 1).padStart(2, '0')}</span>
                  </div>
                  <div className="space-y-0.5 text-[#ECEAE4]">
                    <div className="flex items-center justify-between gap-2 whitespace-nowrap">
                      <span className="text-[#A6A29A]">Original Size:</span>
                      <span>
                        {origW} × {origH} px
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 whitespace-nowrap">
                      <span className="text-[#A6A29A]">Output Size:</span>
                      <span>
                        {frame.width} × {frame.height} px
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 whitespace-nowrap">
                      <span className="text-[#A6A29A]">Compressed JPEG:</span>
                      <span className="text-[#D97757] font-semibold">{kbSize} KB</span>
                    </div>
                  </div>
                </div>

                {/* Top Controls Overlay: Checkbox / Compare Slot + Info Trigger */}
                <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
                  {isCompareMode ? (
                    <button
                      type="button"
                      data-testid={`compare-select-frame-${index}`}
                      onClick={() => handleToggleCompareFrame(frame.id)}
                      aria-label={
                        isPickedForCompare
                          ? `Remove frame ${index + 1} from comparison`
                          : `Select frame ${index + 1} for side-by-side comparison`
                      }
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium border transition-colors ${
                        isPickedForCompare
                          ? 'bg-[#D97757] border-[#D97757] text-[#141311] font-semibold'
                          : 'bg-[#141311]/90 border-[#3E3B36] text-[#ECEAE4] hover:border-[#D97757]'
                      }`}
                    >
                      <Columns2 className="w-3 h-3" />
                      <span>{compareSlotLabel || 'Pick to Compare'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onToggleSelect(frame.id)}
                      aria-label={
                        frame.selected
                          ? `Exclude frame at ${frame.formattedTime} from search`
                          : `Include frame at ${frame.formattedTime} in search`
                      }
                      className={`inline-flex items-center gap-1.5 px-2 py-1 rounded text-xs font-medium border transition-colors ${
                        frame.selected
                          ? 'bg-[#141311]/90 border-[#D97757]/80 text-[#ECEAE4]'
                          : 'bg-[#141311]/80 border-[#312F2B] text-[#A6A29A] hover:text-[#ECEAE4]'
                      }`}
                    >
                      <span
                        className={`w-3.5 h-3.5 rounded-xs flex items-center justify-center border ${
                          frame.selected
                            ? 'bg-[#D97757] border-[#D97757] text-[#141311]'
                            : 'border-[#6E6A63] bg-transparent'
                        }`}
                      >
                        {frame.selected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                      </span>
                      <span>{frame.selected ? 'Selected' : 'Excluded'}</span>
                    </button>
                  )}

                  <div className="flex items-center gap-1.5">
                    {frame.isCropped && (
                      <span className="px-1.5 py-0.5 rounded bg-[#141311]/90 border border-[#D97757]/60 text-[#D97757] text-xs font-mono">
                        Cropped
                      </span>
                    )}
                    <span
                      title={`Original: ${origW}×${origH} px · Compressed: ${kbSize} KB`}
                      className="p-1 rounded bg-[#141311]/85 border border-[#312F2B] text-[#A6A29A] hover:text-[#ECEAE4] cursor-help"
                    >
                      <Info className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </div>

                {/* Bottom Overlay: Timecode & Compressed Size */}
                <div className="absolute bottom-2 left-2.5 right-2.5 flex items-center justify-between gap-2 text-xs font-mono pointer-events-none">
                  <span className="text-[#ECEAE4] font-medium whitespace-nowrap">
                    TC {frame.formattedTime}
                  </span>
                  <span className="text-[#ECEAE4]/90 whitespace-nowrap">
                    {kbSize} KB
                  </span>
                </div>
              </div>

              {/* Technical Footer Strip + Actions */}
              <div className="p-3 bg-[#1A1917] border-t border-[#312F2B] space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs font-mono text-[#A6A29A]">
                  <span className="truncate">
                    Orig {origW}×{origH}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="whitespace-nowrap shrink-0">
                    Edge {frame.sharpnessScore}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-1.5">
                  <button
                    type="button"
                    onClick={() => onOpenCrop(frame)}
                    aria-label={`Crop frame at ${frame.formattedTime}`}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#ECEAE4] hover:text-white bg-[#22211E] hover:bg-[#2C2A26] border border-[#312F2B] rounded transition-colors whitespace-nowrap"
                  >
                    <Crop className="w-3.5 h-3.5 text-[#A6A29A]" />
                    <span>Crop</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDownloadJpg(frame)}
                    aria-label={`Download JPG for frame at ${frame.formattedTime}`}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#ECEAE4] hover:text-white bg-[#22211E] hover:bg-[#2C2A26] border border-[#312F2B] rounded transition-colors whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5 text-[#A6A29A]" />
                    <span>JPG</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onDeleteFrame(frame.id)}
                    aria-label={`Delete frame at ${frame.formattedTime}`}
                    className="p-1.5 text-[#A6A29A] hover:text-rose-400 bg-[#22211E] hover:bg-[#2C2A26] border border-[#312F2B] rounded transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
            );
          })}
        </div>
      )}

      {/* Full-Screen Side-by-Side Compare Modal */}
      {isCompareModalOpen && compareFrameA && compareFrameB && (
        <CompareModal
          frameA={compareFrameA}
          frameB={compareFrameB}
          allFrames={frames}
          onSelectFrameA={(newId) =>
            setCompareFrameIds((prev) => [newId, prev[1] || frames[1]?.id || newId])
          }
          onSelectFrameB={(newId) =>
            setCompareFrameIds((prev) => [prev[0] || frames[0]?.id || newId, newId])
          }
          onClose={() => setIsCompareModalOpen(false)}
          onSwapFrames={() =>
            setCompareFrameIds(([a, b]) => (a && b ? [b, a] : [a, b]))
          }
        />
      )}
    </section>
  );
};
