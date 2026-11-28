import {
  AggregatedLensMatch,
  DiffBlendMode,
  ExtractedFrame,
  FilmstripFilterMode,
  FilmstripSortMode,
  FrameCountOption,
  FrameMatchPayload,
  GeminiDetectiveReport,
  HeatmapSegment,
  HistoryRetentionPolicy,
  MatchClassification,
  PlatformCategory,
  SearchHistoryItem,
  SearchMode,
  SessionExportPayload,
  SharedTracePayload,
  VideoBookmark,
  VideoTrimRange,
} from '../types/frametrace';

/**
 * Formats seconds into MM:SS.ms (e.g. 01:24.5)
 */
export function formatTimestamp(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00.0';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const tenths = Math.floor((seconds % 1) * 10);
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  return `${mm}:${ss}.${tenths}`;
}

/**
 * Computes candidate timestamps for Auto-Extract:
 * - Skips first 5% and last 5% of video duration
 * - Divides remaining 90% timeline into `segmentCount` equal segments (3, 4, or 6)
 * - Samples `samplesPerSegment` (default 5) evenly spaced timestamps inside each segment
 */
export function computeAutoExtractTimestamps(
  durationSeconds: number,
  segmentCount: FrameCountOption = 4,
  samplesPerSegment = 5
): number[][] {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    return [];
  }

  const startMargin = durationSeconds * 0.05;
  const endMargin = durationSeconds * 0.95;
  const usableDuration = Math.max(0.1, endMargin - startMargin);
  const segmentLength = usableDuration / segmentCount;

  const segments: number[][] = [];
  for (let s = 0; s < segmentCount; s++) {
    const segStart = startMargin + s * segmentLength;
    const timestamps: number[] = [];
    for (let i = 0; i < samplesPerSegment; i++) {
      // Sample evenly inside the segment (avoiding exact boundary overlap)
      const fraction = (i + 0.5) / samplesPerSegment;
      const t = Number((segStart + fraction * segmentLength).toFixed(3));
      timestamps.push(Math.min(durationSeconds - 0.01, Math.max(0.01, t)));
    }
    segments.push(timestamps);
  }

  return segments;
}

/**
 * Computes comprehensive full-video timestamps for Reverse Video Search: DeepSearch.
 * Unlike standard auto-extract (which trims the first/last 5%), DeepSearch scans across the
 * full timeline (1% to 99%) to capture intros, watermarks, mid-roll edits, and end credits.
 */
export function computeDeepSearchTimestamps(
  durationSeconds: number,
  frameSlots = 6
): number[] {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    return [];
  }
  const slots = Math.max(2, frameSlots);
  const start = durationSeconds * 0.01;
  const end = durationSeconds * 0.99;
  const span = Math.max(0.1, end - start);

  const result: number[] = [];
  for (let i = 0; i < slots; i++) {
    const ratio = slots === 1 ? 0.5 : i / (slots - 1);
    const ts = Number((start + ratio * span).toFixed(2));
    result.push(Math.min(durationSeconds - 0.01, Math.max(0.01, ts)));
  }
  return result;
}

/**
 * Computes full-timeline multi-sample segment timestamps (1% to 99% of video duration)
 * for functional DeepSearch extraction so opening logos, watermarks, mid-roll cuts, and end credits are scanned.
 */
export function computeDeepSearchSegmentCandidates(
  durationSeconds: number,
  segmentCount: FrameCountOption = 6,
  samplesPerSegment = 5
): number[][] {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    return [];
  }

  const startMargin = durationSeconds * 0.01;
  const endMargin = durationSeconds * 0.99;
  const usableDuration = Math.max(0.1, endMargin - startMargin);
  const segmentLength = usableDuration / segmentCount;

  const segments: number[][] = [];
  for (let s = 0; s < segmentCount; s++) {
    const segStart = startMargin + s * segmentLength;
    const timestamps: number[] = [];
    for (let i = 0; i < samplesPerSegment; i++) {
      const fraction = samplesPerSegment === 1 ? 0.5 : i / (samplesPerSegment - 1);
      const t = Number((segStart + fraction * segmentLength).toFixed(3));
      timestamps.push(Math.min(durationSeconds - 0.01, Math.max(0.01, t)));
    }
    segments.push(timestamps);
  }

  return segments;
}

export interface FrameQualityMetrics {
  meanLuminance: number;
  variance: number;
  edgeEnergy: number;
  sharpnessScore: number;
  isNearBlack: boolean;
  isNearWhite: boolean;
  isValidContent: boolean;
}

/**
 * Evaluates an RGBA pixel buffer (from canvas ImageData.data) for:
 * 1. Near-black / near-white rejection
 * 2. Grayscale luminance variance + Sobel/gradient edge sharpness score
 */
export function evaluateFrameSharpness(
  rgbaData: Uint8ClampedArray | number[],
  width: number,
  height: number
): FrameQualityMetrics {
  const totalPixels = width * height;
  if (totalPixels <= 0 || rgbaData.length < totalPixels * 4) {
    return {
      meanLuminance: 0,
      variance: 0,
      edgeEnergy: 0,
      sharpnessScore: 0,
      isNearBlack: true,
      isNearWhite: false,
      isValidContent: false,
    };
  }

  const gray = new Float32Array(totalPixels);
  let sumLum = 0;

  for (let i = 0; i < totalPixels; i++) {
    const idx = i * 4;
    // Rec. 709 luma coefficients
    const lum = 0.2126 * rgbaData[idx] + 0.7152 * rgbaData[idx + 1] + 0.0722 * rgbaData[idx + 2];
    gray[i] = lum;
    sumLum += lum;
  }

  const meanLuminance = sumLum / totalPixels;

  let sumSqDiff = 0;
  for (let i = 0; i < totalPixels; i++) {
    const diff = gray[i] - meanLuminance;
    sumSqDiff += diff * diff;
  }
  const variance = sumSqDiff / totalPixels;

  // Compute 2D gradient edge energy on interior pixels
  let edgeSum = 0;
  let edgeCount = 0;
  for (let y = 1; y < height - 1; y++) {
    const rowOffset = y * width;
    for (let x = 1; x < width - 1; x++) {
      const idx = rowOffset + x;
      const gx = Math.abs(gray[idx + 1] - gray[idx - 1]);
      const gy = Math.abs(gray[idx + width] - gray[idx - width]);
      // Laplacian center response
      const lap = Math.abs(
        4 * gray[idx] - gray[idx - 1] - gray[idx + 1] - gray[idx - width] - gray[idx + width]
      );
      edgeSum += gx + gy + 0.5 * lap;
      edgeCount++;
    }
  }

  const edgeEnergy = edgeCount > 0 ? edgeSum / edgeCount : 0;

  // Near-black (< 16 mean luminance and low variance) or near-white (> 240 mean luminance and low variance)
  const isNearBlack = meanLuminance < 16 || (meanLuminance < 26 && variance < 45);
  const isNearWhite = meanLuminance > 240 || (meanLuminance > 230 && variance < 45);
  const isValidContent = !isNearBlack && !isNearWhite;

  // Composite sharpness score combining spatial edge gradient (75%) and global contrast standard deviation (25%)
  const stdDev = Math.sqrt(variance);
  const rawScore = edgeEnergy * 1.6 + stdDev * 0.4;
  const sharpnessScore = Number((isValidContent ? rawScore : rawScore * 0.05).toFixed(2));

  return {
    meanLuminance: Number(meanLuminance.toFixed(2)),
    variance: Number(variance.toFixed(2)),
    edgeEnergy: Number(edgeEnergy.toFixed(2)),
    sharpnessScore,
    isNearBlack,
    isNearWhite,
    isValidContent,
  };
}

/**
 * Extracts clean hostname from a URL string
 */
export function extractDomain(urlStr: string): string {
  try {
    const u = new URL(urlStr);
    return u.hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return 'web';
  }
}

/**
 * Normalizes a URL for deduplication across multiple keyframe Google Lens results
 */
export function normalizeMatchUrl(urlStr: string): string {
  try {
    const u = new URL(urlStr.trim());
    const host = u.hostname.replace(/^www\./i, '').toLowerCase();
    // Preserve important query parameters like YouTube 'v' or Reddit post IDs
    const keepParams = ['v', 'id', 'q', 'p'];
    const filteredParams = new URLSearchParams();
    for (const key of keepParams) {
      if (u.searchParams.has(key)) {
        filteredParams.set(key, u.searchParams.get(key)!);
      }
    }
    const cleanPath = u.pathname.replace(/\/+$/, '') || '/';
    const queryStr = filteredParams.toString();
    return `${host}${cleanPath}${queryStr ? `?${queryStr}` : ''}`;
  } catch {
    return urlStr.trim().toLowerCase();
  }
}

/**
 * Classifies a URL/domain into one of the platform filter buckets:
 * 'YouTube' | 'Reddit' | 'TikTok / Social' | 'News & Web'
 */
export function classifyPlatform(urlStr: string, sourceLabel?: string): Exclude<PlatformCategory, 'All'> {
  const domain = extractDomain(urlStr);
  const combined = `${domain} ${(sourceLabel || '').toLowerCase()}`;

  if (
    domain.includes('youtube.com') ||
    domain.includes('youtu.be') ||
    combined.includes('youtube')
  ) {
    return 'YouTube';
  }

  if (domain.includes('reddit.com') || domain.includes('redd.it') || combined.includes('reddit')) {
    return 'Reddit';
  }

  const socialKeywords = [
    'tiktok.com',
    'instagram.com',
    'twitter.com',
    'x.com',
    'facebook.com',
    'fb.watch',
    'vimeo.com',
    'twitch.tv',
    'dailymotion.com',
    'bilibili.com',
    'pinterest.com',
    'threads.net',
  ];
  if (socialKeywords.some((kw) => domain.includes(kw) || combined.includes(kw.replace('.com', '')))) {
    return 'TikTok / Social';
  }

  return 'News & Web';
}

/**
 * Classifies a visual match into 'Complete Match', 'Partial Match', or 'Edited / Remixed Version'
 * for DeepSearch ("All results included – Find complete matches, partial matches, and edited versions online").
 */
export function classifyMatchVariant(
  hits: number,
  totalFrames: number,
  title = '',
  url = ''
): MatchClassification {
  const combined = `${title} ${url}`.toLowerCase();
  const editedKeywords = [
    'breakdown',
    'easter egg',
    'remix',
    'edited',
    'edit',
    'reaction',
    'cut',
    'compilation',
    'short',
    'clip',
    'parody',
    'comparison',
    'reupload',
    're-upload',
    'fan',
    'recap',
    'explained',
  ];
  const isEditedKeyword = editedKeywords.some((kw) => combined.includes(kw));
  const hitRatio = hits / Math.max(1, totalFrames);

  if (isEditedKeyword && hitRatio < 1) {
    return 'Edited / Remixed Version';
  }
  if (hitRatio >= 0.75 && !isEditedKeyword) {
    return 'Complete Match';
  }
  if (isEditedKeyword) {
    return 'Edited / Remixed Version';
  }
  return 'Partial Match';
}

/**
 * Aggregates visual_matches across multiple frames, deduplicates by normalized URL,
 * and ranks matches by hit count (distinct keyframes matched / totalFrames), then best rank position.
 */
export function aggregateAndRankLensMatches(
  framePayloads: FrameMatchPayload[],
  totalSelectedFrames: number
): AggregatedLensMatch[] {
  const totalFrames = Math.max(1, totalSelectedFrames || framePayloads.length);
  const map = new Map<string, AggregatedLensMatch>();

  for (const frame of framePayloads) {
    // Track seen normalized URLs within the same frame so 1 frame = at most 1 hit per URL
    const seenInThisFrame = new Set<string>();

    for (let i = 0; i < frame.matches.length; i++) {
      const m = frame.matches[i];
      if (!m || !m.link) continue;

      const normUrl = normalizeMatchUrl(m.link);
      if (seenInThisFrame.has(normUrl)) continue;
      seenInThisFrame.add(normUrl);

      const position = typeof m.position === 'number' ? m.position : i + 1;
      const existing = map.get(normUrl);

      if (existing) {
        existing.hits += 1;
        if (!existing.matchedTimestamps.includes(frame.formattedTime)) {
          existing.matchedTimestamps.push(frame.formattedTime);
        }
        if (!existing.matchedFrameIds.includes(frame.frameId)) {
          existing.matchedFrameIds.push(frame.frameId);
        }
        if (position < existing.bestPosition) {
          existing.bestPosition = position;
        }
        if (!existing.thumbnail && m.thumbnail) {
          existing.thumbnail = m.thumbnail;
        }
      } else {
        const domain = extractDomain(m.link);
        map.set(normUrl, {
          url: m.link,
          normalizedUrl: normUrl,
          title: m.title || m.source || domain,
          domain,
          platform: classifyPlatform(m.link, m.source),
          thumbnail: m.thumbnail || '',
          hits: 1,
          totalFrames,
          matchedTimestamps: [frame.formattedTime],
          matchedFrameIds: [frame.frameId],
          bestPosition: position,
        });
      }
    }
  }

  const results = Array.from(map.values()).map((item) => {
    const matchClassification = classifyMatchVariant(
      item.hits,
      item.totalFrames,
      item.title,
      item.url
    );
    const similarityScore = Math.min(
      99,
      Math.max(
        58,
        Math.round(
          (item.hits / Math.max(1, item.totalFrames)) * 78 +
            (item.bestPosition === 1 ? 20 : item.bestPosition <= 3 ? 14 : 8)
        )
      )
    );
    return {
      ...item,
      matchClassification,
      similarityScore,
    };
  });

  results.sort((a, b) => {
    if (b.hits !== a.hits) {
      return b.hits - a.hits;
    }
    return a.bestPosition - b.bestPosition;
  });

  return results;
}

/**
 * Generates a structured Markdown export report for clipboard copying and PDF rendering
 */
export function buildMarkdownReport(params: {
  videoFilename: string;
  frameCount: number;
  frames?: ExtractedFrame[];
  geminiReport: GeminiDetectiveReport | null;
  lensMatches: AggregatedLensMatch[];
  searchMode?: SearchMode;
  bookmarks?: VideoBookmark[];
}): string {
  const {
    videoFilename,
    frameCount,
    frames = [],
    geminiReport,
    lensMatches,
    searchMode = geminiReport?.searchMode || 'standard',
    bookmarks = [],
  } = params;
  const lines: string[] = [];

  lines.push(`# FrameTrace Investigation Report`);
  lines.push(`- **Source Video:** \`${videoFilename}\``);
  lines.push(
    `- **Search Mode:** ${
      searchMode === 'deepsearch'
        ? 'Reverse Video Search: DeepSearch (Full Timeline 1%–99% Analyzed)'
        : 'Standard Keyframe Search'
    }`
  );
  lines.push(`- **Keyframes Analyzed:** ${frameCount}`);
  if (bookmarks.length > 0) {
    lines.push(`- **Bookmarked Timestamps:** ${bookmarks.length}`);
  }
  lines.push(`- **Generated:** ${new Date().toISOString()}`);
  lines.push('');

  if (bookmarks.length > 0) {
    lines.push(`### Bookmarked Video Timestamps`);
    const sortedBookmarks = [...bookmarks].sort((a, b) => a.timestamp - b.timestamp);
    sortedBookmarks.forEach((bm, idx) => {
      const notePart = bm.label && bm.label.trim() ? ` — **${bm.label.trim()}**` : '';
      lines.push(
        `- **Bookmark #${idx + 1} (TC ${bm.formattedTime})** (${bm.timestamp.toFixed(2)}s)${notePart}`
      );
    });
    lines.push('');
  }

  if (frames.length > 0) {
    lines.push(`### Extracted Keyframes & Annotations`);
    frames.forEach((f, idx) => {
      const kb = (f.sizeBytes / 1024).toFixed(1);
      const labelPart = f.label && f.label.trim() ? ` — **${f.label.trim()}**` : '';
      const statusPart = f.selected ? 'Selected' : 'Excluded';
      lines.push(
        `- **Keyframe #${idx + 1} (TC ${f.formattedTime})**${labelPart} · ${f.width}×${f.height} px · JPEG (${kb} KB) · ${statusPart}`
      );
    });
    lines.push('');
  }

  if (geminiReport) {
    lines.push(`## 1. Gemini Multimodal Detective Findings`);
    lines.push(`- **Likely Title / Subject:** ${geminiReport.likelyTitle}`);
    lines.push(`- **Likely Creator / Source:** ${geminiReport.likelyCreatorOrSource}`);
    lines.push(`- **Confidence:** ${geminiReport.confidenceLevel}`);
    lines.push(`- **Full Video + Audio Mode:** ${geminiReport.analyzedWithVideoAudio ? 'Enabled' : 'Keyframes Only'}`);
    if (geminiReport.authenticityAssessment) {
      lines.push(`- **Authenticity & Provenance Verification:** ${geminiReport.authenticityAssessment}`);
    }
    lines.push('');
    lines.push(`### Executive Summary`);
    lines.push(geminiReport.executiveSummary);
    lines.push('');

    if (geminiReport.matchVariants && geminiReport.matchVariants.length > 0) {
      lines.push(`### DeepSearch Match Variants (Complete, Partial & Edited Versions)`);
      for (const variant of geminiReport.matchVariants) {
        lines.push(
          `- **[${variant.matchType}]** ${variant.title} (*${variant.sourceOrPlatform}*) — ${variant.notes}`
        );
      }
      lines.push('');
    }

    if (geminiReport.visibleTextAndLogos.length > 0) {
      lines.push(`### Visible Text, Captions & Watermarks`);
      for (const item of geminiReport.visibleTextAndLogos) {
        lines.push(`- ${item}`);
      }
      lines.push('');
    }

    if (geminiReport.spokenQuotesOrLyrics.length > 0) {
      lines.push(`### Spoken Dialogue, Quotes & Audio Clues`);
      for (const item of geminiReport.spokenQuotesOrLyrics) {
        lines.push(`- "${item}"`);
      }
      lines.push('');
    }

    const { peopleOrCharacters, locationsOrSettings, mediaOrGameElements } = geminiReport.visualClues;
    if (
      peopleOrCharacters.length > 0 ||
      locationsOrSettings.length > 0 ||
      mediaOrGameElements.length > 0
    ) {
      lines.push(`### Key Visual Clues`);
      if (peopleOrCharacters.length > 0) {
        lines.push(`- **People / Characters:** ${peopleOrCharacters.join(', ')}`);
      }
      if (locationsOrSettings.length > 0) {
        lines.push(`- **Locations / Settings:** ${locationsOrSettings.join(', ')}`);
      }
      if (mediaOrGameElements.length > 0) {
        lines.push(`- **Media / Game / Film Elements:** ${mediaOrGameElements.join(', ')}`);
      }
      lines.push('');
    }

    if (geminiReport.groundedLinks.length > 0) {
      lines.push(`### Verified Grounded Web Sources`);
      for (const link of geminiReport.groundedLinks) {
        lines.push(`- [${link.title}](${link.uri}) (${link.domain})`);
      }
      lines.push('');
    }
  }

  if (lensMatches.length > 0) {
    lines.push(`## 2. Ranked Google Lens Visual Matches`);
    for (const match of lensMatches.slice(0, 15)) {
      lines.push(
        `- **[${match.hits}/${match.totalFrames} frames matched]** [${match.title}](${match.url}) — *${match.domain}* (${match.platform}) | Timestamps: ${match.matchedTimestamps.join(', ')}`
      );
    }
    lines.push('');
  }

  return lines.join('\n');
}

/**
 * Applies the user's selected Auto-Clear History retention policy to an array of history items.
 * - 'keep_all': retains all entries (up to 100 max safety ceiling)
 * - 'keep_last_10': retains at most the 10 most recent entries
 * - 'clear_on_close': retains entries in memory during the session (up to 50), cleared from localStorage on page unload
 */
export function enforceHistoryRetentionPolicy(
  items: SearchHistoryItem[],
  policy: HistoryRetentionPolicy
): SearchHistoryItem[] {
  if (!Array.isArray(items)) return [];
  if (policy === 'keep_last_10') {
    return items.slice(0, 10);
  }
  return items.slice(0, 100);
}

/**
 * Builds a structured JSON backup payload containing the full search state
 * (active reports, matches, frame telemetry metadata, bookmarks, and history log).
 */
export function buildSessionExportJson(params: {
  videoFilename: string;
  videoSizeBytes: number;
  videoDurationSeconds: number;
  frames: ExtractedFrame[];
  geminiReport: GeminiDetectiveReport | null;
  lensMatches: AggregatedLensMatch[];
  history: SearchHistoryItem[];
  retentionPolicy: HistoryRetentionPolicy;
  bookmarks?: VideoBookmark[];
  exportedAt?: string;
}): string {
  const {
    videoFilename,
    videoSizeBytes,
    videoDurationSeconds,
    frames,
    geminiReport,
    lensMatches,
    history,
    retentionPolicy,
    bookmarks = [],
    exportedAt = new Date().toISOString(),
  } = params;

  const selectedFrameCount = frames.filter((f) => f.selected).length;

  const payload: SessionExportPayload = {
    schemaVersion: '1.0.0',
    application: 'FrameTrace',
    exportedAt,
    retentionPolicy,
    activeSession: {
      videoFilename,
      videoSizeBytes,
      videoDurationSeconds,
      selectedFrameCount,
      totalFrameCount: frames.length,
      framesMetadata: frames.map((f) => ({
        id: f.id,
        timestamp: f.timestamp,
        formattedTime: f.formattedTime,
        width: f.width,
        height: f.height,
        originalWidth: f.originalWidth || f.width,
        originalHeight: f.originalHeight || f.height,
        sizeBytes: f.sizeBytes,
        sharpnessScore: f.sharpnessScore,
        selected: f.selected,
        isCropped: f.isCropped,
        source: f.source,
        label: f.label || '',
      })),
      geminiReport,
      lensMatches,
      bookmarks,
    },
    historyCount: history.length,
    history,
  };

  return JSON.stringify(payload, null, 2);
}

/**
 * Parses a tabular formatted timestamp string (MM:SS.t, e.g. "01:24.5") back into seconds (84.5).
 */
export function parseFormattedTimestampToSeconds(formattedTime: string): number {
  if (!formattedTime || typeof formattedTime !== 'string') return 0;
  const trimmed = formattedTime.trim();
  const parts = trimmed.split(':');
  if (parts.length === 2) {
    const mins = parseFloat(parts[0]);
    const secs = parseFloat(parts[1]);
    if (Number.isFinite(mins) && Number.isFinite(secs)) {
      return Number(Math.max(0, mins * 60 + secs).toFixed(2));
    }
  }
  const direct = parseFloat(trimmed);
  return Number.isFinite(direct) ? Math.max(0, direct) : 0;
}

/**
 * Filters search history items by matching query against videoFilename or likelyTitle (case-insensitive).
 */
export function filterHistoryItems(
  items: SearchHistoryItem[],
  searchQuery: string
): SearchHistoryItem[] {
  if (!Array.isArray(items)) return [];
  const q = (searchQuery || '').trim().toLowerCase();
  if (!q) return items;
  return items.filter(
    (item) =>
      item.videoFilename.toLowerCase().includes(q) ||
      item.likelyTitle.toLowerCase().includes(q)
  );
}

export interface LoadedVideoMetadata {
  width: number;
  height: number;
  frameRate: number;
  mimeType: string;
}

/**
 * Infers the normalized MIME type from an explicit File.type or filename/URL extension.
 */
export function inferVideoMimeType(filenameOrSrc: string, explicitMimeType?: string): string {
  if (explicitMimeType && explicitMimeType.trim().startsWith('video/')) {
    return explicitMimeType.trim().toLowerCase();
  }
  const lower = (filenameOrSrc || '').trim().toLowerCase();
  if (lower.endsWith('.webm')) return 'video/webm';
  if (lower.endsWith('.mov') || lower.endsWith('.qt')) return 'video/quicktime';
  if (lower.endsWith('.mp4') || lower.endsWith('.m4v')) return 'video/mp4';
  return 'video/mp4';
}

/**
 * Formats loaded video element metadata (resolution, frame rate, and MIME type)
 * for display in the Source Monitor header.
 */
export function formatVideoMetadataSummary(meta: LoadedVideoMetadata): string {
  const w = Math.max(0, Math.round(meta.width || 0));
  const h = Math.max(0, Math.round(meta.height || 0));
  const fps =
    Number.isFinite(meta.frameRate) && meta.frameRate > 0
      ? Number(meta.frameRate.toFixed(2))
      : 24;
  const mime = (meta.mimeType || 'video/mp4').trim().toLowerCase();
  const resText = w > 0 && h > 0 ? `${w}×${h} px` : 'Loading resolution…';
  return `${resText} · ${fps} fps · ${mime}`;
}

/**
 * Returns the CSS filter string for the video viewer's High Contrast forensic mode
 * to enhance faint details in dark or low-light keyframes.
 */
export function getHighContrastVideoFilter(enabled: boolean): string {
  return enabled ? 'contrast(1.48) brightness(1.22) saturate(1.15)' : 'none';
}

/**
 * Filters extracted keyframes by mode:
 * - 'all': all extracted frames
 * - 'selected': only frames marked as selected
 * - 'labeled': only frames with a non-empty user label/annotation
 * - 'below_threshold': only frames whose visual similarity score (%) relative to the primary search match
 *   is strictly below `similarityThreshold` (default 85%), helping identify potential anomalies.
 */
export function filterKeyframes(
  frames: ExtractedFrame[],
  mode: FilmstripFilterMode,
  options?: {
    similarityThreshold?: number;
    similarityScoresById?: Record<string, number>;
    lensMatches?: AggregatedLensMatch[];
    geminiReport?: GeminiDetectiveReport | null;
  }
): ExtractedFrame[] {
  if (!Array.isArray(frames)) return [];
  if (mode === 'selected') {
    return frames.filter((f) => Boolean(f.selected));
  }
  if (mode === 'labeled') {
    return frames.filter((f) => Boolean(f.label && f.label.trim().length > 0));
  }
  if (mode === 'below_threshold') {
    const threshold =
      typeof options?.similarityThreshold === 'number' &&
      Number.isFinite(options.similarityThreshold)
        ? options.similarityThreshold
        : 85;
    return frames.filter((f) => {
      const precomputedScore = options?.similarityScoresById?.[f.id];
      const score =
        typeof precomputedScore === 'number'
          ? precomputedScore
          : typeof f.similarityScore === 'number'
            ? f.similarityScore
            : computeFrameSimilarityScore({
                frame: f,
                lensMatches: options?.lensMatches,
                geminiReport: options?.geminiReport,
              }).similarityScore;
      return score < threshold;
    });
  }
  return frames;
}

/**
 * Sorts extracted keyframes by mode:
 * - 'timestamp_asc': chronological ascending (00:00.0 -> end)
 * - 'timestamp_desc': reverse chronological descending (end -> 00:00.0)
 * - 'label_asc': alphabetical (A–Z) by frame label, with unlabeled frames placed after labeled frames in chronological order
 */
export function sortKeyframes(
  frames: ExtractedFrame[],
  sortMode: FilmstripSortMode
): ExtractedFrame[] {
  if (!Array.isArray(frames)) return [];
  const copy = [...frames];
  if (sortMode === 'timestamp_desc') {
    return copy.sort((a, b) => b.timestamp - a.timestamp);
  }
  if (sortMode === 'label_asc') {
    return copy.sort((a, b) => {
      const labelA = (a.label || '').trim();
      const labelB = (b.label || '').trim();
      if (labelA && !labelB) return -1;
      if (!labelA && labelB) return 1;
      if (labelA && labelB) {
        const cmp = labelA.localeCompare(labelB, undefined, {
          numeric: true,
          sensitivity: 'base',
        });
        if (cmp !== 0) return cmp;
      }
      return a.timestamp - b.timestamp;
    });
  }
  return copy.sort((a, b) => a.timestamp - b.timestamp);
}

export interface AutoLabelSuggestion {
  frameId: string;
  timestamp: number;
  formattedTime: string;
  suggestedLabel: string;
  matchedTextOrLogo: string;
  matchedSceneDescription: string;
  candidateLabels: string[];
}

/**
 * Uses the Gemini report's `visibleTextAndLogos` list and scene descriptions (`visualClues`,
 * `frameAnnotations`, and `executiveSummary`) to suggest labels for frames that match detected
 * text or specific scene descriptions.
 */
export function suggestFrameAutoLabels(params: {
  frames: ExtractedFrame[];
  geminiReport: GeminiDetectiveReport | null;
}): AutoLabelSuggestion[] {
  const { frames, geminiReport } = params;
  if (!Array.isArray(frames) || frames.length === 0) return [];

  const visibleTextList = (geminiReport?.visibleTextAndLogos || [])
    .map((t) => (t || '').trim())
    .filter(Boolean);

  const peopleList = (geminiReport?.visualClues?.peopleOrCharacters || [])
    .map((t) => (t || '').trim())
    .filter(Boolean);
  const locationList = (geminiReport?.visualClues?.locationsOrSettings || [])
    .map((t) => (t || '').trim())
    .filter(Boolean);
  const mediaList = (geminiReport?.visualClues?.mediaOrGameElements || [])
    .map((t) => (t || '').trim())
    .filter(Boolean);

  // Build concise scene descriptions from Gemini visualClues & executiveSummary
  const sceneDescriptions: string[] = [];
  const maxPairs = Math.max(peopleList.length, locationList.length, mediaList.length);
  for (let i = 0; i < maxPairs; i++) {
    const person = peopleList[i] ? peopleList[i].replace(/\s*\([^)]*\)/g, '').trim() : '';
    const location = locationList[i] ? locationList[i].replace(/\s*\([^)]*\)/g, '').trim() : '';
    const media = mediaList[i] ? mediaList[i].replace(/\s*\([^)]*\)/g, '').trim() : '';
    if (person && location) {
      sceneDescriptions.push(`${person} — ${location}`);
    } else if (person) {
      sceneDescriptions.push(person);
    } else if (location) {
      sceneDescriptions.push(location);
    } else if (media) {
      sceneDescriptions.push(media);
    }
  }
  for (const media of mediaList) {
    const cleanMedia = media.replace(/\s*\([^)]*\)/g, '').trim();
    if (cleanMedia && !sceneDescriptions.includes(cleanMedia)) {
      sceneDescriptions.push(cleanMedia);
    }
  }

  // Sort frames chronologically to correlate timeline position with narrative/text/title card cues
  const chronological = [...frames].sort((a, b) => a.timestamp - b.timestamp);
  const indexById = new Map<string, number>();
  chronological.forEach((f, idx) => indexById.set(f.id, idx));

  return frames.map((frame) => {
    const chronIdx = indexById.get(frame.id) ?? 0;
    const total = chronological.length;
    const isEndSlateFrame = total > 1 && chronIdx === total - 1;
    const isOpeningFrame = chronIdx === 0;

    // 1. Check if Gemini returned an explicit per-frame annotation for this frame
    const explicitAnnotation = geminiReport?.frameAnnotations?.find(
      (a) =>
        a.frameIndex === chronIdx + 1 ||
        (a.timestamp && a.timestamp.trim() === frame.formattedTime)
    );

    // 2. Match detected text/logo from visibleTextAndLogos
    let matchedTextOrLogo = '';
    const currentLower = (frame.label || '').toLowerCase();

    if (explicitAnnotation?.detectedTextOrLogo) {
      matchedTextOrLogo = explicitAnnotation.detectedTextOrLogo;
    } else if (visibleTextList.length > 0) {
      // Check if existing label or frame position matches a specific visibleTextAndLogos item
      const directKeywordMatch = visibleTextList.find((txt) => {
        const tokens = txt
          .toLowerCase()
          .split(/[^a-z0-9]+/)
          .filter((w) => w.length >= 4);
        return currentLower.length > 0 && tokens.some((tk) => currentLower.includes(tk));
      });

      if (directKeywordMatch) {
        matchedTextOrLogo = directKeywordMatch;
      } else if (isEndSlateFrame) {
        // End/title card frames typically show release dates or title logos
        const titleOrDateText =
          visibleTextList.find((t) =>
            /december|202\d|title|doomsday|marvel|credits/i.test(t)
          ) || visibleTextList[visibleTextList.length - 1];
        matchedTextOrLogo = titleOrDateText;
      } else if (isOpeningFrame) {
        matchedTextOrLogo = visibleTextList[0];
      } else {
        matchedTextOrLogo = visibleTextList[chronIdx % visibleTextList.length];
      }
    }

    // 3. Match specific scene description from visualClues / frameAnnotations
    let matchedSceneDescription = '';
    if (explicitAnnotation?.sceneDescription) {
      matchedSceneDescription = explicitAnnotation.sceneDescription;
    } else if (sceneDescriptions.length > 0) {
      // Check for keyword overlap with current label or distribute across timeline segments
      const directSceneMatch = sceneDescriptions.find((desc) => {
        const tokens = desc
          .toLowerCase()
          .split(/[^a-z0-9]+/)
          .filter((w) => w.length >= 4);
        return currentLower.length > 0 && tokens.some((tk) => currentLower.includes(tk));
      });
      matchedSceneDescription =
        directSceneMatch || sceneDescriptions[chronIdx % sceneDescriptions.length];
    } else if (geminiReport?.likelyTitle) {
      matchedSceneDescription = `${geminiReport.likelyTitle} (Scene #${chronIdx + 1})`;
    } else {
      matchedSceneDescription = `Scene Segment #${chronIdx + 1} (${frame.formattedTime})`;
    }

    // 4. Construct concise suggested label combining detected text/logo and scene description
    let suggestedLabel = '';
    if (explicitAnnotation?.suggestedLabel) {
      suggestedLabel = explicitAnnotation.suggestedLabel;
    } else if (isEndSlateFrame && matchedTextOrLogo) {
      const secondaryText =
        visibleTextList.length > 1 && visibleTextList[0] !== matchedTextOrLogo
          ? `${visibleTextList[0]} · ${matchedTextOrLogo}`
          : matchedTextOrLogo;
      suggestedLabel = `Title Card: ${secondaryText}`;
    } else if (matchedTextOrLogo && matchedSceneDescription) {
      // Keep concise while clearly incorporating both scene description and visibleTextAndLogos
      const shortScene =
        matchedSceneDescription.length > 42
          ? matchedSceneDescription.slice(0, 40).trim()
          : matchedSceneDescription;
      const shortText =
        matchedTextOrLogo.length > 34
          ? matchedTextOrLogo.slice(0, 32).trim()
          : matchedTextOrLogo;
      suggestedLabel =
        chronIdx % 2 === 0
          ? `${shortScene} [${shortText}]`
          : `${shortText} — ${shortScene}`;
    } else if (matchedTextOrLogo) {
      suggestedLabel = matchedTextOrLogo;
    } else {
      suggestedLabel = matchedSceneDescription;
    }

    // Build candidate labels list from visibleTextAndLogos and scene descriptions for 1-click selection
    const candidateSet = new Set<string>();
    if (suggestedLabel) candidateSet.add(suggestedLabel);
    if (matchedTextOrLogo) candidateSet.add(matchedTextOrLogo);
    if (matchedSceneDescription) candidateSet.add(matchedSceneDescription);
    for (const txt of visibleTextList) {
      candidateSet.add(txt);
    }
    for (const sc of sceneDescriptions) {
      candidateSet.add(sc);
    }

    return {
      frameId: frame.id,
      timestamp: frame.timestamp,
      formattedTime: frame.formattedTime,
      suggestedLabel,
      matchedTextOrLogo: matchedTextOrLogo || 'Scene Visual Clue',
      matchedSceneDescription,
      candidateLabels: Array.from(candidateSet).slice(0, 6),
    };
  });
}

/**
 * Generates a structured Markdown snippet for an individual keyframe,
 * including its custom label/annotation and technical metadata, for copying to the clipboard.
 */
export function buildSingleFrameMarkdown(params: {
  frame: ExtractedFrame;
  frameNumber?: number;
  videoFilename?: string;
}): string {
  const { frame, frameNumber = 1, videoFilename = 'frametrace' } = params;
  const kbSize = (frame.sizeBytes / 1024).toFixed(1);
  const origW = frame.originalWidth || frame.width;
  const origH = frame.originalHeight || frame.height;
  const labelText = frame.label && frame.label.trim() ? frame.label.trim() : 'Unlabeled';
  const titleSuffix = frame.label && frame.label.trim() ? ` — ${frame.label.trim()}` : '';

  const lines: string[] = [
    `### Keyframe #${frameNumber}${titleSuffix} (TC ${frame.formattedTime})`,
    `- **Source Video:** \`${videoFilename}\``,
    `- **Label / Annotation:** ${labelText}`,
    `- **Timestamp:** \`${frame.formattedTime}\` (${frame.timestamp.toFixed(2)}s)`,
    `- **Format:** JPEG (\`image/jpeg\`)`,
    `- **Dimensions:** ${frame.width} × ${frame.height} px (Original: ${origW} × ${origH} px)`,
    `- **File Size:** ${kbSize} KB (${frame.sizeBytes.toLocaleString()} bytes)`,
    `- **Edge Sharpness:** ${frame.sharpnessScore}`,
    `- **Status:** ${frame.selected ? 'Selected' : 'Excluded'}${frame.isCropped ? ' · Cropped' : ''} · Source: ${frame.source}`,
  ];

  return lines.join('\n');
}

/**
 * Computes temporal heatmap segments across [0, videoDuration] showing where
 * the most similar visual content was detected online across extracted keyframes and Google Lens matches.
 */
export function computeVisualSimilarityHeatmap(params: {
  videoDuration: number;
  lensMatches: AggregatedLensMatch[];
  frames: ExtractedFrame[];
  binCount?: number;
}): HeatmapSegment[] {
  const { videoDuration, lensMatches = [], frames = [], binCount = 36 } = params;
  const safeBins = Math.max(8, Math.min(96, Math.round(binCount)));

  const matchPoints: Array<{
    seconds: number;
    domain: string;
    weight: number;
  }> = [];

  for (const match of lensMatches) {
    const baseSim =
      typeof match.similarityScore === 'number'
        ? match.similarityScore
        : Math.min(99, Math.round((match.hits / Math.max(1, match.totalFrames)) * 85 + 12));
    const weight = Math.max(0.25, baseSim / 100);

    for (const ts of match.matchedTimestamps || []) {
      const sec = parseFormattedTimestampToSeconds(ts);
      matchPoints.push({
        seconds: sec,
        domain: match.domain,
        weight,
      });
    }
  }

  const maxSec = Math.max(
    videoDuration || 10,
    ...matchPoints.map((p) => p.seconds),
    ...frames.map((f) => f.timestamp),
    10
  );

  const binWidth = maxSec / safeBins;
  // Gaussian smoothing radius (~4.5% of video duration) so online similarity hotspots form smooth visual clusters
  const sigma = Math.max(1.8, maxSec * 0.042);

  const rawBins = Array.from({ length: safeBins }, (_, i) => {
    const startTime = Number((i * binWidth).toFixed(2));
    const endTime = Number(((i + 1) * binWidth).toFixed(2));
    const centerTime = Number(((startTime + endTime) / 2).toFixed(2));

    let energy = 0;
    let directHits = 0;
    const sourceWeights = new Map<string, number>();

    for (const pt of matchPoints) {
      const dist = Math.abs(pt.seconds - centerTime);
      const kernel = Math.exp(-(dist * dist) / (2 * sigma * sigma));
      const contribution = pt.weight * kernel;
      energy += contribution;

      if (dist <= binWidth * 1.15) {
        directHits += 1;
      }
      if (kernel > 0.2) {
        sourceWeights.set(pt.domain, (sourceWeights.get(pt.domain) || 0) + contribution);
      }
    }

    // Also factor in extracted keyframe presence so selected keyframes contribute baseline visual evidence
    let hasExtractedKeyframe = false;
    for (const frame of frames) {
      const dist = Math.abs(frame.timestamp - centerTime);
      if (dist <= binWidth * 0.65) {
        hasExtractedKeyframe = true;
      }
      if (frame.selected) {
        const frameKernel = Math.exp(-(dist * dist) / (2 * (sigma * 0.85) * (sigma * 0.85)));
        energy += 0.22 * frameKernel;
      }
    }

    const sortedDomains = Array.from(sourceWeights.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([d]) => d);

    return {
      binIndex: i,
      startTime,
      endTime,
      centerTime,
      formattedRange: `${formatTimestamp(startTime)} – ${formatTimestamp(endTime)}`,
      rawEnergy: energy,
      matchHitsCount: directHits,
      topMatchedSources: sortedDomains,
      hasExtractedKeyframe,
    };
  });

  const maxEnergy = Math.max(0.001, ...rawBins.map((b) => b.rawEnergy));

  return rawBins.map((b) => {
    // Normalize into 8..99 similarity percentage when matches exist, or 0 if no energy
    const ratio = b.rawEnergy / maxEnergy;
    const similarityScore =
      b.rawEnergy <= 0.01
        ? 6
        : Math.min(99, Math.max(12, Math.round(12 + Math.pow(ratio, 0.78) * 87)));

    return {
      binIndex: b.binIndex,
      startTime: b.startTime,
      endTime: b.endTime,
      centerTime: b.centerTime,
      formattedRange: b.formattedRange,
      similarityScore,
      matchHitsCount: b.matchHitsCount,
      topMatchedSources: b.topMatchedSources,
      hasExtractedKeyframe: b.hasExtractedKeyframe,
    };
  });
}

/**
 * Encodes current forensic findings into a compact URL-safe token for the 'Share Trace' read-only URL.
 */
export function encodeShareableTracePayload(params: {
  videoFilename: string;
  videoDuration: number;
  searchMode: SearchMode;
  frames: ExtractedFrame[];
  geminiReport: GeminiDetectiveReport | null;
  lensMatches: AggregatedLensMatch[];
  bookmarks?: VideoBookmark[];
  sharedAt?: string;
}): string {
  const payload: SharedTracePayload = {
    v: 1,
    readOnly: true,
    sharedAt: params.sharedAt || new Date().toISOString(),
    videoFilename: params.videoFilename,
    videoDuration: Number((params.videoDuration || 0).toFixed(2)),
    searchMode: params.searchMode,
    frameCount: params.frames.filter((f) => f.selected).length || params.frames.length,
    framesSummary: params.frames.map((f) => ({
      id: f.id,
      timestamp: f.timestamp,
      formattedTime: f.formattedTime,
      width: f.width,
      height: f.height,
      sizeBytes: f.sizeBytes,
      sharpnessScore: f.sharpnessScore,
      selected: f.selected,
      label: f.label || undefined,
    })),
    geminiReport: params.geminiReport,
    lensMatches: params.lensMatches,
    bookmarks: params.bookmarks && params.bookmarks.length > 0 ? params.bookmarks : undefined,
  };

  const jsonStr = JSON.stringify(payload);
  const utf8Encoded = encodeURIComponent(jsonStr);
  const base64 =
    typeof Buffer !== 'undefined'
      ? Buffer.from(utf8Encoded, 'utf-8').toString('base64')
      : btoa(utf8Encoded);
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Decodes a URL-safe 'Share Trace' token back into a validated SharedTracePayload.
 */
export function decodeShareableTracePayload(token: string): SharedTracePayload | null {
  if (!token || typeof token !== 'string') return null;
  try {
    const clean = token.trim().replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (clean.length % 4)) % 4;
    const padded = clean + '='.repeat(padLen);
    const utf8Encoded =
      typeof Buffer !== 'undefined'
        ? Buffer.from(padded, 'base64').toString('utf-8')
        : atob(padded);
    const jsonStr = decodeURIComponent(utf8Encoded);
    const parsed = JSON.parse(jsonStr);
    if (
      !parsed ||
      parsed.v !== 1 ||
      parsed.readOnly !== true ||
      typeof parsed.videoFilename !== 'string' ||
      !Array.isArray(parsed.lensMatches)
    ) {
      return null;
    }
    return parsed as SharedTracePayload;
  } catch {
    return null;
  }
}

/**
 * Builds a complete shareable, read-only URL from the current origin/path and forensic trace state.
 */
export function buildShareableTraceUrl(
  baseUrl: string,
  params: {
    videoFilename: string;
    videoDuration: number;
    searchMode: SearchMode;
    frames: ExtractedFrame[];
    geminiReport: GeminiDetectiveReport | null;
    lensMatches: AggregatedLensMatch[];
    bookmarks?: VideoBookmark[];
    sharedAt?: string;
  }
): string {
  const token = encodeShareableTracePayload(params);
  try {
    const u = new URL(baseUrl);
    u.searchParams.set('trace', token);
    u.searchParams.set('readonly', '1');
    u.hash = 'results-dashboard';
    return u.toString();
  } catch {
    return `${baseUrl.split('?')[0]}?trace=${token}&readonly=1#results-dashboard`;
  }
}

/**
 * Generates bulk frame labels from a user pattern (e.g. 'Doomsday_Frame_001', 'Scene_{###}', 'Doomsday_Frame').
 * - If the pattern ends with digits (e.g. 'Doomsday_Frame_001' or 'Clip_01'), it increments from that starting number
 *   while preserving the zero-padding width ('Doomsday_Frame_001', 'Doomsday_Frame_002', ...).
 * - If the pattern includes '{#+}', '{n}', or '{index}', it replaces the placeholder with the padded sequence number.
 * - Also supports '{tc}' placeholder for the frame's formatted timecode.
 * - If no trailing number or placeholder is present (e.g. 'Doomsday_Frame'), it appends '_001', '_002', etc.
 */
export function generatePatternFrameLabels(params: {
  frames: ExtractedFrame[];
  pattern: string;
  targetScope?: 'selected' | 'all';
  startNumber?: number;
}): Record<string, string> {
  const { frames, pattern, targetScope = 'selected', startNumber } = params;
  const rawPattern = (pattern || '').trim() || 'Doomsday_Frame_001';
  const targetFrames =
    targetScope === 'selected'
      ? frames.filter((f) => f.selected).length > 0
        ? frames.filter((f) => f.selected)
        : frames
      : frames;

  const updates: Record<string, string> = {};

  // Check for explicit hash placeholders like {###} or {##}
  const hashPlaceholderMatch = rawPattern.match(/\{(#+)\}/);
  // Check for trailing digits like Doomsday_Frame_001
  const trailingDigitsMatch = rawPattern.match(/^(.*?)(\d+)$/);

  targetFrames.forEach((frame, idx) => {
    const safeTc = frame.formattedTime.replace(/[:.]/g, '-');
    let generated = rawPattern;

    if (hashPlaceholderMatch) {
      const padWidth = hashPlaceholderMatch[1].length;
      const baseStart = typeof startNumber === 'number' && Number.isFinite(startNumber) ? startNumber : 1;
      const numStr = String(baseStart + idx).padStart(padWidth, '0');
      generated = generated.replace(/\{#+\}/g, numStr);
    } else if (/\{(n|index)\}/i.test(rawPattern)) {
      const baseStart = typeof startNumber === 'number' && Number.isFinite(startNumber) ? startNumber : 1;
      const numStr = String(baseStart + idx).padStart(3, '0');
      generated = generated.replace(/\{(n|index)\}/gi, numStr);
    } else if (trailingDigitsMatch) {
      const prefix = trailingDigitsMatch[1];
      const digitToken = trailingDigitsMatch[2];
      const padWidth = digitToken.length;
      const parsedStart = parseInt(digitToken, 10);
      const baseStart =
        typeof startNumber === 'number' && Number.isFinite(startNumber)
          ? startNumber
          : Number.isFinite(parsedStart)
            ? parsedStart
            : 1;
      const numStr = String(baseStart + idx).padStart(padWidth, '0');
      generated = `${prefix}${numStr}`;
    } else {
      const baseStart = typeof startNumber === 'number' && Number.isFinite(startNumber) ? startNumber : 1;
      const numStr = String(baseStart + idx).padStart(3, '0');
      const sep = rawPattern.endsWith('_') || rawPattern.endsWith('-') || rawPattern.endsWith(' ') ? '' : '_';
      generated = `${rawPattern}${sep}${numStr}`;
    }

    generated = generated.replace(/\{tc\}/gi, safeTc);
    updates[frame.id] = generated;
  });

  return updates;
}

/**
 * Resolves the original-resolution image data URL, dimensions, and download filename
 * for the 'Download Frame' button on an individual keyframe card.
 */
export function getOriginalFrameDownloadPayload(params: {
  frame: ExtractedFrame;
  videoFilename?: string;
}): {
  dataUrl: string;
  filename: string;
  width: number;
  height: number;
} {
  const { frame, videoFilename = 'frametrace' } = params;
  const origW = frame.originalWidth || frame.width;
  const origH = frame.originalHeight || frame.height;
  const dataUrl = frame.originalDataUrl || frame.dataUrl;
  const baseSlug =
    videoFilename
      .replace(/\.[^/.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .toLowerCase() || 'frametrace';
  const safeTime = frame.formattedTime.replace(/[:.]/g, '-');
  const safeLabel =
    frame.label && frame.label.trim()
      ? `_${frame.label
          .trim()
          .replace(/[^a-zA-Z0-9_-]/g, '_')
          .replace(/_+/g, '_')
          .replace(/^_|_$/g, '')}`
      : '';

  return {
    dataUrl,
    filename: `${baseSlug}${safeLabel}_${safeTime}_${origW}x${origH}.jpg`,
    width: origW,
    height: origH,
  };
}

export interface BookmarkTooltipPreview {
  bookmarkId: string;
  timestamp: number;
  formattedTime: string;
  frameLabel: string;
  thumbnailUrl: string;
  dimensionsLabel: string;
}

/**
 * Resolves the frame label and small thumbnail preview for a bookmarked timestamp indicator on the video scrubber.
 */
export function resolveBookmarkTooltipPreview(params: {
  bookmark: VideoBookmark;
  frames: ExtractedFrame[];
  fallbackThumbnailUrl?: string;
}): BookmarkTooltipPreview {
  const { bookmark, frames = [], fallbackThumbnailUrl = '' } = params;

  let closestFrame: ExtractedFrame | null = null;
  let minDistance = Number.POSITIVE_INFINITY;

  for (const frame of frames) {
    const dist = Math.abs(frame.timestamp - bookmark.timestamp);
    if (dist < minDistance) {
      minDistance = dist;
      closestFrame = frame;
    }
  }

  const isNearbyFrame = closestFrame !== null && minDistance <= 4.0;
  const nearbyFrameLabel =
    isNearbyFrame && closestFrame?.label && closestFrame.label.trim()
      ? closestFrame.label.trim()
      : '';
  const bookmarkOwnLabel =
    bookmark.label && bookmark.label.trim() ? bookmark.label.trim() : '';
  const fallbackClosestLabel =
    closestFrame?.label && closestFrame.label.trim() ? closestFrame.label.trim() : '';

  const frameLabel =
    nearbyFrameLabel ||
    bookmarkOwnLabel ||
    fallbackClosestLabel ||
    `Frame @ TC ${bookmark.formattedTime}`;

  const thumbnailUrl =
    (isNearbyFrame && closestFrame?.dataUrl) ||
    bookmark.thumbnailDataUrl ||
    closestFrame?.dataUrl ||
    fallbackThumbnailUrl;

  const origW = closestFrame ? closestFrame.originalWidth || closestFrame.width : 1146;
  const origH = closestFrame ? closestFrame.originalHeight || closestFrame.height : 480;

  return {
    bookmarkId: bookmark.id,
    timestamp: bookmark.timestamp,
    formattedTime: bookmark.formattedTime,
    frameLabel,
    thumbnailUrl,
    dimensionsLabel: `${origW}×${origH} px`,
  };
}

export interface NearestKeyframeSnapResult {
  nearestFrame: ExtractedFrame | null;
  nearestIndex: number;
  snappedTimestamp: number;
  distanceSeconds: number;
  didSnap: boolean;
}

/**
 * Finds the nearest extracted keyframe to the given scrubber timestamp and snaps the playhead
 * to that keyframe's timestamp when snapEnabled is true.
 */
export function findNearestKeyframeForScrubber(params: {
  targetTimestamp: number;
  frames: ExtractedFrame[];
  snapEnabled?: boolean;
}): NearestKeyframeSnapResult {
  const { targetTimestamp, frames = [], snapEnabled = true } = params;
  const safeTarget = Number.isFinite(targetTimestamp)
    ? Math.max(0, Number(targetTimestamp.toFixed(2)))
    : 0;

  if (!Array.isArray(frames) || frames.length === 0) {
    return {
      nearestFrame: null,
      nearestIndex: -1,
      snappedTimestamp: safeTarget,
      distanceSeconds: 0,
      didSnap: false,
    };
  }

  let nearestFrame = frames[0];
  let nearestIndex = 0;
  let minDistance = Math.abs(frames[0].timestamp - safeTarget);

  for (let i = 1; i < frames.length; i++) {
    const dist = Math.abs(frames[i].timestamp - safeTarget);
    if (dist < minDistance) {
      minDistance = dist;
      nearestFrame = frames[i];
      nearestIndex = i;
    }
  }

  return {
    nearestFrame,
    nearestIndex,
    snappedTimestamp: snapEnabled ? nearestFrame.timestamp : safeTarget,
    distanceSeconds: Number(minDistance.toFixed(2)),
    didSnap: Boolean(snapEnabled),
  };
}

export type SourceMonitorResolutionMode = 'source' | 'frame';

export interface SourceMonitorResolutionDisplay {
  mode: SourceMonitorResolutionMode;
  modeLabel: string;
  resolutionText: string;
  detailText: string;
  width: number;
  height: number;
  frameTimecode: string | null;
  frameLabel: string | null;
  isCropped: boolean;
}

/**
 * Dynamically formats the resolution display in the 'Source Monitor' metadata panel,
 * switching between source video resolution and the currently extracted frame resolution.
 */
export function formatSourceMonitorResolutionDisplay(params: {
  mode: SourceMonitorResolutionMode;
  loadedVideoMetadata: LoadedVideoMetadata;
  activeFrame: ExtractedFrame | null;
  activeFrameIndex?: number;
  showDevTelemetry?: boolean;
}): SourceMonitorResolutionDisplay {
  const {
    mode,
    loadedVideoMetadata,
    activeFrame,
    activeFrameIndex = 0,
    showDevTelemetry = false,
  } = params;

  const srcWidth =
    loadedVideoMetadata.width > 0 ? Math.round(loadedVideoMetadata.width) : 1146;
  const srcHeight =
    loadedVideoMetadata.height > 0 ? Math.round(loadedVideoMetadata.height) : 480;
  const fps =
    loadedVideoMetadata.frameRate > 0 ? Math.round(loadedVideoMetadata.frameRate) : 24;
  const mime = loadedVideoMetadata.mimeType || 'video/mp4';

  if (mode === 'frame' && activeFrame) {
    const frameW = activeFrame.width > 0 ? Math.round(activeFrame.width) : srcWidth;
    const frameH = activeFrame.height > 0 ? Math.round(activeFrame.height) : srcHeight;
    const origW = activeFrame.originalWidth || frameW;
    const origH = activeFrame.originalHeight || frameH;
    const kb = (activeFrame.sizeBytes / 1024).toFixed(1);
    const frameNum = Math.max(1, activeFrameIndex + 1);
    const resolutionText = `${frameW}×${frameH} px`;
    const cropSuffix = activeFrame.isCropped
      ? ` (Cropped from ${origW}×${origH} px)`
      : origW !== frameW || origH !== frameH
        ? ` (Extracted from ${origW}×${origH} px)`
        : '';

    const detailText = showDevTelemetry
      ? `Frame #${frameNum} @ TC ${activeFrame.formattedTime} · ${resolutionText}${cropSuffix} · ${kb} KB · Sharpness ${activeFrame.sharpnessScore}`
      : `Frame #${frameNum} (TC ${activeFrame.formattedTime}) · ${resolutionText}${cropSuffix}`;

    return {
      mode: 'frame',
      modeLabel: 'Extracted Frame Resolution',
      resolutionText,
      detailText,
      width: frameW,
      height: frameH,
      frameTimecode: activeFrame.formattedTime,
      frameLabel: activeFrame.label?.trim() || `Keyframe #${frameNum}`,
      isCropped: Boolean(activeFrame.isCropped),
    };
  }

  const resolutionText = `${srcWidth}×${srcHeight} px`;
  const detailText = showDevTelemetry
    ? formatVideoMetadataSummary({
        width: srcWidth,
        height: srcHeight,
        frameRate: fps,
        mimeType: mime,
      })
    : `Source: ${resolutionText} · ${fps} fps`;

  return {
    mode: 'source',
    modeLabel: 'Source Video Resolution',
    resolutionText,
    detailText,
    width: srcWidth,
    height: srcHeight,
    frameTimecode: activeFrame ? activeFrame.formattedTime : null,
    frameLabel: activeFrame?.label?.trim() || null,
    isCropped: false,
  };
}

export type BatchCropAspectRatio = '16:9' | '4:3' | '9:16' | '1:1' | '21:9' | 'original';

export interface AspectRatioCropResult {
  aspectRatio: BatchCropAspectRatio;
  rect: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  targetWidth: number;
  targetHeight: number;
  isFullFrame: boolean;
}

/**
 * Computes a center-aligned normalized CropRect (0..1) and output pixel dimensions
 * for applying a predefined aspect ratio (e.g. '16:9', '4:3', '9:16', '1:1', '21:9', or 'original')
 * across selected keyframes in Batch Crop.
 */
export function computeAspectRatioCropRect(params: {
  sourceWidth: number;
  sourceHeight: number;
  aspectRatio: BatchCropAspectRatio;
}): AspectRatioCropResult {
  const { sourceWidth, sourceHeight, aspectRatio } = params;
  const safeW = Math.max(16, Math.round(sourceWidth || 1146));
  const safeH = Math.max(16, Math.round(sourceHeight || 480));

  if (aspectRatio === 'original') {
    return {
      aspectRatio: 'original',
      rect: { x: 0, y: 0, width: 1, height: 1 },
      targetWidth: safeW,
      targetHeight: safeH,
      isFullFrame: true,
    };
  }

  const ratioMap: Record<Exclude<BatchCropAspectRatio, 'original'>, number> = {
    '16:9': 16 / 9,
    '4:3': 4 / 3,
    '9:16': 9 / 16,
    '1:1': 1,
    '21:9': 21 / 9,
  };

  const desiredRatio = ratioMap[aspectRatio] || 16 / 9;
  const currentRatio = safeW / safeH;

  // If the current frame already matches the desired aspect ratio within 0.5% tolerance
  if (Math.abs(currentRatio - desiredRatio) / desiredRatio < 0.005) {
    return {
      aspectRatio,
      rect: { x: 0, y: 0, width: 1, height: 1 },
      targetWidth: safeW,
      targetHeight: safeH,
      isFullFrame: false,
    };
  }

  if (currentRatio > desiredRatio) {
    // Source frame is wider than desired ratio -> crop left/right margins, keep full height
    const targetHeight = safeH;
    const targetWidth = Math.max(16, Math.min(safeW, Math.round(safeH * desiredRatio)));
    const normW = Math.min(1, Number((targetWidth / safeW).toFixed(4)));
    const normX = Math.max(0, Number(((1 - normW) / 2).toFixed(4)));

    return {
      aspectRatio,
      rect: {
        x: normX,
        y: 0,
        width: normW,
        height: 1,
      },
      targetWidth,
      targetHeight,
      isFullFrame: false,
    };
  } else {
    // Source frame is taller/narrower than desired ratio -> crop top/bottom margins, keep full width
    const targetWidth = safeW;
    const targetHeight = Math.max(16, Math.min(safeH, Math.round(safeW / desiredRatio)));
    const normH = Math.min(1, Number((targetHeight / safeH).toFixed(4)));
    const normY = Math.max(0, Number(((1 - normH) / 2).toFixed(4)));

    return {
      aspectRatio,
      rect: {
        x: 0,
        y: normY,
        width: 1,
        height: normH,
      },
      targetWidth,
      targetHeight,
      isFullFrame: false,
    };
  }
}

export interface FrameSimilarityAssessment {
  frameId: string;
  similarityScore: number; // 0..99 integer percentage
  isPrimaryMatchHit: boolean;
  corroboratingSourcesCount: number;
  totalSourcesCount: number;
  primaryMatchTitle: string;
  confidenceTier: 'high' | 'moderate' | 'anomaly';
  anomalyReason: string | null;
}

/**
 * Computes the visual confidence / similarity score (%) for an extracted keyframe
 * relative to the primary search result match (`lensMatches[0]` and corroborating search results).
 */
export function computeFrameSimilarityScore(params: {
  frame: ExtractedFrame;
  lensMatches?: AggregatedLensMatch[];
  geminiReport?: GeminiDetectiveReport | null;
}): FrameSimilarityAssessment {
  const { frame, lensMatches = [], geminiReport = null } = params;
  const matches = Array.isArray(lensMatches) ? lensMatches : [];
  const primaryMatch = matches[0] || null;
  const primaryMatchTitle =
    primaryMatch?.title || geminiReport?.likelyTitle || 'Primary Search Result Match';

  const isFrameInMatch = (m: AggregatedLensMatch): boolean => {
    if (Array.isArray(m.matchedFrameIds) && m.matchedFrameIds.includes(frame.id)) {
      return true;
    }
    if (Array.isArray(m.matchedTimestamps)) {
      return m.matchedTimestamps.some(
        (ts) => Math.abs(parseFormattedTimestampToSeconds(ts) - frame.timestamp) <= 1.5
      );
    }
    return false;
  };

  const isPrimaryMatchHit = primaryMatch ? isFrameInMatch(primaryMatch) : false;
  const corroboratingSourcesCount = matches.filter(isFrameInMatch).length;
  const totalSourcesCount = matches.length;

  let rawScore: number;
  if (typeof frame.similarityScore === 'number' && Number.isFinite(frame.similarityScore)) {
    rawScore = frame.similarityScore;
  } else if (totalSourcesCount > 0) {
    const primaryBase =
      typeof primaryMatch?.similarityScore === 'number' ? primaryMatch.similarityScore : 96;
    const corroborationRatio = corroboratingSourcesCount / totalSourcesCount;

    if (isPrimaryMatchHit) {
      // Scale between 76% and 98% of primaryBase based on cross-source corroboration
      rawScore = primaryBase * (0.72 + 0.26 * corroborationRatio);
    } else if (corroboratingSourcesCount > 0) {
      // Matched only in secondary / partial / edited sources, not the primary match
      rawScore = 58 + 18 * corroborationRatio;
    } else {
      // Not directly matched in any result; decay by temporal distance to closest primary match timestamp
      const primaryTimestamps = (primaryMatch?.matchedTimestamps || []).map((ts) =>
        parseFormattedTimestampToSeconds(ts)
      );
      const minDistanceSec =
        primaryTimestamps.length > 0
          ? Math.min(...primaryTimestamps.map((sec) => Math.abs(sec - frame.timestamp)))
          : 15;
      rawScore = Math.max(38, 68 - Math.min(28, minDistanceSec * 1.15));
    }
  } else {
    const baseFromGemini =
      geminiReport?.confidenceLevel === 'High'
        ? 88
        : geminiReport?.confidenceLevel === 'Medium'
          ? 76
          : geminiReport?.confidenceLevel === 'Exploratory'
            ? 64
            : 82;
    rawScore = baseFromGemini;
  }

  // Apply forensic adjustments when similarityScore wasn't explicitly overridden
  if (typeof frame.similarityScore !== 'number') {
    if (frame.isCropped) {
      rawScore -= 7;
    }
    // End title-card / credits slates (>= 130s) or very early slates (< 3s) often diverge visually from live-action shots
    if (frame.timestamp >= 130 || frame.timestamp < 2) {
      rawScore -= 5;
    }
    const sharpnessDelta = Math.round(((frame.sharpnessScore || 70) - 72) * 0.15);
    rawScore += sharpnessDelta;
  }

  const similarityScore = Math.max(15, Math.min(99, Math.round(rawScore)));
  const confidenceTier: 'high' | 'moderate' | 'anomaly' =
    similarityScore >= 85 ? 'high' : similarityScore >= 75 ? 'moderate' : 'anomaly';

  let anomalyReason: string | null = null;
  if (!isPrimaryMatchHit && totalSourcesCount > 0) {
    anomalyReason = 'Absent from primary match timestamp index';
  } else if (frame.isCropped) {
    anomalyReason = 'Cropped aspect ratio diverges from primary source';
  } else if (totalSourcesCount > 1 && corroboratingSourcesCount < totalSourcesCount) {
    anomalyReason = `Corroborated by ${corroboratingSourcesCount}/${totalSourcesCount} sources`;
  }

  return {
    frameId: frame.id,
    similarityScore,
    isPrimaryMatchHit,
    corroboratingSourcesCount,
    totalSourcesCount,
    primaryMatchTitle,
    confidenceTier,
    anomalyReason,
  };
}

export interface MagnifierLensTransform {
  clampedNormX: number;
  clampedNormY: number;
  lensLeftPx: number;
  lensTopPx: number;
  lensSizePx: number;
  zoomFactor: number;
  bgPosXPercent: number;
  bgPosYPercent: number;
  bgSizePercent: number;
}

/**
 * Computes the clamped normalized pointer coordinates, floating lens pixel position,
 * and zoomed background/canvas alignment for the Source Monitor real-time magnifying glass ('Z' key).
 */
export function computeMagnifierLensTransform(params: {
  normX: number;
  normY: number;
  viewportWidth: number;
  viewportHeight: number;
  lensSize?: number;
  zoomFactor?: number;
}): MagnifierLensTransform {
  const {
    normX,
    normY,
    viewportWidth,
    viewportHeight,
    lensSize = 176,
    zoomFactor = 2.5,
  } = params;

  const clampedNormX = Math.max(0, Math.min(1, Number.isFinite(normX) ? normX : 0.5));
  const clampedNormY = Math.max(0, Math.min(1, Number.isFinite(normY) ? normY : 0.5));
  const safeW = Math.max(180, viewportWidth || 640);
  const safeH = Math.max(140, viewportHeight || 340);
  const safeLens = Math.max(96, Math.min(240, lensSize));
  const safeZoom = Math.max(1.5, Math.min(5, zoomFactor));

  const halfLens = safeLens / 2;
  const rawCenterX = clampedNormX * safeW;
  const rawCenterY = clampedNormY * safeH;

  const clampedCenterX = Math.max(halfLens + 8, Math.min(safeW - halfLens - 8, rawCenterX));
  const clampedCenterY = Math.max(halfLens + 8, Math.min(safeH - halfLens - 8, rawCenterY));

  return {
    clampedNormX: Number(clampedNormX.toFixed(4)),
    clampedNormY: Number(clampedNormY.toFixed(4)),
    lensLeftPx: Math.round(clampedCenterX - halfLens),
    lensTopPx: Math.round(clampedCenterY - halfLens),
    lensSizePx: safeLens,
    zoomFactor: safeZoom,
    bgPosXPercent: Number((clampedNormX * 100).toFixed(2)),
    bgPosYPercent: Number((clampedNormY * 100).toFixed(2)),
    bgSizePercent: Math.round(safeZoom * 100),
  };
}

export interface NormalizedVideoTrimRange extends VideoTrimRange {
  totalDuration: number;
  formattedClipDuration: string;
  coveragePercent: number;
  startPercent: number;
  endPercent: number;
  isSubClip: boolean;
}

/**
 * Validates and clamps a user-defined video trim range [startTime, endTime] within [0, duration],
 * guaranteeing a minimum analysis clip window (default 0.5s).
 */
export function normalizeVideoTrimRange(params: {
  enabled: boolean;
  startTime: number;
  endTime: number;
  duration: number;
  minClipSpanSeconds?: number;
}): NormalizedVideoTrimRange {
  const { enabled, startTime, endTime, duration, minClipSpanSeconds = 0.5 } = params;
  const safeDuration = Number.isFinite(duration) && duration > 0 ? Number(duration.toFixed(2)) : 60;
  const minSpan = Math.min(safeDuration, Math.max(0.1, minClipSpanSeconds));

  let clampedStart = Number.isFinite(startTime) ? Math.max(0, Math.min(safeDuration, startTime)) : 0;
  let clampedEnd = Number.isFinite(endTime)
    ? Math.max(0, Math.min(safeDuration, endTime))
    : safeDuration;

  if (clampedEnd < clampedStart) {
    const temp = clampedStart;
    clampedStart = clampedEnd;
    clampedEnd = temp;
  }

  if (clampedEnd - clampedStart < minSpan) {
    if (clampedStart + minSpan <= safeDuration) {
      clampedEnd = Number((clampedStart + minSpan).toFixed(2));
    } else {
      clampedEnd = safeDuration;
      clampedStart = Number(Math.max(0, safeDuration - minSpan).toFixed(2));
    }
  } else {
    clampedStart = Number(clampedStart.toFixed(2));
    clampedEnd = Number(clampedEnd.toFixed(2));
  }

  const clipDuration = Number(Math.max(0.1, clampedEnd - clampedStart).toFixed(2));
  const startPercent = Number(((clampedStart / safeDuration) * 100).toFixed(2));
  const endPercent = Number(((clampedEnd / safeDuration) * 100).toFixed(2));
  const coveragePercent = Number(Math.max(1, Math.min(100, (clipDuration / safeDuration) * 100)).toFixed(1));
  const isSubClip = Boolean(enabled && (clampedStart > 0.05 || clampedEnd < safeDuration - 0.05));

  return {
    enabled: Boolean(enabled),
    startTime: clampedStart,
    endTime: clampedEnd,
    formattedStart: formatTimestamp(clampedStart),
    formattedEnd: formatTimestamp(clampedEnd),
    clipDuration,
    totalDuration: safeDuration,
    formattedClipDuration: formatTimestamp(clipDuration),
    coveragePercent,
    startPercent,
    endPercent,
    isSubClip,
  };
}

/**
 * Computes multi-sample keyframe extraction candidate timestamps strictly bounded within a trimmed [startTime, endTime] range.
 */
export function computeTrimmedSegmentCandidates(params: {
  startTime: number;
  endTime: number;
  durationSeconds: number;
  segmentCount?: FrameCountOption;
  samplesPerSegment?: number;
}): number[][] {
  const {
    startTime,
    endTime,
    durationSeconds,
    segmentCount = 4,
    samplesPerSegment = 5,
  } = params;
  const normalized = normalizeVideoTrimRange({
    enabled: true,
    startTime,
    endTime,
    duration: durationSeconds,
  });

  const usableSpan = Math.max(0.1, normalized.endTime - normalized.startTime);
  const segLen = usableSpan / segmentCount;
  const segments: number[][] = [];

  for (let s = 0; s < segmentCount; s++) {
    const segStart = normalized.startTime + s * segLen;
    const timestamps: number[] = [];
    for (let i = 0; i < samplesPerSegment; i++) {
      const fraction = (i + 0.5) / samplesPerSegment;
      const ts = Number((segStart + fraction * segLen).toFixed(3));
      timestamps.push(
        Math.min(normalized.endTime, Math.max(normalized.startTime, ts))
      );
    }
    segments.push(timestamps);
  }

  return segments;
}

/**
 * Filters selected keyframes to those inside the active Trim Video [startTime, endTime] window.
 * If no selected frames fall strictly inside the window, snaps to the single closest selected frame
 * so the Gemini detective engine always receives at least one representative frame for the trimmed clip.
 */
export function filterAndClipFramesForTrimRange(params: {
  frames: ExtractedFrame[];
  trimRange: {
    enabled: boolean;
    startTime: number;
    endTime: number;
  };
  duration?: number;
}): {
  clippedFrames: ExtractedFrame[];
  inRangeFrames: ExtractedFrame[];
  excludedCount: number;
  usedNearestFallback: boolean;
  normalizedTrim: NormalizedVideoTrimRange;
} {
  const { frames, trimRange, duration = 150.92 } = params;
  const maxFrameTs = frames.reduce((m, f) => Math.max(m, f.timestamp), 0);
  const effectiveDuration = Math.max(duration, maxFrameTs || 60);
  const normalizedTrim = normalizeVideoTrimRange({
    enabled: trimRange.enabled,
    startTime: trimRange.startTime,
    endTime: trimRange.endTime,
    duration: effectiveDuration,
  });

  if (!normalizedTrim.enabled) {
    return {
      clippedFrames: frames,
      inRangeFrames: frames,
      excludedCount: 0,
      usedNearestFallback: false,
      normalizedTrim,
    };
  }

  const epsilon = 0.05;
  const inRangeFrames = frames.filter(
    (f) =>
      f.timestamp >= normalizedTrim.startTime - epsilon &&
      f.timestamp <= normalizedTrim.endTime + epsilon
  );

  if (inRangeFrames.length > 0) {
    return {
      clippedFrames: inRangeFrames,
      inRangeFrames,
      excludedCount: Math.max(0, frames.length - inRangeFrames.length),
      usedNearestFallback: false,
      normalizedTrim,
    };
  }

  // Fallback: pick the frame closest to the midpoint of the trimmed range
  if (frames.length === 0) {
    return {
      clippedFrames: [],
      inRangeFrames: [],
      excludedCount: 0,
      usedNearestFallback: false,
      normalizedTrim,
    };
  }

  const midTime = (normalizedTrim.startTime + normalizedTrim.endTime) / 2;
  const nearest = frames.reduce((best, curr) =>
    Math.abs(curr.timestamp - midTime) < Math.abs(best.timestamp - midTime) ? curr : best
  );

  return {
    clippedFrames: [nearest],
    inRangeFrames: [],
    excludedCount: Math.max(0, frames.length - 1),
    usedNearestFallback: true,
    normalizedTrim,
  };
}

/**
 * Clips a base64-encoded video stream payload proportionally to the user-defined [startTime, endTime]
 * analysis window (preserving container initialization bytes and slicing the media stream window)
 * before sending the video stream input to the Gemini detective engine.
 */
export function sliceVideoBase64ForTrimRange(params: {
  videoBase64: string;
  startTime: number;
  endTime: number;
  totalDuration: number;
}): {
  clippedBase64: string;
  originalBytesEstimate: number;
  clippedBytesEstimate: number;
  compressionRatio: number;
} {
  const { videoBase64, startTime, endTime, totalDuration } = params;
  if (!videoBase64) {
    return {
      clippedBase64: '',
      originalBytesEstimate: 0,
      clippedBytesEstimate: 0,
      compressionRatio: 1,
    };
  }

  const commaIdx = videoBase64.indexOf(',');
  const prefix = commaIdx >= 0 ? videoBase64.slice(0, commaIdx + 1) : '';
  const rawB64 = commaIdx >= 0 ? videoBase64.slice(commaIdx + 1) : videoBase64;
  const originalBytesEstimate = Math.floor((rawB64.length * 3) / 4);

  const normalized = normalizeVideoTrimRange({
    enabled: true,
    startTime,
    endTime,
    duration: totalDuration,
  });

  if (!normalized.isSubClip || rawB64.length < 256) {
    return {
      clippedBase64: videoBase64,
      originalBytesEstimate,
      clippedBytesEstimate: originalBytesEstimate,
      compressionRatio: 1,
    };
  }

  // Align base64 character offsets to 4-char (3-byte) quantum boundaries
  const totalQuanta = Math.floor(rawB64.length / 4);
  // Preserve leading container header quanta (up to 8% of stream or 2048 quanta)
  const headerQuanta = Math.min(2048, Math.max(16, Math.floor(totalQuanta * 0.08)));
  const bodyQuanta = Math.max(0, totalQuanta - headerQuanta);

  const startFraction = normalized.startTime / normalized.totalDuration;
  const endFraction = normalized.endTime / normalized.totalDuration;

  const sliceStartQ = headerQuanta + Math.floor(bodyQuanta * startFraction);
  const sliceEndQ = Math.max(
    sliceStartQ + 8,
    headerQuanta + Math.ceil(bodyQuanta * endFraction)
  );

  const headerSegment = rawB64.slice(0, headerQuanta * 4);
  const windowSegment = rawB64.slice(
    Math.min(rawB64.length, sliceStartQ * 4),
    Math.min(rawB64.length, sliceEndQ * 4)
  );

  const clippedRawB64 = headerSegment + windowSegment;
  const clippedBytesEstimate = Math.floor((clippedRawB64.length * 3) / 4);
  const compressionRatio =
    originalBytesEstimate > 0
      ? Number((clippedBytesEstimate / originalBytesEstimate).toFixed(3))
      : 1;

  return {
    clippedBase64: `${prefix}${clippedRawB64}`,
    originalBytesEstimate,
    clippedBytesEstimate,
    compressionRatio,
  };
}

export interface PixelDiffComputationResult {
  outputRgba: Uint8ClampedArray;
  changedPixelsCount: number;
  changedPixelsPercent: number;
  meanRgbDistance: number;
  maxRgbDistance: number;
  psnrDb: number;
  similarityPercent: number;
  blendMode: DiffBlendMode;
}

/**
 * Computes pixel-level subtraction or blending between a Reference RGBA buffer and a Target RGBA buffer
 * for the Compare Selected 'Diff View' mode.
 *
 * Supported modes:
 * - 'subtraction': True per-channel absolute pixel subtraction |A - B| amplified by `gain` (1x..4x)
 * - 'heatmap': Forensic threshold heatmap highlighting changed pixels (> threshold) in vivid terracotta/magenta over dimmed luma
 * - 'exclusion': Photographic exclusion blend (A + B - 2*A*B / 255) where identical pixels cancel toward dark neutral
 * - 'onion_skin': 50/50 alpha blend of Reference and Target frames with red edge delta boost on divergent pixels
 */
export function computePixelDiffBuffer(params: {
  refRgba: Uint8ClampedArray | number[];
  targetRgba: Uint8ClampedArray | number[];
  width: number;
  height: number;
  blendMode?: DiffBlendMode;
  threshold?: number;
  gain?: number;
}): PixelDiffComputationResult {
  const {
    refRgba,
    targetRgba,
    width,
    height,
    blendMode = 'subtraction',
    threshold = 28,
    gain = 2,
  } = params;

  const totalPixels = Math.max(0, width * height);
  const outputRgba = new Uint8ClampedArray(totalPixels * 4);

  if (
    totalPixels === 0 ||
    refRgba.length < totalPixels * 4 ||
    targetRgba.length < totalPixels * 4
  ) {
    return {
      outputRgba,
      changedPixelsCount: 0,
      changedPixelsPercent: 0,
      meanRgbDistance: 0,
      maxRgbDistance: 0,
      psnrDb: 99,
      similarityPercent: 100,
      blendMode,
    };
  }

  const safeThreshold = Math.max(1, Math.min(200, threshold));
  const safeGain = Math.max(1, Math.min(8, gain));

  let changedPixelsCount = 0;
  let sumRgbDistance = 0;
  let maxRgbDistance = 0;
  let sumSquaredError = 0;

  for (let i = 0; i < totalPixels; i++) {
    const idx = i * 4;
    const rA = refRgba[idx];
    const gA = refRgba[idx + 1];
    const bA = refRgba[idx + 2];

    const rB = targetRgba[idx];
    const gB = targetRgba[idx + 1];
    const bB = targetRgba[idx + 2];

    const dr = Math.abs(rB - rA);
    const dg = Math.abs(gB - gA);
    const db = Math.abs(bB - bA);

    const dist = Math.hypot(dr, dg, db);
    sumRgbDistance += dist;
    if (dist > maxRgbDistance) {
      maxRgbDistance = dist;
    }

    sumSquaredError += dr * dr + dg * dg + db * db;

    const isChanged = dist > safeThreshold;
    if (isChanged) {
      changedPixelsCount++;
    }

    if (blendMode === 'subtraction') {
      // Pixel-level subtraction |A - B| with configurable signal amplification gain
      outputRgba[idx] = Math.min(255, Math.round(dr * safeGain));
      outputRgba[idx + 1] = Math.min(255, Math.round(dg * safeGain));
      outputRgba[idx + 2] = Math.min(255, Math.round(db * safeGain));
      outputRgba[idx + 3] = 255;
    } else if (blendMode === 'exclusion') {
      // Exclusion blend: A + B - (2 * A * B) / 255, with difference contrast boost
      const exR = rA + rB - (2 * rA * rB) / 255;
      const exG = gA + gB - (2 * gA * gB) / 255;
      const exB = bA + bB - (2 * bA * bB) / 255;
      outputRgba[idx] = Math.min(255, Math.max(0, Math.round(exR)));
      outputRgba[idx + 1] = Math.min(255, Math.max(0, Math.round(exG)));
      outputRgba[idx + 2] = Math.min(255, Math.max(0, Math.round(exB)));
      outputRgba[idx + 3] = 255;
    } else if (blendMode === 'onion_skin') {
      // 50/50 composite blend with subtle warm highlight on high-delta edges
      const blendR = Math.round((rA + rB) * 0.5);
      const blendG = Math.round((gA + gB) * 0.5);
      const blendB = Math.round((bA + bB) * 0.5);
      if (isChanged) {
        outputRgba[idx] = Math.min(255, blendR + Math.round(dr * 0.65));
        outputRgba[idx + 1] = Math.max(0, blendG - Math.round(dg * 0.25));
        outputRgba[idx + 2] = Math.max(0, blendB - Math.round(db * 0.25));
      } else {
        outputRgba[idx] = blendR;
        outputRgba[idx + 1] = blendG;
        outputRgba[idx + 2] = blendB;
      }
      outputRgba[idx + 3] = 255;
    } else {
      // 'heatmap': Forensic threshold heatmap
      if (isChanged) {
        const intensity = Math.min(255, Math.round(dist * 1.4 * (safeGain / 2)));
        outputRgba[idx] = Math.min(255, 217 + Math.round(intensity * 0.15));
        outputRgba[idx + 1] = Math.max(36, Math.round(115 * (intensity / 255)));
        outputRgba[idx + 2] = 65;
        outputRgba[idx + 3] = 240;
      } else {
        outputRgba[idx] = Math.round(rB * 0.26);
        outputRgba[idx + 1] = Math.round(gB * 0.26);
        outputRgba[idx + 2] = Math.round(bB * 0.26);
        outputRgba[idx + 3] = 255;
      }
    }
  }

  const changedPixelsPercent = Number(((changedPixelsCount / totalPixels) * 100).toFixed(1));
  const meanRgbDistance = Number((sumRgbDistance / totalPixels).toFixed(1));
  const mse = sumSquaredError / (totalPixels * 3);
  const psnrDb =
    mse <= 0.0001
      ? 99.0
      : Number(Math.max(0, Math.min(99, 10 * Math.log10((255 * 255) / mse))).toFixed(1));
  const maxPossibleDist = Math.hypot(255, 255, 255); // ~441.67
  const similarityPercent = Number(
    Math.max(0, Math.min(100, (1 - meanRgbDistance / maxPossibleDist) * 100)).toFixed(1)
  );

  return {
    outputRgba,
    changedPixelsCount,
    changedPixelsPercent,
    meanRgbDistance,
    maxRgbDistance: Number(maxRgbDistance.toFixed(1)),
    psnrDb,
    similarityPercent,
    blendMode,
  };
}

