export type FrameCountOption = 3 | 4 | 6;

export type SearchMode = 'standard' | 'deepsearch';

export type HybridSearchMode = 'auto' | 'fast' | 'deep';

export type DetectedContentCategory = 'live-action' | 'anime' | 'gaming' | 'news';

export type PipelineStageId =
  | 'local_cache'
  | 'tier1_fast'
  | 'thumbnail_verify'
  | 'tier2_deep';

export type PipelineStageStatus = 'pending' | 'active' | 'completed' | 'skipped';

export interface PipelineStageTelemetryItem {
  id: PipelineStageId;
  label: string;
  shortLabel?: string;
  status: PipelineStageStatus;
  detailText: string;
  detail?: string;
  elapsedMs?: number;
  durationMs?: number;
  apiCallsUsed?: number;
}

export interface StreamingPipelineTelemetry {
  mode: HybridSearchMode;
  isStreaming: boolean;
  activeStage: PipelineStageId;
  stages: PipelineStageTelemetryItem[];
  elapsedMs: number;
  apiCallsConsumed: number;
  earlyExitTriggered: boolean;
  earlyExitReason?: string;
  tier1ConfidenceScore: number;
  verifiedThumbnailsCount: number;
  clusteredFramesSent: number;
  blackBarsStrippedCount: number;
  mirroredFallbacksPrepared: number;
  activePivotClue?: string | null;
}

export interface ConditionedFramePayload {
  id: string;
  timestamp: number;
  formattedTime: string;
  dataUrl: string;
  dHash64: string;
  sharpnessScore: number;
  clusterIndex: number;
  clusterSize: number;
  blackBarsStripped: boolean;
  cropBounds?: { top: number; bottom: number; left: number; right: number };
  mirroredDataUrl?: string;
  mirroredDHash64?: string;
}

export interface LocalFingerprintCacheEntry {
  id: string;
  videoFilename: string;
  likelyTitle?: string;
  cachedAt: string;
  frameDHashes: string[];
  primaryDHash: string;
  geminiReport: GeminiDetectiveReport;
  lensMatches: AggregatedLensMatch[];
  hybridMode: HybridSearchMode;
}

export interface LocalFingerprintMatchResult {
  hit: boolean;
  entry: LocalFingerprintCacheEntry | null;
  minHammingDistance: number;
  bestHammingDistance?: number;
  averageHammingDistance: number;
  similarityPercent: number;
  matchedFramesCount: number;
}

export interface ClueChipItem {
  id: string;
  text: string;
  label?: string;
  category: 'ocr' | 'quote' | 'handle' | 'entity';
  prefix: string;
  query: string;
}

export type FilmstripFilterMode =
  | 'all'
  | 'selected'
  | 'labeled'
  | 'below_threshold'
  | 'flagged_anomalies';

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
  dHash64?: string;
  blackBarsStripped?: boolean;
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
  publishedDate?: string;
  verifiedVisualMatchPercent?: number;
  isEarliestKnownSource?: boolean;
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

export type WebMentionCategory =
  | 'Official Release'
  | 'News & Press'
  | 'Social & Community'
  | 'Database & Wiki';

export interface WebMentionItem {
  title: string;
  sourceName: string;
  category: WebMentionCategory;
  publishedOrSeenDate: string;
  snippet: string;
  url: string;
}

export interface CrossPlatformFootprintItem {
  platform: string;
  status: string;
  matchCountEstimate: string;
  searchUrl: string;
}

export interface WebIntelligenceProfile {
  firstSeenOrReleaseDate: string;
  mediaFormatAndGenre: string;
  officialDistributorOrNetwork: string;
  castAndKeyCredits: string[];
  publicReceptionOrViralContext: string;
  webMentions: WebMentionItem[];
  crossPlatformFootprint: CrossPlatformFootprintItem[];
}

export type VideoContentCategoryBucket =
  | 'Action'
  | 'Documentary'
  | 'Social Media'
  | 'Sci-Fi & Fantasy'
  | 'Gaming & Esports'
  | 'Animation & Anime'
  | 'News & Broadcast'
  | 'Drama & Cinema'
  | 'Music & Performance'
  | 'Tutorial & Tech';

export interface VideoContentAutoTagProfile {
  primaryCategory: VideoContentCategoryBucket;
  secondaryTags: string[];
  allBucketsMatched: VideoContentCategoryBucket[];
  confidence: 'High' | 'Medium' | 'Inferred';
  rationale: string;
}

export interface SearchProgressStepItem {
  stepNumber: 1 | 2 | 3 | 4;
  shortLabel: string;
  fullTitle: string;
  status: 'completed' | 'active' | 'pending';
  fillPercent?: number;
}

export interface SearchProgressStepInfo {
  currentStepNumber: 1 | 2 | 3 | 4;
  totalSteps: 4;
  stepBadgeText: string;
  stepTitle: string;
  detailMessage: string;
  steps: SearchProgressStepItem[];
}

export interface TraceMoeAnimeMatch {
  anilistId?: number;
  AnimeTitle: string;
  animeTitle?: string;
  episode: string | number;
  fromSeconds: number;
  toSeconds: number;
  timestampFormatted?: string;
  similarityPercent: number;
  previewImageUrl?: string;
  videoPreviewUrl?: string;
}

export interface GeminiDetectiveReport {
  likelyTitle: string;
  likelyCreatorOrSource: string;
  confidenceLevel: 'High' | 'Medium' | 'Exploratory';
  confidenceScore?: number; // 0..100 numeric score from Tier 1 / Tier 2
  detectedContentCategory?: DetectedContentCategory;
  extractedHandles?: string[];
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
  hybridMode?: HybridSearchMode;
  hybridSearchMode?: HybridSearchMode;
  tierExecuted?: 'tier0_cache' | 'tier1_fast' | 'tier2_deep';
  earlyExitTriggered?: boolean;
  earlyExitReason?: string;
  apiCallsConsumed?: number;
  elapsedMs?: number;
  pivotClueQuery?: string;
  traceMoeMatch?: TraceMoeAnimeMatch;
  authenticityAssessment?: string;
  matchVariants?: DeepSearchMatchVariant[];
  deepSearchMetrics?: DeepSearchMetrics;
  frameAnnotations?: FrameSceneAnnotation[];
  trimmedRange?: VideoTrimRange;
  webIntelligence?: WebIntelligenceProfile;
  contentAutoTags?: VideoContentAutoTagProfile;
  fallbackUsed?: boolean;
  fallbackReason?: string;
  cacheMeta?: {
    cached: boolean;
    cachedAt?: number;
    sourceBuildVersion?: string;
    currentBuildVersion: string;
    isLegacyBuild?: boolean;
    matchedKey?: string;
    hammingDistance?: number;
    ttlRemainingMs?: number;
  };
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
  publishedDate?: string;
  verifiedVisualMatchPercent?: number;
  dHashHammingDistance?: number;
  thumbnailHammingDistance?: number;
  cacheMeta?: {
    cached: boolean;
    cachedAt?: number;
    sourceBuildVersion?: string;
    currentBuildVersion: string;
    isLegacyBuild?: boolean;
    matchedKey?: string;
    hammingDistance?: number;
    ttlRemainingMs?: number;
  };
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
  verifiedVisualMatchPercent?: number;
  dHashHammingDistance?: number;
  thumbnailHammingDistance?: number;
  publishedDate?: string;
  publishedTimestampMs?: number;
  isEarliestKnownSource?: boolean;
  isMostFramesMatched?: boolean;
  discoveryTier?: 'tier0_cache' | 'tier1_fast' | 'tier2_deep' | 'trace_moe' | 'yandex';
  cacheMeta?: {
    cached: boolean;
    cachedAt?: number;
    sourceBuildVersion?: string;
    currentBuildVersion: string;
    isLegacyBuild?: boolean;
    matchedKey?: string;
    hammingDistance?: number;
    ttlRemainingMs?: number;
  };
}

export interface StandaloneImageHistorySnapshot {
  filename: string;
  dataUrl: string;
  originalDataUrl: string;
  width: number;
  height: number;
  originalWidth: number;
  originalHeight: number;
  sizeBytes: number;
  sharpnessScore: number;
  isCropped: boolean;
  activeRatio?: string;
}

export type DescriptionSubjectCategory =
  | 'any'
  | 'person_character'
  | 'movie_tv_scene'
  | 'object_product'
  | 'anime_gaming'
  | 'viral_clip_meme';

export interface DescriptionCandidateEntity {
  id: string;
  name: string;
  entityType: string;
  creatorOrOrigin: string;
  releaseYearOrEra: string;
  confidencePercent: number;
  whyItMatches: string;
  matchingTraits: string[];
  primaryUrl: string;
  verificationQueries: string[];
  thumbnailUrl?: string;
  imageGallery?: string[];
  imageCaption?: string;
}

export interface DescriptionQueryHistorySnapshot {
  description: string;
  subjectCategory: DescriptionSubjectCategory;
  eraOrYearHint?: string;
  quoteOrDialogueHint?: string;
  visualDetailsHint?: string;
  candidateEntities?: DescriptionCandidateEntity[];
}

export interface FileToolsScanFileSummary {
  id: string;
  name: string;
  relativePath: string;
  width: number;
  height: number;
  megapixels: number;
  sizeBytes: number;
  sharpnessScore: number;
  sharpnessTier: 'Razor Sharp' | 'Clear' | 'Soft' | 'Blurry';
  sha256: string;
  dHashHex: string;
  dHashBinary?: string;
  dHash256?: string;
  centerDHash?: string;
  colorHist?: number[];
  isBest: boolean;
  keep: boolean;
  thumbnailDataUrl: string; // Tiny compressed JPEG preview (maxWidth 200px, quality 0.5)
}

export interface FileToolsClusterSnapshot {
  groupId: string;
  maxSimilarityPercent: number;
  isExactByteMatch: boolean;
  savableBytes: number;
  items: FileToolsScanFileSummary[];
}

export interface FileToolsScanHistorySnapshot {
  sourceType: 'filetools';
  title: string;
  fileCount: number;
  totalSizeBytes: number;
  duplicatesFound: number;
  savableBytes: number;
  timestamp: string;
  clusterSnapshots: FileToolsClusterSnapshot[]; // up to 12 duplicate clusters
  topQualityFiles: FileToolsScanFileSummary[]; // top 12 sharpest/blurriest summaries
}

export interface SearchHistoryItem {
  id: string;
  videoFilename: string;
  searchedAt: string; // ISO string
  frameCount: number;
  summary: string;
  likelyTitle: string;
  searchMode?: SearchMode;
  mediaType?: 'video' | 'image' | 'description';
  sourceType?: 'filetools';
  pinned?: boolean;
  videoObjectUrl?: string;
  previewImageUrl?: string;
  topLinks: {
    title: string;
    url: string;
    sourceType: 'Gemini Grounded' | 'Google Lens';
    matchBadge?: string;
  }[];
  geminiReport: GeminiDetectiveReport | null;
  lensMatches: AggregatedLensMatch[];
  framesSnapshot?: ExtractedFrame[];
  videoDuration?: number;
  standaloneImageSnapshot?: StandaloneImageHistorySnapshot;
  descriptionQuerySnapshot?: DescriptionQueryHistorySnapshot;
  fileToolsScanSnapshot?: FileToolsScanHistorySnapshot;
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
  studioWorkstationMode: 'dual' | 'video' | 'image' | 'describe';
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
  confidenceThreshold: number;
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

export interface AiAnomalyBackgroundJobState {
  enabled: boolean;
  status: 'idle' | 'scanning' | 'completed';
  scannedFramesCount: number;
  totalFramesCount: number;
  progressPercent: number;
  activeScanningFrameTime: string | null;
  flaggedFramesCount: number;
  flaggedFrameIds: string[];
  confidenceThreshold: number;
  lastCompletedAt: string | null;
}

export interface MultiFrameContactSheetAnalysis {
  comparedFramesCount: number;
  multiShotConsistencyScore: number;
  sharedElements: SharedVisualElementItem[];
  cells: ContactSheetFrameCell[];
  cellsByFrameId: Record<string, ContactSheetFrameCell>;
  summaryHeadline: string;
}

export type AnomalyHeatmapMetricLayer =
  | 'combined'
  | 'edge_artifacts'
  | 'color_noise'
  | 'interpolation';

export interface AnomalyTimelineHeatmapBin {
  binIndex: number;
  startTime: number;
  endTime: number;
  centerTime: number;
  formattedRange: string;
  anomalyIntensityScore: number;
  edgeArtifactIntensity: number;
  colorNoiseIntensity: number;
  interpolationIntensity: number;
  isHotspot: boolean;
  severity: 'critical_hotspot' | 'elevated_warning' | 'nominal_authentic';
  dominantCategory: SyntheticAnomalyCategory;
  nearestFlaggedFrameId: string | null;
  nearestFlaggedFrameIndex: number | null;
  nearestFlaggedFormattedTime: string | null;
  tooltipSummary: string;
}

export interface AnomalyTimelineHotspotPeak {
  id: string;
  binIndex: number;
  timestamp: number;
  formattedTime: string;
  formattedWindow: string;
  peakIntensityScore: number;
  edgeArtifactScore: number;
  colorNoiseScore: number;
  interpolationScore: number;
  anomalyCategory: SyntheticAnomalyCategory;
  frameId: string | null;
  frameIndex: number | null;
  summaryReason: string;
}

export interface FullVideoAnomalyTimelineHeatmap {
  totalDurationSeconds: number;
  formattedDuration: string;
  binCount: number;
  bins: AnomalyTimelineHeatmapBin[];
  hotspots: AnomalyTimelineHotspotPeak[];
  peakHotspot: AnomalyTimelineHotspotPeak | null;
  maxIntensityScore: number;
  hotspotBinsCount: number;
  hotspotCoveragePercent: number;
  flaggedFramesCount: number;
  summaryHeadline: string;
}

export interface AiSimilarityTimelinePoint {
  frameId: string;
  frameIndex: number;
  frameNumber: number;
  timestamp: number;
  formattedTime: string;
  frameLabel: string;
  isReferenceFrame: boolean;
  aiSimilarityScore: number; // 0..100 pixel-difference visual similarity to Reference frame
  aiAuthenticityConfidence: number; // 0..100 confidence of AI authenticity at this keyframe
  pixelDiffPercentage: number;
  edgeStructureSimilarity: number;
  lumaChromaConsistency: number;
  anomalyRiskScore: number;
  isFlaggedAnomaly: boolean;
  anomalyCategory: SyntheticAnomalyCategory;
  modificationStatus: PixelModificationStatus;
}

export interface AiSimilarityTrendCurveSample {
  sampleIndex: number;
  timestamp: number;
  formattedTime: string;
  interpolatedSimilarityScore: number;
  authenticityTrendConfidence: number;
  anomalyRiskIntensity: number;
  isHotspotSegment: boolean;
}

export interface AiSimilarityTimelineTrendSeries {
  totalDurationSeconds: number;
  formattedDuration: string;
  referenceFrameId: string;
  referenceFrameNumber: number;
  referenceFormattedTime: string;
  points: AiSimilarityTimelinePoint[];
  trendCurve: AiSimilarityTrendCurveSample[];
  averageSimilarityScore: number;
  averageAuthenticityConfidence: number;
  minAuthenticityPoint: AiSimilarityTimelinePoint | null;
  maxSimilarityPoint: AiSimilarityTimelinePoint | null;
  trendSlopePerMinute: number;
  trendStatusLabel: 'Stable Authenticity' | 'Localized Manipulation Dip' | 'Progressive Synthetic Drift';
  summaryHeadline: string;
}

export interface VideoPlayerAnomalySpatialZone {
  id: string;
  label: string;
  category: SyntheticAnomalyCategory;
  xPercent: number;
  yPercent: number;
  widthPercent: number;
  heightPercent: number;
  intensityScore: number;
}

export interface VideoPlayerAnomalyPointOfConcern {
  id: string;
  frameId: string;
  frameIndex: number;
  frameNumber: number;
  timestamp: number;
  formattedTime: string;
  windowStart: number;
  windowEnd: number;
  leftPercent: number;
  widthPercent: number;
  combinedAnomalyRiskScore: number;
  aiAuthenticityConfidence: number;
  highFreqEdgeArtifactScore: number;
  colorNoiseChromaScore: number;
  interpolationRiskScore: number;
  anomalyCategory: SyntheticAnomalyCategory;
  severity: 'high' | 'moderate' | 'clean';
  summaryNote: string;
  spatialZones: VideoPlayerAnomalySpatialZone[];
}

export interface VideoPlayerAnomalyOverlayState {
  totalDurationSeconds: number;
  currentPlayerTime: number;
  formattedCurrentTime: string;
  confidenceThreshold: number;
  pointsOfConcern: VideoPlayerAnomalyPointOfConcern[];
  activePointOfConcern: VideoPlayerAnomalyPointOfConcern | null;
  nearestPointOfConcern: VideoPlayerAnomalyPointOfConcern | null;
  isPlayheadInsideAnomalyZone: boolean;
  liveAnomalyIntensityAtPlayhead: number;
  liveAuthenticityConfidenceAtPlayhead: number;
  previousPointOfConcern: VideoPlayerAnomalyPointOfConcern | null;
  nextPointOfConcern: VideoPlayerAnomalyPointOfConcern | null;
  statusBannerText: string;
}

export interface LensMatchDistributionSlice {
  matchType: MatchClassification;
  shortLabel: 'Complete' | 'Partial' | 'Edited';
  count: number;
  percentage: number;
  color: string;
  averageSimilarityScore: number;
  topDomain: string | null;
}

export interface LensMatchDistributionSummary {
  totalMatches: number;
  slices: LensMatchDistributionSlice[];
  completeCount: number;
  partialCount: number;
  editedCount: number;
  completePercent: number;
  partialPercent: number;
  editedPercent: number;
  dominantType: MatchClassification;
  summaryHeadline: string;
}

export interface AiAnomalyBadgePulseAnimationConfig {
  isFlaggedAnomaly: boolean;
  severity: 'high' | 'moderate' | 'clean';
  combinedAnomalyRiskScore: number;
  pulseKeyframes: {
    scale: number[];
    opacity: number[];
    boxShadow: string[];
    borderColor: string[];
  };
  durationSeconds: number;
  repeat: number;
  ease: 'easeInOut';
  cssAnimationClass: string;
  indicatorDotClass: string;
}


