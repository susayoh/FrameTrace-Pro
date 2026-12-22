import React from 'react';
import { AlertTriangle, ExternalLink, GitCompare, ShieldCheck } from 'lucide-react';
import { ExtractedFrame, KeyframeEngineComparisonResult } from '../../types/frametrace';

interface ResultsEngineComparisonSectionProps {
  engineComparison: KeyframeEngineComparisonResult;
  activeComparisonFrame: ExtractedFrame;
  frames: ExtractedFrame[];
  showConflictsOnly: boolean;
  onSelectFrameId: (frameId: string) => void;
  onToggleConflictsOnly: () => void;
}

export const ResultsEngineComparisonSection: React.FC<ResultsEngineComparisonSectionProps> = ({
  engineComparison,
  activeComparisonFrame,
  frames,
  showConflictsOnly,
  onSelectFrameId,
  onToggleConflictsOnly,
}) => {
  return (
    <section
      id="engine-comparison-section"
      aria-label="Side-by-Side Engine Results Comparison and Conflict Detection"
      data-testid="engine-comparison-conflict-panel"
      className="bg-[#22211E] border border-[#D4A853]/50 rounded-lg overflow-hidden"
    >
      <div className="px-3.5 sm:px-6 py-3 sm:py-4 bg-[#1A1917] border-b border-[#312F2B] flex flex-wrap items-center justify-between gap-3 sm:gap-4">
        <div className="flex items-center gap-2.5">
          <GitCompare className="w-4 h-4 text-[#D97757] shrink-0" />
          <div>
            <h2 className="text-base font-serif-editorial font-semibold text-[#ECEAE4] tracking-tight">
              Side-by-Side Engine Comparison &amp; Conflict Detection (DevTools)
            </h2>
            <p className="text-xs font-mono text-[#A6A29A]">
              Concurrent comparison of Engine A (Gemini Multimodal Detective) vs. Engine B (Google Lens)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <label
            htmlFor="engine-comparison-keyframe-select"
            className="text-xs font-mono text-[#A6A29A]"
          >
            Inspect Keyframe:
          </label>
          <select
            id="engine-comparison-keyframe-select"
            data-testid="engine-comparison-keyframe-select"
            value={activeComparisonFrame.id}
            onChange={(e) => onSelectFrameId(e.target.value)}
            className="px-3 py-1.5 rounded-md bg-[#141311] border border-[#312F2B] focus:border-[#D97757] text-xs font-mono text-[#ECEAE4] focus:outline-none cursor-pointer"
          >
            {frames.map((f, idx) => (
              <option key={f.id} value={f.id}>
                #{String(idx + 1).padStart(2, '0')} · TC {f.formattedTime}
                {f.label ? ` · ${f.label}` : ''}
                {f.selected ? ' (Selected)' : ''}
              </option>
            ))}
          </select>

          <button
            type="button"
            data-testid="engine-conflict-only-toggle"
            aria-pressed={showConflictsOnly}
            onClick={onToggleConflictsOnly}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-mono border transition-colors cursor-pointer ${
              showConflictsOnly
                ? 'bg-amber-500/20 border-amber-400 text-amber-200 font-semibold'
                : 'bg-[#141311] hover:bg-[#2C2A26] border-[#312F2B] text-[#A6A29A] hover:text-[#ECEAE4]'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
            <span>
              {showConflictsOnly
                ? `Showing Conflicts Only (${engineComparison.conflictingUrlsCount})`
                : `Highlight Conflicts (${engineComparison.conflictingUrlsCount})`}
            </span>
          </button>
        </div>
      </div>

      <div
        data-testid="engine-conflict-detection-highlight"
        className={`px-3.5 sm:px-6 py-3 sm:py-3.5 border-b flex flex-wrap items-center justify-between gap-3 ${
          engineComparison.hasConflict
            ? 'bg-amber-950/35 border-amber-500/40'
            : 'bg-emerald-950/25 border-emerald-500/35'
        }`}
      >
        <div className="flex items-start gap-2.5 text-xs">
          {engineComparison.hasConflict ? (
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          ) : (
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          )}
          <div className="space-y-0.5">
            <span
              className={`font-mono font-semibold block ${
                engineComparison.hasConflict ? 'text-amber-300' : 'text-emerald-300'
              }`}
            >
              {engineComparison.hasConflict
                ? 'CONFLICT DETECTION ALERT — Divergent Engine URLs / Domains Found'
                : 'ENGINE CONSENSUS VERIFIED — Zero URL Conflicts'}
            </span>
            <p className="text-[#ECEAE4] leading-relaxed">
              {engineComparison.conflictSummary}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
          <span className="px-2.5 py-1 rounded bg-[#141311] border border-emerald-500/40 text-emerald-300">
            Corroborated URLs: <strong>{engineComparison.corroboratedUrlsCount}</strong>
          </span>
          <span className="px-2.5 py-1 rounded bg-[#141311] border border-amber-500/50 text-amber-300">
            Conflicting URLs: <strong>{engineComparison.conflictingUrlsCount}</strong>
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-[#312F2B]">
        <div
          data-testid="engine-comparison-gemini-col"
          className="p-3.5 sm:p-5 space-y-3.5 bg-[#1A1917]/50"
        >
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#2A2824]">
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-[#D97757] text-[#141311] text-[11px] font-mono font-bold">
                ENGINE A
              </span>
              <h3 className="text-xs font-mono font-semibold text-[#ECEAE4] uppercase">
                Gemini Multimodal Detective Output
              </h3>
            </div>
            <span className="text-[11px] font-mono text-[#A6A29A]">
              {engineComparison.geminiLinks.length} Grounded URL
              {engineComparison.geminiLinks.length === 1 ? '' : 's'}
            </span>
          </div>

          <div className="p-3 rounded bg-[#141311] border border-[#312F2B] space-y-1.5 text-xs">
            <p className="font-medium text-[#ECEAE4]">{engineComparison.geminiHeadline}</p>
            <p className="text-[11px] font-mono text-[#A6A29A]">
              Scene Clue: <span className="text-[#ECEAE4]">{engineComparison.geminiSceneClue}</span>
            </p>
            <p className="text-[11px] font-mono text-[#A6A29A]">
              OCR / Logo: <span className="text-[#D97757]">{engineComparison.geminiDetectedText}</span>
            </p>
          </div>

          <div className="space-y-2">
            {engineComparison.geminiLinks
              .filter((l) => !showConflictsOnly || l.status !== 'corroborated')
              .map((item, idx) => {
                const isConflict = item.status !== 'corroborated';
                return (
                  <div
                    key={`${item.normalizedUrl}_${idx}`}
                    data-testid={`engine-gemini-link-item-${idx}`}
                    className={`p-3 rounded-md border space-y-1.5 ${
                      isConflict
                        ? 'bg-amber-950/25 border-amber-500/60'
                        : 'bg-[#141311] border-[#312F2B]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${
                          item.status === 'corroborated'
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                            : 'bg-amber-500/20 text-amber-300 border border-amber-500/50'
                        }`}
                      >
                        {item.status === 'corroborated'
                          ? 'CORROBORATED BY BOTH ENGINES'
                          : 'CONFLICT / UNIQUE URL'}
                      </span>
                      <span className="text-[11px] font-mono text-[#D97757] font-semibold">
                        {item.domain}
                      </span>
                    </div>
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs font-medium text-[#ECEAE4] hover:text-[#D97757] flex items-center justify-between gap-2 transition-colors"
                    >
                      <span className="truncate">{item.title}</span>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    </a>
                  </div>
                );
              })}
          </div>
        </div>

        <div
          data-testid="engine-comparison-lens-col"
          className="p-3.5 sm:p-5 space-y-3.5 bg-[#1A1917]/50"
        >
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#2A2824]">
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-sky-400 text-[#141311] text-[11px] font-mono font-bold">
                ENGINE B
              </span>
              <h3 className="text-xs font-mono font-semibold text-[#ECEAE4] uppercase">
                Google Lens Visual Match Output
              </h3>
            </div>
            <span className="text-[11px] font-mono text-[#A6A29A]">
              {engineComparison.lensLinks.length} Visual Match
              {engineComparison.lensLinks.length === 1 ? '' : 'es'}
            </span>
          </div>

          <div className="p-3 rounded bg-[#141311] border border-[#312F2B] space-y-1.5 text-xs">
            <p className="font-medium text-[#ECEAE4]">{engineComparison.lensTopMatchTitle}</p>
            <p className="text-[11px] font-mono text-[#A6A29A]">
              Similarity: <span className="text-sky-300">{engineComparison.lensTopSimilarityScore}%</span> · Timecode: <span className="text-[#ECEAE4]">TC {engineComparison.formattedTime}</span>
            </p>
          </div>

          <div className="space-y-2">
            {engineComparison.lensLinks
              .filter((l) => !showConflictsOnly || l.status !== 'corroborated')
              .map((item, idx) => {
                const isConflict = item.status !== 'corroborated';
                return (
                  <div
                    key={`${item.normalizedUrl}_${idx}`}
                    data-testid={`engine-lens-link-item-${idx}`}
                    className={`p-3 rounded-md border space-y-1.5 ${
                      isConflict
                        ? 'bg-amber-950/25 border-amber-500/60'
                        : 'bg-[#141311] border-[#312F2B]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${
                          item.status === 'corroborated'
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                            : 'bg-amber-500/20 text-amber-300 border border-amber-500/50'
                        }`}
                      >
                        {item.status === 'corroborated'
                          ? 'CORROBORATED BY BOTH ENGINES'
                          : 'CONFLICT / UNIQUE URL'}
                      </span>
                      <span className="text-[11px] font-mono text-[#D97757] font-semibold">
                        {item.domain}
                      </span>
                    </div>
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs font-medium text-[#ECEAE4] hover:text-[#D97757] flex items-center justify-between gap-2 transition-colors"
                    >
                      <span className="truncate">{item.title}</span>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    </a>
                  </div>
                );
              })}
          </div>
        </div>
      </div>
    </section>
  );
};
