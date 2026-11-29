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
  annotations?: FrameRegionAnnotation[];
  zoomSnapshots?: ForensicZoomSnapshot[];
}

export interface ForensicZoomSnapshot {
  id: string;
  frameId: string;
  timestamp: number;
  formattedTime: string;
  normX: number; // 0..1 center X
  normY: number; // 0..1 center Y
  zoomFactor: number; // e.g. 2.5
  cropRect: CropRect;
  dataUrl: string; // High-resolution cropped JPEG dataUrl of the zoomed forensic region
  width: number;
  height: number;
  label: string;
  createdAt: string;
}

export type FrameAnnotationToolMode = 'bbox' | 'highlight';

export type FrameAnnotationColor = '#EF4444' | '#F59E0B' | '#10B981' | '#3B82F6';

export interface FrameRegionAnnotation {
  id: string;
  tool: FrameAnnotationToolMode;
  x: number; // 0..1 normalized horizontal start
  y: number; // 0..1 normalized vertical start
  width: number; // 0..1 normalized width
  height: number; // 0..1 normalized height
  color: FrameAnnotationColor;
  label: string;
  createdAt: string;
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
      annotations?: FrameRegionAnnotation[];
      zoomSnapshots?: ForensicZoomSnapshot[];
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
    annotations?: FrameRegionAnnotation[];
    zoomSnapshots?: ForensicZoomSnapshot[];
  }>;
  geminiReport: GeminiDetectiveReport | null;
  lensMatches: AggregatedLensMatch[];
  bookmarks?: VideoBookmark[];
}

export type QueuedSearchTaskStatus =
  | 'queued'
  | 'running'
  | 'retrying'
  | 'completed'
  | 'failed';

export interface SearchTaskQueueItem {
  id: string;
  createdAt: string;
  videoFilename: string;
  searchMode: SearchMode;
  selectedFramesCount: number;
  selectedFrames: ExtractedFrame[];
  enableGeminiEngine: boolean;
  enableLensEngine: boolean;
  analyzeFullVideoAudio: boolean;
  isTrimEnabled: boolean;
  trimStartTime: number;
  trimEndTime: number;
  videoDuration: number;
  autoLabelOnDeepSearch: boolean;
  status: QueuedSearchTaskStatus;
  retryAttempt: number;
  maxRetries: number;
}

export interface ExponentialBackoffRetryState {
  isRetrying: boolean;
  attempt: number;
  maxRetries: number;
  delayMs: number;
  nextRetryTimestampMs: number | null;
  lastErrorStatus: number | null;
  reason: string | null;
}

export type QuotaHealthLevel = 'nominal' | 'warning' | 'critical';

export interface GeminiQuotaTelemetryState {
  rpmLimit: number;
  rpmUsed: number;
  rateLimitRemaining: number;
  rateLimitRemainingPercent: number;
  windowResetInSeconds: number;
  dailyLimit: number;
  dailyUsed: number;
  dailyRemaining: number;
  dailyUsagePercent: number;
  healthLevel: QuotaHealthLevel;
  healthLabel: string;
  activeModel: string;
  rateLimitHits429: number;
  totalRetriesExecuted: number;
  lastUpdatedAt: string;
}

export interface AutoSavedSessionSettings {
  searchMode: SearchMode;
  frameCountOption: FrameCountOption;
  autoLabelOnDeepSearch: boolean;
  enableGeminiEngine: boolean;
  enableLensEngine: boolean;
  analyzeFullVideoAudio: boolean;
  isHighContrast: boolean;
  showDevTelemetry: boolean;
  isCompareMode: boolean;
  resolutionDisplayMode: 'source' | 'frame';
  isSnapToNearestKeyframe: boolean;
  studioWorkstationMode: 'dual' | 'video' | 'image';
  retentionPolicy: HistoryRetentionPolicy;
  isTrimEnabled: boolean;
  trimStartTime: number;
  trimEndTime: number;
  currentPlayerTime: number;
}

export interface AutoSavedSessionSnapshot {
  version: 1;
  savedAt: string;
  videoFilename: string;
  videoSizeBytes: number;
  videoDuration: number;
  frames: ExtractedFrame[];
  bookmarks: VideoBookmark[];
  settings: AutoSavedSessionSettings;
  geminiReport: GeminiDetectiveReport | null;
  lensMatches: AggregatedLensMatch[];
}

export type MetadataExportFormat = 'csv' | 'json';

export interface DiffSliderClipGeometry {
  sliderPercent: number;
  clipPathInsetRightPercent: number;
  dividerLeftPercent: number;
  frameAVisiblePercent: number;
  frameBVisiblePercent: number;
}

export interface StudioKeyboardShortcutItem {
  id: string;
  keyBadge: string;
  title: string;
  category: 'Playback & Monitor' | 'Keyframe Forensics' | 'Search Pipeline' | 'Studio & Help';
  description: string;
}

export type GroundedLinkClusterCategory =
  | 'Official Media'
  | 'Social Commentary'
  | 'News/Press'
  | 'Deepfake/Synthetic Analysis';

export interface ClusteredGroundedLink extends GroundedSourceLink {
  category: GroundedLinkClusterCategory;
  confidenceScore: number;
  domainRationale: string;
  isSynthesizedCorroboration?: boolean;
}

export interface GroundedLinkClusterGroup {
  category: GroundedLinkClusterCategory;
  description: string;
  links: ClusteredGroundedLink[];
}

export type EngineConflictStatus =
  | 'corroborated'
  | 'conflict_unique_url'
  | 'conflict_unique_domain';

export interface KeyframeEngineComparisonLink {
  title: string;
  url: string;
  normalizedUrl: string;
  domain: string;
  engine: 'gemini' | 'lens';
  status: EngineConflictStatus;
  conflictNote: string;
  matchClassification?: MatchClassification;
  similarityScore?: number;
}

export interface KeyframeEngineComparisonResult {
  frameId: string;
  frameIndex: number;
  formattedTime: string;
  frameLabel: string;
  geminiHeadline: string;
  geminiSceneClue: string;
  geminiDetectedText: string;
  lensTopMatchTitle: string;
  lensTopSimilarityScore: number;
  geminiLinks: KeyframeEngineComparisonLink[];
  lensLinks: KeyframeEngineComparisonLink[];
  corroboratedUrlsCount: number;
  corroboratedDomainsCount: number;
  conflictingUrlsCount: number;
  conflictingDomains: string[];
  hasConflict: boolean;
  conflictSummary: string;
}

export type SyntheticAnomalyCategory =
  | 'High-Frequency Edge Artifact'
  | 'Unexpected Color / Chroma Noise'
  | 'Synthetic Frame Interpolation'
  | 'Clean Authentic Frame';

export interface SyntheticAnomalyFrameAssessment {
  frameId: string;
  frameIndex: number;
  timestamp: number;
  formattedTime: string;
  highFreqEdgeArtifactScore: number;
  colorNoiseChromaScore: number;
  interpolationRiskScore: number;
  combinedAnomalyRiskScore: number;
  isFlaggedAnomaly: boolean;
  anomalyCategory: SyntheticAnomalyCategory;
  severity: 'high' | 'moderate' | 'clean';
  forensicIndicators: string[];
  summaryNote: string;
}

export interface SyntheticAnomalyScanResult {
  totalFramesScanned: number;
  flaggedFramesCount: number;
  flaggedFrameIds: string[];
  overallSequenceRisk: 'High Manipulation Risk' | 'Moderate Artifact Warning' | 'Low / Authentic Variance';
  assessmentsByFrameId: Record<string, SyntheticAnomalyFrameAssessment>;
  assessments: SyntheticAnomalyFrameAssessment[];
}

export type PixelModificationStatus =
  | 'Reference Source'
  | 'Identical / Unmodified'
  | 'Slight Modification'
  | 'Moderate Visual Delta'
  | 'Scene / Cut Divergence';

export interface ReferenceFramePixelSimilarityResult {
  targetFrameId: string;
  referenceFrameId: string;
  referenceFrameNumber: number;
  referenceFormattedTime: string;
  isReferenceFrame: boolean;
  aiSimilarityScore: number;
  pixelDiffPercentage: number;
  edgeStructureSimilarity: number;
  lumaChromaConsistency: number;
  modificationStatus: PixelModificationStatus;
  summaryBadgeText: string;
  diagnosticNote: string;
}

export interface SharedVisualElementItem {
  id: string;
  label: string;
  category: 'Character / Subject' | 'Visible Text / Logo' | 'Scene / Architecture' | 'Optical / Encoding';
  occurrenceCount: number;
  totalComparedFrames: number;
  coveragePercent: number;
  matchedFrameIds: string[];
  matchedFormattedTimes: string[];
  highlightBox: {
    x: number;
    y: number;
    width: number;
    height: number;
    color: string;
  };
}

export interface ContactSheetFrameCell {
  frameId: string;
  frameIndex: number;
  slotLabel: string;
  formattedTime: string;
  label: string;
  aiSimilarityToFirst: number;
  pixelDeltaFromFirst: number;
  sharedElementIds: string[];
  sharedElementLabels: string[];
  consistencyScore: number;
}

export interface MultiFrameContactSheetAnalysis {
  comparedFramesCount: number;
  multiShotConsistencyScore: number;
  sharedElements: SharedVisualElementItem[];
  cells: ContactSheetFrameCell[];
  cellsByFrameId: Record<string, ContactSheetFrameCell>;
  summaryHeadline: string;
}






