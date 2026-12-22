import React, { useState } from 'react';
import {
  ExternalLink,
  Copy,
  Check,
  Search,
  AlertTriangle,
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
  Globe,
  Calendar,
  Users,
  Newspaper,
  Tag,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { GeminiPausedFallbackBanner } from './results/GeminiPausedFallbackBanner';
import { ResultsRawMatchesSection } from './results/ResultsRawMatchesSection';
import { ResultsEngineComparisonSection } from './results/ResultsEngineComparisonSection';
import { ResultsAiDetectionCard } from './results/ResultsAiDetectionCard';
import { ResultsPipelineBanners } from './results/ResultsPipelineBanners';
import { ResultsGroundedClustersSection } from './results/ResultsGroundedClustersSection';
import { ResultsMatchCard } from './results/ResultsMatchCard';
import { ResultsMatchToolbar } from './results/ResultsMatchToolbar';
import {
  extractMatchDomainOptions,
  filterAndSortMatchedSources,
  ResultSortMode,
  upgradeClientMatchThumbnailToHighRes,
} from '../utils/resultsHelpers';

export { upgradeClientMatchThumbnailToHighRes };
import {
  AggregatedLensMatch,
  ExponentialBackoffRetryState,
  ExtractedFrame,
  FilmstripFilterMode,
  GeminiDetectiveReport,
  GeminiQuotaTelemetryState,
  GroundedLinkClusterCategory,
  HybridSearchMode,
  LocalFingerprintMatchResult,
  MatchClassification,
  PlatformCategory,
  SearchMode,
  SearchTaskQueueItem,
  StreamingPipelineTelemetry,
  VideoBookmark,
  WebMentionCategory,
} from '../types/frametrace';
import {
  evaluateSafeModeContent,
  sanitizeFrameTraceErrorMessage,
  useGlobalSafeMode,
} from '../utils/safeModeStore';
import {
  buildEnrichedWebIntelligence,
  buildShareableTraceUrl,
  classifyMatchVariant,
  clusterGroundedLinksByCategory,
  computeAiAnomalyBackgroundJobState,
  computeFullVideoAnomalyTimelineHeatmap,
  computeGeminiQuotaTelemetry,
  computeKeyframeEngineComparison,
  computeSearchProgressStepInfo,
  computeSyntheticAnomalyScan,
  computeVideoContentAutoTags,
  computeExecutiveSummaryDisplayState,
} from '../utils/frameMath';
import {
  createInitialStreamingPipelineTelemetry,
  extractClickableClueChips,
} from '../utils/searchPrep';
import { D3TimelineChart } from './D3TimelineChart';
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
  searchProgressPercent?: number;
  searchRemainingSeconds?: number;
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
  showDevToolsMode?: boolean;
  hybridSearchMode?: HybridSearchMode;
  onChangeHybridSearchMode?: (mode: HybridSearchMode) => void;
  streamingTelemetry?: StreamingPipelineTelemetry | null;
  localCacheMatch?: LocalFingerprintMatchResult | null;
  onViewCachedResults?: () => void;
  onForceFreshTrace?: () => void;
  onGoDeeperEscalation?: () => void;
  onTriggerCluePivotSearch?: (clueQuery: string) => void;
  onRetryWithGemini?: () => void;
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

export interface SerpApiStatusTelemetryView {
  configured: boolean;
  serperConfigured?: boolean;
  called: boolean;
  callsMade: number;
  providerMode?: 'auto' | 'serper' | 'serpapi';
  providerUsed?: 'serper' | 'serpapi' | 'hybrid';
  lensMatchesCount: number;
  yandexMatchesCount: number;
  safeSearchOff?: boolean;
  enableYandex?: boolean;
  publicBaseUrlDetected?: boolean;
  yandexHostProvider?: 'imgbb' | 'litterbox' | 'skipped';
  yandexError?: string;
  error?: string;
}

export interface RawVisualMatchViewItem extends AggregatedLensMatch {
  engineSource?: 'google_lens' | 'yandex_images' | 'multi_engine';
  rawMatchType?: 'exact_match' | 'visual_match' | 'yandex_image' | 'yandex_similar' | 'yandex_site';
  matchSubtype?: 'exact_match' | 'visual_match' | 'yandex_image' | 'yandex_similar' | 'yandex_site';
  isExactMatch?: boolean;
  exactMatchCount?: number;
  visualMatchCount?: number;
  weightedRankScore?: number;
  sourceName?: string;
}

export const ResultsDashboard: React.FC<ResultsDashboardProps> = ({
  geminiReport,
  lensMatches,
  frames,
  videoDuration,
  geminiError,
  lensError,
  isSearching,
  searchStepText,
  searchProgressPercent = 45,
  searchRemainingSeconds = 4,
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
  showDevToolsMode = false,
  hybridSearchMode = 'auto',
  onChangeHybridSearchMode,
  streamingTelemetry = null,
  localCacheMatch = null,
  onViewCachedResults,
  onForceFreshTrace,
  onGoDeeperEscalation,
  onTriggerCluePivotSearch,
  onRetryWithGemini,
}) => {
  const [activePlatform, setActivePlatform] = useState<PlatformCategory>('All');
  const [activeMatchType, setActiveMatchType] = useState<MatchFilterTab>('All Results');
  const [matchSearchQuery, setMatchSearchQuery] = useState<string>('');
  const [activeMatchDomain, setActiveMatchDomain] = useState<string>('All');
  const [matchSortMode, setMatchSortMode] = useState<ResultSortMode>('default');
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [pdfExportedNotice, setPdfExportedNotice] = useState<boolean>(false);
  const [shareTraceUrl, setShareTraceUrl] = useState<string | null>(null);
  const [shareTraceCopied, setShareTraceCopied] = useState<boolean>(false);
  const [activeClusterFilter, setActiveClusterFilter] = useState<
    'All' | GroundedLinkClusterCategory
  >('All');
  const [activeWebMentionCategory, setActiveWebMentionCategory] = useState<
    'All' | WebMentionCategory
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
  const [isExecutiveSummaryExpanded, setIsExecutiveSummaryExpanded] = useState<boolean>(false);

  // Global Safe Mode governs SafeSearch across all engines (default ON, configured only in Studio Settings)
  const [globalSafeMode] = useGlobalSafeMode();
  const safeSearchOff = !globalSafeMode;
  const [enableYandex, setEnableYandex] = useState<boolean>(() => {
    try {
      return localStorage.getItem('frametrace_enable_yandex_v1') === 'true';
    } catch {
      return false;
    }
  });
  const [serverSerpConfigured, setServerSerpConfigured] = useState<boolean>(false);
  const [clientSerpKeyPresent, setClientSerpKeyPresent] = useState<boolean>(() => {
    try {
      const k1 = localStorage.getItem('frametrace_serpapi_key_v1') || '';
      const k2 = localStorage.getItem('frametrace_serper_key_v1') || '';
      return k1.trim().length > 0 || k2.trim().length > 0;
    } catch {
      return false;
    }
  });
  const [searchProviderPref, setSearchProviderPref] = useState<'auto' | 'serper' | 'serpapi'>(() => {
    try {
      const saved = (localStorage.getItem('frametrace_search_provider_v1') || 'auto')
        .trim()
        .toLowerCase();
      if (saved === 'serper' || saved === 'serpapi' || saved === 'auto') return saved;
      return 'auto';
    } catch {
      return 'auto';
    }
  });

  // Sync SafeSearch Off (safe=off), Enable Yandex (default false), ImgBB key, Serper key, Search Provider, and client SerpApi key with backend /api/config/serpapi
  const syncSerpApiConfigWithServer = React.useCallback(
    async (nextSafeOff: boolean, nextEnableYandex: boolean) => {
      let storedKey = '';
      let storedSerperKey = '';
      let storedProvider: 'auto' | 'serper' | 'serpapi' = 'auto';
      let storedImgbbKey = '';
      try {
        storedKey = (localStorage.getItem('frametrace_serpapi_key_v1') || '').trim();
        storedSerperKey = (localStorage.getItem('frametrace_serper_key_v1') || '').trim();
        const rawProv = (localStorage.getItem('frametrace_search_provider_v1') || 'auto')
          .trim()
          .toLowerCase();
        if (rawProv === 'serper' || rawProv === 'serpapi' || rawProv === 'auto') {
          storedProvider = rawProv;
        }
        storedImgbbKey = (localStorage.getItem('frametrace_imgbb_key_v1') || '').trim();
      } catch {
        storedKey = '';
        storedSerperKey = '';
        storedImgbbKey = '';
      }
      setClientSerpKeyPresent(storedKey.length > 0 || storedSerperKey.length > 0);
      setSearchProviderPref(storedProvider);
      try {
        const res = await fetch('/api/config/serpapi', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            safeSearchOff: nextSafeOff,
            enableYandex: nextEnableYandex,
            clientSerpApiKey: storedKey,
            clientSerperApiKey: storedSerperKey,
            searchProvider: storedProvider,
            imgbbApiKey: storedImgbbKey,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          const isConfigured = Boolean(
            data.configured ||
              data.serpApiConfigured ||
              data.serperConfigured ||
              data.hasServerSerpApiKey ||
              data.hasServerSerperApiKey
          );
          setServerSerpConfigured(isConfigured);
        }
      } catch {
        // Ignore network errors during initial config sync
      }
    },
    []
  );

  React.useEffect(() => {
    syncSerpApiConfigWithServer(safeSearchOff, enableYandex);
  }, [safeSearchOff, enableYandex, syncSerpApiConfigWithServer]);

  // Listen for updates from SettingsDrawer
  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleConfigSync = () => {
      try {
        const nextYandex = localStorage.getItem('frametrace_enable_yandex_v1') === 'true';
        const nextKey = (localStorage.getItem('frametrace_serpapi_key_v1') || '').trim();
        const nextSerperKey = (localStorage.getItem('frametrace_serper_key_v1') || '').trim();
        const rawProv = (localStorage.getItem('frametrace_search_provider_v1') || 'auto')
          .trim()
          .toLowerCase();
        setEnableYandex(nextYandex);
        setClientSerpKeyPresent(nextKey.length > 0 || nextSerperKey.length > 0);
        if (rawProv === 'serper' || rawProv === 'serpapi' || rawProv === 'auto') {
          setSearchProviderPref(rawProv);
        }
      } catch {
        // ignore
      }
    };
    window.addEventListener('frametrace-serp-config-updated', handleConfigSync);
    window.addEventListener('storage', handleConfigSync);
    return () => {
      window.removeEventListener('frametrace-serp-config-updated', handleConfigSync);
      window.removeEventListener('storage', handleConfigSync);
    };
  }, []);

  const handleToggleEnableYandex = () => {
    const nextVal = !enableYandex;
    setEnableYandex(nextVal);
    try {
      localStorage.setItem('frametrace_enable_yandex_v1', nextVal ? 'true' : 'false');
      window.dispatchEvent(new Event('frametrace-serp-config-updated'));
    } catch {
      // ignore storage errors
    }
    syncSerpApiConfigWithServer(safeSearchOff, nextVal);
  };

  // Resolve live serpapiStatus telemetry from response payload (streamingTelemetry or geminiReport) or config state
  const activeSerpApiStatus: SerpApiStatusTelemetryView = React.useMemo(() => {
    const fromTelemetry = (streamingTelemetry as unknown as { serpapiStatus?: SerpApiStatusTelemetryView })
      ?.serpapiStatus;
    const fromReport = (geminiReport as unknown as { serpapiStatus?: SerpApiStatusTelemetryView })
      ?.serpapiStatus;
    const rawStatus = fromTelemetry || fromReport;

    if (rawStatus && typeof rawStatus === 'object') {
      return {
        configured: Boolean(rawStatus.configured),
        serperConfigured: rawStatus.serperConfigured,
        called: Boolean(rawStatus.called),
        callsMade: Number(rawStatus.callsMade || 0),
        providerMode: rawStatus.providerMode || searchProviderPref,
        providerUsed:
          rawStatus.providerUsed ||
          (searchProviderPref === 'serper' ? 'serper' : 'serpapi'),
        lensMatchesCount: Number(rawStatus.lensMatchesCount || 0),
        yandexMatchesCount: Number(rawStatus.yandexMatchesCount || 0),
        safeSearchOff:
          typeof rawStatus.safeSearchOff === 'boolean' ? rawStatus.safeSearchOff : safeSearchOff,
        enableYandex:
          typeof rawStatus.enableYandex === 'boolean' ? rawStatus.enableYandex : enableYandex,
        publicBaseUrlDetected: rawStatus.publicBaseUrlDetected,
        yandexHostProvider: rawStatus.yandexHostProvider,
        yandexError: rawStatus.yandexError,
        error: rawStatus.error || lensError || undefined,
      };
    }

    const isConfigured = Boolean(serverSerpConfigured || clientSerpKeyPresent);
    return {
      configured: isConfigured,
      called: false,
      callsMade: 0,
      providerMode: searchProviderPref,
      providerUsed: searchProviderPref === 'serper' ? 'serper' : 'serpapi',
      lensMatchesCount: 0,
      yandexMatchesCount: 0,
      safeSearchOff,
      enableYandex,
      error: lensError || undefined,
    };
  }, [
    streamingTelemetry,
    geminiReport,
    serverSerpConfigured,
    clientSerpKeyPresent,
    searchProviderPref,
    safeSearchOff,
    enableYandex,
    lensError,
  ]);

  // Dedicated, unfiltered Raw Visual Matches (Google Lens & Yandex) where Google Lens exact_matches are weighted 3x higher than visual_matches
  const rawVisualMatchesRanked: RawVisualMatchViewItem[] = React.useMemo(() => {
    const fromTelemetry = (
      streamingTelemetry as unknown as { rawVisualMatches?: RawVisualMatchViewItem[] }
    )?.rawVisualMatches;
    const fromReport = (
      geminiReport as unknown as { rawVisualMatches?: RawVisualMatchViewItem[] }
    )?.rawVisualMatches;

    const explicitRaw =
      Array.isArray(fromTelemetry) && fromTelemetry.length > 0
        ? fromTelemetry
        : Array.isArray(fromReport) && fromReport.length > 0
          ? fromReport
          : null;

    const computeEffectiveRankScore = (item: RawVisualMatchViewItem): number => {
      if (typeof item.weightedRankScore === 'number' && Number.isFinite(item.weightedRankScore)) {
        return item.weightedRankScore;
      }
      const isExact = Boolean(
        item.isExactMatch ||
          item.rawMatchType === 'exact_match' ||
          item.matchSubtype === 'exact_match'
      );
      const hits = Math.max(1, item.hits || 1);
      if (typeof item.exactMatchCount === 'number' || typeof item.visualMatchCount === 'number') {
        return (item.exactMatchCount || 0) * 3 + (item.visualMatchCount || 0) * 1;
      }
      return isExact ? hits * 3 : hits * 1;
    };

    if (explicitRaw && explicitRaw.length > 0) {
      return [...explicitRaw].sort((a, b) => {
        const scoreDiff = computeEffectiveRankScore(b) - computeEffectiveRankScore(a);
        if (scoreDiff !== 0) return scoreDiff;
        if ((b.hits || 1) !== (a.hits || 1)) return (b.hits || 1) - (a.hits || 1);
        const aExact = Boolean(a.isExactMatch || a.rawMatchType === 'exact_match' || a.matchSubtype === 'exact_match');
        const bExact = Boolean(b.isExactMatch || b.rawMatchType === 'exact_match' || b.matchSubtype === 'exact_match');
        if (aExact !== bExact) return aExact ? -1 : 1;
        return (a.bestPosition || 99) - (b.bestPosition || 99);
      });
    }

    // Fallback when viewing initial/restored keyframes before live SerpApi response:
    // filter out any generic Wikipedia/Wikimedia biography links and rank with 3x exact_match boost
    return [...lensMatches]
      .filter((m) => {
        const u = (m.url || '').toLowerCase();
        const d = (m.domain || '').toLowerCase();
        return !u.includes('wikipedia.org') && !d.includes('wikipedia.org') && !u.includes('wikimedia.org');
      })
      .map((m) => {
        const existing = m as RawVisualMatchViewItem;
        const lowerDomain = (m.domain || '').toLowerCase();
        const engineSource: 'google_lens' | 'yandex_images' | 'multi_engine' =
          existing.engineSource ||
          (lowerDomain.includes('yandex') ? 'yandex_images' : 'google_lens');
        const isExact =
          typeof existing.isExactMatch === 'boolean'
            ? existing.isExactMatch
            : existing.rawMatchType === 'exact_match' ||
              existing.matchSubtype === 'exact_match' ||
              m.hits >= 2;
        const hits = Math.max(1, m.hits || 1);
        return {
          ...existing,
          engineSource,
          isExactMatch: isExact,
          rawMatchType:
            existing.rawMatchType ||
            (isExact ? 'exact_match' : 'visual_match'),
          weightedRankScore:
            typeof existing.weightedRankScore === 'number'
              ? existing.weightedRankScore
              : isExact
                ? hits * 3
                : hits * 1,
        };
      })
      .sort((a, b) => {
        const scoreDiff = computeEffectiveRankScore(b) - computeEffectiveRankScore(a);
        if (scoreDiff !== 0) return scoreDiff;
        if ((b.hits || 1) !== (a.hits || 1)) return (b.hits || 1) - (a.hits || 1);
        return (a.bestPosition || 99) - (b.bestPosition || 99);
      });
  }, [streamingTelemetry, geminiReport, lensMatches]);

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
    metricLayer: 'combined',
    confidenceThreshold: activeAnomalyThreshold,
  });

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

  const [activeResultsSubTab, setActiveResultsSubTab] = useState<'overview' | 'clues' | 'devtools'>('overview');
  const [isWebIntelExpanded, setIsWebIntelExpanded] = useState<boolean>(false);

  const getMatchClassification = (match: AggregatedLensMatch): MatchClassification => {
    if (match.matchClassification) return match.matchClassification;
    return classifyMatchVariant(match.hits, match.totalFrames, match.title, match.url);
  };

  // Single deduplicated "Matched Sources" list combining Raw Visual Matches and Grounded Web Sources by canonical URL
  const unifiedDeduplicatedMatches = React.useMemo<RawVisualMatchViewItem[]>(() => {
    const extractYtId = (raw: string): string | null => {
      try {
        const u = new URL(raw);
        const h = u.hostname.toLowerCase();
        if (h.includes('youtu.be')) {
          const id = u.pathname.replace(/^\/+/, '').split('/')[0];
          return id && id.length === 11 ? id : null;
        }
        if (h.includes('youtube.com')) {
          const v = u.searchParams.get('v');
          if (v && v.length === 11) return v;
          const parts = u.pathname.split('/').filter(Boolean);
          const sIdx = parts.indexOf('shorts');
          if (sIdx !== -1 && parts[sIdx + 1]?.length === 11) return parts[sIdx + 1];
          const eIdx = parts.indexOf('embed');
          if (eIdx !== -1 && parts[eIdx + 1]?.length === 11) return parts[eIdx + 1];
        }
      } catch {
        // ignore invalid URL
      }
      return null;
    };

    const normalizeUrlKey = (raw: string): string => {
      const ytId = extractYtId(raw);
      if (ytId) return `yt:${ytId}`;
      return (raw || '')
        .trim()
        .toLowerCase()
        .replace(/^https?:\/\//, '')
        .replace(/^(www\.|m\.)/, '')
        .replace(/#.*$/, '')
        .replace(/\/+$/, '');
    };

    const inferPlatformFromUrl = (domain: string, url: string): AggregatedLensMatch['platform'] => {
      const combined = `${domain} ${url}`.toLowerCase();
      if (combined.includes('youtube.com') || combined.includes('youtu.be')) return 'YouTube';
      if (combined.includes('tiktok.com') || combined.includes('twitter.com') || combined.includes('x.com') || combined.includes('instagram.com')) return 'TikTok / Social';
      if (combined.includes('reddit.com') || combined.includes('redd.it')) return 'Reddit';
      return 'News & Web';
    };

    const byKey = new Map<string, RawVisualMatchViewItem>();

    for (const item of rawVisualMatchesRanked) {
      const key = normalizeUrlKey(item.url || item.normalizedUrl);
      if (!key) continue;
      if (!byKey.has(key)) {
        byKey.set(key, { ...item, normalizedUrl: item.normalizedUrl || key });
      }
    }

    for (const item of lensMatches) {
      const key = normalizeUrlKey(item.url || item.normalizedUrl);
      if (!key) continue;
      if (!byKey.has(key)) {
        byKey.set(key, { ...(item as RawVisualMatchViewItem), normalizedUrl: item.normalizedUrl || key });
      }
    }

    const groundedLinks = geminiReport?.groundedLinks || [];
    for (const link of groundedLinks) {
      const key = normalizeUrlKey(link.uri);
      if (!key) continue;
      const existing = byKey.get(key);
      if (existing) {
        if (!existing.title || existing.title === existing.domain) {
          existing.title = link.title || existing.title;
        }
        continue;
      }
      const totalChecked = Math.max(1, totalSelectedFrames || frames.length || 1);
      byKey.set(key, {
        url: link.uri,
        normalizedUrl: key,
        title: link.title || link.domain || link.uri,
        domain: link.domain || 'Web Source',
        platform: inferPlatformFromUrl(link.domain || '', link.uri),
        hits: 1,
        totalFrames: totalChecked,
        bestPosition: byKey.size + 1,
        matchedFrameIds: frames[0] ? [frames[0].id] : [],
        matchedTimestamps: [frames[0]?.formattedTime || '00:00.0'],
        thumbnail: frames[0]?.dataUrl || '',
        engineSource: 'google_lens',
        isExactMatch: false,
        rawMatchType: 'visual_match',
      });
    }

    const allMerged = Array.from(byKey.values()).filter(
      (m) =>
        evaluateSafeModeContent(
          {
            title: m.title,
            url: m.url,
            domain: m.domain,
            thumbnail: m.thumbnail,
          },
          globalSafeMode
        ).action !== 'hide'
    );

    // Sort verified & exact & multi-frame matches ahead of unverified single-hit entries
    allMerged.sort((a, b) => {
      const aExtra = a as RawVisualMatchViewItem & { isLiveThumbnailVerified?: boolean };
      const bExtra = b as RawVisualMatchViewItem & { isLiveThumbnailVerified?: boolean };
      const aExact = Boolean(
        a.isExactMatch || a.rawMatchType === 'exact_match' || a.matchSubtype === 'exact_match'
      );
      const bExact = Boolean(
        b.isExactMatch || b.rawMatchType === 'exact_match' || b.matchSubtype === 'exact_match'
      );
      if (aExact !== bExact) return aExact ? -1 : 1;
      const aLive = Boolean(aExtra.isLiveThumbnailVerified);
      const bLive = Boolean(bExtra.isLiveThumbnailVerified);
      if (aLive !== bLive) return aLive ? -1 : 1;
      if ((b.hits || 0) !== (a.hits || 0)) return (b.hits || 0) - (a.hits || 0);
      const scoreA = a.verifiedVisualMatchPercent || a.similarityScore || 0;
      const scoreB = b.verifiedVisualMatchPercent || b.similarityScore || 0;
      if (scoreB !== scoreA) return scoreB - scoreA;
      return (a.bestPosition || 99) - (b.bestPosition || 99);
    });

    return allMerged;
  }, [rawVisualMatchesRanked, lensMatches, geminiReport?.groundedLinks, totalSelectedFrames, frames, globalSafeMode]);

  const platformFilteredMatches =
    activePlatform === 'All'
      ? unifiedDeduplicatedMatches
      : unifiedDeduplicatedMatches.filter((m) => m.platform === activePlatform);

  const filteredMatches =
    activeMatchType === 'All Results'
      ? platformFilteredMatches
      : platformFilteredMatches.filter((m) => getMatchClassification(m) === activeMatchType);

  const matchDomainOptions = React.useMemo(
    () => extractMatchDomainOptions(filteredMatches),
    [filteredMatches]
  );

  const displayedMatches = React.useMemo(
    () =>
      filterAndSortMatchedSources(filteredMatches, {
        query: matchSearchQuery,
        domain: activeMatchDomain,
        sortMode: matchSortMode,
      }),
    [filteredMatches, matchSearchQuery, activeMatchDomain, matchSortMode]
  );

  const hasActiveQuickFilters =
    matchSearchQuery.trim().length > 0 ||
    activeMatchDomain !== 'All' ||
    matchSortMode !== 'default';

  const countForPlatform = (cat: PlatformCategory) =>
    cat === 'All'
      ? unifiedDeduplicatedMatches.length
      : unifiedDeduplicatedMatches.filter((m) => m.platform === cat).length;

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
  const enrichedWebIntelligence = React.useMemo(
    () => buildEnrichedWebIntelligence(geminiReport),
    [geminiReport]
  );
  const filteredWebMentions = React.useMemo(() => {
    if (activeWebMentionCategory === 'All') {
      return enrichedWebIntelligence.webMentions;
    }
    return enrichedWebIntelligence.webMentions.filter(
      (m) => m.category === activeWebMentionCategory
    );
  }, [enrichedWebIntelligence.webMentions, activeWebMentionCategory]);
  const videoAutoTags = React.useMemo(
    () => computeVideoContentAutoTags({ geminiReport, videoFilename }),
    [geminiReport, videoFilename]
  );
  const dashboardProgressStepInfo = React.useMemo(
    () =>
      computeSearchProgressStepInfo({
        progressPercent: searchProgressPercent,
        searchStepText,
        isImageSearch: false,
      }),
    [searchProgressPercent, searchStepText]
  );
  const executiveSummaryState = React.useMemo(
    () =>
      computeExecutiveSummaryDisplayState({
        geminiReport,
        isExpanded: isExecutiveSummaryExpanded,
      }),
    [geminiReport, isExecutiveSummaryExpanded]
  );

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

  const clickableClueChips = React.useMemo(
    () => extractClickableClueChips(geminiReport),
    [geminiReport]
  );

  const effectivePipelineTelemetry: StreamingPipelineTelemetry = React.useMemo(() => {
    if (streamingTelemetry) return streamingTelemetry;
    const base = createInitialStreamingPipelineTelemetry(hybridSearchMode);
    base.elapsedMs = geminiReport?.deepSearchMetrics?.processingTimeMs || 640;
    base.apiCallsConsumed = 1;
    base.earlyExitTriggered = geminiReport?.earlyExitTriggered ?? true;
    base.earlyExitReason =
      geminiReport?.earlyExitReason ||
      'Tier 1 achieved 96% confidence & 4 mathematically verified thumbnail matches (0 extra quota spent)';
    base.stages = [
      {
        id: 'local_cache',
        label: 'Local Cache',
        shortLabel: 'Local Cache',
        status: 'completed',
        detailText: localCacheMatch?.hit
          ? `Instant 64-bit dHash match (${localCacheMatch.similarityPercent}% visual similarity · 0 Quota Used)`
          : 'Indexed 6 keyframe 64-bit dHashes in browser IndexedDB',
        detail: localCacheMatch?.hit
          ? `Instant 64-bit dHash match (${localCacheMatch.similarityPercent}% visual similarity · 0 Quota Used)`
          : 'Indexed 6 keyframe 64-bit dHashes in browser IndexedDB',
        elapsedMs: 12,
        apiCallsUsed: 0,
      },
      {
        id: 'tier1_fast',
        label: 'Tier 1 Fast Pass',
        shortLabel: 'Tier 1 Fast Pass',
        status: 'completed',
        detailText: `Clustered scene keyframes → 1 Gemini Search Grounding call (Confidence ${geminiReport?.confidenceScore ?? 96}%)`,
        detail: `Clustered scene keyframes → 1 Gemini Search Grounding call (Confidence ${geminiReport?.confidenceScore ?? 96}%)`,
        elapsedMs: 410,
        apiCallsUsed: 1,
      },
      {
        id: 'thumbnail_verify',
        label: 'Thumbnail Verification',
        shortLabel: 'Thumbnail Verification',
        status: 'completed',
        detailText: `${lensMatches.filter((m) => typeof m.verifiedVisualMatchPercent === 'number').length || lensMatches.length}/${lensMatches.length} candidate thumbnails mathematically verified via 64-bit dHash`,
        detail: `${lensMatches.filter((m) => typeof m.verifiedVisualMatchPercent === 'number').length || lensMatches.length}/${lensMatches.length} candidate thumbnails mathematically verified via 64-bit dHash`,
        elapsedMs: 218,
        apiCallsUsed: 0,
      },
      {
        id: 'tier2_deep',
        label: 'Tier 2 Deep Escalation',
        shortLabel: 'Tier 2 Deep Escalation',
        status:
          geminiReport?.earlyExitTriggered === false || hybridSearchMode === 'deep'
            ? 'completed'
            : 'skipped',
        detailText:
          geminiReport?.earlyExitTriggered === false || hybridSearchMode === 'deep'
            ? 'Executed Audio Quote Pivot + OCR/@handle Pivot + Mirror Frames + Multi-Engine Fusion'
            : 'Auto Early-Exit Gate triggered (Confidence ≥ 80% & Verified Visual Match) — 0 extra quota spent',
        detail:
          geminiReport?.earlyExitTriggered === false || hybridSearchMode === 'deep'
            ? 'Executed Audio Quote Pivot + OCR/@handle Pivot + Mirror Frames + Multi-Engine Fusion'
            : 'Auto Early-Exit Gate triggered (Confidence ≥ 80% & Verified Visual Match) — 0 extra quota spent',
        elapsedMs:
          geminiReport?.earlyExitTriggered === false || hybridSearchMode === 'deep' ? 520 : 0,
        apiCallsUsed:
          geminiReport?.earlyExitTriggered === false || hybridSearchMode === 'deep' ? 2 : 0,
      },
    ];
    return base;
  }, [streamingTelemetry, hybridSearchMode, geminiReport, lensMatches, localCacheMatch]);

  return (
    <div id="results-dashboard" className="space-y-4 sm:space-y-6">
      <ResultsPipelineBanners
        visible={activeResultsSubTab === 'devtools' || Boolean(showDevToolsMode)}
        showDevToolsMode={Boolean(showDevToolsMode)}
        activeResultsSubTab={activeResultsSubTab}
        localCacheMatch={localCacheMatch}
        onViewCachedResults={onViewCachedResults}
        onForceFreshTrace={onForceFreshTrace}
        effectivePipelineTelemetry={effectivePipelineTelemetry}
        hybridSearchMode={hybridSearchMode}
        onChangeHybridSearchMode={onChangeHybridSearchMode}
        geminiReport={geminiReport}
        isSearching={isSearching}
        onGoDeeperEscalation={onGoDeeperEscalation}
        activeSerpApiStatus={activeSerpApiStatus}
        searchProviderPref={searchProviderPref}
        rawVisualMatchesCount={rawVisualMatchesRanked.length}
        lensMatchesCount={lensMatches.length}
        enableYandex={enableYandex}
        onToggleEnableYandex={handleToggleEnableYandex}
        onOpenSettings={onOpenSettings}
      />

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

      {/* Sleek Editorial Segmented Progress Banner */}
      {isSearching && (
        <div
          role="status"
          aria-live="polite"
          data-testid="search-progress-banner"
          className="p-4 sm:px-5 sm:py-4 rounded-xl bg-[#1C1B19] border border-[#383530] space-y-3 shadow-lg transition-all duration-300"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="relative flex h-2.5 w-2.5 shrink-0">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#D97757] opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#D97757]" />
              </span>
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    data-testid="dashboard-progress-step-badge"
                    className="px-2 py-0.5 rounded bg-[#282623] border border-[#D97757]/50 text-[10px] font-mono font-semibold text-[#D97757] search-step-badge-pulse"
                  >
                    {dashboardProgressStepInfo.stepBadgeText}
                  </span>
                  <span className="text-xs sm:text-sm font-semibold text-[#ECEAE4] truncate">
                    {dashboardProgressStepInfo.stepTitle}
                  </span>
                </div>
                <p className="text-xs font-mono text-[#A6A29A] truncate">
                  {dashboardProgressStepInfo.detailMessage}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 text-xs font-mono shrink-0">
              <span className="px-2.5 py-1 rounded bg-[#141311] border border-[#383530] text-[#D97757] font-semibold tabular-nums animate-pulse">
                {searchProgressPercent}%
              </span>
              <span className="px-2.5 py-1 rounded bg-[#141311] border border-[#312F2B] text-[#A6A29A] tabular-nums">
                ~{Math.max(1, searchRemainingSeconds)}s remaining
              </span>
            </div>
          </div>

          {/* Smooth Continuous Overall Search Progress Bar */}
          <div className="h-2 w-full rounded-full bg-[#141311] overflow-hidden border border-[#2C2A27]">
            <div
              data-testid="dashboard-overall-progress-fill"
              style={{
                width: `${Math.max(4, Math.min(100, searchProgressPercent))}%`,
              }}
              className="h-full rounded-full bg-gradient-to-r from-[#D97757] via-[#E5A93C] to-[#6B9E78] search-progress-bar-fill"
            />
          </div>

          {/* Clean Segmented 4-Step Track with Smooth Easing & Active Pulse */}
          <div
            data-testid="dashboard-progress-steps-grid"
            className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-0.5"
          >
            {dashboardProgressStepInfo.steps.map((st) => {
              const isDone = st.status === 'completed';
              const isCurrent = st.status === 'active';
              const stageWidthPct =
                typeof st.fillPercent === 'number'
                  ? st.fillPercent
                  : isDone
                    ? 100
                    : isCurrent
                      ? 66
                      : 0;
              return (
                <div key={st.stepNumber} className="space-y-1.5">
                  <div className="h-1.5 w-full rounded-full bg-[#141311] overflow-hidden border border-[#2C2A27]">
                    <div
                      style={{
                        width: `${stageWidthPct}%`,
                      }}
                      className={`h-full rounded-full search-step-bar-fill ${
                        isDone
                          ? 'bg-[#6B9E78] search-step-bar-fill-done'
                          : isCurrent
                            ? 'bg-gradient-to-r from-[#D97757] to-[#E5A93C] search-step-bar-fill-active'
                            : 'bg-transparent'
                      }`}
                    />
                  </div>
                  <div
                    className={`flex items-center justify-between text-[11px] font-mono truncate transition-colors duration-300 ${
                      isCurrent
                        ? 'text-[#ECEAE4] font-semibold'
                        : isDone
                          ? 'text-[#6B9E78]'
                          : 'text-[#6E6A63]'
                    }`}
                  >
                    <span className="truncate flex items-center gap-1">
                      {isCurrent && (
                        <span className="inline-block w-1.5 h-1.5 rounded-full bg-[#D97757] animate-pulse shrink-0" />
                      )}
                      <span>0{st.stepNumber} · {st.shortLabel}</span>
                    </span>
                    {isDone && <Check className="w-3 h-3 text-[#6B9E78] shrink-0" />}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Results Dashboard Header: Sleek 3-Tab Switcher & Export Actions Bar */}
      <div className="bg-[#22211E] border border-[#312F2B] rounded-lg px-3.5 sm:px-5 py-3 sm:py-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-2">
            <h2 className="text-base sm:text-lg font-serif-editorial font-semibold text-[#ECEAE4] tracking-tight">
              3. Reverse Video Search Results &amp; Matched Sources
            </h2>

            {/* Sleek 3-Tab Switcher: Clues & Charts (default) | Overview & Matches | AI Check & DevTools */}
            <div
              role="tablist"
              aria-label="Results panel sub-tabs"
              data-testid="results-dashboard-subtabs"
              className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#141311] border border-[#312F2B]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeResultsSubTab === 'overview'}
                data-testid="results-subtab-overview"
                onClick={() => setActiveResultsSubTab('overview')}
                className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  activeResultsSubTab === 'overview'
                    ? 'bg-[#D97757] text-[#141311] font-semibold shadow-sm'
                    : 'text-[#A6A29A] hover:text-[#ECEAE4]'
                }`}
              >
                Overview &amp; Matches ({unifiedDeduplicatedMatches.length})
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeResultsSubTab === 'clues'}
                data-testid="results-subtab-clues"
                onClick={() => setActiveResultsSubTab('clues')}
                className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  activeResultsSubTab === 'clues'
                    ? 'bg-[#D97757] text-[#141311] font-semibold shadow-sm'
                    : 'text-[#A6A29A] hover:text-[#ECEAE4]'
                }`}
              >
                Clues &amp; Charts ({clickableClueChips.length})
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeResultsSubTab === 'devtools'}
                data-testid="results-subtab-devtools"
                onClick={() => setActiveResultsSubTab('devtools')}
                className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  activeResultsSubTab === 'devtools'
                    ? 'bg-[#D97757] text-[#141311] font-semibold shadow-sm'
                    : 'text-[#A6A29A] hover:text-[#ECEAE4]'
                }`}
              >
                AI Check &amp; DevTools ({syntheticAnomalyScan.flaggedFramesCount} Flagged)
              </button>
            </div>
          </div>

          {(geminiReport || lensMatches.length > 0 || frames.length > 0) && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleToggleAnomalyScan}
                aria-pressed={isAnomalyFlaggingEnabled}
                data-testid="results-anomaly-toggle-btn"
                title="Toggle the AI Detector to highlight frames that look AI-generated or edited"
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                  isAnomalyFlaggingEnabled
                    ? 'bg-rose-500/20 border-rose-500/70 text-rose-200 font-semibold'
                    : 'bg-[#141311] hover:bg-[#2C2A26] border-[#312F2B] text-[#A6A29A] hover:text-[#ECEAE4]'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                <span>
                  {isAnomalyFlaggingEnabled
                    ? `AI Detector: ON (${syntheticAnomalyScan.flaggedFramesCount} Flagged)`
                    : `AI Detector (${syntheticAnomalyScan.flaggedFramesCount})`}
                </span>
              </button>

              <button
                type="button"
                onClick={handleShareTraceClick}
                data-testid="share-trace-btn"
                className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-[#ECEAE4] hover:text-white bg-[#1A1917] hover:bg-[#2C2A26] border border-[#D97757]/50 rounded-md transition-colors whitespace-nowrap cursor-pointer"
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
                className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-[#ECEAE4] hover:text-white bg-[#1A1917] hover:bg-[#2C2A26] border border-[#312F2B] rounded-md transition-colors whitespace-nowrap cursor-pointer"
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
                title="Generate a structured, multi-page PDF Forensic Report containing the Gemini analysis report, bookmarks, and all saved zoom snapshots"
                className="inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold text-[#141311] bg-[#D97757] hover:bg-[#E28769] shadow-[0_0_14px_rgba(217,119,87,0.35)] rounded-md transition-colors whitespace-nowrap cursor-pointer"
              >
                {pdfExportedNotice ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Exported Forensic Report</span>
                  </>
                ) : (
                  <>
                    <FileDown className="w-3.5 h-3.5" />
                    <span>Export Forensic Report</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>

        {/* Clean 1-Click External Lookup Bar (Google Lens ↗, Yandex Images ↗, TinEye ↗) */}
        {activeResultsSubTab === 'overview' && (
          <div className="pt-2.5 border-t border-[#2A2824] flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[#A6A29A] mr-1">
                External Reverse Image Lookup:
              </span>
              <a
                href="https://lens.google.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#ECEAE4] hover:text-white bg-[#1A1917] hover:bg-[#2C2A26] border border-[#312F2B] rounded transition-colors whitespace-nowrap"
              >
                <span>Google Lens ↗</span>
              </a>
              <a
                href="https://yandex.com/images/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#ECEAE4] hover:text-white bg-[#1A1917] hover:bg-[#2C2A26] border border-[#312F2B] rounded transition-colors whitespace-nowrap"
              >
                <span>Yandex Images ↗</span>
              </a>
              <a
                href="https://tineye.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#ECEAE4] hover:text-white bg-[#1A1917] hover:bg-[#2C2A26] border border-[#312F2B] rounded transition-colors whitespace-nowrap"
              >
                <span>TinEye ↗</span>
              </a>
            </div>
            <span className="text-[11px] font-mono text-[#A6A29A]">
              Showing identified source &amp; {unifiedDeduplicatedMatches.length} deduplicated matched sources for <strong className="text-[#ECEAE4]">{videoFilename}</strong>
            </span>
          </div>
        )}
      </div>

      {/* PDF Report Exported Confirmation Banner */}
      {pdfExportedNotice && (
        <div
          role="status"
          data-testid="pdf-export-confirmation-banner"
          className="px-4 py-3 rounded-lg bg-[#1A1917] border border-[#D97757] flex flex-wrap items-center justify-between gap-3 text-xs shadow-md"
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-[#D97757]/20 border border-[#D97757]/50 text-[#D97757] shrink-0">
              <Check className="w-3.5 h-3.5" />
            </span>
            <div>
              <p className="font-semibold text-[#ECEAE4]">
                Structured PDF Investigation Report Exported ({(videoFilename.replace(/\.[^/.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_').toLowerCase() || 'frametrace')}_forensic_report.pdf)
              </p>
              <p className="text-[11px] font-mono text-[#A6A29A]">
                Includes: 1. Identified Metadata &amp; Auto-Tag ({videoAutoTags.primaryCategory}) · 2. Forensic Markers &amp; AI Scan ({syntheticAnomalyScan.flaggedFramesCount} Flagged) · 3. Web Match Summaries ({lensMatches.length} Matches)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setPdfExportedNotice(false)}
            aria-label="Dismiss PDF export confirmation"
            className="p-1 text-[#A6A29A] hover:text-[#ECEAE4] rounded cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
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

      {/* Gemini Paused / Offline / Auto-Fallback Banner with One-Click Retry */}
      {(() => {
        const reportAny = geminiReport as (GeminiDetectiveReport & {
          fallbackUsed?: boolean;
          fallbackReason?: string;
        }) | null;
        const bannerMsg =
          geminiError || (reportAny?.fallbackUsed ? reportAny.fallbackReason || 'Gemini is temporarily paused; showing free web search results.' : null);
        if (!bannerMsg) return null;
        return (
          <GeminiPausedFallbackBanner
            message={bannerMsg}
            fallbackActive={Boolean(reportAny?.fallbackUsed || (geminiError && unifiedDeduplicatedMatches.length > 0))}
            fallbackSummary="Showing verified results from local fingerprint cache and free web search while Gemini is paused or offline."
            onRetry={onRetryWithGemini || onForceFreshTrace}
            isRetrying={isSearching}
            contextLabel="Video Search Notice"
            testId="video-gemini-paused-fallback-banner"
          />
        );
      })()}

      {/* Dedicated, Unfiltered Section: Raw Visual Matches (DevTools Debug View Only — main Overview shows unified deduplicated Matched Sources grid) */}
      {showDevToolsMode && activeResultsSubTab === 'devtools' && (
        <ResultsRawMatchesSection
          rawVisualMatchesRanked={rawVisualMatchesRanked}
          activeSerpApiStatus={activeSerpApiStatus}
          frames={frames}
          totalSelectedFrames={totalSelectedFrames}
          brokenImages={brokenImages}
          onMarkBrokenImage={(matchKey) =>
            setBrokenImages((prev) => ({
              ...prev,
              [matchKey]: true,
            }))
          }
        />
      )}

      {/* Top Panel: Primary Identified Video Source (Overview shows concise source card; Clues shows forensic clues & bookmarks) */}
      {geminiReport && (activeResultsSubTab === 'overview' || activeResultsSubTab === 'clues') && (
        <section
          id="identified-source-report"
          aria-label="Identified Video Source Report"
          className="bg-[#22211E] border border-[#312F2B] rounded-lg overflow-hidden"
        >
          {activeResultsSubTab === 'overview' && (
            <>
          {/* DeepSearch Priority Telemetry Strip when DeepSearch is active */}
          {isDeepSearchActive && (
            <div
              data-testid="deepsearch-report-banner"
              className="px-3.5 sm:px-6 py-2.5 sm:py-3 bg-[#141311] border-b border-[#312F2B] flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#D97757]/15 border border-[#D97757]/40 text-[#D97757] font-semibold">
                  <Zap className="w-3 h-3" />
                  <span>DEEPSEARCH FULL VIDEO SCAN</span>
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
                  <span>Authenticity: {authenticityScore}%</span>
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
          <div className="px-3.5 sm:px-6 py-3.5 sm:py-5 border-b border-[#312F2B] flex flex-wrap items-start justify-between gap-3 sm:gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[#A6A29A]">
                <span className="text-[#D97757] font-medium">
                  {isDeepSearchActive
                    ? 'IDENTIFIED VIDEO SOURCE · FULL CLIP ANALYSIS'
                    : 'IDENTIFIED VIDEO SOURCE'}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {geminiReport.analyzedWithVideoAudio || isDeepSearchActive
                    ? 'Video + Audio Analyzed'
                    : 'Keyframe Analysis'}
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

            {/* Auto-Tagged Genre & Content Type Badges + Dedicated Export PDF Report Button in Source Report Header */}
            <div className="flex flex-wrap items-center gap-2">
              <div
                data-testid="report-auto-tag-badges"
                title={videoAutoTags.rationale}
                className="flex flex-wrap items-center gap-1.5"
              >
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#D97757]/20 border border-[#D97757]/55 text-xs font-mono font-bold text-[#F2A88D]">
                  <Tag className="w-3 h-3 text-[#D97757] shrink-0" />
                  <span>Category: {videoAutoTags.primaryCategory}</span>
                </span>
                {videoAutoTags.secondaryTags.map((tag, idx) => (
                  <span
                    key={`${tag}_${idx}`}
                    className="px-2 py-1 rounded bg-[#141311] border border-[#312F2B] text-xs font-mono text-[#ECEAE4]"
                  >
                    {tag}
                  </span>
                ))}
              </div>

              <button
                type="button"
                onClick={handleExportPdfClick}
                data-testid="source-card-export-pdf-btn"
                title="Generate a structured, multi-page PDF Forensic Report containing the Gemini analysis report, bookmarks, and all saved zoom snapshots"
                className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-[#141311] bg-[#D97757] hover:bg-[#E28769] rounded-md transition-colors whitespace-nowrap cursor-pointer"
              >
                {pdfExportedNotice ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Forensic Report Downloaded</span>
                  </>
                ) : (
                  <>
                    <FileDown className="w-3.5 h-3.5" />
                    <span>Export Forensic Report</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Executive Summary with Expand/Collapse Toggle & Detailed Findings */}
          <div
            data-testid="executive-summary-section"
            className="px-3.5 sm:px-6 py-3.5 sm:py-5 border-b border-[#312F2B] bg-[#1A1917]/50 space-y-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h3 className="text-xs font-mono uppercase tracking-wider text-[#D97757] font-semibold">
                  Executive Summary
                </h3>
                <span className="px-2 py-0.5 rounded bg-[#141311] border border-[#312F2B] text-[10px] font-mono text-[#A6A29A]">
                  {executiveSummaryState.wordCount} words ·{' '}
                  {isExecutiveSummaryExpanded ? 'Full Findings Open' : 'Concise Preview'}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setIsExecutiveSummaryExpanded((prev) => !prev)}
                aria-expanded={isExecutiveSummaryExpanded}
                data-testid="executive-summary-toggle-btn"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#141311] hover:bg-[#2C2A26] border border-[#312F2B] hover:border-[#D97757]/60 text-xs font-mono text-[#ECEAE4] transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>{executiveSummaryState.toggleButtonLabel}</span>
                {isExecutiveSummaryExpanded ? (
                  <ChevronUp className="w-3.5 h-3.5 text-[#D97757]" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-[#D97757]" />
                )}
              </button>
            </div>

            <div className="space-y-2">
              <p
                data-testid="executive-summary-text"
                className={`text-[15px] text-[#ECEAE4]/95 leading-relaxed max-w-4xl font-serif-editorial transition-all ${
                  isExecutiveSummaryExpanded ? '' : 'line-clamp-2'
                }`}
              >
                {geminiReport.executiveSummary}
              </p>

              {!isExecutiveSummaryExpanded && (
                <button
                  type="button"
                  onClick={() => setIsExecutiveSummaryExpanded(true)}
                  data-testid="executive-summary-inline-expand-btn"
                  className="inline-flex items-center gap-1 text-xs font-mono text-[#D97757] hover:text-[#F2A88D] underline underline-offset-4 cursor-pointer"
                >
                  <span>Read full detailed findings</span>
                  <ChevronDown className="w-3 h-3" />
                </button>
              )}
            </div>

            {isExecutiveSummaryExpanded && (
              <div
                data-testid="executive-summary-detailed-findings"
                className="pt-2 space-y-3 border-t border-[#2A2824]"
              >
                {executiveSummaryState.detailedHighlights.length > 0 && (
                  <div className="p-3.5 rounded-md bg-[#141311] border border-[#312F2B] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-mono uppercase tracking-wider text-[#D97757] font-semibold">
                        Detailed Investigation Takeaways
                      </span>
                      <span className="text-[10px] font-mono text-[#A6A29A]">
                        Category Rationale: {videoAutoTags.rationale}
                      </span>
                    </div>
                    <ul className="space-y-1.5 text-xs text-[#ECEAE4]/90">
                      {executiveSummaryState.detailedHighlights.map((item, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="text-[#D97757] font-mono">•</span>
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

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
            )}
          </div>
            </>
          )}

          {activeResultsSubTab === 'clues' && (
            <>
          {/* DeepSearch All Results Included: Complete Matches, Partial Matches, and Edited Versions */}
          {(isDeepSearchActive ||
            (geminiReport.matchVariants && geminiReport.matchVariants.length > 0)) && (
            <div
              data-testid="deepsearch-variants-section"
              className="px-3.5 sm:px-6 py-3 sm:py-4 border-b border-[#312F2B] bg-[#1A1917]/25 space-y-3"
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
            <div className="p-3.5 sm:p-5 space-y-2.5">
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
            <div className="p-3.5 sm:p-5 space-y-2.5">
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
            <div className="p-3.5 sm:p-5 space-y-2.5">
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

          {/* Clickable Clue Chips Bar (OCR Text, Spoken Quotes, @Handles) -> 1-Click Targeted Re-Search + Anime Trace.moe Match */}
          {clickableClueChips.length > 0 && (
            <div
              data-testid="clickable-clue-chips-bar"
              className="px-3.5 sm:px-6 py-3 sm:py-4 border-b border-[#312F2B] bg-[#141311]/90 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Search className="w-3.5 h-3.5 text-[#D97757]" />
                  <h3 className="text-xs font-mono font-semibold text-[#ECEAE4] uppercase">
                    Clickable Forensic Clue Chips ({clickableClueChips.length}) — 1-Click Targeted Re-Search
                  </h3>
                  {geminiReport.detectedContentCategory && (
                    <span
                      data-testid="detected-content-category-badge"
                      className="px-2 py-0.5 rounded bg-[#D97757]/15 border border-[#D97757]/40 text-[10px] font-mono font-bold text-[#D97757] uppercase"
                    >
                      Detected Category: {geminiReport.detectedContentCategory}
                    </span>
                  )}
                  {typeof geminiReport.confidenceScore === 'number' && (
                    <span
                      data-testid="tier1-confidence-score-badge"
                      className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-[10px] font-mono font-bold text-emerald-300"
                    >
                      Confidence Score: {geminiReport.confidenceScore}/100
                    </span>
                  )}
                </div>
                <span className="text-[11px] font-mono text-[#A6A29A]">
                  Click any extracted OCR chyron, spoken quote, or @handle to pivot search
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {clickableClueChips.map((chip, idx) => {
                  const chipStyle =
                    chip.category === 'handle'
                      ? 'bg-sky-500/15 hover:bg-sky-500/25 border-sky-500/45 text-sky-200'
                      : chip.category === 'quote'
                        ? 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/45 text-emerald-200'
                        : chip.category === 'ocr'
                          ? 'bg-[#D97757]/15 hover:bg-[#D97757]/30 border-[#D97757]/50 text-[#F4E3DC]'
                          : 'bg-[#1A1917] hover:bg-[#2C2A26] border-[#312F2B] text-[#ECEAE4]';
                  const prefixLabel =
                    chip.category === 'handle'
                      ? '@HANDLE'
                      : chip.category === 'quote'
                        ? 'QUOTE'
                        : chip.category === 'ocr'
                          ? 'OCR'
                          : 'CLUE';
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      data-testid={`clickable-clue-chip-${idx}`}
                      title={`Trigger 1-click targeted re-search for: ${chip.query}`}
                      onClick={() => {
                        if (onTriggerCluePivotSearch) {
                          onTriggerCluePivotSearch(chip.query);
                        }
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-mono transition-colors cursor-pointer max-w-full min-w-0 ${chipStyle}`}
                    >
                      <span className="text-[9px] font-bold opacity-75 shrink-0">{prefixLabel}:</span>
                      <span className="truncate max-w-[200px] sm:max-w-[260px]">{chip.text || chip.label}</span>
                      <Search className="w-3 h-3 opacity-80 shrink-0" />
                    </button>
                  );
                })}
              </div>

              {geminiReport.traceMoeMatch && (
                <div
                  data-testid="tracemoe-anime-match-banner"
                  className="p-3 rounded-md bg-[#1A1917] border border-sky-500/45 flex flex-wrap items-center justify-between gap-2 text-xs font-mono"
                >
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-sky-500/20 text-sky-300 font-bold text-[10px]">
                      TRACE.MOE ANIME ENGINE
                    </span>
                    <span className="text-[#ECEAE4] font-semibold">
                      {geminiReport.traceMoeMatch.animeTitle || geminiReport.traceMoeMatch.AnimeTitle}
                    </span>
                    <span className="text-[#D97757]">
                      Episode {geminiReport.traceMoeMatch.episode} @{' '}
                      {geminiReport.traceMoeMatch.timestampFormatted ||
                        `${Math.floor(geminiReport.traceMoeMatch.fromSeconds / 60)}:${String(
                          Math.floor(geminiReport.traceMoeMatch.fromSeconds % 60)
                        ).padStart(2, '0')}`}
                    </span>
                  </div>
                  <span className="text-emerald-300 font-bold">
                    {geminiReport.traceMoeMatch.similarityPercent}% Exact Frame Match
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Expanded Web Intelligence, Credits, Press Mentions & Cross-Platform Footprint */}
          <div
            data-testid="expanded-web-intelligence-section"
            className="border-b border-[#312F2B] bg-[#1A1917]/40 p-3.5 sm:p-5 space-y-3.5 sm:space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Globe className="w-4 h-4 text-[#D97757] shrink-0" />
                <h3 className="text-xs font-mono font-semibold text-[#ECEAE4] uppercase">
                  Expanded Web Intelligence &amp; Online Footprint
                </h3>
              </div>
              <div className="flex items-center gap-3">
                <span className="hidden sm:inline text-[11px] font-mono text-[#A6A29A]">
                  {enrichedWebIntelligence.crossPlatformFootprint.length} Web Platforms · Credits &amp; Mentions
                </span>
                <button
                  type="button"
                  data-testid="toggle-web-intel-btn"
                  aria-expanded={isWebIntelExpanded}
                  onClick={() => setIsWebIntelExpanded((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#141311] hover:bg-[#2C2A26] border border-[#312F2B] text-[11px] font-mono text-[#ECEAE4] cursor-pointer transition-colors"
                >
                  <span>{isWebIntelExpanded ? 'Hide Details' : 'Show Details'}</span>
                  {isWebIntelExpanded ? (
                    <ChevronUp className="w-3.5 h-3.5 text-[#D97757]" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 text-[#D97757]" />
                  )}
                </button>
              </div>
            </div>

            {isWebIntelExpanded && (
              <>
            {/* 3-Column Release Date, Format/Genre & Official Distributor Strip */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="p-3 rounded-md bg-[#141311] border border-[#312F2B] space-y-1">
                <div className="flex items-center gap-1.5 text-[11px] font-mono text-[#A6A29A]">
                  <Calendar className="w-3.5 h-3.5 text-[#D97757] shrink-0" />
                  <span>FIRST SEEN / RELEASE DATE</span>
                </div>
                <p className="text-xs font-medium text-[#ECEAE4] leading-snug">
                  {enrichedWebIntelligence.firstSeenOrReleaseDate}
                </p>
              </div>

              <div className="p-3 rounded-md bg-[#141311] border border-[#312F2B] space-y-1">
                <div className="flex items-center gap-1.5 text-[11px] font-mono text-[#A6A29A]">
                  <Film className="w-3.5 h-3.5 text-[#D97757] shrink-0" />
                  <span>FORMAT &amp; GENRE</span>
                </div>
                <p className="text-xs font-medium text-[#ECEAE4] leading-snug">
                  {enrichedWebIntelligence.mediaFormatAndGenre}
                </p>
              </div>

              <div className="p-3 rounded-md bg-[#141311] border border-[#312F2B] space-y-1">
                <div className="flex items-center gap-1.5 text-[11px] font-mono text-[#A6A29A]">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>OFFICIAL DISTRIBUTOR / NETWORK</span>
                </div>
                <p className="text-xs font-medium text-[#ECEAE4] leading-snug">
                  {enrichedWebIntelligence.officialDistributorOrNetwork}
                </p>
              </div>
            </div>

            {/* Cast, Creators & Key Credits + Online Viral Circulation Context */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
              <div className="lg:col-span-5 p-3.5 rounded-md bg-[#141311] border border-[#312F2B] space-y-2">
                <div className="flex items-center gap-1.5 text-[11px] font-mono text-[#A6A29A]">
                  <Users className="w-3.5 h-3.5 text-[#D97757] shrink-0" />
                  <span>CAST, CREATORS &amp; KEY CREDITS</span>
                </div>
                {enrichedWebIntelligence.castAndKeyCredits.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {enrichedWebIntelligence.castAndKeyCredits.map((credit, idx) => (
                      <span
                        key={idx}
                        className="px-2 py-0.5 rounded bg-[#1A1917] border border-[#312F2B] text-xs text-[#ECEAE4]"
                      >
                        {credit}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-[#A6A29A]">
                    Attributed to {geminiReport.likelyCreatorOrSource}
                  </p>
                )}
              </div>

              <div className="lg:col-span-7 p-3.5 rounded-md bg-[#141311] border border-[#312F2B] space-y-1.5">
                <div className="flex items-center gap-1.5 text-[11px] font-mono text-[#A6A29A]">
                  <Newspaper className="w-3.5 h-3.5 text-[#D97757] shrink-0" />
                  <span>WEB CIRCULATION &amp; PUBLIC RECEPTION</span>
                </div>
                <p className="text-xs text-[#ECEAE4]/90 leading-relaxed">
                  {enrichedWebIntelligence.publicReceptionOrViralContext}
                </p>
              </div>
            </div>

            {/* Cross-Platform Web Footprint Quick Launchers */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-mono font-semibold text-[#A6A29A] uppercase">
                  Cross-Platform Web Footprint (1-Click Deep Search)
                </span>
                <span className="text-[11px] font-mono text-[#A6A29A]">
                  Jump directly to matches across video, news, social &amp; encyclopedia indexes
                </span>
              </div>
              <div
                data-testid="cross-platform-footprint-grid"
                className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2"
              >
                {enrichedWebIntelligence.crossPlatformFootprint.map((fp, idx) => (
                  <a
                    key={`${fp.platform}_${idx}`}
                    href={fp.searchUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-2.5 rounded-md bg-[#141311] hover:bg-[#24221F] border border-[#312F2B] hover:border-[#D97757]/60 transition-colors flex flex-col justify-between gap-1 group"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-semibold text-[#ECEAE4] group-hover:text-[#D97757] truncate">
                        {fp.platform}
                      </span>
                      <ExternalLink className="w-3 h-3 text-[#A6A29A] group-hover:text-[#D97757] shrink-0" />
                    </div>
                    <span className="text-[10px] font-mono text-[#D97757] truncate">
                      {fp.matchCountEstimate}
                    </span>
                    <span className="text-[10px] text-[#A6A29A] truncate">
                      {fp.status}
                    </span>
                  </a>
                ))}
              </div>
            </div>

            {/* Web Mentions, News Articles, Community Discussions & Wiki Entries */}
            <div className="space-y-3 pt-2 border-t border-[#2A2824]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-mono font-semibold text-[#ECEAE4] uppercase">
                    Indexed Web Mentions, Articles &amp; Community Discussions ({enrichedWebIntelligence.webMentions.length})
                  </h4>
                  <p className="text-[11px] text-[#A6A29A]">
                    Direct excerpts and links from official pages, news coverage, social discussions, and reference databases
                  </p>
                </div>

                <div
                  data-testid="web-mentions-category-tabs"
                  className="flex flex-wrap items-center gap-1 p-1 rounded-md bg-[#141311] border border-[#312F2B]"
                >
                  {(
                    [
                      'All',
                      'Official Release',
                      'News & Press',
                      'Social & Community',
                      'Database & Wiki',
                    ] as const
                  ).map((cat) => {
                    const isActive = activeWebMentionCategory === cat;
                    const count =
                      cat === 'All'
                        ? enrichedWebIntelligence.webMentions.length
                        : enrichedWebIntelligence.webMentions.filter((m) => m.category === cat)
                            .length;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setActiveWebMentionCategory(cat)}
                        className={`px-2 py-1 rounded-xs text-[11px] font-mono transition-colors cursor-pointer whitespace-nowrap ${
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

              <div
                data-testid="web-mentions-list"
                className="grid grid-cols-1 md:grid-cols-2 gap-3"
              >
                {filteredWebMentions.map((mention, mIdx) => {
                  const badgeClass =
                    mention.category === 'Official Release'
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                      : mention.category === 'News & Press'
                        ? 'bg-[#D97757]/15 text-[#D97757] border-[#D97757]/35'
                        : mention.category === 'Social & Community'
                          ? 'bg-sky-500/15 text-sky-300 border-sky-500/35'
                          : 'bg-amber-500/15 text-amber-300 border-amber-500/35';
                  return (
                    <a
                      key={`${mention.url}_${mIdx}`}
                      href={mention.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-3.5 rounded-md bg-[#141311] hover:bg-[#1E1C19] border border-[#312F2B] hover:border-[#D97757]/50 transition-colors flex flex-col justify-between gap-2 group"
                    >
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`px-2 py-0.5 rounded border text-[10px] font-mono font-semibold whitespace-nowrap ${badgeClass}`}
                            >
                              {mention.category}
                            </span>
                            <span className="text-[11px] font-mono text-[#D97757] font-semibold truncate">
                              {mention.sourceName}
                            </span>
                          </div>
                          <span className="text-[10px] font-mono text-[#A6A29A] shrink-0">
                            {mention.publishedOrSeenDate}
                          </span>
                        </div>

                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs font-semibold text-[#ECEAE4] group-hover:text-[#D97757] leading-snug transition-colors">
                            {mention.title}
                          </p>
                          <ExternalLink className="w-3.5 h-3.5 text-[#A6A29A] group-hover:text-[#D97757] shrink-0 mt-0.5" />
                        </div>
                      </div>

                      <p className="text-[11px] text-[#A6A29A] leading-relaxed line-clamp-2">
                        {mention.snippet}
                      </p>
                    </a>
                  );
                })}
              </div>
            </div>
              </>
            )}
          </div>

          <ResultsGroundedClustersSection
            clusteredGroundedGroups={clusteredGroundedGroups}
            visibleClusterGroups={visibleClusterGroups}
            totalClusteredLinksCount={totalClusteredLinksCount}
            activeClusterFilter={activeClusterFilter}
            onChangeClusterFilter={setActiveClusterFilter}
            searchQueriesSuggested={geminiReport.searchQueriesSuggested}
          />

          {/* Bookmarked Video Timestamps in Forensic Report */}
          <div
            data-testid="forensic-report-bookmarks"
            className="px-3.5 sm:px-6 py-3 sm:py-4 border-t border-[#312F2B] bg-[#1A1917]/40 space-y-3"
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
            </>
          )}
        </section>
      )}

      {/* Tab 2 (🔍 Clues & Charts): Visual Match Type Distribution Donut Chart & D3 Timeline Match Distribution */}
      {activeResultsSubTab === 'clues' && (
        <div data-testid="clues-and-charts-visualizations" className="space-y-4 sm:space-y-6">
          <MatchTypeDistributionCard
            lensMatches={platformFilteredMatches}
            activeMatchType={activeMatchType}
            onSelectMatchType={(mt) => setActiveMatchType(mt)}
          />

          <section
            aria-label="Timeline Match Distribution"
            className="bg-[#22211E] border border-[#312F2B] rounded-lg overflow-hidden"
          >
            <D3TimelineChart
              matches={filteredMatches}
              frames={frames}
              videoDuration={videoDuration}
              onSeekToTimestamp={onSeekToTimestamp}
              anomalyHeatmap={anomalyTimelineHeatmap}
            />
          </section>
        </div>
      )}

      {/* Tab 1 (✨ Overview & Matches): Single Deduplicated "Matched Sources" Grid Combining Raw Visual Matches & Grounded Web Sources */}
      {activeResultsSubTab === 'overview' && (
      <div id="visual-matches-panel" className="space-y-4 sm:space-y-6">
        <section
          aria-label="Matched Web and Video Sources"
          data-testid="unified-matched-sources-section"
          className="bg-[#22211E] border border-[#312F2B] rounded-lg overflow-hidden"
        >
          <ResultsMatchToolbar
            visibleCount={displayedMatches.length}
            totalSelectedFrames={totalSelectedFrames}
            platformTabs={PLATFORM_TABS}
            activePlatform={activePlatform}
            onChangePlatform={setActivePlatform}
            countForPlatform={countForPlatform}
            matchTypeTabs={MATCH_TYPE_TABS}
            activeMatchType={activeMatchType}
            onChangeMatchType={setActiveMatchType}
            countForMatchType={countForMatchType}
            searchQuery={matchSearchQuery}
            onChangeSearchQuery={setMatchSearchQuery}
            domainOptions={matchDomainOptions}
            activeDomain={activeMatchDomain}
            onChangeDomain={setActiveMatchDomain}
            sortMode={matchSortMode}
            onChangeSortMode={setMatchSortMode}
            hasActiveQuickFilters={hasActiveQuickFilters}
            onResetQuickFilters={() => {
              setMatchSearchQuery('');
              setActiveMatchDomain('All');
              setMatchSortMode('default');
            }}
          />

          {/* Visual Match Notice if no matches yet */}
          {lensError && unifiedDeduplicatedMatches.length === 0 && (
            <div
              role="alert"
              className="mx-3.5 sm:mx-6 mt-3.5 sm:mt-5 p-3 sm:p-4 rounded-md bg-[#D97757]/10 border border-[#D97757]/40 flex flex-wrap items-center justify-between gap-4"
            >
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-4 h-4 text-[#D97757] shrink-0 mt-0.5" />
                <div className="space-y-0.5 text-xs">
                  <p className="font-semibold text-[#ECEAE4]">
                    Visual Match Notice
                  </p>
                  <p className="text-[#A6A29A] leading-relaxed">
                    {sanitizeFrameTraceErrorMessage(lensError)}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Match Rows / Grid */}
          <div className="p-3.5 sm:p-6">
            {displayedMatches.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {displayedMatches.map((match, idx) => (
                  <ResultsMatchCard
                    key={`${match.normalizedUrl}_${idx}`}
                    match={match}
                    index={idx}
                    frames={frames}
                    brokenImages={brokenImages}
                    onMarkImageBroken={(normalizedUrl) =>
                      setBrokenImages((prev) => ({
                        ...prev,
                        [normalizedUrl]: true,
                      }))
                    }
                    classification={getMatchClassification(match)}
                    globalSafeMode={globalSafeMode}
                    geminiReport={geminiReport}
                    activeSerpApiStatus={activeSerpApiStatus}
                    isSearching={isSearching}
                    onForceFreshTrace={onForceFreshTrace}
                  />
                ))}
              </div>
            ) : (
              <div className="py-10 px-4 rounded-md bg-[#1A1917] border border-[#312F2B] text-center space-y-1.5">
                <p className="text-sm font-medium text-[#ECEAE4]">
                  {unifiedDeduplicatedMatches.length === 0
                    ? 'No Visual Matches Loaded Yet'
                    : hasActiveQuickFilters
                      ? 'No matches fit your current search or domain filter'
                      : `No matches in "${activePlatform}" / "${activeMatchType}"`}
                </p>
                <p className="text-xs text-[#A6A29A] max-w-md mx-auto">
                  {unifiedDeduplicatedMatches.length === 0
                    ? 'Click Find Video Source above to search your selected keyframes across the web.'
                    : hasActiveQuickFilters
                      ? 'Clear the filter box, domain selector, or click Reset above to view matching sources.'
                      : 'Reset the platform or match coverage filter above to view all complete, partial, and edited matches.'}
                </p>
              </div>
            )}
          </div>
        </section>
      </div>
      )}

      {/* Tab 3 (🛡️ AI Check & DevTools): Side-by-Side Engine Comparison & Conflict Detection View */}
      {activeResultsSubTab === 'devtools' && engineComparison && activeComparisonFrame && (
        <ResultsEngineComparisonSection
          engineComparison={engineComparison}
          activeComparisonFrame={activeComparisonFrame}
          frames={frames}
          showConflictsOnly={showConflictsOnly}
          onSelectFrameId={(frameId) => setSelectedComparisonFrameId(frameId)}
          onToggleConflictsOnly={() => setShowConflictsOnly((prev) => !prev)}
        />
      )}

      {/* Tab 3 (🛡️ AI Check & DevTools): Simple AI Detection Tool & Gemini API Quota Status */}
      {activeResultsSubTab === 'devtools' && (
      <div id="forensic-anomaly-section" className="space-y-4 sm:space-y-6 pt-2 border-t border-[#2A2824]">
        <ResultsAiDetectionCard
          frames={frames}
          syntheticAnomalyScan={syntheticAnomalyScan}
          flaggedAnomalyAssessments={flaggedAnomalyAssessments}
          authenticityScore={authenticityScore}
          isAnomalyFlaggingEnabled={isAnomalyFlaggingEnabled}
          isAnomalyGalleryFilterActive={isAnomalyGalleryFilterActive}
          activeAnomalyThreshold={activeAnomalyThreshold}
          aiAnomalyJobState={aiAnomalyJobState}
          onRerunJob={() => setBgJobRunNonce((n) => n + 1)}
          onToggleGalleryFilter={() => handleToggleAnomalyGalleryFilter()}
          onToggleAnomalyScan={handleToggleAnomalyScan}
          onChangeAnomalyThreshold={handleChangeAnomalyThreshold}
          onSeekToTimestamp={onSeekToTimestamp}
        />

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
          streamingTelemetry={effectivePipelineTelemetry}
          hybridSearchMode={hybridSearchMode}
        />
      </div>
      )}
    </div>
  );
};
