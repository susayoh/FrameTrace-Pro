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
} from 'lucide-react';
import {
  AggregatedLensMatch,
  ExtractedFrame,
  FrameCountOption,
  FrameMatchPayload,
  GeminiDetectiveReport,
  HistoryRetentionPolicy,
  SearchHistoryItem,
  SearchMode,
  VideoBookmark,
} from './types/frametrace';
import {
  aggregateAndRankLensMatches,
  buildMarkdownReport,
  buildSessionExportJson,
  computeMagnifierLensTransform,
  decodeShareableTracePayload,
  enforceHistoryRetentionPolicy,
  filterAndClipFramesForTrimRange,
  findNearestKeyframeForScrubber,
  formatSourceMonitorResolutionDisplay,
  formatTimestamp,
  formatVideoMetadataSummary,
  getHighContrastVideoFilter,
  inferVideoMimeType,
  LoadedVideoMetadata,
  normalizeVideoTrimRange,
  resolveBookmarkTooltipPreview,
  sliceVideoBase64ForTrimRange,
  SourceMonitorResolutionMode,
  suggestFrameAutoLabels,
} from './utils/frameMath';
import { exportInvestigationToPdf } from './utils/pdfExporter';
import {
  autoExtractSmartKeyframes,
  captureFrameFromVideoElement,
  generateForensicSampleKeyframes,
} from './utils/videoExtractor';
import { Filmstrip } from './components/Filmstrip';
import { CropModal } from './components/CropModal';
import { ResultsDashboard } from './components/ResultsDashboard';
import { SettingsDrawer } from './components/SettingsDrawer';
import { HistorySidebar } from './components/HistorySidebar';
import { D3ScrubberHeatmap } from './components/D3ScrubberHeatmap';
import { CodebaseDetailsView, computeLiveCodebaseTelemetry } from './components/CodebaseDetailsView';

const LOCAL_STORAGE_HISTORY_KEY = 'frametrace_history_v4';
const LOCAL_STORAGE_SERPAPI_KEY = 'frametrace_serpapi_key_v1';
const LOCAL_STORAGE_RETENTION_KEY = 'frametrace_history_retention_v1';
const LOCAL_STORAGE_FRAME_LABELS_KEY = 'frametrace_frame_labels_v1';
const LOCAL_STORAGE_BOOKMARKS_KEY = 'frametrace_bookmarks_v1';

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
};

const INITIAL_SAMPLE_LENS_MATCHES: AggregatedLensMatch[] = [
  {
    url: 'https://www.youtube.com/watch?v=Wb8Tq_HD4E8',
    normalizedUrl: 'youtube.com/watch?v=Wb8Tq_HD4E8',
    title: 'Marvel Studios\' Avengers: Doomsday — Official Trailer (December 2026)',
    domain: 'youtube.com',
    platform: 'YouTube',
    thumbnail: '',
    hits: 6,
    totalFrames: 6,
    matchedTimestamps: ['00:28.0', '00:48.0', '01:05.0', '01:26.0', '01:50.0', '02:18.0'],
    matchedFrameIds: [],
    bestPosition: 1,
    matchClassification: 'Complete Match',
    similarityScore: 99,
  },
  {
    url: 'https://archive.org/details/avengers-doomsday-trailer-5-4k-prores',
    normalizedUrl: 'archive.org/details/avengers-doomsday-trailer-5-4k-prores',
    title: 'Avengers: Doomsday | Trailer #5 [4K ProRes 7.1 Atmos Master] — Internet Archive',
    domain: 'archive.org',
    platform: 'News & Web',
    thumbnail: '',
    hits: 6,
    totalFrames: 6,
    matchedTimestamps: ['00:28.0', '00:48.0', '01:05.0', '01:26.0', '01:50.0', '02:18.0'],
    matchedFrameIds: [],
    bestPosition: 1,
    matchClassification: 'Complete Match',
    similarityScore: 98,
  },
  {
    url: 'https://www.reddit.com/r/MarvelStudios/comments/avengers_doomsday_trailer_breakdown/',
    normalizedUrl: 'reddit.com/r/marvelstudios/comments/avengers_doomsday_trailer_breakdown',
    title: 'Avengers: Doomsday Trailer Frame-by-Frame Easter Eggs & Doctor Doom Breakdown — r/MarvelStudios',
    domain: 'reddit.com',
    platform: 'Reddit',
    thumbnail: '',
    hits: 4,
    totalFrames: 6,
    matchedTimestamps: ['00:28.0', '01:05.0', '01:26.0', '01:50.0'],
    matchedFrameIds: [],
    bestPosition: 2,
    matchClassification: 'Edited / Remixed Version',
    similarityScore: 86,
  },
  {
    url: 'https://www.marvel.com/movies/avengers-doomsday',
    normalizedUrl: 'marvel.com/movies/avengers-doomsday',
    title: 'Avengers: Doomsday (December 2026) — Cast, Russo Brothers Direction & Official Stills | Marvel.com',
    domain: 'marvel.com',
    platform: 'News & Web',
    thumbnail: '',
    hits: 3,
    totalFrames: 6,
    matchedTimestamps: ['00:28.0', '01:05.0', '02:18.0'],
    matchedFrameIds: [],
    bestPosition: 3,
    matchClassification: 'Partial Match',
    similarityScore: 79,
  },
];

export default function App() {
  // Video & Upload State (initialized with the live-action Marvel Doomsday MP4 trailer)
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoObjectUrl, setVideoObjectUrl] = useState<string | null>(DEFAULT_SAMPLE_VIDEO_URL);
  const [videoFilename, setVideoFilename] = useState<string>(DEFAULT_SAMPLE_FILENAME);
  const [videoSizeBytes, setVideoSizeBytes] = useState<number>(DEFAULT_SAMPLE_SIZE_BYTES);
  const [videoDuration, setVideoDuration] = useState<number>(150.92);
  const [currentPlayerTime, setCurrentPlayerTime] = useState<number>(28.0);
  const [isDraggingUpload, setIsDraggingUpload] = useState<boolean>(false);
  const [isHighContrast, setIsHighContrast] = useState<boolean>(false);
  const [loadedVideoMetadata, setLoadedVideoMetadata] = useState<LoadedVideoMetadata>({
    width: 1146,
    height: 480,
    frameRate: 24,
    mimeType: 'video/mp4',
  });

  // Extraction & Search Mode Configuration
  const [searchMode, setSearchMode] = useState<SearchMode>('deepsearch');
  const [autoLabelOnDeepSearch, setAutoLabelOnDeepSearch] = useState<boolean>(true);
  const [searchesPerformedCount, setSearchesPerformedCount] = useState<number>(1);
  const [frameCountOption, setFrameCountOption] = useState<FrameCountOption>(6);
  const [frames, setFrames] = useState<ExtractedFrame[]>([]);
  const [isExtracting, setIsExtracting] = useState<boolean>(false);
  const [extractionStatusText, setExtractionStatusText] = useState<string>('');
  const [croppingFrame, setCroppingFrame] = useState<ExtractedFrame | null>(null);

  // Search Engine Toggles
  const [enableGeminiEngine, setEnableGeminiEngine] = useState<boolean>(true);
  const [enableLensEngine, setEnableLensEngine] = useState<boolean>(false);
  const [analyzeFullVideoAudio, setAnalyzeFullVideoAudio] = useState<boolean>(true);

  // Search Execution & Results State
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [searchStepText, setSearchStepText] = useState<string>('');
  const [geminiReport, setGeminiReport] = useState<GeminiDetectiveReport | null>(
    INITIAL_SAMPLE_REPORT
  );
  const [lensMatches, setLensMatches] = useState<AggregatedLensMatch[]>(
    INITIAL_SAMPLE_LENS_MATCHES
  );
  const [geminiError, setGeminiError] = useState<string | null>(null);
  const [lensError, setLensError] = useState<string | null>(null);
  const [markdownCopied, setMarkdownCopied] = useState<boolean>(false);
  const [sessionSaved, setSessionSaved] = useState<boolean>(false);
  const [isVideoPlaying, setIsVideoPlaying] = useState<boolean>(false);

  // Settings, Codebase Telemetry, DevTools & History
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [isCodebaseViewOpen, setIsCodebaseViewOpen] = useState<boolean>(false);
  const liveCodebaseTelemetry = computeLiveCodebaseTelemetry();
  const [settingsInitialTab, setSettingsInitialTab] = useState<'general' | 'devtools'>('general');
  const [showDevTelemetry, setShowDevTelemetry] = useState<boolean>(false);
  const [isCompareMode, setIsCompareMode] = useState<boolean>(false);
  const [serpApiKey, setSerpApiKey] = useState<string>('');
  const [hasServerSerpApiKey, setHasServerSerpApiKey] = useState<boolean>(false);
  const [hasGeminiKey, setHasGeminiKey] = useState<boolean>(true);
  const [history, setHistory] = useState<SearchHistoryItem[]>([]);
  const [retentionPolicy, setRetentionPolicy] = useState<HistoryRetentionPolicy>('keep_all');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 1024 : false
  );
  const [activeHistoryId, setActiveHistoryId] = useState<string | null>(null);
  const [lastShortcutTriggered, setLastShortcutTriggered] = useState<string | null>(null);
  const [isReadOnlySharedView, setIsReadOnlySharedView] = useState<boolean>(false);
  const [sharedTraceTimestamp, setSharedTraceTimestamp] = useState<string | null>(null);
  const [bookmarks, setBookmarks] = useState<VideoBookmark[]>(INITIAL_SAMPLE_BOOKMARKS);
  const [bookmarkAddedNotice, setBookmarkAddedNotice] = useState<string | null>(null);
  const [hoveredBookmarkId, setHoveredBookmarkId] = useState<string | null>(null);
  const [resolutionDisplayMode, setResolutionDisplayMode] =
    useState<SourceMonitorResolutionMode>('source');
  const [isSnapToNearestKeyframe, setIsSnapToNearestKeyframe] = useState<boolean>(true);
  const [highlightedKeyframeId, setHighlightedKeyframeId] = useState<string | null>(null);
  const [isMagnifierKeyHeld, setIsMagnifierKeyHeld] = useState<boolean>(false);
  const [isMagnifierPinned, setIsMagnifierPinned] = useState<boolean>(false);
  const [isTrimPanelOpen, setIsTrimPanelOpen] = useState<boolean>(false);
  const [isTrimEnabled, setIsTrimEnabled] = useState<boolean>(false);
  const [trimStartTime, setTrimStartTime] = useState<number>(20.0);
  const [trimEndTime, setTrimEndTime] = useState<number>(115.0);
  const [trimFeedbackNotice, setTrimFeedbackNotice] = useState<string | null>(null);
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
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mainWorkspaceRef = useRef<HTMLElement | null>(null);
  const dragDepthRef = useRef<number>(0);
  const shortcutTimeoutRef = useRef<number | null>(null);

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

    if (!hydratedFromShareUrl) {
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

    // Extract real keyframes across the full Marvel Doomsday trailer on initial load
    runSmartAutoExtraction(DEFAULT_SAMPLE_VIDEO_URL, 6, !hydratedFromShareUrl);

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

      const savedKey = localStorage.getItem(LOCAL_STORAGE_SERPAPI_KEY);
      if (savedKey) {
        setSerpApiKey(savedKey);
        setEnableLensEngine(true);
      }

      if (loadedPolicy === 'clear_on_close') {
        localStorage.removeItem(LOCAL_STORAGE_HISTORY_KEY);
        seedDefaultHistory();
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
          if (validItems.length > 0) {
            const pruned = enforceHistoryRetentionPolicy(validItems, loadedPolicy);
            setHistory(pruned);
            localStorage.setItem(LOCAL_STORAGE_HISTORY_KEY, JSON.stringify(pruned));
          } else {
            seedDefaultHistory();
          }
        } else {
          seedDefaultHistory();
        }
      }
    } catch {
      seedDefaultHistory();
    }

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

  // Automatically clear localStorage history on page unload if policy is 'clear_on_close'
  useEffect(() => {
    if (retentionPolicy !== 'clear_on_close') return;
    const handleUnload = () => {
      try {
        localStorage.removeItem(LOCAL_STORAGE_HISTORY_KEY);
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

  const seedDefaultHistory = () => {
    const initialItem: SearchHistoryItem = {
      id: 'sample_trace_marvel_doomsday',
      videoFilename: DEFAULT_SAMPLE_FILENAME,
      searchedAt: new Date().toISOString(),
      frameCount: 4,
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
          matchBadge: '4/4 frames',
        },
      ],
      geminiReport: INITIAL_SAMPLE_REPORT,
      lensMatches: INITIAL_SAMPLE_LENS_MATCHES,
    };
    setHistory([initialItem]);
    setActiveHistoryId(initialItem.id);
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
    lMatches: AggregatedLensMatch[]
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

    const newItem: SearchHistoryItem = {
      id: `trace_${Date.now()}`,
      videoFilename: filename,
      searchedAt: new Date().toISOString(),
      frameCount: frameCnt,
      likelyTitle:
        gReport?.likelyTitle ||
        (lMatches[0] ? lMatches[0].title : `Visual Trace (${filename})`),
      summary:
        gReport?.executiveSummary ||
        `Matched ${lMatches.length} unique URLs across ${frameCnt} keyframes.`,
      topLinks,
      geminiReport: gReport,
      lensMatches: lMatches,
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
    setLoadedVideoMetadata({
      width: 1146,
      height: 480,
      frameRate: 24,
      mimeType: 'video/mp4',
    });
    setGeminiReport(INITIAL_SAMPLE_REPORT);
    setGeminiError(null);
    setLensError(null);
    await runSmartAutoExtraction(DEFAULT_SAMPLE_VIDEO_URL, frameCountOption, true, 'video/mp4');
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

      const activeFilename = isSampleVideo ? DEFAULT_SAMPLE_FILENAME : videoFilename;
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
      const fallback = generateForensicSampleKeyframes(count);
      setFrames(fallback);
      if (!isSampleVideo) {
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
    } else {
      setFrames(generateForensicSampleKeyframes(newCount));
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

  const handleRunSearchPipeline = async () => {
    const selectedFrames = frames.filter((f) => f.selected);
    if (selectedFrames.length === 0) {
      setGeminiError('Please select at least one keyframe in the filmstrip before running a search.');
      return;
    }
    if (!enableGeminiEngine && !enableLensEngine) {
      setGeminiError('Please enable at least one search engine (Engine A or Engine B).');
      return;
    }

    setIsSearching(true);
    setGeminiError(null);
    setLensError(null);
    setSearchesPerformedCount((prev) => prev + 1);

    const isDeepSearch = searchMode === 'deepsearch';
    const trimResult = filterAndClipFramesForTrimRange({
      frames: selectedFrames,
      trimRange: {
        enabled: isTrimEnabled,
        startTime: trimStartTime,
        endTime: trimEndTime,
      },
      duration: videoDuration,
    });
    const geminiInputFrames = trimResult.clippedFrames;
    const activeNormalizedTrim = trimResult.normalizedTrim;

    let nextGeminiReport: GeminiDetectiveReport | null = geminiReport;
    let nextLensMatches: AggregatedLensMatch[] = lensMatches;

    try {
      if (enableGeminiEngine) {
        setSearchStepText(
          activeNormalizedTrim.enabled
            ? `Engine A · Analyzing trimmed video clip (${activeNormalizedTrim.formattedStart} – ${activeNormalizedTrim.formattedEnd}, ${activeNormalizedTrim.clipDuration}s) & ${geminiInputFrames.length} in-range keyframes with Gemini Detective...`
            : isDeepSearch
              ? `DeepSearch · Analyzing full-timeline (1%–99%) keyframes & video stream (${Math.max(selectedFrames.length * 5, Math.round(videoDuration * 24)).toLocaleString()} frames covered)...`
              : `Engine A · Analyzing ${selectedFrames.length} keyframes with Gemini Multimodal Detective & Google Search Grounding...`
        );

        let videoBase64: string | null = null;
        let videoMimeType: string | null = null;

        if (
          (analyzeFullVideoAudio || isDeepSearch || activeNormalizedTrim.enabled) &&
          videoFile &&
          videoFile.size <= 15 * 1024 * 1024
        ) {
          setSearchStepText(
            activeNormalizedTrim.enabled
              ? `Clipping video + audio stream to trimmed window (${activeNormalizedTrim.formattedStart} – ${activeNormalizedTrim.formattedEnd}) for Gemini Multimodal Detective...`
              : `DeepSearch · Encoding full video + audio stream (${(videoFile.size / (1024 * 1024)).toFixed(1)} MB) for dialogue, text/logo & authenticity verification...`
          );
          const rawVideoB64 = await fileToBase64(videoFile);
          videoBase64 = activeNormalizedTrim.enabled
            ? sliceVideoBase64ForTrimRange({
                videoBase64: rawVideoB64,
                startTime: activeNormalizedTrim.startTime,
                endTime: activeNormalizedTrim.endTime,
                totalDuration: videoDuration,
              }).clippedBase64
            : rawVideoB64;
          videoMimeType = videoFile.type || 'video/mp4';
        }

        const resp = await fetch('/api/search/gemini', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            frames: geminiInputFrames.map((f) => ({
              id: f.id,
              timestamp: f.timestamp,
              formattedTime: f.formattedTime,
              dataUrl: f.dataUrl,
            })),
            videoBase64,
            videoMimeType,
            videoFilename,
            searchMode,
            videoDurationSeconds: videoDuration,
            trimRange: activeNormalizedTrim.enabled
              ? {
                  enabled: true,
                  startTime: activeNormalizedTrim.startTime,
                  endTime: activeNormalizedTrim.endTime,
                }
              : null,
          }),
        });

        const data = await resp.json();
        if (!resp.ok || data.error) {
          setGeminiError(data.error || `Gemini analysis returned HTTP ${resp.status}`);
        } else if (data.report) {
          nextGeminiReport = data.report;
          setGeminiReport(data.report);

          // In DeepSearch mode, automatically label frames using detected visibleTextAndLogos & scene descriptions
          if (isDeepSearch && autoLabelOnDeepSearch) {
            const suggestions = suggestFrameAutoLabels({
              frames,
              geminiReport: data.report,
            });
            const labelUpdates: Record<string, string> = {};
            for (const sug of suggestions) {
              labelUpdates[sug.frameId] = sug.suggestedLabel;
            }
            handleBulkUpdateFrameLabels(labelUpdates);
          }
        }
      }

      if (enableLensEngine) {
        const framePayloads: FrameMatchPayload[] = [];
        let encounteredKeyError = false;

        if (isDeepSearch) {
          // DeepSearch executes concurrent batch Google Lens visual queries across all selected frames
          setSearchStepText(
            `DeepSearch · Executing concurrent batch Google Lens visual queries across all ${selectedFrames.length} keyframes...`
          );

          const batchResponses = await Promise.all(
            selectedFrames.map(async (frame, idx) => {
              const lensResp = await fetch('/api/search/lens-frame', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  frameId: frame.id,
                  timestamp: frame.timestamp,
                  formattedTime: frame.formattedTime,
                  dataUrl: frame.dataUrl,
                  clientSerpApiKey: serpApiKey,
                }),
              });
              const lensData = await lensResp.json();
              return { frame, idx, ok: lensResp.ok, lensData };
            })
          );

          for (const item of batchResponses) {
            if (!item.ok || item.lensData.error) {
              setLensError(
                item.lensData.error || `Google Lens failed on frame ${item.idx + 1}`
              );
              if (item.lensData.code === 'MISSING_SERPAPI_KEY') {
                encounteredKeyError = true;
                break;
              }
            } else if (Array.isArray(item.lensData.matches)) {
              framePayloads.push({
                frameId: item.frame.id,
                timestamp: item.frame.timestamp,
                formattedTime: item.frame.formattedTime,
                matches: item.lensData.matches,
              });
            }
          }
        } else {
          for (let i = 0; i < selectedFrames.length; i++) {
            const frame = selectedFrames[i];
            setSearchStepText(
              `Engine B · Searching frame ${i + 1}/${selectedFrames.length} (${frame.formattedTime}) via Google Lens...`
            );

            const lensResp = await fetch('/api/search/lens-frame', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                frameId: frame.id,
                timestamp: frame.timestamp,
                formattedTime: frame.formattedTime,
                dataUrl: frame.dataUrl,
                clientSerpApiKey: serpApiKey,
              }),
            });

            const lensData = await lensResp.json();
            if (!lensResp.ok || lensData.error) {
              setLensError(lensData.error || `Google Lens failed on frame ${i + 1}`);
              if (lensData.code === 'MISSING_SERPAPI_KEY') {
                encounteredKeyError = true;
                break;
              }
            } else if (Array.isArray(lensData.matches)) {
              framePayloads.push({
                frameId: frame.id,
                timestamp: frame.timestamp,
                formattedTime: frame.formattedTime,
                matches: lensData.matches,
              });
            }
          }
        }

        if (!encounteredKeyError && framePayloads.length > 0) {
          const aggregated = aggregateAndRankLensMatches(framePayloads, selectedFrames.length);
          nextLensMatches = aggregated;
          setLensMatches(aggregated);
        }
      }

      saveInvestigationToHistory(
        videoFilename,
        selectedFrames.length,
        nextGeminiReport,
        nextLensMatches
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unexpected network error during search.';
      setGeminiError(msg);
    } finally {
      setIsSearching(false);
      setSearchStepText('');
    }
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

  const selectedFramesCount = frames.filter((f) => f.selected).length;
  const isClipUnder15MB = videoSizeBytes <= 15 * 1024 * 1024;

  // Global Studio Keyboard Shortcuts:
  // - 'Space': Play/Pause the video
  // - 'C': Capture the current frame
  // - 'Enter': Execute the Search Pipeline when focus is in the main workspace
  const latestShortcutActionsRef = useRef({
    captureCurrentFrame: handleCaptureCurrentFrame,
    runSearchPipeline: handleRunSearchPipeline,
    isSearching,
    selectedFramesCount,
    isModalOpen: Boolean(croppingFrame) || isSettingsOpen,
  });
  latestShortcutActionsRef.current = {
    captureCurrentFrame: handleCaptureCurrentFrame,
    runSearchPipeline: handleRunSearchPipeline,
    isSearching,
    selectedFramesCount,
    isModalOpen: Boolean(croppingFrame) || isSettingsOpen,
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
      if (latestShortcutActionsRef.current.isModalOpen) return;
      // Ignore if full-screen Compare Modal dialog is open
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;

      const target = e.target as HTMLElement | null;
      const tagName = target?.tagName?.toUpperCase() || '';
      const isTextInput =
        tagName === 'INPUT' ||
        tagName === 'TEXTAREA' ||
        tagName === 'SELECT' ||
        Boolean(target?.isContentEditable);

      if (isTextInput) return;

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
          !latestShortcutActionsRef.current.isSearching &&
          latestShortcutActionsRef.current.selectedFramesCount > 0
        ) {
          e.preventDefault();
          showShortcutFeedback('Enter · Running Search Pipeline');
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
    showDevTelemetry,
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
  const magnifierTransform = computeMagnifierLensTransform({
    normX: magnifierPointer.normX,
    normY: magnifierPointer.normY,
    viewportWidth: magnifierPointer.viewportWidth,
    viewportHeight: magnifierPointer.viewportHeight,
    lensSize: 176,
    zoomFactor: 2.5,
  });

  const magnifierBackdropImageUrl =
    activeFrameForResolution?.dataUrl ||
    (videoObjectUrl === DEFAULT_SAMPLE_VIDEO_URL
      ? getSamplePosterForTime(currentPlayerTime)
      : frames[0]?.dataUrl || '');

  // Real-time canvas sampling for the Source Monitor magnifying glass when video has decoded frames
  useEffect(() => {
    if (!isMagnifierActive) return;
    let rafId: number | null = null;

    const renderZoomedFrame = () => {
      const canvas = magnifierCanvasRef.current;
      const vid = videoRef.current;
      if (canvas && vid && vid.readyState >= 2 && vid.videoWidth > 0 && vid.videoHeight > 0) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const vw = vid.videoWidth;
          const vh = vid.videoHeight;
          const zoom = magnifierTransform.zoomFactor;
          const sampleW = Math.max(32, vw / zoom);
          const sampleH = Math.max(32, vh / zoom);
          const centerX = magnifierTransform.clampedNormX * vw;
          const centerY = magnifierTransform.clampedNormY * vh;
          const sx = Math.max(0, Math.min(vw - sampleW, centerX - sampleW / 2));
          const sy = Math.max(0, Math.min(vh - sampleH, centerY - sampleH / 2));

          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          try {
            ctx.drawImage(vid, sx, sy, sampleW, sampleH, 0, 0, canvas.width, canvas.height);
          } catch {
            // Fallback to CSS zoomed backdrop image when cross-origin or poster frame is active
          }
        }
      }
      if (isVideoPlaying) {
        rafId = window.requestAnimationFrame(renderZoomedFrame);
      }
    };

    renderZoomedFrame();
    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [
    isMagnifierActive,
    isVideoPlaying,
    currentPlayerTime,
    magnifierTransform.clampedNormX,
    magnifierTransform.clampedNormY,
    magnifierTransform.zoomFactor,
  ]);

  return (
    <div className="min-h-screen bg-[#1A1917] text-[#ECEAE4] flex flex-col">
      {/* Top Bar Contract: 3 Zones separated by gap-8 */}
      <header className="h-14 px-6 border-b border-[#2A2824] bg-[#141311] flex items-center justify-between gap-8 shrink-0">
        {/* Zone 1: Single text element wordmark */}
        <a
          href="#workspace"
          className="text-lg font-serif-editorial font-semibold tracking-tight text-[#ECEAE4] whitespace-nowrap shrink-0"
        >
          FrameTrace
        </a>

        {/* Zone 2: 4 concise single-line text navigation links */}
        <nav
          aria-label="Primary Workspace Navigation"
          className="hidden md:flex items-center gap-6 text-xs font-medium text-[#A6A29A]"
        >
          <a
            href="#workspace"
            className="hover:text-[#ECEAE4] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Video Monitor
          </a>
          <a
            href="#filmstrip"
            className="hover:text-[#ECEAE4] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Keyframes ({frames.length})
          </a>
          <a
            href="#results-dashboard"
            className="hover:text-[#ECEAE4] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Forensic Report
          </a>
          <button
            type="button"
            onClick={() => {
              setSettingsInitialTab('general');
              setIsSettingsOpen(true);
            }}
            className="hover:text-[#ECEAE4] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Settings &amp; DevTools
          </button>
          <button
            type="button"
            onClick={() => setIsCodebaseViewOpen(true)}
            className="hover:text-[#ECEAE4] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
          >
            <span>Code</span>
            <span className="px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30 text-[10px] font-mono text-emerald-300">
              {liveCodebaseTelemetry.totalLines.toLocaleString()} lines
            </span>
          </button>
        </nav>

        {/* Zone 3: Code Telemetry, Save Session JSON, Settings/DevTools Trigger & Primary Trace Action */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setIsCodebaseViewOpen(true)}
            data-testid="topbar-code-btn"
            aria-label="Open Codebase Metrics and Details"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#ECEAE4] hover:text-white bg-[#22211E] hover:bg-[#2C2A26] border border-[#312F2B] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Code2 className="w-3.5 h-3.5 text-[#D4A853]" />
            <span>Code</span>
            <span className="hidden lg:inline-flex items-center gap-1 px-1.5 py-0.2 rounded bg-emerald-500/10 border border-emerald-500/30 text-[10px] font-mono text-emerald-300">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              {liveCodebaseTelemetry.totalLines.toLocaleString()}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSettingsInitialTab('devtools');
              setIsSettingsOpen(true);
            }}
            data-testid="topbar-devtools-btn"
            aria-label="Open Settings and DevTools"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#A6A29A] hover:text-[#ECEAE4] bg-[#22211E] hover:bg-[#2C2A26] border border-[#312F2B] rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Wrench className="w-3.5 h-3.5 text-[#D97757]" />
            <span className="hidden sm:inline">DevTools</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadSessionJson}
            data-testid="topbar-save-session-btn"
            aria-label="Save Session and export forensic analysis as JSON"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#ECEAE4] hover:text-white bg-[#22211E] hover:bg-[#2C2A26] border border-[#312F2B] rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            {sessionSaved ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span>Session Saved</span>
              </>
            ) : (
              <>
                <FileJson className="w-3.5 h-3.5 text-[#D97757]" />
                <span>Save Session</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={isSearching || selectedFramesCount === 0}
            onClick={handleRunSearchPipeline}
            className="px-3.5 py-1.5 text-xs font-semibold text-[#141311] bg-[#D97757] hover:bg-[#E28769] disabled:opacity-40 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            {isSearching ? 'Tracing...' : `Trace ${selectedFramesCount} Keyframes`}
          </button>
        </div>
      </header>

      {/* Main Claude-Style AI Workspace with Left History Rail */}
      <div className="flex-1 flex min-h-0">
        <HistorySidebar
          history={history}
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={() => setIsSidebarCollapsed((prev) => !prev)}
          onSelectHistoryItem={(item) => {
            setActiveHistoryId(item.id);
            setVideoFilename(item.videoFilename);
            if (item.geminiReport) setGeminiReport(item.geminiReport);
            if (item.lensMatches) setLensMatches(item.lensMatches);
          }}
          onClearHistory={() => {
            setHistory([]);
            setActiveHistoryId(null);
            try {
              localStorage.removeItem(LOCAL_STORAGE_HISTORY_KEY);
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
          className="flex-1 overflow-y-auto px-4 sm:px-8 py-7 space-y-6 max-w-[1220px] mx-auto w-full focus:outline-none"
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

          {/* Editorial Workspace Header (Clean & User-Friendly) */}
          <div className="flex flex-wrap items-end justify-between gap-4 pb-2 border-b border-[#2A2824]">
            <div className="space-y-1">
              <p className="text-xs font-mono text-[#D97757]">
                MULTIMODAL REVERSE VIDEO INTELLIGENCE
              </p>
              <h1 className="text-2xl sm:text-3xl font-serif-editorial font-semibold text-[#ECEAE4] tracking-tight">
                Keyframe Forensic Studio &amp; Source Attribution
              </h1>
            </div>
            <div className="flex flex-col items-end gap-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-xs font-mono text-[#A6A29A]">
                  Active Video: <span className="text-[#ECEAE4]">{videoFilename}</span> ·{' '}
                  {(videoSizeBytes / (1024 * 1024)).toFixed(1)} MB
                </p>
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

          {/* Section 1: Unified Studio Monitor & Pipeline Control Deck */}
          <section
            id="workspace"
            aria-label="Video Upload, Scrubber & Smart Keyframe Extraction"
            className="bg-[#22211E] border border-[#312F2B] rounded-lg overflow-hidden grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#312F2B]"
          >
            {/* Left 7 Columns: Video Source Monitor & Timeline Scrubber */}
            <div className="lg:col-span-7 flex flex-col justify-between">
              {/* Top Monitor Bar & Video Metadata Display Panel */}
              <div
                data-testid="source-monitor-metadata-panel"
                className="px-5 py-3.5 border-b border-[#312F2B] flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="text-base font-serif-editorial font-semibold text-[#ECEAE4] tracking-tight">
                    Source Monitor
                  </h2>
                  <span
                    data-testid="source-monitor-metadata"
                    className="px-2 py-0.5 rounded bg-[#141311] border border-[#312F2B] text-xs font-mono text-[#ECEAE4]"
                  >
                    {sourceMonitorResolution.detailText}
                  </span>

                  {/* Frame-by-Frame Resolution Toggle */}
                  <button
                    type="button"
                    data-testid="frame-resolution-toggle-btn"
                    aria-pressed={resolutionDisplayMode === 'frame'}
                    onClick={() =>
                      setResolutionDisplayMode((prev) => (prev === 'source' ? 'frame' : 'source'))
                    }
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-mono border transition-colors whitespace-nowrap ${
                      resolutionDisplayMode === 'frame'
                        ? 'bg-[#D97757] border-[#D97757] text-[#141311] font-semibold'
                        : 'bg-[#1A1917] hover:bg-[#2C2A26] border-[#312F2B] text-[#A6A29A] hover:text-[#ECEAE4]'
                    }`}
                  >
                    <Layers className="w-3 h-3 shrink-0" />
                    <span>
                      {resolutionDisplayMode === 'frame'
                        ? `Frame-by-Frame Resolution (${sourceMonitorResolution.resolutionText})`
                        : 'Frame-by-Frame Resolution'}
                    </span>
                  </button>

                  {/* Real-Time Magnifying Glass Toggle (Hold 'Z' or Click) */}
                  <button
                    type="button"
                    data-testid="source-monitor-magnifier-toggle-btn"
                    aria-pressed={isMagnifierActive}
                    onClick={() => setIsMagnifierPinned((prev) => !prev)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-mono border transition-colors whitespace-nowrap ${
                      isMagnifierActive
                        ? 'bg-[#D97757] border-[#D97757] text-[#141311] font-semibold'
                        : 'bg-[#1A1917] hover:bg-[#2C2A26] border-[#312F2B] text-[#A6A29A] hover:text-[#ECEAE4]'
                    }`}
                  >
                    <ZoomIn className="w-3 h-3 shrink-0" />
                    <span>{isMagnifierActive ? 'Magnifier Active (2.5×)' : 'Magnifier (Hold Z)'}</span>
                  </button>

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
                        : 'bg-[#1A1917] hover:bg-[#2C2A26] border-[#312F2B] text-[#A6A29A] hover:text-[#ECEAE4]'
                    }`}
                  >
                    <Scissors className="w-3 h-3 shrink-0" />
                    <span>
                      {isTrimEnabled
                        ? `Trim Video (${formatTimestamp(trimStartTime)}–${formatTimestamp(trimEndTime)})`
                        : 'Trim Video'}
                    </span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {videoObjectUrl !== DEFAULT_SAMPLE_VIDEO_URL && (
                    <button
                      type="button"
                      onClick={handleLoadBundledSampleVideo}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#A6A29A] hover:text-[#ECEAE4] bg-[#1A1917] hover:bg-[#2C2A26] border border-[#312F2B] rounded-md transition-colors whitespace-nowrap"
                    >
                      <Film className="w-3.5 h-3.5 text-[#D97757]" />
                      <span>Sample Reel</span>
                    </button>
                  )}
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
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#ECEAE4] hover:text-white bg-[#1A1917] hover:bg-[#2C2A26] border border-[#312F2B] rounded-md cursor-pointer transition-colors whitespace-nowrap"
                  >
                    <Upload className="w-3.5 h-3.5 text-[#D97757]" />
                    <span>Load Video (.mp4, .mov, .webm)</span>
                  </label>
                </div>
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
                  const rect = e.currentTarget.getBoundingClientRect();
                  if (rect.width > 0 && rect.height > 0) {
                    const normX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                    const normY = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
                    setMagnifierPointer({
                      normX,
                      normY,
                      viewportWidth: rect.width,
                      viewportHeight: rect.height,
                    });
                  }
                }}
                className={`relative bg-black border-2 border-[#1A1917] overflow-hidden ${
                  isMagnifierActive ? 'cursor-crosshair' : ''
                }`}
              >
                {/* Absolute-Positioned Live Frame Timestamp Overlay on the Video Player Area */}
                <div
                  data-testid="video-timestamp-overlay"
                  className="absolute top-3 left-3 z-20 pointer-events-none flex items-center gap-2 px-2.5 py-1 rounded bg-[#141311]/88 border border-[#3E3B36] backdrop-blur-xs text-xs font-mono text-[#ECEAE4] shadow-lg"
                >
                  <span className="text-[#D97757] font-semibold">TC</span>
                  <span>{formatTimestamp(currentPlayerTime)}</span>
                  <span aria-hidden="true" className="text-[#6E6A63]">
                    /
                  </span>
                  <span className="text-[#A6A29A]">{formatTimestamp(videoDuration)}</span>
                  {isHighContrast && (
                    <>
                      <span aria-hidden="true" className="text-[#6E6A63]">
                        ·
                      </span>
                      <span className="text-[#D97757] font-semibold">HIGH CONTRAST</span>
                    </>
                  )}
                  {isMagnifierActive && (
                    <>
                      <span aria-hidden="true" className="text-[#6E6A63]">
                        ·
                      </span>
                      <span className="text-[#D97757] font-semibold">
                        LOUPE 2.5× ({Math.round(magnifierTransform.bgPosXPercent)}%,{' '}
                        {Math.round(magnifierTransform.bgPosYPercent)}%)
                      </span>
                    </>
                  )}
                </div>

                {/* Real-Time Magnifying Glass Loupe Overlay (activated when holding 'Z' or toggled) */}
                {isMagnifierActive && (
                  <div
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
                    }}
                    className="absolute z-30 pointer-events-none rounded-full border-2 border-[#D97757] bg-[#141311] shadow-[0_0_0_3px_rgba(20,19,17,0.85),0_12px_32px_rgba(0,0,0,0.85)] overflow-hidden"
                  >
                    {/* Live HTML5 Canvas Zoom Layer (renders real-time decoded video pixels when available) */}
                    <canvas
                      ref={magnifierCanvasRef}
                      width={magnifierTransform.lensSizePx}
                      height={magnifierTransform.lensSizePx}
                      data-testid="source-monitor-magnifier-canvas"
                      className="w-full h-full block"
                    />

                    {/* Precision Forensic Optical Reticle Overlay */}
                    <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                      <div className="w-full h-px bg-[#D97757]/40 absolute" />
                      <div className="h-full w-px bg-[#D97757]/40 absolute" />
                      <div className="w-8 h-8 rounded-full border border-[#D97757]/75" />
                    </div>

                    {/* Bottom Loupe Telemetry Readout */}
                    <div className="absolute bottom-2 inset-x-0 flex justify-center pointer-events-none">
                      <span
                        data-testid="source-monitor-magnifier-readout"
                        className="px-2 py-0.5 rounded bg-[#141311]/92 border border-[#D97757]/60 text-[10px] font-mono text-[#ECEAE4] font-semibold shadow"
                      >
                        {magnifierTransform.zoomFactor}× · X:{Math.round(magnifierTransform.bgPosXPercent)}% Y:
                        {Math.round(magnifierTransform.bgPosYPercent)}%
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

                {videoObjectUrl ? (
                  <video
                    key={videoObjectUrl}
                    ref={videoRef}
                    src={videoObjectUrl}
                    poster={
                      videoObjectUrl === DEFAULT_SAMPLE_VIDEO_URL
                        ? getSamplePosterForTime(currentPlayerTime)
                        : undefined
                    }
                    controls
                    playsInline
                    preload="auto"
                    data-testid="source-monitor-video"
                    style={{
                      filter: getHighContrastVideoFilter(isHighContrast),
                      backgroundImage:
                        videoObjectUrl === DEFAULT_SAMPLE_VIDEO_URL
                          ? `url(${getSamplePosterForTime(currentPlayerTime)})`
                          : undefined,
                      backgroundSize: 'contain',
                      backgroundPosition: 'center',
                      backgroundRepeat: 'no-repeat',
                    }}
                    onPlay={() => setIsVideoPlaying(true)}
                    onPause={() => setIsVideoPlaying(false)}
                    onEnded={() => setIsVideoPlaying(false)}
                    onTimeUpdate={(e) => setCurrentPlayerTime(e.currentTarget.currentTime)}
                    onLoadedMetadata={(e) => {
                      const el = e.currentTarget;
                      if (el.duration && Number.isFinite(el.duration)) {
                        setVideoDuration(el.duration);
                      }

                      // Pull resolution, frame rate, and MIME type from the loaded video element
                      const width = el.videoWidth || 1146;
                      const height = el.videoHeight || 480;
                      let detectedFps =
                        videoObjectUrl === DEFAULT_SAMPLE_VIDEO_URL ? 24 : 30;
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
                        videoFilename || el.currentSrc,
                        videoFile?.type
                      );
                      setLoadedVideoMetadata({
                        width,
                        height,
                        frameRate: detectedFps,
                        mimeType,
                      });

                      // Seek to the live-action shot of Doctor Doom (00:28.0) on initial load
                      if (
                        videoObjectUrl === DEFAULT_SAMPLE_VIDEO_URL &&
                        el.currentTime < 0.5 &&
                        el.duration >= 30
                      ) {
                        el.currentTime = 28.0;
                        setCurrentPlayerTime(28.0);
                      }
                    }}
                    className="w-full aspect-video max-h-[340px] object-contain bg-black transition-[filter] duration-150"
                  />
                ) : (
                  <div className="relative aspect-video max-h-[340px] w-full bg-black flex flex-col justify-between overflow-hidden">
                    {frames[0] && (
                      <img
                        src={
                          frames.find(
                            (f) => Math.abs(f.timestamp - currentPlayerTime) < 2.5
                          )?.dataUrl || frames[0].dataUrl
                        }
                        alt="Active scrubber preview frame"
                        referrerPolicy="no-referrer"
                        style={{ filter: getHighContrastVideoFilter(isHighContrast) }}
                        className="w-full h-full object-contain transition-[filter] duration-150"
                      />
                    )}
                  </div>
                )}
              </motion.div>

              {/* Scrubber Timeline Slider + Visual Bookmark Indicators + Bookmark & Capture Buttons */}
              <div className="px-5 py-3.5 border-t border-[#312F2B] flex flex-col gap-2.5 bg-[#1A1917]">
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
                        Seek to Nearest Keyframe
                        {nearestKeyframeResult.nearestFrame
                          ? ` (TC ${nearestKeyframeResult.nearestFrame.formattedTime})`
                          : ''}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={isReadOnlySharedView}
                      onClick={handleBookmarkCurrentTimestamp}
                      data-testid="scrubber-bookmark-btn"
                      aria-label={`Bookmark current timestamp ${formatTimestamp(currentPlayerTime)}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#ECEAE4] bg-[#22211E] hover:bg-[#2C2A26] disabled:opacity-45 border border-[#D97757]/60 rounded-md transition-colors whitespace-nowrap shrink-0"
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
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#ECEAE4] bg-[#22211E] hover:bg-[#2C2A26] disabled:opacity-45 border border-[#3E3B36] rounded-md transition-colors whitespace-nowrap shrink-0"
                    >
                      <Camera className="w-3.5 h-3.5 text-[#D97757]" />
                      <span>+ Capture Current Frame</span>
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
                            Trim Video Analysis Window (Clips Stream Sent to Gemini Detective)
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
                              Gemini Detective will analyze only keyframes &amp; video stream between{' '}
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

              {/* D3-Based Visual Similarity Heatmap directly under the Video Scrubber */}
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
            </div>

            {/* Right 5 Columns: Search Mode Selector, Extraction Density & Search Engine Deck */}
            <div className="lg:col-span-5 flex flex-col justify-between divide-y divide-[#312F2B]">
              {/* Search Mode Switcher: Standard vs Reverse Video Search: DeepSearch */}
              <div
                data-testid="search-mode-panel"
                className="p-5 space-y-3 bg-[#1A1917]/60"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#ECEAE4]">
                    Reverse Video Search Mode
                  </span>
                  <span className="text-[11px] font-mono text-[#A6A29A]">
                    {searchMode === 'deepsearch'
                      ? '1%–99% Full Timeline'
                      : '5%–95% Trimmed'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#141311] border border-[#312F2B] rounded-md">
                  <button
                    type="button"
                    data-testid="mode-standard-btn"
                    onClick={() => handleSelectSearchMode('standard')}
                    className={`py-2 px-3 rounded-xs text-xs font-medium transition-colors ${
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
                    className={`py-2 px-3 rounded-xs text-xs font-medium transition-colors flex items-center justify-center gap-1.5 ${
                      searchMode === 'deepsearch'
                        ? 'bg-[#D97757] text-[#141311] font-semibold'
                        : 'text-[#A6A29A] hover:text-[#ECEAE4]'
                    }`}
                  >
                    <Zap className="w-3.5 h-3.5 shrink-0" />
                    <span>DeepSearch</span>
                  </button>
                </div>

                {/* Functional DeepSearch Pipeline Configuration & Live Action Controls */}
                {searchMode === 'deepsearch' && (
                  <div
                    data-testid="deepsearch-controls-panel"
                    className="p-3.5 rounded-md bg-[#141311] border border-[#D97757]/40 space-y-3"
                  >
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="p-2 rounded bg-[#1A1917] border border-[#2A2824]">
                        <span className="block text-[10px] font-mono text-[#A6A29A]">
                          SCAN WINDOW
                        </span>
                        <span className="text-xs font-mono font-semibold text-[#ECEAE4]">
                          1% – 99%
                        </span>
                      </div>
                      <div className="p-2 rounded bg-[#1A1917] border border-[#2A2824]">
                        <span className="block text-[10px] font-mono text-[#A6A29A]">
                          LENS BATCH
                        </span>
                        <span className="text-xs font-mono font-semibold text-[#D97757]">
                          Concurrent
                        </span>
                      </div>
                      <div className="p-2 rounded bg-[#1A1917] border border-[#2A2824]">
                        <span className="block text-[10px] font-mono text-[#A6A29A]">
                          OCR CLUES
                        </span>
                        <span className="text-xs font-mono font-semibold text-emerald-400">
                          {geminiReport?.visibleTextAndLogos?.length || 0} Detected
                        </span>
                      </div>
                    </div>

                    <label className="flex items-start gap-2.5 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        data-testid="deepsearch-autolabel-toggle"
                        checked={autoLabelOnDeepSearch}
                        onChange={(e) => setAutoLabelOnDeepSearch(e.target.checked)}
                        className="mt-0.5 accent-[#D97757] rounded-xs"
                      />
                      <span className="text-[#A6A29A] leading-snug">
                        <strong className="text-[#ECEAE4]">Auto-label keyframes</strong> using
                        detected <code className="text-[#ECEAE4] font-mono">visibleTextAndLogos</code>{' '}
                        and scene descriptions during DeepSearch
                      </span>
                    </label>

                    <button
                      type="button"
                      disabled={isExtracting}
                      data-testid="deepsearch-rescan-btn"
                      onClick={handleDeepSearchRescanAndAutoLabel}
                      className="w-full py-1.5 px-3 rounded bg-[#22211E] hover:bg-[#2C2A26] border border-[#3E3B36] hover:border-[#D97757]/60 text-xs font-medium text-[#ECEAE4] flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Wand2 className="w-3.5 h-3.5 text-[#D97757]" />
                      <span>
                        {isExtracting
                          ? 'Scanning 1%–99% Timeline...'
                          : 'Scan Full Timeline (1%–99%) & Auto-Label'}
                      </span>
                    </button>
                  </div>
                )}
              </div>

              {/* Auto-Extract Segment Selector */}
              <div className="p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#ECEAE4]">
                    Auto-Extract Keyframe Density
                  </span>
                  <span className="text-xs font-mono text-[#A6A29A]">
                    {searchMode === 'deepsearch'
                      ? '1%–99% full sweep · scene-change delta'
                      : '5% trim · 5 samples/seg'}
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
                        className={`py-1.5 px-3 rounded-xs text-xs font-medium transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-[#2C2A26] text-[#ECEAE4] font-semibold'
                            : 'text-[#A6A29A] hover:text-[#ECEAE4]'
                        }`}
                      >
                        {cnt} Frames{cnt === 6 && searchMode === 'deepsearch' ? ' (Deep)' : ''}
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

              {/* Search Pipeline Engine Toggles (Clean Hairline Rows, No Box-Inside-Box) */}
              <div className="p-5 flex-1 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#ECEAE4]">
                    Search Pipeline Engines
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setSettingsInitialTab('general');
                      setIsSettingsOpen(true);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-mono text-[#D97757] hover:text-[#E28769] underline underline-offset-4"
                  >
                    <Settings className="w-3 h-3" />
                    <span>Settings &amp; API Key</span>
                  </button>
                </div>

                <div className="divide-y divide-[#312F2B] border-t border-b border-[#312F2B]">
                  {/* Engine A */}
                  <label className="py-3 flex items-start gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={enableGeminiEngine}
                      onChange={(e) => setEnableGeminiEngine(e.target.checked)}
                      className="mt-0.5 accent-[#D97757] rounded-xs"
                    />
                    <div className="space-y-0.5 text-xs">
                      <span className="font-semibold text-[#ECEAE4] block">
                        Engine A — Gemini Multimodal Detective
                      </span>
                      <p className="text-[#A6A29A] leading-relaxed">
                        Extracts source title, creator, on-screen captions, quotes, authenticity
                        verification, and verified web links via Google Search Grounding.
                      </p>
                    </div>
                  </label>

                  {/* Full Video + Audio Option */}
                  <label
                    className={`py-3 flex items-start gap-3 text-xs ${
                      isClipUnder15MB && enableGeminiEngine
                        ? 'cursor-pointer'
                        : 'opacity-45 cursor-not-allowed'
                    }`}
                  >
                    <input
                      type="checkbox"
                      disabled={!isClipUnder15MB || !enableGeminiEngine}
                      checked={analyzeFullVideoAudio && isClipUnder15MB}
                      onChange={(e) => setAnalyzeFullVideoAudio(e.target.checked)}
                      className="mt-0.5 accent-[#D97757] rounded-xs"
                    />
                    <div className="space-y-0.5">
                      <span className="font-medium text-[#ECEAE4] block">
                        Analyze Full Video + Audio (clips ≤ 15 MB)
                      </span>
                      <p className="text-[#A6A29A] leading-relaxed">
                        {isClipUnder15MB
                          ? 'Includes the full video & audio stream for comprehensive frame-by-frame and dialogue analysis.'
                          : 'Current file exceeds 15 MB — analyzing extracted keyframes only.'}
                      </p>
                    </div>
                  </label>

                  {/* Engine B */}
                  <label className="py-3 flex items-start gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={enableLensEngine}
                      onChange={(e) => setEnableLensEngine(e.target.checked)}
                      className="mt-0.5 accent-[#D97757] rounded-xs"
                    />
                    <div className="space-y-0.5 text-xs">
                      <span className="font-semibold text-[#ECEAE4] block">
                        Engine B — Exact Visual Match via Google Lens (SerpApi)
                      </span>
                      <p className="text-[#A6A29A] leading-relaxed">
                        {searchMode === 'deepsearch'
                          ? 'Executes concurrent batch queries across all selected keyframes and classifies Complete, Partial, and Edited matches.'
                          : 'Queries each selected JPEG sequentially and ranks deduplicated web matches by keyframe hit count.'}
                      </p>
                    </div>
                  </label>
                </div>
              </div>

              {/* Execute Pipeline Button */}
              <div className="p-5 bg-[#1A1917]">
                <button
                  type="button"
                  data-testid="run-search-pipeline-btn"
                  disabled={isSearching || selectedFramesCount === 0}
                  onClick={handleRunSearchPipeline}
                  className="w-full py-2.5 px-4 rounded-md bg-[#D97757] hover:bg-[#E28769] disabled:opacity-40 text-xs font-semibold text-[#141311] transition-colors whitespace-nowrap flex items-center justify-center gap-2"
                >
                  {searchMode === 'deepsearch' && <Zap className="w-3.5 h-3.5 shrink-0" />}
                  <span>
                    {isSearching
                      ? searchStepText || 'Running Reverse Video Search...'
                      : searchMode === 'deepsearch'
                      ? `Run Reverse Video Search: DeepSearch (${selectedFramesCount} Frames)`
                      : `Run Reverse Video Search (${selectedFramesCount} Selected Frames)`}
                  </span>
                </button>
              </div>
            </div>
          </section>

          {/* Section 2: Horizontal Extracted Keyframes Filmstrip */}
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
            onBatchApplyCrop={handleBatchApplyCrop}
            isCompareMode={isCompareMode}
            onToggleCompareMode={() => setIsCompareMode((prev) => !prev)}
            showDevTelemetry={showDevTelemetry}
            highlightedFrameId={activeHighlightedFrameId}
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

          {/* Section 3: Results Dashboard & Utilities */}
          <ResultsDashboard
            geminiReport={geminiReport}
            lensMatches={lensMatches}
            frames={frames}
            videoDuration={videoDuration}
            geminiError={geminiError}
            lensError={lensError}
            isSearching={isSearching}
            searchStepText={searchStepText}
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
          />
        </main>
      </div>

      {/* Interactive Crop Modal */}
      {croppingFrame && (
        <CropModal
          frame={croppingFrame}
          onClose={() => setCroppingFrame(null)}
          onApplyCrop={handleApplyCrop}
          onResetOriginal={handleResetCrop}
        />
      )}

      {/* Settings Drawer for SerpApi Key, Data Hygiene & DevTools */}
      <SettingsDrawer
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        serpApiKey={serpApiKey}
        onSaveSerpApiKey={handleSaveSerpApiKey}
        hasServerSerpApiKey={hasServerSerpApiKey}
        hasGeminiKey={hasGeminiKey}
        retentionPolicy={retentionPolicy}
        onChangeRetentionPolicy={handleChangeRetentionPolicy}
        initialTab={settingsInitialTab}
        isHighContrast={isHighContrast}
        onToggleHighContrast={() => setIsHighContrast((prev) => !prev)}
        showDevTelemetry={showDevTelemetry}
        onToggleDevTelemetry={() => setShowDevTelemetry((prev) => !prev)}
        isCompareMode={isCompareMode}
        onToggleCompareMode={() => setIsCompareMode((prev) => !prev)}
        loadedVideoMetadata={loadedVideoMetadata}
        videoFilename={videoFilename}
        videoSizeBytes={videoSizeBytes}
        selectedFramesCount={selectedFramesCount}
        totalFramesCount={frames.length}
        onDownloadSessionJson={handleDownloadSessionJson}
        onBulkDeleteSelected={handleBulkDeleteSelectedFrames}
        onLoadSampleVideo={handleLoadBundledSampleVideo}
      />

      {/* Live Codebase Metrics & 7-Section Executive Architectural Dossier Modal */}
      <CodebaseDetailsView
        isOpen={isCodebaseViewOpen}
        onClose={() => setIsCodebaseViewOpen(false)}
      />
    </div>
  );
}
