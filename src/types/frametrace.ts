export type FrameCountOption = 3 | 4 | 6;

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
}

export interface GroundedSourceLink {
  title: string;
  uri: string;
  domain: string;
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
}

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
}

export interface SearchHistoryItem {
  id: string;
  videoFilename: string;
  searchedAt: string; // ISO string
  frameCount: number;
  summary: string;
  likelyTitle: string;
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
    }>;
    geminiReport: GeminiDetectiveReport | null;
    lensMatches: AggregatedLensMatch[];
  };
  historyCount: number;
  history: SearchHistoryItem[];
}

