import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Upload,
  Camera,
  Play,
  RefreshCw,
  Film,
  Contrast,
} from 'lucide-react';
import {
  AggregatedLensMatch,
  ExtractedFrame,
  FrameCountOption,
  FrameMatchPayload,
  GeminiDetectiveReport,
  HistoryRetentionPolicy,
  SearchHistoryItem,
} from './types/frametrace';
import {
  aggregateAndRankLensMatches,
  buildMarkdownReport,
  buildSessionExportJson,
  enforceHistoryRetentionPolicy,
  formatTimestamp,
  formatVideoMetadataSummary,
  getHighContrastVideoFilter,
  inferVideoMimeType,
  LoadedVideoMetadata,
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

const LOCAL_STORAGE_HISTORY_KEY = 'frametrace_history_v4';
const LOCAL_STORAGE_SERPAPI_KEY = 'frametrace_serpapi_key_v1';
const LOCAL_STORAGE_RETENTION_KEY = 'frametrace_history_retention_v1';

const DEFAULT_SAMPLE_VIDEO_URL = '/sample/marvel_doomsday_trailer.mp4';
const DEFAULT_SAMPLE_FILENAME = 'marvel_doomsday_trailer.mp4';
const DEFAULT_SAMPLE_SIZE_BYTES = 14908570;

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
  analyzedWithVideoAudio: false,
};

const INITIAL_SAMPLE_LENS_MATCHES: AggregatedLensMatch[] = [
  {
    url: 'https://www.youtube.com/watch?v=Wb8Tq_HD4E8',
    normalizedUrl: 'youtube.com/watch?v=Wb8Tq_HD4E8',
    title: 'Marvel Studios\' Avengers: Doomsday — Official Trailer (December 2026)',
    domain: 'youtube.com',
    platform: 'YouTube',
    thumbnail: '',
    hits: 4,
    totalFrames: 4,
    matchedTimestamps: ['00:26.4', '00:60.4', '01:34.3', '02:08.3'],
    matchedFrameIds: [],
    bestPosition: 1,
  },
  {
    url: 'https://archive.org/details/avengers-doomsday-trailer-5-4k-prores',
    normalizedUrl: 'archive.org/details/avengers-doomsday-trailer-5-4k-prores',
    title: 'Avengers: Doomsday | Trailer #5 [4K ProRes 7.1 Atmos Master] — Internet Archive',
    domain: 'archive.org',
    platform: 'News & Web',
    thumbnail: '',
    hits: 4,
    totalFrames: 4,
    matchedTimestamps: ['00:26.4', '00:60.4', '01:34.3', '02:08.3'],
    matchedFrameIds: [],
    bestPosition: 1,
  },
  {
    url: 'https://www.reddit.com/r/MarvelStudios/comments/avengers_doomsday_trailer_breakdown/',
    normalizedUrl: 'reddit.com/r/marvelstudios/comments/avengers_doomsday_trailer_breakdown',
    title: 'Avengers: Doomsday Trailer Frame-by-Frame Easter Eggs & Doctor Doom Breakdown — r/MarvelStudios',
    domain: 'reddit.com',
    platform: 'Reddit',
    thumbnail: '',
    hits: 3,
    totalFrames: 4,
    matchedTimestamps: ['00:26.4', '00:60.4', '01:34.3'],
    matchedFrameIds: [],
    bestPosition: 2,
  },
  {
    url: 'https://www.marvel.com/movies/avengers-doomsday',
    normalizedUrl: 'marvel.com/movies/avengers-doomsday',
    title: 'Avengers: Doomsday (December 2026) — Cast, Russo Brothers Direction & Official Stills | Marvel.com',
    domain: 'marvel.com',
    platform: 'News & Web',
    thumbnail: '',
    hits: 2,
    totalFrames: 4,
    matchedTimestamps: ['00:60.4', '01:34.3'],
    matchedFrameIds: [],
    bestPosition: 3,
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

  // Extraction Configuration
  const [frameCountOption, setFrameCountOption] = useState<FrameCountOption>(4);
  const [frames, setFrames] = useState<ExtractedFrame[]>([]);
  const [isExtracting, setIsExtracting] = useState<boolean>(false);
  const [extractionStatusText, setExtractionStatusText] = useState<string>('');
  const [croppingFrame, setCroppingFrame] = useState<ExtractedFrame | null>(null);

  // Search Engine Toggles
  const [enableGeminiEngine, setEnableGeminiEngine] = useState<boolean>(true);
  const [enableLensEngine, setEnableLensEngine] = useState<boolean>(false);
  const [analyzeFullVideoAudio, setAnalyzeFullVideoAudio] = useState<boolean>(false);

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

  // Settings & History
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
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

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mainWorkspaceRef = useRef<HTMLElement | null>(null);
  const dragDepthRef = useRef<number>(0);
  const shortcutTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    // Extract real keyframes from the bundled Marvel Doomsday trailer on initial load
    runSmartAutoExtraction(DEFAULT_SAMPLE_VIDEO_URL, 4, true);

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
    mimeHint?: string
  ) => {
    setIsExtracting(true);
    setExtractionStatusText(
      `Skipping first/last 5% of timeline · Dividing into ${count} segments · Sampling 5 frames per segment...`
    );
    try {
      const {
        frames: extracted,
        duration,
        videoWidth,
        videoHeight,
      } = await autoExtractSmartKeyframes(urlToExtract, count, (prog) => {
        setExtractionStatusText(prog.message);
      });
      setFrames(extracted);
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
    } catch (err: unknown) {
      // Fallback if headless environment cannot decode video
      const fallback = generateForensicSampleKeyframes(count);
      setFrames(fallback);
      if (!isSampleVideo) {
        const msg = err instanceof Error ? err.message : 'Failed to extract frames from video.';
        setGeminiError(msg);
      }
    } finally {
      setIsExtracting(false);
      setExtractionStatusText('');
    }
  };

  const handleFrameCountChange = async (newCount: FrameCountOption) => {
    setFrameCountOption(newCount);
    if (videoObjectUrl) {
      const isSample = videoObjectUrl === DEFAULT_SAMPLE_VIDEO_URL;
      await runSmartAutoExtraction(
        videoObjectUrl,
        newCount,
        isSample,
        loadedVideoMetadata.mimeType
      );
    } else {
      setFrames(generateForensicSampleKeyframes(newCount));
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

    let nextGeminiReport: GeminiDetectiveReport | null = geminiReport;
    let nextLensMatches: AggregatedLensMatch[] = lensMatches;

    try {
      if (enableGeminiEngine) {
        setSearchStepText(
          `Engine A · Analyzing ${selectedFrames.length} keyframes with Gemini Multimodal Detective & Google Search Grounding...`
        );

        let videoBase64: string | null = null;
        let videoMimeType: string | null = null;

        if (analyzeFullVideoAudio && videoFile && videoFile.size <= 15 * 1024 * 1024) {
          setSearchStepText(
            `Engine A · Encoding full video + audio clip (${(videoFile.size / (1024 * 1024)).toFixed(1)} MB) for multimodal dialogue & lyrics analysis...`
          );
          videoBase64 = await fileToBase64(videoFile);
          videoMimeType = videoFile.type || 'video/mp4';
        }

        const resp = await fetch('/api/search/gemini', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            frames: selectedFrames.map((f) => ({
              id: f.id,
              timestamp: f.timestamp,
              formattedTime: f.formattedTime,
              dataUrl: f.dataUrl,
            })),
            videoBase64,
            videoMimeType,
            videoFilename,
          }),
        });

        const data = await resp.json();
        if (!resp.ok || data.error) {
          setGeminiError(data.error || `Gemini analysis returned HTTP ${resp.status}`);
        } else if (data.report) {
          nextGeminiReport = data.report;
          setGeminiReport(data.report);
        }
      }

      if (enableLensEngine) {
        const framePayloads: FrameMatchPayload[] = [];
        let encounteredKeyError = false;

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
      geminiReport,
      lensMatches,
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
      geminiReport,
      lensMatches,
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
    setTimeout(() => URL.revokeObjectURL(url), 5000);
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

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => {
      window.removeEventListener('keydown', handleGlobalKeyDown);
      if (shortcutTimeoutRef.current) {
        window.clearTimeout(shortcutTimeoutRef.current);
      }
    };
  }, []);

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
            onClick={() => setIsSettingsOpen(true)}
            className="hover:text-[#ECEAE4] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            API Credentials
          </button>
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center gap-3 shrink-0">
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
          {/* Editorial Workspace Header (Claude aesthetic) */}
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
              <p className="text-xs font-mono text-[#A6A29A]">
                Active Reel: <span className="text-[#ECEAE4]">{videoFilename}</span> ·{' '}
                {(videoSizeBytes / (1024 * 1024)).toFixed(2)} MB
              </p>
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
                {lastShortcutTriggered && (
                  <span
                    data-testid="shortcut-feedback-badge"
                    className="ml-1 px-2 py-0.5 rounded bg-[#D97757]/15 border border-[#D97757]/40 text-[#D97757] font-semibold"
                  >
                    {lastShortcutTriggered}
                  </span>
                )}
              </div>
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
              {/* Top Monitor Bar with Video Element Metadata Summary (Resolution, Frame Rate, MIME Type) */}
              <div className="px-5 py-3.5 border-b border-[#312F2B] flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-baseline gap-2.5">
                  <h2 className="text-base font-serif-editorial font-semibold text-[#ECEAE4] tracking-tight">
                    Source Monitor &amp; Scrubber
                  </h2>
                  <span
                    data-testid="source-monitor-metadata"
                    className="text-xs font-mono text-[#A6A29A]"
                  >
                    {formatVideoMetadataSummary(loadedVideoMetadata)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {/* High Contrast Mode Toggle Button */}
                  <button
                    type="button"
                    data-testid="toggle-high-contrast-btn"
                    aria-pressed={isHighContrast}
                    onClick={() => setIsHighContrast((prev) => !prev)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                      isHighContrast
                        ? 'bg-[#D97757] border-[#D97757] text-[#141311] font-semibold'
                        : 'bg-[#1A1917] hover:bg-[#2C2A26] border-[#312F2B] text-[#ECEAE4]'
                    }`}
                  >
                    <Contrast className="w-3.5 h-3.5" />
                    <span>High Contrast</span>
                  </button>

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
                className="relative bg-black border-2 border-[#1A1917] overflow-hidden"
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
                </div>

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
                    ref={videoRef}
                    src={videoObjectUrl}
                    poster={
                      videoObjectUrl === DEFAULT_SAMPLE_VIDEO_URL
                        ? '/sample/frames/doomsday_1.jpg'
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
                          ? 'url(/sample/frames/doomsday_1.jpg)'
                          : undefined,
                      backgroundSize: 'contain',
                      backgroundPosition: 'center',
                      backgroundRepeat: 'no-repeat',
                    }}
                    onTimeUpdate={(e) => setCurrentPlayerTime(e.currentTarget.currentTime)}
                    onLoadedMetadata={(e) => {
                      const el = e.currentTarget;
                      if (el.duration && Number.isFinite(el.duration)) {
                        setVideoDuration(el.duration);
                      }

                      // Pull resolution, frame rate, and MIME type from the loaded video element
                      const width = el.videoWidth || 1280;
                      const height = el.videoHeight || 720;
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

              {/* Scrubber Timeline Slider + "+ Capture Current Frame" Button */}
              <div className="px-5 py-3.5 border-t border-[#312F2B] flex flex-wrap items-center justify-between gap-4 bg-[#1A1917]">
                <div className="flex-1 min-w-[200px] flex items-center gap-3">
                  <Play className="w-3.5 h-3.5 text-[#A6A29A] shrink-0" />
                  <input
                    type="range"
                    aria-label="Scrub video timeline timestamp"
                    min={0}
                    max={Math.max(1, Number(videoDuration.toFixed(1)))}
                    step={0.1}
                    value={Math.min(currentPlayerTime, videoDuration)}
                    onChange={(e) => {
                      const nextTime = parseFloat(e.target.value);
                      setCurrentPlayerTime(nextTime);
                      if (videoRef.current) {
                        videoRef.current.currentTime = nextTime;
                      }
                    }}
                    className="w-full accent-[#D97757] cursor-pointer"
                  />
                  <span className="text-xs font-mono text-[#ECEAE4] whitespace-nowrap">
                    {formatTimestamp(currentPlayerTime)} / {formatTimestamp(videoDuration)}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={handleCaptureCurrentFrame}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#ECEAE4] bg-[#22211E] hover:bg-[#2C2A26] border border-[#3E3B36] rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  <Camera className="w-3.5 h-3.5 text-[#D97757]" />
                  <span>+ Capture Current Frame</span>
                </button>
              </div>
            </div>

            {/* Right 5 Columns: Extraction Density & Search Engine Deck */}
            <div className="lg:col-span-5 flex flex-col justify-between divide-y divide-[#312F2B]">
              {/* Auto-Extract Segment Selector */}
              <div className="p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#ECEAE4]">
                    Auto-Extract Keyframe Density
                  </span>
                  <span className="text-xs font-mono text-[#A6A29A]">
                    5% trim · 5 samples/seg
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

              {/* Search Pipeline Engine Toggles (Clean Hairline Rows, No Box-Inside-Box) */}
              <div className="p-5 flex-1 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#ECEAE4]">
                    Search Pipeline Engines
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsSettingsOpen(true)}
                    className="text-xs font-mono text-[#D97757] hover:text-[#E28769] underline underline-offset-4"
                  >
                    Configure SerpApi Key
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
                        Extracts source title, creator, on-screen captions, quotes, and verified web
                        links via Google Search Grounding.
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
                          ? 'Includes the audio stream so Gemini can transcribe spoken dialogue and music lyrics.'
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
                        Queries each selected JPEG sequentially and ranks deduplicated web matches
                        by keyframe hit count.
                      </p>
                    </div>
                  </label>
                </div>
              </div>

              {/* Execute Pipeline Button */}
              <div className="p-5 bg-[#1A1917]">
                <button
                  type="button"
                  disabled={isSearching || selectedFramesCount === 0}
                  onClick={handleRunSearchPipeline}
                  className="w-full py-2.5 px-4 rounded-md bg-[#D97757] hover:bg-[#E28769] disabled:opacity-40 text-xs font-semibold text-[#141311] transition-colors whitespace-nowrap"
                >
                  {isSearching
                    ? searchStepText || 'Running Reverse Video Search...'
                    : `Run Reverse Video Search (${selectedFramesCount} Selected Frames)`}
                </button>
              </div>
            </div>
          </section>

          {/* Section 2: Horizontal Extracted Keyframes Filmstrip */}
          <Filmstrip
            frames={frames}
            videoFilename={videoFilename}
            onToggleSelect={handleToggleFrameSelect}
            onSelectAll={handleSelectAllFrames}
            onOpenCrop={(frame) => setCroppingFrame(frame)}
            onDeleteFrame={handleDeleteFrame}
            onBulkDeleteSelected={handleBulkDeleteSelectedFrames}
            onSeekToTimestamp={(ts) => {
              setCurrentPlayerTime(ts);
              if (videoRef.current) {
                videoRef.current.currentTime = ts;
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
            onOpenSettings={() => setIsSettingsOpen(true)}
            totalSelectedFrames={Math.max(1, selectedFramesCount)}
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

      {/* Settings Drawer for SerpApi Key & Data Hygiene */}
      <SettingsDrawer
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        serpApiKey={serpApiKey}
        onSaveSerpApiKey={handleSaveSerpApiKey}
        hasServerSerpApiKey={hasServerSerpApiKey}
        hasGeminiKey={hasGeminiKey}
        retentionPolicy={retentionPolicy}
        onChangeRetentionPolicy={handleChangeRetentionPolicy}
      />
    </div>
  );
}
