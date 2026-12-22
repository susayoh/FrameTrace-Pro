/**
 * src/components/filmstrip/FilmstripBatchCropPanel.tsx
 * Predefined aspect-ratio batch crop drawer extracted from Filmstrip.tsx.
 */
import React from 'react';
import { Check, Columns2, Crop, X } from 'lucide-react';
import { ExtractedFrame } from '../../types/frametrace';
import { BatchCropAspectRatio } from '../../utils/frameMath';
import { buildBatchCropDimensionPreviews } from '../../utils/filmstripHelpers';

const BATCH_CROP_OPTIONS: Array<{ ratio: BatchCropAspectRatio; label: string }> = [
  { ratio: '16:9', label: '16:9 Widescreen' },
  { ratio: '4:3', label: '4:3 Standard' },
  { ratio: '9:16', label: '9:16 Vertical' },
  { ratio: '1:1', label: '1:1 Square' },
  { ratio: '21:9', label: '21:9 Cinema' },
  { ratio: 'original', label: 'Original (Reset)' },
];

export interface FilmstripBatchCropPanelProps {
  batchCropTargets: ExtractedFrame[];
  batchCropRatio: BatchCropAspectRatio;
  onChangeBatchCropRatio: (ratio: BatchCropAspectRatio) => void;
  isBatchCropping: boolean;
  batchCropFeedbackText: string | null;
  onApplyBatchCrop: (ratio: BatchCropAspectRatio, openCompareAfter: boolean) => void;
  onClose: () => void;
}

export function FilmstripBatchCropPanel({
  batchCropTargets,
  batchCropRatio,
  onChangeBatchCropRatio,
  isBatchCropping,
  batchCropFeedbackText,
  onApplyBatchCrop,
  onClose,
}: FilmstripBatchCropPanelProps) {
  const previews = buildBatchCropDimensionPreviews(batchCropTargets, batchCropRatio, 4);

  return (
    <div
      data-testid="batch-crop-panel"
      className="px-3.5 sm:px-5 py-3 sm:py-4 bg-[#1A1917] border-b border-[#D97757]/50 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Crop className="w-4 h-4 text-[#D97757] shrink-0" />
          <div>
            <h3 className="text-xs font-semibold text-[#ECEAE4]">
              Batch Crop Selected Keyframes — Predefined Aspect Ratio Alignment
            </h3>
            <p className="text-[11px] text-[#A6A29A]">
              Apply a uniform aspect ratio (e.g., <code className="text-[#ECEAE4] font-mono">16:9</code>,{' '}
              <code className="text-[#ECEAE4] font-mono">4:3</code>,{' '}
              <code className="text-[#ECEAE4] font-mono">9:16</code>) to all{' '}
              <strong className="text-[#ECEAE4]">{batchCropTargets.length}</strong> currently
              selected frame{batchCropTargets.length === 1 ? '' : 's'} at once for clean
              side-by-side visual comparison.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {batchCropFeedbackText && (
            <span
              data-testid="batch-crop-feedback"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-mono"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{batchCropFeedbackText}</span>
            </span>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Batch Crop panel"
            className="p-1 text-[#A6A29A] hover:text-[#ECEAE4] rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
        <div className="lg:col-span-7 space-y-1.5">
          <span className="block text-[11px] font-mono text-[#A6A29A]">
            PREDEFINED ASPECT RATIO PRESETS
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {BATCH_CROP_OPTIONS.map((option) => {
              const isActive = batchCropRatio === option.ratio;
              const testIdSlug = option.ratio.replace(':', '-');
              return (
                <button
                  key={option.ratio}
                  type="button"
                  disabled={isBatchCropping}
                  data-testid={`batch-crop-ratio-${testIdSlug}`}
                  aria-pressed={isActive}
                  onClick={() => onChangeBatchCropRatio(option.ratio)}
                  className={`px-3 py-1.5 rounded-md text-xs font-mono border transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-[#D97757] border-[#D97757] text-[#141311] font-semibold'
                      : 'bg-[#141311] hover:bg-[#2C2A26] border-[#312F2B] text-[#ECEAE4]'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            disabled={isBatchCropping || batchCropTargets.length === 0}
            data-testid="apply-batch-crop-btn"
            onClick={() => onApplyBatchCrop(batchCropRatio, false)}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#141311] bg-[#D97757] hover:bg-[#E28769] disabled:opacity-40 rounded-md transition-colors whitespace-nowrap"
          >
            <Crop className="w-3.5 h-3.5" />
            <span>
              {isBatchCropping
                ? 'Applying Batch Crop...'
                : batchCropRatio === 'original'
                  ? `Restore Original (${batchCropTargets.length} Selected)`
                  : `Apply ${batchCropRatio} to Selected (${batchCropTargets.length})`}
            </span>
          </button>

          {batchCropTargets.length >= 2 && (
            <button
              type="button"
              disabled={isBatchCropping}
              data-testid="batch-crop-and-compare-btn"
              onClick={() => onApplyBatchCrop(batchCropRatio, true)}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-[#ECEAE4] bg-[#22211E] hover:bg-[#2C2A26] border border-[#D97757]/60 disabled:opacity-40 rounded-md transition-colors whitespace-nowrap"
            >
              <Columns2 className="w-3.5 h-3.5 text-[#D97757]" />
              <span>Crop &amp; Compare ({batchCropTargets.length})</span>
            </button>
          )}
        </div>
      </div>

      <div className="pt-2.5 border-t border-[#2A2824] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
        <div className="flex flex-wrap items-center gap-2 text-[#A6A29A]">
          <span>Dimension Preview:</span>
          {previews.map((p) => (
            <span
              key={p.frameId}
              className="px-2 py-0.5 rounded bg-[#141311] border border-[#312F2B] text-[#ECEAE4]"
            >
              TC {p.formattedTime}: {p.origW}×{p.origH} →{' '}
              <strong className="text-[#D97757]">
                {p.targetWidth}×{p.targetHeight} px
              </strong>
            </span>
          ))}
          {batchCropTargets.length > 4 && (
            <span className="text-[#A6A29A]">+{batchCropTargets.length - 4} more</span>
          )}
        </div>
      </div>
    </div>
  );
}
