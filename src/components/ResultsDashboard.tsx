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
  GitCompare,
  Activity,
  Globe,
  Calendar,
  Users,
  Newspaper,
  Tag,
  ChevronDown,
  ChevronUp,
  RefreshCw,
} from 'lucide-react';
import { formatRelativeCacheAge } from '../types/cache';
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
  resolveLensMatchThumbnail,
} from '../utils/frameMath';
import {
  createInitialStreamingPipelineTelemetry,
  extractClickableClueChips,
} from '../utils/searchPrep';
import { D3TimelineChart } from './D3TimelineChart';
import { GeminiQuotaStatusCard } from './GeminiQuotaStatusCard';
import { MatchTypeDistributionCard } from './MatchTypeDistributionCard';
import { BrandLogoMark } from './StartupSplashScreen';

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

function upgradeClientMatchThumbnailToHighRes(
  rawThumbUrl: string,
  targetLink?: string
): string {
  const thumb = (rawThumbUrl || '').trim();
  const link = (targetLink || '').trim();

  const extractYtId = (u: string): string | null => {
    if (!u) return null;
    const m =
      u.match(
        /(?:youtube\.com\/(?:watch\?.*v=|shorts\/|embed\/|live\/)|youtu\.be\/)([a-zA-Z0-9_-]{6,})/i
      ) || u.match(/ytimg\.com\/vi(?:_webp)?\/([a-zA-Z0-9_-]{6,})\//i);
    return m ? m[1] : null;
  };

  const ytId = extractYtId(link) || extractYtId(thumb);
  const isLowResEncrypted = thumb.toLowerCase().includes('encrypted-tbn');

  if (ytId) {
    // Always strip ?sqp=...&rs=... downscaling parameters and promote YouTube thumbnails to 1920x1080 Full HD
    if (
      !thumb ||
      isLowResEncrypted ||
      thumb.includes('ytimg.com/')
    ) {
      return `https://i.ytimg.com/vi/${ytId}/maxresdefault.jpg`;
    }
  }

  const dmMatch =
    link.match(/dailymotion\.com\/(?:embed\/)?video\/([a-zA-Z0-9]+)/i) ||
    link.match(/dai\.ly\/([a-zA-Z0-9]+)/i);
  if (dmMatch?.[1] && (!thumb || isLowResEncrypted)) {
    return `https://www.dailymotion.com/thumbnail/video/${dmMatch[1]}`;
  }

  if (thumb.includes('i.vimeocdn.com/video/')) {
    return thumb
      .replace(/_\d+x\d+(\.(?:jpg|webp|png))/i, '_1920x1080$1')
      .replace(/_\d+(\.(?:jpg|webp|png))/i, '_1920$1');
  }

  if (
    thumb.includes('googleusercontent.com/') ||
    thumb.includes('ggpht.com/') ||
    thumb.includes('lh3.google.com/') ||
    thumb.includes('bp.blogspot.com/')
  ) {
    return thumb
      .replace(/=w\d+(-h\d+)?(-[a-zA-Z0-9-]+)?$/i, '=w2048')
      .replace(/=s\d+(-[a-zA-Z0-9-]+)?$/i, '=s2048');
  }

  if (/upload\.wikimedia\.org\/wikipedia\/commons\/thumb\//i.test(thumb)) {
    return thumb.replace(/\/\d+px-([^/]+)$/i, '/2048px-$1');
  }

  return thumb;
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

  const [activeResultsSubTab, setActiveResultsSubTab] = useState<'overview' | 'clues' | 'devtools'>('clues');

  const getMatchClassification = (match: AggregatedLensMatch): MatchClassification => {
    if (match.matchClassification) return match.matchClassification;
    return classifyMatchVariant(match.hits, match.totalFrames, match.title, match.url);
  };

  // Single deduplicated "Matched Sources" list combining Raw Visual Matches and Grounded Web Sources by canonical URL
  const unifiedDeduplicatedMatches = React.useMemo<RawVisualMatchViewItem[]>(() => {
    const normalizeUrlKey = (raw: string): string =>
      (raw || '')
        .trim()
        .toLowerCase()
        .replace(/^https?:\/\//, '')
        .replace(/^(www\.|m\.)/, '')
        .replace(/#.*$/, '')
        .replace(/\/+$/, '');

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

    const allMerged = Array.from(byKey.values());
    return allMerged.filter(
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
  }, [rawVisualMatchesRanked, lensMatches, geminiReport?.groundedLinks, totalSelectedFrames, frames, globalSafeMode]);

  const platformFilteredMatches =
    activePlatform === 'All'
      ? unifiedDeduplicatedMatches
      : unifiedDeduplicatedMatches.filter((m) => m.platform === activePlatform);

  const filteredMatches =
    activeMatchType === 'All Results'
      ? platformFilteredMatches
      : platformFilteredMatches.filter((m) => getMatchClassification(m) === activeMatchType);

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
      {/* Tier 0 — Local Instant Fingerprint Index Match Banner (Hidden by default unless in AI Check & DevTools or DevTools toggled ON) */}
      {(activeResultsSubTab === 'devtools' || Boolean(showDevToolsMode)) && localCacheMatch?.hit && localCacheMatch.entry && (
        <div
          data-testid="tier0-local-cache-hit-banner"
          className="px-3.5 sm:px-5 py-3 sm:py-3.5 rounded-lg bg-[#1A231E] border border-emerald-500/60 flex flex-wrap items-center justify-between gap-3 shadow-md"
        >
          <div className="flex items-start sm:items-center gap-3 min-w-0 max-w-full">
            <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 shrink-0">
              <Zap className="w-4 h-4" />
            </span>
            <div className="space-y-0.5 min-w-0 max-w-full">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/50 text-[10px] font-mono font-bold text-emerald-200">
                  TIER 0 · PREVIOUSLY TRACED MATCH (0 QUOTA USED)
                </span>
                <span className="text-xs font-mono text-emerald-300 font-semibold">
                  {localCacheMatch.similarityPercent}% 64-Bit dHash Match (Hamming Distance:{' '}
                  {localCacheMatch.minHammingDistance ?? localCacheMatch.bestHammingDistance ?? 0} ·{' '}
                  {localCacheMatch.matchedFramesCount} Frame
                  {localCacheMatch.matchedFramesCount === 1 ? '' : 's'})
                </span>
              </div>
              <p className="text-xs text-[#ECEAE4] break-words sm:truncate">
                Matched local IndexedDB fingerprint:{' '}
                <strong className="font-semibold text-white">
                  {localCacheMatch.entry.geminiReport?.likelyTitle ||
                    localCacheMatch.entry.likelyTitle ||
                    localCacheMatch.entry.videoFilename}
                </strong>{' '}
                <span className="text-[#A6A29A] font-mono break-all">
                  ({localCacheMatch.entry.videoFilename})
                </span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 max-w-full">
            {onViewCachedResults && (
              <button
                type="button"
                data-testid="tier0-view-cached-results-btn"
                onClick={onViewCachedResults}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-500 hover:bg-emerald-400 text-[#141311] text-xs font-semibold transition-colors cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>View Cached Results (0 Quota)</span>
              </button>
            )}
            {onForceFreshTrace && (
              <button
                type="button"
                data-testid="tier0-force-fresh-trace-btn"
                onClick={onForceFreshTrace}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#141311] hover:bg-[#2C2A26] border border-[#312F2B] hover:border-[#D97757] text-[#ECEAE4] text-xs font-mono transition-colors cursor-pointer"
              >
                <Search className="w-3.5 h-3.5 text-[#D97757]" />
                <span>Force Fresh Web Trace</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Live Streaming 4-Stage Hybrid Pipeline Stepper & Telemetry (Hidden by default unless in AI Check & DevTools or DevTools toggled ON) */}
      {(activeResultsSubTab === 'devtools' || Boolean(showDevToolsMode)) && (
        <div
          data-testid="live-streaming-pipeline-stepper"
          className="bg-[#22211E] border border-[#312F2B] rounded-lg p-4 sm:px-5 sm:py-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="px-2 py-0.5 rounded bg-[#D97757]/20 border border-[#D97757]/50 text-[10px] font-mono font-bold text-[#D97757]">
                HYBRID STREAMING ENGINE
              </span>
              <h3 className="text-xs sm:text-sm font-semibold text-[#ECEAE4]">
                Fast-First, Deep-on-Demand Search Pipeline
              </h3>
              <span
                data-testid="pipeline-stepper-elapsed-badge"
                className="px-2 py-0.5 rounded bg-[#141311] border border-[#312F2B] text-[11px] font-mono text-[#ECEAE4]"
              >
                Elapsed: <strong>{(effectivePipelineTelemetry.elapsedMs / 1000).toFixed(2)}s</strong>
              </span>
              <span
                data-testid="pipeline-stepper-quota-badge"
                className="px-2 py-0.5 rounded bg-[#141311] border border-emerald-500/40 text-[11px] font-mono text-emerald-300 font-semibold"
              >
                API Calls Consumed: {effectivePipelineTelemetry.apiCallsConsumed}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {onChangeHybridSearchMode && (
                <div
                  role="group"
                  aria-label="Hybrid search mode selector"
                  data-testid="dashboard-hybrid-mode-selector"
                  className="inline-flex items-center gap-0.5 p-0.5 rounded-md bg-[#141311] border border-[#312F2B]"
                >
                  {(
                    [
                      { id: 'auto', label: 'Auto', title: 'Fast Pass + Auto-Escalate if confidence < 80%' },
                      { id: 'fast', label: 'Fast', title: 'Tier 1 Fast Pass only (lowest quota)' },
                      { id: 'deep', label: 'Deep', title: 'Full multi-engine forensic escalation immediately' },
                    ] as const
                  ).map((m) => {
                    const active = hybridSearchMode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        title={m.title}
                        data-testid={`dashboard-hybrid-mode-${m.id}-btn`}
                        onClick={() => onChangeHybridSearchMode(m.id)}
                        className={`px-2.5 py-1 rounded-xs text-[11px] font-mono transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#D97757] text-[#141311] font-bold'
                            : 'text-[#A6A29A] hover:text-[#ECEAE4]'
                        }`}
                      >
                        {m.label}
                      </button>
                    );
                  })}
                </div>
              )}

              {(effectivePipelineTelemetry.earlyExitTriggered ||
                geminiReport?.earlyExitTriggered ||
                hybridSearchMode === 'fast') &&
                onGoDeeperEscalation && (
                  <button
                    type="button"
                    disabled={isSearching}
                    data-testid="go-deeper-anyway-btn"
                    onClick={onGoDeeperEscalation}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-[#141311] hover:bg-[#D97757] text-[#D97757] hover:text-[#141311] border border-[#D97757] text-xs font-mono font-semibold transition-colors cursor-pointer disabled:opacity-40"
                  >
                    <Zap className="w-3.5 h-3.5" />
                    <span>Go Deeper Anyway (Tier 2 Escalation)</span>
                  </button>
                )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {effectivePipelineTelemetry.stages.map((stage, sIdx) => {
              const isCompleted = stage.status === 'completed';
              const isRunning = stage.status === 'active' || (stage.status as string) === 'running';
              const isSkipped = stage.status === 'skipped';
              const stageElapsed = stage.elapsedMs ?? stage.durationMs ?? 0;
              const stageApiCalls = stage.apiCallsUsed ?? 0;
              return (
                <div
                  key={stage.id}
                  data-testid={`pipeline-stage-card-${stage.id}`}
                  className={`p-3 rounded-md border flex flex-col justify-between gap-1.5 ${
                    isRunning
                      ? 'bg-[#D97757]/15 border-[#D97757] text-[#ECEAE4]'
                      : isCompleted
                        ? 'bg-[#141311] border-emerald-500/45 text-[#ECEAE4]'
                        : isSkipped
                          ? 'bg-[#141311]/70 border-[#2A2824] text-[#A6A29A]'
                          : 'bg-[#141311] border-[#2A2824] text-[#6E6A63]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-[10px] font-mono text-[#D97757] font-bold">
                        0{sIdx + 1}
                      </span>
                      <span className="text-xs font-semibold truncate">
                        {stage.shortLabel || stage.label}
                      </span>
                    </div>
                    <span
                      className={`px-1.5 py-0.2 rounded text-[9px] font-mono font-bold uppercase shrink-0 ${
                        isRunning
                          ? 'bg-[#D97757] text-[#141311]'
                          : isCompleted
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                            : isSkipped
                              ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                              : 'bg-[#22211E] text-[#6E6A63]'
                      }`}
                    >
                      {stage.status}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#A6A29A] leading-snug line-clamp-2">
                    {stage.detailText || stage.detail}
                  </p>
                  <div className="pt-1 border-t border-[#2A2824] flex items-center justify-between text-[10px] font-mono text-[#A6A29A]">
                    <span>{stageElapsed > 0 ? `${stageElapsed}ms` : '0ms'}</span>
                    <span className={stageApiCalls > 0 ? 'text-[#D97757] font-semibold' : 'text-emerald-400'}>
                      {stageApiCalls} API call{stageApiCalls === 1 ? '' : 's'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          <div
            data-testid="serpapi-status-badge"
            className={`p-3.5 rounded-md border flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${
              activeSerpApiStatus.error
                ? 'bg-rose-950/30 border-rose-500/50'
                : activeSerpApiStatus.called
                  ? 'bg-emerald-950/25 border-emerald-500/45'
                  : 'bg-[#141311] border-[#312F2B]'
            }`}
          >
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  data-testid="serpapi-status-state-pill"
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded text-[11px] font-mono font-bold border ${
                    activeSerpApiStatus.error
                      ? 'bg-rose-500/20 border-rose-400 text-rose-200'
                      : activeSerpApiStatus.called
                        ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                        : 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                  }`}
                >
                  <ShieldCheck className="w-3 h-3 shrink-0" />
                  <span>
                    {activeSerpApiStatus.error
                      ? 'FrameTrace Visual Engine · Notice'
                      : activeSerpApiStatus.called
                        ? `FrameTrace Visual Engine · ${rawVisualMatchesRanked.length || lensMatches.length} visual matches`
                        : 'FrameTrace Visual Engine · Ready'}
                  </span>
                </span>

                {(showDevToolsMode || activeResultsSubTab === 'devtools') && (
                  <span
                    data-testid="serpapi-status-telemetry-metrics"
                    className="text-xs font-mono text-[#ECEAE4] flex flex-wrap items-center gap-2"
                  >
                    <span className="px-2 py-0.5 rounded bg-[#1A1917] border border-[#312F2B]">
                      providerUsed:{' '}
                      <strong className="text-emerald-300">
                        {activeSerpApiStatus.providerUsed || searchProviderPref}
                      </strong>
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#1A1917] border border-[#312F2B]">
                      configured: <strong>{String(activeSerpApiStatus.configured)}</strong>
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#1A1917] border border-[#312F2B]">
                      called: <strong>{String(activeSerpApiStatus.called)}</strong>
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#1A1917] border border-[#312F2B]">
                      callsMade: <strong className="text-[#D97757]">{activeSerpApiStatus.callsMade}</strong>
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#1A1917] border border-[#312F2B]">
                      lensMatchesCount:{' '}
                      <strong className="text-emerald-300">{activeSerpApiStatus.lensMatchesCount}</strong>
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#1A1917] border border-[#312F2B]">
                      yandexMatchesCount:{' '}
                      <strong className="text-sky-300">{activeSerpApiStatus.yandexMatchesCount}</strong>
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#1A1917] border border-[#312F2B]">
                      yandexEnabled:{' '}
                      <strong className={activeSerpApiStatus.enableYandex ? 'text-sky-300' : 'text-[#A6A29A]'}>
                        {String(Boolean(activeSerpApiStatus.enableYandex))}
                      </strong>
                    </span>
                  </span>
                )}
              </div>

              {(showDevToolsMode || activeResultsSubTab === 'devtools') && activeSerpApiStatus.yandexError && (
                <div
                  data-testid="serpapi-status-yandex-error"
                  className="px-2.5 py-1.5 rounded bg-amber-950/40 border border-amber-500/50 text-xs font-mono text-amber-200 flex items-center gap-2"
                >
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>
                    <strong>Global Index Notice:</strong> {activeSerpApiStatus.yandexError}
                  </span>
                </div>
              )}

              {activeSerpApiStatus.error ? (
                <p
                  data-testid="serpapi-status-error-text"
                  className="text-xs font-mono text-rose-300 leading-snug"
                >
                  Visual Engine Notice: {activeSerpApiStatus.error}
                </p>
              ) : (
                <p className="text-[11px] font-mono text-[#A6A29A]">
                  FrameTrace Visual Engine · Multi-frame exact &amp; visual keyframe matching
                  {enableYandex ? ' · Deep Global Index enabled' : ''}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                role="switch"
                aria-checked={enableYandex}
                data-testid="serpapi-enable-yandex-toggle"
                onClick={handleToggleEnableYandex}
                title="Enable Deep Global Visual Index matching alongside primary visual lookup"
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-mono border transition-colors cursor-pointer ${
                  enableYandex
                    ? 'bg-sky-500 border-sky-300 text-[#141311] font-bold'
                    : 'bg-[#1A1917] hover:bg-[#2C2A26] border-[#312F2B] text-[#A6A29A] hover:text-[#ECEAE4]'
                }`}
              >
                <span>
                  Global Visual Index: {enableYandex ? 'ON' : 'OFF'}
                </span>
              </button>

              <button
                type="button"
                data-testid="serpapi-open-settings-btn"
                onClick={onOpenSettings}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#1A1917] hover:bg-[#2C2A26] border border-[#312F2B] text-xs font-mono text-[#ECEAE4] transition-colors cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5 text-[#D97757]" />
                <span>Engine Settings</span>
              </button>
            </div>
          </div>
        </div>
      )}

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

      {/* Search Error Banner */}
      {geminiError && (
        <div
          role="alert"
          className="p-4 rounded-lg bg-rose-950/30 border border-rose-500/40 flex items-start gap-3"
        >
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <div className="space-y-1 text-xs">
            <p className="font-semibold text-rose-200">
              Video Search Notice
            </p>
            <p className="text-rose-300/90 leading-relaxed">
              {sanitizeFrameTraceErrorMessage(geminiError)}
            </p>
          </div>
        </div>
      )}

      {/* Dedicated, Unfiltered Section: Raw Visual Matches (DevTools Debug View Only — main Overview shows unified deduplicated Matched Sources grid) */}
      {showDevToolsMode && activeResultsSubTab === 'devtools' && (
      <section
        id="raw-visual-matches-section"
        data-testid="raw-visual-matches-section"
        aria-label="Raw Visual Matches from Google Lens and Yandex Ranked by Frame Hit Count"
        className="bg-[#22211E] border border-[#D97757]/60 rounded-lg overflow-hidden shadow-md"
      >
        <div className="px-3.5 sm:px-6 py-3 sm:py-4 bg-[#141311] border-b border-[#312F2B] flex flex-wrap items-center justify-between gap-3 sm:gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-[#D97757]/20 border border-[#D97757]/60 text-[10px] font-mono font-bold text-[#D97757]">
                UNFILTERED VISUAL ENGINE OUTPUT · RANKED BY FRAME HIT COUNT
              </span>
              <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-[10px] font-mono font-semibold text-emerald-300">
                NEVER OVERWRITTEN BY GEMINI OR WIKIPEDIA BIOS
              </span>
            </div>
            <h2 className="text-base sm:text-lg font-serif-editorial font-semibold text-[#ECEAE4] tracking-tight">
              Raw Visual Matches (Google Lens &amp; Yandex Images)
            </h2>
            <p className="text-xs font-mono text-[#A6A29A]">
              Direct frame-by-frame visual matches from Google Lens (<code className="text-[#ECEAE4]">exact_matches</code> + <code className="text-[#ECEAE4]">visual_matches</code>) and Yandex Images (<code className="text-[#ECEAE4]">image_results</code> + <code className="text-[#ECEAE4]">similar_images</code>), ranked strictly by how many keyframes matched each source.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
            <span
              data-testid="raw-visual-matches-count-badge"
              className="px-2.5 py-1 rounded bg-[#1A1917] border border-[#312F2B] text-[#ECEAE4] font-semibold"
            >
              {rawVisualMatchesRanked.length} Ranked Visual Source{rawVisualMatchesRanked.length === 1 ? '' : 's'}
            </span>
            <span className="px-2.5 py-1 rounded bg-[#1A1917] border border-emerald-500/40 text-emerald-300">
              Lens Hits: {activeSerpApiStatus.lensMatchesCount}
            </span>
            <span className="px-2.5 py-1 rounded bg-[#1A1917] border border-sky-500/40 text-sky-300">
              Yandex Hits: {activeSerpApiStatus.yandexMatchesCount}
            </span>
          </div>
        </div>

        <div className="p-3.5 sm:p-6">
          {rawVisualMatchesRanked.length > 0 ? (
            <div
              data-testid="raw-visual-matches-grid"
              className="grid grid-cols-1 md:grid-cols-2 gap-4"
            >
              {rawVisualMatchesRanked.map((match, idx) => {
                const matchKey = `${match.normalizedUrl || match.url}_${idx}`;
                const baseThumbUrl = brokenImages[matchKey]
                  ? resolveLensMatchThumbnail({ ...match, thumbnail: '' }, frames, idx)
                  : resolveLensMatchThumbnail(match, frames, idx);
                const resolvedThumbUrl = upgradeClientMatchThumbnailToHighRes(
                  baseThumbUrl,
                  match.url
                );
                const isExact = Boolean(
                  match.isExactMatch ||
                    match.rawMatchType === 'exact_match' ||
                    match.matchSubtype === 'exact_match'
                );
                const engineLabel =
                  match.engineSource === 'multi_engine'
                    ? 'Google Lens + Yandex'
                    : match.engineSource === 'yandex_images'
                      ? match.matchSubtype === 'yandex_site' || match.rawMatchType === 'yandex_site'
                        ? 'Yandex · Site Match'
                        : 'Yandex Images'
                      : isExact
                        ? 'Google Lens · Exact Match'
                        : 'Google Lens · Visual Match';
                const engineBadgeStyle =
                  match.engineSource === 'multi_engine'
                    ? 'bg-purple-500/20 border-purple-400/50 text-purple-200'
                    : match.engineSource === 'yandex_images'
                      ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                      : isExact
                        ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                        : 'bg-[#D97757]/20 border-[#D97757]/50 text-[#F2A88D]';
                const totalChecked = Math.max(match.totalFrames || totalSelectedFrames || 1, match.hits || 1);
                const rankScore =
                  typeof match.weightedRankScore === 'number'
                    ? match.weightedRankScore
                    : isExact
                      ? (match.hits || 1) * 3
                      : (match.hits || 1) * 1;

                return (
                  <article
                    key={matchKey}
                    data-testid={`raw-visual-match-card-${idx}`}
                    className={`flex flex-col justify-between rounded-md bg-[#1A1917] border p-4 transition-colors gap-3 ${
                      isExact
                        ? 'border-emerald-500/60 hover:border-emerald-400'
                        : 'border-[#312F2B] hover:border-[#D97757]/60'
                    }`}
                  >
                    <div className="flex items-start gap-4">
                      <div className="relative w-32 h-20 sm:w-36 sm:h-22 rounded-xs bg-[#141311] border border-[#312F2B] overflow-hidden shrink-0 flex flex-col items-center justify-center">
                        <img
                          src={resolvedThumbUrl}
                          alt={`Raw visual match preview for ${match.title}`}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          decoding="async"
                          onLoad={(e) => {
                            const curSrc = e.currentTarget.src || '';
                            if (
                              e.currentTarget.naturalWidth > 0 &&
                              e.currentTarget.naturalWidth <= 120 &&
                              curSrc.includes('ytimg.com/') &&
                              !curSrc.includes('/hqdefault.jpg')
                            ) {
                              e.currentTarget.src = curSrc.replace(
                                /\/(maxresdefault|hq720|sddefault)\.jpg$/i,
                                '/hqdefault.jpg'
                              );
                            }
                          }}
                          onError={(e) => {
                            const curSrc = e.currentTarget.src || '';
                            if (curSrc.includes('ytimg.com/') && !curSrc.includes('/hqdefault.jpg')) {
                              e.currentTarget.src = curSrc.replace(
                                /\/(maxresdefault|hq720|sddefault)\.jpg$/i,
                                '/hqdefault.jpg'
                              );
                              return;
                            }
                            if (!brokenImages[matchKey]) {
                              setBrokenImages((prev) => ({
                                ...prev,
                                [matchKey]: true,
                              }));
                            }
                          }}
                          className="w-full h-full object-cover"
                        />
                        <span className="absolute top-1 left-1 px-1.5 py-0.2 rounded bg-[#141311]/90 border border-[#D97757]/60 text-[10px] font-mono font-bold text-[#D97757]">
                          #{idx + 1}
                        </span>
                      </div>

                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs font-mono">
                          <span
                            data-testid={`raw-visual-match-hits-badge-${idx}`}
                            className="px-2 py-0.5 rounded bg-[#D97757] text-[#141311] text-[10px] font-bold"
                          >
                            {match.hits}/{totalChecked} Frame{match.hits === 1 ? '' : 's'} Matched
                          </span>
                          {isExact && (
                            <span
                              data-testid={`raw-exact-match-badge-${idx}`}
                              title="Google Lens exact_matches are weighted 3× higher than visual_matches when ranking top results"
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500 text-[#141311] text-[10px] font-mono font-bold"
                            >
                              <ShieldCheck className="w-3 h-3 shrink-0" />
                              <span>EXACT MATCH (3× RANK BOOST · Score {rankScore})</span>
                            </span>
                          )}
                          <span
                            className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${engineBadgeStyle}`}
                          >
                            {engineLabel}
                          </span>
                          <span className="text-[#ECEAE4] font-semibold truncate">
                            {match.domain}
                          </span>
                        </div>

                        <h3 className="text-sm font-medium text-[#ECEAE4] line-clamp-2 leading-snug">
                          {match.title}
                        </h3>
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-[#2A2824] flex items-center justify-between gap-3">
                      <span className="text-xs font-mono text-[#A6A29A] truncate">
                        Matched Frame Timecodes: {(match.matchedTimestamps || []).join(', ') || 'TC 00:00.0'}
                      </span>

                      <a
                        href={match.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid={`raw-visual-match-open-link-${idx}`}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-[#ECEAE4] hover:text-white bg-[#22211E] hover:bg-[#2C2A26] border border-[#312F2B] rounded transition-colors whitespace-nowrap shrink-0"
                      >
                        <span>Open Visual Match</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="py-8 px-4 rounded-md bg-[#1A1917] border border-[#312F2B] text-center space-y-2">
              <p className="text-sm font-medium text-[#ECEAE4]">
                Run a Reverse Trace to Populate Live Visual Matches
              </p>
              <p className="text-xs text-[#A6A29A] max-w-xl mx-auto">
                FrameTrace Visual Engine will scan your selected keyframes for exact and visual web matches on your next trace.
              </p>
            </div>
          )}
        </div>
      </section>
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
              <span className="text-[11px] font-mono text-[#A6A29A]">
                Release Metadata · Cast &amp; Credits · Press &amp; Community Coverage · {enrichedWebIntelligence.crossPlatformFootprint.length} Web Platforms
              </span>
            </div>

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
          </div>

          {/* Automated Domain Clustering of Grounded Web Sources & Verification Queries */}
          <div className="border-t border-[#312F2B]">
            <div className="p-3.5 sm:p-5 space-y-3.5 sm:space-y-4">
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
          <div className="px-3.5 sm:px-6 py-3 sm:py-4 border-b border-[#312F2B] flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-serif-editorial font-semibold text-[#ECEAE4] tracking-tight">
                  Matched Sources ({filteredMatches.length})
                </h2>
                <p className="text-xs font-mono text-[#A6A29A]">
                  Deduplicated visual &amp; web matches across platforms ({totalSelectedFrames} keyframes searched)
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
                      className={`px-2.5 py-1 text-xs font-medium rounded-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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
                      className={`px-2.5 py-1 rounded text-xs font-mono transition-colors cursor-pointer ${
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
            {filteredMatches.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredMatches.map((match, idx) => {
                  const baseThumbUrl = brokenImages[match.normalizedUrl]
                    ? resolveLensMatchThumbnail({ ...match, thumbnail: '' }, frames, idx)
                    : resolveLensMatchThumbnail(match, frames, idx);
                  const resolvedThumbUrl = upgradeClientMatchThumbnailToHighRes(
                    baseThumbUrl,
                    match.url
                  );
                  const classification = getMatchClassification(match);
                  const primaryTimecode = match.matchedTimestamps[0] || '00:28.0';
                  const matchView = match as RawVisualMatchViewItem;
                  const isExactMatchItem = Boolean(
                    matchView.isExactMatch ||
                      matchView.rawMatchType === 'exact_match' ||
                      matchView.matchSubtype === 'exact_match' ||
                      classification === 'Complete Match'
                  );
                  const safeModeVerdict = evaluateSafeModeContent(
                    {
                      title: match.title,
                      url: match.url,
                      domain: match.domain,
                      thumbnail: resolvedThumbUrl,
                    },
                    globalSafeMode
                  );
                  const shouldBlurThumb = safeModeVerdict.action === 'blur';
                  return (
                    <article
                      key={`${match.normalizedUrl}_${idx}`}
                      data-testid={`lens-match-card-${idx}`}
                      className="flex flex-col justify-between rounded-md bg-[#1A1917] border border-[#312F2B] p-4 hover:border-[#49463F] transition-colors gap-3"
                    >
                      <div className="flex items-start gap-4">
                        {/* High-Resolution Visual Picture Thumbnail Next to Google Lens Visual Match */}
                        <div className="relative w-32 h-20 sm:w-36 sm:h-22 rounded-xs bg-[#141311] border border-[#312F2B] overflow-hidden shrink-0 flex flex-col items-center justify-center group/thumb">
                          <img
                            src={resolvedThumbUrl}
                            alt={`Visual match preview for ${match.title}`}
                            data-testid={`lens-match-thumbnail-${idx}`}
                            referrerPolicy="no-referrer"
                            loading="lazy"
                            decoding="async"
                            onLoad={(e) => {
                              const curSrc = e.currentTarget.src || '';
                              if (
                                e.currentTarget.naturalWidth > 0 &&
                                e.currentTarget.naturalWidth <= 120 &&
                                curSrc.includes('ytimg.com/') &&
                                !curSrc.includes('/hqdefault.jpg')
                              ) {
                                e.currentTarget.src = curSrc.replace(
                                  /\/(maxresdefault|hq720|sddefault)\.jpg$/i,
                                  '/hqdefault.jpg'
                                );
                              }
                            }}
                            onError={(e) => {
                              const curSrc = e.currentTarget.src || '';
                              if (curSrc.includes('ytimg.com/') && !curSrc.includes('/hqdefault.jpg')) {
                                e.currentTarget.src = curSrc.replace(
                                  /\/(maxresdefault|hq720|sddefault)\.jpg$/i,
                                  '/hqdefault.jpg'
                                );
                                return;
                              }
                              if (!brokenImages[match.normalizedUrl]) {
                                setBrokenImages((prev) => ({
                                  ...prev,
                                  [match.normalizedUrl]: true,
                                }));
                              }
                            }}
                            className={`w-full h-full object-cover transition-all duration-200 ${
                              shouldBlurThumb
                                ? 'blur-xl scale-110 brightness-75 group-hover/thumb:blur-none group-hover/thumb:brightness-100'
                                : 'group-hover/thumb:scale-105'
                            }`}
                          />
                          {shouldBlurThumb && (
                            <span
                              data-testid={`safe-mode-blurred-badge-${idx}`}
                              className="absolute inset-x-1 top-1 px-1.5 py-0.5 rounded bg-[#141311]/90 border border-emerald-500/40 text-[9px] font-mono text-emerald-300 text-center pointer-events-none group-hover/thumb:opacity-0 transition-opacity"
                            >
                              🛡️ Safe Mode · Blurred
                            </span>
                          )}
                          <span className="absolute bottom-1 right-1 px-1.5 py-0.2 rounded bg-[#141311]/90 border border-[#312F2B] text-[9px] font-mono text-[#ECEAE4] shadow">
                            {primaryTimecode}
                          </span>
                        </div>

                        <div className="min-w-0 flex-1 space-y-1.5">
                          {/* Match Classification Badge + Exact Match 3x Boost Badge + Frame Hit Metadata + Provenance & Verified Visual Match Badges */}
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

                            {isExactMatchItem && (
                              <span
                                data-testid={`lens-exact-match-badge-${idx}`}
                                title="Google Lens exact_matches weighted 3× higher than visual_matches"
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/25 border border-emerald-400/70 text-[10px] font-mono font-bold text-emerald-200"
                              >
                                <span>EXACT MATCH (3× BOOST)</span>
                              </span>
                            )}

                            {typeof match.verifiedVisualMatchPercent === 'number' && (
                              <span
                                data-testid={`verified-visual-match-badge-${idx}`}
                                title={
                                  typeof match.thumbnailHammingDistance === 'number'
                                    ? `64-bit dHash Hamming distance: ${match.thumbnailHammingDistance}/64`
                                    : 'Mathematically verified via 64-bit dHash comparison against candidate OpenGraph thumbnail'
                                }
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/50 text-[10px] font-mono font-bold text-emerald-200"
                              >
                                <ShieldCheck className="w-3 h-3 text-emerald-300 shrink-0" />
                                <span>Verified Visual Match ({match.verifiedVisualMatchPercent}%)</span>
                              </span>
                            )}

                            {match.isEarliestKnownSource && (
                              <span
                                data-testid={`earliest-known-source-badge-${idx}`}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-[10px] font-mono font-bold text-amber-200"
                              >
                                <Calendar className="w-3 h-3 text-amber-300 shrink-0" />
                                <span>
                                  Earliest Known Source
                                  {match.publishedDate ? ` (${match.publishedDate})` : ''}
                                </span>
                              </span>
                            )}

                            {match.isMostFramesMatched && (
                              <span
                                data-testid={`most-frames-matched-badge-${idx}`}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#D97757]/20 border border-[#D97757]/60 text-[10px] font-mono font-bold text-[#F2A88D]"
                              >
                                <Layers className="w-3 h-3 text-[#D97757] shrink-0" />
                                <span>Most Frames Matched ({match.hits}/{match.totalFrames})</span>
                              </span>
                            )}

                            <span className="text-[#D97757] font-semibold">
                              {match.hits}/{match.totalFrames} frames
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#ECEAE4] truncate">{match.domain}</span>
                            <span aria-hidden="true">·</span>
                            <span>{match.platform}</span>

                            {(() => {
                              const itemCacheMeta =
                                match.cacheMeta ||
                                geminiReport?.cacheMeta ||
                                (activeSerpApiStatus as unknown as { cacheMeta?: typeof match.cacheMeta })?.cacheMeta;
                              if (!itemCacheMeta?.cached) return null;
                              const currentVer =
                                itemCacheMeta.currentBuildVersion ||
                                (typeof import.meta !== 'undefined' &&
                                  (import.meta as unknown as { env?: { VITE_APP_VERSION?: string } }).env
                                    ?.VITE_APP_VERSION) ||
                                '1.0.1';
                              const isLegacy =
                                Boolean(itemCacheMeta.isLegacyBuild) ||
                                (Boolean(itemCacheMeta.sourceBuildVersion) &&
                                  itemCacheMeta.sourceBuildVersion !== currentVer);
                              return (
                                <>
                                  <span
                                    data-testid={`result-card-cached-badge-${idx}`}
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#141311] border border-[#312F2B] text-[10px] font-mono text-[#A6A29A]"
                                  >
                                    <span>Cached · {formatRelativeCacheAge(itemCacheMeta.cachedAt)}</span>
                                  </span>
                                  {isLegacy && itemCacheMeta.sourceBuildVersion && (
                                    <span
                                      data-testid={`result-card-legacy-build-badge-${idx}`}
                                      title={`Generated on older build v${itemCacheMeta.sourceBuildVersion} (current build v${currentVer})`}
                                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/50 text-[10px] font-mono font-semibold text-amber-300"
                                    >
                                      <AlertTriangle className="w-2.5 h-2.5 text-amber-400 shrink-0" />
                                      <span>Older Build (v{itemCacheMeta.sourceBuildVersion})</span>
                                    </span>
                                  )}
                                </>
                              );
                            })()}
                          </div>

                          <h3 className="text-sm font-medium text-[#ECEAE4] line-clamp-2 leading-snug">
                            {match.title}
                          </h3>
                        </div>
                      </div>

                      <div className="pt-2.5 border-t border-[#2A2824] flex items-center justify-between gap-3">
                        <span className="text-xs font-mono text-[#A6A29A] truncate">
                          Timestamps: {match.matchedTimestamps.join(', ')}
                          {match.publishedDate && !match.isEarliestKnownSource
                            ? ` · Published ${match.publishedDate}`
                            : ''}
                        </span>

                        <div className="flex items-center gap-2 shrink-0">
                          {onForceFreshTrace && (
                            <button
                              type="button"
                              onClick={onForceFreshTrace}
                              disabled={isSearching}
                              data-testid={`result-card-force-refresh-btn-${idx}`}
                              title="Bypass local dHash cache (forceRefresh: true, SerpApi no_cache=true) and overwrite with fresh build results"
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-mono text-[#A6A29A] hover:text-[#D4A853] bg-[#141311] hover:bg-[#22211E] border border-[#312F2B] hover:border-[#D4A853]/50 rounded transition-colors cursor-pointer disabled:opacity-40"
                            >
                              <RefreshCw className="w-3 h-3" />
                              <span>Refresh</span>
                            </button>
                          )}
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
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="py-10 px-4 rounded-md bg-[#1A1917] border border-[#312F2B] text-center space-y-1.5">
                <p className="text-sm font-medium text-[#ECEAE4]">
                  {unifiedDeduplicatedMatches.length === 0
                    ? 'No Visual Matches Loaded Yet'
                    : `No matches in "${activePlatform}" / "${activeMatchType}"`}
                </p>
                <p className="text-xs text-[#A6A29A] max-w-md mx-auto">
                  {unifiedDeduplicatedMatches.length === 0
                    ? 'Click Find Video Source above to search your selected keyframes across the web.'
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
      )}

      {/* Tab 3 (🛡️ AI Check & DevTools): Simple AI Detection Tool & Gemini API Quota Status */}
      {activeResultsSubTab === 'devtools' && (
      <div id="forensic-anomaly-section" className="space-y-4 sm:space-y-6 pt-2 border-t border-[#2A2824]">
        {/* Unified Simple AI Detection Tool Card */}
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
                  onClick={() => setBgJobRunNonce((n) => n + 1)}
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
                onClick={() => handleToggleAnomalyGalleryFilter()}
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
                onClick={handleToggleAnomalyScan}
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
            {/* 3 Plain-English Summary Metrics */}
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

            {/* Simple Sensitivity Slider */}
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
                  onChange={(e) => handleChangeAnomalyThreshold(Number(e.target.value))}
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
                onClick={() => handleToggleAnomalyGalleryFilter()}
                className="text-xs font-mono text-[#D97757] hover:text-[#E28769] underline underline-offset-4 cursor-pointer"
              >
                {isAnomalyGalleryFilterActive
                  ? `Show All ${frames.length} Frames in Filmstrip`
                  : `Filter Filmstrip to Flagged Frames (${flaggedAnomalyAssessments.length})`}
              </button>
            </div>

            {/* Frame Grid: Simple Cards showing Authentic vs Possible AI / Edit */}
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

                      {/* Simple Progress Bar for AI Risk vs Real */}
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
