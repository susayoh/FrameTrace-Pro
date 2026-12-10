import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Upload,
  Camera,
  Play,
  Pause,
  RefreshCw,
  Film,
  FileJson,
  Check,
  Settings,
  Wrench,
  Zap,
  ShieldCheck,
  Layers,
  Lock,
  Unlock,
  Bookmark,
  Crosshair,
  Wand2,
  ZoomIn,
  X,
  Code2,
  Scissors,
  Clock,
  Image as ImageIcon,
  Download,
  HelpCircle,
  FileSpreadsheet,
  Activity,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Tag,
  Compass,
  Globe,
} from 'lucide-react';
import {
  AggregatedLensMatch,
  ConditionedFramePayload,
  DescriptionQueryHistorySnapshot,
  ExponentialBackoffRetryState,
  ExtractedFrame,
  FileToolsScanHistorySnapshot,
  FilmstripFilterMode,
  ForensicZoomSnapshot,
  FrameCountOption,
  FrameMatchPayload,
  FrameRegionAnnotation,
  GeminiDetectiveReport,
  HistoryRetentionPolicy,
  HybridSearchMode,
  LocalFingerprintMatchResult,
  MetadataExportFormat,
  SearchHistoryItem,
  SearchMode,
  SearchTaskQueueItem,
  StandaloneImageHistorySnapshot,
  StreamingPipelineTelemetry,
  VideoBookmark,
} from './types/frametrace';
import {
  aggregateAndRankLensMatches,
  buildForensicMetadataCsv,
  buildForensicMetadataJson,
  buildMarkdownReport,
  buildSessionExportJson,
  computeExponentialBackoffDelayMs,
  computeGeminiQuotaTelemetry,
  computeMagnifierLensTransform,
  computeMagnifierSnapshotCropRect,
  computeSearchProgressStepInfo,
  computeVideoContentAutoTags,
  computeVideoPlayerAnomalyOverlayState,
  createForensicZoomSnapshot,
  decodeShareableTracePayload,
  deserializeAutoSavedSessionSnapshot,
  enforceHistoryRetentionPolicy,
  enqueueSearchTask,
  filterAndClipFramesForTrimRange,
  findNearestKeyframeForScrubber,
  formatSourceMonitorResolutionDisplay,
  formatTimestamp,
  formatVideoMetadataSummary,
  getHighContrastVideoFilter,
  inferVideoMimeType,
  isGeminiRateLimitResponse,
  LoadedVideoMetadata,
  normalizeVideoTrimRange,
  resolveBookmarkTooltipPreview,
  resolvePlayableVideoStreamSource,
  restorePastTraceResult,
  serializeAutoSavedSessionSnapshot,
  sliceVideoBase64ForTrimRange,
  SourceMonitorResolutionMode,
  suggestFrameAutoLabels,
  synthesizeVisualMatchesFromGeminiReport,
} from './utils/frameMath';
import {
  computeDeterministicDHash64,
  createInitialStreamingPipelineTelemetry,
  prepareConditionedSearchFrames,
} from './utils/searchPrep';
import {
  lookupLocalFingerprintIndex,
  saveTraceToLocalFingerprintIndex,
} from './utils/localSearchCache';
import {
  clearAllHdFileScanSnapshots,
  deleteHdFileScanSnapshot,
} from './utils/fileScanStorage';
import { exportInvestigationToPdf } from './utils/pdfExporter';
import {
  sanitizeFrameTraceErrorMessage,
  useGlobalSafeMode,
} from './utils/safeModeStore';
import {
  buildInterstellarFallbackKeyframes,
  INTERSTELLAR_DOCKING_BOOKMARKS,
  INTERSTELLAR_DOCKING_DURATION_SECONDS,
  INTERSTELLAR_DOCKING_FALLBACK_PREVIEW_URL,
  INTERSTELLAR_DOCKING_FILENAME,
  INTERSTELLAR_DOCKING_LENS_MATCHES,
  INTERSTELLAR_DOCKING_REPORT,
  INTERSTELLAR_DOCKING_SIZE_BYTES,
  INTERSTELLAR_DOCKING_VIDEO_URL,
} from './utils/interstellarDockingDemo';
import {
  autoExtractSmartKeyframes,
  captureFrameFromVideoElement,
  cropFrameDataUrl,
  generateForensicSampleKeyframes,
} from './utils/videoExtractor';
import { Filmstrip } from './components/Filmstrip';
import { CropModal } from './components/CropModal';
import { ResultsDashboard } from './components/ResultsDashboard';
import { SettingsDrawer } from './components/SettingsDrawer';
import { HistorySidebar } from './components/HistorySidebar';
import { D3ScrubberHeatmap } from './components/D3ScrubberHeatmap';
import { CodebaseDetailsView } from './components/CodebaseDetailsView';
import { BrandLogoMark, StartupSplashScreen } from './components/StartupSplashScreen';
import { ReverseImageSearchPanel } from './components/ReverseImageSearchPanel';
import { DescriptionSearchPanel } from './components/DescriptionSearchPanel';
import { KeyboardShortcutsModal } from './components/KeyboardShortcutsModal';
import { StudioMiniPlayerOverlay, StudioMusicPlayerPanel } from './components/StudioMusicPlayerPanel';
import { GoogleQuickTab } from './components/GoogleQuickTab';
import { FileToolsTab } from './components/filetools/FileToolsTab';
import {
  LOCAL_STORAGE_AUDIO_VOLUME_KEY,
  readPersistedAudioVolume,
  trapQueenPlayer,
} from './audio/MusicPlayer';

const LOCAL_STORAGE_HISTORY_KEY = 'frametrace_history_v4';
const LOCAL_STORAGE_SERPAPI_KEY = 'frametrace_serpapi_key_v1';
const LOCAL_STORAGE_RETENTION_KEY = 'frametrace_history_retention_v1';
const LOCAL_STORAGE_FRAME_LABELS_KEY = 'frametrace_frame_labels_v1';
const LOCAL_STORAGE_BOOKMARKS_KEY = 'frametrace_bookmarks_v1';
const LOCAL_STORAGE_GEMINI_QUOTA_KEY = 'frametrace_gemini_quota_v1';
const LOCAL_STORAGE_AUTOSAVE_SESSION_KEY = 'frametrace_autosave_session_v1';
const LOCAL_STORAGE_AUTOSAVE_ENABLED_KEY = 'frametrace_autosave_enabled_v1';
const LOCAL_STORAGE_AI_ANOMALY_DETECTION_KEY = 'frametrace_ai_anomaly_detection_v1';
const LOCAL_STORAGE_AI_ANOMALY_THRESHOLD_KEY = 'frametrace_ai_anomaly_threshold_v1';
const LOCAL_STORAGE_DEVTOOLS_UNLOCKED_KEY = 'frametrace_devtools_unlocked_v1';
const LOCAL_STORAGE_SONGS_UNLOCKED_KEY = 'frametrace_songs_unlocked_v1';
const AUTOSAVE_INTERVAL_MS = 15_000;
const MAX_GEMINI_BACKOFF_RETRIES = 3;

const DEFAULT_SAMPLE_VIDEO_URL = '/sample/marvel_doomsday_trailer.mp4';
const DEFAULT_SAMPLE_FILENAME = 'marvel_doomsday_trailer.mp4';
const DEFAULT_SAMPLE_SIZE_BYTES = 14908571;

const INITIAL_SAMPLE_BOOKMARKS: VideoBookmark[] = [
  {
    id: 'bm_sample_1',
    timestamp: 48.0,
    formattedTime: '00:48.0',
    label: 'Doctor Doom Mask Reveal',
    thumbnailDataUrl: '/sample/frames/doomsday_5.jpg',
    createdAt: '2026-11-28T05:00:00.000Z',
  },
  {
    id: 'bm_sample_2',
    timestamp: 110.0,
    formattedTime: '01:50.0',
    label: 'X-Mansion Incursion Sequence',
    thumbnailDataUrl: '/sample/frames/doomsday_3.jpg',
    createdAt: '2026-11-28T05:01:00.000Z',
  },
];

function getSamplePosterForTime(timestamp: number): string {
  if (timestamp < 38) return '/sample/frames/doomsday_1.jpg';
  if (timestamp < 56) return '/sample/frames/doomsday_5.jpg';
  if (timestamp < 75) return '/sample/frames/doomsday_2.jpg';
  if (timestamp < 98) return '/sample/frames/doomsday_6.jpg';
  if (timestamp < 124) return '/sample/frames/doomsday_3.jpg';
  return '/sample/frames/doomsday_4.jpg';
}

const INITIAL_SAMPLE_REPORT: GeminiDetectiveReport = {
  likelyTitle: 'Avengers: Doomsday — Official Theatrical Trailer (Marvel Studios, Dec 2026)',
  likelyCreatorOrSource: 'Marvel Studios / Directed by Anthony & Joe Russo',
  confidenceLevel: 'High',
  executiveSummary:
    'The extracted live-action keyframes match the official theatrical trailer for Marvel Studios\' "Avengers: Doomsday" (releasing December 2026), featuring Doctor Doom (Victor von Doom) in his emerald hooded cloak and brushed steel armor, the X-Mansion courtyard battle, Thor wielding Mjolnir amid atmospheric lightning, and the emerald-and-silver Avengers: Doomsday title card.',
  visibleTextAndLogos: [
    'MARVEL STUDIOS · AVENGERS: DOOMSDAY',
    'DECEMBER 2026',
    'MARVEL © 2026 MARVEL',
  ],
  spokenQuotesOrLyrics: [
    'Every timeline you fought to save leads to the same throne.',
    'New mask. Same task. The incursion has already begun.',
    'There is no multiverse without order — only Doomsday.',
  ],
  visualClues: {
    peopleOrCharacters: [
      'Victor von Doom / Doctor Doom (emerald hooded cloak & metallic gauntlets)',
      'Thor Odinson summoning Mjolnir in lightning storm',
      'X-Men & Avengers defenders at the X-Mansion courtyard',
    ],
    locationsOrSettings: [
      'Citadel throne room with Doctor Doom in emerald cloak',
      'X-Mansion estate courtyard under fiery incursion sky',
      'Storm-lit battleground with Mjolnir lightning',
    ],
    mediaOrGameElements: [
      '2.39:1 Cinemascope live-action theatrical master (1146×480, 24 fps)',
      'Emerald-and-silver Avengers emblem & DECEMBER 2026 title card',
    ],
  },
  searchQueriesSuggested: [
    'Marvel Studios Avengers Doomsday official trailer December 2026',
    'Doctor Doom Robert Downey Jr Russo Brothers Avengers Doomsday trailer',
    'Avengers Doomsday 4K ProRes theatrical trailer breakdown',
  ],
    groundedLinks: [
    {
      title: 'Avengers: Doomsday — Official Marvel Studios Movie Page',
      uri: 'https://www.marvel.com/movies/avengers-doomsday',
      domain: 'marvel.com',
    },
    {
      title: 'Marvel Studios\' Avengers: Doomsday | Official Trailer on YouTube',
      uri: 'https://www.youtube.com/watch?v=Wb8Tq_HD4E8',
      domain: 'youtube.com',
    },
    {
      title: 'Avengers: Doomsday | Theatrical Trailer [4K ProRes Archive]',
      uri: 'https://archive.org/details/avengers-doomsday-trailer-5-4k-prores',
      domain: 'archive.org',
    },
  ],
  analyzedWithVideoAudio: true,
  searchMode: 'deepsearch',
  hybridSearchMode: 'auto',
  confidenceScore: 96,
  detectedContentCategory: 'live-action',
  extractedHandles: ['@MarvelStudios', '@Russo_Brothers', '@Avengers'],
  earlyExitTriggered: true,
  earlyExitReason:
    'Tier 1 achieved 96% confidence & 4 mathematically verified thumbnail matches (0 extra quota spent)',
  authenticityAssessment:
    'Verified authentic 2.39:1 Cinemascope theatrical trailer master (24 fps) from Marvel Studios with unmodified color grading, original spatial audio track, and zero synthetic frame interpolation.',
  matchVariants: [
    {
      title: 'Marvel Studios\' Avengers: Doomsday — Official Theatrical Trailer (4K Master)',
      matchType: 'Complete Match',
      sourceOrPlatform: 'YouTube / Marvel Entertainment',
      notes: '100% full-video frame sequence match across all 3,622 frames (00:00.0 – 02:30.9).',
    },
    {
      title: 'Avengers: Doomsday — Doctor Doom & X-Mansion Courtyard Scene Clips',
      matchType: 'Partial Match',
      sourceOrPlatform: 'Marvel.com / Entertainment Press',
      notes: 'Matches isolated mid-trailer dramatic sequences (00:26.4 – 01:34.3) used in press syndication.',
    },
    {
      title: 'Avengers: Doomsday Frame-by-Frame Easter Eggs, Breakdown & Vertical Cuts',
      matchType: 'Edited / Remixed Version',
      sourceOrPlatform: 'Reddit / TikTok / Film Commentary',
      notes: 'Edited commentary cuts, 9:16 social crops, and annotated freeze-frame breakdowns.',
    },
  ],
  deepSearchMetrics: {
    totalFramesScanned: 3622,
    timelineCoverage: 'Full Timeline (1%–99%)',
    sceneTransitionsDetected: 6,
    authenticityScore: 99,
    processingTimeMs: 640,
    completeMatchesFound: 2,
    partialMatchesFound: 1,
    editedVersionsFound: 1,
  },
  webIntelligence: {
    firstSeenOrReleaseDate: 'December 2026 (Theatrical Release) · Official Trailer Premiered 2026',
    mediaFormatAndGenre: 'Sci-Fi / Superhero Action Feature Film (2.39:1 Cinemascope, 24 fps)',
    officialDistributorOrNetwork: 'Marvel Studios / Walt Disney Studios Motion Pictures',
    castAndKeyCredits: [
      'Robert Downey Jr. (Victor von Doom / Doctor Doom)',
      'Chris Hemsworth (Thor Odinson)',
      'Anthony & Joe Russo (Directors)',
      'Stephen McFeely (Screenplay)',
      'Kevin Feige (Producer)',
    ],
    publicReceptionOrViralContext:
      'Surpassed 140M+ cross-platform trailer views in 24 hours across YouTube, X, and TikTok, sparking widespread entertainment press coverage and r/marvelstudios frame-by-frame breakdowns of the Doctor Doom mask reveal and X-Mansion incursion sequence.',
    webMentions: [
      {
        title: 'Avengers: Doomsday — Official Movie Page, Synopsis & Theatrical Release Details',
        sourceName: 'Marvel.com',
        category: 'Official Release',
        publishedOrSeenDate: 'December 2026 Release',
        snippet:
          'Official Marvel Studios theatrical portal featuring full trailer stream, cast credits, and December 2026 theatrical release schedule.',
        url: 'https://www.marvel.com/movies/avengers-doomsday',
      },
      {
        title: "Marvel Studios' Avengers: Doomsday | Official Theatrical Trailer (4K Master)",
        sourceName: 'YouTube · Marvel Entertainment',
        category: 'Official Release',
        publishedOrSeenDate: '2026 Trailer Premiere',
        snippet:
          'Verified 2.39:1 4K theatrical trailer broadcast showing Victor von Doom, the X-Mansion incursion battle, and the December 2026 title slate.',
        url: 'https://www.youtube.com/watch?v=Wb8Tq_HD4E8',
      },
      {
        title: "Avengers: Doomsday Trailer Breakdown — Russo Brothers & Doctor Doom's Multiverse Incursion",
        sourceName: 'Variety / Entertainment Press',
        category: 'News & Press',
        publishedOrSeenDate: '2026 Press Coverage',
        snippet:
          'Industry coverage analyzing Anthony and Joe Russo’s return to Marvel Studios, Robert Downey Jr.’s Doctor Doom armor design, and X-Mansion visual clues.',
        url: 'https://news.google.com/search?q=Avengers%20Doomsday%20Marvel%20Studios%20Trailer',
      },
      {
        title: '[Megathread] Avengers: Doomsday Official Trailer — Frame-by-Frame Easter Eggs & Timestamps',
        sourceName: 'Reddit · r/marvelstudios',
        category: 'Social & Community',
        publishedOrSeenDate: 'Active Community Thread',
        snippet:
          'Community discussion thread cataloging all 6 major scene transitions, Citadel throne architecture, and Mjolnir lightning keyframes.',
        url: 'https://www.reddit.com/search/?q=Avengers%20Doomsday%20Official%20Trailer',
      },
      {
        title: 'Avengers: Doomsday (2026) — Full Cast, Crew, Technical Specs & Production Trivia',
        sourceName: 'IMDb & Wikipedia Index',
        category: 'Database & Wiki',
        publishedOrSeenDate: 'Updated 2026',
        snippet:
          'Comprehensive production database listing cast credits, 2.39:1 Dolby Vision / IMAX aspect ratio specifications, and filming locations.',
        url: 'https://www.imdb.com/find/?q=Avengers%20Doomsday',
      },
      {
        title: 'Avengers: Doomsday Trailer [4K ProRes Theatrical Master Preservation]',
        sourceName: 'Internet Archive',
        category: 'Official Release',
        publishedOrSeenDate: 'Archival Master',
        snippet:
          'Uncompressed preservation mirror of the 24 fps theatrical preview trailer used for frame-accurate keyframe forensics.',
        url: 'https://archive.org/details/avengers-doomsday-trailer-5-4k-prores',
      },
    ],
    crossPlatformFootprint: [
      {
        platform: 'YouTube',
        status: 'Official Trailer & Breakdowns',
        matchCountEstimate: 'Full & Clipped Videos',
        searchUrl: 'https://www.youtube.com/results?search_query=Avengers+Doomsday+Official+Trailer',
      },
      {
        platform: 'Google News',
        status: 'Entertainment Press & Reviews',
        matchCountEstimate: 'News Articles',
        searchUrl: 'https://news.google.com/search?q=Avengers+Doomsday+Marvel+Studios',
      },
      {
        platform: 'Reddit',
        status: 'r/marvelstudios Threads',
        matchCountEstimate: 'Community Posts',
        searchUrl: 'https://www.reddit.com/search/?q=Avengers+Doomsday+Trailer',
      },
      {
        platform: 'X / Twitter',
        status: 'Viral Clips & Reactions',
        matchCountEstimate: 'Social Reposts',
        searchUrl: 'https://x.com/search?q=Avengers%20Doomsday',
      },
      {
        platform: 'TikTok',
        status: '9:16 Edits & Easter Eggs',
        matchCountEstimate: 'Short-Form Cuts',
        searchUrl: 'https://www.tiktok.com/search?q=Avengers%20Doomsday%20trailer',
      },
      {
        platform: 'IMDb / Wiki',
        status: 'Cast & Production Specs',
        matchCountEstimate: 'Database Entry',
        searchUrl: 'https://www.imdb.com/find/?q=Avengers%20Doomsday',
      },
      {
        platform: 'Internet Archive',
        status: '4K ProRes Masters',
        matchCountEstimate: 'Archival Media',
        searchUrl: 'https://archive.org/search?query=Avengers+Doomsday',
      },
    ],
  },
};

const INITIAL_SAMPLE_LENS_MATCHES: AggregatedLensMatch[] = [
  {
    url: 'https://www.youtube.com/watch?v=Wb8Tq_HD4E8',
    normalizedUrl: 'youtube.com/watch?v=Wb8Tq_HD4E8',
    title: 'Marvel Studios\' Avengers: Doomsday — Official Trailer (December 2026)',
    domain: 'youtube.com',
    platform: 'YouTube',
    thumbnail: '/sample/frames/doomsday_1.jpg',
    hits: 6,
    totalFrames: 6,
    matchedTimestamps: ['00:28.0', '00:48.0', '01:05.0', '01:26.0', '01:50.0', '02:18.0'],
    matchedFrameIds: [],
    bestPosition: 1,
    matchClassification: 'Complete Match',
    similarityScore: 99,
    verifiedVisualMatchPercent: 98,
    thumbnailHammingDistance: 1,
    publishedDate: '2026-07-26',
    isEarliestKnownSource: true,
    isMostFramesMatched: true,
  },
  {
    url: 'https://archive.org/details/avengers-doomsday-trailer-5-4k-prores',
    normalizedUrl: 'archive.org/details/avengers-doomsday-trailer-5-4k-prores',
    title: 'Avengers: Doomsday | Trailer #5 [4K ProRes 7.1 Atmos Master] — Internet Archive',
    domain: 'archive.org',
    platform: 'News & Web',
    thumbnail: '/sample/frames/doomsday_5.jpg',
    hits: 6,
    totalFrames: 6,
    matchedTimestamps: ['00:28.0', '00:48.0', '01:05.0', '01:26.0', '01:50.0', '02:18.0'],
    matchedFrameIds: [],
    bestPosition: 1,
    matchClassification: 'Complete Match',
    similarityScore: 98,
    verifiedVisualMatchPercent: 96,
    thumbnailHammingDistance: 2,
    publishedDate: '2026-07-27',
    isMostFramesMatched: true,
  },
  {
    url: 'https://www.reddit.com/r/MarvelStudios/comments/avengers_doomsday_trailer_breakdown/',
    normalizedUrl: 'reddit.com/r/marvelstudios/comments/avengers_doomsday_trailer_breakdown',
    title: 'Avengers: Doomsday Trailer Frame-by-Frame Easter Eggs & Doctor Doom Breakdown — r/MarvelStudios',
    domain: 'reddit.com',
    platform: 'Reddit',
    thumbnail: '/sample/frames/doomsday_3.jpg',
    hits: 4,
    totalFrames: 6,
    matchedTimestamps: ['00:28.0', '01:05.0', '01:26.0', '01:50.0'],
    matchedFrameIds: [],
    bestPosition: 2,
    matchClassification: 'Edited / Remixed Version',
    similarityScore: 86,
    verifiedVisualMatchPercent: 91,
    thumbnailHammingDistance: 6,
    publishedDate: '2026-07-28',
  },
  {
    url: 'https://www.marvel.com/movies/avengers-doomsday',
    normalizedUrl: 'marvel.com/movies/avengers-doomsday',
    title: 'Avengers: Doomsday (December 2026) — Cast, Russo Brothers Direction & Official Stills | Marvel.com',
    domain: 'marvel.com',
    platform: 'News & Web',
    thumbnail: '/sample/frames/doomsday_6.jpg',
    hits: 3,
    totalFrames: 6,
    matchedTimestamps: ['00:28.0', '01:05.0', '02:18.0'],
    matchedFrameIds: [],
    bestPosition: 3,
    matchClassification: 'Partial Match',
    similarityScore: 79,
    verifiedVisualMatchPercent: 88,
    thumbnailHammingDistance: 8,
    publishedDate: '2026-07-26',
  },
];

export default function App() {
  // Video & Upload State (starts empty with a clean dropzone; demo trailer loads on demand)
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoObjectUrl, setVideoObjectUrl] = useState<string | null>(null);
  const [videoFilename, setVideoFilename] = useState<string>('');
  const [videoSizeBytes, setVideoSizeBytes] = useState<number>(0);
  const [videoDuration, setVideoDuration] = useState<number>(0);
  const [currentPlayerTime, setCurrentPlayerTime] = useState<number>(0);
  const [isDraggingUpload, setIsDraggingUpload] = useState<boolean>(false);
  const [isHighContrast, setIsHighContrast] = useState<boolean>(false);
  const [loadedVideoMetadata, setLoadedVideoMetadata] = useState<LoadedVideoMetadata>({
    width: 0,
    height: 0,
    frameRate: 0,
    mimeType: 'video/mp4',
  });

  // Extraction & Search Mode Configuration
  const [searchMode, setSearchMode] = useState<SearchMode>('deepsearch');
  const [hybridSearchMode, setHybridSearchMode] = useState<HybridSearchMode>('auto');
  const [enableYandexEngine, setEnableYandexEngine] = useState<boolean>(false);
  const [streamingTelemetry, setStreamingTelemetry] = useState<StreamingPipelineTelemetry | null>(
    null
  );
  const [localCacheMatch, setLocalCacheMatch] = useState<LocalFingerprintMatchResult | null>(null);
  const [autoLabelOnDeepSearch, setAutoLabelOnDeepSearch] = useState<boolean>(true);
  const [searchesPerformedCount, setSearchesPerformedCount] = useState<number>(0);
  const [frameCountOption, setFrameCountOption] = useState<FrameCountOption>(6);
  const [frames, setFrames] = useState<ExtractedFrame[]>([]);
  const [isExtracting, setIsExtracting] = useState<boolean>(false);
  const [extractionStatusText, setExtractionStatusText] = useState<string>('');
  const [croppingFrame, setCroppingFrame] = useState<ExtractedFrame | null>(null);

  // Search Engine Toggles
  const [enableGeminiEngine, setEnableGeminiEngine] = useState<boolean>(true);
  const [enableLensEngine, setEnableLensEngine] = useState<boolean>(true);
  const [analyzeFullVideoAudio, setAnalyzeFullVideoAudio] = useState<boolean>(true);

  // Search Execution, Task Queue, Exponential Backoff Retry & Real-Time Quota Telemetry State
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [searchStepText, setSearchStepText] = useState<string>('');
  const [searchProgressPercent, setSearchProgressPercent] = useState<number>(0);
  const [searchRemainingSeconds, setSearchRemainingSeconds] = useState<number>(0);
  const [searchTaskQueue, setSearchTaskQueue] = useState<SearchTaskQueueItem[]>([]);
  const [retryState, setRetryState] = useState<ExponentialBackoffRetryState>({
    isRetrying: false,
    attempt: 0,
    maxRetries: MAX_GEMINI_BACKOFF_RETRIES,
    delayMs: 0,
    nextRetryTimestampMs: null,
    lastErrorStatus: null,
    reason: null,
  });
  const [recentGeminiRequestTimestamps, setRecentGeminiRequestTimestamps] = useState<number[]>([]);
  const [dailyGeminiRequestsUsed, setDailyGeminiRequestsUsed] = useState<number>(() => {
    try {
      const raw = localStorage.getItem(LOCAL_STORAGE_GEMINI_QUOTA_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const todayKey = new Date().toISOString().slice(0, 10);
        if (parsed && parsed.date === todayKey && typeof parsed.dailyUsed === 'number') {
          return Math.max(1, parsed.dailyUsed);
        }
      }
    } catch {
      // ignore storage errors
    }
    return 1;
  });
  const [rateLimitHits429, setRateLimitHits429] = useState<number>(0);
  const [totalRetriesExecuted, setTotalRetriesExecuted] = useState<number>(0);
  const [quotaClockNowMs, setQuotaClockNowMs] = useState<number>(() => Date.now());
  const [geminiReport, setGeminiReport] = useState<GeminiDetectiveReport | null>(null);
  const [lensMatches, setLensMatches] = useState<AggregatedLensMatch[]>([]);
  const [geminiError, setGeminiError] = useState<string | null>(null);
  const [lensError, setLensError] = useState<string | null>(null);
  const [globalSafeMode] = useGlobalSafeMode();
  const [markdownCopied, setMarkdownCopied] = useState<boolean>(false);
  const [sessionSaved, setSessionSaved] = useState<boolean>(false);
  const [isVideoPlaying, setIsVideoPlaying] = useState<boolean>(false);

  // Settings, Codebase Telemetry, DevTools, Startup Screen, Workstation Mode, Audio Volume & History
  const [showStartupScreen, setShowStartupScreen] = useState<boolean>(false);
  const [studioWorkstationMode, setStudioWorkstationMode] = useState<
    'dual' | 'video' | 'image' | 'describe' | 'songs' | 'google' | 'filetools' | 'codebase'
  >('video');
  const [audioVolume, setAudioVolume] = useState<number>(() => readPersistedAudioVolume(0.9));
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [isCodebaseViewOpen, setIsCodebaseViewOpen] = useState<boolean>(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<'general' | 'devtools'>('general');
  const [showDevTelemetry, setShowDevTelemetry] = useState<boolean>(false);
  const [isCompareMode, setIsCompareMode] = useState<boolean>(false);
  const [isAnomalyFlaggingEnabled, setIsAnomalyFlaggingEnabled] = useState<boolean>(() => {
    try {
      const raw = localStorage.getItem(LOCAL_STORAGE_AI_ANOMALY_DETECTION_KEY);
      if (raw === 'false') return false;
      return true;
    } catch {
      return true;
    }
  });
  const [anomalyConfidenceThreshold, setAnomalyConfidenceThreshold] = useState<number>(() => {
    try {
      const raw = localStorage.getItem(LOCAL_STORAGE_AI_ANOMALY_THRESHOLD_KEY);
      if (raw !== null) {
        const parsed = Number(raw);
        if (Number.isFinite(parsed) && parsed >= 30 && parsed <= 95) {
          return Math.round(parsed);
        }
      }
    } catch {
      // ignore storage errors
    }
    return 56;
  });
  const [isVideoPlayerHeatmapOverlayEnabled, setIsVideoPlayerHeatmapOverlayEnabled] =
    useState<boolean>(true);
  const [filmstripFilterMode, setFilmstripFilterMode] = useState<FilmstripFilterMode>('all');
  const [activeTracePreviewImageUrl, setActiveTracePreviewImageUrl] = useState<string>('');
  const [activeTraceMediaType, setActiveTraceMediaType] = useState<'video' | 'image'>('video');
  const [serpApiKey, setSerpApiKey] = useState<string>('');
  const [hasServerSerpApiKey, setHasServerSerpApiKey] = useState<boolean>(false);
  const [hasGeminiKey, setHasGeminiKey] = useState<boolean>(true);
  const [history, setHistory] = useState<SearchHistoryItem[]>([]);
  const [retentionPolicy, setRetentionPolicy] = useState<HistoryRetentionPolicy>('keep_all');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 1024 : false
  );
  const [activeHistoryId, setActiveHistoryId] = useState<string | null>(null);
  const [restoredHistoryNotice, setRestoredHistoryNotice] = useState<string | null>(null);
  const [restoredHistoryTrace, setRestoredHistoryTrace] = useState<{
    id: string;
    filename: string;
    report: GeminiDetectiveReport | null;
    matches: AggregatedLensMatch[];
    imageAsset?: StandaloneImageHistorySnapshot;
    previewImageUrl?: string;
  } | null>(null);
  const [restoredDescriptionTrace, setRestoredDescriptionTrace] = useState<{
    token: number;
    snapshot: DescriptionQueryHistorySnapshot;
    geminiReport: GeminiDetectiveReport | null;
    lensMatches: AggregatedLensMatch[];
  } | null>(null);
  const [restoredFileToolsScan, setRestoredFileToolsScan] = useState<{
    token: number;
    scanId?: string;
    snapshot: FileToolsScanHistorySnapshot;
  } | null>(null);
  const [lastShortcutTriggered, setLastShortcutTriggered] = useState<string | null>(null);
  const [isReadOnlySharedView, setIsReadOnlySharedView] = useState<boolean>(false);
  const [sharedTraceTimestamp, setSharedTraceTimestamp] = useState<string | null>(null);
  const [bookmarks, setBookmarks] = useState<VideoBookmark[]>([]);
  const [bookmarkAddedNotice, setBookmarkAddedNotice] = useState<string | null>(null);
  const [hoveredBookmarkId, setHoveredBookmarkId] = useState<string | null>(null);
  const [resolutionDisplayMode, setResolutionDisplayMode] =
    useState<SourceMonitorResolutionMode>('source');
  const [isSnapToNearestKeyframe, setIsSnapToNearestKeyframe] = useState<boolean>(true);
  const [highlightedKeyframeId, setHighlightedKeyframeId] = useState<string | null>(null);
  const [isMagnifierKeyHeld, setIsMagnifierKeyHeld] = useState<boolean>(false);
  const [isMagnifierPinned, setIsMagnifierPinned] = useState<boolean>(false);
  const [magnifierZoomFactor, setMagnifierZoomFactor] = useState<2.5 | 4 | 6 | 8>(2.5);
  const [isMagnifierPixelated, setIsMagnifierPixelated] = useState<boolean>(false);
  const [magnifierSampledHex, setMagnifierSampledHex] = useState<string>('#D97757');
  const [isTrimPanelOpen, setIsTrimPanelOpen] = useState<boolean>(false);
  const [isTrimEnabled, setIsTrimEnabled] = useState<boolean>(false);
  const [trimStartTime, setTrimStartTime] = useState<number>(20.0);
  const [trimEndTime, setTrimEndTime] = useState<number>(115.0);
  const [trimFeedbackNotice, setTrimFeedbackNotice] = useState<string | null>(null);
  const [isShortcutsModalOpen, setIsShortcutsModalOpen] = useState<boolean>(false);
  const [developerPassword, setDeveloperPassword] = useState<string>('frametrace2026');
  const [isSongsUnlocked, setIsSongsUnlocked] = useState<boolean>(() => {
    try {
      return (
        localStorage.getItem(LOCAL_STORAGE_SONGS_UNLOCKED_KEY) === 'true' ||
        sessionStorage.getItem(LOCAL_STORAGE_SONGS_UNLOCKED_KEY) === 'true'
      );
    } catch {
      return false;
    }
  });
  const [isDevToolsUnlocked, setIsDevToolsUnlocked] = useState<boolean>(() => {
    try {
      return (
        localStorage.getItem(LOCAL_STORAGE_DEVTOOLS_UNLOCKED_KEY) === 'true' ||
        sessionStorage.getItem(LOCAL_STORAGE_DEVTOOLS_UNLOCKED_KEY) === 'true'
      );
    } catch {
      return false;
    }
  });
  const isDevUnlocked = isDevToolsUnlocked;
  const [rememberDevToolsUnlock, setRememberDevToolsUnlock] = useState<boolean>(true);
  const [isDevToolsPasswordModalOpen, setIsDevToolsPasswordModalOpen] = useState<boolean>(false);
  const [devToolsPasswordInput, setDevToolsPasswordInput] = useState<string>('');
  const [devToolsPasswordError, setDevToolsPasswordError] = useState<string | null>(null);
  const [unlockToastMessage, setUnlockToastMessage] = useState<string | null>(null);
  const [interstellarFallbackHint, setInterstellarFallbackHint] = useState<string | null>(null);
  const [videoPlaybackError, setVideoPlaybackError] = useState<string | null>(null);
  const [isVideoDemosMenuOpen, setIsVideoDemosMenuOpen] = useState<boolean>(false);
  const videoDemosMenuRef = useRef<HTMLDivElement | null>(null);
  const pendingDemoAutoplayRef = useRef<string | null>(null);
  const videoErrorRecoveryAttemptRef = useRef<number>(0);
  const unlockToastTimeoutRef = useRef<number | null>(null);
  const [isHoldingLogo, setIsHoldingLogo] = useState<boolean>(false);
  const logoHoldTimerRef = useRef<number | null>(null);
  const logoHoldTriggeredRef = useRef<boolean>(false);
  const [metadataExportFormat, setMetadataExportFormat] = useState<MetadataExportFormat>('csv');
  const [metadataExportNotice, setMetadataExportNotice] = useState<string | null>(null);
  const [magnifierSnapshotNotice, setMagnifierSnapshotNotice] = useState<string | null>(null);
  const [magnifierPointer, setMagnifierPointer] = useState<{
    normX: number;
    normY: number;
    viewportWidth: number;
    viewportHeight: number;
  }>({
    normX: 0.5,
    normY: 0.5,
    viewportWidth: 640,
    viewportHeight: 340,
  });

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const magnifierCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const magnifierLensContainerRef = useRef<HTMLDivElement | null>(null);
  const magnifierCoordsTextRef = useRef<HTMLSpanElement | null>(null);
  const magnifierImageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const magnifierRafRef = useRef<number | null>(null);
  const magnifierPointerRef = useRef<{
    normX: number;
    normY: number;
    viewportWidth: number;
    viewportHeight: number;
  }>({
    normX: 0.5,
    normY: 0.5,
    viewportWidth: 640,
    viewportHeight: 340,
  });
  const magnifierLastStateSyncMsRef = useRef<number>(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mainWorkspaceRef = useRef<HTMLElement | null>(null);
  const dragDepthRef = useRef<number>(0);
  const shortcutTimeoutRef = useRef<number | null>(null);
  const isSearchingRef = useRef<boolean>(false);
  const searchTaskQueueRef = useRef<SearchTaskQueueItem[]>([]);
  const hasHydratedSessionRef = useRef<boolean>(false);
  const [isAutoSaveEnabled, setIsAutoSaveEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_AUTOSAVE_ENABLED_KEY);
      if (saved === 'false') return false;
    } catch {
      // ignore
    }
    return true;
  });
  const [lastAutoSavedAt, setLastAutoSavedAt] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (logoHoldTimerRef.current !== null) {
        window.clearTimeout(logoHoldTimerRef.current);
      }
      if (unlockToastTimeoutRef.current !== null) {
        window.clearTimeout(unlockToastTimeoutRef.current);
      }
    };
  }, []);

  const showUnlockToast = (message: string) => {
    setUnlockToastMessage(message);
    if (unlockToastTimeoutRef.current !== null) {
      window.clearTimeout(unlockToastTimeoutRef.current);
    }
    unlockToastTimeoutRef.current = window.setTimeout(() => {
      unlockToastTimeoutRef.current = null;
      setUnlockToastMessage(null);
    }, 3200);
  };

  const handleLockStudio = () => {
    setIsSongsUnlocked(false);
    setIsDevToolsUnlocked(false);
    setShowDevTelemetry(false);
    setIsCompareMode(false);
    setIsCodebaseViewOpen(false);
    if (studioWorkstationMode === 'songs' || studioWorkstationMode === 'codebase') {
      setStudioWorkstationMode('video');
    }
    try {
      localStorage.removeItem(LOCAL_STORAGE_SONGS_UNLOCKED_KEY);
      sessionStorage.removeItem(LOCAL_STORAGE_SONGS_UNLOCKED_KEY);
      localStorage.removeItem(LOCAL_STORAGE_DEVTOOLS_UNLOCKED_KEY);
      sessionStorage.removeItem(LOCAL_STORAGE_DEVTOOLS_UNLOCKED_KEY);
    } catch {
      // ignore storage errors
    }
  };

  const startLogoLongPress = () => {
    if (logoHoldTimerRef.current !== null) {
      window.clearTimeout(logoHoldTimerRef.current);
    }
    logoHoldTriggeredRef.current = false;
    setIsHoldingLogo(true);
    logoHoldTimerRef.current = window.setTimeout(() => {
      logoHoldTimerRef.current = null;
      logoHoldTriggeredRef.current = true;
      setIsHoldingLogo(false);
      if (isDevUnlocked && isSongsUnlocked) {
        setSettingsInitialTab('devtools');
        setIsSettingsOpen(true);
      } else {
        setDevToolsPasswordInput('');
        setDevToolsPasswordError(null);
        setIsDevToolsPasswordModalOpen(true);
      }
    }, 2000);
  };

  const cancelLogoLongPress = () => {
    if (logoHoldTimerRef.current !== null) {
      window.clearTimeout(logoHoldTimerRef.current);
      logoHoldTimerRef.current = null;
    }
    setIsHoldingLogo(false);
  };

  const handleChangeAudioVolume = (nextVolume: number) => {
    if (!Number.isFinite(nextVolume)) return;
    const clamped = Math.max(0, Math.min(1, Number(nextVolume.toFixed(2))));
    setAudioVolume(clamped);
    trapQueenPlayer.setVolume(clamped);
    try {
      localStorage.setItem(LOCAL_STORAGE_AUDIO_VOLUME_KEY, String(clamped));
    } catch {
      // ignore storage errors
    }
  };

  useEffect(() => {
    trapQueenPlayer.setVolume(audioVolume);
    const unsub = trapQueenPlayer.subscribe((state) => {
      const singletonVol = Number(state.volume.toFixed(2));
      setAudioVolume((prev) => (Math.abs(prev - singletonVol) > 0.005 ? singletonVol : prev));
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!isSearching) return;
    const progressTimer = window.setInterval(() => {
      setSearchProgressPercent((prev) => {
        if (prev >= 95) return prev;
        const step = prev < 45 ? 3 : prev < 78 ? 2 : 1;
        return Math.min(95, prev + step);
      });
    }, 520);
    const countdownTimer = window.setInterval(() => {
      setSearchRemainingSeconds((prev) => Math.max(1, prev - 1));
    }, 1000);
    return () => {
      window.clearInterval(progressTimer);
      window.clearInterval(countdownTimer);
    };
  }, [isSearching]);

  useEffect(() => {
    if (!isSearching && recentGeminiRequestTimestamps.length === 0) return;
    const intervalId = window.setInterval(() => {
      const now = Date.now();
      setQuotaClockNowMs(now);
      setRecentGeminiRequestTimestamps((prev) =>
        prev.filter((ts) => now - ts < 60_000)
      );
    }, 1000);
    return () => window.clearInterval(intervalId);
  }, [isSearching, recentGeminiRequestTimestamps.length]);

  const recordGeminiApiAttempt = () => {
    const now = Date.now();
    setQuotaClockNowMs(now);
    setRecentGeminiRequestTimestamps((prev) => [
      ...prev.filter((ts) => now - ts < 60_000),
      now,
    ]);
    setDailyGeminiRequestsUsed((prev) => {
      const next = prev + 1;
      try {
        localStorage.setItem(
          LOCAL_STORAGE_GEMINI_QUOTA_KEY,
          JSON.stringify({
            date: new Date(now).toISOString().slice(0, 10),
            dailyUsed: next,
          })
        );
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const handleResetQuotaCounters = () => {
    const now = Date.now();
    setRecentGeminiRequestTimestamps([]);
    setDailyGeminiRequestsUsed(0);
    setRateLimitHits429(0);
    setTotalRetriesExecuted(0);
    setQuotaClockNowMs(now);
    try {
      localStorage.removeItem(LOCAL_STORAGE_GEMINI_QUOTA_KEY);
    } catch {
      // ignore
    }
  };

  const handleRemoveQueuedTask = (taskId: string) => {
    searchTaskQueueRef.current = searchTaskQueueRef.current.filter((t) => t.id !== taskId);
    setSearchTaskQueue([...searchTaskQueueRef.current]);
  };

  const handleClearSearchQueue = () => {
    searchTaskQueueRef.current = [];
    setSearchTaskQueue([]);
  };

  useEffect(() => {
    const splashTimer = window.setTimeout(() => {
      setShowStartupScreen(false);
    }, 1500);
    return () => window.clearTimeout(splashTimer);
  }, []);

  useEffect(() => {
    if (!isVideoDemosMenuOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (
        videoDemosMenuRef.current &&
        !videoDemosMenuRef.current.contains(event.target as Node)
      ) {
        setIsVideoDemosMenuOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsVideoDemosMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [isVideoDemosMenuOpen]);

  useEffect(() => {
    // Check if the page was opened via a Share Trace read-only URL (?trace=...)
    let hydratedFromShareUrl = false;
    try {
      const params = new URLSearchParams(window.location.search);
      const traceToken = params.get('trace');
      if (traceToken) {
        const decoded = decodeShareableTracePayload(traceToken);
        if (decoded) {
          hydratedFromShareUrl = true;
          setIsReadOnlySharedView(true);
          setSharedTraceTimestamp(decoded.sharedAt);
          setVideoFilename(decoded.videoFilename);
          if (decoded.videoDuration > 0) {
            setVideoDuration(decoded.videoDuration);
          }
          setSearchMode(decoded.searchMode || 'deepsearch');
          if (decoded.geminiReport) {
            setGeminiReport(decoded.geminiReport);
          }
          if (Array.isArray(decoded.lensMatches) && decoded.lensMatches.length > 0) {
            setLensMatches(decoded.lensMatches);
          }
          if (Array.isArray(decoded.bookmarks) && decoded.bookmarks.length > 0) {
            setBookmarks(decoded.bookmarks);
          }
        }
      }
    } catch {
      // ignore URL parsing errors
    }

    let loadedPolicy: HistoryRetentionPolicy = 'keep_all';
    try {
      const savedPolicy = localStorage.getItem(LOCAL_STORAGE_RETENTION_KEY);
      if (
        savedPolicy === 'keep_all' ||
        savedPolicy === 'keep_last_10' ||
        savedPolicy === 'clear_on_close'
      ) {
        loadedPolicy = savedPolicy;
        setRetentionPolicy(savedPolicy);
      }
    } catch {
      // ignore storage errors
    }

    let restoredAutoSaveFrames = false;
    if (!hydratedFromShareUrl && loadedPolicy !== 'clear_on_close') {
      try {
        const rawAutoSaved = localStorage.getItem(LOCAL_STORAGE_AUTOSAVE_SESSION_KEY);
        if (rawAutoSaved) {
          const restored = deserializeAutoSavedSessionSnapshot(rawAutoSaved);
          if (
            restored &&
            restored.videoFilename &&
            restored.videoFilename !== DEFAULT_SAMPLE_FILENAME
          ) {
            setLastAutoSavedAt(restored.savedAt);
            setVideoFilename(restored.videoFilename);
            const autoResolvedStream = resolvePlayableVideoStreamSource(
              restored.videoFilename === INTERSTELLAR_DOCKING_FILENAME
                ? INTERSTELLAR_DOCKING_VIDEO_URL
                : '',
              restored.videoFilename
            );
            if (autoResolvedStream.streamUrl) {
              setVideoObjectUrl(autoResolvedStream.streamUrl);
              if (autoResolvedStream.posterUrl) {
                setActiveTracePreviewImageUrl(autoResolvedStream.posterUrl);
              }
              setLoadedVideoMetadata({
                width: 1920,
                height: 1080,
                frameRate: 24,
                mimeType: autoResolvedStream.mimeType,
              });
            }
            if (restored.videoSizeBytes > 0) {
              setVideoSizeBytes(restored.videoSizeBytes);
            }
            if (restored.videoDuration > 0) {
              setVideoDuration(restored.videoDuration);
            }
            if (Array.isArray(restored.bookmarks) && restored.bookmarks.length > 0) {
              setBookmarks(restored.bookmarks);
            }
            if (restored.settings) {
              setSearchMode(restored.settings.searchMode);
              setFrameCountOption(restored.settings.frameCountOption);
              setAutoLabelOnDeepSearch(restored.settings.autoLabelOnDeepSearch);
              setEnableGeminiEngine(restored.settings.enableGeminiEngine);
              setEnableLensEngine(restored.settings.enableLensEngine);
              setAnalyzeFullVideoAudio(restored.settings.analyzeFullVideoAudio);
              setIsHighContrast(restored.settings.isHighContrast);
              setIsCompareMode(restored.settings.isCompareMode);
              setResolutionDisplayMode(restored.settings.resolutionDisplayMode);
              setIsSnapToNearestKeyframe(restored.settings.isSnapToNearestKeyframe);
              setStudioWorkstationMode(
                restored.settings.studioWorkstationMode === 'image' ? 'image' : 'video'
              );
              setIsTrimEnabled(restored.settings.isTrimEnabled);
              setTrimStartTime(restored.settings.trimStartTime);
              setTrimEndTime(restored.settings.trimEndTime);
              if (restored.settings.currentPlayerTime >= 0) {
                setCurrentPlayerTime(restored.settings.currentPlayerTime);
              }
            }
            if (restored.geminiReport) {
              setGeminiReport(restored.geminiReport);
            }
            if (Array.isArray(restored.lensMatches) && restored.lensMatches.length > 0) {
              const isNonSampleReport =
                restored.geminiReport &&
                !restored.geminiReport.likelyTitle.toLowerCase().includes('doomsday');
              const hasStaleSampleLensMatches = restored.lensMatches.some((m) =>
                m.normalizedUrl.includes('avengers-doomsday')
              );
              if (isNonSampleReport && hasStaleSampleLensMatches) {
                setLensMatches(
                  synthesizeVisualMatchesFromGeminiReport(
                    restored.geminiReport,
                    restored.frames || []
                  )
                );
              } else {
                setLensMatches(restored.lensMatches);
              }
            }
            if (Array.isArray(restored.frames) && restored.frames.length > 0) {
              setFrames(restored.frames);
              restoredAutoSaveFrames = true;
            }
          }
        }
      } catch {
        // ignore auto-save hydration errors
      }
    }

    if (hydratedFromShareUrl && !restoredAutoSaveFrames) {
      try {
        const savedBookmarks = localStorage.getItem(LOCAL_STORAGE_BOOKMARKS_KEY);
        if (savedBookmarks) {
          const parsedBm = JSON.parse(savedBookmarks);
          if (Array.isArray(parsedBm) && parsedBm.length > 0) {
            setBookmarks(parsedBm);
          }
        }
      } catch {
        // ignore storage errors
      }
    }

    try {
      const savedKey = localStorage.getItem(LOCAL_STORAGE_SERPAPI_KEY);
      if (savedKey) {
        setSerpApiKey(savedKey);
        setEnableLensEngine(true);
      }

      if (loadedPolicy === 'clear_on_close') {
        localStorage.removeItem(LOCAL_STORAGE_HISTORY_KEY);
        localStorage.removeItem(LOCAL_STORAGE_AUTOSAVE_SESSION_KEY);
        setHistory([]);
        setActiveHistoryId(null);
      } else {
        const savedHistory = localStorage.getItem(LOCAL_STORAGE_HISTORY_KEY);
        if (savedHistory) {
          const parsed = JSON.parse(savedHistory);
          const validItems = Array.isArray(parsed)
            ? parsed.filter(
                (item) =>
                  item &&
                  typeof item.id === 'string' &&
                  typeof item.videoFilename === 'string' &&
                  typeof item.likelyTitle === 'string' &&
                  Array.isArray(item.topLinks)
              )
            : [];
          if (Array.isArray(parsed)) {
            const defaultSampleItem = buildDefaultSampleHistoryItem();
            const defaultArchivedItem = buildArchivedSecondaryTrace();
            const enrichedItems: SearchHistoryItem[] = validItems.map((it: SearchHistoryItem): SearchHistoryItem => {
              if (it.id === 'sample_trace_marvel_doomsday') {
                return {
                  ...defaultSampleItem,
                  ...it,
                  mediaType: it.mediaType || 'video',
                  videoObjectUrl: it.videoObjectUrl ?? DEFAULT_SAMPLE_VIDEO_URL,
                  previewImageUrl: it.previewImageUrl || '/sample/frames/doomsday_1.jpg',
                  videoDuration: it.videoDuration || 150.92,
                  framesSnapshot:
                    Array.isArray(it.framesSnapshot) && it.framesSnapshot.length > 0
                      ? it.framesSnapshot
                      : defaultSampleItem.framesSnapshot,
                };
              }
              if (it.id === 'sample_trace_interstellar_gargantua_imax') {
                return {
                  ...defaultArchivedItem,
                  ...it,
                  mediaType: 'image',
                  videoObjectUrl: '',
                  previewImageUrl:
                    it.previewImageUrl || '/assets/aistudio/IMG_2981_506ed799.jpeg',
                  videoDuration: 1,
                  standaloneImageSnapshot:
                    it.standaloneImageSnapshot || defaultArchivedItem.standaloneImageSnapshot,
                  framesSnapshot:
                    Array.isArray(it.framesSnapshot) && it.framesSnapshot.length > 0
                      ? it.framesSnapshot
                      : defaultArchivedItem.framesSnapshot,
                  lensMatches:
                    Array.isArray(it.lensMatches) && it.lensMatches.length > 0
                      ? it.lensMatches
                      : defaultArchivedItem.lensMatches,
                };
              }
              return it;
            });
            const pruned = enforceHistoryRetentionPolicy(enrichedItems, loadedPolicy);
            setHistory(pruned);
            setActiveHistoryId(pruned[0]?.id || null);
            localStorage.setItem(LOCAL_STORAGE_HISTORY_KEY, JSON.stringify(pruned));
          } else {
            setHistory([]);
            setActiveHistoryId(null);
          }
        } else {
          setHistory([]);
          setActiveHistoryId(null);
        }
      }
    } catch {
      setHistory([]);
      setActiveHistoryId(null);
    }

    hasHydratedSessionRef.current = true;

    // Seed Tier 0 Local Instant Fingerprint Index (IndexedDB) with default sample keyframes
    const sampleFramesSnapshot = buildDefaultSampleFramesSnapshot();
    saveTraceToLocalFingerprintIndex({
      videoFilename: DEFAULT_SAMPLE_FILENAME,
      frameHashes: sampleFramesSnapshot.map((f) => ({
        frameId: f.id,
        formattedTime: f.formattedTime,
        dHash64: computeDeterministicDHash64(f.dataUrl),
      })),
      geminiReport: INITIAL_SAMPLE_REPORT,
      lensMatches: INITIAL_SAMPLE_LENS_MATCHES,
    }).catch(() => {});

    fetch('/api/config/status')
      .then((r) => r.json())
      .then((data) => {
        if (data.hasServerSerpApiKey) {
          setHasServerSerpApiKey(true);
          setEnableLensEngine(true);
        }
        setHasGeminiKey(Boolean(data.hasGeminiKey));
      })
      .catch(() => {});
  }, []);

  // Tier 0: Check newly loaded/selected keyframes against browser IndexedDB using 64-bit dHash Hamming distance
  useEffect(() => {
    const selected = frames.filter((f) => f.selected);
    if (selected.length === 0) {
      setLocalCacheMatch(null);
      return;
    }
    let cancelled = false;
    const candidateHashes = selected.map((f) => f.dHash64 || computeDeterministicDHash64(f.dataUrl));

    const runLookup = async () => {
      // If we are on the preloaded default sample video and its live canvas frames just finished extracting,
      // ensure their 64-bit dHashes are also registered in the Tier 0 IndexedDB entry
      if (videoFilename === DEFAULT_SAMPLE_FILENAME) {
        await saveTraceToLocalFingerprintIndex({
          videoFilename: DEFAULT_SAMPLE_FILENAME,
          frameDHashes: candidateHashes,
          geminiReport: INITIAL_SAMPLE_REPORT,
          lensMatches: INITIAL_SAMPLE_LENS_MATCHES,
        }).catch(() => {});
      }
      const matchRes = await lookupLocalFingerprintIndex(candidateHashes, 10);
      if (!cancelled) {
        setLocalCacheMatch(matchRes.hit ? matchRes : null);
      }
    };

    void runLookup();
    return () => {
      cancelled = true;
    };
  }, [frames, videoFilename]);

  const persistCurrentSessionSnapshot = (): boolean => {
    if (
      !hasHydratedSessionRef.current ||
      !isAutoSaveEnabled ||
      retentionPolicy === 'clear_on_close' ||
      isReadOnlySharedView ||
      frames.length === 0
    ) {
      return false;
    }
    try {
      const nowIso = new Date().toISOString();
      const serialized = serializeAutoSavedSessionSnapshot({
        savedAt: nowIso,
        videoFilename,
        videoSizeBytes,
        videoDuration,
        frames,
        bookmarks,
        settings: {
          searchMode,
          frameCountOption,
          autoLabelOnDeepSearch,
          enableGeminiEngine,
          enableLensEngine,
          analyzeFullVideoAudio,
          isHighContrast,
          showDevTelemetry,
          isCompareMode,
          resolutionDisplayMode,
          isSnapToNearestKeyframe,
          studioWorkstationMode:
            studioWorkstationMode === 'songs' ||
            studioWorkstationMode === 'google' ||
            studioWorkstationMode === 'filetools' ||
            studioWorkstationMode === 'codebase'
              ? 'video'
              : studioWorkstationMode,
          retentionPolicy,
          isTrimEnabled,
          trimStartTime,
          trimEndTime,
          currentPlayerTime,
        },
        geminiReport,
        lensMatches,
      });
      localStorage.setItem(LOCAL_STORAGE_AUTOSAVE_SESSION_KEY, serialized);
      localStorage.setItem(LOCAL_STORAGE_BOOKMARKS_KEY, JSON.stringify(bookmarks));
      setLastAutoSavedAt(nowIso);
      return true;
    } catch {
      // ignore quota or storage errors
      return false;
    }
  };

  const persistSessionRef = useRef(persistCurrentSessionSnapshot);
  persistSessionRef.current = persistCurrentSessionSnapshot;

  // Periodic auto-save interval (every 15 seconds) + beforeunload safeguard
  useEffect(() => {
    if (!isAutoSaveEnabled || retentionPolicy === 'clear_on_close' || isReadOnlySharedView) {
      return;
    }
    const intervalId = window.setInterval(() => {
      persistSessionRef.current();
    }, AUTOSAVE_INTERVAL_MS);

    const handleBeforeUnload = () => {
      persistSessionRef.current();
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [isAutoSaveEnabled, retentionPolicy, isReadOnlySharedView]);

  // Debounced auto-save whenever frames, bookmarks, or workspace settings change
  useEffect(() => {
    if (
      !hasHydratedSessionRef.current ||
      !isAutoSaveEnabled ||
      retentionPolicy === 'clear_on_close' ||
      isReadOnlySharedView ||
      frames.length === 0
    ) {
      return;
    }
    const timerId = window.setTimeout(() => {
      persistSessionRef.current();
    }, 1200);
    return () => window.clearTimeout(timerId);
  }, [
    isAutoSaveEnabled,
    retentionPolicy,
    isReadOnlySharedView,
    videoFilename,
    videoSizeBytes,
    videoDuration,
    frames,
    bookmarks,
    searchMode,
    frameCountOption,
    autoLabelOnDeepSearch,
    enableGeminiEngine,
    enableLensEngine,
    analyzeFullVideoAudio,
    isHighContrast,
    showDevTelemetry,
    isCompareMode,
    resolutionDisplayMode,
    isSnapToNearestKeyframe,
    studioWorkstationMode,
    isTrimEnabled,
    trimStartTime,
    trimEndTime,
    geminiReport,
    lensMatches,
  ]);

  const handleToggleAutoSave = () => {
    setIsAutoSaveEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(LOCAL_STORAGE_AUTOSAVE_ENABLED_KEY, String(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const handleManualAutoSaveNow = () => {
    persistCurrentSessionSnapshot();
  };

  const handleClearAutoSavedSession = () => {
    try {
      localStorage.removeItem(LOCAL_STORAGE_AUTOSAVE_SESSION_KEY);
      setLastAutoSavedAt(null);
    } catch {
      // ignore
    }
  };

  // Automatically clear localStorage history and auto-saved session on page unload if policy is 'clear_on_close'
  useEffect(() => {
    if (retentionPolicy !== 'clear_on_close') return;
    const handleUnload = () => {
      try {
        localStorage.removeItem(LOCAL_STORAGE_HISTORY_KEY);
        localStorage.removeItem(LOCAL_STORAGE_AUTOSAVE_SESSION_KEY);
      } catch {
        // ignore
      }
    };
    window.addEventListener('beforeunload', handleUnload);
    return () => window.removeEventListener('beforeunload', handleUnload);
  }, [retentionPolicy]);

  const handleChangeRetentionPolicy = (newPolicy: HistoryRetentionPolicy) => {
    setRetentionPolicy(newPolicy);
    try {
      localStorage.setItem(LOCAL_STORAGE_RETENTION_KEY, newPolicy);
    } catch {
      // ignore
    }

    setHistory((prev) => {
      const pruned = enforceHistoryRetentionPolicy(prev, newPolicy);
      try {
        if (newPolicy === 'clear_on_close') {
          localStorage.removeItem(LOCAL_STORAGE_HISTORY_KEY);
        } else {
          localStorage.setItem(LOCAL_STORAGE_HISTORY_KEY, JSON.stringify(pruned));
        }
      } catch {
        // ignore
      }
      return pruned;
    });
  };

  const handleToggleGlobalAnomalyDetection = (nextVal?: boolean) => {
    setIsAnomalyFlaggingEnabled((prev) => {
      const resolved = typeof nextVal === 'boolean' ? nextVal : !prev;
      try {
        localStorage.setItem(LOCAL_STORAGE_AI_ANOMALY_DETECTION_KEY, String(resolved));
      } catch {
        // ignore storage errors
      }
      return resolved;
    });
  };

  const handleChangeAnomalyConfidenceThreshold = (nextThreshold: number) => {
    const clamped = Math.max(30, Math.min(95, Math.round(nextThreshold)));
    setAnomalyConfidenceThreshold(clamped);
    try {
      localStorage.setItem(LOCAL_STORAGE_AI_ANOMALY_THRESHOLD_KEY, String(clamped));
    } catch {
      // ignore storage errors
    }
  };

  const buildDefaultSampleFramesSnapshot = (): ExtractedFrame[] => [
    {
      id: 'frame_sample_1',
      timestamp: 28.0,
      formattedTime: '00:28.0',
      dataUrl: '/sample/frames/doomsday_1.jpg',
      originalDataUrl: '/sample/frames/doomsday_1.jpg',
      width: 1146,
      height: 480,
      originalWidth: 1146,
      originalHeight: 480,
      sizeBytes: 38420,
      sharpnessScore: 71.4,
      selected: true,
      isCropped: false,
      source: 'auto',
      label: 'Citadel Approach & Doom Banner',
    },
    {
      id: 'frame_sample_2',
      timestamp: 48.0,
      formattedTime: '00:48.0',
      dataUrl: '/sample/frames/doomsday_5.jpg',
      originalDataUrl: '/sample/frames/doomsday_5.jpg',
      width: 1146,
      height: 480,
      originalWidth: 1146,
      originalHeight: 480,
      sizeBytes: 42150,
      sharpnessScore: 84.2,
      selected: true,
      isCropped: false,
      source: 'auto',
      label: 'Doctor Doom Mask Reveal',
    },
    {
      id: 'frame_sample_3',
      timestamp: 65.0,
      formattedTime: '01:05.0',
      dataUrl: '/sample/frames/doomsday_2.jpg',
      originalDataUrl: '/sample/frames/doomsday_2.jpg',
      width: 1146,
      height: 480,
      originalWidth: 1146,
      originalHeight: 480,
      sizeBytes: 39810,
      sharpnessScore: 76.8,
      selected: true,
      isCropped: false,
      source: 'auto',
      label: 'Multiverse Rift Over New York',
    },
    {
      id: 'frame_sample_4',
      timestamp: 86.0,
      formattedTime: '01:26.0',
      dataUrl: '/sample/frames/doomsday_6.jpg',
      originalDataUrl: '/sample/frames/doomsday_6.jpg',
      width: 1146,
      height: 480,
      originalWidth: 1146,
      originalHeight: 480,
      sizeBytes: 44120,
      sharpnessScore: 91.5,
      selected: true,
      isCropped: false,
      source: 'auto',
      label: 'Latverian Monolith Core Surge',
    },
    {
      id: 'frame_sample_5',
      timestamp: 110.0,
      formattedTime: '01:50.0',
      dataUrl: '/sample/frames/doomsday_3.jpg',
      originalDataUrl: '/sample/frames/doomsday_3.jpg',
      width: 1146,
      height: 480,
      originalWidth: 1146,
      originalHeight: 480,
      sizeBytes: 40590,
      sharpnessScore: 79.1,
      selected: true,
      isCropped: false,
      source: 'auto',
      label: 'X-Mansion Incursion Sequence',
    },
    {
      id: 'frame_sample_6',
      timestamp: 138.0,
      formattedTime: '02:18.0',
      dataUrl: '/sample/frames/doomsday_4.jpg',
      originalDataUrl: '/sample/frames/doomsday_4.jpg',
      width: 1146,
      height: 480,
      originalWidth: 1146,
      originalHeight: 480,
      sizeBytes: 37200,
      sharpnessScore: 73.6,
      selected: true,
      isCropped: false,
      source: 'auto',
      label: 'Avengers: Doomsday Title Card',
    },
  ];

  const buildArchivedSecondaryTrace = (): SearchHistoryItem => {
    const archivedFrames: ExtractedFrame[] = [
      {
        id: 'frame_gargantua_1',
        timestamp: 14.0,
        formattedTime: '00:14.0',
        dataUrl: '/assets/aistudio/gargantua_accretion_horizon.jpg',
        originalDataUrl: '/assets/aistudio/gargantua_accretion_horizon.jpg',
        width: 1280,
        height: 720,
        originalWidth: 1280,
        originalHeight: 720,
        sizeBytes: 48920,
        sharpnessScore: 91.4,
        selected: true,
        isCropped: false,
        source: 'auto',
        label: 'Gargantua Accretion Disk Horizon',
      },
      {
        id: 'frame_gargantua_2',
        timestamp: 36.0,
        formattedTime: '00:36.0',
        dataUrl: '/assets/aistudio/endurance_photon_slingshot.jpg',
        originalDataUrl: '/assets/aistudio/endurance_photon_slingshot.jpg',
        width: 1280,
        height: 720,
        originalWidth: 1280,
        originalHeight: 720,
        sizeBytes: 51240,
        sharpnessScore: 89.2,
        selected: true,
        isCropped: false,
        source: 'auto',
        label: 'Endurance Ranger Gravitational Slingshot',
      },
    ];

    const archivedReport: GeminiDetectiveReport = {
      likelyTitle:
        'Interstellar (2014) — Gargantua Black Hole Accretion Disk IMAX 70mm Sequence',
      likelyCreatorOrSource:
        'Paramount Pictures / Warner Bros. · Directed by Christopher Nolan (VFX by DNEG & Kip Thorne)',
      confidenceLevel: 'High',
      executiveSummary:
        'Forensic keyframe analysis identifies the relativistic gravitational lensing accretion disk of the supermassive black hole Gargantua from Christopher Nolan\'s "Interstellar" (2014), rendered via the Double Negative Gravitational Renderer (DNGR) on 15-perf 65mm IMAX film.',
      visibleTextAndLogos: ['PARAMOUNT PICTURES', 'IMAX 70MM · ENDURANCE TELEMETRY'],
      spokenQuotesOrLyrics: [
        'Do not go gentle into that good night.',
        'Newton\'s third law — you have to leave something behind.',
      ],
      visualClues: {
        peopleOrCharacters: ['Joseph Cooper (Matthew McConaughey)', 'Amelia Brand (Anne Hathaway)'],
        locationsOrSettings: ['Gargantua Accretion Disk & Event Horizon Orbit'],
        mediaOrGameElements: ['IMAX 70mm 1.43:1 / 2.39:1 Anamorphic Theatrical Master'],
      },
      searchQueriesSuggested: [
        'Interstellar Gargantua black hole official IMAX 70mm clip',
        'Kip Thorne DNEG gravitational lensing Interstellar VFX breakdown',
      ],
      groundedLinks: [
        {
          title: 'Wired — How Building a Black Hole for Interstellar Led to a Scientific Discovery',
          uri: 'https://www.wired.com/2014/10/astrophysics-interstellar-black-hole/',
          domain: 'wired.com',
        },
        {
          title: 'Classical and Quantum Gravity — Gravitational Lensing by Spinning Black Holes in Interstellar',
          uri: 'https://iopscience.iop.org/article/10.1088/0264-9381/32/6/065001',
          domain: 'iopscience.iop.org',
        },
      ],
      analyzedWithVideoAudio: true,
      searchMode: 'deepsearch',
      authenticityAssessment:
        'Verified authentic physically simulated DNGR ray-traced IMAX 70mm theatrical master with zero deepfake or synthetic face-swap manipulation.',
      deepSearchMetrics: {
        totalFramesScanned: 2880,
        timelineCoverage: 'Full Timeline (1%–99%)',
        sceneTransitionsDetected: 5,
        authenticityScore: 99,
        processingTimeMs: 580,
        completeMatchesFound: 2,
        partialMatchesFound: 1,
        editedVersionsFound: 1,
      },
    };

    const archivedMatches = synthesizeVisualMatchesFromGeminiReport(
      archivedReport,
      archivedFrames
    );

    const standaloneImageSnapshot: StandaloneImageHistorySnapshot = {
      filename: 'gargantua_accretion_disk_imax_70mm.jpeg',
      dataUrl: '/assets/aistudio/gargantua_accretion_horizon.jpg',
      originalDataUrl: '/assets/aistudio/gargantua_accretion_horizon.jpg',
      width: 1280,
      height: 720,
      originalWidth: 1280,
      originalHeight: 720,
      sizeBytes: 48920,
      sharpnessScore: 91.4,
      isCropped: false,
      activeRatio: 'original',
    };

    return {
      id: 'sample_trace_interstellar_gargantua_imax',
      videoFilename: 'gargantua_accretion_disk_imax_70mm.jpeg',
      searchedAt: new Date(Date.now() - 18 * 60 * 1000).toISOString(),
      frameCount: 1,
      searchMode: 'standard',
      mediaType: 'image',
      videoObjectUrl: '',
      previewImageUrl: '/assets/aistudio/gargantua_accretion_horizon.jpg',
      videoDuration: 1,
      likelyTitle: archivedReport.likelyTitle,
      summary: archivedReport.executiveSummary,
      topLinks: [
        {
          title: 'Wired — Astrophysics of Interstellar\'s Gargantua Black Hole',
          url: 'https://www.wired.com/2014/10/astrophysics-interstellar-black-hole/',
          sourceType: 'Gemini Grounded',
        },
        {
          title: 'IOPscience — Gravitational Lensing in Interstellar (Kip Thorne & DNEG)',
          url: 'https://iopscience.iop.org/article/10.1088/0264-9381/32/6/065001',
          sourceType: 'Google Lens',
          matchBadge: '1/1 frame',
        },
      ],
      geminiReport: archivedReport,
      lensMatches: archivedMatches,
      framesSnapshot: [archivedFrames[0]],
      standaloneImageSnapshot,
    };
  };

  const buildDefaultSampleHistoryItem = (): SearchHistoryItem => ({
    id: 'sample_trace_marvel_doomsday',
    videoFilename: DEFAULT_SAMPLE_FILENAME,
    searchedAt: new Date().toISOString(),
    frameCount: 6,
    searchMode: 'deepsearch',
    mediaType: 'video',
    videoObjectUrl: DEFAULT_SAMPLE_VIDEO_URL,
    previewImageUrl: '/sample/frames/doomsday_1.jpg',
    videoDuration: 150.92,
    likelyTitle: INITIAL_SAMPLE_REPORT.likelyTitle,
    summary: INITIAL_SAMPLE_REPORT.executiveSummary,
    topLinks: [
      {
        title: 'Avengers: Doomsday — Official Marvel Studios Movie Page',
        url: 'https://www.marvel.com/movies/avengers-doomsday',
        sourceType: 'Gemini Grounded',
      },
      {
        title: 'Marvel Studios\' Avengers: Doomsday | Official Trailer on YouTube',
        url: 'https://www.youtube.com/watch?v=Wb8Tq_HD4E8',
        sourceType: 'Google Lens',
        matchBadge: '6/6 frames',
      },
    ],
    geminiReport: INITIAL_SAMPLE_REPORT,
    lensMatches: INITIAL_SAMPLE_LENS_MATCHES,
    framesSnapshot: buildDefaultSampleFramesSnapshot(),
  });

  const handleSelectHistoryItem = (item: SearchHistoryItem) => {
    if (
      item.sourceType === 'filetools' ||
      item.fileToolsScanSnapshot
    ) {
      setActiveHistoryId(item.id);
      if (item.fileToolsScanSnapshot) {
        setRestoredFileToolsScan({
          token: Date.now(),
          scanId: item.id,
          snapshot: item.fileToolsScanSnapshot,
        });
      }
      setStudioWorkstationMode('filetools');
      return;
    }

    const restored = restorePastTraceResult({
      item,
      currentFrames: frames,
    });

    setActiveHistoryId(restored.activeHistoryId);
    setRestoredHistoryNotice(restored.bannerText);

    if (restored.mediaType === 'image') {
      // Strictly isolate Reverse Image Search history restoration from Reverse Video Search state
      setRestoredHistoryTrace({
        id: `${item.id}_${Date.now()}`,
        filename: restored.videoFilename,
        report: restored.geminiReport,
        matches: restored.lensMatches,
        imageAsset: restored.standaloneImageSnapshot,
        previewImageUrl: restored.previewImageUrl,
      });
      setStudioWorkstationMode('image');
      window.setTimeout(() => {
        const targetEl = document.getElementById('reverse-image-search');
        targetEl?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 40);
      return;
    }

    if (restored.mediaType === 'description') {
      // Strictly isolate Describe & Match history restoration from Reverse Video & Image states
      if (restored.descriptionQuerySnapshot) {
        setRestoredDescriptionTrace({
          token: Date.now(),
          snapshot: restored.descriptionQuerySnapshot,
          geminiReport: restored.geminiReport,
          lensMatches: restored.lensMatches,
        });
      }
      setStudioWorkstationMode('describe');
      return;
    }

    // Video history item: restore into Reverse Video Search workspace only
    setVideoFilename(restored.videoFilename);
    setVideoObjectUrl(restored.videoObjectUrl || null);
    setVideoDuration(restored.videoDuration);
    setActiveTracePreviewImageUrl(restored.previewImageUrl);
    setActiveTraceMediaType('video');
    setSearchMode(restored.searchMode);
    setGeminiError(null);
    setLensError(null);
    setVideoPlaybackError(null);
    setGeminiReport(restored.geminiReport);
    setLensMatches(restored.lensMatches);
    if (Array.isArray(restored.restoredFrames) && restored.restoredFrames.length > 0) {
      setFrames(restored.restoredFrames);
      setCurrentPlayerTime(restored.restoredFrames[0].timestamp || 0);
    }
    setStudioWorkstationMode('video');
    window.setTimeout(() => {
      const targetEl = document.getElementById('results-dashboard');
      targetEl?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 40);
  };

  const handleSaveSerpApiKey = (newKey: string) => {
    setSerpApiKey(newKey);
    try {
      if (newKey) {
        localStorage.setItem(LOCAL_STORAGE_SERPAPI_KEY, newKey);
        setEnableLensEngine(true);
      } else {
        localStorage.removeItem(LOCAL_STORAGE_SERPAPI_KEY);
      }
    } catch {
      // ignore storage errors
    }
  };

  const saveInvestigationToHistory = (
    filename: string,
    frameCnt: number,
    gReport: GeminiDetectiveReport | null,
    lMatches: AggregatedLensMatch[],
    snapshotFrames?: ExtractedFrame[],
    options?: {
      mediaType?: 'video' | 'image' | 'description';
      videoObjectUrl?: string | null;
      previewImageUrl?: string;
      videoDuration?: number;
      standaloneImageSnapshot?: StandaloneImageHistorySnapshot;
      descriptionQuerySnapshot?: DescriptionQueryHistorySnapshot;
    }
  ) => {
    const topLinks: SearchHistoryItem['topLinks'] = [];
    if (gReport) {
      for (const gl of gReport.groundedLinks.slice(0, 2)) {
        topLinks.push({
          title: gl.title,
          url: gl.uri,
          sourceType: 'Gemini Grounded',
        });
      }
    }
    for (const lm of lMatches.slice(0, 2)) {
      topLinks.push({
        title: lm.title,
        url: lm.url,
        sourceType: 'Google Lens',
        matchBadge: `${lm.hits}/${lm.totalFrames} frames`,
      });
    }

    const resolvedMediaType =
      options?.mediaType ||
      (options?.descriptionQuerySnapshot
        ? 'description'
        : options?.standaloneImageSnapshot
          ? 'image'
          : 'video');

    const effectiveFrames =
      resolvedMediaType === 'video'
        ? Array.isArray(snapshotFrames) && snapshotFrames.length > 0
          ? snapshotFrames
          : frames
        : Array.isArray(snapshotFrames)
          ? snapshotFrames
          : [];

    const resolvedPreviewUrl =
      options?.previewImageUrl ||
      options?.descriptionQuerySnapshot?.candidateEntities?.[0]?.thumbnailUrl ||
      options?.standaloneImageSnapshot?.dataUrl ||
      effectiveFrames[0]?.dataUrl ||
      lMatches[0]?.thumbnail ||
      (resolvedMediaType === 'description' ? '' : '/sample/frames/doomsday_1.jpg');
    const resolvedVideoObjectUrl =
      options?.videoObjectUrl !== undefined
        ? options.videoObjectUrl || ''
        : resolvedMediaType !== 'video'
          ? ''
          : videoObjectUrl || '';

    const newItem: SearchHistoryItem = {
      id: `trace_${Date.now()}`,
      videoFilename: filename,
      searchedAt: new Date().toISOString(),
      frameCount: frameCnt,
      searchMode,
      mediaType: resolvedMediaType,
      videoObjectUrl: resolvedVideoObjectUrl,
      previewImageUrl: resolvedPreviewUrl,
      videoDuration: options?.videoDuration || videoDuration,
      likelyTitle:
        gReport?.likelyTitle ||
        (lMatches[0] ? lMatches[0].title : `Visual Trace (${filename})`),
      summary:
        gReport?.executiveSummary ||
        `Matched ${lMatches.length} unique URLs across ${frameCnt} keyframes.`,
      topLinks,
      geminiReport: gReport,
      lensMatches: lMatches,
      framesSnapshot: effectiveFrames,
      standaloneImageSnapshot: options?.standaloneImageSnapshot,
      descriptionQuerySnapshot: options?.descriptionQuerySnapshot,
    };

    setHistory((prev) => {
      const merged = [newItem, ...prev.filter((i) => i.id !== newItem.id)];
      const updated = enforceHistoryRetentionPolicy(merged, retentionPolicy);
      try {
        if (retentionPolicy === 'clear_on_close') {
          localStorage.removeItem(LOCAL_STORAGE_HISTORY_KEY);
        } else {
          localStorage.setItem(LOCAL_STORAGE_HISTORY_KEY, JSON.stringify(updated));
        }
      } catch {
        // ignore
      }
      return updated;
    });
    setActiveHistoryId(newItem.id);
    if (resolvedMediaType === 'video') {
      setActiveTracePreviewImageUrl(resolvedPreviewUrl);
      setActiveTraceMediaType('video');
    }
    setRestoredHistoryNotice(null);
  };

  const handleVideoFileSelected = async (file: File) => {
    const validTypes = ['video/mp4', 'video/quicktime', 'video/webm'];
    const validExts = ['.mp4', '.mov', '.webm'];
    const lowerName = file.name.toLowerCase();
    const isSupported =
      validTypes.includes(file.type) || validExts.some((ext) => lowerName.endsWith(ext));

    if (!isSupported) {
      setGeminiError('Unsupported file format. Please upload an .mp4, .mov, or .webm video clip.');
      return;
    }

    if (videoObjectUrl && videoObjectUrl.startsWith('blob:')) {
      URL.revokeObjectURL(videoObjectUrl);
    }

    const objUrl = URL.createObjectURL(file);
    const detectedMime = inferVideoMimeType(file.name, file.type);
    setVideoFile(file);
    setVideoObjectUrl(objUrl);
    setVideoFilename(file.name);
    setVideoSizeBytes(file.size);
    setLoadedVideoMetadata((prev) => ({
      ...prev,
      mimeType: detectedMime,
    }));
    setGeminiError(null);
    setLensError(null);
    setVideoPlaybackError(null);
    setGeminiReport(null);
    setLensMatches([]);
    setInterstellarFallbackHint(null);
    pendingDemoAutoplayRef.current = null;

    if (file.size > 15 * 1024 * 1024) {
      setAnalyzeFullVideoAudio(false);
    }

    await runSmartAutoExtraction(objUrl, frameCountOption, false, detectedMime);
  };

  const handleLoadBundledSampleVideo = async () => {
    if (videoObjectUrl && videoObjectUrl.startsWith('blob:')) {
      URL.revokeObjectURL(videoObjectUrl);
    }
    setVideoFile(null);
    setVideoObjectUrl(DEFAULT_SAMPLE_VIDEO_URL);
    setVideoFilename(DEFAULT_SAMPLE_FILENAME);
    setVideoSizeBytes(DEFAULT_SAMPLE_SIZE_BYTES);
    setVideoDuration(150.92);
    setCurrentPlayerTime(0);
    setActiveTracePreviewImageUrl('/sample/frames/doomsday_1.jpg');
    setBookmarks(INITIAL_SAMPLE_BOOKMARKS);
    setLoadedVideoMetadata({
      width: 1146,
      height: 480,
      frameRate: 24,
      mimeType: 'video/mp4',
    });
    setGeminiReport(INITIAL_SAMPLE_REPORT);
    setGeminiError(null);
    setLensError(null);
    setVideoPlaybackError(null);
    setInterstellarFallbackHint(null);
    pendingDemoAutoplayRef.current = DEFAULT_SAMPLE_VIDEO_URL;
    if (videoObjectUrl === DEFAULT_SAMPLE_VIDEO_URL && videoRef.current) {
      pendingDemoAutoplayRef.current = null;
      videoRef.current.currentTime = 0;
      videoRef.current.play().catch(() => {
        if (videoRef.current) {
          videoRef.current.muted = true;
          videoRef.current.play().catch(() => {});
        }
      });
    }
    const extracted = await runSmartAutoExtraction(
      DEFAULT_SAMPLE_VIDEO_URL,
      frameCountOption,
      true,
      'video/mp4'
    );
    saveInvestigationToHistory(
      DEFAULT_SAMPLE_FILENAME,
      extracted.length,
      INITIAL_SAMPLE_REPORT,
      INITIAL_SAMPLE_LENS_MATCHES,
      extracted,
      {
        mediaType: 'video',
        videoObjectUrl: DEFAULT_SAMPLE_VIDEO_URL,
        previewImageUrl: '/sample/frames/doomsday_1.jpg',
        videoDuration: 150.92,
      }
    );
  };

  const handleLoadInterstellarDockingDemo = async () => {
    if (videoObjectUrl && videoObjectUrl.startsWith('blob:')) {
      URL.revokeObjectURL(videoObjectUrl);
    }

    let hasLiveVideo = false;
    let detectedSizeBytes = INTERSTELLAR_DOCKING_SIZE_BYTES;
    try {
      const headResp = await fetch(INTERSTELLAR_DOCKING_VIDEO_URL, { method: 'HEAD' });
      const contentType = (headResp.headers.get('content-type') || '').toLowerCase();
      const contentLen = Number(headResp.headers.get('content-length') || '0');
      if (
        headResp.ok &&
        (contentType.startsWith('video/') ||
          contentType.includes('webm') ||
          contentType.includes('mp4') ||
          contentType.includes('octet-stream'))
      ) {
        hasLiveVideo = true;
        if (Number.isFinite(contentLen) && contentLen > 0) {
          detectedSizeBytes = contentLen;
        }
      }
    } catch {
      hasLiveVideo = false;
    }

    const seededFrames = buildInterstellarFallbackKeyframes();
    setVideoFile(null);
    setVideoFilename(INTERSTELLAR_DOCKING_FILENAME);
    setVideoSizeBytes(detectedSizeBytes);
    setVideoDuration(INTERSTELLAR_DOCKING_DURATION_SECONDS);
    setCurrentPlayerTime(hasLiveVideo ? 0.0 : 42.0);
    setActiveTracePreviewImageUrl(INTERSTELLAR_DOCKING_FALLBACK_PREVIEW_URL);
    setBookmarks(INTERSTELLAR_DOCKING_BOOKMARKS);
    setGeminiReport(INTERSTELLAR_DOCKING_REPORT);
    setLensMatches(INTERSTELLAR_DOCKING_LENS_MATCHES);
    setFrames(seededFrames);
    setGeminiError(null);
    setLensError(null);
    setVideoPlaybackError(null);

    if (hasLiveVideo) {
      setInterstellarFallbackHint(null);
      videoErrorRecoveryAttemptRef.current = 0;
      pendingDemoAutoplayRef.current = INTERSTELLAR_DOCKING_VIDEO_URL;
      setVideoObjectUrl(INTERSTELLAR_DOCKING_VIDEO_URL);
      if (
        videoObjectUrl &&
        videoObjectUrl.split('?')[0] === INTERSTELLAR_DOCKING_VIDEO_URL &&
        videoRef.current
      ) {
        pendingDemoAutoplayRef.current = null;
        videoRef.current.currentTime = 0;
        videoRef.current.play().catch(() => {
          if (videoRef.current) {
            videoRef.current.muted = true;
            videoRef.current.play().catch(() => {});
          }
        });
      }
      setLoadedVideoMetadata({
        width: 1920,
        height: 1080,
        frameRate: 24,
        mimeType: 'video/webm',
      });
    } else {
      pendingDemoAutoplayRef.current = null;
      setVideoObjectUrl(null);
      setLoadedVideoMetadata({
        width: 1920,
        height: 1080,
        frameRate: 24,
        mimeType: 'image/jpeg',
      });
      setInterstellarFallbackHint('Drop public/sample/interstellar_docking.webm to enable live video playback');
    }
    saveInvestigationToHistory(
      INTERSTELLAR_DOCKING_FILENAME,
      seededFrames.length,
      INTERSTELLAR_DOCKING_REPORT,
      INTERSTELLAR_DOCKING_LENS_MATCHES,
      seededFrames,
      {
        mediaType: 'video',
        videoObjectUrl: hasLiveVideo ? INTERSTELLAR_DOCKING_VIDEO_URL : '',
        previewImageUrl: INTERSTELLAR_DOCKING_FALLBACK_PREVIEW_URL,
        videoDuration: INTERSTELLAR_DOCKING_DURATION_SECONDS,
      }
    );
  };

  const handleClearLoadedVideo = () => {
    if (videoRef.current) {
      videoRef.current.pause();
    }
    setIsVideoPlaying(false);
    if (videoObjectUrl && videoObjectUrl.startsWith('blob:')) {
      URL.revokeObjectURL(videoObjectUrl);
    }
    pendingDemoAutoplayRef.current = null;
    setVideoFile(null);
    setVideoObjectUrl(null);
    setVideoFilename('');
    setVideoSizeBytes(0);
    setVideoDuration(0);
    setCurrentPlayerTime(0);
    setLoadedVideoMetadata({
      width: 0,
      height: 0,
      frameRate: 0,
      mimeType: 'video/mp4',
    });
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    setFrames([]);
    setHighlightedKeyframeId(null);
    setCroppingFrame(null);
    setIsExtracting(false);
    setExtractionStatusText('');
    setBookmarks([]);
    setHoveredBookmarkId(null);
    setIsTrimEnabled(false);
    setIsTrimPanelOpen(false);
    setTrimStartTime(0);
    setTrimEndTime(0);
    setTrimFeedbackNotice(null);
    setGeminiReport(null);
    setLensMatches([]);
    setGeminiError(null);
    setLensError(null);
    setActiveTracePreviewImageUrl('');
    setVideoPlaybackError(null);
    setInterstellarFallbackHint(null);
    setLocalCacheMatch(null);
    setStreamingTelemetry(null);
    setActiveHistoryId(null);
    setIsMagnifierPinned(false);
    setIsMagnifierKeyHeld(false);
    try {
      localStorage.removeItem(LOCAL_STORAGE_AUTOSAVE_SESSION_KEY);
      localStorage.removeItem(LOCAL_STORAGE_BOOKMARKS_KEY);
    } catch {
      // ignore storage errors
    }
  };

  const runSmartAutoExtraction = async (
    urlToExtract: string,
    count: FrameCountOption,
    isSampleVideo = false,
    mimeHint?: string,
    modeOverride: SearchMode = searchMode,
    trimOverride?: { enabled: boolean; startTime: number; endTime: number }
  ): Promise<ExtractedFrame[]> => {
    const activeTrim = trimOverride ?? {
      enabled: isTrimEnabled,
      startTime: trimStartTime,
      endTime: trimEndTime,
    };
    setIsExtracting(true);
    setExtractionStatusText(
      activeTrim.enabled
        ? `Trimmed Clip Analysis (${formatTimestamp(activeTrim.startTime)}–${formatTimestamp(activeTrim.endTime)}) · Extracting keyframes inside trimmed window...`
        : modeOverride === 'deepsearch'
          ? `DeepSearch Full-Timeline Scan (1%–99%) · Evaluating ${count} segments (5 samples/segment) with scene-change detection...`
          : `Skipping first/last 5% of timeline · Dividing into ${count} segments · Sampling 5 frames per segment...`
    );
    try {
      const {
        frames: extracted,
        duration,
        videoWidth,
        videoHeight,
      } = await autoExtractSmartKeyframes(
        urlToExtract,
        count,
        (prog) => {
          setExtractionStatusText(prog.message);
        },
        modeOverride,
        activeTrim
      );

      let savedLabels: Record<string, string> = {};
      try {
        const rawLabels = localStorage.getItem(LOCAL_STORAGE_FRAME_LABELS_KEY);
        if (rawLabels) {
          savedLabels = JSON.parse(rawLabels) || {};
        }
      } catch {
        // ignore storage errors
      }

      const activeFilename = isSampleVideo
        ? DEFAULT_SAMPLE_FILENAME
        : urlToExtract === INTERSTELLAR_DOCKING_VIDEO_URL
          ? INTERSTELLAR_DOCKING_FILENAME
          : videoFilename;
      const hydratedFrames = extracted.map((f) => {
        const labelKey = `${activeFilename}:${f.formattedTime}`;
        const savedLabel = savedLabels[labelKey] || savedLabels[f.id] || f.label || '';
        return {
          ...f,
          label: savedLabel,
        };
      });

      setFrames(hydratedFrames);
      setVideoDuration(duration);
      setLoadedVideoMetadata((prev) => ({
        width: videoWidth || prev.width,
        height: videoHeight || prev.height,
        frameRate: isSampleVideo ? 24 : prev.frameRate || 30,
        mimeType: mimeHint || prev.mimeType || 'video/mp4',
      }));

      if (isSampleVideo && extracted.length > 0) {
        const tsList = extracted.map((f) => f.formattedTime);
        setLensMatches(
          INITIAL_SAMPLE_LENS_MATCHES.map((m, idx) => {
            if (idx === 0 || idx === 3) {
              return { ...m, hits: tsList.length, totalFrames: tsList.length, matchedTimestamps: tsList };
            }
            if (idx === 1) {
              const sub = tsList.slice(0, Math.max(1, tsList.length - 1));
              return { ...m, hits: sub.length, totalFrames: tsList.length, matchedTimestamps: sub };
            }
            const sub2 = tsList.slice(1, Math.max(2, tsList.length - 1));
            return { ...m, hits: sub2.length, totalFrames: tsList.length, matchedTimestamps: sub2 };
          })
        );
      }
      return hydratedFrames;
    } catch (err: unknown) {
      // Fallback if headless environment cannot decode video
      const isInterstellarSample = urlToExtract === INTERSTELLAR_DOCKING_VIDEO_URL;
      const fallback = isInterstellarSample
        ? buildInterstellarFallbackKeyframes()
        : generateForensicSampleKeyframes(count);
      setFrames(fallback);
      if (!isSampleVideo && !isInterstellarSample) {
        const msg = err instanceof Error ? err.message : 'Failed to extract frames from video.';
        setGeminiError(msg);
      }
      return fallback;
    } finally {
      setIsExtracting(false);
      setExtractionStatusText('');
    }
  };

  const handleFrameCountChange = async (
    newCount: FrameCountOption,
    modeOverride: SearchMode = searchMode
  ) => {
    setFrameCountOption(newCount);
    if (videoObjectUrl) {
      const isSample = videoObjectUrl === DEFAULT_SAMPLE_VIDEO_URL;
      await runSmartAutoExtraction(
        videoObjectUrl,
        newCount,
        isSample,
        loadedVideoMetadata.mimeType,
        modeOverride
      );
    }
  };

  const handleDeepSearchRescanAndAutoLabel = async () => {
    const targetCount: FrameCountOption = 6;
    setFrameCountOption(targetCount);
    let currentFrames = frames;
    if (videoObjectUrl) {
      const isSample = videoObjectUrl === DEFAULT_SAMPLE_VIDEO_URL;
      currentFrames = await runSmartAutoExtraction(
        videoObjectUrl,
        targetCount,
        isSample,
        loadedVideoMetadata.mimeType,
        'deepsearch'
      );
    }
    if (autoLabelOnDeepSearch && currentFrames.length > 0 && geminiReport) {
      const suggestions = suggestFrameAutoLabels({
        frames: currentFrames,
        geminiReport,
      });
      const updates: Record<string, string> = {};
      for (const s of suggestions) {
        updates[s.frameId] = s.suggestedLabel;
      }
      handleBulkUpdateFrameLabels(updates);
    }
  };

  const handleSelectSearchMode = async (nextMode: SearchMode) => {
    setSearchMode(nextMode);
    if (nextMode === 'deepsearch') {
      // DeepSearch scans across 1%–99% of the timeline (no 5% trim) and enables full video+audio analysis
      if (videoSizeBytes <= 15 * 1024 * 1024) {
        setAnalyzeFullVideoAudio(true);
      }
      if (frameCountOption < 6) {
        await handleFrameCountChange(6, 'deepsearch');
      } else {
        setFrames((prev) => prev.map((f) => ({ ...f, selected: true })));
      }
    }
  };

  const handleCaptureCurrentFrame = () => {
    if (videoObjectUrl && videoRef.current && videoRef.current.readyState >= 2) {
      const videoEl = videoRef.current;
      const ts = videoEl.currentTime || currentPlayerTime || 0;
      const { frame, metrics } = captureFrameFromVideoElement(videoEl, ts, 'manual');
      if (!metrics.isNearBlack || frames.length === 0) {
        setFrames((prev) => [...prev, frame]);
        return;
      }
    }

    if (frames.length > 0) {
      const customTime = Number(currentPlayerTime.toFixed(2));
      const closestFrame = frames.reduce((best, curr) =>
        Math.abs(curr.timestamp - customTime) < Math.abs(best.timestamp - customTime)
          ? curr
          : best
      );
      const manualClone: ExtractedFrame = {
        ...closestFrame,
        id: `manual_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: customTime,
        formattedTime: formatTimestamp(customTime),
        selected: true,
        source: 'manual',
      };
      setFrames((prev) => [...prev, manualClone]);
    }
  };

  const handleToggleFrameSelect = (frameId: string) => {
    setFrames((prev) =>
      prev.map((f) => (f.id === frameId ? { ...f, selected: !f.selected } : f))
    );
  };

  const handleUpdateFrameLabel = (frameId: string, label: string) => {
    setFrames((prev) =>
      prev.map((f) => {
        if (f.id !== frameId) return f;
        try {
          const rawLabels = localStorage.getItem(LOCAL_STORAGE_FRAME_LABELS_KEY);
          const parsedLabels: Record<string, string> = rawLabels ? JSON.parse(rawLabels) : {};
          const labelKey = `${videoFilename}:${f.formattedTime}`;
          if (label.trim()) {
            parsedLabels[labelKey] = label;
            parsedLabels[f.id] = label;
          } else {
            delete parsedLabels[labelKey];
            delete parsedLabels[f.id];
          }
          localStorage.setItem(LOCAL_STORAGE_FRAME_LABELS_KEY, JSON.stringify(parsedLabels));
        } catch {
          // ignore storage errors
        }
        return { ...f, label };
      })
    );
  };

  const handleBulkUpdateFrameLabels = (updates: Record<string, string>) => {
    setFrames((prev) => {
      let parsedLabels: Record<string, string> = {};
      try {
        const rawLabels = localStorage.getItem(LOCAL_STORAGE_FRAME_LABELS_KEY);
        parsedLabels = rawLabels ? JSON.parse(rawLabels) : {};
      } catch {
        parsedLabels = {};
      }

      const nextFrames = prev.map((f) => {
        if (!(f.id in updates)) return f;
        const newLabel = updates[f.id] || '';
        const labelKey = `${videoFilename}:${f.formattedTime}`;
        if (newLabel.trim()) {
          parsedLabels[labelKey] = newLabel;
          parsedLabels[f.id] = newLabel;
        } else {
          delete parsedLabels[labelKey];
          delete parsedLabels[f.id];
        }
        return { ...f, label: newLabel };
      });

      try {
        localStorage.setItem(LOCAL_STORAGE_FRAME_LABELS_KEY, JSON.stringify(parsedLabels));
      } catch {
        // ignore storage errors
      }
      return nextFrames;
    });
  };

  const handleUpdateFrameAnnotations = (
    frameId: string,
    annotations: FrameRegionAnnotation[]
  ) => {
    setFrames((prev) =>
      prev.map((f) =>
        f.id === frameId
          ? {
              ...f,
              annotations: Array.isArray(annotations) ? annotations : [],
            }
          : f
      )
    );
  };

  const handleDeleteZoomSnapshot = (frameId: string, snapshotId: string) => {
    setFrames((prev) =>
      prev.map((f) =>
        f.id === frameId
          ? {
              ...f,
              zoomSnapshots: (f.zoomSnapshots || []).filter((s) => s.id !== snapshotId),
            }
          : f
      )
    );
  };

  const handleCaptureMagnifierZoomSnapshot = (customNormX?: number, customNormY?: number) => {
    const snapTarget =
      findNearestKeyframeForScrubber({
        targetTimestamp: currentPlayerTime,
        frames,
        snapEnabled: true,
      }).nearestFrame || frames[0];

    if (!snapTarget) return;

    const normX =
      typeof customNormX === 'number' && Number.isFinite(customNormX)
        ? Math.max(0, Math.min(1, customNormX))
        : magnifierPointer.normX;
    const normY =
      typeof customNormY === 'number' && Number.isFinite(customNormY)
        ? Math.max(0, Math.min(1, customNormY))
        : magnifierPointer.normY;
    const zoomFactor = magnifierZoomFactor;
    const cropRect = computeMagnifierSnapshotCropRect({
      normX,
      normY,
      zoomFactor,
    });

    const origW = snapTarget.originalWidth || snapTarget.width || 1146;
    const origH = snapTarget.originalHeight || snapTarget.height || 480;
    const estWidth = Math.max(64, Math.round(origW * cropRect.width));
    const estHeight = Math.max(64, Math.round(origH * cropRect.height));

    let initialDataUrl = snapTarget.originalDataUrl || snapTarget.dataUrl;
    try {
      const canvas = magnifierCanvasRef.current;
      if (canvas && canvas.width > 0 && canvas.height > 0) {
        const canvasData = canvas.toDataURL('image/jpeg', 0.92);
        if (canvasData && canvasData.startsWith('data:image/')) {
          initialDataUrl = canvasData;
        }
      }
    } catch {
      // Fallback to frame dataUrl
    }

    const newSnapshot: ForensicZoomSnapshot = createForensicZoomSnapshot({
      frame: snapTarget,
      normX,
      normY,
      zoomFactor,
      dataUrl: initialDataUrl,
      width: estWidth,
      height: estHeight,
    });

    setFrames((prev) =>
      prev.map((f) =>
        f.id === snapTarget.id
          ? {
              ...f,
              zoomSnapshots: [...(f.zoomSnapshots || []), newSnapshot],
            }
          : f
      )
    );
    setHighlightedKeyframeId(snapTarget.id);
    setMagnifierSnapshotNotice(
      `Saved ${zoomFactor}× Zoom Snapshot @ TC ${snapTarget.formattedTime} (X:${Math.round(normX * 100)}% Y:${Math.round(normY * 100)}%)`
    );
    window.setTimeout(() => {
      setMagnifierSnapshotNotice(null);
    }, 2800);

    // Asynchronously upgrade snapshot with full high-resolution cropped region from original frame source
    const sourceUrl = snapTarget.originalDataUrl || snapTarget.dataUrl;
    cropFrameDataUrl(sourceUrl, cropRect)
      .then((cropped) => {
        if (cropped && cropped.dataUrl) {
          setFrames((prev) =>
            prev.map((f) =>
              f.id === snapTarget.id
                ? {
                    ...f,
                    zoomSnapshots: (f.zoomSnapshots || []).map((s) =>
                      s.id === newSnapshot.id
                        ? {
                            ...s,
                            dataUrl: cropped.dataUrl,
                            width: cropped.width,
                            height: cropped.height,
                          }
                        : s
                    ),
                  }
                : f
            )
          );
        }
      })
      .catch(() => {
        // Keep initial snapshot dataUrl in headless/test environments
      });
  };

  const handleBookmarkCurrentTimestamp = () => {
    const rawTime = videoRef.current ? videoRef.current.currentTime || currentPlayerTime : currentPlayerTime;
    const ts = Number(Math.max(0, rawTime).toFixed(2));
    const formatted = formatTimestamp(ts);

    // Find the closest extracted keyframe for label and thumbnail enrichment
    const closestFrame =
      frames.length > 0
        ? frames.reduce((best, curr) =>
            Math.abs(curr.timestamp - ts) < Math.abs(best.timestamp - ts) ? curr : best
          )
        : null;
    const isNearby = closestFrame !== null && Math.abs(closestFrame.timestamp - ts) <= 4.0;

    const defaultLabel =
      isNearby && closestFrame?.label && closestFrame.label.trim()
        ? closestFrame.label.trim()
        : `Forensic Marker @ ${formatted}`;

    let capturedThumb = (isNearby && closestFrame?.dataUrl) || '';
    if (videoRef.current && videoRef.current.readyState >= 2) {
      try {
        const vid = videoRef.current;
        const thumbW = 240;
        const rawW = vid.videoWidth || 1146;
        const rawH = vid.videoHeight || 480;
        const thumbH = Math.max(90, Math.round((rawH / rawW) * thumbW));
        const thumbCanvas = document.createElement('canvas');
        thumbCanvas.width = thumbW;
        thumbCanvas.height = thumbH;
        const tCtx = thumbCanvas.getContext('2d');
        if (tCtx) {
          tCtx.drawImage(vid, 0, 0, thumbW, thumbH);
          capturedThumb = thumbCanvas.toDataURL('image/jpeg', 0.82);
        }
      } catch {
        // Fallback to closest keyframe or sample poster
      }
    }
    if (!capturedThumb) {
      capturedThumb =
        closestFrame?.dataUrl ||
        (videoObjectUrl === DEFAULT_SAMPLE_VIDEO_URL ? getSamplePosterForTime(ts) : '');
    }

    const newBookmark: VideoBookmark = {
      id: `bm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: ts,
      formattedTime: formatted,
      label: defaultLabel,
      thumbnailDataUrl: capturedThumb,
      createdAt: new Date().toISOString(),
    };

    setBookmarks((prev) => {
      // Replace if exact same formattedTime already exists, otherwise append and sort chronologically
      const filtered = prev.filter((b) => b.formattedTime !== formatted);
      const next = [...filtered, newBookmark].sort((a, b) => a.timestamp - b.timestamp);
      try {
        localStorage.setItem(LOCAL_STORAGE_BOOKMARKS_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });

    setBookmarkAddedNotice(`Bookmarked TC ${formatted}`);
    setTimeout(() => {
      setBookmarkAddedNotice(null);
    }, 2200);
  };

  const handleRemoveBookmark = (bookmarkId: string) => {
    setBookmarks((prev) => {
      const next = prev.filter((b) => b.id !== bookmarkId);
      try {
        localStorage.setItem(LOCAL_STORAGE_BOOKMARKS_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const handleSelectAllFrames = (select: boolean) => {
    setFrames((prev) => prev.map((f) => ({ ...f, selected: select })));
  };

  const handleDeleteFrame = (frameId: string) => {
    setFrames((prev) => prev.filter((f) => f.id !== frameId));
  };

  const handleBulkDeleteSelectedFrames = () => {
    setFrames((prev) => prev.filter((f) => !f.selected));
  };

  const handleApplyCrop = (
    frameId: string,
    cropped: { dataUrl: string; width: number; height: number; sizeBytes: number }
  ) => {
    setFrames((prev) =>
      prev.map((f) =>
        f.id === frameId
          ? {
              ...f,
              dataUrl: cropped.dataUrl,
              width: cropped.width,
              height: cropped.height,
              sizeBytes: cropped.sizeBytes,
              isCropped: true,
            }
          : f
      )
    );
  };

  const handleResetCrop = (frameId: string) => {
    setFrames((prev) =>
      prev.map((f) =>
        f.id === frameId
          ? {
              ...f,
              dataUrl: f.originalDataUrl,
              width: f.originalWidth > 1280 ? 1280 : f.originalWidth,
              height:
                f.originalWidth > 1280
                  ? Math.round(f.originalHeight * (1280 / f.originalWidth))
                  : f.originalHeight,
              isCropped: false,
            }
          : f
      )
    );
  };

  const handleBatchApplyCrop = (
    updates: Record<
      string,
      {
        dataUrl: string;
        width: number;
        height: number;
        sizeBytes: number;
        isCropped: boolean;
      }
    >
  ) => {
    setFrames((prev) =>
      prev.map((f) => {
        const update = updates[f.id];
        if (!update) return f;
        return {
          ...f,
          dataUrl: update.dataUrl,
          width: update.width,
          height: update.height,
          sizeBytes: update.sizeBytes,
          isCropped: update.isCropped,
        };
      })
    );
  };

  const fileToBase64 = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed to read video file for upload'));
      reader.readAsDataURL(file);
    });
  };

  const createSearchTaskSnapshot = (selectedFrames: ExtractedFrame[]): SearchTaskQueueItem => ({
    id: `task_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    createdAt: new Date().toISOString(),
    videoFilename,
    searchMode,
    selectedFramesCount: selectedFrames.length,
    selectedFrames,
    enableGeminiEngine,
    enableLensEngine,
    analyzeFullVideoAudio,
    isTrimEnabled,
    trimStartTime,
    trimEndTime,
    videoDuration,
    autoLabelOnDeepSearch,
    status: 'queued',
    retryAttempt: 0,
    maxRetries: MAX_GEMINI_BACKOFF_RETRIES,
  });

  const handleChangeHybridSearchMode = (nextHybridMode: HybridSearchMode) => {
    setHybridSearchMode(nextHybridMode);
    if (nextHybridMode === 'deep') {
      setSearchMode('deepsearch');
    } else if (nextHybridMode === 'fast') {
      setSearchMode('standard');
    }
  };

  const handleApplyLocalCachedMatch = () => {
    if (!localCacheMatch?.hit || !localCacheMatch.entry) return;
    const entry = localCacheMatch.entry;
    if (entry.geminiReport) {
      setGeminiReport({
        ...entry.geminiReport,
        earlyExitTriggered: true,
        earlyExitReason: `Tier 0 IndexedDB Instant Fingerprint Match (${localCacheMatch.similarityPercent}% 64-bit dHash similarity · 0 Quota Used)`,
      });
    }
    if (Array.isArray(entry.lensMatches) && entry.lensMatches.length > 0) {
      setLensMatches(entry.lensMatches);
    }
    const cachedTelemetry = createInitialStreamingPipelineTelemetry(hybridSearchMode);
    cachedTelemetry.elapsedMs = 8;
    cachedTelemetry.apiCallsConsumed = 0;
    cachedTelemetry.earlyExitTriggered = true;
    cachedTelemetry.earlyExitReason = `Tier 0 Local Fingerprint Index Hit (${localCacheMatch.similarityPercent}% dHash match · 0 API Calls)`;
    cachedTelemetry.stages = [
      {
        id: 'local_cache',
        label: 'Local Cache',
        shortLabel: 'Local Cache',
        status: 'completed',
        detailText: `Instant 64-bit dHash hit in browser IndexedDB (Hamming distance ${localCacheMatch.minHammingDistance} · ${localCacheMatch.similarityPercent}% match · 0 Quota Used)`,
        detail: `Instant 64-bit dHash hit in browser IndexedDB (Hamming distance ${localCacheMatch.minHammingDistance} · ${localCacheMatch.similarityPercent}% match · 0 Quota Used)`,
        elapsedMs: 8,
        apiCallsUsed: 0,
      },
      {
        id: 'tier1_fast',
        label: 'Tier 1 Fast Pass',
        shortLabel: 'Tier 1 Fast Pass',
        status: 'skipped',
        detailText: 'Skipped — served from Tier 0 local fingerprint cache (0 API calls)',
        detail: 'Skipped — served from Tier 0 local fingerprint cache (0 API calls)',
        elapsedMs: 0,
        apiCallsUsed: 0,
      },
      {
        id: 'thumbnail_verify',
        label: 'Thumbnail Verification',
        shortLabel: 'Thumbnail Verification',
        status: 'skipped',
        detailText: 'Verified visual match scores restored from local fingerprint cache',
        detail: 'Verified visual match scores restored from local fingerprint cache',
        elapsedMs: 0,
        apiCallsUsed: 0,
      },
      {
        id: 'tier2_deep',
        label: 'Tier 2 Deep Escalation',
        shortLabel: 'Tier 2 Deep Escalation',
        status: 'skipped',
        detailText: 'Click "Force Fresh Web Trace" or "Go Deeper Anyway" to run live web trace',
        detail: 'Click "Force Fresh Web Trace" or "Go Deeper Anyway" to run live web trace',
        elapsedMs: 0,
        apiCallsUsed: 0,
      },
    ];
    setStreamingTelemetry(cachedTelemetry);
    const el = document.getElementById('results-dashboard');
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleRunSearchPipeline = async (options?: {
    forceFresh?: boolean;
    forceTier2Escalation?: boolean;
    pivotClue?: string;
    modeOverride?: HybridSearchMode;
  }) => {
    const selectedFrames = frames.filter((f) => f.selected);
    if (selectedFrames.length === 0) {
      setGeminiError('Please select at least one keyframe in the filmstrip before running a search.');
      return;
    }
    if (!enableGeminiEngine && !enableLensEngine) {
      setGeminiError('Please enable at least one search engine (Engine A or Engine B).');
      return;
    }

    const activeHybridMode: HybridSearchMode = options?.modeOverride || hybridSearchMode;
    const forceFresh = Boolean(
      options?.forceFresh || options?.forceTier2Escalation || options?.pivotClue
    );

    // Tier 0: Before calling the backend, check newly loaded keyframes against IndexedDB using Hamming distance
    if (!forceFresh && !isSearchingRef.current) {
      const candidateHashes = selectedFrames.map(
        (f) => f.dHash64 || computeDeterministicDHash64(f.dataUrl)
      );
      const localMatch = await lookupLocalFingerprintIndex(candidateHashes, 10);
      if (localMatch.hit && localMatch.entry) {
        setLocalCacheMatch(localMatch);
      }
    }

    const incomingTask = createSearchTaskSnapshot(selectedFrames);

    // If a search request is already in progress, add this request to the pending FIFO queue rather than failing
    if (isSearchingRef.current) {
      const updatedQueue = enqueueSearchTask(searchTaskQueueRef.current, incomingTask);
      searchTaskQueueRef.current = updatedQueue;
      setSearchTaskQueue(updatedQueue);
      setLastShortcutTriggered(`Queued Trace #${updatedQueue.length} (${incomingTask.selectedFramesCount} frames)`);
      if (shortcutTimeoutRef.current) {
        window.clearTimeout(shortcutTimeoutRef.current);
      }
      shortcutTimeoutRef.current = window.setTimeout(() => {
        setLastShortcutTriggered(null);
      }, 2400);
      return;
    }

    isSearchingRef.current = true;
    setIsSearching(true);

    let activeTask: SearchTaskQueueItem | undefined = incomingTask;

    while (activeTask) {
      const taskFrames = activeTask.selectedFrames;
      const taskFilename = activeTask.videoFilename;
      const taskSearchMode = activeTask.searchMode;
      const isDeepSearch =
        activeHybridMode === 'deep' ||
        Boolean(options?.forceTier2Escalation) ||
        taskSearchMode === 'deepsearch';
      const taskAnalyzeAudio = activeTask.analyzeFullVideoAudio;
      const taskDuration = activeTask.videoDuration;
      const taskAutoLabel = activeTask.autoLabelOnDeepSearch;

      setGeminiError(null);
      setLensError(null);
      setSearchesPerformedCount((prev) => prev + 1);
      const initialEstSeconds =
        activeHybridMode === 'fast'
          ? 3
          : activeHybridMode === 'deep'
            ? Math.max(6, taskFrames.length + 3)
            : Math.max(4, taskFrames.length + 1);
      setSearchProgressPercent(10);
      setSearchRemainingSeconds(initialEstSeconds);

      const trimResult = filterAndClipFramesForTrimRange({
        frames: taskFrames,
        trimRange: {
          enabled: activeTask.isTrimEnabled,
          startTime: activeTask.trimStartTime,
          endTime: activeTask.trimEndTime,
        },
        duration: taskDuration,
      });
      const geminiInputFrames = trimResult.clippedFrames;
      const activeNormalizedTrim = trimResult.normalizedTrim;

      // Initialize live 4-stage pipeline stepper telemetry
      const liveTelemetry = createInitialStreamingPipelineTelemetry(activeHybridMode);
      liveTelemetry.stages[0] = {
        id: 'local_cache',
        label: 'Local Cache',
        shortLabel: 'Local Cache',
        status: 'completed',
        detailText: localCacheMatch?.hit
          ? `IndexedDB match found (${localCacheMatch.similarityPercent}%) · Running live web trace`
          : `Checked ${geminiInputFrames.length} keyframe 64-bit dHashes against IndexedDB`,
        detail: localCacheMatch?.hit
          ? `IndexedDB match found (${localCacheMatch.similarityPercent}%) · Running live web trace`
          : `Checked ${geminiInputFrames.length} keyframe 64-bit dHashes against IndexedDB`,
        elapsedMs: 11,
        apiCallsUsed: 0,
      };
      liveTelemetry.stages[1] = {
        id: 'tier1_fast',
        label: 'Tier 1 Fast Pass',
        shortLabel: 'Tier 1 Fast Pass',
        status: 'active',
        detailText: 'Conditioning keyframes (black-bar strip + dHash scene clustering)...',
        detail: 'Conditioning keyframes (black-bar strip + dHash scene clustering)...',
        elapsedMs: 0,
        apiCallsUsed: 0,
      };
      setStreamingTelemetry({ ...liveTelemetry, stages: [...liveTelemetry.stages] });

      let nextGeminiReport: GeminiDetectiveReport | null = null;
      let nextLensMatches: AggregatedLensMatch[] = [];

      try {
        // Step 2: Smart Pre-Search Conditioning (dHash clustering + black-bar stripping + top-2 mirrored copies)
        setSearchStepText(
          `Pre-conditioning ${geminiInputFrames.length} frames (stripping letterboxing & clustering by 64-bit dHash)...`
        );
        const conditionedResult = await prepareConditionedSearchFrames(
          geminiInputFrames,
          activeHybridMode
        );
        const conditionedFramesPayload: ConditionedFramePayload[] =
          conditionedResult.conditionedFrames.length > 0
            ? conditionedResult.conditionedFrames
            : geminiInputFrames.map((f, idx) => ({
                id: f.id,
                timestamp: f.timestamp,
                formattedTime: f.formattedTime,
                dataUrl: f.dataUrl,
                dHash64: f.dHash64 || computeDeterministicDHash64(f.dataUrl),
                sharpnessScore: f.sharpnessScore,
                clusterIndex: idx,
                clusterSize: 1,
                blackBarsStripped: false,
              }));

        // Update frames state with computed 64-bit dHashes
        const hashByFrameId: Record<string, string> = {};
        for (const cf of conditionedFramesPayload) {
          hashByFrameId[cf.id] = cf.dHash64;
        }
        setFrames((prev) =>
          prev.map((f) => (hashByFrameId[f.id] ? { ...f, dHash64: hashByFrameId[f.id] } : f))
        );

        let videoBase64: string | null = null;
        let videoMimeType: string | null = null;

        if (
          (taskAnalyzeAudio || isDeepSearch || activeNormalizedTrim.enabled) &&
          videoFile &&
          videoFile.size <= 15 * 1024 * 1024
        ) {
          setSearchStepText(
            activeNormalizedTrim.enabled
              ? `Clipping video + audio to trimmed range (${activeNormalizedTrim.formattedStart} – ${activeNormalizedTrim.formattedEnd})...`
              : `Attaching video + audio (${(videoFile.size / (1024 * 1024)).toFixed(1)} MB) for spoken quote & lyric extraction...`
          );
          const rawVideoB64 = await fileToBase64(videoFile);
          videoBase64 = activeNormalizedTrim.enabled
            ? sliceVideoBase64ForTrimRange({
                videoBase64: rawVideoB64,
                startTime: activeNormalizedTrim.startTime,
                endTime: activeNormalizedTrim.endTime,
                totalDuration: taskDuration,
              }).clippedBase64
            : rawVideoB64;
          videoMimeType = videoFile.type || 'video/mp4';
        }

        // Step 3: Stream from 3-Mode Adaptive Backend Pipeline (POST /api/trace via SSE)
        recordGeminiApiAttempt();
        setSearchProgressPercent(28);
        setSearchStepText(
          options?.pivotClue
            ? `Pivoting search on forensic clue "${options.pivotClue}"...`
            : options?.forceTier2Escalation
              ? `Escalating to Tier 2 Deep Forensic Investigation...`
              : `Streaming Tier 1 Fast Pass (${conditionedFramesPayload.length} clustered frames → Gemini Search Grounding)...`
        );

        const traceResp = await fetch('/api/trace', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'text/event-stream',
          },
          body: JSON.stringify({
            mode: activeHybridMode,
            frames: conditionedFramesPayload,
            videoBase64,
            videoMimeType,
            videoFilename: taskFilename,
            videoDurationSeconds: taskDuration,
            trimRange: activeNormalizedTrim.enabled
              ? {
                  enabled: true,
                  startTime: activeNormalizedTrim.startTime,
                  endTime: activeNormalizedTrim.endTime,
                }
              : null,
            clientSerpApiKey: serpApiKey,
            enableYandex: enableYandexEngine,
            safeSearchOff: !globalSafeMode,
            pivotClue: options?.pivotClue,
            forceTier2Escalation: Boolean(options?.forceTier2Escalation),
          }),
        });

        if (traceResp.ok && traceResp.body) {
          const reader = traceResp.body.getReader();
          const decoder = new TextDecoder();
          let sseBuffer = '';

          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            sseBuffer += decoder.decode(value, { stream: true });

            const events = sseBuffer.split('\n\n');
            sseBuffer = events.pop() || '';

            for (const rawEvt of events) {
              const lines = rawEvt.split('\n');
              let eventType = 'message';
              let dataStr = '';
              for (const line of lines) {
                if (line.startsWith('event:')) {
                  eventType = line.slice(6).trim();
                } else if (line.startsWith('data:')) {
                  dataStr += line.slice(5).trim();
                }
              }
              if (!dataStr) continue;
              try {
                const payload = JSON.parse(dataStr);
                const resolvedType = payload.type || eventType;

                if (payload.telemetry) {
                  setStreamingTelemetry(payload.telemetry);
                }

                if (resolvedType === 'stage_update') {
                  const activeSt = payload.telemetry?.stages?.find(
                    (s: { id: string }) => s.id === payload.telemetry?.activeStage
                  );
                  if (activeSt?.detailText) {
                    setSearchStepText(activeSt.detailText);
                  }
                  if (payload.telemetry?.activeStage === 'thumbnail_verify') {
                    setSearchProgressPercent(58);
                  } else if (payload.telemetry?.activeStage === 'tier2_deep') {
                    setSearchProgressPercent(82);
                  }
                } else if (resolvedType === 'tier1_partial') {
                  setSearchProgressPercent(56);
                  if (payload.report) {
                    nextGeminiReport = payload.report;
                    setGeminiReport(payload.report);
                  }
                  if (Array.isArray(payload.matches) && payload.matches.length > 0) {
                    nextLensMatches = payload.matches;
                    setLensMatches(payload.matches);
                  }
                } else if (resolvedType === 'thumbnail_verified') {
                  setSearchProgressPercent(78);
                  if (payload.report) {
                    nextGeminiReport = payload.report;
                    setGeminiReport(payload.report);
                  }
                  if (Array.isArray(payload.matches) && payload.matches.length > 0) {
                    nextLensMatches = payload.matches;
                    setLensMatches(payload.matches);
                  }
                } else if (resolvedType === 'complete') {
                  setSearchProgressPercent(100);
                  if (payload.report) {
                    nextGeminiReport = payload.report;
                    setGeminiReport(payload.report);
                  }
                  if (Array.isArray(payload.matches)) {
                    nextLensMatches = payload.matches;
                    setLensMatches(payload.matches);
                  }
                } else if (resolvedType === 'error') {
                  if (payload.message || payload.error) {
                    setGeminiError(
                      sanitizeFrameTraceErrorMessage(payload.message || payload.error)
                    );
                  }
                }
              } catch {
                // ignore malformed SSE chunk
              }
            }
          }
        } else {
          // Fallback to /api/search/gemini if /api/trace returns a non-stream response
          const fallbackResp = await fetch('/api/search/gemini', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              frames: conditionedFramesPayload.map((f) => ({
                id: f.id,
                timestamp: f.timestamp,
                formattedTime: f.formattedTime,
                dataUrl: f.dataUrl,
              })),
              videoBase64,
              videoMimeType,
              videoFilename: taskFilename,
              searchMode: taskSearchMode,
              videoDurationSeconds: taskDuration,
              safeSearchOff: !globalSafeMode,
            }),
          });
          const fallbackData = await fallbackResp.json().catch(() => ({}));
          if (!fallbackResp.ok || fallbackData.error) {
            setGeminiError(
              sanitizeFrameTraceErrorMessage(
                fallbackData.error || `Video search returned status ${fallbackResp.status}`
              )
            );
          } else if (fallbackData.report) {
            nextGeminiReport = fallbackData.report;
            setGeminiReport(fallbackData.report);
            nextLensMatches = synthesizeVisualMatchesFromGeminiReport(
              fallbackData.report,
              taskFrames
            );
            setLensMatches(nextLensMatches);
          }
        }

        if (nextGeminiReport && taskAutoLabel) {
          const suggestions = suggestFrameAutoLabels({
            frames,
            geminiReport: nextGeminiReport,
          });
          const labelUpdates: Record<string, string> = {};
          for (const sug of suggestions) {
            labelUpdates[sug.frameId] = sug.suggestedLabel;
          }
          handleBulkUpdateFrameLabels(labelUpdates);
        }

        // Save completed trace to Tier 0 IndexedDB Local Fingerprint Index
        const reportToCache = nextGeminiReport || geminiReport || INITIAL_SAMPLE_REPORT;
        if (nextGeminiReport || nextLensMatches.length > 0) {
          saveTraceToLocalFingerprintIndex({
            videoFilename: taskFilename,
            frameHashes: conditionedFramesPayload.map((cf) => ({
              frameId: cf.id,
              formattedTime: cf.formattedTime,
              dHash64: cf.dHash64,
            })),
            geminiReport: reportToCache,
            lensMatches: nextLensMatches.length > 0 ? nextLensMatches : lensMatches,
          })
            .then(() =>
              lookupLocalFingerprintIndex(
                conditionedFramesPayload.map((cf) => cf.dHash64),
                10
              )
            )
            .then((updatedMatch) => {
              if (updatedMatch.hit) setLocalCacheMatch(updatedMatch);
            })
            .catch(() => {});
        }

        saveInvestigationToHistory(
          taskFilename,
          taskFrames.length,
          nextGeminiReport || geminiReport,
          nextLensMatches.length > 0 ? nextLensMatches : lensMatches,
          taskFrames,
          {
            mediaType: 'video',
            videoObjectUrl,
            previewImageUrl: taskFrames[0]?.dataUrl,
            videoDuration,
          }
        );
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : '';
        setGeminiError(sanitizeFrameTraceErrorMessage(msg));
      }

      // Pop the next pending request from the FIFO search task queue if any were added while running
      const [nextQueuedTask, ...remainingQueue] = searchTaskQueueRef.current;
      searchTaskQueueRef.current = remainingQueue;
      setSearchTaskQueue(remainingQueue);
      activeTask = nextQueuedTask;
    }

    setSearchProgressPercent(100);
    setSearchRemainingSeconds(0);
    isSearchingRef.current = false;
    setIsSearching(false);
    setSearchStepText('');
    setRetryState({
      isRetrying: false,
      attempt: 0,
      maxRetries: MAX_GEMINI_BACKOFF_RETRIES,
      delayMs: 0,
      nextRetryTimestampMs: null,
      lastErrorStatus: null,
      reason: null,
    });
  };

  const handleCopyMarkdownReport = async () => {
    const selectedCount = frames.filter((f) => f.selected).length;
    const md = buildMarkdownReport({
      videoFilename,
      frameCount: selectedCount,
      frames,
      geminiReport,
      lensMatches,
      searchMode,
      bookmarks,
    });
    try {
      await navigator.clipboard.writeText(md);
      setMarkdownCopied(true);
      setTimeout(() => setMarkdownCopied(false), 2500);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = md;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setMarkdownCopied(true);
      setTimeout(() => setMarkdownCopied(false), 2500);
    }
  };

  const handleExportPdfReport = () => {
    const selectedCount = frames.filter((f) => f.selected).length;
    exportInvestigationToPdf({
      videoFilename,
      frameCount: selectedCount,
      frames,
      geminiReport,
      lensMatches,
      bookmarks,
    });
  };

  const handleDownloadSessionJson = () => {
    const jsonString = buildSessionExportJson({
      videoFilename,
      videoSizeBytes,
      videoDurationSeconds: videoDuration,
      frames,
      geminiReport,
      lensMatches,
      history,
      retentionPolicy,
      bookmarks,
    });

    const blob = new Blob([jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const baseSlug =
      videoFilename
        .replace(/\.[^/.]+$/, '')
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .toLowerCase() || 'frametrace';

    const link = document.createElement('a');
    link.href = url;
    link.download = `${baseSlug}_session_backup.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setSessionSaved(true);
    setTimeout(() => setSessionSaved(false), 2400);
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const handleTogglePlayPause = () => {
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) {
      vid.play().catch(() => {
        // Fallback if browser autoplay/codec requires muted playback
        vid.muted = true;
        vid.play().catch(() => {});
      });
    } else {
      vid.pause();
    }
  };

  const hasLoadedVideo = Boolean(videoObjectUrl || videoFile || frames.length > 0 || videoFilename);
  const hasActiveResults = Boolean(
    geminiReport ||
      lensMatches.length > 0 ||
      geminiError ||
      lensError ||
      isSearching ||
      streamingTelemetry ||
      localCacheMatch ||
      searchTaskQueue.length > 0
  );
  const showSearchResultsSection = hasLoadedVideo || hasActiveResults;
  const selectedFramesCount = frames.filter((f) => f.selected).length;
  const isClipUnder15MB = videoSizeBytes <= 15 * 1024 * 1024;

  const handleExportVideoMetadata = (format: MetadataExportFormat = metadataExportFormat) => {
    setMetadataExportFormat(format);
    const payloadParams = {
      videoFilename,
      videoSizeBytes,
      videoDurationSeconds: videoDuration,
      loadedVideoMetadata,
      frames,
      bookmarks,
    };
    const content =
      format === 'csv'
        ? buildForensicMetadataCsv(payloadParams)
        : buildForensicMetadataJson(payloadParams);
    const mimeType =
      format === 'csv' ? 'text/csv;charset=utf-8;' : 'application/json;charset=utf-8;';
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const baseSlug =
      videoFilename
        .replace(/\.[^/.]+$/, '')
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .toLowerCase() || 'frametrace';

    const link = document.createElement('a');
    link.href = url;
    link.download = `${baseSlug}_forensic_metadata.${format}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    setMetadataExportNotice(`Exported ${format.toUpperCase()} (${frames.length} frames)`);
    window.setTimeout(() => {
      setMetadataExportNotice(null);
    }, 2600);
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  // Global Studio Keyboard Shortcuts:
  // - 'Space': Play/Pause the video
  // - 'C': Capture the current frame
  // - 'M': Toggle Filmstrip Compare Mode (A/B Diff Slider)
  // - 'B': Bookmark current timestamp
  // - '?': Toggle Keyboard Shortcuts Help Modal
  // - 'Enter': Execute the Search Pipeline when focus is in the main workspace
  const latestShortcutActionsRef = useRef({
    captureCurrentFrame: handleCaptureCurrentFrame,
    bookmarkCurrentTimestamp: handleBookmarkCurrentTimestamp,
    runSearchPipeline: handleRunSearchPipeline,
    isSearching,
    selectedFramesCount,
    studioWorkstationMode,
    isModalOpen: Boolean(croppingFrame) || isSettingsOpen || isShortcutsModalOpen,
  });
  latestShortcutActionsRef.current = {
    captureCurrentFrame: handleCaptureCurrentFrame,
    bookmarkCurrentTimestamp: handleBookmarkCurrentTimestamp,
    runSearchPipeline: handleRunSearchPipeline,
    isSearching,
    selectedFramesCount,
    studioWorkstationMode,
    isModalOpen: Boolean(croppingFrame) || isSettingsOpen || isShortcutsModalOpen,
  };

  useEffect(() => {
    const showShortcutFeedback = (label: string) => {
      setLastShortcutTriggered(label);
      if (shortcutTimeoutRef.current) {
        window.clearTimeout(shortcutTimeoutRef.current);
      }
      shortcutTimeoutRef.current = window.setTimeout(() => {
        setLastShortcutTriggered(null);
      }, 2200);
    };

    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;

      const target = e.target as HTMLElement | null;
      const tagName = target?.tagName?.toUpperCase() || '';
      const isTextInput =
        tagName === 'INPUT' ||
        tagName === 'TEXTAREA' ||
        tagName === 'SELECT' ||
        Boolean(target?.isContentEditable);

      if (isTextInput) return;

      // '?' -> Toggle Keyboard Shortcuts Help Modal
      if (e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setIsShortcutsModalOpen((prev) => !prev);
        showShortcutFeedback('? · Keyboard Shortcuts Guide');
        return;
      }

      if (latestShortcutActionsRef.current.isModalOpen) return;
      // Ignore if full-screen Compare Modal dialog is open
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      if (latestShortcutActionsRef.current.studioWorkstationMode === 'songs') return;
      if (latestShortcutActionsRef.current.studioWorkstationMode === 'google') return;
      if (latestShortcutActionsRef.current.studioWorkstationMode === 'codebase') return;

      const isInteractiveControl =
        tagName === 'BUTTON' ||
        tagName === 'A' ||
        tagName === 'SUMMARY' ||
        tagName === 'VIDEO';

      // 'Space' -> Play / Pause the video
      if ((e.code === 'Space' || e.key === ' ') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (isInteractiveControl) return;
        const vid = videoRef.current;
        if (vid) {
          e.preventDefault();
          if (vid.paused) {
            vid.play().catch(() => {});
            showShortcutFeedback('Space · Playing');
          } else {
            vid.pause();
            showShortcutFeedback('Space · Paused');
          }
        }
        return;
      }

      // 'Z' (Press and Hold) -> Activate Real-Time Magnifying Glass on Source Monitor Video Player
      if (
        (e.key === 'z' || e.key === 'Z') &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey
      ) {
        setIsMagnifierKeyHeld(true);
        if (!e.repeat) {
          showShortcutFeedback('Hold Z · Magnifying Glass Active (2.5×)');
        }
        return;
      }

      // 'C' -> Capture Current Frame
      if (
        (e.key === 'c' || e.key === 'C') &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey
      ) {
        e.preventDefault();
        latestShortcutActionsRef.current.captureCurrentFrame();
        showShortcutFeedback('C · Captured Frame');
        return;
      }

      // 'M' -> Toggle Compare Mode (A/B Diff Slider)
      if (
        (e.key === 'm' || e.key === 'M') &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey
      ) {
        e.preventDefault();
        setIsCompareMode((prev) => {
          const next = !prev;
          showShortcutFeedback(
            next ? 'M · Compare Mode Enabled' : 'M · Compare Mode Closed'
          );
          return next;
        });
        return;
      }

      // 'B' -> Bookmark Current Timestamp
      if (
        (e.key === 'b' || e.key === 'B') &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey
      ) {
        e.preventDefault();
        latestShortcutActionsRef.current.bookmarkCurrentTimestamp();
        showShortcutFeedback('B · Bookmarked Timestamp');
        return;
      }

      // 'Enter' -> Execute Search Pipeline when focus is in the main workspace
      if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (isInteractiveControl) return;
        const activeEl = document.activeElement;
        const mainEl = mainWorkspaceRef.current;
        const isFocusInMainWorkspace =
          !activeEl ||
          activeEl === document.body ||
          activeEl === document.documentElement ||
          (mainEl ? mainEl.contains(activeEl) : false);

        if (
          isFocusInMainWorkspace &&
          latestShortcutActionsRef.current.selectedFramesCount > 0
        ) {
          e.preventDefault();
          showShortcutFeedback(
            latestShortcutActionsRef.current.isSearching
              ? 'Enter · Queued Search Request'
              : 'Enter · Running Search Pipeline'
          );
          latestShortcutActionsRef.current.runSearchPipeline();
        }
      }
    };

    const handleGlobalKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'z' || e.key === 'Z') {
        setIsMagnifierKeyHeld(false);
      }
    };

    const handleWindowBlur = () => {
      setIsMagnifierKeyHeld(false);
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    window.addEventListener('keyup', handleGlobalKeyUp);
    window.addEventListener('blur', handleWindowBlur);
    return () => {
      window.removeEventListener('keydown', handleGlobalKeyDown);
      window.removeEventListener('keyup', handleGlobalKeyUp);
      window.removeEventListener('blur', handleWindowBlur);
      if (shortcutTimeoutRef.current) {
        window.clearTimeout(shortcutTimeoutRef.current);
      }
    };
  }, []);

  const nearestKeyframeResult = findNearestKeyframeForScrubber({
    targetTimestamp: currentPlayerTime,
    frames,
    snapEnabled: isSnapToNearestKeyframe,
  });

  const activeHighlightedFrameId =
    highlightedKeyframeId && frames.some((f) => f.id === highlightedKeyframeId)
      ? highlightedKeyframeId
      : nearestKeyframeResult.nearestFrame?.id || null;

  const activeFrameForResolution =
    (activeHighlightedFrameId
      ? frames.find((f) => f.id === activeHighlightedFrameId) || null
      : null) || nearestKeyframeResult.nearestFrame;

  const activeFrameIndexForResolution = activeFrameForResolution
    ? frames.findIndex((f) => f.id === activeFrameForResolution.id)
    : 0;

  const sourceMonitorResolution = formatSourceMonitorResolutionDisplay({
    mode: resolutionDisplayMode,
    loadedVideoMetadata,
    activeFrame: activeFrameForResolution,
    activeFrameIndex: activeFrameIndexForResolution,
    showDevTelemetry: isDevUnlocked && showDevTelemetry,
  });

  const handleSeekToNearestKeyframe = () => {
    const snap = findNearestKeyframeForScrubber({
      targetTimestamp: currentPlayerTime,
      frames,
      snapEnabled: true,
    });
    if (snap.nearestFrame) {
      setCurrentPlayerTime(snap.snappedTimestamp);
      if (videoRef.current) {
        videoRef.current.currentTime = snap.snappedTimestamp;
      }
      setHighlightedKeyframeId(snap.nearestFrame.id);
    }
  };

  const isMagnifierActive = isMagnifierKeyHeld || isMagnifierPinned;
  const videoPlayerAnomalyOverlay = computeVideoPlayerAnomalyOverlayState({
    frames,
    currentPlayerTime,
    videoDuration,
    geminiReport,
    lensMatches,
    confidenceThreshold: anomalyConfidenceThreshold,
  });

  const handleJumpToTimestamp = (targetTs: number, frameId?: string) => {
    const clamped = Math.max(0, Math.min(videoDuration, targetTs));
    setCurrentPlayerTime(clamped);
    if (videoRef.current) {
      videoRef.current.currentTime = clamped;
    }
    if (frameId) {
      setHighlightedKeyframeId(frameId);
    } else {
      const snap = findNearestKeyframeForScrubber({
        targetTimestamp: clamped,
        frames,
        snapEnabled: true,
      });
      if (snap.nearestFrame) {
        setHighlightedKeyframeId(snap.nearestFrame.id);
      }
    }
  };

  const isCompactMagnifierViewport =
    magnifierPointer.viewportWidth < 500 ||
    (typeof window !== 'undefined' && window.innerWidth < 640);
  const activeMonitorLensSize = isCompactMagnifierViewport ? 116 : 184;

  const magnifierTransform = computeMagnifierLensTransform({
    normX: magnifierPointer.normX,
    normY: magnifierPointer.normY,
    viewportWidth: magnifierPointer.viewportWidth,
    viewportHeight: magnifierPointer.viewportHeight,
    lensSize: activeMonitorLensSize,
    zoomFactor: magnifierZoomFactor,
  });

  const magnifierBackdropImageUrl =
    activeFrameForResolution?.dataUrl ||
    (videoObjectUrl === DEFAULT_SAMPLE_VIDEO_URL
      ? getSamplePosterForTime(currentPlayerTime)
      : frames[0]?.dataUrl || '');

  // Zero-lag 60fps canvas renderer for the Source Monitor magnifying glass using cached HTMLImageElements
  const renderMagnifierFrameImmediate = React.useCallback(
    (pointerOverride?: {
      normX: number;
      normY: number;
      viewportWidth: number;
      viewportHeight: number;
    }, sampleHex = false) => {
      const canvas = magnifierCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const ptr = pointerOverride || magnifierPointerRef.current;
      const isCompactPtr =
        ptr.viewportWidth < 500 ||
        (typeof window !== 'undefined' && window.innerWidth < 640);
      const transform = computeMagnifierLensTransform({
        normX: ptr.normX,
        normY: ptr.normY,
        viewportWidth: ptr.viewportWidth,
        viewportHeight: ptr.viewportHeight,
        lensSize: isCompactPtr ? 116 : 184,
        zoomFactor: magnifierZoomFactor,
      });

      // Update floating lens DOM element position directly at 60fps without waiting for React re-render
      const lensEl = magnifierLensContainerRef.current;
      if (lensEl) {
        lensEl.style.left = `${transform.lensLeftPx}px`;
        lensEl.style.top = `${transform.lensTopPx}px`;
        lensEl.style.backgroundPosition = `${transform.bgPosXPercent}% ${transform.bgPosYPercent}%`;
      }
      const coordsEl = magnifierCoordsTextRef.current;
      if (coordsEl) {
        coordsEl.textContent = `X:${Math.round(transform.bgPosXPercent)}% Y:${Math.round(
          transform.bgPosYPercent
        )}%`;
      }

      const drawSourceWithObjectContain = (
        source: CanvasImageSource,
        srcW: number,
        srcH: number
      ) => {
        const vpW = Math.max(1, ptr.viewportWidth);
        const vpH = Math.max(1, ptr.viewportHeight);
        const srcAspect = srcW / Math.max(1, srcH);
        const vpAspect = vpW / vpH;
        let renderW = vpW;
        let renderH = vpH;
        let offsetX = 0;
        let offsetY = 0;

        if (srcAspect > vpAspect) {
          renderW = vpW;
          renderH = vpW / srcAspect;
          offsetY = (vpH - renderH) / 2;
        } else {
          renderH = vpH;
          renderW = vpH * srcAspect;
          offsetX = (vpW - renderW) / 2;
        }

        const cursorVpX = transform.clampedNormX * vpW;
        const cursorVpY = transform.clampedNormY * vpH;
        const normX = Math.max(0, Math.min(1, (cursorVpX - offsetX) / Math.max(1, renderW)));
        const normY = Math.max(0, Math.min(1, (cursorVpY - offsetY) / Math.max(1, renderH)));

        const zoom = transform.zoomFactor;
        const lensPx = transform.lensSizePx;
        const scaleX = srcW / Math.max(1, renderW);
        const scaleY = srcH / Math.max(1, renderH);
        const sampleW = Math.max(12, (lensPx / zoom) * scaleX);
        const sampleH = Math.max(12, (lensPx / zoom) * scaleY);
        const centerX = normX * srcW;
        const centerY = normY * srcH;
        const sx = Math.max(0, Math.min(srcW - sampleW, centerX - sampleW / 2));
        const sy = Math.max(0, Math.min(srcH - sampleH, centerY - sampleH / 2));

        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = '#0E0D0C';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.imageSmoothingEnabled = !isMagnifierPixelated;
        ctx.imageSmoothingQuality = isMagnifierPixelated ? 'low' : 'high';
        ctx.drawImage(source, sx, sy, sampleW, sampleH, 0, 0, canvas.width, canvas.height);

        if (isMagnifierPixelated && zoom >= 4) {
          const gridStep = Math.max(6, Math.round(canvas.width / Math.max(8, sampleW)));
          if (gridStep >= 6) {
            ctx.strokeStyle = 'rgba(255,255,255,0.08)';
            ctx.lineWidth = 0.5;
            ctx.beginPath();
            for (let gx = gridStep; gx < canvas.width; gx += gridStep) {
              ctx.moveTo(gx, 0);
              ctx.lineTo(gx, canvas.height);
            }
            for (let gy = gridStep; gy < canvas.height; gy += gridStep) {
              ctx.moveTo(0, gy);
              ctx.lineTo(canvas.width, gy);
            }
            ctx.stroke();
          }
        }

        if (sampleHex) {
          try {
            const midX = Math.floor(canvas.width / 2);
            const midY = Math.floor(canvas.height / 2);
            const pixel = ctx.getImageData(midX, midY, 1, 1).data;
            const toHex = (n: number) => n.toString(16).padStart(2, '0').toUpperCase();
            setMagnifierSampledHex(`#${toHex(pixel[0])}${toHex(pixel[1])}${toHex(pixel[2])}`);
          } catch {
            // ignore cross-origin read errors
          }
        }
      };

      const vid = videoRef.current;
      if (vid && vid.readyState >= 2 && vid.videoWidth > 0 && vid.videoHeight > 0) {
        try {
          drawSourceWithObjectContain(vid, vid.videoWidth, vid.videoHeight);
          return;
        } catch {
          // Fallback to cached poster image below
        }
      }

      if (magnifierBackdropImageUrl) {
        let cachedImg = magnifierImageCacheRef.current.get(magnifierBackdropImageUrl);
        if (!cachedImg) {
          cachedImg = new Image();
          cachedImg.crossOrigin = 'anonymous';
          const imgRef = cachedImg;
          magnifierImageCacheRef.current.set(magnifierBackdropImageUrl, imgRef);
          imgRef.onload = () => {
            if (imgRef.naturalWidth > 0 && imgRef.naturalHeight > 0) {
              try {
                drawSourceWithObjectContain(imgRef, imgRef.naturalWidth, imgRef.naturalHeight);
              } catch {
                // ignore
              }
            }
          };
          imgRef.src = magnifierBackdropImageUrl;
        } else if (cachedImg.complete && cachedImg.naturalWidth > 0) {
          try {
            drawSourceWithObjectContain(cachedImg, cachedImg.naturalWidth, cachedImg.naturalHeight);
          } catch {
            // ignore
          }
        }
      }
    },
    [isMagnifierPixelated, magnifierBackdropImageUrl, magnifierZoomFactor]
  );

  useEffect(() => {
    if (!isMagnifierActive) return;
    let rafId: number | null = null;

    const tick = () => {
      renderMagnifierFrameImmediate(undefined, true);
      if (isVideoPlaying) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    tick();
    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [
    isMagnifierActive,
    isVideoPlaying,
    currentPlayerTime,
    renderMagnifierFrameImmediate,
  ]);

  const videoAutoTags = React.useMemo(
    () => computeVideoContentAutoTags({ geminiReport, videoFilename }),
    [geminiReport, videoFilename]
  );

  const searchStepInfo = React.useMemo(
    () =>
      computeSearchProgressStepInfo({
        progressPercent: searchProgressPercent,
        searchStepText,
        isImageSearch: false,
      }),
    [searchProgressPercent, searchStepText]
  );

  return (
    <div className="min-h-screen max-w-full overflow-x-hidden bg-[#1A1917] text-[#ECEAE4] flex flex-col">
      {/* Professional Startup Screen Tailored to FrameTrace Forensics Engine */}
      <StartupSplashScreen
        isVisible={showStartupScreen}
        onDismiss={() => setShowStartupScreen(false)}
      />

      {/* Top Bar Contract: 3 Zones separated by responsive gap */}
      <header className="h-14 px-3 sm:px-6 border-b border-[#2A2824] bg-[#141311] flex items-center justify-between gap-2 sm:gap-8 shrink-0">
        {/* Zone 1: Brand Emblem + Single text element wordmark (2s Long-Press Easter Egg unlocks Developer & Pro Studio) */}
        <div className="flex items-center gap-2 shrink-0">
          <a
            href="#workspace"
            data-testid="topbar-brand-logo-trigger"
            onMouseDown={startLogoLongPress}
            onMouseUp={cancelLogoLongPress}
            onMouseLeave={cancelLogoLongPress}
            onTouchStart={startLogoLongPress}
            onTouchEnd={cancelLogoLongPress}
            onTouchCancel={cancelLogoLongPress}
            onClick={(e) => {
              if (logoHoldTriggeredRef.current) {
                e.preventDefault();
                logoHoldTriggeredRef.current = false;
                return;
              }
              if (e.shiftKey) {
                e.preventDefault();
                setShowStartupScreen(true);
              }
            }}
            title="FrameTrace — Reverse Video Search & Keyframe Forensics"
            className={`inline-flex items-center gap-2 text-base sm:text-lg font-serif-editorial font-semibold tracking-tight text-[#ECEAE4] whitespace-nowrap shrink-0 group select-none rounded-md transition-all duration-200 ${
              isHoldingLogo
                ? 'px-2 py-1 -mx-2 -my-1 bg-[#D4A853]/15 ring-1 ring-[#D4A853]/75 shadow-[0_0_20px_rgba(212,168,83,0.45)] animate-pulse text-[#F5D68B]'
                : ''
            }`}
          >
            <BrandLogoMark
              size={20}
              spin={isSearching}
            />
            <span>FrameTrace</span>
          </a>

          {(isSongsUnlocked || isDevUnlocked) && (
            <button
              type="button"
              onClick={handleLockStudio}
              data-testid="topbar-lock-studio-btn"
              title="Unlocked Access Active — Click to Lock"
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#D4A853]/15 hover:bg-rose-500/15 border border-[#D4A853]/50 hover:border-rose-400/60 text-[10px] font-mono text-[#D4A853] hover:text-rose-300 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
            >
              <Unlock className="w-3 h-3" />
              <span>Lock</span>
            </button>
          )}
        </div>

        {/* Zone 2: Concise single-line text navigation links */}
        <nav
          aria-label="Primary Workspace Navigation"
          className="hidden lg:flex items-center gap-4 xl:gap-6 text-xs font-medium text-[#A6A29A]"
        >
          <a
            href="#workspace"
            onClick={() => setStudioWorkstationMode('video')}
            className="hover:text-[#ECEAE4] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Video Monitor
          </a>
          <a
            href="#filmstrip"
            onClick={() => setStudioWorkstationMode('video')}
            className="hover:text-[#ECEAE4] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Keyframes ({frames.length})
          </a>
          <a
            href="#reverse-image-search"
            onClick={() => setStudioWorkstationMode('image')}
            className="hover:text-[#ECEAE4] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Image Search
          </a>
          <a
            href="#results-dashboard"
            onClick={() => {
              if (studioWorkstationMode === 'songs') setStudioWorkstationMode('video');
            }}
            className="hover:text-[#ECEAE4] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Search Results
          </a>
          {isSongsUnlocked && (
            <button
              type="button"
              onClick={() => setStudioWorkstationMode('songs')}
              data-testid="topbar-nav-songs-btn"
              className={`inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                studioWorkstationMode === 'songs'
                  ? 'text-[#1DB954] font-semibold underline underline-offset-4'
                  : 'text-[#A6A29A] hover:text-[#1ed760]'
              }`}
            >
              <span>🎵 Songs</span>
            </button>
          )}
        </nav>

        {/* Zone 3: Mobile History Trigger, DevTools Toggle (when unlocked), Studio Settings, Save Session JSON & Primary Search Action */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setIsSidebarCollapsed((prev) => !prev)}
            data-testid="topbar-mobile-history-btn"
            aria-label="Toggle Past Traces History Drawer"
            className="md:hidden inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-[#A6A29A] hover:text-[#ECEAE4] bg-[#22211E] hover:bg-[#2C2A26] border border-[#312F2B] rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Clock className="w-3.5 h-3.5 text-[#D97757]" />
            <span className="text-[11px] font-mono">{history.length}</span>
          </button>

          {isDevUnlocked && (
            <>
              <button
                type="button"
                onClick={() => {
                  setSettingsInitialTab('devtools');
                  setIsSettingsOpen(true);
                }}
                data-testid="topbar-devtools-btn"
                aria-label="Open DevTools"
                title="Open Studio DevTools"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-emerald-300 hover:text-emerald-200 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/45 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>🔓 DevTools</span>
              </button>
              <button
                type="button"
                onClick={handleLockStudio}
                data-testid="topbar-right-lock-btn"
                aria-label="Lock Developer Tools"
                title="Lock Developer Tools"
                className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-[#A6A29A] hover:text-rose-300 bg-[#22211E] hover:bg-rose-500/15 border border-[#312F2B] hover:border-rose-400/50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>🔒 Lock</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => {
              setSettingsInitialTab('general');
              setIsSettingsOpen(true);
            }}
            data-testid="topbar-studio-settings-btn"
            aria-label="Open Studio Settings"
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium text-[#ECEAE4] hover:text-white bg-[#22211E] hover:bg-[#2C2A26] border border-[#312F2B] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5 text-[#D97757]" />
            <span className="hidden sm:inline">Studio Settings</span>
          </button>

          <button
            type="button"
            onClick={handleExportPdfReport}
            data-testid="topbar-export-forensic-report-btn"
            aria-label="Export Forensic Report as a structured multi-page PDF containing Gemini analysis, bookmarks, and zoom snapshots"
            title="Export Forensic Report (Multi-page PDF with Gemini analysis, bookmarks & zoom snapshots)"
            className="inline-flex items-center gap-1.5 px-2 sm:px-3 py-1.5 text-xs font-medium text-[#ECEAE4] hover:text-white bg-[#22211E] hover:bg-[#2C2A26] border border-[#312F2B] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#D97757]" />
            <span className="hidden lg:inline">Export Forensic Report</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadSessionJson}
            data-testid="topbar-save-session-btn"
            aria-label="Save Session and export forensic analysis as JSON"
            className="inline-flex items-center gap-1.5 px-2 sm:px-3 py-1.5 text-xs font-medium text-[#ECEAE4] hover:text-white bg-[#22211E] hover:bg-[#2C2A26] border border-[#312F2B] rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            {sessionSaved ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span className="hidden sm:inline">Session Saved</span>
              </>
            ) : (
              <>
                <FileJson className="w-3.5 h-3.5 text-[#D97757]" />
                <span className="hidden sm:inline">Save Session</span>
              </>
            )}
          </button>

          {/* Compact Auto | Fast | Deep Segmented Mode Selector next to Topbar Trace Button */}
          <div
            role="group"
            aria-label="Hybrid search mode selector"
            data-testid="topbar-hybrid-mode-selector"
            className="hidden md:inline-flex items-center gap-0.5 p-0.5 rounded-md bg-[#22211E] border border-[#312F2B]"
          >
            {(
              [
                { id: 'auto', label: 'Auto', title: 'Auto: Fast pass + auto-escalate if confidence < 80%' },
                { id: 'fast', label: 'Fast', title: 'Fast: Tier 1 only (lowest quota)' },
                { id: 'deep', label: 'Deep', title: 'Deep: Full multi-engine investigation immediately' },
              ] as const
            ).map((m) => {
              const active = hybridSearchMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  title={m.title}
                  data-testid={`topbar-hybrid-mode-${m.id}-btn`}
                  onClick={() => handleChangeHybridSearchMode(m.id)}
                  className={`px-2 py-1 rounded-xs text-[11px] font-mono transition-colors cursor-pointer whitespace-nowrap ${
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
        </div>
      </header>

      {/* Mobile Quick-Jump Workspace Navigation Bar */}
      <nav
        aria-label="Mobile Section Quick Jump"
        className="md:hidden px-2.5 py-1.5 bg-[#141311] border-b border-[#2A2824] flex flex-wrap items-center justify-between gap-1.5 text-[11px] font-medium text-[#A6A29A] shrink-0"
      >
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2.5">
          <a
            href="#workspace"
            onClick={() => setStudioWorkstationMode('video')}
            className="hover:text-[#ECEAE4] whitespace-nowrap"
          >
            Monitor
          </a>
          <span aria-hidden="true" className="text-[#3E3B36]">·</span>
          <a
            href="#filmstrip"
            onClick={() => setStudioWorkstationMode('video')}
            className="hover:text-[#ECEAE4] whitespace-nowrap"
          >
            Keyframes ({frames.length})
          </a>
          <span aria-hidden="true" className="text-[#3E3B36]">·</span>
          <a
            href="#reverse-image-search"
            onClick={() => setStudioWorkstationMode('image')}
            className="hover:text-[#ECEAE4] whitespace-nowrap"
          >
            Images
          </a>
          <span aria-hidden="true" className="text-[#3E3B36]">·</span>
          <a
            href="#results-dashboard"
            onClick={() => {
              if (studioWorkstationMode === 'songs') setStudioWorkstationMode('video');
            }}
            className="hover:text-[#ECEAE4] whitespace-nowrap"
          >
            Report
          </a>
        </div>
        <button
          type="button"
          onClick={() => setShowStartupScreen(true)}
          data-testid="mobile-show-splash-btn"
          className="inline-flex items-center gap-1 text-[10px] font-mono text-[#D97757] hover:text-[#E28769] whitespace-nowrap shrink-0"
        >
          <BrandLogoMark size={12} />
          <span>Info</span>
        </button>
      </nav>

      {/* Main Claude-Style AI Workspace with Left History Rail */}
      <div className="flex-1 flex min-h-0 min-w-0 max-w-full">
        <HistorySidebar
          history={history}
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={() => setIsSidebarCollapsed((prev) => !prev)}
          onSelectHistoryItem={handleSelectHistoryItem}
          onDeleteHistoryItem={(idToDelete) => {
            void deleteHdFileScanSnapshot(idToDelete);
            setHistory((prev) => {
              const next = prev.filter((item) => item.id !== idToDelete);
              if (activeHistoryId === idToDelete) {
                setActiveHistoryId(next[0]?.id || null);
              }
              try {
                localStorage.setItem(LOCAL_STORAGE_HISTORY_KEY, JSON.stringify(next));
              } catch {
                // ignore storage errors
              }
              return next;
            });
          }}
          onClearHistory={() => {
            void clearAllHdFileScanSnapshots();
            setHistory([]);
            setActiveHistoryId(null);
            setRestoredHistoryNotice(null);
            try {
              localStorage.setItem(LOCAL_STORAGE_HISTORY_KEY, JSON.stringify([]));
            } catch {
              // ignore
            }
          }}
          onDownloadSessionJson={handleDownloadSessionJson}
          activeHistoryId={activeHistoryId}
          retentionPolicy={retentionPolicy}
        />

        {/* Central Investigation Viewport */}
        <main
          ref={mainWorkspaceRef}
          tabIndex={-1}
          data-testid="main-workspace"
          className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden px-3 sm:px-6 lg:px-8 py-3.5 sm:py-7 space-y-4 sm:space-y-6 max-w-[1220px] mx-auto w-full focus:outline-none"
        >
          {/* Read-Only Shared Forensic Trace Banner when viewing a shared URL */}
          {isReadOnlySharedView && (
            <div
              data-testid="readonly-trace-banner"
              className="px-4 py-3 rounded-lg bg-emerald-950/35 border border-emerald-500/40 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2.5 text-xs">
                <Lock className="w-4 h-4 text-emerald-400 shrink-0" />
                <div>
                  <span className="font-semibold text-emerald-200">
                    Read-Only Shared Forensic Trace
                  </span>
                  <span className="text-[#A6A29A] ml-2">
                    Viewing shared findings for <strong className="text-[#ECEAE4] font-mono">{videoFilename}</strong>
                    {sharedTraceTimestamp
                      ? ` · Snapshot ${new Date(sharedTraceTimestamp).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}`
                      : ''}
                  </span>
                </div>
              </div>

              <button
                type="button"
                data-testid="exit-readonly-btn"
                onClick={() => {
                  setIsReadOnlySharedView(false);
                  try {
                    const u = new URL(window.location.href);
                    u.searchParams.delete('trace');
                    u.searchParams.delete('readonly');
                    window.history.replaceState(null, '', u.pathname + u.search);
                  } catch {
                    // ignore
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#ECEAE4] bg-[#22211E] hover:bg-[#2C2A26] border border-[#312F2B] rounded-md transition-colors whitespace-nowrap"
              >
                <Unlock className="w-3.5 h-3.5 text-[#D97757]" />
                <span>Unlock Studio &amp; Edit</span>
              </button>
            </div>
          )}

           {/* Editorial Workspace Header, 3-Step Quick Guide & Modality Switcher */}
          <div className="space-y-4 pb-4 border-b border-[#2A2824]">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <BrandLogoMark size={15} />
                  <p className="text-[11px] sm:text-xs font-mono uppercase tracking-wider text-[#D97757] font-semibold">
                    {studioWorkstationMode === 'describe'
                      ? 'Search Engine'
                      : studioWorkstationMode === 'image'
                        ? 'Reverse Image Search Engine'
                        : studioWorkstationMode === 'google'
                          ? 'FrameTrace Search'
                          : studioWorkstationMode === 'filetools'
                            ? 'Local File & Media Tools'
                            : studioWorkstationMode === 'codebase'
                              ? 'Developer Source Architecture & Telemetry'
                              : 'Reverse Video & Image Search Engine'}
                  </p>
                </div>
                <h1 className="text-xl sm:text-3xl font-serif-editorial font-semibold text-[#ECEAE4] tracking-tight">
                  {studioWorkstationMode === 'describe'
                    ? 'Search Engine'
                    : studioWorkstationMode === 'image'
                      ? 'Find the Original Source of Any Image'
                      : studioWorkstationMode === 'google'
                        ? 'FrameTrace Search'
                        : studioWorkstationMode === 'filetools'
                          ? 'Local File & Media Tools'
                          : studioWorkstationMode === 'codebase'
                            ? 'Source Diagnostics & Codebase Dossier'
                            : 'Find the Original Source of Any Video Clip'}
                </h1>
                <p className="text-xs sm:text-sm text-[#A6A29A] max-w-2xl leading-relaxed">
                  {studioWorkstationMode === 'describe'
                    ? 'Describe what you are looking for in plain words — visual traits, clothing, objects, setting, quotes, or year — and get ranked matches and verified web links.'
                    : studioWorkstationMode === 'image'
                      ? 'Upload, paste, or crop any still image or screenshot to identify its original source, creator, and matching appearances across the web.'
                      : studioWorkstationMode === 'google'
                        ? 'FrameTrace Search — Powered by FrameTrace Engine with All, Images, Videos, and News tabs plus a live Google companion window.'
                        : studioWorkstationMode === 'filetools'
                          ? 'Batch-convert local images cleanly and detect visual duplicates across folders with safe Recycle Bin cleanup.'
                          : studioWorkstationMode === 'codebase'
                            ? 'Live source architecture introspection, subsystem telemetry, and exportable 7-section executive engineering dossier.'
                            : 'Upload a video or inspect extracted keyframes to identify the movie, show, creator, spoken quotes, and exact matching links across YouTube, TikTok, Reddit, and the web.'}
                </p>
              </div>
              <div className="flex flex-col items-start sm:items-end gap-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  {(studioWorkstationMode === 'video' || studioWorkstationMode === 'dual') && hasLoadedVideo && (
                    <div
                      data-testid="active-clip-status-pill"
                      className="px-2.5 py-1 rounded-md bg-[#22211E] border border-[#312F2B] text-xs font-mono text-[#A6A29A] inline-flex flex-wrap items-center gap-1.5"
                    >
                      <span>
                        Active Clip: <span className="text-[#ECEAE4] font-semibold">{videoFilename}</span> ·{' '}
                        {(videoSizeBytes / (1024 * 1024)).toFixed(1)} MB
                      </span>
                      <span
                        title={videoAutoTags.rationale}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#D97757]/15 border border-[#D97757]/45 text-[10px] font-mono font-semibold text-[#D97757]"
                      >
                        <Tag className="w-2.5 h-2.5 shrink-0" />
                        <span>{videoAutoTags.primaryCategory}</span>
                      </span>
                    </div>
                  )}
                  <button
                    type="button"
                    data-testid="autosave-status-indicator"
                    onClick={() => {
                      setSettingsInitialTab('general');
                      setIsSettingsOpen(true);
                    }}
                    title="Click to configure periodic session auto-save in Studio Settings"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#141311] hover:bg-[#22211E] border border-[#2A2824] text-[11px] font-mono text-[#A6A29A] transition-colors cursor-pointer"
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        isAutoSaveEnabled && retentionPolicy !== 'clear_on_close'
                          ? 'bg-emerald-400'
                          : 'bg-[#7E7A72]'
                      }`}
                    />
                    <span>
                      {isAutoSaveEnabled && retentionPolicy !== 'clear_on_close'
                        ? lastAutoSavedAt
                          ? `Saved ${new Date(lastAutoSavedAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}`
                          : 'Auto-save ON'
                        : 'Auto-save OFF'}
                    </span>
                  </button>
                  {lastShortcutTriggered && (
                    <span
                      data-testid="shortcut-feedback-badge"
                      className="px-2 py-0.5 rounded bg-[#D97757]/15 border border-[#D97757]/40 text-[11px] font-mono text-[#D97757] font-semibold"
                    >
                      {lastShortcutTriggered}
                    </span>
                  )}
                </div>
                {showDevTelemetry && (
                  <div
                    data-testid="studio-keyboard-shortcuts"
                    className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-[#A6A29A]"
                  >
                    <span className="inline-flex items-center gap-1">
                      <kbd className="px-1.5 py-0.5 rounded bg-[#141311] border border-[#312F2B] text-[#ECEAE4]">
                        Space
                      </kbd>
                      <span>Play/Pause</span>
                    </span>
                    <span aria-hidden="true" className="text-[#3E3B36]">
                      ·
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <kbd className="px-1.5 py-0.5 rounded bg-[#141311] border border-[#312F2B] text-[#ECEAE4]">
                        C
                      </kbd>
                      <span>Capture Frame</span>
                    </span>
                    <span aria-hidden="true" className="text-[#3E3B36]">
                      ·
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <kbd className="px-1.5 py-0.5 rounded bg-[#141311] border border-[#312F2B] text-[#ECEAE4]">
                        Enter
                      </kbd>
                      <span>Run Search</span>
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* 3-Step Visual Workflow Strip: Only rendered in Reverse Video Search mode */}
            {(studioWorkstationMode === 'video' || studioWorkstationMode === 'dual') && (
              <div
                data-testid="reverse-video-quick-guide"
                className="grid grid-cols-1 md:grid-cols-3 gap-2.5 p-3 rounded-lg bg-[#22211E]/90 border border-[#312F2B]"
              >
                <a
                  href="#workspace"
                  className="flex items-start gap-3 p-2.5 rounded-md bg-[#1A1917] hover:bg-[#262420] border border-[#2A2824] transition-colors"
                >
                  <span className="w-6 h-6 rounded-full bg-[#D97757]/20 border border-[#D97757]/50 text-[#D97757] font-mono text-xs font-bold inline-flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#ECEAE4]">Load or Preview Video</p>
                    <p className="text-[11px] text-[#A6A29A] leading-snug mt-0.5">
                      Upload an <code className="font-mono text-[#ECEAE4]">.mp4/.mov/.webm</code> clip or try the demo trailer below.
                    </p>
                  </div>
                </a>

                <a
                  href="#filmstrip"
                  className="flex items-start gap-3 p-2.5 rounded-md bg-[#1A1917] hover:bg-[#262420] border border-[#2A2824] transition-colors"
                >
                  <span className="w-6 h-6 rounded-full bg-[#D97757]/20 border border-[#D97757]/50 text-[#D97757] font-mono text-xs font-bold inline-flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#ECEAE4]">
                      Review Keyframes ({selectedFramesCount} of {frames.length} Selected)
                    </p>
                    <p className="text-[11px] text-[#A6A29A] leading-snug mt-0.5">
                      Smart extraction picks the clearest frames automatically, or click <strong>Capture Frame</strong> at any timestamp.
                    </p>
                  </div>
                </a>

                <a
                  href="#results-dashboard"
                  className="flex items-start gap-3 p-2.5 rounded-md bg-[#1A1917] hover:bg-[#262420] border border-[#2A2824] transition-colors"
                >
                  <span className="w-6 h-6 rounded-full bg-emerald-500/20 border border-emerald-500/50 text-emerald-300 font-mono text-xs font-bold inline-flex items-center justify-center shrink-0 mt-0.5">
                    3
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#ECEAE4]">
                      Run Search &amp; Read Findings
                    </p>
                    <p className="text-[11px] text-[#A6A29A] leading-snug mt-0.5">
                      See the identified title, creator, verified links, and visual matches ({lensMatches.length} found).
                    </p>
                  </div>
                </a>
              </div>
            )}

            {/* Simple Workstation Mode Switcher: Reverse Video Search, Reverse Image Search, Describe & Match, or Songs */}
            <div
              data-testid="workstation-modality-switcher"
              className="flex flex-wrap items-center justify-between gap-2"
            >
              <div
                role="tablist"
                aria-label="Select search mode"
                className="grid grid-cols-2 sm:inline-flex sm:flex-wrap items-center w-full sm:w-auto gap-1 p-1 bg-[#141311] border border-[#312F2B] rounded-md"
              >
                <button
                  type="button"
                  role="tab"
                  data-testid="workstation-mode-video-btn"
                  aria-selected={studioWorkstationMode === 'video' || studioWorkstationMode === 'dual'}
                  onClick={() => setStudioWorkstationMode('video')}
                  className={`inline-flex items-center justify-center sm:justify-start gap-1.5 px-2.5 sm:px-3.5 py-1.5 text-xs font-medium rounded-xs transition-colors cursor-pointer ${
                    studioWorkstationMode === 'video' || studioWorkstationMode === 'dual'
                      ? 'bg-[#D97757] text-[#141311] font-semibold'
                      : 'text-[#A6A29A] hover:text-[#ECEAE4]'
                  }`}
                >
                  <Film className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Reverse Video Search</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  data-testid="workstation-mode-image-btn"
                  aria-selected={studioWorkstationMode === 'image'}
                  onClick={() => setStudioWorkstationMode('image')}
                  className={`inline-flex items-center justify-center sm:justify-start gap-1.5 px-2.5 sm:px-3.5 py-1.5 text-xs font-medium rounded-xs transition-colors cursor-pointer ${
                    studioWorkstationMode === 'image'
                      ? 'bg-[#D97757] text-[#141311] font-semibold'
                      : 'text-[#A6A29A] hover:text-[#ECEAE4]'
                  }`}
                >
                  <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Reverse Image Search</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  data-testid="workstation-mode-describe-btn"
                  aria-selected={studioWorkstationMode === 'describe'}
                  onClick={() => setStudioWorkstationMode('describe')}
                  className={`inline-flex items-center justify-center sm:justify-start gap-1.5 px-2.5 sm:px-3.5 py-1.5 text-xs font-medium rounded-xs transition-colors cursor-pointer ${
                    studioWorkstationMode === 'describe'
                      ? 'bg-[#D97757] text-[#141311] font-semibold'
                      : 'text-[#A6A29A] hover:text-[#ECEAE4]'
                  }`}
                >
                  <Compass className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Search Engine</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  data-testid="workstation-mode-google-btn"
                  aria-selected={studioWorkstationMode === 'google'}
                  onClick={() => setStudioWorkstationMode('google')}
                  className={`inline-flex items-center justify-center sm:justify-start gap-1.5 px-2.5 sm:px-3.5 py-1.5 text-xs font-medium rounded-xs transition-colors cursor-pointer ${
                    studioWorkstationMode === 'google'
                      ? 'bg-[#C8A44A] text-[#141311] font-semibold'
                      : 'text-[#A6A29A] hover:text-[#C8A44A]'
                  }`}
                >
                  <Globe className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Search</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  data-testid="workstation-mode-filetools-btn"
                  aria-selected={studioWorkstationMode === 'filetools'}
                  onClick={() => setStudioWorkstationMode('filetools')}
                  className={`inline-flex items-center justify-center sm:justify-start gap-1.5 px-2.5 sm:px-3.5 py-1.5 text-xs font-medium rounded-xs transition-colors cursor-pointer ${
                    studioWorkstationMode === 'filetools'
                      ? 'bg-[#D4A853] text-[#141311] font-semibold'
                      : 'text-[#A6A29A] hover:text-[#D4A853]'
                  }`}
                >
                  <Wrench className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">File Tools</span>
                </button>
                {isSongsUnlocked && (
                  <button
                    type="button"
                    role="tab"
                    data-testid="workstation-mode-songs-btn"
                    aria-selected={studioWorkstationMode === 'songs'}
                    onClick={() => setStudioWorkstationMode('songs')}
                    className={`col-span-2 sm:col-span-1 inline-flex items-center justify-center sm:justify-start gap-1.5 px-2.5 sm:px-3.5 py-1.5 text-xs font-medium rounded-xs transition-colors cursor-pointer ${
                      studioWorkstationMode === 'songs'
                        ? 'bg-[#1DB954] text-[#0b0e0c] font-bold shadow-[0_0_15px_rgba(29,185,84,0.35)]'
                        : 'text-[#A6A29A] hover:text-[#1ed760]'
                    }`}
                  >
                    <span>🎵 Songs</span>
                  </button>
                )}
                {isDevUnlocked && (
                  <button
                    type="button"
                    role="tab"
                    data-testid="workstation-mode-codebase-btn"
                    aria-selected={studioWorkstationMode === 'codebase'}
                    onClick={() => {
                      setStudioWorkstationMode('codebase');
                      setIsCodebaseViewOpen(true);
                    }}
                    className={`col-span-2 sm:col-span-1 inline-flex items-center justify-center sm:justify-start gap-1.5 px-2.5 sm:px-3.5 py-1.5 text-xs font-medium rounded-xs transition-colors cursor-pointer ${
                      studioWorkstationMode === 'codebase'
                        ? 'bg-[#D4A853] text-[#141311] font-semibold'
                        : 'text-[#A6A29A] hover:text-[#D4A853]'
                    }`}
                  >
                    <span>&lt;/&gt; Source Diagnostics</span>
                  </button>
                )}
              </div>

              {showSearchResultsSection &&
                studioWorkstationMode !== 'image' &&
                studioWorkstationMode !== 'describe' &&
                studioWorkstationMode !== 'songs' &&
                studioWorkstationMode !== 'google' &&
                studioWorkstationMode !== 'filetools' &&
                studioWorkstationMode !== 'codebase' && (
                  <div className="flex items-center gap-3">
                    <a
                      href="#results-dashboard"
                      className="inline-flex items-center gap-1.5 text-xs font-mono text-emerald-400 hover:text-emerald-300 underline underline-offset-4"
                    >
                      <span>Jump to Search Results ↓</span>
                    </a>
                  </div>
                )}
            </div>
          </div>

          {/* Hi-Fi Studio Music Player — kept mounted when Songs unlocked so selecting a new video or performing a reverse image search never resets playlist state */}
          {isSongsUnlocked && (
            <div className={studioWorkstationMode === 'songs' ? 'block' : 'hidden'}>
              <StudioMusicPlayerPanel
                audioVolume={audioVolume}
                onChangeAudioVolume={handleChangeAudioVolume}
              />
            </div>
          )}

          {/* Standalone Reverse Image Search Panel — kept mounted so switching tabs never loses work or in-flight searches */}
          <div className={studioWorkstationMode === 'image' ? 'block' : 'hidden'}>
            <ReverseImageSearchPanel
              serpApiKey={serpApiKey}
              videoFrames={[]}
              restoredHistoryTrace={restoredHistoryTrace}
              showDevToolsMode={isDevToolsUnlocked}
              onOpenSettings={() => {
                setSettingsInitialTab('general');
                setIsSettingsOpen(true);
              }}
              onRecordHistoryTrace={(imgName, gReport, lMatches, imgSnapshot) => {
                const singleImageFrames: ExtractedFrame[] = imgSnapshot
                  ? [
                      {
                        id: 'standalone_image_1',
                        timestamp: 0,
                        formattedTime: '00:00.0',
                        dataUrl: imgSnapshot.dataUrl,
                        originalDataUrl: imgSnapshot.originalDataUrl || imgSnapshot.dataUrl,
                        width: imgSnapshot.width,
                        height: imgSnapshot.height,
                        originalWidth: imgSnapshot.originalWidth,
                        originalHeight: imgSnapshot.originalHeight,
                        sizeBytes: imgSnapshot.sizeBytes,
                        sharpnessScore: imgSnapshot.sharpnessScore,
                        selected: true,
                        isCropped: imgSnapshot.isCropped,
                        source: 'manual',
                        label: imgName,
                      },
                    ]
                  : [];
                // Save to history as an isolated 'image' trace WITHOUT overwriting Reverse Video Search state
                saveInvestigationToHistory(imgName, 1, gReport, lMatches, singleImageFrames, {
                  mediaType: 'image',
                  videoObjectUrl: '',
                  previewImageUrl: imgSnapshot?.dataUrl,
                  videoDuration: 1,
                  standaloneImageSnapshot: imgSnapshot,
                });
              }}
            />
          </div>

          {/* Describe & Match Engine Panel — kept mounted so switching tabs never loses work or in-flight searches */}
          <div className={studioWorkstationMode === 'describe' ? 'block' : 'hidden'}>
            <DescriptionSearchPanel
              restoredSnapshot={restoredDescriptionTrace}
              onRecordHistoryTrace={({
                queryTitle,
                geminiReport: descReport,
                lensMatches: descMatches,
                descriptionSnapshot,
              }) => {
                saveInvestigationToHistory(queryTitle, 0, descReport, descMatches, [], {
                  mediaType: 'description',
                  videoObjectUrl: '',
                  previewImageUrl: undefined,
                  videoDuration: 1,
                  descriptionQuerySnapshot: descriptionSnapshot,
                });
              }}
            />
          </div>

          {/* Search Quick Tab — kept mounted so switching tabs never loses work or active search results */}
          <div className={studioWorkstationMode === 'google' ? 'block' : 'hidden'}>
            <GoogleQuickTab
              searxngUrl={
                (() => {
                  try {
                    return localStorage.getItem('frametrace_searxng_url_v1') || undefined;
                  } catch {
                    return undefined;
                  }
                })()
              }
            />
          </div>

          {/* Local 100% Client-Side File Tools Tab — kept mounted so switching tabs never interrupts multi-file/folder imports or batch processing */}
          <div className={studioWorkstationMode === 'filetools' ? 'block' : 'hidden'}>
            <FileToolsTab
              restoredSnapshot={restoredFileToolsScan}
              onRecordHistoryScan={(scanSnapshot, scanId, sidebarThumbUrl) => {
                const previewThumb =
                  sidebarThumbUrl ||
                  scanSnapshot.clusterSnapshots?.[0]?.items?.[0]?.thumbnailDataUrl ||
                  scanSnapshot.topQualityFiles?.[0]?.thumbnailDataUrl ||
                  '/sample/frames/doomsday_1.jpg';
                const totalMb = (scanSnapshot.totalSizeBytes / (1024 * 1024)).toFixed(1);
                const savableMb = (scanSnapshot.savableBytes / (1024 * 1024)).toFixed(2);
                const newItem: SearchHistoryItem = {
                  id: scanId || `filescan_${Date.now()}`,
                  videoFilename: scanSnapshot.title,
                  searchedAt: scanSnapshot.timestamp,
                  frameCount: scanSnapshot.fileCount,
                  sourceType: 'filetools',
                  previewImageUrl: previewThumb,
                  likelyTitle: scanSnapshot.title,
                  summary: `Scanned ${scanSnapshot.fileCount} files (${totalMb} MB) · ${scanSnapshot.duplicatesFound} duplicates found (${savableMb} MB savable).`,
                  topLinks: [],
                  geminiReport: null,
                  lensMatches: [],
                  fileToolsScanSnapshot: scanSnapshot,
                };
                setHistory((prev) => {
                  const merged = [newItem, ...prev.filter((i) => i.id !== newItem.id)];
                  const updated = enforceHistoryRetentionPolicy(merged, retentionPolicy);
                  try {
                    if (retentionPolicy === 'clear_on_close') {
                      localStorage.removeItem(LOCAL_STORAGE_HISTORY_KEY);
                    } else {
                      localStorage.setItem(LOCAL_STORAGE_HISTORY_KEY, JSON.stringify(updated));
                    }
                  } catch {
                    // ignore quota errors
                  }
                  return updated;
                });
                setActiveHistoryId(newItem.id);
              }}
            />
          </div>

          {/* Section 1: Unified Studio Monitor & Pipeline Control Deck */}
          <div
            className={
              studioWorkstationMode === 'image' ||
              studioWorkstationMode === 'describe' ||
              studioWorkstationMode === 'songs' ||
              studioWorkstationMode === 'google' ||
              studioWorkstationMode === 'filetools' ||
              studioWorkstationMode === 'codebase'
                ? 'hidden'
                : 'space-y-4 sm:space-y-6'
            }
          >
          {/* Explicit Example Video Demo Banner so users immediately know the preloaded trailer is an example */}
          {videoFilename === DEFAULT_SAMPLE_FILENAME && (
            <div
              data-testid="example-video-demo-banner"
              className="px-4 sm:px-5 py-2.5 rounded-lg bg-[#E5A93C]/10 border border-[#E5A93C]/35 flex flex-wrap items-center justify-between gap-2.5"
            >
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#ECEAE4]">
                <span className="px-2 py-0.5 rounded font-mono text-[10px] font-semibold uppercase tracking-wider bg-[#E5A93C]/20 text-[#E5A93C] border border-[#E5A93C]/45">
                  EXAMPLE VIDEO (PRELOADED DEMO)
                </span>
                <span className="text-[#C7C4BC]">
                  Currently loaded with the preloaded example video:{' '}
                  <strong className="text-[#ECEAE4]">
                    Avengers: Doomsday — Official Teaser Trailer (marvel_doomsday_trailer.mp4)
                  </strong>{' '}
                  and 6 example keyframes so you can test Reverse Video Search right away.
                </span>
              </div>
              <label
                htmlFor="video-upload-input"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-mono font-medium bg-[#1A1917] hover:bg-[#2C2A26] text-[#E5A93C] hover:text-[#ECEAE4] border border-[#E5A93C]/35 cursor-pointer transition-colors"
              >
                <Upload className="w-3 h-3" />
                <span>Upload Your Own Video</span>
              </label>
            </div>
          )}

          <section
            id="workspace"
            aria-label="Video Upload, Scrubber & Smart Keyframe Extraction"
            className="bg-[#22211E] border border-[#312F2B] rounded-lg overflow-hidden grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#312F2B]"
          >
            {/* Left 7 Columns: Video Source Monitor & Timeline Scrubber */}
            <div className="lg:col-span-7 min-w-0 flex flex-col">
              {/* Top Monitor Bar & Video Metadata Display Panel */}
              <div
                data-testid="source-monitor-metadata-panel"
                className="px-4 sm:px-5 py-3 border-b border-[#312F2B] space-y-2.5 bg-[#1A1917]/50 min-w-0"
              >
                {/* Row 1: Primary Video Title, Resolution Info & Upload Video CTA + Demos Dropdown to the right */}
                <div className="flex flex-wrap items-center justify-between gap-2.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <h2 className="text-base font-serif-editorial font-semibold text-[#ECEAE4] tracking-tight">
                      1. Video Preview &amp; Timeline
                    </h2>
                    {videoFilename === DEFAULT_SAMPLE_FILENAME && (
                      <span
                        data-testid="example-video-header-badge"
                        className="px-2 py-0.5 rounded bg-[#E5A93C]/20 border border-[#E5A93C]/45 text-[10px] font-mono font-semibold text-[#E5A93C]"
                      >
                        EXAMPLE VIDEO (DEMO)
                      </span>
                    )}
                    {hasLoadedVideo && (
                      <span
                        data-testid="source-monitor-metadata"
                        title={sourceMonitorResolution.detailText}
                        className="px-2 py-0.5 rounded bg-[#141311] border border-[#312F2B] text-xs font-mono text-[#ECEAE4] truncate max-w-full sm:max-w-[340px]"
                      >
                        {sourceMonitorResolution.detailText}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".mp4,.mov,.webm,video/mp4,video/quicktime,video/webm"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleVideoFileSelected(f);
                      }}
                      className="hidden"
                      id="video-upload-input"
                    />
                    <label
                      htmlFor="video-upload-input"
                      data-testid="header-upload-video-btn"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#141311] bg-[#D97757] hover:bg-[#E28769] rounded-md cursor-pointer transition-colors whitespace-nowrap shadow-xs"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload Video (.mp4, .mov, .webm)</span>
                    </label>
                    <div ref={videoDemosMenuRef} className="relative">
                      <button
                        type="button"
                        data-testid="video-demos-dropdown-btn"
                        aria-haspopup="menu"
                        aria-expanded={isVideoDemosMenuOpen}
                        onClick={() => setIsVideoDemosMenuOpen((prev) => !prev)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#E5A93C] hover:text-[#ECEAE4] bg-[#1A1917] hover:bg-[#2C2A26] border border-[#D4A853]/45 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <span>Demos</span>
                        <ChevronDown
                          className={`w-3.5 h-3.5 transition-transform duration-150 ${
                            isVideoDemosMenuOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>

                      {isVideoDemosMenuOpen && (
                        <div
                          role="menu"
                          data-testid="video-demos-dropdown-menu"
                          className="absolute right-0 mt-1.5 z-40 w-64 rounded-md bg-[#1A1917] border border-[#3E3B36] shadow-2xl py-1 overflow-hidden"
                        >
                          <button
                            type="button"
                            role="menuitem"
                            data-testid="video-demo-menu-avengers"
                            onClick={() => {
                              setIsVideoDemosMenuOpen(false);
                              void handleLoadBundledSampleVideo();
                            }}
                            className="w-full text-left px-3 py-2 text-xs font-medium text-[#ECEAE4] hover:bg-[#2C2A26] hover:text-[#E5A93C] flex items-center gap-2 transition-colors cursor-pointer"
                          >
                            <span>🎬</span>
                            <span className="truncate">Avengers: Doomsday (Trailer)</span>
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            data-testid="video-demo-menu-interstellar"
                            onClick={() => {
                              setIsVideoDemosMenuOpen(false);
                              void handleLoadInterstellarDockingDemo();
                            }}
                            className="w-full text-left px-3 py-2 text-xs font-medium text-[#ECEAE4] hover:bg-[#2C2A26] hover:text-[#E5A93C] flex items-center gap-2 transition-colors cursor-pointer"
                          >
                            <span>🚀</span>
                            <span className="truncate">Interstellar — Docking Scene (1440p)</span>
                          </button>
                        </div>
                      )}
                    </div>
                    {hasLoadedVideo && (
                      <button
                        type="button"
                        onClick={handleClearLoadedVideo}
                        data-testid="video-monitor-clear-btn"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-mono bg-[#1A1917] hover:bg-rose-950/40 border border-[#312F2B] hover:border-rose-500/40 text-[#A6A29A] hover:text-rose-300 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <X className="w-3 h-3" />
                        <span>Clear</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Auto-Tagged Video Content Category & Genre Bucket Strip in Video Metadata Panel */}
                {(videoObjectUrl || frames.length > 0) && (
                <div
                  data-testid="video-auto-tag-panel"
                  title={videoAutoTags.rationale}
                  className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-md bg-[#141311] border border-[#312F2B]"
                >
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-[#A6A29A] mr-0.5">
                      Auto-Tag Category:
                    </span>
                    <span
                      data-testid="video-auto-tag-primary-bucket"
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#D97757]/20 border border-[#D97757]/55 text-xs font-mono font-bold text-[#F2A88D]"
                    >
                      <Tag className="w-3 h-3 text-[#D97757] shrink-0" />
                      <span>{videoAutoTags.primaryCategory}</span>
                    </span>

                    <div
                      data-testid="video-auto-tag-secondary-list"
                      className="flex flex-wrap items-center gap-1"
                    >
                      {videoAutoTags.secondaryTags.map((tag, idx) => (
                        <span
                          key={`${tag}_${idx}`}
                          className="px-2 py-0.5 rounded bg-[#1A1917] border border-[#2A2824] text-[11px] font-mono text-[#ECEAE4]"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  </div>

                  <span className="text-[10px] font-mono text-emerald-400 shrink-0">
                    {videoAutoTags.confidence === 'High'
                      ? 'Verified Report Tag'
                      : 'AI Content Tag'}
                  </span>
                </div>
                )}

                {/* Row 2: Secondary Inspection & Export Tools (shown only when a video is loaded) */}
                {hasLoadedVideo && (
                <div
                  data-testid="source-monitor-secondary-toolbar"
                  className="flex flex-wrap items-center justify-start gap-2 pt-2 border-t border-[#2A2824] w-full min-w-0"
                >
                  <div className="flex flex-wrap items-center justify-start gap-2 min-w-0">
                    {/* Trim Video Analysis Range Toggle Button */}
                    <button
                      type="button"
                      data-testid="source-monitor-trim-toggle-btn"
                      aria-pressed={isTrimPanelOpen || isTrimEnabled}
                      onClick={() => {
                        setIsTrimPanelOpen((prev) => {
                          const next = !prev;
                          if (next && !isTrimEnabled) {
                            setIsTrimEnabled(true);
                          }
                          return next;
                        });
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-mono border transition-colors whitespace-nowrap cursor-pointer ${
                        isTrimEnabled
                          ? 'bg-[#D97757] border-[#D97757] text-[#141311] font-semibold'
                          : 'bg-[#141311] hover:bg-[#2C2A26] border-[#312F2B] text-[#A6A29A] hover:text-[#ECEAE4]'
                      }`}
                    >
                      <Scissors className="w-3 h-3 shrink-0" />
                      <span>
                        {isTrimEnabled
                          ? `Trim (${formatTimestamp(trimStartTime)}–${formatTimestamp(trimEndTime)})`
                          : 'Trim Clip'}
                      </span>
                    </button>

                    {/* Real-Time Magnifying Glass Toggle (Hold 'Z' or Click) */}
                    <button
                      type="button"
                      data-testid="source-monitor-magnifier-toggle-btn"
                      aria-pressed={isMagnifierActive}
                      onClick={() => setIsMagnifierPinned((prev) => !prev)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-mono border transition-colors whitespace-nowrap cursor-pointer ${
                        isMagnifierActive
                          ? 'bg-[#D97757] border-[#D97757] text-[#141311] font-semibold'
                          : 'bg-[#141311] hover:bg-[#2C2A26] border-[#312F2B] text-[#A6A29A] hover:text-[#ECEAE4]'
                      }`}
                    >
                      <ZoomIn className="w-3 h-3 shrink-0" />
                      <span>
                        {isMagnifierActive ? `Loupe ${magnifierZoomFactor}× ON` : 'Magnifier (Z)'}
                      </span>
                    </button>

                    {isMagnifierActive && (
                      <div
                        data-testid="source-monitor-magnifier-controls"
                        className="inline-flex items-center gap-0.5 p-0.5 rounded bg-[#141311] border border-[#312F2B] text-[10px] font-mono"
                      >
                        {([2.5, 4, 6, 8] as const).map((z) => (
                          <button
                            key={z}
                            type="button"
                            data-testid={`source-monitor-magnifier-zoom-${z}x`}
                            onClick={() => setMagnifierZoomFactor(z)}
                            className={`px-1.5 py-0.5 rounded transition-colors cursor-pointer ${
                              magnifierZoomFactor === z
                                ? 'bg-[#D97757] text-[#141311] font-bold'
                                : 'text-[#A6A29A] hover:text-[#ECEAE4]'
                            }`}
                          >
                            {z}×
                          </button>
                        ))}
                        <div className="w-px h-3 bg-[#312F2B] mx-0.5" />
                        <button
                          type="button"
                          data-testid="source-monitor-magnifier-pixel-toggle"
                          onClick={() => setIsMagnifierPixelated((prev) => !prev)}
                          title="Toggle between Smooth HD optical interpolation and Crisp Pixel grid inspection"
                          className={`px-1.5 py-0.5 rounded transition-colors cursor-pointer ${
                            isMagnifierPixelated
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-semibold'
                              : 'text-[#A6A29A] hover:text-[#ECEAE4]'
                          }`}
                        >
                          {isMagnifierPixelated ? 'Pixel' : 'HD'}
                        </button>
                      </div>
                    )}

                    {/* Persistent Magnifier Zoom Snapshot Capture Button */}
                    <button
                      type="button"
                      data-testid="source-monitor-capture-zoom-snapshot-btn"
                      disabled={frames.length === 0}
                      onClick={() => handleCaptureMagnifierZoomSnapshot()}
                      title="Save a persistent high-resolution cropped zoom snapshot of the current magnifier coordinates into the active frame's forensic metadata"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-mono bg-[#141311] hover:bg-[#2C2A26] border border-sky-500/40 text-sky-300 hover:text-sky-200 disabled:opacity-40 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Camera className="w-3 h-3 text-sky-400 shrink-0" />
                      <span>Zoom Snapshot</span>
                    </button>

                    {magnifierSnapshotNotice && (
                      <span
                        data-testid="magnifier-snapshot-saved-notice"
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-500/15 border border-sky-400/40 text-[11px] font-mono text-sky-300"
                      >
                        <Check className="w-3 h-3 text-sky-400 shrink-0" />
                        <span>{magnifierSnapshotNotice}</span>
                      </span>
                    )}

                    {/* Simple AI Detector Overlay Toggle Button */}
                    <button
                      type="button"
                      data-testid="source-monitor-anomaly-heatmap-overlay-toggle"
                      aria-pressed={isVideoPlayerHeatmapOverlayEnabled}
                      onClick={() => setIsVideoPlayerHeatmapOverlayEnabled((prev) => !prev)}
                      title="Show or hide the AI Detector check overlay on the video player"
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-mono border transition-colors whitespace-nowrap cursor-pointer ${
                        isVideoPlayerHeatmapOverlayEnabled
                          ? 'bg-rose-500/20 border-rose-500/70 text-rose-200 font-semibold'
                          : 'bg-[#141311] hover:bg-[#2C2A26] border-[#312F2B] text-[#A6A29A] hover:text-[#ECEAE4]'
                      }`}
                    >
                      <ShieldCheck className="w-3 h-3 text-rose-400 shrink-0" />
                      <span>
                        {isVideoPlayerHeatmapOverlayEnabled
                          ? `AI Check (${videoPlayerAnomalyOverlay.pointsOfConcern.length} Flagged)`
                          : 'AI Check'}
                      </span>
                    </button>

                    {/* Frame-by-Frame Resolution Toggle */}
                    <button
                      type="button"
                      data-testid="frame-resolution-toggle-btn"
                      aria-pressed={resolutionDisplayMode === 'frame'}
                      onClick={() =>
                        setResolutionDisplayMode((prev) => (prev === 'source' ? 'frame' : 'source'))
                      }
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-mono border transition-colors whitespace-nowrap cursor-pointer ${
                        resolutionDisplayMode === 'frame'
                          ? 'bg-[#D97757] border-[#D97757] text-[#141311] font-semibold'
                          : 'bg-[#141311] hover:bg-[#2C2A26] border-[#312F2B] text-[#A6A29A] hover:text-[#ECEAE4]'
                      }`}
                    >
                      <Layers className="w-3 h-3 shrink-0" />
                      <span>
                        {resolutionDisplayMode === 'frame'
                          ? `Frame Res (${sourceMonitorResolution.resolutionText})`
                          : 'Frame Res'}
                      </span>
                    </button>
                  </div>

                  {/* Export Metadata (CSV or JSON) Control Group */}
                  <div
                    data-testid="source-monitor-export-metadata-group"
                    className="inline-flex items-center rounded-md bg-[#141311] border border-[#312F2B] p-0.5"
                  >
                    <button
                      type="button"
                      data-testid="source-monitor-export-metadata-btn"
                      onClick={() => handleExportVideoMetadata(metadataExportFormat)}
                      title="Export video technical metadata (resolution, frame rate, mime type) and keyframe timestamps"
                      className="inline-flex items-center gap-1.5 px-2 py-1 text-xs font-medium text-[#ECEAE4] hover:text-white hover:bg-[#22211E] rounded-xs transition-colors whitespace-nowrap cursor-pointer"
                    >
                      {metadataExportNotice ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          <span className="text-emerald-300 font-mono text-[11px]">
                            {metadataExportNotice}
                          </span>
                        </>
                      ) : (
                        <>
                          <Download className="w-3.5 h-3.5 text-[#D97757] shrink-0" />
                          <span>Metadata</span>
                        </>
                      )}
                    </button>
                    <div className="h-3.5 w-px bg-[#312F2B] mx-0.5" />
                    <button
                      type="button"
                      data-testid="export-metadata-csv-btn"
                      onClick={() => handleExportVideoMetadata('csv')}
                      aria-label="Export video technical metadata and keyframe timestamps as CSV"
                      className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-mono rounded-xs transition-colors cursor-pointer ${
                        metadataExportFormat === 'csv'
                          ? 'bg-[#D97757] text-[#141311] font-semibold'
                          : 'text-[#A6A29A] hover:text-[#ECEAE4]'
                      }`}
                    >
                      <FileSpreadsheet className="w-3 h-3" />
                      <span>CSV</span>
                    </button>
                    <button
                      type="button"
                      data-testid="export-metadata-json-btn"
                      onClick={() => handleExportVideoMetadata('json')}
                      aria-label="Export video technical metadata and keyframe timestamps as JSON"
                      className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-mono rounded-xs transition-colors cursor-pointer ${
                        metadataExportFormat === 'json'
                          ? 'bg-[#D97757] text-[#141311] font-semibold'
                          : 'text-[#A6A29A] hover:text-[#ECEAE4]'
                      }`}
                    >
                      <FileJson className="w-3 h-3" />
                      <span>JSON</span>
                    </button>
                  </div>
                </div>
                )}
              </div>

              {/* Video Canvas / Framer Motion Drag & Drop Viewport */}
              <motion.div
                data-testid="video-drop-zone"
                animate={{
                  borderColor: isDraggingUpload ? '#D97757' : '#1A1917',
                  boxShadow: isDraggingUpload
                    ? 'inset 0 0 0 2px rgba(217, 119, 87, 0.85)'
                    : 'inset 0 0 0 0px rgba(217, 119, 87, 0)',
                }}
                transition={{ duration: 0.2, ease: 'easeOut' }}
                onDragEnter={(e) => {
                  e.preventDefault();
                  dragDepthRef.current += 1;
                  setIsDraggingUpload(true);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (!isDraggingUpload) {
                    setIsDraggingUpload(true);
                  }
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
                  if (dragDepthRef.current === 0) {
                    setIsDraggingUpload(false);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  dragDepthRef.current = 0;
                  setIsDraggingUpload(false);
                  const droppedFile = e.dataTransfer.files?.[0];
                  if (droppedFile) handleVideoFileSelected(droppedFile);
                }}
                onMouseMove={(e) => {
                  if (!isMagnifierActive) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  if (rect.width > 0 && rect.height > 0) {
                    const normX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                    const normY = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
                    const nextPtr = {
                      normX,
                      normY,
                      viewportWidth: rect.width,
                      viewportHeight: rect.height,
                    };
                    magnifierPointerRef.current = nextPtr;
                    if (magnifierRafRef.current !== null) {
                      window.cancelAnimationFrame(magnifierRafRef.current);
                    }
                    const nowMs = performance.now();
                    const shouldSyncReactState =
                      nowMs - magnifierLastStateSyncMsRef.current >= 110;
                    magnifierRafRef.current = window.requestAnimationFrame(() => {
                      renderMagnifierFrameImmediate(nextPtr, shouldSyncReactState);
                    });
                    if (shouldSyncReactState) {
                      magnifierLastStateSyncMsRef.current = nowMs;
                      setMagnifierPointer(nextPtr);
                    }
                  }
                }}
                onTouchStart={(e) => {
                  if (!isMagnifierActive) return;
                  const touch = e.touches[0];
                  if (!touch) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  if (rect.width > 0 && rect.height > 0) {
                    const normX = Math.max(0, Math.min(1, (touch.clientX - rect.left) / rect.width));
                    const normY = Math.max(0, Math.min(1, (touch.clientY - rect.top) / rect.height));
                    const nextPtr = {
                      normX,
                      normY,
                      viewportWidth: rect.width,
                      viewportHeight: rect.height,
                    };
                    magnifierPointerRef.current = nextPtr;
                    renderMagnifierFrameImmediate(nextPtr, false);
                    setMagnifierPointer(nextPtr);
                  }
                }}
                onTouchMove={(e) => {
                  if (!isMagnifierActive) return;
                  const touch = e.touches[0];
                  if (!touch) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  if (rect.width > 0 && rect.height > 0) {
                    const normX = Math.max(0, Math.min(1, (touch.clientX - rect.left) / rect.width));
                    const normY = Math.max(0, Math.min(1, (touch.clientY - rect.top) / rect.height));
                    const nextPtr = {
                      normX,
                      normY,
                      viewportWidth: rect.width,
                      viewportHeight: rect.height,
                    };
                    magnifierPointerRef.current = nextPtr;
                    renderMagnifierFrameImmediate(nextPtr, false);
                    setMagnifierPointer(nextPtr);
                  }
                }}
                onWheel={(e) => {
                  if (!isMagnifierActive) return;
                  e.preventDefault();
                  const levels: Array<2.5 | 4 | 6 | 8> = [2.5, 4, 6, 8];
                  setMagnifierZoomFactor((prev) => {
                    const idx = levels.indexOf(prev);
                    if (e.deltaY < 0) {
                      return levels[Math.min(levels.length - 1, idx + 1)];
                    }
                    return levels[Math.max(0, idx - 1)];
                  });
                }}
                onClick={(e) => {
                  if (!isMagnifierActive) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  let clickNormX = magnifierPointerRef.current.normX;
                  let clickNormY = magnifierPointerRef.current.normY;
                  if (rect.width > 0 && rect.height > 0 && (e.clientX !== 0 || e.clientY !== 0)) {
                    clickNormX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                    clickNormY = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
                  }
                  handleCaptureMagnifierZoomSnapshot(clickNormX, clickNormY);
                }}
                className={`relative border-2 border-[#1A1917] overflow-hidden ${
                  hasLoadedVideo ? 'bg-black' : 'flex-1 flex flex-col bg-[#0B0C0E]'
                } ${
                  isMagnifierActive ? 'cursor-none touch-none select-none' : ''
                }`}
              >
                {/* Absolute-Positioned Live Frame Timestamp Overlay on the Video Player Area */}
                {(videoObjectUrl || frames.length > 0) && (
                <div
                  data-testid="video-timestamp-overlay"
                  className="absolute top-2 left-2 sm:top-3 sm:left-3 z-20 pointer-events-none flex items-center gap-1.5 sm:gap-2 px-2 sm:px-2.5 py-0.5 sm:py-1 rounded bg-[#141311]/88 border border-[#3E3B36] backdrop-blur-xs text-[10px] sm:text-xs font-mono text-[#ECEAE4] shadow-lg max-w-[54%] sm:max-w-none truncate"
                >
                  <span className="text-[#D97757] font-semibold">TC</span>
                  <span>{formatTimestamp(currentPlayerTime)}</span>
                  <span aria-hidden="true" className="text-[#6E6A63]">
                    /
                  </span>
                  <span className="text-[#A6A29A]">{formatTimestamp(videoDuration)}</span>
                  {isHighContrast && (
                    <>
                      <span aria-hidden="true" className="text-[#6E6A63] hidden sm:inline">
                        ·
                      </span>
                      <span className="text-[#D97757] font-semibold hidden sm:inline">HIGH CONTRAST</span>
                    </>
                  )}
                  {isMagnifierActive && (
                    <>
                      <span aria-hidden="true" className="text-[#6E6A63] hidden sm:inline">
                        ·
                      </span>
                      <span className="text-[#D97757] font-semibold hidden sm:inline">
                        LOUPE {magnifierTransform.zoomFactor}× ({Math.round(magnifierTransform.bgPosXPercent)}%,{' '}
                        {Math.round(magnifierTransform.bgPosYPercent)}%)
                      </span>
                    </>
                  )}
                </div>
                )}

                {/* Simple AI Detection Badge Overlay on Video Player */}
                {isVideoPlayerHeatmapOverlayEnabled && (videoObjectUrl || frames.length > 0) && (
                  <div
                    data-testid="video-player-anomaly-heatmap-overlay"
                    data-active-anomaly={
                      videoPlayerAnomalyOverlay.isPlayheadInsideAnomalyZone ? 'true' : 'false'
                    }
                    className="absolute inset-0 z-20 pointer-events-none flex flex-col justify-between"
                  >
                    {videoPlayerAnomalyOverlay.activePointOfConcern && (
                      <div
                        data-testid="video-player-spatial-anomaly-zones"
                        className="absolute inset-0 pointer-events-none border-2 border-rose-500/75"
                      />
                    )}

                    {/* Top-Right Simple AI Check Status Pill on Video Player */}
                    <div className="flex justify-end p-2 sm:p-3">
                      <div
                        data-testid="video-player-active-anomaly-hud"
                        className={`pointer-events-auto flex items-center gap-1.5 sm:gap-2 px-2 sm:px-2.5 py-0.5 sm:py-1 rounded border backdrop-blur-xs text-[10px] sm:text-xs font-mono shadow-lg transition-colors max-w-[44%] sm:max-w-none truncate ${
                          videoPlayerAnomalyOverlay.activePointOfConcern
                            ? 'bg-rose-950/90 border-rose-400 text-rose-100'
                            : 'bg-[#141311]/90 border-emerald-500/40 text-emerald-200'
                        }`}
                      >
                        {videoPlayerAnomalyOverlay.activePointOfConcern ? (
                          <>
                            <AlertTriangle className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-rose-400 shrink-0 animate-pulse" />
                            <span className="font-bold truncate">
                              Possible AI / Edit · Frame #
                              {String(
                                videoPlayerAnomalyOverlay.activePointOfConcern.frameNumber
                              ).padStart(2, '0')}
                            </span>
                            <span className="text-rose-300 hidden sm:inline">
                              ({videoPlayerAnomalyOverlay.activePointOfConcern.combinedAnomalyRiskScore}% AI Risk)
                            </span>
                          </>
                        ) : (
                          <>
                            <ShieldCheck className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-emerald-400 shrink-0" />
                            <span className="font-semibold truncate">
                              Looks Real ({videoPlayerAnomalyOverlay.liveAuthenticityConfidenceAtPlayhead}% Authentic)
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Real-Time Magnifying Glass Loupe Overlay (activated when holding 'Z' or toggled, 60fps direct ref positioning) */}
                {isMagnifierActive && (
                  <div
                    ref={magnifierLensContainerRef}
                    data-testid="source-monitor-magnifying-glass"
                    role="region"
                    aria-label={`Real-time video magnifying glass (${magnifierTransform.zoomFactor}x zoom)`}
                    style={{
                      left: `${magnifierTransform.lensLeftPx}px`,
                      top: `${magnifierTransform.lensTopPx}px`,
                      width: `${magnifierTransform.lensSizePx}px`,
                      height: `${magnifierTransform.lensSizePx}px`,
                      filter: getHighContrastVideoFilter(isHighContrast),
                      backgroundImage: magnifierBackdropImageUrl
                        ? `url(${magnifierBackdropImageUrl})`
                        : undefined,
                      backgroundSize: `${magnifierTransform.bgSizePercent}%`,
                      backgroundPosition: `${magnifierTransform.bgPosXPercent}% ${magnifierTransform.bgPosYPercent}%`,
                      backgroundRepeat: 'no-repeat',
                      willChange: 'left, top',
                    }}
                    className="absolute z-30 pointer-events-none rounded-full border-2 border-[#D97757] bg-[#141311] shadow-[0_0_0_3px_rgba(20,19,17,0.85),0_12px_32px_rgba(0,0,0,0.85)] overflow-hidden"
                  >
                    {/* Live HTML5 Canvas Zoom Layer (renders real-time decoded video or poster pixels) */}
                    <canvas
                      ref={magnifierCanvasRef}
                      width={magnifierTransform.lensSizePx}
                      height={magnifierTransform.lensSizePx}
                      data-testid="source-monitor-magnifier-canvas"
                      className="w-full h-full block"
                    />

                    {/* Subtle Perimeter Optical Bezel Ring (unobstructed center view) */}
                    <div className="absolute inset-1.5 rounded-full border border-[#D97757]/25 pointer-events-none" />

                    {/* Top Loupe Click-to-Snapshot Prompt */}
                    <div className="absolute top-1.5 sm:top-2 inset-x-0 flex justify-center pointer-events-none">
                      <span
                        data-testid="magnifier-click-to-snapshot-hint"
                        className="px-1.5 sm:px-2 py-0.5 rounded bg-[#141311]/92 border border-sky-400/60 text-[8px] sm:text-[9px] font-mono text-sky-300 font-semibold shadow"
                      >
                        Click to Snapshot
                      </span>
                    </div>

                    {/* Bottom Loupe Telemetry Readout with Sampled Hex Color Swatch */}
                    <div className="absolute bottom-1.5 sm:bottom-2 inset-x-0 flex justify-center pointer-events-none">
                      <span
                        data-testid="source-monitor-magnifier-readout"
                        className="inline-flex items-center gap-1 sm:gap-1.5 px-1.5 sm:px-2 py-0.5 rounded-full bg-[#141311]/92 border border-[#D97757]/60 text-[8px] sm:text-[9px] font-mono text-[#ECEAE4] font-semibold shadow"
                      >
                        <span className="text-[#D97757] font-bold">
                          {magnifierTransform.zoomFactor}×
                        </span>
                        <span ref={magnifierCoordsTextRef} className="hidden sm:inline">
                          X:{Math.round(magnifierTransform.bgPosXPercent)}% Y:
                          {Math.round(magnifierTransform.bgPosYPercent)}%
                        </span>
                        <span
                          className="w-2 h-2 rounded-full border border-white/30 shrink-0"
                          style={{ backgroundColor: magnifierSampledHex }}
                        />
                        <span>{magnifierSampledHex}</span>
                      </span>
                    </div>
                  </div>
                )}

                {/* Framer Motion 'Drop video to start' Overlay */}
                <AnimatePresence>
                  {isDraggingUpload && (
                    <motion.div
                      key="drop-video-overlay"
                      data-testid="drop-video-overlay"
                      initial={{ opacity: 0, scale: 0.97 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.97 }}
                      transition={{ duration: 0.18, ease: 'easeOut' }}
                      className="absolute inset-0 z-30 bg-[#141311]/90 backdrop-blur-xs flex flex-col items-center justify-center gap-3 pointer-events-none"
                    >
                      <motion.div
                        animate={{ y: [0, -5, 0] }}
                        transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
                        className="w-12 h-12 rounded-full bg-[#D97757]/20 border border-[#D97757] flex items-center justify-center text-[#D97757]"
                      >
                        <Upload className="w-5 h-5" />
                      </motion.div>
                      <div className="text-center space-y-1 px-4">
                        <p className="text-base font-serif-editorial font-semibold text-[#ECEAE4]">
                          Drop video to start
                        </p>
                        <p className="text-xs font-mono text-[#A6A29A]">
                          Supports .mp4, .mov, and .webm · Local HTML5 keyframe extraction
                        </p>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {(() => {
                  const resolvedStream = resolvePlayableVideoStreamSource(
                    videoObjectUrl,
                    videoFilename
                  );
                  const effectiveStreamUrl = resolvedStream.streamUrl;
                  const isInterstellarActive = resolvedStream.isInterstellarStream;
                  const effectivePosterUrl =
                    videoObjectUrl === DEFAULT_SAMPLE_VIDEO_URL
                      ? getSamplePosterForTime(currentPlayerTime)
                      : isInterstellarActive
                        ? resolvedStream.posterUrl || INTERSTELLAR_DOCKING_FALLBACK_PREVIEW_URL
                        : undefined;

                  const activeVideoFilter = isHighContrast
                    ? getHighContrastVideoFilter(true)
                    : isInterstellarActive
                      ? 'url(#frametrace-cinema-hd-filter) contrast(1.06) saturate(1.06)'
                      : getHighContrastVideoFilter(false);

                  return effectiveStreamUrl && !videoPlaybackError ? (
                    <>
                      <svg
                        aria-hidden="true"
                        className="sr-only pointer-events-none absolute w-0 h-0 overflow-hidden"
                      >
                        <defs>
                          <filter id="frametrace-cinema-hd-filter" colorInterpolationFilters="sRGB">
                            <feConvolveMatrix
                              order="3"
                              kernelMatrix="0 -0.22 0 -0.22 1.88 -0.22 0 -0.22 0"
                              preserveAlpha="true"
                            />
                          </filter>
                        </defs>
                      </svg>
                      <video
                        key={effectiveStreamUrl}
                        ref={videoRef}
                        src={
                          effectiveStreamUrl === DEFAULT_SAMPLE_VIDEO_URL &&
                          typeof document !== 'undefined' &&
                          document
                            .createElement('video')
                            .canPlayType('video/mp4; codecs="avc1.42E01E"') === ''
                            ? undefined
                            : effectiveStreamUrl
                        }
                        poster={effectivePosterUrl}
                        controls
                        playsInline
                        preload="auto"
                        data-testid="source-monitor-video"
                        style={{
                          filter: activeVideoFilter,
                          backgroundImage: effectivePosterUrl
                            ? `url(${effectivePosterUrl})`
                            : undefined,
                          backgroundSize: 'contain',
                          backgroundPosition: 'center',
                          backgroundRepeat: 'no-repeat',
                        }}
                        onPlay={() => {
                          setIsVideoPlaying(true);
                          setVideoPlaybackError(null);
                        }}
                        onPause={() => setIsVideoPlaying(false)}
                        onEnded={() => setIsVideoPlaying(false)}
                        onCanPlay={(e) => {
                          const el = e.currentTarget;
                          setVideoPlaybackError(null);
                          if (
                            pendingDemoAutoplayRef.current &&
                            (pendingDemoAutoplayRef.current === videoObjectUrl ||
                              pendingDemoAutoplayRef.current === effectiveStreamUrl.split('?')[0])
                          ) {
                            pendingDemoAutoplayRef.current = null;
                            if (
                              effectiveStreamUrl === DEFAULT_SAMPLE_VIDEO_URL ||
                              isInterstellarActive
                            ) {
                              el.currentTime = 0;
                              setCurrentPlayerTime(0);
                            }
                            el.play().catch(() => {
                              el.muted = true;
                              el.play().catch(() => {});
                            });
                          }
                        }}
                        onError={(e) => {
                          setIsVideoPlaying(false);
                          // Automatic error state recovery: if a stale or image URL fails, retry once on the canonical stream
                          if (videoErrorRecoveryAttemptRef.current < 1) {
                            videoErrorRecoveryAttemptRef.current += 1;
                            const fallbackStream = isInterstellarActive
                              ? `${INTERSTELLAR_DOCKING_VIDEO_URL}?recover=${Date.now()}`
                              : effectiveStreamUrl !== videoObjectUrl
                                ? effectiveStreamUrl
                                : null;
                            if (fallbackStream) {
                              setVideoPlaybackError(null);
                              setVideoObjectUrl(fallbackStream);
                              return;
                            }
                          }
                          const mediaErr = e.currentTarget.error;
                          const detail =
                            mediaErr?.message?.trim() ||
                            (mediaErr?.code === 4
                              ? 'Unsupported media format or codec in this player.'
                              : 'Unable to decode video stream in this player.');
                          setVideoPlaybackError(detail);
                        }}
                        onTimeUpdate={(e) => setCurrentPlayerTime(e.currentTarget.currentTime)}
                        onLoadedMetadata={(e) => {
                          const el = e.currentTarget;
                          setVideoPlaybackError(null);
                          videoErrorRecoveryAttemptRef.current = 0;
                          if (el.duration && Number.isFinite(el.duration)) {
                            setVideoDuration(el.duration);
                          }

                          // Pull resolution, frame rate, and MIME type from the loaded video element
                          const width = isInterstellarActive
                            ? Math.max(el.videoWidth || 0, 1920)
                            : el.videoWidth || 1146;
                          const height = isInterstellarActive
                            ? Math.max(el.videoHeight || 0, 1080)
                            : el.videoHeight || 480;
                        let detectedFps =
                          effectiveStreamUrl === DEFAULT_SAMPLE_VIDEO_URL || isInterstellarActive
                            ? 24
                            : 30;
                        try {
                          const streamEl = el as HTMLVideoElement & {
                            captureStream?: () => MediaStream;
                          };
                          const trackFps = streamEl
                            .captureStream?.()
                            ?.getVideoTracks?.()?.[0]
                            ?.getSettings?.()?.frameRate;
                          if (typeof trackFps === 'number' && trackFps > 0) {
                            detectedFps = Math.round(trackFps);
                          }
                        } catch {
                          // Use default cinema/broadcast frame rate when captureStream is idle
                        }

                        const mimeType = inferVideoMimeType(
                          effectiveStreamUrl || videoFilename || el.currentSrc,
                          videoFile?.type || resolvedStream.mimeType
                        );
                        setLoadedVideoMetadata({
                          width,
                          height,
                          frameRate: detectedFps,
                          mimeType,
                        });

                        if (
                          effectiveStreamUrl === DEFAULT_SAMPLE_VIDEO_URL ||
                          isInterstellarActive
                        ) {
                          el.currentTime = 0;
                          setCurrentPlayerTime(0);
                        }
                        if (
                          pendingDemoAutoplayRef.current &&
                          (pendingDemoAutoplayRef.current === videoObjectUrl ||
                            pendingDemoAutoplayRef.current === effectiveStreamUrl.split('?')[0])
                        ) {
                          pendingDemoAutoplayRef.current = null;
                          el.play().catch(() => {
                            el.muted = true;
                            el.play().catch(() => {});
                          });
                        }
                      }}
                      className="w-full aspect-video max-h-[340px] object-contain bg-black transition-[filter] duration-150"
                    />
                    </>
                  ) : frames[0] || activeTracePreviewImageUrl || resolvedStream.posterUrl ? (
                    <div className="relative aspect-video max-h-[340px] w-full bg-black flex flex-col justify-between overflow-hidden">
                      <img
                        src={
                          frames.find(
                            (f) => Math.abs(f.timestamp - currentPlayerTime) < 2.5
                          )?.dataUrl ||
                          frames[0]?.dataUrl ||
                          activeTracePreviewImageUrl ||
                          resolvedStream.posterUrl ||
                          INTERSTELLAR_DOCKING_FALLBACK_PREVIEW_URL
                        }
                        alt={`Active preview for ${videoFilename}`}
                        data-testid="source-monitor-restored-media-preview"
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          const imgEl = e.currentTarget;
                          if (!imgEl.src.endsWith('/sample/gargantua.jpg')) {
                            imgEl.src = '/sample/gargantua.jpg';
                          }
                        }}
                        style={{ filter: getHighContrastVideoFilter(isHighContrast) }}
                        className="w-full h-full object-contain transition-[filter] duration-150"
                      />
                      {(interstellarFallbackHint || videoPlaybackError) && (
                        <div
                          data-testid={
                            videoPlaybackError
                              ? 'video-playback-error-hint'
                              : 'interstellar-fallback-hint'
                          }
                          className="absolute bottom-2.5 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-[#0B0C0E]/90 border border-[#D4A853]/45 text-[11px] font-mono text-[#E5A93C] backdrop-blur-xs flex items-center gap-2 whitespace-nowrap"
                        >
                          <span>{videoPlaybackError || interstellarFallbackHint}</span>
                          {videoPlaybackError && effectiveStreamUrl && (
                            <button
                              type="button"
                              data-testid="video-playback-retry-btn"
                              onClick={() => {
                                videoErrorRecoveryAttemptRef.current = 0;
                                setVideoPlaybackError(null);
                                const cleanBase = effectiveStreamUrl.split('?')[0];
                                pendingDemoAutoplayRef.current = cleanBase;
                                setVideoObjectUrl(`${cleanBase}?retry=${Date.now()}`);
                              }}
                              className="px-2 py-0.5 rounded bg-[#D97757] hover:bg-[#E28769] text-[#141311] font-semibold text-[10px] transition-colors cursor-pointer"
                            >
                              Retry Stream
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div
                      data-testid="empty-video-dropzone"
                      className="relative flex-1 min-h-[340px] w-full bg-[#0B0C0E] flex flex-col items-center justify-center text-center p-6 sm:p-8 gap-3.5 border-2 border-dashed border-[#383530] hover:border-[#D97757]/65 transition-colors"
                    >
                      <div className="w-12 h-12 rounded-2xl bg-[#D97757]/15 border border-[#D97757]/40 flex items-center justify-center text-[#D97757]">
                        <Film className="w-5 h-5" />
                      </div>
                      <div className="space-y-1 max-w-md">
                        <p className="text-sm sm:text-base font-serif-editorial font-semibold text-[#ECEAE4]">
                          Drop a video clip here to inspect keyframes
                        </p>
                        <p className="text-xs text-[#A6A29A]">
                          Supports .mp4, .mov, and .webm · 100% local HTML5 keyframe extraction &amp; reverse video search.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center justify-center gap-2.5">
                        <label
                          htmlFor="video-upload-input"
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#141311] bg-[#D97757] hover:bg-[#E28769] rounded-md cursor-pointer transition-colors shadow"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>Upload Video (.mp4, .mov, .webm)</span>
                        </label>
                      </div>
                    </div>
                  );
                })()}
              </motion.div>

              {/* Simple AI Check Strip below Video Player when AI Check is enabled */}
              {isVideoPlayerHeatmapOverlayEnabled && (videoObjectUrl || frames.length > 0) && (
                <div
                  data-testid="video-player-points-of-concern-bar"
                  className={`px-4 sm:px-5 py-2.5 border-t flex flex-wrap items-center justify-between gap-2 text-xs ${
                    videoPlayerAnomalyOverlay.pointsOfConcern.length > 0
                      ? 'bg-[#151213] border-rose-500/35'
                      : 'bg-[#131715] border-emerald-500/30'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    {videoPlayerAnomalyOverlay.pointsOfConcern.length > 0 ? (
                      <span className="inline-flex items-center gap-1.5 text-rose-200 font-semibold">
                        <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                        <span>
                          AI Check: {videoPlayerAnomalyOverlay.pointsOfConcern.length} suspicious frame
                          {videoPlayerAnomalyOverlay.pointsOfConcern.length === 1 ? '' : 's'} found
                        </span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-emerald-200 font-semibold">
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span>
                          AI Check: Verified Authentic · 0 suspicious frames (no synthetic artifacts or false positives)
                        </span>
                      </span>
                    )}

                    {videoPlayerAnomalyOverlay.pointsOfConcern.map((poc, idx) => {
                      const isActive =
                        videoPlayerAnomalyOverlay.activePointOfConcern?.id === poc.id;
                      return (
                        <button
                          key={poc.id}
                          type="button"
                          data-testid={`video-player-jump-anomaly-btn-${idx}`}
                          onClick={() => handleJumpToTimestamp(poc.timestamp, poc.frameId)}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-mono border transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-rose-500 text-[#141311] border-rose-300 font-bold'
                              : 'bg-[#1F181A] hover:bg-rose-500/25 border-rose-500/50 text-rose-200'
                          }`}
                        >
                          <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
                          <span>
                            Frame #{String(poc.frameNumber).padStart(2, '0')} ({poc.formattedTime} · {poc.combinedAnomalyRiskScore}% AI)
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <a
                    href="#forensic-anomaly-section"
                    className={`text-[11px] font-mono underline underline-offset-4 ${
                      videoPlayerAnomalyOverlay.pointsOfConcern.length > 0
                        ? 'text-rose-300 hover:text-rose-200'
                        : 'text-emerald-300 hover:text-emerald-200'
                    }`}
                  >
                    Open AI Detector ↓
                  </a>
                </div>
              )}

              {/* Persistent Saved Forensic Zoom Snapshots Strip below Source Monitor Viewport */}
              {frames.some((f) => Array.isArray(f.zoomSnapshots) && f.zoomSnapshots.length > 0) && (
                <div
                  data-testid="source-monitor-zoom-snapshots-strip"
                  className="px-3.5 sm:px-5 py-2.5 bg-[#141311] border-t border-sky-500/35 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                    <span className="inline-flex items-center gap-1.5 text-sky-300 font-semibold">
                      <ZoomIn className="w-3.5 h-3.5 text-sky-400" />
                      <span>
                        SAVED FORENSIC ZOOM SNAPSHOTS (
                        {frames.reduce((acc, f) => acc + (f.zoomSnapshots?.length || 0), 0)})
                      </span>
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[#A6A29A] text-[10px] hidden sm:inline">
                        Included in multi-page PDF dossier · Click any snapshot to jump to frame
                      </span>
                      <button
                        type="button"
                        onClick={handleExportPdfReport}
                        data-testid="zoom-snapshots-export-forensic-report-btn"
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#D97757]/20 hover:bg-[#D97757]/30 border border-[#D97757]/60 text-[10px] font-mono font-semibold text-[#F4E3DC] transition-colors cursor-pointer"
                      >
                        <Download className="w-3 h-3 text-[#D97757]" />
                        <span>Export Forensic Report (PDF)</span>
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
                    {frames.flatMap((f, fIdx) =>
                      (f.zoomSnapshots || []).map((snap) => (
                        <div
                          key={snap.id}
                          data-testid={`source-monitor-zoom-snapshot-card-${snap.id}`}
                          className="shrink-0 w-44 rounded bg-[#1A1917] border border-[#312F2B] hover:border-sky-400/60 overflow-hidden flex items-center gap-2 p-1.5 transition-colors"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setCurrentPlayerTime(f.timestamp);
                              if (videoRef.current) {
                                videoRef.current.currentTime = f.timestamp;
                              }
                              setHighlightedKeyframeId(f.id);
                            }}
                            className="w-14 h-10 rounded bg-black border border-[#2A2824] overflow-hidden shrink-0 cursor-pointer"
                          >
                            <img
                              src={snap.dataUrl}
                              alt={snap.label}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          </button>
                          <div className="min-w-0 flex-1 space-y-0.5 text-[10px] font-mono">
                            <p className="text-sky-300 font-semibold truncate">
                              Frame #{String(fIdx + 1).padStart(2, '0')} · {f.formattedTime}
                            </p>
                            <p className="text-[#ECEAE4] truncate">
                              {snap.zoomFactor}× @ X:{Math.round(snap.normX * 100)}% Y:
                              {Math.round(snap.normY * 100)}%
                            </p>
                            <p className="text-[#A6A29A] text-[9px]">
                              {snap.width}×{snap.height} px
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteZoomSnapshot(f.id, snap.id)}
                            aria-label={`Remove saved zoom snapshot ${snap.label}`}
                            className="p-1 text-[#A6A29A] hover:text-rose-400 self-start cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* Scrubber Timeline Slider + Visual Bookmark Indicators + Bookmark & Capture Buttons */}
              {hasLoadedVideo && (
              <div
                data-testid="source-monitor-scrubber-section"
                className="px-3.5 sm:px-5 py-3 sm:py-3.5 border-t border-[#312F2B] flex flex-col gap-2.5 bg-[#1A1917]"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex-1 min-w-[200px] flex items-center gap-3">
                    <button
                      type="button"
                      onClick={handleTogglePlayPause}
                      data-testid="scrubber-play-pause-btn"
                      aria-label={isVideoPlaying ? 'Pause video' : 'Play video'}
                      className="p-1.5 rounded bg-[#22211E] hover:bg-[#2C2A26] border border-[#3E3B36] text-[#ECEAE4] hover:text-[#D97757] transition-colors shrink-0"
                    >
                      {isVideoPlaying ? (
                        <Pause className="w-3.5 h-3.5 text-[#D97757]" />
                      ) : (
                        <Play className="w-3.5 h-3.5 text-[#D97757]" />
                      )}
                    </button>

                    {/* Scrubber Slider Track with Visual Trim Range Highlight, Keyframe Snap Ticks & Bookmark Indicators */}
                    <div className="relative flex-1 flex items-center py-2">
                      {/* Visual Trim Range Highlight Bar on Scrubber */}
                      {isTrimEnabled && (
                        <div
                          data-testid="scrubber-trim-range-highlight"
                          style={{
                            left: `${Math.max(0, Math.min(98, (Math.min(trimStartTime, trimEndTime) / Math.max(1, videoDuration)) * 100))}%`,
                            width: `${Math.max(2, Math.min(100, (Math.abs(trimEndTime - trimStartTime) / Math.max(1, videoDuration)) * 100))}%`,
                          }}
                          className="absolute top-1 bottom-1 rounded bg-[#D97757]/30 border-l-2 border-r-2 border-[#D97757] pointer-events-none z-5"
                        />
                      )}
                      <input
                        type="range"
                        aria-label="Scrub video timeline timestamp"
                        min={0}
                        max={Math.max(1, Number(videoDuration.toFixed(1)))}
                        step={0.1}
                        value={Math.min(currentPlayerTime, videoDuration)}
                        onChange={(e) => {
                          const nextTime = parseFloat(e.target.value);
                          const snapResult = findNearestKeyframeForScrubber({
                            targetTimestamp: nextTime,
                            frames,
                            snapEnabled: isSnapToNearestKeyframe,
                          });
                          const targetTs = snapResult.snappedTimestamp;
                          setCurrentPlayerTime(targetTs);
                          if (videoRef.current) {
                            videoRef.current.currentTime = targetTs;
                          }
                          if (snapResult.nearestFrame) {
                            setHighlightedKeyframeId(snapResult.nearestFrame.id);
                          }
                        }}
                        className="w-full accent-[#D97757] cursor-pointer relative z-10"
                      />

                      {/* Extracted Keyframe Snap Tick Markers on the Scrubber Track */}
                      <div
                        data-testid="scrubber-keyframe-ticks"
                        className="absolute inset-x-1 bottom-0.5 h-1.5 pointer-events-none z-15"
                      >
                        {frames.map((frame, fIdx) => {
                          const pct = Math.min(
                            98.5,
                            Math.max(1.5, (frame.timestamp / Math.max(1, videoDuration)) * 100)
                          );
                          const isFrameActive = activeHighlightedFrameId === frame.id;
                          return (
                            <span
                              key={frame.id}
                              data-testid={`scrubber-keyframe-tick-${fIdx}`}
                              style={{ left: `${pct}%` }}
                              className={`absolute bottom-0 -translate-x-1/2 rounded-full transition-all ${
                                isFrameActive
                                  ? 'w-1.5 h-2 bg-[#D97757] ring-2 ring-[#D97757]/40'
                                  : 'w-1 h-1.5 bg-[#ECEAE4]/55'
                              }`}
                            />
                          );
                        })}
                      </div>

                      {/* Visual Bookmark Indicator Pins on the Scrubber Track with Hover Tooltip (Frame Label + Thumbnail Preview) */}
                      <div
                        data-testid="scrubber-bookmark-indicators"
                        className="absolute inset-x-1 top-0 bottom-0 pointer-events-none z-20"
                      >
                        {bookmarks.map((bm, idx) => {
                          const pct = Math.min(
                            98.5,
                            Math.max(1.5, (bm.timestamp / Math.max(1, videoDuration)) * 100)
                          );
                          const preview = resolveBookmarkTooltipPreview({
                            bookmark: bm,
                            frames,
                            fallbackThumbnailUrl: getSamplePosterForTime(bm.timestamp),
                          });
                          const isHovered = hoveredBookmarkId === bm.id;
                          // Clamp horizontal alignment so tooltips near 0% or 100% stay inside the monitor
                          const tooltipAlignClass =
                            pct < 18
                              ? 'left-0 translate-x-0'
                              : pct > 82
                                ? 'right-0 translate-x-0'
                                : 'left-1/2 -translate-x-1/2';

                          return (
                            <div
                              key={bm.id}
                              style={{ left: `${pct}%` }}
                              className="pointer-events-auto absolute -top-1.5 -translate-x-1/2 group flex flex-col items-center"
                              onMouseEnter={() => setHoveredBookmarkId(bm.id)}
                              onMouseLeave={() =>
                                setHoveredBookmarkId((prev) => (prev === bm.id ? null : prev))
                              }
                            >
                              {/* Hover Tooltip: Small Thumbnail Preview + Frame Label + Timestamp */}
                              <div
                                role="tooltip"
                                data-testid={`scrubber-bookmark-tooltip-${idx}`}
                                className={`absolute bottom-full mb-2.5 ${tooltipAlignClass} z-40 w-48 p-2 rounded-md bg-[#141311]/96 border border-[#D97757] shadow-2xl pointer-events-none transition-all duration-150 ${
                                  isHovered
                                    ? 'opacity-100 translate-y-0 visible'
                                    : 'opacity-0 translate-y-1 invisible group-hover:opacity-100 group-hover:translate-y-0 group-hover:visible'
                                }`}
                              >
                                <div className="space-y-1.5">
                                  {preview.thumbnailUrl && (
                                    <div className="relative w-full h-20 rounded overflow-hidden bg-black border border-[#312F2B]">
                                      <img
                                        src={preview.thumbnailUrl}
                                        alt={preview.frameLabel}
                                        data-testid={`scrubber-bookmark-tooltip-thumb-${idx}`}
                                        referrerPolicy="no-referrer"
                                        className="w-full h-full object-cover"
                                      />
                                      <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-[#141311]/90 border border-[#3E3B36] text-[10px] font-mono text-[#D97757] font-semibold">
                                        TC {preview.formattedTime}
                                      </span>
                                    </div>
                                  )}
                                  <div className="space-y-0.5">
                                    <p
                                      data-testid={`scrubber-bookmark-tooltip-label-${idx}`}
                                      className="text-xs font-semibold text-[#ECEAE4] leading-snug line-clamp-2"
                                    >
                                      {preview.frameLabel}
                                    </p>
                                    <p className="text-[10px] font-mono text-[#A6A29A]">
                                      Bookmarked · {preview.dimensionsLabel}
                                    </p>
                                  </div>
                                </div>
                              </div>

                              <button
                                type="button"
                                data-testid={`scrubber-bookmark-pin-${idx}`}
                                onFocus={() => setHoveredBookmarkId(bm.id)}
                                onBlur={() =>
                                  setHoveredBookmarkId((prev) => (prev === bm.id ? null : prev))
                                }
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setCurrentPlayerTime(bm.timestamp);
                                  if (videoRef.current) {
                                    videoRef.current.currentTime = bm.timestamp;
                                  }
                                }}
                                aria-label={`Jump to bookmarked timestamp ${bm.formattedTime} (${preview.frameLabel})`}
                                className="flex flex-col items-center focus:outline-none"
                              >
                                <span className="w-2.5 h-2.5 rotate-45 rounded-[1px] bg-[#D97757] border border-[#141311] shadow-md group-hover:scale-125 group-hover:bg-[#F3A085] transition-transform" />
                                <span className="w-0.5 h-2.5 bg-[#D97757]/80" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <span className="text-xs font-mono text-[#ECEAE4] whitespace-nowrap">
                      {formatTimestamp(currentPlayerTime)} / {formatTimestamp(videoDuration)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {/* Seek to Nearest Keyframe Snap Toggle & Instant Action Button */}
                    <button
                      type="button"
                      disabled={frames.length === 0}
                      onClick={() => {
                        setIsSnapToNearestKeyframe((prev) => {
                          const next = !prev;
                          if (next) {
                            handleSeekToNearestKeyframe();
                          }
                          return next;
                        });
                      }}
                      data-testid="scrubber-seek-nearest-keyframe-btn"
                      aria-pressed={isSnapToNearestKeyframe}
                      aria-label="Seek to nearest keyframe when dragging the video scrubber"
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 disabled:opacity-45 ${
                        isSnapToNearestKeyframe
                          ? 'bg-[#2C2A26] border-[#D97757] text-[#ECEAE4] font-semibold'
                          : 'bg-[#22211E] hover:bg-[#2C2A26] border-[#3E3B36] text-[#A6A29A] hover:text-[#ECEAE4]'
                      }`}
                    >
                      <Crosshair className="w-3.5 h-3.5 text-[#D97757]" />
                      <span>
                        Nearest Keyframe
                        {nearestKeyframeResult.nearestFrame
                          ? ` (${nearestKeyframeResult.nearestFrame.formattedTime})`
                          : ''}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={isReadOnlySharedView}
                      onClick={handleBookmarkCurrentTimestamp}
                      data-testid="scrubber-bookmark-btn"
                      aria-label={`Bookmark current timestamp ${formatTimestamp(currentPlayerTime)}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#ECEAE4] bg-[#22211E] hover:bg-[#2C2A26] disabled:opacity-45 border border-[#D97757]/60 rounded-md transition-colors whitespace-nowrap shrink-0"
                    >
                      <Bookmark className="w-3.5 h-3.5 text-[#D97757] fill-[#D97757]/30" />
                      <span>
                        {bookmarkAddedNotice || `Bookmark (${formatTimestamp(currentPlayerTime)})`}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={isReadOnlySharedView}
                      onClick={handleCaptureCurrentFrame}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#ECEAE4] bg-[#22211E] hover:bg-[#2C2A26] disabled:opacity-45 border border-[#3E3B36] rounded-md transition-colors whitespace-nowrap shrink-0"
                    >
                      <Camera className="w-3.5 h-3.5 text-[#D97757]" />
                      <span>+ Capture Frame</span>
                    </button>
                  </div>
                </div>

                {/* Trim Video Analysis Range Control Deck (Defines Start & End Timestamps & Clips Stream Input for Gemini Detective) */}
                {(isTrimPanelOpen || isTrimEnabled) && (() => {
                  const normTrim = normalizeVideoTrimRange({
                    enabled: isTrimEnabled,
                    startTime: trimStartTime,
                    endTime: trimEndTime,
                    duration: videoDuration,
                  });
                  const clippedPreview = filterAndClipFramesForTrimRange({
                    frames: frames.filter((f) => f.selected),
                    trimRange: {
                      enabled: isTrimEnabled,
                      startTime: normTrim.startTime,
                      endTime: normTrim.endTime,
                    },
                    duration: videoDuration,
                  });

                  return (
                    <div
                      data-testid="source-monitor-trim-panel"
                      className="mt-1 p-3.5 rounded-md bg-[#141311] border border-[#D97757]/50 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Scissors className="w-3.5 h-3.5 text-[#D97757]" />
                          <span className="text-xs font-semibold text-[#ECEAE4]">
                            Trim Video Search Range
                          </span>
                          <span
                            data-testid="trim-range-summary-badge"
                            className="px-2 py-0.5 rounded bg-[#D97757]/15 border border-[#D97757]/40 text-[11px] font-mono text-[#D97757] font-semibold"
                          >
                            {normTrim.formattedStart} – {normTrim.formattedEnd} ({normTrim.clipDuration}s · {normTrim.coveragePercent}% of stream · {clippedPreview.clippedFrames.length} frame{clippedPreview.clippedFrames.length === 1 ? '' : 's'})
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          <label className="inline-flex items-center gap-1.5 text-xs font-mono text-[#ECEAE4] cursor-pointer">
                            <input
                              type="checkbox"
                              data-testid="trim-enable-checkbox"
                              checked={isTrimEnabled}
                              onChange={(e) => setIsTrimEnabled(e.target.checked)}
                              className="accent-[#D97757] rounded-xs"
                            />
                            <span>Clip Stream Active</span>
                          </label>
                          <button
                            type="button"
                            onClick={() => setIsTrimPanelOpen(false)}
                            aria-label="Hide Trim Video controls"
                            className="text-[#A6A29A] hover:text-[#ECEAE4] p-0.5"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {/* Start Timestamp (In-Point) */}
                        <div className="p-2.5 rounded bg-[#1A1917] border border-[#2A2824] space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <label
                              htmlFor="trim-start-input"
                              className="text-[11px] font-mono text-[#A6A29A]"
                            >
                              START TIMESTAMP (IN-POINT)
                            </label>
                            <span className="text-xs font-mono font-semibold text-[#D97757]">
                              TC {normTrim.formattedStart}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <input
                              id="trim-start-input"
                              data-testid="trim-start-input"
                              type="number"
                              min={0}
                              max={Math.max(0, Number((normTrim.endTime - 0.5).toFixed(1)))}
                              step={0.5}
                              value={trimStartTime}
                              onChange={(e) => {
                                const val = parseFloat(e.target.value);
                                if (!Number.isFinite(val)) return;
                                const nextStart = Math.max(
                                  0,
                                  Math.min(videoDuration - 0.5, Number(val.toFixed(1)))
                                );
                                setTrimStartTime(nextStart);
                                setIsTrimEnabled(true);
                                if (nextStart >= trimEndTime) {
                                  setTrimEndTime(
                                    Math.min(videoDuration, Number((nextStart + 5).toFixed(1)))
                                  );
                                }
                              }}
                              className="w-24 px-2 py-1 rounded bg-[#141311] border border-[#312F2B] text-xs font-mono text-[#ECEAE4] focus:outline-none focus:border-[#D97757]"
                            />
                            <input
                              type="range"
                              aria-label="Trim start timestamp slider"
                              min={0}
                              max={Math.max(1, Number(videoDuration.toFixed(1)))}
                              step={0.5}
                              value={normTrim.startTime}
                              onChange={(e) => {
                                const val = parseFloat(e.target.value);
                                setTrimStartTime(val);
                                setIsTrimEnabled(true);
                                if (val >= trimEndTime) {
                                  setTrimEndTime(
                                    Math.min(videoDuration, Number((val + 5).toFixed(1)))
                                  );
                                }
                              }}
                              className="flex-1 accent-[#D97757] cursor-pointer"
                            />
                            <button
                              type="button"
                              data-testid="trim-set-start-playhead-btn"
                              onClick={() => {
                                const nextStart = Number(
                                  Math.max(0, Math.min(videoDuration - 0.5, currentPlayerTime)).toFixed(1)
                                );
                                setTrimStartTime(nextStart);
                                setIsTrimEnabled(true);
                                if (nextStart >= trimEndTime) {
                                  setTrimEndTime(
                                    Math.min(videoDuration, Number((nextStart + 10).toFixed(1)))
                                  );
                                }
                              }}
                              className="px-2 py-1 rounded bg-[#22211E] hover:bg-[#2C2A26] border border-[#3E3B36] text-[11px] font-mono text-[#ECEAE4] whitespace-nowrap cursor-pointer"
                            >
                              [ Set In ({formatTimestamp(currentPlayerTime)})
                            </button>
                          </div>
                        </div>

                        {/* End Timestamp (Out-Point) */}
                        <div className="p-2.5 rounded bg-[#1A1917] border border-[#2A2824] space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <label
                              htmlFor="trim-end-input"
                              className="text-[11px] font-mono text-[#A6A29A]"
                            >
                              END TIMESTAMP (OUT-POINT)
                            </label>
                            <span className="text-xs font-mono font-semibold text-[#D97757]">
                              TC {normTrim.formattedEnd}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <input
                              id="trim-end-input"
                              data-testid="trim-end-input"
                              type="number"
                              min={Number((normTrim.startTime + 0.5).toFixed(1))}
                              max={Number(videoDuration.toFixed(1))}
                              step={0.5}
                              value={trimEndTime}
                              onChange={(e) => {
                                const val = parseFloat(e.target.value);
                                if (!Number.isFinite(val)) return;
                                const nextEnd = Math.max(
                                  0.5,
                                  Math.min(videoDuration, Number(val.toFixed(1)))
                                );
                                setTrimEndTime(nextEnd);
                                setIsTrimEnabled(true);
                                if (nextEnd <= trimStartTime) {
                                  setTrimStartTime(
                                    Math.max(0, Number((nextEnd - 5).toFixed(1)))
                                  );
                                }
                              }}
                              className="w-24 px-2 py-1 rounded bg-[#141311] border border-[#312F2B] text-xs font-mono text-[#ECEAE4] focus:outline-none focus:border-[#D97757]"
                            />
                            <input
                              type="range"
                              aria-label="Trim end timestamp slider"
                              min={0}
                              max={Math.max(1, Number(videoDuration.toFixed(1)))}
                              step={0.5}
                              value={normTrim.endTime}
                              onChange={(e) => {
                                const val = parseFloat(e.target.value);
                                setTrimEndTime(val);
                                setIsTrimEnabled(true);
                                if (val <= trimStartTime) {
                                  setTrimStartTime(
                                    Math.max(0, Number((val - 5).toFixed(1)))
                                  );
                                }
                              }}
                              className="flex-1 accent-[#D97757] cursor-pointer"
                            />
                            <button
                              type="button"
                              data-testid="trim-set-end-playhead-btn"
                              onClick={() => {
                                const nextEnd = Number(
                                  Math.max(0.5, Math.min(videoDuration, currentPlayerTime)).toFixed(1)
                                );
                                setTrimEndTime(nextEnd);
                                setIsTrimEnabled(true);
                                if (nextEnd <= trimStartTime) {
                                  setTrimStartTime(
                                    Math.max(0, Number((nextEnd - 10).toFixed(1)))
                                  );
                                }
                              }}
                              className="px-2 py-1 rounded bg-[#22211E] hover:bg-[#2C2A26] border border-[#3E3B36] text-[11px] font-mono text-[#ECEAE4] whitespace-nowrap cursor-pointer"
                            >
                              Set Out ] ({formatTimestamp(currentPlayerTime)})
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="text-[11px] font-mono text-[#A6A29A]">
                          {trimFeedbackNotice ? (
                            <span className="text-emerald-400 font-semibold">
                              {trimFeedbackNotice}
                            </span>
                          ) : (
                            <span>
                              Video search will focus on keyframes &amp; clip range between{' '}
                              <strong className="text-[#ECEAE4]">{normTrim.formattedStart}</strong> and{' '}
                              <strong className="text-[#ECEAE4]">{normTrim.formattedEnd}</strong>.
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            data-testid="trim-select-in-range-btn"
                            onClick={() => {
                              setIsTrimEnabled(true);
                              setFrames((prev) =>
                                prev.map((f) => ({
                                  ...f,
                                  selected:
                                    f.timestamp >= normTrim.startTime - 0.05 &&
                                    f.timestamp <= normTrim.endTime + 0.05,
                                }))
                              );
                              setTrimFeedbackNotice(
                                `Selected keyframes inside ${normTrim.formattedStart} – ${normTrim.formattedEnd}`
                              );
                              setTimeout(() => setTrimFeedbackNotice(null), 2600);
                            }}
                            className="px-2.5 py-1 rounded bg-[#22211E] hover:bg-[#2C2A26] border border-[#3E3B36] text-xs font-medium text-[#ECEAE4] cursor-pointer"
                          >
                            Select Frames in Range
                          </button>

                          <button
                            type="button"
                            data-testid="trim-extract-range-btn"
                            disabled={isExtracting}
                            onClick={async () => {
                              setIsTrimEnabled(true);
                              if (videoObjectUrl) {
                                const isSample = videoObjectUrl === DEFAULT_SAMPLE_VIDEO_URL;
                                await runSmartAutoExtraction(
                                  videoObjectUrl,
                                  frameCountOption,
                                  isSample,
                                  loadedVideoMetadata.mimeType,
                                  searchMode,
                                  {
                                    enabled: true,
                                    startTime: normTrim.startTime,
                                    endTime: normTrim.endTime,
                                  }
                                );
                              }
                              setTrimFeedbackNotice(
                                `Clipped analysis range to ${normTrim.formattedStart} – ${normTrim.formattedEnd}`
                              );
                              setTimeout(() => setTrimFeedbackNotice(null), 2600);
                            }}
                            className="px-2.5 py-1 rounded bg-[#D97757] hover:bg-[#E28769] text-[#141311] text-xs font-semibold cursor-pointer"
                          >
                            Apply Trim &amp; Clip Stream
                          </button>

                          <button
                            type="button"
                            data-testid="trim-reset-btn"
                            onClick={async () => {
                              setIsTrimEnabled(false);
                              setTrimStartTime(0);
                              setTrimEndTime(Number(videoDuration.toFixed(1)));
                              setFrames((prev) => prev.map((f) => ({ ...f, selected: true })));
                              if (videoObjectUrl) {
                                const isSample = videoObjectUrl === DEFAULT_SAMPLE_VIDEO_URL;
                                await runSmartAutoExtraction(
                                  videoObjectUrl,
                                  frameCountOption,
                                  isSample,
                                  loadedVideoMetadata.mimeType,
                                  searchMode,
                                  { enabled: false, startTime: 0, endTime: videoDuration }
                                );
                              }
                            }}
                            className="px-2.5 py-1 rounded bg-[#1A1917] hover:bg-[#2C2A26] border border-[#312F2B] text-xs text-[#A6A29A] hover:text-[#ECEAE4] cursor-pointer"
                          >
                            Reset Full Timeline
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* Bookmarked Timestamps Strip on Scrubber (also triggers the thumbnail + label tooltip on hover) */}
                {bookmarks.length > 0 && (
                  <div
                    data-testid="scrubber-bookmarks-bar"
                    className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#2A2824]"
                  >
                    <span className="text-[11px] font-mono text-[#A6A29A] mr-1">
                      Bookmarks ({bookmarks.length}):
                    </span>
                    {bookmarks.map((bm, idx) => {
                      const preview = resolveBookmarkTooltipPreview({
                        bookmark: bm,
                        frames,
                        fallbackThumbnailUrl: getSamplePosterForTime(bm.timestamp),
                      });
                      const isChipHovered = hoveredBookmarkId === bm.id;
                      return (
                        <div
                          key={bm.id}
                          data-testid={`scrubber-bookmark-chip-${idx}`}
                          onMouseEnter={() => setHoveredBookmarkId(bm.id)}
                          onMouseLeave={() =>
                            setHoveredBookmarkId((prev) => (prev === bm.id ? null : prev))
                          }
                          className="relative group inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#141311] border border-[#312F2B] hover:border-[#D97757]/60 text-[11px] font-mono text-[#ECEAE4] transition-colors"
                        >
                          <button
                            type="button"
                            onFocus={() => setHoveredBookmarkId(bm.id)}
                            onBlur={() =>
                              setHoveredBookmarkId((prev) => (prev === bm.id ? null : prev))
                            }
                            onClick={() => {
                              setCurrentPlayerTime(bm.timestamp);
                              if (videoRef.current) {
                                videoRef.current.currentTime = bm.timestamp;
                              }
                            }}
                            className="inline-flex items-center gap-1.5 hover:text-[#D97757] transition-colors"
                          >
                            {preview.thumbnailUrl && (
                              <img
                                src={preview.thumbnailUrl}
                                alt={preview.frameLabel}
                                referrerPolicy="no-referrer"
                                className="w-5 h-3.5 object-cover rounded-[2px] border border-[#312F2B] shrink-0"
                              />
                            )}
                            <Bookmark className="w-2.5 h-2.5 text-[#D97757] fill-[#D97757] shrink-0" />
                            <span>TC {bm.formattedTime}</span>
                            <span className="text-[#A6A29A] font-sans truncate max-w-[130px]">
                              · {preview.frameLabel}
                            </span>
                          </button>
                          {!isReadOnlySharedView && (
                            <button
                              type="button"
                              onClick={() => handleRemoveBookmark(bm.id)}
                              aria-label={`Remove bookmark ${bm.formattedTime}`}
                              className="text-[#A6A29A] hover:text-rose-400 ml-0.5"
                            >
                              <X className="w-2.5 h-2.5" />
                            </button>
                          )}

                          {/* Floating Thumbnail + Frame Label Popover when hovering the chip */}
                          {isChipHovered && (
                            <div
                              data-testid={`scrubber-bookmark-chip-tooltip-${idx}`}
                              className="hidden sm:block absolute bottom-full left-0 mb-2 z-40 w-48 p-2 rounded-md bg-[#141311]/96 border border-[#D97757] shadow-2xl pointer-events-none"
                            >
                              {preview.thumbnailUrl && (
                                <img
                                  src={preview.thumbnailUrl}
                                  alt={preview.frameLabel}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-20 object-cover rounded border border-[#312F2B] mb-1.5 bg-black"
                                />
                              )}
                              <p className="text-xs font-sans font-semibold text-[#ECEAE4] leading-snug">
                                {preview.frameLabel}
                              </p>
                              <p className="text-[10px] font-mono text-[#D97757]">
                                TC {preview.formattedTime} · {preview.dimensionsLabel}
                              </p>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
              )}

              {/* D3-Based Visual Similarity Heatmap directly under the Video Scrubber (Shown only when DevTools unlocked & telemetry enabled) */}
              {isDevUnlocked && showDevTelemetry && (
                <D3ScrubberHeatmap
                  videoDuration={videoDuration}
                  currentPlayerTime={currentPlayerTime}
                  lensMatches={lensMatches}
                  frames={frames}
                  onSeekToTimestamp={(ts) => {
                    setCurrentPlayerTime(ts);
                    if (videoRef.current) {
                      videoRef.current.currentTime = ts;
                    }
                  }}
                />
              )}
            </div>

            {/* Right 5 Columns: Clear Step-by-Step Reverse Video Search Control Deck */}
            <div className="lg:col-span-5 flex flex-col justify-between divide-y divide-[#312F2B]">
              {/* Step 1: Search Mode Switcher (Standard vs DeepSearch) */}
              <div
                data-testid="search-mode-panel"
                className="p-3.5 sm:p-5 space-y-3 bg-[#1A1917]/60"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="px-1.5 py-0.5 rounded bg-[#D97757]/15 border border-[#D97757]/40 text-[10px] font-mono font-bold text-[#D97757]">
                      STEP 1
                    </span>
                    <span className="text-xs font-semibold text-[#ECEAE4]">
                      Choose Search Depth
                    </span>
                  </div>
                  <span className="text-[11px] font-mono text-[#A6A29A]">
                    {searchMode === 'deepsearch'
                      ? 'Full 1%–99% Video Sweep'
                      : 'Fast 5%–95% Keyframe Scan'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#141311] border border-[#312F2B] rounded-md">
                  <button
                    type="button"
                    data-testid="mode-standard-btn"
                    onClick={() => handleSelectSearchMode('standard')}
                    className={`py-2 px-3 rounded-xs text-xs font-medium transition-colors cursor-pointer ${
                      searchMode === 'standard'
                        ? 'bg-[#2C2A26] text-[#ECEAE4] font-semibold'
                        : 'text-[#A6A29A] hover:text-[#ECEAE4]'
                    }`}
                  >
                    Standard Search
                  </button>
                  <button
                    type="button"
                    data-testid="mode-deepsearch-btn"
                    onClick={() => handleSelectSearchMode('deepsearch')}
                    className={`py-2 px-3 rounded-xs text-xs font-medium transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                      searchMode === 'deepsearch'
                        ? 'bg-[#D97757] text-[#141311] font-semibold'
                        : 'text-[#A6A29A] hover:text-[#ECEAE4]'
                    }`}
                  >
                    <Zap className="w-3.5 h-3.5 shrink-0" />
                    <span>DeepSearch (Full Clip)</span>
                  </button>
                </div>

                {/* DeepSearch Options */}
                {searchMode === 'deepsearch' && (
                  <div
                    data-testid="deepsearch-controls-panel"
                    className="p-3.5 rounded-md bg-[#141311] border border-[#D97757]/40 space-y-3"
                  >
                    <p className="text-xs text-[#A6A29A] leading-relaxed">
                      Scans the full video timeline (1%–99%) and checks every extracted frame for matching titles, scenes, and web links.
                    </p>

                    <button
                      type="button"
                      disabled={isExtracting}
                      data-testid="deepsearch-rescan-btn"
                      onClick={handleDeepSearchRescanAndAutoLabel}
                      className="w-full py-1.5 px-3 rounded bg-[#22211E] hover:bg-[#2C2A26] border border-[#3E3B36] hover:border-[#D97757]/60 text-xs font-medium text-[#ECEAE4] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Wand2 className="w-3.5 h-3.5 text-[#D97757]" />
                      <span>
                        {isExtracting
                          ? 'Scanning Full Timeline...'
                          : 'Re-Scan Full Timeline & Auto-Label'}
                      </span>
                    </button>
                  </div>
                )}
              </div>

              {/* Step 2: Auto-Extract Keyframe Count */}
              <div className="p-3.5 sm:p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="px-1.5 py-0.5 rounded bg-[#D97757]/15 border border-[#D97757]/40 text-[10px] font-mono font-bold text-[#D97757]">
                      STEP 2
                    </span>
                    <span className="text-xs font-semibold text-[#ECEAE4]">
                      Keyframes to Extract
                    </span>
                  </div>
                  <span className="text-[11px] font-mono text-[#A6A29A]">
                    {selectedFramesCount} of {frames.length} selected
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#141311] border border-[#312F2B] rounded-md">
                  {([3, 4, 6] as FrameCountOption[]).map((cnt) => {
                    const active = frameCountOption === cnt;
                    return (
                      <button
                        key={cnt}
                        type="button"
                        disabled={isExtracting}
                        onClick={() => handleFrameCountChange(cnt)}
                        title={
                          cnt === 6 && searchMode === 'deepsearch'
                            ? '6 Frames (Recommended for DeepSearch)'
                            : `${cnt} Frames`
                        }
                        className={`py-1.5 px-2 rounded-xs text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          active
                            ? 'bg-[#2C2A26] text-[#ECEAE4] font-semibold'
                            : 'text-[#A6A29A] hover:text-[#ECEAE4]'
                        }`}
                      >
                        {cnt} Frames
                      </button>
                    );
                  })}
                </div>

                {isExtracting && (
                  <div className="p-2.5 rounded-md bg-[#141311] border border-[#312F2B] flex items-center gap-2 text-xs text-[#D97757] font-mono">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                    <span className="truncate">{extractionStatusText}</span>
                  </div>
                )}
              </div>

              {/* Step 3: Search Options (or Full Engine A/B Controls when DevTools is unlocked) */}
              <div className="p-3.5 sm:p-5 flex-1 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="px-1.5 py-0.5 rounded bg-[#D97757]/15 border border-[#D97757]/40 text-[10px] font-mono font-bold text-[#D97757]">
                      STEP 3
                    </span>
                    <span className="text-xs font-semibold text-[#ECEAE4]">
                      {isDevToolsUnlocked ? 'Active Search Engines (DevTools)' : 'Search Options'}
                    </span>
                  </div>
                  {isDevToolsUnlocked && (
                    <button
                      type="button"
                      onClick={() => {
                        setSettingsInitialTab('general');
                        setIsSettingsOpen(true);
                      }}
                      className="inline-flex items-center gap-1 text-xs font-mono text-[#D97757] hover:text-[#E28769] underline underline-offset-4 cursor-pointer"
                    >
                      <Settings className="w-3 h-3" />
                      <span>API Keys &amp; Settings</span>
                    </button>
                  )}
                </div>

                <div className="divide-y divide-[#312F2B] border-t border-b border-[#312F2B]">
                  {isDevToolsUnlocked && (
                    <label className="py-2.5 flex items-start gap-3 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={enableGeminiEngine}
                        onChange={(e) => setEnableGeminiEngine(e.target.checked)}
                        className="mt-0.5 accent-[#D97757] rounded-xs"
                      />
                      <div className="space-y-0.5 text-xs">
                        <span className="font-semibold text-[#ECEAE4] block">
                          Engine A — AI Video Detective (Gemini + Google Search)
                        </span>
                        <p className="text-[#A6A29A] leading-relaxed">
                          Identifies title, creator, on-screen captions, quotes, and verified web links.
                        </p>
                      </div>
                    </label>
                  )}

                  {/* Full Video + Audio Option */}
                  <label
                    className={`py-3 flex items-start gap-3 text-xs ${
                      isClipUnder15MB
                        ? 'cursor-pointer'
                        : 'opacity-45 cursor-not-allowed'
                    }`}
                  >
                    <input
                      type="checkbox"
                      disabled={!isClipUnder15MB}
                      checked={analyzeFullVideoAudio && isClipUnder15MB}
                      onChange={(e) => setAnalyzeFullVideoAudio(e.target.checked)}
                      className="mt-0.5 accent-[#D97757] rounded-xs"
                    />
                    <div className="space-y-0.5">
                      <span className="font-semibold text-[#ECEAE4] block">
                        Include Audio &amp; Spoken Dialogue
                      </span>
                      <p className="text-[#A6A29A] leading-relaxed">
                        {isClipUnder15MB
                          ? 'Listens to dialogue, music, and motion alongside your keyframes (clips ≤ 15 MB).'
                          : 'Clip exceeds 15 MB — searching with extracted keyframes.'}
                      </p>
                    </div>
                  </label>

                  {isDevToolsUnlocked && (
                    <label className="py-2.5 flex items-start gap-3 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={enableLensEngine}
                        onChange={(e) => setEnableLensEngine(e.target.checked)}
                        className="mt-0.5 accent-[#D97757] rounded-xs"
                      />
                      <div className="space-y-0.5 text-xs">
                        <span className="font-semibold text-[#ECEAE4] block">
                          Engine B — Visual Frame Matcher (Google Lens / SerpApi)
                        </span>
                        <p className="text-[#A6A29A] leading-relaxed">
                          Finds exact, partial, and re-edited visual matches across YouTube, TikTok, Reddit, and news sites.
                        </p>
                      </div>
                    </label>
                  )}

                  {/* Auto-label keyframes option */}
                  <label className="py-3 flex items-start gap-3 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      data-testid="deepsearch-autolabel-toggle"
                      checked={autoLabelOnDeepSearch}
                      onChange={(e) => setAutoLabelOnDeepSearch(e.target.checked)}
                      className="mt-0.5 accent-[#D97757] rounded-xs"
                    />
                    <div className="space-y-0.5">
                      <span className="font-semibold text-[#ECEAE4] block">
                        Auto-Label Keyframes
                      </span>
                      <p className="text-[#A6A29A] leading-relaxed">
                        Automatically tags keyframes with detected scene descriptions and on-screen titles.
                      </p>
                    </div>
                  </label>
                </div>
              </div>

              {/* Primary Execute Search Button, Segmented Mode Selector (⚡ Auto | 🚀 Fast | 🔬 Deep) & Live Progress Bar */}
              <div className="p-3.5 sm:p-5 bg-[#1A1917] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-mono text-[#A6A29A]">
                    Hybrid Pipeline Mode:
                  </span>
                  <div
                    role="group"
                    aria-label="Workspace hybrid search mode selector"
                    data-testid="workspace-hybrid-mode-selector"
                    className="inline-flex items-center gap-0.5 p-0.5 rounded-md bg-[#141311] border border-[#312F2B]"
                  >
                    {(
                      [
                        { id: 'auto', label: 'Auto' },
                        { id: 'fast', label: 'Fast' },
                        { id: 'deep', label: 'Deep' },
                      ] as const
                    ).map((m) => {
                      const active = hybridSearchMode === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          data-testid={`workspace-hybrid-mode-${m.id}-btn`}
                          onClick={() => handleChangeHybridSearchMode(m.id)}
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
                </div>

                <button
                  type="button"
                  data-testid="run-search-pipeline-btn"
                  disabled={selectedFramesCount === 0}
                  onClick={() => handleRunSearchPipeline()}
                  className="w-full py-3 px-3 sm:px-4 rounded-md bg-[#D97757] hover:bg-[#E28769] disabled:opacity-40 text-xs sm:text-sm font-semibold text-[#141311] transition-colors flex items-center justify-center gap-2 shadow-md cursor-pointer text-center"
                >
                  {isSearching ? (
                    <BrandLogoMark size={18} spin />
                  ) : (
                    (searchMode === 'deepsearch' || hybridSearchMode === 'deep') && (
                      <Zap className="w-4 h-4 shrink-0" />
                    )
                  )}
                  <span className="truncate">
                    {isSearching
                      ? `Searching (${searchProgressPercent}% · ~${searchRemainingSeconds}s left)`
                      : hybridSearchMode === 'deep'
                        ? `Run Deep Forensic Trace (${selectedFramesCount} Keyframes)`
                        : hybridSearchMode === 'fast'
                          ? `Run Fast Pass Trace (${selectedFramesCount} Keyframes)`
                          : `Find Video Source · Auto Hybrid (${selectedFramesCount} Keyframes)`}
                  </span>
                </button>

                {isSearching && (
                  <div
                    data-testid="control-panel-search-progress"
                    className="p-3.5 rounded-xl bg-[#141311] border border-[#383530] space-y-2.5 transition-all duration-300"
                  >
                    <div className="flex items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="relative flex h-2.5 w-2.5 shrink-0">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#D97757] opacity-75" />
                          <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#D97757]" />
                        </span>
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              data-testid="control-panel-progress-step-badge"
                              className="px-1.5 py-0.5 rounded bg-[#24221F] border border-[#D97757]/50 text-[10px] font-mono font-semibold text-[#D97757] search-step-badge-pulse"
                            >
                              {searchStepInfo.stepBadgeText}
                            </span>
                            <span className="text-xs font-semibold text-[#ECEAE4] truncate">
                              {searchStepInfo.stepTitle}
                            </span>
                          </div>
                          <p className="text-[11px] font-mono text-[#A6A29A] truncate">
                            {searchStepInfo.detailMessage}
                          </p>
                        </div>
                      </div>
                      <span className="text-xs font-mono text-[#D97757] font-semibold tabular-nums shrink-0 animate-pulse">
                        {searchProgressPercent}% · ~{searchRemainingSeconds}s
                      </span>
                    </div>

                    {/* Smooth Continuous Overall Search Progress Bar */}
                    <div className="h-2 w-full rounded-full bg-[#24221F] overflow-hidden border border-[#312F2B]">
                      <div
                        data-testid="control-panel-overall-progress-fill"
                        style={{
                          width: `${Math.max(4, Math.min(100, searchProgressPercent))}%`,
                        }}
                        className="h-full rounded-full bg-gradient-to-r from-[#D97757] via-[#E5A93C] to-[#6B9E78] search-progress-bar-fill"
                      />
                    </div>

                    {/* Clean Segmented 4-Step Pipeline Track with Smooth Easing & Active Pulse */}
                    <div
                      data-testid="control-panel-progress-steps-grid"
                      className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-0.5"
                    >
                      {searchStepInfo.steps.map((st) => {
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
                          <div key={st.stepNumber} className="space-y-1">
                            <div className="h-1.5 w-full rounded-full bg-[#24221F] overflow-hidden">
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
                              className={`flex items-center justify-between text-[10px] font-mono truncate transition-colors duration-300 ${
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
                                <span>0{st.stepNumber} {st.shortLabel}</span>
                              </span>
                              {isDone && <Check className="w-2.5 h-2.5 text-[#6B9E78] shrink-0" />}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                <p className="text-[11px] font-mono text-[#A6A29A] text-center">
                  Press <kbd className="px-1.5 py-0.5 rounded bg-[#141311] border border-[#312F2B] text-[#ECEAE4]">Enter</kbd> to run search · Results update automatically below
                </p>
              </div>
            </div>
          </section>

          {/* Section 2: Horizontal Extracted Keyframes Filmstrip (shown only when a video is loaded) */}
          {hasLoadedVideo && (
          <Filmstrip
            frames={frames}
            videoFilename={videoFilename}
            geminiReport={geminiReport}
            lensMatches={lensMatches}
            onToggleSelect={handleToggleFrameSelect}
            onSelectAll={handleSelectAllFrames}
            onOpenCrop={(frame) => setCroppingFrame(frame)}
            onDeleteFrame={handleDeleteFrame}
            onBulkDeleteSelected={handleBulkDeleteSelectedFrames}
            onUpdateFrameLabel={handleUpdateFrameLabel}
            onBulkUpdateFrameLabels={handleBulkUpdateFrameLabels}
            onUpdateFrameAnnotations={handleUpdateFrameAnnotations}
            onDeleteZoomSnapshot={handleDeleteZoomSnapshot}
            onBatchApplyCrop={handleBatchApplyCrop}
            isCompareMode={isDevUnlocked ? isCompareMode : false}
            onToggleCompareMode={
              isDevUnlocked ? () => setIsCompareMode((prev) => !prev) : undefined
            }
            showDevTelemetry={isDevUnlocked && showDevTelemetry}
            highlightedFrameId={activeHighlightedFrameId}
            isAnomalyFlaggingEnabled={isAnomalyFlaggingEnabled}
            onToggleAnomalyFlagging={handleToggleGlobalAnomalyDetection}
            anomalyConfidenceThreshold={anomalyConfidenceThreshold}
            filterMode={filmstripFilterMode}
            onChangeFilterMode={setFilmstripFilterMode}
            onSeekToTimestamp={(ts) => {
              setCurrentPlayerTime(ts);
              if (videoRef.current) {
                videoRef.current.currentTime = ts;
              }
              const snap = findNearestKeyframeForScrubber({
                targetTimestamp: ts,
                frames,
                snapEnabled: true,
              });
              if (snap.nearestFrame) {
                setHighlightedKeyframeId(snap.nearestFrame.id);
              }
            }}
          />
          )}

          {/* Section 3: Results Dashboard & Utilities */}
          {showSearchResultsSection && (
          <ResultsDashboard
            geminiReport={geminiReport}
            lensMatches={lensMatches}
            frames={frames}
            videoDuration={videoDuration}
            geminiError={geminiError}
            lensError={lensError}
            isSearching={isSearching}
            searchStepText={searchStepText}
            searchProgressPercent={searchProgressPercent}
            searchRemainingSeconds={searchRemainingSeconds}
            onCopyMarkdown={handleCopyMarkdownReport}
            markdownCopied={markdownCopied}
            onExportPdf={handleExportPdfReport}
            onOpenSettings={() => {
              setSettingsInitialTab('general');
              setIsSettingsOpen(true);
            }}
            totalSelectedFrames={Math.max(1, selectedFramesCount)}
            videoFilename={videoFilename}
            searchMode={searchMode}
            searchesPerformedCount={searchesPerformedCount}
            isReadOnlySharedView={isReadOnlySharedView}
            onToggleReadOnlyPreview={() => setIsReadOnlySharedView((prev) => !prev)}
            bookmarks={bookmarks}
            onRemoveBookmark={handleRemoveBookmark}
            onSeekToTimestamp={(ts) => {
              setCurrentPlayerTime(ts);
              if (videoRef.current) {
                videoRef.current.currentTime = ts;
              }
            }}
            quotaTelemetry={computeGeminiQuotaTelemetry({
              recentRequestTimestampsMs: recentGeminiRequestTimestamps,
              dailyRequestsUsed: dailyGeminiRequestsUsed,
              rpmLimit: 15,
              dailyLimit: 250,
              nowMs: quotaClockNowMs,
              activeModel: 'gemini-4-hydrogen',
              rateLimitHits429,
              totalRetriesExecuted,
            })}
            taskQueue={searchTaskQueue}
            retryState={retryState}
            onRemoveQueuedTask={handleRemoveQueuedTask}
            onClearQueue={handleClearSearchQueue}
            onEnqueueCurrentSelection={() => handleRunSearchPipeline()}
            onResetQuotaCounters={handleResetQuotaCounters}
            isAnomalyFlaggingEnabled={isAnomalyFlaggingEnabled}
            onToggleAnomalyFlagging={handleToggleGlobalAnomalyDetection}
            anomalyConfidenceThreshold={anomalyConfidenceThreshold}
            onChangeAnomalyConfidenceThreshold={handleChangeAnomalyConfidenceThreshold}
            filmstripFilterMode={filmstripFilterMode}
            onChangeFilmstripFilterMode={setFilmstripFilterMode}
            restoredHistoryNotice={restoredHistoryNotice}
            onDismissRestoredHistoryNotice={() => setRestoredHistoryNotice(null)}
            activeTracePreviewImageUrl={activeTracePreviewImageUrl}
            activeTraceMediaType={activeTraceMediaType}
            currentPlayerTime={currentPlayerTime}
            showDevToolsMode={isDevToolsUnlocked}
            hybridSearchMode={hybridSearchMode}
            onChangeHybridSearchMode={handleChangeHybridSearchMode}
            streamingTelemetry={streamingTelemetry}
            localCacheMatch={localCacheMatch}
            onViewCachedResults={handleApplyLocalCachedMatch}
            onForceFreshTrace={() => handleRunSearchPipeline({ forceFresh: true })}
            onGoDeeperEscalation={() =>
              handleRunSearchPipeline({
                forceFresh: true,
                forceTier2Escalation: true,
                modeOverride: 'deep',
              })
            }
            onTriggerCluePivotSearch={(clueQuery) =>
              handleRunSearchPipeline({
                forceFresh: true,
                pivotClue: clueQuery,
              })
            }
          />
          )}
          </div>
        </main>
      </div>

      {/* Persistent Studio Footer with '?' Keyboard Shortcuts Help Icon */}
      <footer
        data-testid="studio-footer"
        className="px-3 sm:px-6 py-2 sm:py-2.5 bg-[#141311] border-t border-[#2A2824] flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 text-xs text-[#A6A29A] shrink-0"
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[#ECEAE4]">
            <BrandLogoMark size={13} />
            <span>FrameTrace Forensic Studio</span>
          </span>
          <span aria-hidden="true" className="text-[#3E3B36]">
            ·
          </span>
          {studioWorkstationMode === 'describe' ? (
            <span className="font-mono text-[11px]">
              Search Engine · Natural-Language Identification
            </span>
          ) : studioWorkstationMode === 'image' ? (
            <span className="font-mono text-[11px]">
              Reverse Image Search · Isolated Still-Image Workspace
            </span>
          ) : videoObjectUrl || frames.length > 0 ? (
            <>
              <span className="font-mono text-[11px]">
                {loadedVideoMetadata.width}×{loadedVideoMetadata.height} px · {loadedVideoMetadata.frameRate} fps ·{' '}
                {loadedVideoMetadata.mimeType}
              </span>
              <span aria-hidden="true" className="hidden sm:inline text-[#3E3B36]">
                ·
              </span>
              <span className="hidden sm:inline font-mono text-[11px]">
                {frames.length} Keyframes ({selectedFramesCount} Selected)
              </span>
            </>
          ) : (
            <span className="font-mono text-[11px]">
              Ready · Drop a video or image to begin
            </span>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          <span className="hidden md:inline text-[11px] font-mono text-[#A6A29A]">
            Press <kbd className="px-1.5 py-0.5 rounded bg-[#1A1917] border border-[#312F2B] text-[#ECEAE4]">?</kbd> for hotkeys
          </span>
          <button
            type="button"
            data-testid="footer-shortcuts-help-btn"
            onClick={() => setIsShortcutsModalOpen(true)}
            aria-label="Open Studio Keyboard Shortcuts Help (?)"
            title="Keyboard Shortcuts Reference (?)"
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#22211E] hover:bg-[#2C2A26] border border-[#D97757]/60 text-[#ECEAE4] hover:text-white text-xs font-mono transition-colors cursor-pointer shadow-sm"
          >
            <span className="w-4 h-4 rounded-full bg-[#D97757] text-[#141311] font-bold text-[11px] inline-flex items-center justify-center">
              ?
            </span>
            <HelpCircle className="w-3.5 h-3.5 text-[#D97757] hidden sm:inline" />
            <span>Keyboard Shortcuts</span>
          </button>
        </div>
      </footer>

      {/* Persistent Bottom-Right Mini-Player Overlay when Songs is unlocked and 'Songs' tab is not active */}
      {isSongsUnlocked && (
        <StudioMiniPlayerOverlay
          isVisible={studioWorkstationMode !== 'songs'}
          onMaximize={() => setStudioWorkstationMode('songs')}
          audioVolume={audioVolume}
          onChangeAudioVolume={handleChangeAudioVolume}
        />
      )}

      {/* Interactive Crop Modal */}
      {croppingFrame && (
        <CropModal
          frame={croppingFrame}
          onClose={() => setCroppingFrame(null)}
          onApplyCrop={handleApplyCrop}
          onResetOriginal={handleResetCrop}
        />
      )}

      {/* Studio Keyboard Shortcuts Reference Modal */}
      <KeyboardShortcutsModal
        isOpen={isShortcutsModalOpen}
        onClose={() => setIsShortcutsModalOpen(false)}
      />

      {/* Studio Settings Drawer (DevTools tab gated behind isDevUnlocked) */}
      <SettingsDrawer
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        serpApiKey={serpApiKey}
        onSaveSerpApiKey={handleSaveSerpApiKey}
        hasServerSerpApiKey={hasServerSerpApiKey}
        hasGeminiKey={hasGeminiKey}
        retentionPolicy={retentionPolicy}
        onChangeRetentionPolicy={handleChangeRetentionPolicy}
        isDevUnlocked={isDevUnlocked}
        initialTab={isDevUnlocked ? settingsInitialTab : 'general'}
        isHighContrast={isHighContrast}
        onToggleHighContrast={() => setIsHighContrast((prev) => !prev)}
        showDevTelemetry={isDevUnlocked && showDevTelemetry}
        onToggleDevTelemetry={() => setShowDevTelemetry((prev) => !prev)}
        isCompareMode={isDevUnlocked && isCompareMode}
        onToggleCompareMode={() => setIsCompareMode((prev) => !prev)}
        loadedVideoMetadata={loadedVideoMetadata}
        videoFilename={videoFilename}
        videoSizeBytes={videoSizeBytes}
        selectedFramesCount={selectedFramesCount}
        totalFramesCount={frames.length}
        onDownloadSessionJson={handleDownloadSessionJson}
        onBulkDeleteSelected={handleBulkDeleteSelectedFrames}
        onLoadSampleVideo={handleLoadBundledSampleVideo}
        isAutoSaveEnabled={isAutoSaveEnabled}
        onToggleAutoSave={handleToggleAutoSave}
        lastAutoSavedAt={lastAutoSavedAt}
        onManualAutoSaveNow={handleManualAutoSaveNow}
        onClearAutoSavedSession={handleClearAutoSavedSession}
        isAnomalyFlaggingEnabled={isAnomalyFlaggingEnabled}
        onToggleAnomalyFlagging={() => handleToggleGlobalAnomalyDetection()}
      />

      {/* Live Codebase Metrics & 7-Section Executive Architectural Dossier (Locked strictly behind isDevUnlocked) */}
      {isDevUnlocked && (studioWorkstationMode === 'codebase' || isCodebaseViewOpen) && (
        <CodebaseDetailsView
          isOpen={true}
          onClose={() => {
            setIsCodebaseViewOpen(false);
            if (studioWorkstationMode === 'codebase') {
              setStudioWorkstationMode('video');
            }
          }}
        />
      )}

      {/* Subtle Access Unlock Toast */}
      {unlockToastMessage && (
        <div
          role="status"
          data-testid="access-unlock-toast"
          className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-lg bg-[#1A1917] border border-[#D4A853]/65 text-xs font-mono text-[#F5D68B] shadow-2xl flex items-center gap-2"
        >
          <Unlock className="w-3.5 h-3.5 text-[#D4A853] shrink-0" />
          <span>{unlockToastMessage}</span>
        </div>
      )}

      {/* Secret Access Passcode Modal (2-second logo-hold unlock) */}
      {isDevToolsPasswordModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="devtools-password-modal-title"
          data-testid="devtools-password-modal"
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-lg bg-[#22211E] border border-[#D4A853]/60 shadow-2xl overflow-hidden">
            <div className="px-4 sm:px-5 py-3 sm:py-4 bg-[#1A1917] border-b border-[#312F2B] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-[#D4A853]" />
                <h2
                  id="devtools-password-modal-title"
                  className="text-sm font-serif-editorial font-semibold text-[#ECEAE4]"
                >
                  Enter Access Passcode
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setIsDevToolsPasswordModalOpen(false)}
                aria-label="Close access passcode prompt"
                className="p-1 text-[#A6A29A] hover:text-[#ECEAE4] rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const enteredPasscode = devToolsPasswordInput.trim();
                if (enteredPasscode === 'Near') {
                  setIsSongsUnlocked(true);
                  try {
                    sessionStorage.setItem(LOCAL_STORAGE_SONGS_UNLOCKED_KEY, 'true');
                    if (rememberDevToolsUnlock) {
                      localStorage.setItem(LOCAL_STORAGE_SONGS_UNLOCKED_KEY, 'true');
                    } else {
                      localStorage.removeItem(LOCAL_STORAGE_SONGS_UNLOCKED_KEY);
                    }
                  } catch {
                    // ignore storage errors
                  }
                  setIsDevToolsPasswordModalOpen(false);
                  setDevToolsPasswordError(null);
                  setDevToolsPasswordInput('');
                  showUnlockToast('Music Studio Unlocked');
                } else if (enteredPasscode === developerPassword) {
                  setIsDevToolsUnlocked(true);
                  setShowDevTelemetry(true);
                  try {
                    sessionStorage.setItem(LOCAL_STORAGE_DEVTOOLS_UNLOCKED_KEY, 'true');
                    if (rememberDevToolsUnlock) {
                      localStorage.setItem(LOCAL_STORAGE_DEVTOOLS_UNLOCKED_KEY, 'true');
                    } else {
                      localStorage.removeItem(LOCAL_STORAGE_DEVTOOLS_UNLOCKED_KEY);
                    }
                  } catch {
                    // ignore storage errors
                  }
                  setIsDevToolsPasswordModalOpen(false);
                  setDevToolsPasswordError(null);
                  setDevToolsPasswordInput('');
                  showUnlockToast('Developer Tools Unlocked');
                } else {
                  setDevToolsPasswordError('Invalid passcode');
                }
              }}
              className="p-4 sm:p-5 space-y-4"
            >
              <p className="text-xs text-[#A6A29A] leading-relaxed">
                Enter your access passcode to unlock studio diagnostics or hidden audio workspace features.
              </p>

              <div className="space-y-1.5">
                <label
                  htmlFor="devtools-password-input"
                  className="block text-xs font-mono text-[#ECEAE4]"
                >
                  ACCESS PASSCODE
                </label>
                <input
                  id="devtools-password-input"
                  data-testid="devtools-password-input"
                  type="password"
                  autoFocus
                  value={devToolsPasswordInput}
                  onChange={(e) => {
                    setDevToolsPasswordInput(e.target.value);
                    if (devToolsPasswordError) setDevToolsPasswordError(null);
                  }}
                  placeholder="Enter passcode..."
                  className="w-full px-3 py-2 rounded-md bg-[#141311] border border-[#312F2B] focus:border-[#D4A853] text-xs font-mono text-[#ECEAE4] focus:outline-none"
                />
                {devToolsPasswordError && (
                  <p
                    data-testid="devtools-password-error"
                    className="text-xs text-rose-400 font-medium"
                  >
                    {devToolsPasswordError}
                  </p>
                )}
              </div>

              <label className="flex items-center gap-2 text-xs text-[#ECEAE4] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberDevToolsUnlock}
                  onChange={(e) => setRememberDevToolsUnlock(e.target.checked)}
                  data-testid="devtools-remember-me-checkbox"
                  className="rounded border-[#312F2B] bg-[#141311] accent-[#D4A853] cursor-pointer"
                />
                <span>Remember access on this device</span>
              </label>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setIsDevToolsPasswordModalOpen(false)}
                  className="px-3 py-1.5 rounded-md bg-[#141311] hover:bg-[#2C2A26] border border-[#312F2B] text-xs font-medium text-[#A6A29A] hover:text-[#ECEAE4] transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  data-testid="devtools-password-submit-btn"
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-[#D4A853] hover:bg-[#E0B765] text-xs font-semibold text-[#0B0C0E] transition-colors cursor-pointer"
                >
                  <Unlock className="w-3.5 h-3.5" />
                  <span>Unlock</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
