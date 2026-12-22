/**
 * src/components/filmstrip/FilmstripBulkRenamePanel.tsx
 * Bulk label editor and pattern rename drawer extracted from Filmstrip.tsx.
 */
import React from 'react';
import { Check, PencilLine, Sparkles, X } from 'lucide-react';
import { ExtractedFrame } from '../../types/frametrace';

export interface FilmstripBulkRenamePanelProps {
  frames: ExtractedFrame[];
  selectedCount: number;
  renamePattern: string;
  onChangeRenamePattern: (pattern: string) => void;
  renameScope: 'selected' | 'all';
  onChangeRenameScope: (scope: 'selected' | 'all') => void;
  renameFeedbackText: string | null;
  patternPreviewMap: Record<string, string>;
  patternTargetIds: string[];
  focusedRenameFrameId: string | null;
  onApplyPatternRename: () => void;
  onUpdateFrameLabel?: (frameId: string, label: string) => void;
  onClose: () => void;
}

export function FilmstripBulkRenamePanel({
  frames,
  selectedCount,
  renamePattern,
  onChangeRenamePattern,
  renameScope,
  onChangeRenameScope,
  renameFeedbackText,
  patternPreviewMap,
  patternTargetIds,
  focusedRenameFrameId,
  onApplyPatternRename,
  onUpdateFrameLabel,
  onClose,
}: FilmstripBulkRenamePanelProps) {
  return (
    <div
      data-testid="bulk-rename-panel"
      className="px-3.5 sm:px-5 py-3 sm:py-4 bg-[#1A1917] border-b border-[#D97757]/50 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <PencilLine className="w-4 h-4 text-[#D97757] shrink-0" />
          <div>
            <h3 className="text-xs font-semibold text-[#ECEAE4]">
              Bulk Label Editor &amp; Pattern Rename
            </h3>
            <p className="text-[11px] text-[#A6A29A]">
              Rename multiple selections at once using an auto-incrementing pattern (e.g.,{' '}
              <code className="text-[#ECEAE4] font-mono">Doomsday_Frame_001</code>) or edit
              individual labels below.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {renameFeedbackText && (
            <span
              data-testid="bulk-rename-feedback"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-mono"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{renameFeedbackText}</span>
            </span>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Bulk Rename panel"
            className="p-1 text-[#A6A29A] hover:text-[#ECEAE4] rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
        <div className="lg:col-span-5 space-y-1">
          <label
            htmlFor="bulk-rename-pattern-input"
            className="block text-[11px] font-mono text-[#A6A29A]"
          >
            NAMING PATTERN (AUTO-INCREMENTS TRAILING NUMBER OR {'{###}'})
          </label>
          <input
            id="bulk-rename-pattern-input"
            type="text"
            data-testid="bulk-rename-pattern-input"
            value={renamePattern}
            onChange={(e) => onChangeRenamePattern(e.target.value)}
            placeholder="e.g., Doomsday_Frame_001"
            className="w-full px-3 py-1.5 text-xs font-mono bg-[#141311] border border-[#312F2B] focus:border-[#D97757] rounded-md text-[#ECEAE4] focus:outline-none"
          />
        </div>

        <div className="lg:col-span-4 space-y-1">
          <span className="block text-[11px] font-mono text-[#A6A29A]">TARGET SCOPE</span>
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#141311] border border-[#312F2B] rounded-md">
            <button
              type="button"
              data-testid="bulk-rename-scope-selected"
              onClick={() => onChangeRenameScope('selected')}
              className={`py-1 px-2.5 rounded-xs text-xs font-medium transition-colors ${
                renameScope === 'selected'
                  ? 'bg-[#2C2A26] text-[#ECEAE4] font-semibold'
                  : 'text-[#A6A29A] hover:text-[#ECEAE4]'
              }`}
            >
              Selected ({selectedCount > 0 ? selectedCount : frames.length})
            </button>
            <button
              type="button"
              data-testid="bulk-rename-scope-all"
              onClick={() => onChangeRenameScope('all')}
              className={`py-1 px-2.5 rounded-xs text-xs font-medium transition-colors ${
                renameScope === 'all'
                  ? 'bg-[#2C2A26] text-[#ECEAE4] font-semibold'
                  : 'text-[#A6A29A] hover:text-[#ECEAE4]'
              }`}
            >
              All Frames ({frames.length})
            </button>
          </div>
        </div>

        <div className="lg:col-span-3 flex items-center gap-2">
          <button
            type="button"
            data-testid="apply-bulk-rename-btn"
            onClick={onApplyPatternRename}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#141311] bg-[#D97757] hover:bg-[#E28769] rounded-md transition-colors whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Apply Pattern ({patternTargetIds.length})</span>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[#A6A29A]">Presets:</span>
          {['Doomsday_Frame_001', 'Evidence_Shot_01', 'Keyframe_{###}_{tc}'].map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => onChangeRenamePattern(preset)}
              className="px-2 py-0.5 rounded bg-[#141311] hover:bg-[#2C2A26] border border-[#312F2B] text-[#ECEAE4] transition-colors"
            >
              {preset}
            </button>
          ))}
        </div>
        <div className="text-[#A6A29A] truncate">
          Preview:{' '}
          <span className="text-[#D97757]">
            {Object.values(patternPreviewMap).slice(0, 3).join(', ')}
            {patternTargetIds.length > 3 ? ', …' : ''}
          </span>
        </div>
      </div>

      <div className="pt-3 border-t border-[#2A2824] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {frames.map((f, idx) => {
          const isFocused = focusedRenameFrameId === f.id;
          return (
            <div
              key={f.id}
              className={`flex items-center gap-2 p-2 rounded bg-[#141311] border ${
                isFocused ? 'border-[#D97757]' : 'border-[#312F2B]'
              }`}
            >
              <span className="text-[11px] font-mono text-[#A6A29A] whitespace-nowrap shrink-0">
                #{String(idx + 1).padStart(2, '0')} · {f.formattedTime}
              </span>
              <input
                type="text"
                data-testid={`bulk-direct-label-input-${idx}`}
                value={f.label || ''}
                onChange={(e) => onUpdateFrameLabel?.(f.id, e.target.value)}
                placeholder={
                  patternPreviewMap[f.id] || `Frame_${String(idx + 1).padStart(3, '0')}`
                }
                className="flex-1 min-w-0 px-2 py-1 text-xs bg-[#1A1917] border border-[#312F2B] focus:border-[#D97757] rounded text-[#ECEAE4] focus:outline-none"
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
