import React from 'react';
import { Activity, AlertTriangle, Film, ShieldCheck } from 'lucide-react';
import {
  ExtractedFrame,
  SyntheticAnomalyFrameAssessment,
  SyntheticAnomalyScanResult,
} from '../../types/frametrace';

interface ResultsAiDetectionCardProps {
  frames: ExtractedFrame[];
  syntheticAnomalyScan: SyntheticAnomalyScanResult;
  flaggedAnomalyAssessments: SyntheticAnomalyFrameAssessment[];
  authenticityScore: number;
  isAnomalyFlaggingEnabled: boolean;
  isAnomalyGalleryFilterActive: boolean;
  activeAnomalyThreshold: number;
  aiAnomalyJobState: {
    scannedFramesCount: number;
    totalFramesCount: number;
  };
  onRerunJob: () => void;
  onToggleGalleryFilter: () => void;
  onToggleAnomalyScan: () => void;
  onChangeAnomalyThreshold: (threshold: number) => void;
  onSeekToTimestamp?: (seconds: number) => void;
}

export const ResultsAiDetectionCard: React.FC<ResultsAiDetectionCardProps> = ({
  frames,
  syntheticAnomalyScan,
  flaggedAnomalyAssessments,
  authenticityScore,
  isAnomalyFlaggingEnabled,
  isAnomalyGalleryFilterActive,
  activeAnomalyThreshold,
  aiAnomalyJobState,
  onRerunJob,
  onToggleGalleryFilter,
  onToggleAnomalyScan,
  onChangeAnomalyThreshold,
  onSeekToTimestamp,
}) => {
  return (
    <section
      id="anomaly-gallery"
      data-testid="results-dashboard-settings-bar"
      aria-label="Simple AI Detection Tool"
      className="bg-[#22211E] border border-[#312F2B] rounded-lg overflow-hidden divide-y divide-[#312F2B]"
    >
      {/* Part 1: Clear AI Detection Verdict Header & 1-Click Toggle */}
      <div className="p-3.5 sm:p-5 bg-[#1A1917]/60 flex flex-wrap items-start justify-between gap-3 sm:gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`p-2.5 rounded-md border shrink-0 ${
              flaggedAnomalyAssessments.length === 0
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
                : 'bg-rose-500/20 border-rose-500/50 text-rose-300'
            }`}
          >
            {flaggedAnomalyAssessments.length === 0 ? (
              <ShieldCheck className="w-5 h-5" />
            ) : (
              <AlertTriangle className="w-5 h-5" />
            )}
          </div>
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-serif-editorial font-semibold text-[#ECEAE4]">
                AI Detection Tool — Is This Video Real or AI-Generated?
              </h3>
              <span
                data-testid="anomaly-overall-risk-badge"
                className={`px-2 py-0.5 rounded text-xs font-mono font-bold border ${
                  flaggedAnomalyAssessments.length === 0
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                    : syntheticAnomalyScan.overallSequenceRisk === 'High Manipulation Risk'
                      ? 'bg-rose-500/20 border-rose-400 text-rose-200'
                      : 'bg-amber-500/20 border-amber-400 text-amber-200'
                }`}
              >
                {flaggedAnomalyAssessments.length === 0
                  ? `Likely Real Video (${authenticityScore}% Authentic)`
                  : `${flaggedAnomalyAssessments.length} of ${syntheticAnomalyScan.totalFramesScanned} Frames Flagged for AI / Edits`}
              </span>
              <span
                data-testid="ai-anomaly-background-job-status"
                className="px-2 py-0.5 rounded text-[11px] font-mono bg-[#141311] border border-[#312F2B] text-[#A6A29A]"
              >
                {isAnomalyFlaggingEnabled
                  ? `Scanned ${aiAnomalyJobState.scannedFramesCount}/${aiAnomalyJobState.totalFramesCount} frames`
                  : 'AI Badges Off'}
              </span>
            </div>
            <p className="text-xs text-[#A6A29A] leading-relaxed max-w-3xl">
              Automatically checks every extracted keyframe for signs of AI generation, deepfake face swaps, or heavy visual edits. Turn on <strong>Show AI Badges on Keyframes</strong> to highlight suspicious frames in the filmstrip above.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAnomalyFlaggingEnabled && (
            <button
              type="button"
              data-testid="rerun-ai-anomaly-job-btn"
              onClick={onRerunJob}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#ECEAE4] bg-[#141311] hover:bg-[#2C2A26] border border-[#312F2B] rounded-md transition-colors cursor-pointer"
            >
              <Activity className="w-3.5 h-3.5 text-rose-400" />
              <span>Re-check Frames</span>
            </button>
          )}

          <button
            type="button"
            aria-pressed={isAnomalyGalleryFilterActive}
            data-testid="results-anomaly-gallery-toggle-btn"
            onClick={onToggleGalleryFilter}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
              isAnomalyGalleryFilterActive
                ? 'bg-rose-500/20 border-rose-500/70 text-rose-200 font-semibold'
                : 'bg-[#141311] hover:bg-[#2C2A26] border-[#312F2B] text-[#ECEAE4]'
            }`}
          >
            <Film className="w-3.5 h-3.5 text-rose-400 shrink-0" />
            <span>
              {isAnomalyGalleryFilterActive
                ? `Showing Flagged Frames Only (${flaggedAnomalyAssessments.length})`
                : `Show Flagged Frames in Filmstrip (${flaggedAnomalyAssessments.length})`}
            </span>
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={isAnomalyFlaggingEnabled}
            data-testid="results-dashboard-settings-ai-anomaly-toggle"
            onClick={onToggleAnomalyScan}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md border transition-colors cursor-pointer ${
              isAnomalyFlaggingEnabled
                ? 'bg-rose-500/20 border-rose-500/70 text-rose-200 font-semibold'
                : 'bg-[#141311] hover:bg-[#2C2A26] border-[#312F2B] text-[#A6A29A] hover:text-[#ECEAE4]'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 text-rose-400 shrink-0" />
            <span>
              {isAnomalyFlaggingEnabled
                ? 'AI Badges on Keyframes: ON'
                : 'Show AI Badges on Keyframes'}
            </span>
          </button>
        </div>
      </div>

      {/* Part 2: Simple 3-Stat Overview + Sensitivity Slider */}
      <div
        data-testid="results-dashboard-confidence-threshold-panel"
        className="p-3.5 sm:p-5 bg-[#1A1917]/30 grid grid-cols-1 lg:grid-cols-12 gap-3.5 sm:gap-4 items-center"
      >
        <div className="lg:col-span-7 grid grid-cols-3 gap-3">
          <div className="p-3 rounded-md bg-[#141311] border border-[#2A2824]">
            <span className="block text-[11px] text-[#A6A29A]">Overall Authenticity</span>
            <span className="text-lg font-mono font-bold text-emerald-400">
              {authenticityScore}% Real
            </span>
          </div>
          <div className="p-3 rounded-md bg-[#141311] border border-[#2A2824]">
            <span className="block text-[11px] text-[#A6A29A]">Clean / Real Frames</span>
            <span className="text-lg font-mono font-bold text-[#ECEAE4]">
              {Math.max(0, syntheticAnomalyScan.totalFramesScanned - syntheticAnomalyScan.flaggedFramesCount)} of {syntheticAnomalyScan.totalFramesScanned}
            </span>
          </div>
          <div className="p-3 rounded-md bg-[#141311] border border-[#2A2824]">
            <span className="block text-[11px] text-[#A6A29A]">Flagged for AI / Edits</span>
            <span
              data-testid="ai-anomaly-threshold-flagged-count"
              className={`text-lg font-mono font-bold ${
                syntheticAnomalyScan.flaggedFramesCount > 0 ? 'text-rose-400' : 'text-emerald-400'
              }`}
            >
              {syntheticAnomalyScan.flaggedFramesCount} Flagged
            </span>
          </div>
        </div>

        <div className="lg:col-span-5 p-3.5 rounded-md bg-[#141311] border border-[#2A2824] space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="ai-anomaly-confidence-threshold-input"
              className="text-xs font-semibold text-[#ECEAE4]"
            >
              Detection Sensitivity
            </label>
            <span
              data-testid="ai-anomaly-confidence-threshold-value"
              className="px-2 py-0.5 rounded bg-[#22211E] border border-[#312F2B] text-[11px] font-mono text-rose-300 font-semibold"
            >
              Flag if AI Risk ≥ {activeAnomalyThreshold}% (
              {activeAnomalyThreshold >= 75
                ? 'Strict'
                : activeAnomalyThreshold >= 54
                  ? 'Balanced'
                  : 'Sensitive'}
              )
            </span>
          </div>
          <div className="flex items-center gap-2.5">
            <span className="text-[11px] text-[#A6A29A]">More Sensitive</span>
            <input
              id="ai-anomaly-confidence-threshold-input"
              type="range"
              min={30}
              max={95}
              step={1}
              value={activeAnomalyThreshold}
              aria-label="AI Detection Sensitivity Threshold"
              data-testid="ai-anomaly-confidence-threshold-slider"
              onChange={(e) => onChangeAnomalyThreshold(Number(e.target.value))}
              className="flex-1 accent-rose-500 cursor-pointer h-1.5 bg-[#22211E] rounded-lg"
            />
            <span className="text-[11px] text-[#A6A29A]">Stricter</span>
          </div>
        </div>
      </div>

      {/* Part 3: Simple Frame-by-Frame AI Check Results */}
      <div data-testid="results-anomaly-gallery-view" className="p-3.5 sm:p-5 space-y-3.5 sm:space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-xs font-mono uppercase tracking-wider text-[#ECEAE4] font-semibold">
              Frame-by-Frame AI Check ({syntheticAnomalyScan.assessments.length} Keyframes)
            </h4>
            <span
              data-testid="anomaly-gallery-status-badge"
              className="px-2 py-0.5 rounded bg-[#141311] border border-[#312F2B] text-[11px] font-mono text-[#A6A29A]"
            >
              {flaggedAnomalyAssessments.length} Flagged ·{' '}
              {Math.max(0, syntheticAnomalyScan.totalFramesScanned - flaggedAnomalyAssessments.length)} Authentic
            </span>
          </div>

          <button
            type="button"
            data-testid="anomaly-gallery-filter-filmstrip-btn"
            aria-pressed={isAnomalyGalleryFilterActive}
            onClick={onToggleGalleryFilter}
            className="text-xs font-mono text-[#D97757] hover:text-[#E28769] underline underline-offset-4 cursor-pointer"
          >
            {isAnomalyGalleryFilterActive
              ? `Show All ${frames.length} Frames in Filmstrip`
              : `Filter Filmstrip to Flagged Frames (${flaggedAnomalyAssessments.length})`}
          </button>
        </div>

        <div
          data-testid="anomaly-gallery-grid"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5"
        >
          {syntheticAnomalyScan.assessments.map((assessment) => {
            const frameObj = frames.find((f) => f.id === assessment.frameId);
            if (!frameObj) return null;
            const isFlagged = assessment.isFlaggedAnomaly;
            const realScore = Math.max(5, 100 - assessment.combinedAnomalyRiskScore);

            return (
              <div
                key={assessment.frameId}
                data-testid={
                  isFlagged
                    ? `anomaly-gallery-card-${assessment.frameIndex}`
                    : `results-anomaly-frame-card-${assessment.frameIndex}`
                }
                data-flagged={isFlagged ? 'true' : 'false'}
                className={`rounded-md border p-3.5 flex flex-col justify-between gap-3 transition-colors ${
                  isFlagged
                    ? 'bg-[#191314] border-rose-500/70'
                    : 'bg-[#161513] border-[#312F2B]'
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => onSeekToTimestamp?.(assessment.timestamp)}
                      title={`Jump video to ${assessment.formattedTime}`}
                      className="relative w-24 h-14 rounded bg-black border border-[#312F2B] overflow-hidden shrink-0 cursor-pointer group"
                    >
                      <img
                        src={frameObj.dataUrl}
                        alt={`Frame #${assessment.frameIndex + 1} at ${assessment.formattedTime}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                      />
                      <span className="absolute bottom-1 right-1 px-1 py-0.2 rounded bg-black/80 text-[9px] font-mono text-[#ECEAE4]">
                        {assessment.formattedTime}
                      </span>
                    </button>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-xs font-mono font-bold text-[#ECEAE4]">
                          Frame #{String(assessment.frameIndex + 1).padStart(2, '0')}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${
                            isFlagged
                              ? 'bg-rose-500/20 border border-rose-400/60 text-rose-200'
                              : 'bg-emerald-500/15 border border-emerald-500/35 text-emerald-300'
                          }`}
                        >
                          {isFlagged ? 'Possible AI / Edit' : 'Looks Real'}
                        </span>
                      </div>

                      <p className="text-xs font-medium text-[#ECEAE4] truncate">
                        {frameObj.label || (isFlagged ? assessment.anomalyCategory : 'Consistent with original footage')}
                      </p>

                      <div className="flex items-center justify-between text-[11px] font-mono text-[#A6A29A]">
                        <span>
                          AI Risk:{' '}
                          <strong className={isFlagged ? 'text-rose-300' : 'text-[#ECEAE4]'}>
                            {assessment.combinedAnomalyRiskScore}%
                          </strong>
                        </span>
                        <span>
                          Real:{' '}
                          <strong className="text-emerald-300">{realScore}%</strong>
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="w-full h-1.5 rounded-full bg-[#22211E] overflow-hidden">
                    <div
                      style={{ width: `${assessment.combinedAnomalyRiskScore}%` }}
                      className={`h-full rounded-full ${
                        isFlagged ? 'bg-rose-500' : 'bg-emerald-500'
                      }`}
                    />
                  </div>

                  <p className="text-[11px] text-[#A6A29A] leading-snug">
                    {isFlagged
                      ? `Why flagged: ${assessment.anomalyCategory} (${assessment.forensicIndicators[0] || 'Unusual visual edge or color pattern'}).`
                      : 'No synthetic generation or splicing artifacts detected in this frame.'}
                  </p>
                </div>

                <button
                  type="button"
                  data-testid={`anomaly-gallery-focus-frame-btn-${assessment.frameIndex}`}
                  onClick={() => {
                    onSeekToTimestamp?.(assessment.timestamp);
                    const el = document.getElementById('filmstrip');
                    el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                  }}
                  className="w-full py-1.5 px-2.5 rounded bg-[#22211E] hover:bg-[#2C2A26] border border-[#312F2B] text-[#ECEAE4] text-xs font-medium transition-colors cursor-pointer"
                >
                  Jump to {assessment.formattedTime} in Video ↑
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
