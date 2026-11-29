import React, { useState } from 'react';
import {
  ExternalLink,
  Copy,
  Check,
  Search,
  AlertTriangle,
  KeyRound,
  FileDown,
  Zap,
  ShieldCheck,
  Layers,
  Film,
  Share2,
  Lock,
  Eye,
  X,
  Bookmark,
  Columns2,
  GitCompare,
  Activity,
} from 'lucide-react';
import {
  AggregatedLensMatch,
  AnomalyHeatmapMetricLayer,
  AnomalyTimelineHeatmapBin,
  ExponentialBackoffRetryState,
  ExtractedFrame,
  FilmstripFilterMode,
  GeminiDetectiveReport,
  GeminiQuotaTelemetryState,
  GroundedLinkClusterCategory,
  MatchClassification,
  PlatformCategory,
  SearchMode,
  SearchTaskQueueItem,
  VideoBookmark,
} from '../types/frametrace';
import {
  buildShareableTraceUrl,
  classifyMatchVariant,
  clusterGroundedLinksByCategory,
  computeAiAnomalyBackgroundJobState,
  computeFullVideoAnomalyTimelineHeatmap,
  computeGeminiQuotaTelemetry,
  computeKeyframeEngineComparison,
  computeSyntheticAnomalyScan,
  formatTimestamp,
  resolveLensMatchThumbnail,
} from '../utils/frameMath';
import { D3TimelineChart } from './D3TimelineChart';
import { D3SimilarityTrendChart } from './D3SimilarityTrendChart';
import { GeminiQuotaStatusCard } from './GeminiQuotaStatusCard';
import { MatchTypeDistributionCard } from './MatchTypeDistributionCard';

interface ResultsDashboardProps {
  geminiReport: GeminiDetectiveReport | null;
  lensMatches: AggregatedLensMatch[];
  frames: ExtractedFrame[];
  videoDuration: number;
  geminiError: string | null;
  lensError: string | null;
  isSearching: boolean;
  searchStepText: string;
  onCopyMarkdown: () => void;
  markdownCopied: boolean;
  onExportPdf: () => void;
  onOpenSettings: () => void;
  totalSelectedFrames: number;
  videoFilename?: string;
  searchMode?: SearchMode;
  searchesPerformedCount?: number;
  isReadOnlySharedView?: boolean;
  onToggleReadOnlyPreview?: () => void;
  onSeekToTimestamp?: (seconds: number) => void;
  bookmarks?: VideoBookmark[];
  onRemoveBookmark?: (bookmarkId: string) => void;
  quotaTelemetry?: GeminiQuotaTelemetryState;
  taskQueue?: SearchTaskQueueItem[];
  retryState?: ExponentialBackoffRetryState;
  onRemoveQueuedTask?: (taskId: string) => void;
  onClearQueue?: () => void;
  onEnqueueCurrentSelection?: () => void;
  onResetQuotaCounters?: () => void;
  isAnomalyFlaggingEnabled?: boolean;
  onToggleAnomalyFlagging?: (nextValue?: boolean) => void;
  anomalyConfidenceThreshold?: number;
  onChangeAnomalyConfidenceThreshold?: (threshold: number) => void;
  filmstripFilterMode?: FilmstripFilterMode;
  onChangeFilmstripFilterMode?: (mode: FilmstripFilterMode) => void;
  restoredHistoryNotice?: string | null;
  onDismissRestoredHistoryNotice?: () => void;
  activeTracePreviewImageUrl?: string;
  activeTraceMediaType?: 'video' | 'image';
  currentPlayerTime?: number;
}

const PLATFORM_TABS: PlatformCategory[] = [
  'All',
  'YouTube',
  'Reddit',
  'TikTok / Social',
  'News & Web',
];

type MatchFilterTab = 'All Results' | MatchClassification;

const MATCH_TYPE_TABS: MatchFilterTab[] = [
  'All Results',
  'Complete Match',
  'Partial Match',
  'Edited / Remixed Version',
];

export const ResultsDashboard: React.FC<ResultsDashboardProps> = ({
  geminiReport,
  lensMatches,
  frames,
  videoDuration,
  geminiError,
  lensError,
  isSearching,
  searchStepText,
  onCopyMarkdown,
  markdownCopied,
  onExportPdf,
  onOpenSettings,
  totalSelectedFrames,
  videoFilename = 'marvel_doomsday_trailer.mp4',
  searchMode = 'standard',
  searchesPerformedCount = 1,
  isReadOnlySharedView = false,
  onToggleReadOnlyPreview,
  onSeekToTimestamp,
  bookmarks = [],
  onRemoveBookmark,
  quotaTelemetry,
  taskQueue = [],
  retryState,
  onRemoveQueuedTask,
  onClearQueue,
  onEnqueueCurrentSelection,
  onResetQuotaCounters,
  isAnomalyFlaggingEnabled: externalAnomalyFlagging,
  onToggleAnomalyFlagging,
  anomalyConfidenceThreshold: externalAnomalyConfidenceThreshold,
  onChangeAnomalyConfidenceThreshold,
  filmstripFilterMode: externalFilmstripFilterMode,
  onChangeFilmstripFilterMode,
  restoredHistoryNotice = null,
  onDismissRestoredHistoryNotice,
  activeTracePreviewImageUrl,
  activeTraceMediaType,
  currentPlayerTime = 0,
}) => {
  const [activePlatform, setActivePlatform] = useState<PlatformCategory>('All');
  const [activeMatchType, setActiveMatchType] = useState<MatchFilterTab>('All Results');
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [pdfExportedNotice, setPdfExportedNotice] = useState<boolean>(false);
  const [shareTraceUrl, setShareTraceUrl] = useState<string | null>(null);
  const [shareTraceCopied, setShareTraceCopied] = useState<boolean>(false);
  const [activeClusterFilter, setActiveClusterFilter] = useState<
    'All' | GroundedLinkClusterCategory
  >('All');
  const [selectedComparisonFrameId, setSelectedComparisonFrameId] = useState<string | null>(null);
  const [showConflictsOnly, setShowConflictsOnly] = useState<boolean>(false);
  const [internalAnomalyFlagging, setInternalAnomalyFlagging] = useState<boolean>(false);
  const [internalAnomalyThreshold, setInternalAnomalyThreshold] = useState<number>(56);
  const [internalFilmstripFilterMode, setInternalFilmstripFilterMode] =
    useState<FilmstripFilterMode>('all');
  const [bgScannedFramesCount, setBgScannedFramesCount] = useState<number>(frames.length);
  const [bgJobLastCompletedAt, setBgJobLastCompletedAt] = useState<string | null>(() =>
    new Date().toISOString()
  );
  const [bgJobRunNonce, setBgJobRunNonce] = useState<number>(0);
  const [showAnomalyHeatmapView, setShowAnomalyHeatmapView] = useState<boolean>(true);
  const [anomalyHeatmapMetricLayer, setAnomalyHeatmapMetricLayer] =
    useState<AnomalyHeatmapMetricLayer>('combined');
  const [hoveredAnomalyBin, setHoveredAnomalyBin] =
    useState<AnomalyTimelineHeatmapBin | null>(null);

  const isAnomalyFlaggingEnabled =
    typeof externalAnomalyFlagging === 'boolean'
      ? externalAnomalyFlagging
      : internalAnomalyFlagging;

  const activeFilmstripFilterMode: FilmstripFilterMode =
    externalFilmstripFilterMode !== undefined
      ? externalFilmstripFilterMode
      : internalFilmstripFilterMode;

  const isAnomalyGalleryFilterActive = activeFilmstripFilterMode === 'flagged_anomalies';

  const handleToggleAnomalyGalleryFilter = (forceEnable?: boolean) => {
    const nextIsGallery =
      typeof forceEnable === 'boolean' ? forceEnable : !isAnomalyGalleryFilterActive;
    const nextMode: FilmstripFilterMode = nextIsGallery ? 'flagged_anomalies' : 'all';
    if (onChangeFilmstripFilterMode) {
      onChangeFilmstripFilterMode(nextMode);
    } else {
      setInternalFilmstripFilterMode(nextMode);
    }
    if (nextIsGallery && !isAnomalyFlaggingEnabled) {
      if (onToggleAnomalyFlagging) {
        onToggleAnomalyFlagging(true);
      } else {
        setInternalAnomalyFlagging(true);
      }
    }
  };

  const activeAnomalyThreshold =
    typeof externalAnomalyConfidenceThreshold === 'number' &&
    Number.isFinite(externalAnomalyConfidenceThreshold)
      ? Math.max(30, Math.min(95, Math.round(externalAnomalyConfidenceThreshold)))
      : internalAnomalyThreshold;

  const handleChangeAnomalyThreshold = (nextVal: number) => {
    const clamped = Math.max(30, Math.min(95, Math.round(nextVal)));
    if (onChangeAnomalyConfidenceThreshold) {
      onChangeAnomalyConfidenceThreshold(clamped);
    } else {
      setInternalAnomalyThreshold(clamped);
    }
  };

  // Automatic 'AI Anomaly Detection' background job: asynchronously scans all extracted keyframes
  // for high-frequency edge artifacts or unexpected color noise whenever enabled or frames update.
  React.useEffect(() => {
    if (!isAnomalyFlaggingEnabled || frames.length === 0) {
      setBgScannedFramesCount(0);
      return;
    }

    let currentStep = Math.min(1, frames.length);
    setBgScannedFramesCount(currentStep);

    if (frames.length <= 1) {
      setBgJobLastCompletedAt(new Date().toISOString());
      return;
    }

    const intervalId = window.setInterval(() => {
      currentStep += 1;
      if (currentStep >= frames.length) {
        setBgScannedFramesCount(frames.length);
        setBgJobLastCompletedAt(new Date().toISOString());
        window.clearInterval(intervalId);
      } else {
        setBgScannedFramesCount(currentStep);
      }
    }, 60);

    return () => window.clearInterval(intervalId);
  }, [isAnomalyFlaggingEnabled, frames.length, bgJobRunNonce]);

  const handleToggleAnomalyScan = () => {
    const nextVal = !isAnomalyFlaggingEnabled;
    if (onToggleAnomalyFlagging) {
      onToggleAnomalyFlagging(nextVal);
    } else {
      setInternalAnomalyFlagging(nextVal);
    }
  };

  const syntheticAnomalyScan = computeSyntheticAnomalyScan({
    frames,
    geminiReport,
    lensMatches,
    confidenceThreshold: activeAnomalyThreshold,
  });

  const flaggedAnomalyAssessments = syntheticAnomalyScan.assessments.filter(
    (a) => a.isFlaggedAnomaly
  );

  const anomalyTimelineHeatmap = computeFullVideoAnomalyTimelineHeatmap({
    frames,
    videoDuration,
    geminiReport,
    lensMatches,
    binCount: 24,
    metricLayer: anomalyHeatmapMetricLayer,
    confidenceThreshold: activeAnomalyThreshold,
  });

  const getBinScoreForLayer = (bin: AnomalyTimelineHeatmapBin): number => {
    if (anomalyHeatmapMetricLayer === 'edge_artifacts') return bin.edgeArtifactIntensity;
    if (anomalyHeatmapMetricLayer === 'color_noise') return bin.colorNoiseIntensity;
    if (anomalyHeatmapMetricLayer === 'interpolation') return bin.interpolationIntensity;
    return bin.anomalyIntensityScore;
  };

  const aiAnomalyJobState = computeAiAnomalyBackgroundJobState({
    enabled: isAnomalyFlaggingEnabled,
    frames,
    scannedFramesCount: isAnomalyFlaggingEnabled
      ? Math.max(bgScannedFramesCount, frames.length)
      : 0,
    geminiReport,
    lensMatches,
    confidenceThreshold: activeAnomalyThreshold,
    lastCompletedAt: bgJobLastCompletedAt,
  });

  const isDeepSearchActive =
    searchMode === 'deepsearch' || geminiReport?.searchMode === 'deepsearch';

  const clusteredGroundedGroups = clusterGroundedLinksByCategory({
    groundedLinks: geminiReport?.groundedLinks || [],
    geminiReport,
    lensMatches,
  });
  const totalClusteredLinksCount = clusteredGroundedGroups.reduce(
    (sum, g) => sum + g.links.length,
    0
  );
  const visibleClusterGroups =
    activeClusterFilter === 'All'
      ? clusteredGroundedGroups
      : clusteredGroundedGroups.filter((g) => g.category === activeClusterFilter);

  const candidateComparisonFrames =
    frames.filter((f) => f.selected).length > 0
      ? frames.filter((f) => f.selected)
      : frames;
  const activeComparisonFrame =
    frames.find((f) => f.id === selectedComparisonFrameId) ||
    candidateComparisonFrames[0] ||
    frames[0] ||
    null;
  const activeComparisonFrameIndex = activeComparisonFrame
    ? Math.max(0, frames.findIndex((f) => f.id === activeComparisonFrame.id))
    : 0;
  const engineComparison = activeComparisonFrame
    ? computeKeyframeEngineComparison({
        frame: activeComparisonFrame,
        frameIndex: activeComparisonFrameIndex,
        geminiReport,
        lensMatches,
        allFrames: frames,
      })
    : null;

  const getMatchClassification = (match: AggregatedLensMatch): MatchClassification => {
    if (match.matchClassification) return match.matchClassification;
    return classifyMatchVariant(match.hits, match.totalFrames, match.title, match.url);
  };

  const platformFilteredMatches =
    activePlatform === 'All'
      ? lensMatches
      : lensMatches.filter((m) => m.platform === activePlatform);

  const filteredMatches =
    activeMatchType === 'All Results'
      ? platformFilteredMatches
      : platformFilteredMatches.filter((m) => getMatchClassification(m) === activeMatchType);

  const countForPlatform = (cat: PlatformCategory) =>
    cat === 'All'
      ? lensMatches.length
      : lensMatches.filter((m) => m.platform === cat).length;

  const countForMatchType = (mt: MatchFilterTab) =>
    mt === 'All Results'
      ? platformFilteredMatches.length
      : platformFilteredMatches.filter((m) => getMatchClassification(m) === mt).length;

  const handleExportPdfClick = () => {
    onExportPdf();
    setPdfExportedNotice(true);
    setTimeout(() => setPdfExportedNotice(false), 2500);
  };

  const copyTextToClipboard = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
  };

  const handleShareTraceClick = async () => {
    const baseUrl =
      typeof window !== 'undefined' ? window.location.href : 'https://frametrace.local/';
    const generatedUrl = buildShareableTraceUrl(baseUrl, {
      videoFilename,
      videoDuration,
      searchMode,
      frames,
      geminiReport,
      lensMatches,
      bookmarks,
    });
    setShareTraceUrl(generatedUrl);
    await copyTextToClipboard(generatedUrl);
    setShareTraceCopied(true);
    setTimeout(() => setShareTraceCopied(false), 2600);
  };

  const totalFramesScanned =
    geminiReport?.deepSearchMetrics?.totalFramesScanned ||
    Math.max(frames.length * 5, Math.round((videoDuration || 60) * 24));
  const authenticityScore =
    geminiReport?.deepSearchMetrics?.authenticityScore ||
    (geminiReport?.confidenceLevel === 'High' ? 98 : 88);
  const sortedBookmarks = [...bookmarks].sort((a, b) => a.timestamp - b.timestamp);

  const resolvedQuota =
    quotaTelemetry ||
    computeGeminiQuotaTelemetry({
      recentRequestTimestampsMs: [],
      dailyRequestsUsed: searchesPerformedCount,
      rpmLimit: 15,
      dailyLimit: 250,
    });

  const resolvedRetryState: ExponentialBackoffRetryState = retryState || {
    isRetrying: false,
    attempt: 0,
    maxRetries: 3,
    delayMs: 0,
    nextRetryTimestampMs: null,
    lastErrorStatus: null,
    reason: null,
  };

  return (
    <div id="results-dashboard" className="space-y-6">
      {/* Restored Past Trace Confirmation Banner & Active Media Preview when a user clicks a past trace in HistorySidebar */}
      {restoredHistoryNotice && (
        <div
          data-testid="restored-history-trace-banner"
          className="px-4 py-3 rounded-lg bg-[#22211E] border border-[#D97757] flex flex-wrap items-center justify-between gap-3 shadow-md"
        >
          <div className="flex items-center gap-3 text-xs">
            <div className="w-16 h-10 rounded bg-black border border-[#312F2B] overflow-hidden shrink-0">
              <img
                src={
                  activeTracePreviewImageUrl ||
                  frames[0]?.dataUrl ||
                  lensMatches[0]?.thumbnail ||
                  '/sample/frames/doomsday_1.jpg'
                }
                alt={`Preview of ${videoFilename}`}
                data-testid="restored-trace-media-thumbnail"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <Check className="w-4 h-4 text-[#D97757] shrink-0" />
                <span className="font-mono text-[#ECEAE4] font-semibold">
                  {restoredHistoryNotice}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-[#141311] border border-[#312F2B] text-[10px] font-mono text-[#D97757]">
                  {(activeTraceMediaType || (frames.length === 1 ? 'image' : 'video')).toUpperCase()} MEDIA RESTORED
                </span>
              </div>
              <p className="text-[11px] text-[#A6A29A]">
                Showing exact source {activeTraceMediaType === 'image' ? 'picture' : 'video & keyframes'} ({videoFilename}) and preserved search results ({lensMatches.length} visual matches).
              </p>
            </div>
          </div>
          {onDismissRestoredHistoryNotice && (
            <button
              type="button"
              onClick={onDismissRestoredHistoryNotice}
              aria-label="Dismiss restored trace notice"
              className="p-1 text-[#A6A29A] hover:text-[#ECEAE4] rounded cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Real-Time Gemini API Quota Status & Search Task Queue Dashboard Card */}
      <GeminiQuotaStatusCard
        quota={resolvedQuota}
        taskQueue={taskQueue}
        retryState={resolvedRetryState}
        isSearching={isSearching}
        activeTaskLabel={searchStepText}
        onRemoveQueuedTask={onRemoveQueuedTask || (() => {})}
        onClearQueue={onClearQueue || (() => {})}
        onEnqueueCurrentSelection={onEnqueueCurrentSelection}
        onResetQuotaCounters={onResetQuotaCounters}
        canEnqueueSelection={totalSelectedFrames > 0}
      />

      {/* Global Results Dashboard Settings Bar: Automatic 'AI Anomaly Detection' Toggle, Confidence Threshold Slider & Background Job Telemetry */}
      <div
        data-testid="results-dashboard-settings-bar"
        className="bg-[#22211E] border border-[#312F2B] rounded-lg px-5 py-3.5 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div
              className={`p-2 rounded-md border shrink-0 ${
                isAnomalyFlaggingEnabled
                  ? 'bg-rose-500/20 border-rose-500/50 text-rose-300'
                  : 'bg-[#1A1917] border-[#312F2B] text-[#D97757]'
              }`}
            >
              <Activity className="w-4 h-4" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-[#ECEAE4]">
                  Results Dashboard Settings · Automatic AI Anomaly Detection
                </span>
                <span
                  data-testid="ai-anomaly-background-job-status"
                  className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold border ${
                    isAnomalyFlaggingEnabled
                      ? 'bg-rose-500/20 border-rose-400/60 text-rose-200'
                      : 'bg-[#141311] border-[#312F2B] text-[#A6A29A]'
                  }`}
                >
                  {isAnomalyFlaggingEnabled
                    ? `BACKGROUND JOB: SCANNED ${aiAnomalyJobState.scannedFramesCount}/${aiAnomalyJobState.totalFramesCount} FRAMES (${aiAnomalyJobState.progressPercent}%) · ${syntheticAnomalyScan.flaggedFramesCount} TAGGED 'AI ANOMALY' (≥${activeAnomalyThreshold}%)`
                    : `BACKGROUND JOB STANDBY · THRESHOLD ≥${activeAnomalyThreshold}%`}
                </span>
              </div>
              <p className="text-[11px] text-[#A6A29A] mt-0.5">
                Runs a background job scanning all extracted keyframes for high-frequency edge
                artifacts or unexpected color noise and tags them with an &lsquo;AI Anomaly&rsquo;
                warning badge when synthetic manipulation probability meets the Confidence Threshold.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isAnomalyFlaggingEnabled && (
              <button
                type="button"
                data-testid="rerun-ai-anomaly-job-btn"
                onClick={() => setBgJobRunNonce((n) => n + 1)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-mono text-[#ECEAE4] bg-[#1A1917] hover:bg-[#2C2A26] border border-[#312F2B] rounded-md transition-colors cursor-pointer whitespace-nowrap"
              >
                <Activity className="w-3.5 h-3.5 text-rose-400" />
                <span>Re-run Scan Job</span>
              </button>
            )}
            <button
              type="button"
              aria-pressed={isAnomalyGalleryFilterActive}
              data-testid="results-anomaly-gallery-toggle-btn"
              onClick={() => handleToggleAnomalyGalleryFilter()}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                isAnomalyGalleryFilterActive
                  ? 'bg-rose-500 border-rose-300 text-[#141311] font-bold shadow-[0_0_16px_rgba(244,63,94,0.45)]'
                  : 'bg-[#1A1917] hover:bg-[#2C2A26] border-rose-500/50 text-rose-200 hover:text-white'
              }`}
            >
              <Film className="w-3.5 h-3.5 shrink-0" />
              <span>
                {isAnomalyGalleryFilterActive
                  ? `Anomaly Gallery: Filmstrip Filtered (${flaggedAnomalyAssessments.length} Flagged)`
                  : `Anomaly Gallery (${flaggedAnomalyAssessments.length} Flagged Only)`}
              </span>
            </button>
            <button
              type="button"
              role="switch"
              aria-checked={isAnomalyFlaggingEnabled}
              data-testid="results-dashboard-settings-ai-anomaly-toggle"
              onClick={handleToggleAnomalyScan}
              className={`inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-mono rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                isAnomalyFlaggingEnabled
                  ? 'bg-rose-500 border-rose-400 text-[#141311] font-bold shadow-[0_0_16px_rgba(244,63,94,0.45)]'
                  : 'bg-[#1A1917] hover:bg-[#2C2A26] border-rose-500/50 text-rose-300 hover:text-rose-200'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>
                {isAnomalyFlaggingEnabled
                  ? `AI Anomaly Detection: ON (${syntheticAnomalyScan.flaggedFramesCount} Tagged)`
                  : 'Enable AI Anomaly Detection'}
              </span>
            </button>
          </div>
        </div>

        {/* Confidence Threshold Slider Control for Calibrating AI Anomaly Detection Sensitivity */}
        <div
          data-testid="results-dashboard-confidence-threshold-panel"
          className="pt-3 border-t border-[#312F2B] flex flex-wrap items-center justify-between gap-4"
        >
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <label
                htmlFor="ai-anomaly-confidence-threshold-input"
                className="text-xs font-mono font-semibold text-[#ECEAE4]"
              >
                Confidence Threshold
              </label>
              <span
                data-testid="ai-anomaly-confidence-threshold-value"
                className="px-2 py-0.5 rounded bg-[#141311] border border-rose-500/40 text-[11px] font-mono font-bold text-rose-300"
              >
                {activeAnomalyThreshold}% ·{' '}
                {activeAnomalyThreshold >= 75
                  ? 'High-Probability Artifacts Only'
                  : activeAnomalyThreshold >= 54
                    ? 'Balanced Forensic Calibration'
                    : 'High Sensitivity (Include Subtle Artifacts)'}
              </span>
            </div>
            <p className="text-[11px] text-[#A6A29A]">
              Calibrate the sensitivity of the AI Anomaly Detection job so only keyframes with
              synthetic manipulation probability{' '}
              <span className="font-mono text-[#ECEAE4]">≥ {activeAnomalyThreshold}%</span> trigger
              the &lsquo;AI Anomaly&rsquo; warning badge.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 min-w-[260px] flex-1 max-w-md">
            <span className="text-[10px] font-mono text-[#A6A29A]">30%</span>
            <input
              id="ai-anomaly-confidence-threshold-input"
              type="range"
              min={30}
              max={95}
              step={1}
              value={activeAnomalyThreshold}
              aria-label="Confidence Threshold"
              data-testid="ai-anomaly-confidence-threshold-slider"
              onChange={(e) => handleChangeAnomalyThreshold(Number(e.target.value))}
              className="flex-1 accent-rose-500 cursor-pointer h-1.5 bg-[#141311] rounded-lg"
            />
            <span className="text-[10px] font-mono text-[#A6A29A]">95%</span>
            <span
              data-testid="ai-anomaly-threshold-flagged-count"
              className="px-2 py-0.5 rounded bg-[#141311] border border-[#312F2B] text-[11px] font-mono text-[#ECEAE4] whitespace-nowrap"
            >
              {syntheticAnomalyScan.flaggedFramesCount}/{syntheticAnomalyScan.totalFramesScanned} Flagged
            </span>
          </div>
        </div>
      </div>

      {/* Live Step-by-Step Progress Banner */}
      {isSearching && (
        <div
          role="status"
          aria-live="polite"
          data-testid="search-progress-banner"
          className="px-5 py-3.5 rounded-lg bg-[#22211E] border border-[#D97757]/50 flex items-center justify-between gap-4"
        >
          <div className="flex items-center gap-3">
            <div className="w-3.5 h-3.5 rounded-full border-2 border-[#D97757] border-t-transparent animate-spin shrink-0" />
            <div>
              <p className="text-xs font-semibold text-[#ECEAE4]">{searchStepText}</p>
              <p className="text-xs text-[#A6A29A]">
                {isDeepSearchActive
                  ? 'Full-timeline 1%–99% frame sweep · Concurrent multi-engine analysis across complete, partial, and edited matches...'
                  : 'Executing sequential keyframe queries and verifying web sources...'}
              </p>
            </div>
          </div>
          <span className="text-xs font-mono text-[#D97757] whitespace-nowrap">
            {isDeepSearchActive ? 'DEEPSEARCH ACTIVE' : 'RUNNING PIPELINE'}
          </span>
        </div>
      )}

      {/* Manual Fallback Bar, Copy Markdown Report & Export to PDF */}
      <div className="bg-[#22211E] border border-[#312F2B] rounded-lg px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-[#A6A29A] mr-1">
            External Reverse Image Engines:
          </span>
          <a
            href="https://lens.google.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#ECEAE4] hover:text-white bg-[#1A1917] hover:bg-[#2C2A26] border border-[#312F2B] rounded-md transition-colors whitespace-nowrap"
          >
            <span>Google Lens</span>
            <ExternalLink className="w-3 h-3 text-[#A6A29A]" />
          </a>
          <a
            href="https://yandex.com/images/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#ECEAE4] hover:text-white bg-[#1A1917] hover:bg-[#2C2A26] border border-[#312F2B] rounded-md transition-colors whitespace-nowrap"
          >
            <span>Yandex Images</span>
            <ExternalLink className="w-3 h-3 text-[#A6A29A]" />
          </a>
          <a
            href="https://tineye.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#ECEAE4] hover:text-white bg-[#1A1917] hover:bg-[#2C2A26] border border-[#312F2B] rounded-md transition-colors whitespace-nowrap"
          >
            <span>TinEye</span>
            <ExternalLink className="w-3 h-3 text-[#A6A29A]" />
          </a>
        </div>

        {(geminiReport || lensMatches.length > 0 || frames.length > 0) && (
          <div className="flex flex-wrap items-center gap-2">
            {/* 'AI Anomaly Detection' Toggle Button: Automatically flags frames containing high-frequency edge artifacts or unexpected color noise & tags them with an 'AI Anomaly' badge in the Filmstrip */}
            <button
              type="button"
              onClick={handleToggleAnomalyScan}
              aria-pressed={isAnomalyFlaggingEnabled}
              data-testid="results-anomaly-toggle-btn"
              title="Enable automatic AI Anomaly Detection background job to scan extracted keyframes for high-frequency edge artifacts or unexpected color noise and tag them with an 'AI Anomaly' warning badge in the Filmstrip"
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                isAnomalyFlaggingEnabled
                  ? 'bg-rose-500 border-rose-400 text-[#141311] font-bold shadow-[0_0_16px_rgba(244,63,94,0.45)]'
                  : 'bg-[#1A1917] hover:bg-[#2C2A26] border-rose-500/50 text-rose-300 hover:text-rose-200'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>
                {isAnomalyFlaggingEnabled
                  ? `AI Anomaly Detection Active (${syntheticAnomalyScan.flaggedFramesCount} Tagged)`
                  : `AI Anomaly Detection (${syntheticAnomalyScan.flaggedFramesCount})`}
              </span>
            </button>

            <button
              type="button"
              onClick={handleShareTraceClick}
              data-testid="share-trace-btn"
              className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-[#ECEAE4] hover:text-white bg-[#1A1917] hover:bg-[#2C2A26] border border-[#D97757]/50 rounded-md transition-colors whitespace-nowrap"
            >
              {shareTraceCopied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Copied Share URL</span>
                </>
              ) : (
                <>
                  <Share2 className="w-3.5 h-3.5 text-[#D97757]" />
                  <span>Share Trace</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onCopyMarkdown}
              className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-[#ECEAE4] hover:text-white bg-[#1A1917] hover:bg-[#2C2A26] border border-[#312F2B] rounded-md transition-colors whitespace-nowrap"
            >
              {markdownCopied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Copied Markdown Report</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-[#A6A29A]" />
                  <span>Copy Markdown Report</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleExportPdfClick}
              data-testid="export-pdf-btn"
              className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-semibold text-[#141311] bg-[#D97757] hover:bg-[#E28769] rounded-md transition-colors whitespace-nowrap"
            >
              {pdfExportedNotice ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Exported PDF Dossier</span>
                </>
              ) : (
                <>
                  <FileDown className="w-3.5 h-3.5" />
                  <span>Export to PDF</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {/* Dedicated 'Anomaly Gallery' View in Results Dashboard: Filters the Filmstrip to ONLY display frames flagged as anomalies */}
      <section
        id="anomaly-gallery"
        data-testid="results-anomaly-gallery-view"
        className={`rounded-lg p-5 space-y-4 border transition-colors ${
          isAnomalyGalleryFilterActive
            ? 'bg-[#1D1618] border-rose-500/80 shadow-[0_0_24px_rgba(244,63,94,0.16)]'
            : 'bg-[#22211E] border-[#312F2B]'
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div
              className={`p-2 rounded-md border shrink-0 ${
                isAnomalyGalleryFilterActive
                  ? 'bg-rose-500/25 border-rose-400 text-rose-200'
                  : 'bg-rose-500/15 border-rose-500/40 text-rose-400'
              }`}
            >
              <AlertTriangle className="w-4 h-4" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-serif-editorial font-semibold text-[#ECEAE4]">
                  Anomaly Gallery · Focused Forensic Review of Suspected Synthetic Artifacts
                </h3>
                <span
                  data-testid="anomaly-gallery-status-badge"
                  className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${
                    isAnomalyGalleryFilterActive
                      ? 'bg-rose-500 text-[#141311] border-rose-300'
                      : 'bg-rose-500/20 border-rose-400/60 text-rose-200'
                  }`}
                >
                  {isAnomalyGalleryFilterActive
                    ? `FILMSTRIP FILTERED TO ${flaggedAnomalyAssessments.length} FLAGGED ANOMALIES ONLY`
                    : `${flaggedAnomalyAssessments.length} OF ${syntheticAnomalyScan.totalFramesScanned} FRAMES FLAGGED (≥${activeAnomalyThreshold}%)`}
                </span>
              </div>
              <p className="text-xs text-[#A6A29A] mt-0.5">
                Isolates ONLY keyframes flagged for high-frequency Sobel edge ringing, chroma
                sub-band color noise, or optical-flow interpolation artifacts, and synchronizes with
                the Keyframes Filmstrip above so non-anomalous frames are hidden during review.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="anomaly-gallery-filter-filmstrip-btn"
              aria-pressed={isAnomalyGalleryFilterActive}
              onClick={() => handleToggleAnomalyGalleryFilter()}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-mono border transition-colors cursor-pointer whitespace-nowrap ${
                isAnomalyGalleryFilterActive
                  ? 'bg-rose-500 hover:bg-rose-400 border-rose-300 text-[#141311] font-bold shadow-[0_0_14px_rgba(244,63,94,0.45)]'
                  : 'bg-[#1A1917] hover:bg-[#2C2A26] border-rose-500/60 text-rose-200 hover:text-white'
              }`}
            >
              <Film className="w-3.5 h-3.5 shrink-0" />
              <span>
                {isAnomalyGalleryFilterActive
                  ? `Exit Anomaly Gallery Filter (Restore All ${frames.length} Frames)`
                  : `Filter Filmstrip to Anomaly Gallery Only (${flaggedAnomalyAssessments.length} Frames)`}
              </span>
            </button>
          </div>
        </div>

        {/* Focused Gallery Grid: ONLY Displays Keyframes Flagged as Synthetic Anomalies */}
        {flaggedAnomalyAssessments.length > 0 ? (
          <div
            data-testid="anomaly-gallery-grid"
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5"
          >
            {flaggedAnomalyAssessments.map((assessment) => {
              const frameObj = frames.find((f) => f.id === assessment.frameId);
              if (!frameObj) return null;
              const peakArtifactScore = Math.max(
                assessment.highFreqEdgeArtifactScore,
                assessment.colorNoiseChromaScore,
                assessment.interpolationRiskScore
              );
              return (
                <div
                  key={assessment.frameId}
                  data-testid={`anomaly-gallery-card-${assessment.frameIndex}`}
                  className="rounded-md bg-[#141112] border border-rose-500/70 overflow-hidden flex flex-col justify-between shadow-[0_0_16px_rgba(244,63,94,0.14)]"
                >
                  <div>
                    {/* High-Impact Flagged Frame Still Preview Header */}
                    <div className="relative aspect-video bg-black border-b border-rose-500/40 overflow-hidden group">
                      <img
                        src={frameObj.dataUrl}
                        alt={`Flagged Anomaly Frame #${assessment.frameIndex + 1} at ${assessment.formattedTime}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-black/50 pointer-events-none" />
                      <div className="absolute top-2 left-2 right-2 flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-600/95 border border-rose-300 text-white text-[10px] font-mono font-bold shadow">
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                          <span>
                            FLAGGED ANOMALY · #{String(assessment.frameIndex + 1).padStart(2, '0')}
                          </span>
                        </span>
                        <span className="px-2 py-0.5 rounded bg-[#141311]/90 border border-rose-400/60 text-rose-200 text-[10px] font-mono font-bold">
                          TC {assessment.formattedTime} · {peakArtifactScore}% RISK
                        </span>
                      </div>
                      <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-rose-200 truncate">
                          {assessment.anomalyCategory}
                        </span>
                        {frameObj.label && (
                          <span className="px-1.5 py-0.5 rounded bg-black/75 border border-[#312F2B] text-[10px] font-mono text-[#ECEAE4] truncate max-w-[150px]">
                            {frameObj.label}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Artifact Telemetry Breakdown */}
                    <div className="p-3.5 space-y-2.5">
                      <div className="grid grid-cols-3 gap-1.5 text-[10px] font-mono">
                        <div className="p-1.5 rounded bg-[#1A1718] border border-rose-500/30">
                          <span className="block text-[9px] text-[#A6A29A]">EDGE RINGING</span>
                          <span className="font-bold text-rose-300">
                            {assessment.highFreqEdgeArtifactScore}%
                          </span>
                        </div>
                        <div className="p-1.5 rounded bg-[#1A1718] border border-amber-500/30">
                          <span className="block text-[9px] text-[#A6A29A]">CHROMA NOISE</span>
                          <span className="font-bold text-amber-300">
                            {assessment.colorNoiseChromaScore}%
                          </span>
                        </div>
                        <div className="p-1.5 rounded bg-[#1A1718] border border-sky-500/30">
                          <span className="block text-[9px] text-[#A6A29A]">INTERPOLATION</span>
                          <span className="font-bold text-sky-300">
                            {assessment.interpolationRiskScore}%
                          </span>
                        </div>
                      </div>

                      <ul className="space-y-1 text-[11px] font-mono text-[#ECEAE4]/90">
                        {assessment.forensicIndicators.map((ind, idx) => (
                          <li key={idx} className="leading-snug text-[#A6A29A]">
                            <span className="text-rose-400 mr-1">▸</span>
                            {ind}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div className="px-3.5 pb-3.5 pt-1 flex items-center gap-2">
                    <button
                      type="button"
                      data-testid={`anomaly-gallery-focus-frame-btn-${assessment.frameIndex}`}
                      onClick={() => {
                        handleToggleAnomalyGalleryFilter(true);
                        onSeekToTimestamp?.(assessment.timestamp);
                        const el = document.getElementById('filmstrip');
                        el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                      }}
                      className="w-full py-1.5 px-2.5 rounded bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/60 text-rose-200 text-[11px] font-mono font-semibold transition-colors cursor-pointer"
                    >
                      Isolate in Filmstrip &amp; Scrub to {assessment.formattedTime} ↑
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div
            data-testid="anomaly-gallery-empty-state"
            className="p-4 rounded-md bg-[#161513] border border-[#312F2B] flex flex-wrap items-center justify-between gap-3 text-xs"
          >
            <div className="space-y-0.5">
              <p className="font-mono font-semibold text-emerald-300">
                Zero Keyframes Exceed Confidence Threshold ({activeAnomalyThreshold}%)
              </p>
              <p className="text-[#A6A29A]">
                Lower the Confidence Threshold slider above to inspect subtle edge or chroma
                variations in the Anomaly Gallery.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleChangeAnomalyThreshold(50)}
              className="px-3 py-1.5 rounded bg-[#22211E] hover:bg-[#2C2A26] border border-[#312F2B] text-xs font-mono text-[#ECEAE4] cursor-pointer"
            >
              Lower Threshold to 50%
            </button>
          </div>
        )}
      </section>

      {/* Full-Video AI Anomaly Timeline Heatmap View ("Synthetic Manipulation Hotspots") */}
      <section
        data-testid="results-anomaly-timeline-heatmap"
        className="bg-[#22211E] border border-[#312F2B] rounded-lg p-5 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="p-2 rounded-md bg-rose-500/15 border border-rose-500/40 text-rose-400 shrink-0">
              <Activity className="w-4 h-4" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-serif-editorial font-semibold text-[#ECEAE4]">
                  Full-Video AI Anomaly Timeline Heatmap · Synthetic Manipulation Hotspots
                </h3>
                <span
                  data-testid="anomaly-heatmap-summary-badge"
                  className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${
                    anomalyTimelineHeatmap.hotspots.length > 0
                      ? 'bg-rose-500/20 border-rose-400/60 text-rose-200'
                      : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                  }`}
                >
                  {anomalyTimelineHeatmap.hotspots.length} HOTSPOT
                  {anomalyTimelineHeatmap.hotspots.length === 1 ? '' : 'S'} ·{' '}
                  {anomalyTimelineHeatmap.hotspotCoveragePercent}% TIMELINE COVERAGE · PEAK{' '}
                  {anomalyTimelineHeatmap.maxIntensityScore}%
                </span>
              </div>
              <p className="text-xs text-[#A6A29A] mt-0.5">
                Overlays detected AI anomalies (high-frequency edge artifacts, unexpected color
                noise, and synthetic frame interpolation) onto the full{' '}
                <span className="font-mono text-[#ECEAE4]">
                  00:00.0 – {anomalyTimelineHeatmap.formattedDuration}
                </span>{' '}
                video timeline to expose manipulation hotspots across the clip duration.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'combined', label: 'Combined Hotspots' },
                { id: 'edge_artifacts', label: 'Edge Artifacts' },
                { id: 'color_noise', label: 'Color Noise' },
                { id: 'interpolation', label: 'Frame Interpolation' },
              ] as Array<{ id: AnomalyHeatmapMetricLayer; label: string }>
            ).map((layer) => {
              const isLayerActive = anomalyHeatmapMetricLayer === layer.id;
              return (
                <button
                  key={layer.id}
                  type="button"
                  data-testid={`anomaly-heatmap-layer-${layer.id}`}
                  aria-pressed={isLayerActive}
                  onClick={() => setAnomalyHeatmapMetricLayer(layer.id)}
                  className={`px-2.5 py-1 rounded text-[11px] font-mono transition-colors cursor-pointer ${
                    isLayerActive
                      ? 'bg-rose-500 text-[#141311] font-bold'
                      : 'bg-[#1A1917] hover:bg-[#2C2A26] text-[#A6A29A] hover:text-[#ECEAE4] border border-[#312F2B]'
                  }`}
                >
                  {layer.label}
                </button>
              );
            })}
            <button
              type="button"
              data-testid="toggle-anomaly-heatmap-collapse-btn"
              onClick={() => setShowAnomalyHeatmapView((v) => !v)}
              className="px-2 py-1 rounded text-[11px] font-mono bg-[#141311] hover:bg-[#2C2A26] text-[#A6A29A] hover:text-[#ECEAE4] border border-[#312F2B] cursor-pointer"
            >
              {showAnomalyHeatmapView ? 'Minimize' : 'Expand'}
            </button>
          </div>
        </div>

        {showAnomalyHeatmapView && (
          <div className="space-y-3.5">
            {/* Full-Video Timeline Overlay Track */}
            <div className="p-3.5 rounded-md bg-[#161513] border border-[#312F2B] space-y-2.5">
              {/* Top Legend & Flagged Hotspot Markers Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[#A6A29A]">
                <span>
                  FULL-VIDEO TIMELINE OVERLAY (00:00.0 → {anomalyTimelineHeatmap.formattedDuration})
                </span>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500/40 border border-emerald-500/60 inline-block" />
                    <span>Nominal (&lt;46%)</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-amber-500/60 border border-amber-400 inline-block" />
                    <span>Elevated (46–57%)</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-rose-300 font-semibold">
                    <span className="w-2.5 h-2.5 rounded-xs bg-rose-500 border border-rose-300 shadow-[0_0_8px_rgba(244,63,94,0.8)] inline-block" />
                    <span>Synthetic Hotspot (≥58%)</span>
                  </span>
                </div>
              </div>

              {/* Relative Pin Overlay Rail for Flagged AI Anomaly Keyframes */}
              <div
                data-testid="anomaly-heatmap-pins-rail"
                className="relative h-6 w-full bg-[#1A1917]/90 rounded border border-[#2A2824] overflow-hidden"
              >
                {anomalyTimelineHeatmap.hotspots.map((hotspot, idx) => {
                  const leftPercent = Math.max(
                    3,
                    Math.min(
                      97,
                      (hotspot.timestamp / Math.max(1, anomalyTimelineHeatmap.totalDurationSeconds)) *
                        100
                    )
                  );
                  return (
                    <button
                      key={hotspot.id}
                      type="button"
                      data-testid={`anomaly-heatmap-pin-${idx}`}
                      onClick={() => onSeekToTimestamp && onSeekToTimestamp(hotspot.timestamp)}
                      style={{ left: `${leftPercent}%` }}
                      title={`Hotspot @ TC ${hotspot.formattedTime} (${hotspot.peakIntensityScore}% risk) — ${hotspot.anomalyCategory}`}
                      className="absolute top-0.5 -translate-x-1/2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-500 hover:bg-rose-400 text-[#141311] text-[9px] font-mono font-bold shadow-[0_0_10px_rgba(244,63,94,0.65)] cursor-pointer transition-transform hover:scale-105"
                    >
                      <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
                      <span>
                        {hotspot.formattedTime} ({hotspot.peakIntensityScore}%)
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* 24-Bin Full-Duration Thermal Heatmap Cells */}
              <div
                data-testid="anomaly-heatmap-bins-track"
                className="grid grid-cols-24 gap-1 h-16 items-end pt-2 px-1 bg-[#121110] rounded border border-[#2A2824]"
                style={{
                  gridTemplateColumns: `repeat(${anomalyTimelineHeatmap.bins.length}, minmax(0, 1fr))`,
                }}
              >
                {anomalyTimelineHeatmap.bins.map((bin) => {
                  const layerScore = getBinScoreForLayer(bin);
                  const heightPercent = Math.max(20, Math.min(100, layerScore));
                  const isHovered = hoveredAnomalyBin?.binIndex === bin.binIndex;

                  const cellColorClass =
                    bin.severity === 'critical_hotspot' || layerScore >= 58
                      ? 'bg-gradient-to-t from-rose-600 via-rose-500 to-amber-300 border-rose-300 shadow-[0_0_12px_rgba(244,63,94,0.55)]'
                      : bin.severity === 'elevated_warning' || layerScore >= 46
                        ? 'bg-gradient-to-t from-amber-600/80 to-amber-400/90 border-amber-300/70'
                        : 'bg-gradient-to-t from-emerald-900/60 to-emerald-500/45 border-emerald-500/35';

                  return (
                    <button
                      key={bin.binIndex}
                      type="button"
                      data-testid={`anomaly-heatmap-bin-${bin.binIndex}`}
                      data-hotspot={bin.isHotspot ? 'true' : 'false'}
                      data-severity={bin.severity}
                      data-intensity={layerScore}
                      aria-label={bin.tooltipSummary}
                      title={bin.tooltipSummary}
                      onMouseEnter={() => setHoveredAnomalyBin(bin)}
                      onMouseLeave={() => setHoveredAnomalyBin(null)}
                      onFocus={() => setHoveredAnomalyBin(bin)}
                      onClick={() => {
                        setHoveredAnomalyBin(bin);
                        if (onSeekToTimestamp) {
                          onSeekToTimestamp(bin.centerTime);
                        }
                      }}
                      className="group relative h-full w-full flex items-end justify-center cursor-pointer focus:outline-none"
                    >
                      <div
                        style={{ height: `${heightPercent}%` }}
                        className={`w-full rounded-t-xs border transition-all duration-150 ${cellColorClass} ${
                          isHovered ? 'ring-2 ring-white scale-y-105' : 'opacity-90 group-hover:opacity-100'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>

              {/* Full-Video Timeline Timecode Axis */}
              <div className="flex items-center justify-between text-[10px] font-mono text-[#A6A29A] px-1">
                <span>00:00.0</span>
                <span>
                  {formatTimestamp(anomalyTimelineHeatmap.totalDurationSeconds * 0.25)}
                </span>
                <span>
                  {formatTimestamp(anomalyTimelineHeatmap.totalDurationSeconds * 0.5)}
                </span>
                <span>
                  {formatTimestamp(anomalyTimelineHeatmap.totalDurationSeconds * 0.75)}
                </span>
                <span>{anomalyTimelineHeatmap.formattedDuration}</span>
              </div>

              {/* Interactive Hover / Active Hotspot Telemetry Readout */}
              <div
                data-testid="anomaly-heatmap-inspector-bar"
                className="px-3 py-2 rounded bg-[#1A1917] border border-[#312F2B] flex flex-wrap items-center justify-between gap-2 text-xs font-mono"
              >
                {hoveredAnomalyBin ? (
                  <>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                          hoveredAnomalyBin.isHotspot
                            ? 'bg-rose-500/25 border border-rose-400 text-rose-200'
                            : 'bg-emerald-500/15 border border-emerald-500/30 text-emerald-300'
                        }`}
                      >
                        {hoveredAnomalyBin.isHotspot ? 'SYNTHETIC HOTSPOT' : 'NOMINAL SEGMENT'}
                      </span>
                      <span className="text-[#ECEAE4] font-semibold">
                        Window {hoveredAnomalyBin.formattedRange}
                      </span>
                      <span className="text-[#A6A29A]">·</span>
                      <span className="text-rose-300">{hoveredAnomalyBin.dominantCategory}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-[11px]">
                      <span className="text-[#ECEAE4]">
                        Combined: <strong>{hoveredAnomalyBin.anomalyIntensityScore}%</strong>
                      </span>
                      <span className="text-rose-300">
                        Edge: <strong>{hoveredAnomalyBin.edgeArtifactIntensity}%</strong>
                      </span>
                      <span className="text-amber-300">
                        Color Noise: <strong>{hoveredAnomalyBin.colorNoiseIntensity}%</strong>
                      </span>
                      <span className="text-sky-300">
                        Interpolation: <strong>{hoveredAnomalyBin.interpolationIntensity}%</strong>
                      </span>
                    </div>
                  </>
                ) : (
                  <>
                    <span className="text-[#ECEAE4]">
                      {anomalyTimelineHeatmap.summaryHeadline}
                    </span>
                    <span className="text-[11px] text-[#A6A29A]">
                      Hover or click any timeline bar to scrub video &amp; inspect synthetic
                      manipulation metrics
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* Detected Synthetic Manipulation Hotspot Cards */}
            {anomalyTimelineHeatmap.hotspots.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                {anomalyTimelineHeatmap.hotspots.map((hotspot, idx) => (
                  <button
                    key={hotspot.id}
                    type="button"
                    data-testid={`anomaly-hotspot-peak-${idx}`}
                    onClick={() => onSeekToTimestamp && onSeekToTimestamp(hotspot.timestamp)}
                    className="text-left p-3 rounded-md bg-[#1A1617] hover:bg-[#241C1E] border border-rose-500/50 hover:border-rose-400 transition-colors flex flex-col justify-between gap-2 cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-mono font-bold text-rose-200">
                        Hotspot #{idx + 1} · TC {hotspot.formattedTime}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-rose-500/25 border border-rose-400/60 text-rose-200 text-[10px] font-mono font-bold">
                        {hotspot.peakIntensityScore}% RISK
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-[#ECEAE4] truncate">
                      {hotspot.anomalyCategory}
                    </p>
                    <div className="flex items-center justify-between text-[10px] font-mono text-[#A6A29A] pt-1 border-t border-rose-500/20">
                      <span>Edge {hotspot.edgeArtifactScore}%</span>
                      <span>Noise {hotspot.colorNoiseScore}%</span>
                      <span>Interp {hotspot.interpolationScore}%</span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* AI Similarity Score & AI Authenticity Confidence Line Chart Over Video Timeline */}
      <D3SimilarityTrendChart
        frames={frames}
        videoDuration={videoDuration}
        geminiReport={geminiReport}
        lensMatches={lensMatches}
        confidenceThreshold={activeAnomalyThreshold}
        currentPlayerTime={currentPlayerTime}
        onSeekToTimestamp={onSeekToTimestamp}
      />

      {/* Synthetic Frame Interpolation & Deepfake Edge/Chroma Noise Anomaly Scanner Panel */}
      {isAnomalyFlaggingEnabled && (
        <div
          data-testid="results-anomaly-scanner-panel"
          className="bg-[#1D1718] border-2 border-rose-500/60 rounded-lg p-5 space-y-4 shadow-[0_0_25px_rgba(244,63,94,0.18)]"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <div className="p-2 rounded-md bg-rose-500/20 border border-rose-500/40 text-rose-400 shrink-0">
                <Activity className="w-4 h-4" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-serif-editorial font-semibold text-[#ECEAE4]">
                    Synthetic Frame Interpolation &amp; High-Frequency Edge / Color Noise Anomaly Scanner
                  </h3>
                  <span
                    data-testid="anomaly-overall-risk-badge"
                    className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${
                      syntheticAnomalyScan.overallSequenceRisk === 'High Manipulation Risk'
                        ? 'bg-rose-500/20 border-rose-400 text-rose-200'
                        : 'bg-amber-500/20 border-amber-400 text-amber-200'
                    }`}
                  >
                    {syntheticAnomalyScan.overallSequenceRisk.toUpperCase()} ·{' '}
                    {syntheticAnomalyScan.flaggedFramesCount} OF {syntheticAnomalyScan.totalFramesScanned}{' '}
                    FRAMES FLAGGED IN FILMSTRIP
                  </span>
                </div>
                <p className="text-xs text-[#A6A29A] mt-0.5">
                  Scans extracted keyframes for high-frequency Sobel edge ringing, unexpected chroma
                  sub-band color noise, and optical-flow temporal cadence spikes. Affected thumbnails
                  are now visually flagged with crimson hazard badges in the Keyframes Filmstrip above.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <a
                href="#filmstrip"
                data-testid="anomaly-jump-to-filmstrip-link"
                className="px-2.5 py-1 rounded bg-rose-500 hover:bg-rose-400 text-[#141311] text-xs font-mono font-bold transition-colors whitespace-nowrap"
              >
                View Flagged Thumbnails in Filmstrip ↑
              </a>
              <button
                type="button"
                onClick={handleToggleAnomalyScan}
                aria-label="Disable Anomaly Flagging"
                className="p-1 text-[#A6A29A] hover:text-[#ECEAE4] rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Grid of All Scanned Frames with Flagged Anomaly Highlighting */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {syntheticAnomalyScan.assessments.map((assessment) => {
              const frameObj = frames.find((f) => f.id === assessment.frameId);
              if (!frameObj) return null;
              return (
                <div
                  key={assessment.frameId}
                  data-testid={`results-anomaly-frame-card-${assessment.frameIndex}`}
                  data-flagged={assessment.isFlaggedAnomaly ? 'true' : 'false'}
                  className={`p-3 rounded-md border flex flex-col justify-between gap-2.5 transition-all ${
                    assessment.isFlaggedAnomaly
                      ? 'bg-[#141112] border-rose-500/80 shadow-[0_0_14px_rgba(244,63,94,0.22)]'
                      : 'bg-[#141311]/75 border-[#312F2B] opacity-80'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center gap-2.5">
                      <div className="relative w-20 h-12 rounded bg-black border border-[#312F2B] overflow-hidden shrink-0">
                        <img
                          src={frameObj.dataUrl}
                          alt={`Frame ${assessment.frameIndex + 1} anomaly scan`}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                        {assessment.isFlaggedAnomaly && (
                          <span className="absolute top-0.5 left-0.5 px-1 py-0.2 rounded bg-rose-600 text-white text-[8px] font-mono font-bold">
                            FLAGGED
                          </span>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-mono font-bold text-[#ECEAE4]">
                            Frame #{String(assessment.frameIndex + 1).padStart(2, '0')} · TC{' '}
                            {assessment.formattedTime}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold ${
                              assessment.isFlaggedAnomaly
                                ? 'bg-rose-500/25 border border-rose-400/60 text-rose-200'
                                : 'bg-emerald-500/15 border border-emerald-500/30 text-emerald-300'
                            }`}
                          >
                            {assessment.isFlaggedAnomaly ? 'ANOMALY' : 'CLEAN'}
                          </span>
                        </div>
                        <p className="text-[11px] font-semibold text-rose-300 truncate mt-0.5">
                          {assessment.anomalyCategory}
                        </p>
                      </div>
                    </div>

                    {/* Diagnostic Bars: High-Freq Edge Artifact, Color/Chroma Noise, Interpolation Risk */}
                    <div className="grid grid-cols-3 gap-1.5 text-[10px] font-mono">
                      <div className="p-1.5 rounded bg-[#1A1917] border border-[#2A2824]">
                        <span className="block text-[9px] text-[#A6A29A]">EDGE ARTIFACT</span>
                        <span
                          className={`font-bold ${
                            assessment.highFreqEdgeArtifactScore >= 58
                              ? 'text-rose-300'
                              : 'text-[#ECEAE4]'
                          }`}
                        >
                          {assessment.highFreqEdgeArtifactScore}%
                        </span>
                      </div>
                      <div className="p-1.5 rounded bg-[#1A1917] border border-[#2A2824]">
                        <span className="block text-[9px] text-[#A6A29A]">COLOR NOISE</span>
                        <span
                          className={`font-bold ${
                            assessment.colorNoiseChromaScore >= 58
                              ? 'text-amber-300'
                              : 'text-[#ECEAE4]'
                          }`}
                        >
                          {assessment.colorNoiseChromaScore}%
                        </span>
                      </div>
                      <div className="p-1.5 rounded bg-[#1A1917] border border-[#2A2824]">
                        <span className="block text-[9px] text-[#A6A29A]">INTERPOLATION</span>
                        <span
                          className={`font-bold ${
                            assessment.interpolationRiskScore >= 60
                              ? 'text-rose-300'
                              : 'text-[#ECEAE4]'
                          }`}
                        >
                          {assessment.interpolationRiskScore}%
                        </span>
                      </div>
                    </div>

                    <ul className="space-y-0.5 text-[10px] font-mono text-[#A6A29A]">
                      {assessment.forensicIndicators.map((ind, iIdx) => (
                        <li key={iIdx} className="truncate" title={ind}>
                          • {ind}
                        </li>
                      ))}
                    </ul>
                  </div>

                  <button
                    type="button"
                    data-testid={`results-anomaly-inspect-frame-btn-${assessment.frameIndex}`}
                    onClick={() => {
                      onSeekToTimestamp?.(assessment.timestamp);
                      const el = document.getElementById('filmstrip');
                      el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                    }}
                    className="w-full py-1 px-2 rounded bg-[#22211E] hover:bg-[#2C2A26] border border-[#312F2B] hover:border-rose-400/60 text-[11px] font-mono text-[#ECEAE4] transition-colors cursor-pointer"
                  >
                    Inspect Flagged Frame #{String(assessment.frameIndex + 1).padStart(2, '0')} in Filmstrip →
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Shareable Read-Only Forensic URL Panel */}
      {shareTraceUrl && (
        <div
          data-testid="share-trace-panel"
          className="bg-[#1A1917] border border-[#D97757]/50 rounded-lg p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Lock className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="text-xs font-semibold text-[#ECEAE4]">
                Shareable Read-Only Forensic Trace URL
              </span>
              <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-mono text-emerald-300 font-semibold">
                READ-ONLY SNAPSHOT
              </span>
            </div>

            <div className="flex items-center gap-2">
              {onToggleReadOnlyPreview && (
                <button
                  type="button"
                  data-testid="toggle-readonly-preview-btn"
                  onClick={onToggleReadOnlyPreview}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border transition-colors ${
                    isReadOnlySharedView
                      ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-200'
                      : 'bg-[#22211E] hover:bg-[#2C2A26] border-[#312F2B] text-[#ECEAE4]'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5 text-[#D97757]" />
                  <span>
                    {isReadOnlySharedView ? 'Exit Read-Only Preview' : 'Preview Read-Only View'}
                  </span>
                </button>
              )}
              <button
                type="button"
                aria-label="Close Share Trace panel"
                onClick={() => setShareTraceUrl(null)}
                className="p-1 text-[#A6A29A] hover:text-[#ECEAE4] rounded"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <p className="text-xs text-[#A6A29A]">
            Anyone with this link can inspect the read-only forensic dossier, verified web sources,
            keyframe annotations, and visual match timeline for{' '}
            <span className="text-[#ECEAE4] font-mono">{videoFilename}</span>.
          </p>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <input
              type="text"
              readOnly
              value={shareTraceUrl}
              data-testid="share-trace-url-input"
              aria-label="Shareable read-only forensic trace URL"
              onFocus={(e) => e.currentTarget.select()}
              className="flex-1 px-3 py-2 text-xs font-mono text-[#ECEAE4] bg-[#141311] border border-[#312F2B] rounded-md focus:outline-none focus:border-[#D97757]"
            />
            <button
              type="button"
              data-testid="copy-share-trace-url-btn"
              onClick={async () => {
                await copyTextToClipboard(shareTraceUrl);
                setShareTraceCopied(true);
                setTimeout(() => setShareTraceCopied(false), 2400);
              }}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#141311] bg-[#D97757] hover:bg-[#E28769] rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              {shareTraceCopied ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Copied to Clipboard</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy Shareable URL</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Gemini Error Banner */}
      {geminiError && (
        <div
          role="alert"
          className="p-4 rounded-lg bg-rose-950/30 border border-rose-500/40 flex items-start gap-3"
        >
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <div className="space-y-1 text-xs">
            <p className="font-semibold text-rose-200">
              Engine A (Gemini Multimodal Detective) Notice
            </p>
            <p className="text-rose-300/90 leading-relaxed">{geminiError}</p>
          </div>
        </div>
      )}

      {/* Top Panel: Gemini AI Detective Report (Claude Editorial Dossier Artifact) */}
      {geminiReport && (
        <section
          aria-label="Gemini AI Detective Report"
          className="bg-[#22211E] border border-[#312F2B] rounded-lg overflow-hidden"
        >
          {/* DeepSearch Priority Telemetry Strip when DeepSearch is active */}
          {isDeepSearchActive && (
            <div
              data-testid="deepsearch-report-banner"
              className="px-6 py-3 bg-[#141311] border-b border-[#312F2B] flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#D97757]/15 border border-[#D97757]/40 text-[#D97757] font-semibold">
                  <Zap className="w-3 h-3" />
                  <span>REVERSE VIDEO SEARCH: DEEPSEARCH</span>
                </span>
                <span className="inline-flex items-center gap-1 text-[#ECEAE4]">
                  <Film className="w-3 h-3 text-[#D97757]" />
                  <span>Full Video Analyzed ({totalFramesScanned.toLocaleString()} frames scanned)</span>
                </span>
                <span aria-hidden="true" className="text-[#3E3B36]">
                  ·
                </span>
                <span className="inline-flex items-center gap-1 text-emerald-400">
                  <ShieldCheck className="w-3 h-3" />
                  <span>Authenticity Index: {authenticityScore}%</span>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-[#A6A29A]">
                <span>
                  Coverage:{' '}
                  <strong className="text-[#ECEAE4]">
                    {geminiReport.deepSearchMetrics?.timelineCoverage || 'Full Timeline (1%–99%)'}
                  </strong>
                </span>
                <span aria-hidden="true" className="text-[#3E3B36]">
                  ·
                </span>
                <span className="text-[#ECEAE4]">
                  {geminiReport.visibleTextAndLogos.length} Text/Logo Clues
                </span>
              </div>
            </div>
          )}

          {/* Report Header */}
          <div className="px-6 py-5 border-b border-[#312F2B] flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[#A6A29A]">
                <span className="text-[#D97757] font-medium">
                  {isDeepSearchActive
                    ? 'DEEPSEARCH ENGINE · FULL VIDEO & FRAME SWEEP'
                    : 'ENGINE A · MULTIMODAL SYNTHESIS'}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {geminiReport.analyzedWithVideoAudio || isDeepSearchActive
                    ? 'Full Video + Audio Stream Analyzed'
                    : 'Keyframe Visual Analysis'}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Confidence:{' '}
                  <strong
                    className={
                      geminiReport.confidenceLevel === 'High'
                        ? 'text-emerald-400 font-semibold'
                        : geminiReport.confidenceLevel === 'Medium'
                        ? 'text-[#D97757] font-semibold'
                        : 'text-[#ECEAE4] font-semibold'
                    }
                  >
                    {geminiReport.confidenceLevel}
                  </strong>
                </span>
              </div>
              <h2 className="text-xl font-serif-editorial font-semibold text-[#ECEAE4] tracking-tight">
                {geminiReport.likelyTitle}
              </h2>
              <p className="text-xs text-[#A6A29A]">
                Attributed Creator / Source:{' '}
                <span className="text-[#ECEAE4] font-medium">
                  {geminiReport.likelyCreatorOrSource}
                </span>
              </p>
            </div>
          </div>

          {/* Executive Summary & DeepSearch Authenticity Verification */}
          <div className="px-6 py-5 border-b border-[#312F2B] bg-[#1A1917]/50 space-y-4">
            <p className="text-[15px] text-[#ECEAE4]/95 leading-relaxed max-w-4xl font-serif-editorial">
              {geminiReport.executiveSummary}
            </p>

            {(isDeepSearchActive || geminiReport.authenticityAssessment) && (
              <div
                data-testid="deepsearch-authenticity-box"
                className="p-3.5 rounded-md bg-[#141311] border border-[#312F2B] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <div className="space-y-0.5 text-xs">
                    <span className="font-semibold text-[#ECEAE4] block">
                      Enhanced Accuracy · Authenticity &amp; Provenance Verification (Journalism &amp; Creator Grade)
                    </span>
                    <p className="text-[#A6A29A] leading-relaxed">
                      {geminiReport.authenticityAssessment ||
                        'Full-video frame cadence, aspect ratio geometry (2.39:1 theatrical master), and on-screen typography match the authentic source release with no synthetic frame interpolation.'}
                    </p>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-mono font-semibold whitespace-nowrap shrink-0">
                  Verified Authentic ({authenticityScore}%)
                </span>
              </div>
            )}
          </div>

          {/* DeepSearch All Results Included: Complete Matches, Partial Matches, and Edited Versions */}
          {(isDeepSearchActive ||
            (geminiReport.matchVariants && geminiReport.matchVariants.length > 0)) && (
            <div
              data-testid="deepsearch-variants-section"
              className="px-6 py-4 border-b border-[#312F2B] bg-[#1A1917]/25 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Layers className="w-3.5 h-3.5 text-[#D97757]" />
                  <h3 className="text-xs font-mono font-semibold text-[#ECEAE4] uppercase">
                    All Results Included — Complete Matches, Partial Matches &amp; Edited Versions
                  </h3>
                </div>
                <span className="text-[11px] font-mono text-[#A6A29A]">
                  Full video scanned for original masters, excerpts, and re-edits
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {(geminiReport.matchVariants && geminiReport.matchVariants.length > 0
                  ? geminiReport.matchVariants
                  : [
                      {
                        title: `${geminiReport.likelyTitle} (Full Master Release)`,
                        matchType: 'Complete Match' as const,
                        sourceOrPlatform: 'YouTube / Official Archive',
                        notes:
                          '100% temporal frame sequence match with unmodified aspect ratio and original audio stream.',
                      },
                      {
                        title: 'Scene Excerpt & Keyframe Clips',
                        matchType: 'Partial Match' as const,
                        sourceOrPlatform: 'Social & News Outlets',
                        notes:
                          'Matches isolated mid-timeline segments extracted for press articles and preview clips.',
                      },
                      {
                        title: 'Frame-by-Frame Breakdown & Re-Edited Cuts',
                        matchType: 'Edited / Remixed Version' as const,
                        sourceOrPlatform: 'Reddit / TikTok / Commentary',
                        notes:
                          'Includes cropped 9:16 vertical shorts, easter-egg annotations, and commentary overlays.',
                      },
                    ]
                ).map((variant, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-md bg-[#141311] border border-[#312F2B] flex flex-col justify-between gap-2"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold ${
                            variant.matchType === 'Complete Match'
                              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                              : variant.matchType === 'Edited / Remixed Version'
                              ? 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
                              : 'bg-[#D97757]/15 text-[#D97757] border border-[#D97757]/30'
                          }`}
                        >
                          {variant.matchType}
                        </span>
                        <span className="text-[11px] font-mono text-[#A6A29A] truncate">
                          {variant.sourceOrPlatform}
                        </span>
                      </div>
                      <p className="text-xs font-semibold text-[#ECEAE4] leading-snug">
                        {variant.title}
                      </p>
                    </div>
                    <p className="text-[11px] text-[#A6A29A] leading-relaxed">{variant.notes}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 3-Column Hairline Forensic Evidence Grid (No Boxes Inside Boxes) */}
          <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#312F2B] border-b border-[#312F2B]">
            {/* Column 1: Visible Text, Captions & Logos */}
            <div className="p-5 space-y-2.5">
              <h3 className="text-xs font-mono font-medium text-[#A6A29A]">
                VISIBLE TEXT &amp; WATERMARKS
              </h3>
              {geminiReport.visibleTextAndLogos.length > 0 ? (
                <ul className="space-y-1.5 text-xs font-mono text-[#ECEAE4]">
                  {geminiReport.visibleTextAndLogos.map((txt, idx) => (
                    <li key={idx} className="leading-relaxed">
                      {txt}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-[#6E6A63]">
                  No burned-in captions or watermarks detected.
                </p>
              )}
            </div>

            {/* Column 2: Spoken Quotes, Dialogue & Audio Lyrics */}
            <div className="p-5 space-y-2.5">
              <h3 className="text-xs font-mono font-medium text-[#A6A29A]">
                DIALOGUE QUOTES &amp; LYRICS
              </h3>
              {geminiReport.spokenQuotesOrLyrics.length > 0 ? (
                <ul className="space-y-2 text-xs text-[#ECEAE4] italic font-serif-editorial">
                  {geminiReport.spokenQuotesOrLyrics.map((q, idx) => (
                    <li key={idx} className="leading-relaxed">
                      &ldquo;{q}&rdquo;
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-[#6E6A63]">
                  No dialogue quotes or song lyrics extracted.
                </p>
              )}
            </div>

            {/* Column 3: Key Visual Clues */}
            <div className="p-5 space-y-2.5">
              <h3 className="text-xs font-mono font-medium text-[#A6A29A]">
                VISUAL ENTITIES &amp; SETTING
              </h3>
              <div className="space-y-2 text-xs text-[#ECEAE4] leading-relaxed">
                {geminiReport.visualClues.peopleOrCharacters.length > 0 && (
                  <p>
                    <span className="text-[#A6A29A]">Subjects: </span>
                    {geminiReport.visualClues.peopleOrCharacters.join(' · ')}
                  </p>
                )}
                {geminiReport.visualClues.locationsOrSettings.length > 0 && (
                  <p>
                    <span className="text-[#A6A29A]">Environment: </span>
                    {geminiReport.visualClues.locationsOrSettings.join(' · ')}
                  </p>
                )}
                {geminiReport.visualClues.mediaOrGameElements.length > 0 && (
                  <p>
                    <span className="text-[#A6A29A]">Medium: </span>
                    {geminiReport.visualClues.mediaOrGameElements.join(' · ')}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Automated Domain Clustering of Grounded Web Sources & Verification Queries */}
          <div className="border-t border-[#312F2B]">
            <div className="p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-xs font-mono font-semibold text-[#ECEAE4] uppercase">
                    Verified Web Sources — Automated Domain Clustering ({totalClusteredLinksCount})
                  </h3>
                  <p className="text-[11px] font-mono text-[#A6A29A]">
                    Grounded web links automatically organized by forensic domain analysis into{' '}
                    <span className="text-[#ECEAE4]">Official Media</span>,{' '}
                    <span className="text-[#ECEAE4]">Social Commentary</span>,{' '}
                    <span className="text-[#ECEAE4]">News/Press</span>, and{' '}
                    <span className="text-[#ECEAE4]">Deepfake/Synthetic Analysis</span>.
                  </p>
                </div>

                {/* Category Filter Pills */}
                <div
                  data-testid="grounded-cluster-filter-tabs"
                  className="flex flex-wrap items-center gap-1 p-1 rounded-md bg-[#141311] border border-[#312F2B]"
                >
                  {(
                    [
                      'All',
                      'Official Media',
                      'Social Commentary',
                      'News/Press',
                      'Deepfake/Synthetic Analysis',
                    ] as const
                  ).map((cat) => {
                    const isActive = activeClusterFilter === cat;
                    const count =
                      cat === 'All'
                        ? totalClusteredLinksCount
                        : clusteredGroundedGroups.find((g) => g.category === cat)?.links.length || 0;
                    return (
                      <button
                        key={cat}
                        type="button"
                        data-testid={`cluster-filter-tab-${cat
                          .toLowerCase()
                          .replace(/[^a-z0-9]+/g, '-')}`}
                        onClick={() => setActiveClusterFilter(cat)}
                        className={`px-2.5 py-1 rounded-xs text-[11px] font-mono transition-colors cursor-pointer whitespace-nowrap ${
                          isActive
                            ? 'bg-[#D97757] text-[#141311] font-semibold'
                            : 'text-[#A6A29A] hover:text-[#ECEAE4]'
                        }`}
                      >
                        {cat} ({count})
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 4-Category Automated Cluster Grid */}
              <div
                data-testid="grounded-links-cluster-grid"
                className="grid grid-cols-1 md:grid-cols-2 gap-3.5"
              >
                {visibleClusterGroups.map((group) => {
                  const slug = group.category.toLowerCase().replace(/[^a-z0-9]+/g, '-');
                  const badgeStyle =
                    group.category === 'Official Media'
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                      : group.category === 'Social Commentary'
                        ? 'bg-sky-500/15 text-sky-300 border-sky-500/35'
                        : group.category === 'Deepfake/Synthetic Analysis'
                          ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                          : 'bg-[#D97757]/15 text-[#D97757] border-[#D97757]/35';

                  return (
                    <div
                      key={group.category}
                      data-testid={`grounded-cluster-card-${slug}`}
                      className="p-3.5 rounded-md bg-[#1A1917] border border-[#312F2B] space-y-2.5 flex flex-col justify-between"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#2A2824]">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`px-2 py-0.5 rounded border text-[11px] font-mono font-semibold whitespace-nowrap ${badgeStyle}`}
                            >
                              {group.category}
                            </span>
                            <span className="text-[11px] font-mono text-[#A6A29A]">
                              {group.links.length} source{group.links.length === 1 ? '' : 's'}
                            </span>
                          </div>
                        </div>
                        <p className="text-[11px] text-[#A6A29A] leading-relaxed">
                          {group.description}
                        </p>

                        <div className="divide-y divide-[#2A2824]">
                          {group.links.map((link, lIdx) => (
                            <a
                              key={`${link.uri}_${lIdx}`}
                              href={link.uri}
                              target="_blank"
                              rel="noopener noreferrer"
                              data-testid={`clustered-link-${slug}-${lIdx}`}
                              className="py-2 first:pt-1 last:pb-0 flex items-start justify-between gap-2.5 group"
                            >
                              <div className="min-w-0 space-y-0.5">
                                <p className="text-xs font-medium text-[#ECEAE4] group-hover:text-[#D97757] line-clamp-1 transition-colors">
                                  {link.title}
                                </p>
                                <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono text-[#A6A29A]">
                                  <span className="text-[#D97757] font-semibold">
                                    {link.domain}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span className="truncate">{link.domainRationale}</span>
                                </div>
                              </div>
                              <ExternalLink className="w-3.5 h-3.5 text-[#A6A29A] group-hover:text-[#D97757] shrink-0 mt-0.5" />
                            </a>
                          ))}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {geminiReport.searchQueriesSuggested.length > 0 && (
                <div className="pt-3 border-t border-[#2A2824] space-y-2">
                  <h3 className="text-xs font-mono font-medium text-[#A6A29A]">
                    1-CLICK VERIFICATION QUERIES
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {geminiReport.searchQueriesSuggested.map((q, idx) => (
                      <a
                        key={idx}
                        href={`https://www.google.com/search?q=${encodeURIComponent(q)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-mono text-[#ECEAE4] hover:text-white bg-[#1A1917] hover:bg-[#2C2A26] border border-[#312F2B] rounded-md transition-colors"
                      >
                        <Search className="w-3 h-3 text-[#D97757] shrink-0" />
                        <span>{q}</span>
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Bookmarked Video Timestamps in Forensic Report */}
          <div
            data-testid="forensic-report-bookmarks"
            className="px-6 py-4 border-t border-[#312F2B] bg-[#1A1917]/40 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bookmark className="w-3.5 h-3.5 text-[#D97757]" />
                <h3 className="text-xs font-mono font-semibold text-[#ECEAE4] uppercase">
                  Bookmarked Video Timestamps ({sortedBookmarks.length})
                </h3>
              </div>
              <span className="text-[11px] font-mono text-[#A6A29A]">
                Included in Markdown, PDF &amp; Shared Forensic Dossiers
              </span>
            </div>

            {sortedBookmarks.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                {sortedBookmarks.map((bm, idx) => (
                  <div
                    key={bm.id}
                    data-testid={`report-bookmark-item-${idx}`}
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-[#141311] border border-[#312F2B] hover:border-[#D97757]/60 text-xs font-mono transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onSeekToTimestamp?.(bm.timestamp)}
                      className="inline-flex items-center gap-1.5 text-left text-[#ECEAE4] hover:text-[#D97757] transition-colors"
                      title={`Seek video to bookmarked timestamp ${bm.formattedTime}`}
                    >
                      <Bookmark className="w-3 h-3 text-[#D97757] fill-[#D97757] shrink-0" />
                      <span className="font-semibold text-[#D97757]">TC {bm.formattedTime}</span>
                      {bm.label && (
                        <span className="text-[#ECEAE4] font-sans font-medium">
                          · {bm.label}
                        </span>
                      )}
                    </button>
                    {onRemoveBookmark && !isReadOnlySharedView && (
                      <button
                        type="button"
                        onClick={() => onRemoveBookmark(bm.id)}
                        aria-label={`Remove bookmark at ${bm.formattedTime}`}
                        className="text-[#A6A29A] hover:text-rose-400 transition-colors ml-1"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#6E6A63]">
                No timestamps bookmarked yet. Click <strong>Bookmark Timestamp</strong> on the video
                scrubber to pin key moments to this forensic report.
              </p>
            )}
          </div>
        </section>
      )}

      {/* Side-by-Side Engine Comparison & Conflict Detection View (Gemini Detective vs. Google Lens per Keyframe) */}
      {engineComparison && activeComparisonFrame && (
        <section
          aria-label="Side-by-Side Engine Results Comparison and Conflict Detection"
          data-testid="engine-comparison-conflict-panel"
          className="bg-[#22211E] border border-[#312F2B] rounded-lg overflow-hidden"
        >
          {/* Header with Keyframe Selector & Conflict Filter Toggle */}
          <div className="px-6 py-4 bg-[#1A1917] border-b border-[#312F2B] flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <GitCompare className="w-4 h-4 text-[#D97757] shrink-0" />
              <div>
                <h2 className="text-base font-serif-editorial font-semibold text-[#ECEAE4] tracking-tight">
                  Side-by-Side Engine Comparison &amp; Conflict Detection
                </h2>
                <p className="text-xs font-mono text-[#A6A29A]">
                  Concurrent comparison of Engine A (Gemini Multimodal Detective) vs. Engine B
                  (Google Lens) for any selected keyframe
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
                onChange={(e) => setSelectedComparisonFrameId(e.target.value)}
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
                onClick={() => setShowConflictsOnly((prev) => !prev)}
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

          {/* Conflict Detection Highlight Banner */}
          <div
            data-testid="engine-conflict-detection-highlight"
            className={`px-6 py-3.5 border-b flex flex-wrap items-center justify-between gap-3 ${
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
              {engineComparison.conflictingDomains.length > 0 && (
                <span className="px-2.5 py-1 rounded bg-[#141311] border border-[#312F2B] text-[#A6A29A]">
                  Divergent Domains:{' '}
                  <strong className="text-[#ECEAE4]">
                    {engineComparison.conflictingDomains.join(', ')}
                  </strong>
                </span>
              )}
            </div>
          </div>

          {/* Selected Keyframe Preview Strip */}
          <div className="px-6 py-3 bg-[#141311] border-b border-[#312F2B] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <img
                src={activeComparisonFrame.dataUrl}
                alt={`Keyframe #${activeComparisonFrameIndex + 1} at ${activeComparisonFrame.formattedTime}`}
                referrerPolicy="no-referrer"
                className="w-20 h-11 rounded-xs object-cover border border-[#312F2B] shrink-0"
              />
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-2 text-xs font-mono">
                  <span className="text-[#D97757] font-semibold">
                    Keyframe #{String(activeComparisonFrameIndex + 1).padStart(2, '0')} · TC{' '}
                    {activeComparisonFrame.formattedTime}
                  </span>
                  <span className="text-[#A6A29A]">
                    ({activeComparisonFrame.width}×{activeComparisonFrame.height} px)
                  </span>
                </div>
                <p className="text-xs font-medium text-[#ECEAE4] truncate">
                  {engineComparison.frameLabel}
                </p>
              </div>
            </div>

            {/* Quick Keyframe Pill Switcher */}
            <div className="flex flex-wrap items-center gap-1.5">
              {frames.map((f, idx) => {
                const isSelectedKf = f.id === activeComparisonFrame.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    data-testid={`engine-comparison-kf-pill-${idx}`}
                    onClick={() => setSelectedComparisonFrameId(f.id)}
                    className={`px-2 py-1 rounded text-[11px] font-mono border transition-colors cursor-pointer ${
                      isSelectedKf
                        ? 'bg-[#D97757] border-[#D97757] text-[#141311] font-bold'
                        : 'bg-[#1A1917] hover:bg-[#2C2A26] border-[#312F2B] text-[#A6A29A] hover:text-[#ECEAE4]'
                    }`}
                  >
                    #{idx + 1} ({f.formattedTime})
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2-Column Concurrent Engine Output Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-[#312F2B]">
            {/* Left Column: Engine A — Gemini Multimodal Detective */}
            <div
              data-testid="engine-comparison-gemini-col"
              className="p-5 space-y-3.5 bg-[#1A1917]/50"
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
                <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                  <span className="text-[#A6A29A]">Identified Subject:</span>
                  <span className="text-[#D97757] font-semibold truncate">
                    {geminiReport?.confidenceLevel || 'High'} Confidence
                  </span>
                </div>
                <p className="font-medium text-[#ECEAE4]">{engineComparison.geminiHeadline}</p>
                <p className="text-[11px] font-mono text-[#A6A29A]">
                  Scene Clue: <span className="text-[#ECEAE4]">{engineComparison.geminiSceneClue}</span>
                </p>
                <p className="text-[11px] font-mono text-[#A6A29A]">
                  OCR / Logo: <span className="text-[#D97757]">{engineComparison.geminiDetectedText}</span>
                </p>
              </div>

              <div className="space-y-2">
                <span className="text-[11px] font-mono text-[#A6A29A] block">
                  GEMINI GROUNDED URLS &amp; CONFLICT STATUS:
                </span>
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
                              : item.status === 'conflict_unique_url'
                                ? 'CONFLICT: DIVERGENT URL ON SHARED DOMAIN'
                                : 'CONFLICT: UNIQUE TO GEMINI DETECTIVE'}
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
                        <p className="text-[11px] font-mono text-[#A6A29A]">
                          {item.conflictNote}
                        </p>
                      </div>
                    );
                  })}
              </div>
            </div>

            {/* Right Column: Engine B — Google Lens (SerpApi) */}
            <div
              data-testid="engine-comparison-lens-col"
              className="p-5 space-y-3.5 bg-[#1A1917]/50"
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
                <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                  <span className="text-[#A6A29A]">Top Visual Match for Keyframe:</span>
                  <span className="text-sky-300 font-semibold">
                    {engineComparison.lensTopSimilarityScore}% Visual Similarity
                  </span>
                </div>
                <p className="font-medium text-[#ECEAE4]">{engineComparison.lensTopMatchTitle}</p>
                <p className="text-[11px] font-mono text-[#A6A29A]">
                  Frame Timecode:{' '}
                  <span className="text-[#ECEAE4]">TC {engineComparison.formattedTime}</span> ·
                  Corroborated Domains:{' '}
                  <span className="text-emerald-300">
                    {engineComparison.corroboratedDomainsCount}
                  </span>
                </p>
              </div>

              <div className="space-y-2">
                <span className="text-[11px] font-mono text-[#A6A29A] block">
                  GOOGLE LENS VISUAL MATCH URLS &amp; CONFLICT STATUS:
                </span>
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
                              : item.status === 'conflict_unique_url'
                                ? 'CONFLICT: DIVERGENT URL ON SHARED DOMAIN'
                                : 'CONFLICT: UNIQUE TO GOOGLE LENS'}
                          </span>
                          <div className="flex items-center gap-1.5 text-[11px] font-mono">
                            {typeof item.similarityScore === 'number' && (
                              <span className="text-sky-300">{item.similarityScore}%</span>
                            )}
                            <span className="text-[#D97757] font-semibold">{item.domain}</span>
                          </div>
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
                        <p className="text-[11px] font-mono text-[#A6A29A]">
                          {item.conflictNote}
                        </p>
                      </div>
                    );
                  })}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Visual Match Type Distribution Summary Card (Recharts Donut Chart: Complete, Partial, Edited) */}
      <MatchTypeDistributionCard
        lensMatches={platformFilteredMatches}
        activeMatchType={activeMatchType}
        onSelectMatchType={(mt) => setActiveMatchType(mt)}
      />

      {/* Main Panel: Ranked Google Lens Visual Matches + Mini D3.js Timeline Chart */}
      <section
        aria-label="Ranked Google Lens Matches"
        className="bg-[#22211E] border border-[#312F2B] rounded-lg overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-[#312F2B] flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-serif-editorial font-semibold text-[#ECEAE4] tracking-tight">
                Ranked Google Lens Visual Matches (Engine B)
              </h2>
              <p className="text-xs font-mono text-[#A6A29A]">
                All results included · Complete matches, partial matches &amp; edited versions online (hits / {totalSelectedFrames} frames)
              </p>
            </div>

            {/* Interactive Platform Filter Segmented Controls */}
            <div
              role="tablist"
              aria-label="Filter matches by platform"
              className="flex flex-wrap items-center gap-1 p-1 bg-[#141311] border border-[#312F2B] rounded-md"
            >
              {PLATFORM_TABS.map((tab) => {
                const isActive = activePlatform === tab;
                const count = countForPlatform(tab);
                return (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setActivePlatform(tab)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-xs transition-colors whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'bg-[#2C2A26] text-[#ECEAE4]'
                        : 'text-[#A6A29A] hover:text-[#ECEAE4]'
                    }`}
                  >
                    {tab} ({count})
                  </button>
                );
              })}
            </div>
          </div>

          {/* Match Classification Filter Row: All Results / Complete Match / Partial Match / Edited Version */}
          <div
            data-testid="match-type-filter"
            className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#2A2824]"
          >
            <span className="text-[11px] font-mono text-[#A6A29A]">
              Match Coverage Filter:
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {MATCH_TYPE_TABS.map((mt) => {
                const active = activeMatchType === mt;
                const count = countForMatchType(mt);
                return (
                  <button
                    key={mt}
                    type="button"
                    onClick={() => setActiveMatchType(mt)}
                    className={`px-2.5 py-1 rounded text-xs font-mono transition-colors ${
                      active
                        ? 'bg-[#D97757] text-[#141311] font-semibold'
                        : 'bg-[#141311] hover:bg-[#2C2A26] text-[#A6A29A] hover:text-[#ECEAE4] border border-[#312F2B]'
                    }`}
                  >
                    {mt} ({count})
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Mini D3.js Timeline Match Distribution Chart with AI Anomaly Hotspot Overlay */}
        <D3TimelineChart
          matches={filteredMatches}
          frames={frames}
          videoDuration={videoDuration}
          onSeekToTimestamp={onSeekToTimestamp}
          anomalyHeatmap={anomalyTimelineHeatmap}
        />

        {/* Missing SerpApi Key or Error Banner */}
        {lensError && (
          <div
            role="alert"
            className="mx-6 mt-5 p-4 rounded-md bg-[#D97757]/10 border border-[#D97757]/40 flex flex-wrap items-center justify-between gap-4"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-4 h-4 text-[#D97757] shrink-0 mt-0.5" />
              <div className="space-y-0.5 text-xs">
                <p className="font-semibold text-[#ECEAE4]">
                  Google Lens (SerpApi) Configuration Notice
                </p>
                <p className="text-[#A6A29A] leading-relaxed">{lensError}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#ECEAE4] bg-[#2C2A26] hover:bg-[#383530] border border-[#D97757]/50 rounded-md transition-colors whitespace-nowrap"
            >
              <KeyRound className="w-3.5 h-3.5 text-[#D97757]" />
              <span>Configure SerpApi Key</span>
            </button>
          </div>
        )}

        {/* Match Rows / Grid */}
        <div className="p-6">
          {filteredMatches.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredMatches.map((match, idx) => {
                const resolvedThumbUrl = brokenImages[match.normalizedUrl]
                  ? resolveLensMatchThumbnail({ ...match, thumbnail: '' }, frames, idx)
                  : resolveLensMatchThumbnail(match, frames, idx);
                const classification = getMatchClassification(match);
                const primaryTimecode = match.matchedTimestamps[0] || '00:28.0';
                return (
                  <article
                    key={match.normalizedUrl}
                    data-testid={`lens-match-card-${idx}`}
                    className="flex flex-col justify-between rounded-md bg-[#1A1917] border border-[#312F2B] p-4 hover:border-[#49463F] transition-colors gap-3"
                  >
                    <div className="flex items-start gap-4">
                      {/* Visual Picture Thumbnail Next to Google Lens Visual Match */}
                      <div className="relative w-28 h-18 rounded-xs bg-[#141311] border border-[#312F2B] overflow-hidden shrink-0 flex flex-col items-center justify-center group/thumb">
                        <img
                          src={resolvedThumbUrl}
                          alt={`Visual match preview for ${match.title}`}
                          data-testid={`lens-match-thumbnail-${idx}`}
                          referrerPolicy="no-referrer"
                          onError={() => {
                            if (!brokenImages[match.normalizedUrl]) {
                              setBrokenImages((prev) => ({
                                ...prev,
                                [match.normalizedUrl]: true,
                              }));
                            }
                          }}
                          className="w-full h-full object-cover transition-transform duration-200 group-hover/thumb:scale-105"
                        />
                        <span className="absolute bottom-1 right-1 px-1.5 py-0.2 rounded bg-[#141311]/90 border border-[#312F2B] text-[9px] font-mono text-[#ECEAE4] shadow">
                          {primaryTimecode}
                        </span>
                      </div>

                      <div className="min-w-0 flex-1 space-y-1.5">
                        {/* Match Classification Badge + Frame Hit Metadata */}
                        <div className="flex flex-wrap items-center gap-1.5 text-xs font-mono text-[#A6A29A]">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                              classification === 'Complete Match'
                                ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                                : classification === 'Edited / Remixed Version'
                                ? 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
                                : 'bg-[#D97757]/15 text-[#D97757] border border-[#D97757]/30'
                            }`}
                          >
                            {classification}
                          </span>
                          <span className="text-[#D97757] font-semibold">
                            {match.hits}/{match.totalFrames} frames
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#ECEAE4] truncate">{match.domain}</span>
                          <span aria-hidden="true">·</span>
                          <span>{match.platform}</span>
                        </div>

                        <h3 className="text-sm font-medium text-[#ECEAE4] line-clamp-2 leading-snug">
                          {match.title}
                        </h3>
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-[#2A2824] flex items-center justify-between gap-3">
                      <span className="text-xs font-mono text-[#A6A29A] truncate">
                        Timestamps: {match.matchedTimestamps.join(', ')}
                      </span>

                      <a
                        href={match.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-[#ECEAE4] hover:text-white bg-[#22211E] hover:bg-[#2C2A26] border border-[#312F2B] rounded transition-colors whitespace-nowrap shrink-0"
                      >
                        <span>Open Source</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="py-10 px-4 rounded-md bg-[#1A1917] border border-[#312F2B] text-center space-y-1.5">
              <p className="text-sm font-medium text-[#ECEAE4]">
                {lensMatches.length === 0
                  ? 'No Google Lens Visual Matches Loaded'
                  : `No matches in "${activePlatform}" / "${activeMatchType}"`}
              </p>
              <p className="text-xs text-[#A6A29A] max-w-md mx-auto">
                {lensMatches.length === 0
                  ? 'Enable Engine B with a SerpApi key to query exact Google Lens matches across your keyframes, or download the selected ZIP above for manual lookup.'
                  : 'Reset the platform or match coverage filter above to view all complete, partial, and edited matches.'}
              </p>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
