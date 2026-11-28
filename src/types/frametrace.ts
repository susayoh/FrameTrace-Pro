export type FrameCountOption = 3 | 4 | 6;

export type SearchMode = 'standard' | 'deepsearch';

export type FilmstripFilterMode = 'all' | 'selected' | 'labeled' | 'below_threshold';

export type FilmstripSortMode = 'timestamp_asc' | 'timestamp_desc' | 'label_asc';

export type MatchClassification =
  | 'Complete Match'
  | 'Partial Match'
  | 'Edited / Remixed Version';

export interface ExtractedFrame {
  id: string;
  timestamp: number;
  formattedTime: string;
  dataUrl: string; // Current (possibly cropped) JPEG data URL (< 450KB, max 1280px width)
  originalDataUrl: string; // Original extracted JPEG data URL for resetting crop
  width: number;
  height: number;
  originalWidth: number;
  originalHeight: number;
  sizeBytes: number;
  sharpnessScore: number;
  selected: boolean;
  isCropped: boolean;
  source: 'auto' | 'manual' | 'sample';
  segmentIndex?: number;
  label?: string;
  similarityScore?: number;
}

export interface GroundedSourceLink {
  title: string;
  uri: string;
  domain: string;
}

export interface DeepSearchMatchVariant {
  title: string;
  matchType: MatchClassification;
  sourceOrPlatform: string;
  notes: string;
  url?: string;
}

export interface FrameSceneAnnotation {
  frameIndex: number;
  timestamp?: string;
  detectedTextOrLogo?: string;
  sceneDescription: string;
  suggestedLabel: string;
}

export interface DeepSearchMetrics {
  totalFramesScanned: number;
  timelineCoverage?: string;
  sceneTransitionsDetected?: number;
  priorityQueueTier?: string;
  authenticityScore: number;
  processingTimeMs?: number;
  completeMatchesFound: number;
  partialMatchesFound: number;
  editedVersionsFound: number;
}

export interface GeminiDetectiveReport {
  likelyTitle: string;
  likelyCreatorOrSource: string;
  confidenceLevel: 'High' | 'Medium' | 'Exploratory';
  executiveSummary: string;
  visibleTextAndLogos: string[];
  spokenQuotesOrLyrics: string[];
  visualClues: {
    peopleOrCharacters: string[];
    locationsOrSettings: string[];
    mediaOrGameElements: string[];
  };
  searchQueriesSuggested: string[];
  groundedLinks: GroundedSourceLink[];
  analyzedWithVideoAudio: boolean;
  searchMode?: SearchMode;
  authenticityAssessment?: string;
  matchVariants?: DeepSearchMatchVariant[];
  deepSearchMetrics?: DeepSearchMetrics;
  frameAnnotations?: FrameSceneAnnotation[];
  trimmedRange?: VideoTrimRange;
}

export interface VideoTrimRange {
  enabled: boolean;
  startTime: number;
  endTime: number;
  formattedStart: string;
  formattedEnd: string;
  clipDuration: number;
}

export type DiffBlendMode =
  | 'subtraction'
  | 'heatmap'
  | 'exclusion'
  | 'onion_skin';

export type PlatformCategory = 'All' | 'YouTube' | 'Reddit' | 'TikTok / Social' | 'News & Web';

export interface RawVisualMatch {
  title: string;
  link: string;
  source?: string;
  thumbnail?: string;
  position?: number;
}

export interface FrameMatchPayload {
  frameId: string;
  timestamp: number;
  formattedTime: string;
  matches: RawVisualMatch[];
}

export interface AggregatedLensMatch {
  url: string;
  normalizedUrl: string;
  title: string;
  domain: string;
  platform: Exclude<PlatformCategory, 'All'>;
  thumbnail: string;
  hits: number;
  totalFrames: number;
  matchedTimestamps: string[];
  matchedFrameIds: string[];
  bestPosition: number;
  matchClassification?: MatchClassification;
  similarityScore?: number;
}

export interface SearchHistoryItem {
  id: string;
  videoFilename: string;
  searchedAt: string; // ISO string
  frameCount: number;
  summary: string;
  likelyTitle: string;
  searchMode?: SearchMode;
  topLinks: {
    title: string;
    url: string;
    sourceType: 'Gemini Grounded' | 'Google Lens';
    matchBadge?: string;
  }[];
  geminiReport: GeminiDetectiveReport | null;
  lensMatches: AggregatedLensMatch[];
}

export interface CropRect {
  x: number; // 0..1 normalized
  y: number; // 0..1 normalized
  width: number; // 0..1 normalized
  height: number; // 0..1 normalized
}

export type HistoryRetentionPolicy = 'keep_all' | 'keep_last_10' | 'clear_on_close';

export interface SessionExportPayload {
  schemaVersion: '1.0.0';
  application: 'FrameTrace';
  exportedAt: string;
  retentionPolicy: HistoryRetentionPolicy;
  activeSession: {
    videoFilename: string;
    videoSizeBytes: number;
    videoDurationSeconds: number;
    selectedFrameCount: number;
    totalFrameCount: number;
    searchMode?: SearchMode;
    framesMetadata: Array<{
      id: string;
      timestamp: number;
      formattedTime: string;
      width: number;
      height: number;
      originalWidth: number;
      originalHeight: number;
      sizeBytes: number;
      sharpnessScore: number;
      selected: boolean;
      isCropped: boolean;
      source: 'auto' | 'manual' | 'sample';
      label?: string;
    }>;
    geminiReport: GeminiDetectiveReport | null;
    lensMatches: AggregatedLensMatch[];
    bookmarks?: VideoBookmark[];
  };
  historyCount: number;
  history: SearchHistoryItem[];
}

export interface VideoBookmark {
  id: string;
  timestamp: number;
  formattedTime: string;
  label?: string;
  thumbnailDataUrl?: string;
  createdAt: string;
}

export interface HeatmapSegment {
  binIndex: number;
  startTime: number;
  endTime: number;
  centerTime: number;
  formattedRange: string;
  similarityScore: number; // 0..100 normalized online visual similarity intensity
  matchHitsCount: number;
  topMatchedSources: string[];
  hasExtractedKeyframe: boolean;
}

export interface SharedTracePayload {
  v: 1;
  readOnly: true;
  sharedAt: string;
  videoFilename: string;
  videoDuration: number;
  searchMode: SearchMode;
  frameCount: number;
  framesSummary: Array<{
    id: string;
    timestamp: number;
    formattedTime: string;
    width: number;
    height: number;
    sizeBytes: number;
    sharpnessScore: number;
    selected: boolean;
    label?: string;
  }>;
  geminiReport: GeminiDetectiveReport | null;
  lensMatches: AggregatedLensMatch[];
  bookmarks?: VideoBookmark[];
}


