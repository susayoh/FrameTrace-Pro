/**
 * src/components/filmstrip/FilmstripAutoLabelPanel.tsx
 * Auto-Label Suggestions drawer panel extracted from Filmstrip.tsx.
 */
import React from 'react';
import { Check, Sparkles, Wand2, X } from 'lucide-react';
import { ExtractedFrame, GeminiDetectiveReport } from '../../types/frametrace';
import { suggestFrameAutoLabels } from '../../utils/frameMath';

type AutoLabelSuggestionItem = ReturnType<typeof suggestFrameAutoLabels>[number];

export interface FilmstripAutoLabelPanelProps {
  frames: ExtractedFrame[];
  geminiReport: GeminiDetectiveReport | null;
  autoLabelSuggestions: AutoLabelSuggestionItem[];
  autoLabelFeedbackText: string | null;
  onApplyAll: () => void;
  onClose: () => void;
  onUpdateFrameLabel?: (frameId: string, label: string) => void;
}

export function FilmstripAutoLabelPanel({
  frames,
  geminiReport,
  autoLabelSuggestions,
  autoLabelFeedbackText,
  onApplyAll,
  onClose,
  onUpdateFrameLabel,
}: FilmstripAutoLabelPanelProps) {
  return (
    <div
      data-testid="auto-label-suggestions-panel"
      className="px-3.5 sm:px-5 py-3 sm:py-4 bg-[#1A1917] border-b border-[#D97757]/50 space-y-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Wand2 className="w-4 h-4 text-[#D97757] shrink-0" />
          <div>
            <h3 className="text-xs font-semibold text-[#ECEAE4]">
              Auto-Label Suggestions — Detected Text, Logos &amp; Scene Clues
            </h3>
            <p className="text-[11px] text-[#A6A29A]">
              Based on {geminiReport?.visibleTextAndLogos?.length || 0} detected on-screen text/logo clues and scene descriptions. Click any chip below to assign a label to a frame.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {autoLabelFeedbackText && (
            <span
              data-testid="auto-label-feedback"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-mono"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{autoLabelFeedbackText}</span>
            </span>
          )}
          <button
            type="button"
            data-testid="reapply-auto-labels-btn"
            onClick={onApplyAll}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#D97757] hover:bg-[#E28769] text-[#141311] text-xs font-semibold transition-colors"
          >
            <Sparkles className="w-3 h-3" />
            <span>Apply All Suggestions</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Auto-Label Suggestions panel"
            className="p-1 text-[#A6A29A] hover:text-[#ECEAE4] rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {geminiReport?.visibleTextAndLogos && geminiReport.visibleTextAndLogos.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
          <span className="text-[#A6A29A]">Detected visibleTextAndLogos:</span>
          {geminiReport.visibleTextAndLogos.map((txt, i) => (
            <span
              key={i}
              className="px-2 py-0.5 rounded bg-[#141311] border border-[#312F2B] text-[#D97757]"
            >
              {txt}
            </span>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-2 border-t border-[#2A2824]">
        {autoLabelSuggestions.map((sug, idx) => {
          const currentFrame = frames.find((f) => f.id === sug.frameId);
          return (
            <div
              key={sug.frameId}
              data-testid={`auto-label-card-${idx}`}
              className="p-2.5 rounded bg-[#141311] border border-[#312F2B] space-y-2"
            >
              <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                <span className="text-[#D97757] font-semibold">
                  Frame #{String(idx + 1).padStart(2, '0')} · TC {sug.formattedTime}
                </span>
                <span className="text-[#A6A29A] truncate max-w-[140px]">
                  {sug.matchedTextOrLogo}
                </span>
              </div>
              <p className="text-xs font-medium text-[#ECEAE4] truncate">
                {currentFrame?.label || sug.suggestedLabel}
              </p>
              <div className="flex flex-wrap gap-1">
                {sug.candidateLabels.slice(0, 3).map((cand, cIdx) => {
                  const isActive = (currentFrame?.label || '') === cand;
                  return (
                    <button
                      key={cIdx}
                      type="button"
                      data-testid={`auto-label-chip-${idx}-${cIdx}`}
                      onClick={() => onUpdateFrameLabel?.(sug.frameId, cand)}
                      className={`px-2 py-0.5 rounded text-[10px] font-mono truncate max-w-full transition-colors ${
                        isActive
                          ? 'bg-[#D97757] text-[#141311] font-semibold'
                          : 'bg-[#1A1917] hover:bg-[#2C2A26] border border-[#312F2B] text-[#A6A29A] hover:text-[#ECEAE4]'
                      }`}
                    >
                      {cand}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
