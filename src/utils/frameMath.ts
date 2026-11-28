import {
  AggregatedLensMatch,
  ExtractedFrame,
  FrameCountOption,
  FrameMatchPayload,
  GeminiDetectiveReport,
  HistoryRetentionPolicy,
  PlatformCategory,
  SearchHistoryItem,
  SessionExportPayload,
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

  const results = Array.from(map.values());
  results.sort((a, b) => {
    if (b.hits !== a.hits) {
      return b.hits - a.hits;
    }
    return a.bestPosition - b.bestPosition;
  });

  return results;
}

/**
 * Generates a structured Markdown export report for clipboard copying
 */
export function buildMarkdownReport(params: {
  videoFilename: string;
  frameCount: number;
  geminiReport: GeminiDetectiveReport | null;
  lensMatches: AggregatedLensMatch[];
}): string {
  const { videoFilename, frameCount, geminiReport, lensMatches } = params;
  const lines: string[] = [];

  lines.push(`# FrameTrace Investigation Report`);
  lines.push(`- **Source Video:** \`${videoFilename}\``);
  lines.push(`- **Keyframes Analyzed:** ${frameCount}`);
  lines.push(`- **Generated:** ${new Date().toISOString()}`);
  lines.push('');

  if (geminiReport) {
    lines.push(`## 1. Gemini Multimodal Detective Findings`);
    lines.push(`- **Likely Title / Subject:** ${geminiReport.likelyTitle}`);
    lines.push(`- **Likely Creator / Source:** ${geminiReport.likelyCreatorOrSource}`);
    lines.push(`- **Confidence:** ${geminiReport.confidenceLevel}`);
    lines.push(`- **Full Video + Audio Mode:** ${geminiReport.analyzedWithVideoAudio ? 'Enabled' : 'Keyframes Only'}`);
    lines.push('');
    lines.push(`### Executive Summary`);
    lines.push(geminiReport.executiveSummary);
    lines.push('');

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
 * (active reports, matches, frame telemetry metadata, and history log).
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
      })),
      geminiReport,
      lensMatches,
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



