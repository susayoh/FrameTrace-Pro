import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateAndRankLensMatches,
  buildDeterministicDescriptionSearchResult,
  buildForensicMetadataCsv,
  buildForensicMetadataJson,
  buildMarkdownReport,
  buildSessionExportJson,
  buildShareableTraceUrl,
  buildSingleFrameMarkdown,
  buildSourceComparisonPairForFrame,
  buildStandaloneImageForensicMarkdown,
  classifyGroundedLinkClusterCategory,
  classifyMatchVariant,
  classifyPlatform,
  clusterGroundedLinksByCategory,
  computeAiAnomalyBackgroundJobState,
  computeAiAnomalyBadgePulseAnimation,
  computeAiSimilarityTimelineTrend,
  computeAspectRatioCropRect,
  computeAutoExtractTimestamps,
  computeDeepSearchSegmentCandidates,
  computeDeepSearchTimestamps,
  computeDiffSliderClipGeometry,
  computeExecutiveSummaryDisplayState,
  computeExponentialBackoffDelayMs,
  computeFilmstripSelectionAnimation,
  computeFrameSimilarityScore,
  computeFullVideoAnomalyTimelineHeatmap,
  computeGeminiQuotaTelemetry,
  computeKeyframeEngineComparison,
  computeLensMatchTypeDistribution,
  computeMagnifierLensTransform,
  computeMagnifierSnapshotCropRect,
  computeMultiFrameContactSheetAnalysis,
  computePixelDiffBuffer,
  computeReferenceFramePixelSimilarity,
  computeSyntheticAnomalyScan,
  computeTrimmedSegmentCandidates,
  computeVideoContentAutoTags,
  computeVideoPlayerAnomalyOverlayState,
  computeVisualSimilarityHeatmap,
  computeSearchProgressStepInfo,
  createForensicZoomSnapshot,
  createFrameRegionAnnotation,
  decodeShareableTracePayload,
  deserializeAutoSavedSessionSnapshot,
  encodeShareableTracePayload,
  enforceHistoryRetentionPolicy,
  enqueueSearchTask,
  evaluateFrameSharpness,
  filterAndClipFramesForTrimRange,
  filterHistoryItems,
  filterKeyframes,
  findNearestKeyframeForScrubber,
  formatImageAspectRatioLabel,
  formatRegionAnnotationSummary,
  formatSourceMonitorResolutionDisplay,
  formatTimestamp,
  formatVideoMetadataSummary,
  generatePatternFrameLabels,
  getHighContrastVideoFilter,
  getOriginalFrameDownloadPayload,
  inferVideoMimeType,
  isGeminiRateLimitResponse,
  normalizeDrawnAnnotationRect,
  normalizeVideoTrimRange,
  parseFormattedTimestampToSeconds,
  resolveBookmarkTooltipPreview,
  resolveLensMatchThumbnail,
  restorePastTraceResult,
  serializeAutoSavedSessionSnapshot,
  sliceVideoBase64ForTrimRange,
  sortKeyframes,
  STUDIO_KEYBOARD_SHORTCUTS,
  suggestFrameAutoLabels,
  synthesizeVisualMatchesFromGeminiReport,
} from './frameMath';
import { computeCrc32, createZipArchive, dataUrlToUint8Array } from './zipBuilder';

test('formatTimestamp formats seconds into MM:SS.t tabular format', () => {
  assert.equal(formatTimestamp(0), '00:00.0');
  assert.equal(formatTimestamp(84.52), '01:24.5');
  assert.equal(formatTimestamp(-5), '00:00.0');
});

test('inferVideoMimeType, formatVideoMetadataSummary, and getHighContrastVideoFilter work accurately', () => {
  assert.equal(inferVideoMimeType('clip.webm'), 'video/webm');
  assert.equal(inferVideoMimeType('footage.mov'), 'video/quicktime');
  assert.equal(inferVideoMimeType('marvel_doomsday_trailer.mp4'), 'video/mp4');
  assert.equal(inferVideoMimeType('custom.bin', 'video/webm'), 'video/webm');

  const summary = formatVideoMetadataSummary({
    width: 1280,
    height: 720,
    frameRate: 24,
    mimeType: 'video/mp4',
  });
  assert.equal(summary, '1280×720 px · 24 fps · video/mp4');

  assert.equal(getHighContrastVideoFilter(false), 'none');
  assert.ok(getHighContrastVideoFilter(true).includes('contrast('));
  assert.ok(getHighContrastVideoFilter(true).includes('brightness('));
});

test('parseFormattedTimestampToSeconds parses MM:SS.t back into numeric seconds', () => {
  assert.equal(parseFormattedTimestampToSeconds('00:00.0'), 0);
  assert.equal(parseFormattedTimestampToSeconds('01:24.5'), 84.5);
  assert.equal(parseFormattedTimestampToSeconds('00:09.6'), 9.6);
  assert.equal(parseFormattedTimestampToSeconds('invalid'), 0);
});

test('filterHistoryItems filters history entries by videoFilename or likelyTitle case-insensitively', () => {
  const items = [
    {
      id: 'h1',
      videoFilename: 'sintel_archive_reel.mp4',
      searchedAt: '2026-11-28T01:00:00.000Z',
      frameCount: 4,
      summary: 'Sintel summary',
      likelyTitle: 'Sintel — Blender Foundation Open Movie',
      topLinks: [],
      geminiReport: null,
      lensMatches: [],
    },
    {
      id: 'h2',
      videoFilename: 'tears_of_steel_cut.webm',
      searchedAt: '2026-11-28T01:10:00.000Z',
      frameCount: 4,
      summary: 'Sci-fi short film',
      likelyTitle: 'Tears of Steel (Mango Open Movie Project)',
      topLinks: [],
      geminiReport: null,
      lensMatches: [],
    },
  ];

  assert.equal(filterHistoryItems(items, '').length, 2);
  assert.equal(filterHistoryItems(items, 'sintel').length, 1);
  assert.equal(filterHistoryItems(items, 'MANGO').length, 1);
  assert.equal(filterHistoryItems(items, 'tears_of_steel').length, 1);
  assert.equal(filterHistoryItems(items, 'nonexistent').length, 0);
});

test('computeAutoExtractTimestamps skips first and last 5% and samples 5 points per segment', () => {
  const duration = 100; // 5% = 5s, 95% = 95s -> usable = 90s
  const segments4 = computeAutoExtractTimestamps(duration, 4, 5);
  assert.equal(segments4.length, 4);
  for (const seg of segments4) {
    assert.equal(seg.length, 5);
    for (const t of seg) {
      assert.ok(t >= 5 && t <= 95, `Timestamp ${t} should be within [5, 95]`);
    }
  }

  const segments6 = computeAutoExtractTimestamps(duration, 6, 5);
  assert.equal(segments6.length, 6);
});

test('evaluateFrameSharpness rejects near-black and near-white frames and ranks sharp edges higher', () => {
  const width = 16;
  const height = 16;

  // 1. Near-black frame
  const blackFrame = new Uint8ClampedArray(width * height * 4).fill(5);
  const blackMetrics = evaluateFrameSharpness(blackFrame, width, height);
  assert.equal(blackMetrics.isNearBlack, true);
  assert.equal(blackMetrics.isValidContent, false);

  // 2. Near-white frame
  const whiteFrame = new Uint8ClampedArray(width * height * 4).fill(250);
  const whiteMetrics = evaluateFrameSharpness(whiteFrame, width, height);
  assert.equal(whiteMetrics.isNearWhite, true);
  assert.equal(whiteMetrics.isValidContent, false);

  // 3. Flat mid-gray frame (blurry)
  const flatGray = new Uint8ClampedArray(width * height * 4).fill(128);
  const flatMetrics = evaluateFrameSharpness(flatGray, width, height);
  assert.equal(flatMetrics.isValidContent, true);

  // 4. High-frequency checkerboard pattern (sharp edges)
  const sharpFrame = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const val = (x + y) % 2 === 0 ? 35 : 220;
      sharpFrame[idx] = val;
      sharpFrame[idx + 1] = val;
      sharpFrame[idx + 2] = val;
      sharpFrame[idx + 3] = 255;
    }
  }
  const sharpMetrics = evaluateFrameSharpness(sharpFrame, width, height);
  assert.equal(sharpMetrics.isValidContent, true);
  assert.ok(
    sharpMetrics.sharpnessScore > flatMetrics.sharpnessScore * 5,
    `Sharp frame (${sharpMetrics.sharpnessScore}) must outscore flat frame (${flatMetrics.sharpnessScore})`
  );
  assert.ok(
    sharpMetrics.sharpnessScore > blackMetrics.sharpnessScore * 10,
    'Sharp frame must outscore penalized near-black frame'
  );
});

test('classifyPlatform assigns URLs to YouTube, Reddit, TikTok / Social, or News & Web', () => {
  assert.equal(classifyPlatform('https://www.youtube.com/watch?v=abc123'), 'YouTube');
  assert.equal(classifyPlatform('https://youtu.be/abc123'), 'YouTube');
  assert.equal(classifyPlatform('https://www.reddit.com/r/movies/comments/123'), 'Reddit');
  assert.equal(classifyPlatform('https://www.tiktok.com/@creator/video/999'), 'TikTok / Social');
  assert.equal(classifyPlatform('https://x.com/user/status/123'), 'TikTok / Social');
  assert.equal(classifyPlatform('https://www.theverge.com/2026/11/article'), 'News & Web');
});

test('aggregateAndRankLensMatches deduplicates by URL and ranks by hit count across frames', () => {
  const payloads = [
    {
      frameId: 'f1',
      timestamp: 3.2,
      formattedTime: '00:03.2',
      matches: [
        { title: 'Original Clip on YouTube', link: 'https://www.youtube.com/watch?v=xyz987&feature=share', position: 2 },
        { title: 'Random Blog Post', link: 'https://example.com/blog/post-1', position: 1 },
      ],
    },
    {
      frameId: 'f2',
      timestamp: 8.5,
      formattedTime: '00:08.5',
      matches: [
        { title: 'Original Clip on YouTube', link: 'https://youtube.com/watch?v=xyz987', position: 1 },
        { title: 'Reddit Discussion Thread', link: 'https://www.reddit.com/r/tipofmytongue/comments/abc/', position: 3 },
      ],
    },
    {
      frameId: 'f3',
      timestamp: 14.0,
      formattedTime: '00:14.0',
      matches: [
        { title: 'Original Clip on YouTube', link: 'https://www.youtube.com/watch?v=xyz987', position: 4 },
      ],
    },
  ];

  const ranked = aggregateAndRankLensMatches(payloads, 4);
  assert.equal(ranked.length, 3);
  assert.equal(ranked[0].platform, 'YouTube');
  assert.equal(ranked[0].hits, 3);
  assert.equal(ranked[0].totalFrames, 4);
  assert.deepEqual(ranked[0].matchedTimestamps, ['00:03.2', '00:08.5', '00:14.0']);
});

test('buildMarkdownReport generates clean markdown output with Gemini, Lens, and frame annotations', () => {
  const md = buildMarkdownReport({
    videoFilename: 'mystery_clip.mp4',
    frameCount: 4,
    frames: [
      {
        id: 'f1',
        timestamp: 28.0,
        formattedTime: '00:28.0',
        dataUrl: 'data:image/jpeg;base64,abc',
        originalDataUrl: 'data:image/jpeg;base64,abc',
        width: 1146,
        height: 480,
        originalWidth: 1146,
        originalHeight: 480,
        sizeBytes: 23253,
        sharpnessScore: 72.4,
        selected: true,
        isCropped: false,
        source: 'auto',
        label: 'Doomsday Face Reveal',
      },
    ],
    geminiReport: {
      likelyTitle: 'Sintel Open Movie (Blender Foundation)',
      likelyCreatorOrSource: 'Blender Studio',
      confidenceLevel: 'High',
      executiveSummary: 'Animated fantasy short film created by the Blender Institute.',
      visibleTextAndLogos: ['DURIAN OPEN MOVIE PROJECT'],
      spokenQuotesOrLyrics: ['I have been searching for scales'],
      visualClues: {
        peopleOrCharacters: ['Sintel', 'Baby Dragon Scales'],
        locationsOrSettings: ['Snowy mountain peak'],
        mediaOrGameElements: ['3D CGI animation'],
      },
      searchQueriesSuggested: ['Sintel Blender Open Movie'],
      groundedLinks: [
        { title: 'Sintel Official Site', uri: 'https://durian.blender.org', domain: 'durian.blender.org' },
      ],
      analyzedWithVideoAudio: true,
    },
    lensMatches: [],
  });

  assert.ok(md.includes('# FrameTrace Investigation Report'));
  assert.ok(md.includes('Doomsday Face Reveal'));
  assert.ok(md.includes('Sintel Open Movie (Blender Foundation)'));
  assert.ok(md.includes('https://durian.blender.org'));
});

test('createZipArchive builds a valid PKZIP archive containing multiple JPEG entries', () => {
  const fakeJpeg1 = dataUrlToUint8Array('data:image/jpeg;base64,/9j/4AAQSkZJRg==');
  const fakeJpeg2 = dataUrlToUint8Array('data:image/jpeg;base64,/9j/2wCEAAgGBgc=');

  assert.equal(fakeJpeg1[0], 0xff);
  assert.equal(fakeJpeg1[1], 0xd8);
  assert.ok(computeCrc32(fakeJpeg1) > 0);

  const zipBytes = createZipArchive([
    { filename: 'frame_01_00-01-8.jpg', data: fakeJpeg1 },
    { filename: 'frame_02_00-05-4.jpg', data: fakeJpeg2 },
  ]);

  // Verify PK\x03\x04 Local File Header magic bytes at offset 0
  assert.equal(zipBytes[0], 0x50); // 'P'
  assert.equal(zipBytes[1], 0x4b); // 'K'
  assert.equal(zipBytes[2], 0x03);
  assert.equal(zipBytes[3], 0x04);

  // Verify End of Central Directory (PK\x05\x06) at totalSize - 22
  const eocdOffset = zipBytes.length - 22;
  assert.equal(zipBytes[eocdOffset], 0x50);
  assert.equal(zipBytes[eocdOffset + 1], 0x4b);
  assert.equal(zipBytes[eocdOffset + 2], 0x05);
  assert.equal(zipBytes[eocdOffset + 3], 0x06);

  // Verify entry count (2 files) at EOCD + 10
  const view = new DataView(zipBytes.buffer);
  assert.equal(view.getUint16(eocdOffset + 10, true), 2);
});

test('enforceHistoryRetentionPolicy trims to 10 items when keep_last_10 is selected and keeps all for keep_all', () => {
  const mockItems = Array.from({ length: 15 }, (_, i) => ({
    id: `item_${i + 1}`,
    videoFilename: `clip_${i + 1}.mp4`,
    searchedAt: '2026-11-28T01:00:00.000Z',
    frameCount: 4,
    summary: 'Summary',
    likelyTitle: `Title ${i + 1}`,
    topLinks: [],
    geminiReport: null,
    lensMatches: [],
  }));

  const trimmed10 = enforceHistoryRetentionPolicy(mockItems, 'keep_last_10');
  assert.equal(trimmed10.length, 10);
  assert.equal(trimmed10[0].id, 'item_1');
  assert.equal(trimmed10[9].id, 'item_10');

  const keptAll = enforceHistoryRetentionPolicy(mockItems, 'keep_all');
  assert.equal(keptAll.length, 15);
});

test('buildSessionExportJson serializes full session state including reports, matches, and frame metadata', () => {
  const jsonStr = buildSessionExportJson({
    videoFilename: 'sintel_archive_reel.mp4',
    videoSizeBytes: 6400000,
    videoDurationSeconds: 24,
    frames: [
      {
        id: 'f1',
        timestamp: 1.8,
        formattedTime: '00:01.8',
        dataUrl: 'data:image/jpeg;base64,abc',
        originalDataUrl: 'data:image/jpeg;base64,abc',
        width: 1280,
        height: 720,
        originalWidth: 1920,
        originalHeight: 1080,
        sizeBytes: 58900,
        sharpnessScore: 21.5,
        selected: true,
        isCropped: false,
        source: 'sample',
      },
    ],
    geminiReport: null,
    lensMatches: [],
    history: [],
    retentionPolicy: 'keep_last_10',
    exportedAt: '2026-11-28T01:55:00.000Z',
  });

  const parsed = JSON.parse(jsonStr);
  assert.equal(parsed.schemaVersion, '1.0.0');
  assert.equal(parsed.application, 'FrameTrace');
  assert.equal(parsed.retentionPolicy, 'keep_last_10');
  assert.equal(parsed.activeSession.videoFilename, 'sintel_archive_reel.mp4');
  assert.equal(parsed.activeSession.selectedFrameCount, 1);
  assert.equal(parsed.activeSession.framesMetadata[0].originalWidth, 1920);
});

test('filterKeyframes filters keyframes accurately for all, selected, and labeled filter modes', () => {
  const sampleFrames = [
    {
      id: 'f1',
      timestamp: 28.0,
      formattedTime: '00:28.0',
      dataUrl: 'data:image/jpeg;base64,abc',
      originalDataUrl: 'data:image/jpeg;base64,abc',
      width: 1146,
      height: 480,
      originalWidth: 1146,
      originalHeight: 480,
      sizeBytes: 24500,
      sharpnessScore: 71.2,
      selected: true,
      isCropped: false,
      source: 'auto' as const,
      label: 'Doomsday Face Reveal',
    },
    {
      id: 'f2',
      timestamp: 60.4,
      formattedTime: '01:00.4',
      dataUrl: 'data:image/jpeg;base64,def',
      originalDataUrl: 'data:image/jpeg;base64,def',
      width: 1146,
      height: 480,
      originalWidth: 1146,
      originalHeight: 480,
      sizeBytes: 26100,
      sharpnessScore: 84.5,
      selected: false,
      isCropped: false,
      source: 'auto' as const,
      label: '',
    },
    {
      id: 'f3',
      timestamp: 94.3,
      formattedTime: '01:34.3',
      dataUrl: 'data:image/jpeg;base64,ghi',
      originalDataUrl: 'data:image/jpeg;base64,ghi',
      width: 1146,
      height: 480,
      originalWidth: 1146,
      originalHeight: 480,
      sizeBytes: 28900,
      sharpnessScore: 91.0,
      selected: true,
      isCropped: false,
      source: 'manual' as const,
    },
  ];

  assert.equal(filterKeyframes(sampleFrames, 'all').length, 3);
  assert.equal(filterKeyframes(sampleFrames, 'selected').length, 2);
  assert.equal(filterKeyframes(sampleFrames, 'labeled').length, 1);
  assert.equal(filterKeyframes(sampleFrames, 'labeled')[0].id, 'f1');
});

test('buildSingleFrameMarkdown formats individual keyframe metadata and annotation label into Markdown', () => {
  const md = buildSingleFrameMarkdown({
    frame: {
      id: 'f1',
      timestamp: 28.0,
      formattedTime: '00:28.0',
      dataUrl: 'data:image/jpeg;base64,abc',
      originalDataUrl: 'data:image/jpeg;base64,abc',
      width: 1146,
      height: 480,
      originalWidth: 1146,
      originalHeight: 480,
      sizeBytes: 24576,
      sharpnessScore: 71.2,
      selected: true,
      isCropped: false,
      source: 'auto',
      label: 'Doomsday Face Reveal',
    },
    frameNumber: 1,
    videoFilename: 'marvel_doomsday_trailer.mp4',
  });

  assert.ok(md.includes('### Keyframe #1 — Doomsday Face Reveal (TC 00:28.0)'));
  assert.ok(md.includes('**Label / Annotation:** Doomsday Face Reveal'));
  assert.ok(md.includes('**Dimensions:** 1146 × 480 px'));
  assert.ok(md.includes('**File Size:** 24.0 KB'));
  assert.ok(md.includes('**Source Video:** `marvel_doomsday_trailer.mp4`'));
});

test('classifyMatchVariant and computeDeepSearchTimestamps support Reverse Video Search: DeepSearch mode', () => {
  assert.equal(
    classifyMatchVariant(6, 6, 'Avengers: Doomsday — Official Trailer', 'https://youtube.com/watch?v=1'),
    'Complete Match'
  );
  assert.equal(
    classifyMatchVariant(2, 6, 'Avengers: Doomsday Cast & Stills', 'https://marvel.com/movies/doomsday'),
    'Partial Match'
  );
  assert.equal(
    classifyMatchVariant(4, 6, 'Avengers Doomsday Trailer Breakdown & Easter Eggs', 'https://reddit.com/r/marvel'),
    'Edited / Remixed Version'
  );

  const deepTimestamps = computeDeepSearchTimestamps(100, 6);
  assert.equal(deepTimestamps.length, 6);
  assert.equal(deepTimestamps[0], 1);
  assert.equal(deepTimestamps[5], 99);
});

test('computeVisualSimilarityHeatmap identifies high-similarity segments around online matched timestamps', () => {
  const segments = computeVisualSimilarityHeatmap({
    videoDuration: 150,
    binCount: 30,
    frames: [
      {
        id: 'f1',
        timestamp: 28.0,
        formattedTime: '00:28.0',
        dataUrl: 'data:image/jpeg;base64,abc',
        originalDataUrl: 'data:image/jpeg;base64,abc',
        width: 1146,
        height: 480,
        originalWidth: 1146,
        originalHeight: 480,
        sizeBytes: 24500,
        sharpnessScore: 71.2,
        selected: true,
        isCropped: false,
        source: 'auto',
      },
    ],
    lensMatches: [
      {
        url: 'https://www.youtube.com/watch?v=Wb8Tq_HD4E8',
        normalizedUrl: 'youtube.com/watch?v=Wb8Tq_HD4E8',
        title: 'Avengers: Doomsday — Official Trailer',
        domain: 'youtube.com',
        platform: 'YouTube',
        thumbnail: '',
        hits: 6,
        totalFrames: 6,
        matchedTimestamps: ['00:28.0'],
        matchedFrameIds: ['f1'],
        bestPosition: 1,
        similarityScore: 99,
      },
    ],
  });

  assert.equal(segments.length, 30);
  // Bin covering ~28s (bin index 5 covers 25s..30s) should have peak similarity
  const hotspotBin = segments.find((s) => s.startTime <= 28 && s.endTime >= 28);
  const distantBin = segments.find((s) => s.startTime >= 135);
  assert.ok(hotspotBin);
  assert.ok(distantBin);
  assert.ok(
    hotspotBin.similarityScore > distantBin.similarityScore,
    `Hotspot similarity (${hotspotBin.similarityScore}) should exceed distant bin (${distantBin.similarityScore})`
  );
  assert.ok(hotspotBin.topMatchedSources.includes('youtube.com'));
});

test('encodeShareableTracePayload, decodeShareableTracePayload, and buildShareableTraceUrl round-trip read-only forensic traces', () => {
  const params = {
    videoFilename: 'marvel_doomsday_trailer.mp4',
    videoDuration: 150.92,
    searchMode: 'deepsearch' as const,
    sharedAt: '2026-11-28T05:45:00.000Z',
    frames: [
      {
        id: 'f1',
        timestamp: 28.0,
        formattedTime: '00:28.0',
        dataUrl: 'data:image/jpeg;base64,abc',
        originalDataUrl: 'data:image/jpeg;base64,abc',
        width: 1146,
        height: 480,
        originalWidth: 1146,
        originalHeight: 480,
        sizeBytes: 24500,
        sharpnessScore: 71.2,
        selected: true,
        isCropped: false,
        source: 'auto' as const,
        label: 'Doomsday Face Reveal',
      },
    ],
    geminiReport: {
      likelyTitle: 'Avengers: Doomsday — Official Theatrical Trailer',
      likelyCreatorOrSource: 'Marvel Studios',
      confidenceLevel: 'High' as const,
      executiveSummary: 'Forensic match summary.',
      visibleTextAndLogos: ['MARVEL STUDIOS'],
      spokenQuotesOrLyrics: ['Every timeline leads to the same throne.'],
      visualClues: {
        peopleOrCharacters: ['Doctor Doom'],
        locationsOrSettings: ['Citadel'],
        mediaOrGameElements: ['2.39:1 master'],
      },
      searchQueriesSuggested: ['Avengers Doomsday trailer'],
      groundedLinks: [],
      analyzedWithVideoAudio: true,
    },
    lensMatches: [],
  };

  const token = encodeShareableTracePayload(params);
  assert.ok(token.length > 20);

  const decoded = decodeShareableTracePayload(token);
  assert.ok(decoded);
  assert.equal(decoded.readOnly, true);
  assert.equal(decoded.videoFilename, 'marvel_doomsday_trailer.mp4');
  assert.equal(decoded.searchMode, 'deepsearch');
  assert.equal(decoded.framesSummary[0].label, 'Doomsday Face Reveal');
  assert.equal(decoded.geminiReport?.likelyTitle, 'Avengers: Doomsday — Official Theatrical Trailer');

  const fullUrl = buildShareableTraceUrl('https://frametrace.example.com/', params);
  assert.ok(fullUrl.includes('trace='));
  assert.ok(fullUrl.includes('readonly=1'));
});

test('generatePatternFrameLabels renames multiple selected keyframes using trailing numbers or placeholders', () => {
  const frames = [
    {
      id: 'f1',
      timestamp: 28.0,
      formattedTime: '00:28.0',
      dataUrl: 'data:image/jpeg;base64,abc',
      originalDataUrl: 'data:image/jpeg;base64,abc',
      width: 1146,
      height: 480,
      originalWidth: 1146,
      originalHeight: 480,
      sizeBytes: 24500,
      sharpnessScore: 71.2,
      selected: true,
      isCropped: false,
      source: 'auto' as const,
    },
    {
      id: 'f2',
      timestamp: 48.0,
      formattedTime: '00:48.0',
      dataUrl: 'data:image/jpeg;base64,def',
      originalDataUrl: 'data:image/jpeg;base64,def',
      width: 1146,
      height: 480,
      originalWidth: 1146,
      originalHeight: 480,
      sizeBytes: 25100,
      sharpnessScore: 75.4,
      selected: false,
      isCropped: false,
      source: 'auto' as const,
    },
    {
      id: 'f3',
      timestamp: 65.0,
      formattedTime: '01:05.0',
      dataUrl: 'data:image/jpeg;base64,ghi',
      originalDataUrl: 'data:image/jpeg;base64,ghi',
      width: 1146,
      height: 480,
      originalWidth: 1146,
      originalHeight: 480,
      sizeBytes: 26300,
      sharpnessScore: 80.1,
      selected: true,
      isCropped: false,
      source: 'auto' as const,
    },
  ];

  const selectedMap = generatePatternFrameLabels({
    frames,
    pattern: 'Doomsday_Frame_001',
    targetScope: 'selected',
  });
  assert.equal(Object.keys(selectedMap).length, 2);
  assert.equal(selectedMap.f1, 'Doomsday_Frame_001');
  assert.equal(selectedMap.f3, 'Doomsday_Frame_002');
  assert.equal(selectedMap.f2, undefined);

  const allMap = generatePatternFrameLabels({
    frames,
    pattern: 'Keyframe_{###}_{tc}',
    targetScope: 'all',
  });
  assert.equal(Object.keys(allMap).length, 3);
  assert.equal(allMap.f1, 'Keyframe_001_00-28-0');
  assert.equal(allMap.f2, 'Keyframe_002_00-48-0');
  assert.equal(allMap.f3, 'Keyframe_003_01-05-0');
});

test('buildMarkdownReport includes bookmarked video timestamps in the final Forensic Report', () => {
  const md = buildMarkdownReport({
    videoFilename: 'marvel_doomsday_trailer.mp4',
    frameCount: 4,
    geminiReport: null,
    lensMatches: [],
    bookmarks: [
      {
        id: 'bm1',
        timestamp: 28.0,
        formattedTime: '00:28.0',
        label: 'Doctor Doom Citadel Reveal',
        createdAt: '2026-11-28T05:00:00.000Z',
      },
      {
        id: 'bm2',
        timestamp: 105.0,
        formattedTime: '01:45.0',
        label: 'X-Mansion Incursion Sequence',
        createdAt: '2026-11-28T05:01:00.000Z',
      },
    ],
  });

  assert.ok(md.includes('### Bookmarked Video Timestamps'));
  assert.ok(md.includes('Bookmark #1 (TC 00:28.0)'));
  assert.ok(md.includes('Doctor Doom Citadel Reveal'));
  assert.ok(md.includes('Bookmark #2 (TC 01:45.0)'));
});

test('getOriginalFrameDownloadPayload returns originalDataUrl and originalWidth x originalHeight for Download Frame', () => {
  const payload = getOriginalFrameDownloadPayload({
    videoFilename: 'marvel_doomsday_trailer.mp4',
    frame: {
      id: 'f1',
      timestamp: 28.0,
      formattedTime: '00:28.0',
      dataUrl: 'data:image/jpeg;base64,cropped_or_compressed',
      originalDataUrl: 'data:image/jpeg;base64,original_full_res',
      width: 640,
      height: 360,
      originalWidth: 1920,
      originalHeight: 1080,
      sizeBytes: 24500,
      sharpnessScore: 71.2,
      selected: true,
      isCropped: true,
      source: 'auto',
      label: 'Doomsday Face Reveal',
    },
  });

  assert.equal(payload.dataUrl, 'data:image/jpeg;base64,original_full_res');
  assert.equal(payload.width, 1920);
  assert.equal(payload.height, 1080);
  assert.equal(
    payload.filename,
    'marvel_doomsday_trailer_Doomsday_Face_Reveal_00-28-0_1920x1080.jpg'
  );
});

test('resolveBookmarkTooltipPreview resolves frame label and thumbnail preview for scrubber bookmark hover tooltips', () => {
  const frames = [
    {
      id: 'f1',
      timestamp: 48.0,
      formattedTime: '00:48.0',
      dataUrl: 'data:image/jpeg;base64,frame48_thumb',
      originalDataUrl: 'data:image/jpeg;base64,frame48_orig',
      width: 1146,
      height: 480,
      originalWidth: 1146,
      originalHeight: 480,
      sizeBytes: 24500,
      sharpnessScore: 71.2,
      selected: true,
      isCropped: false,
      source: 'auto' as const,
      label: 'Doomsday_Frame_002',
    },
  ];

  const preview = resolveBookmarkTooltipPreview({
    bookmark: {
      id: 'bm_1',
      timestamp: 48.0,
      formattedTime: '00:48.0',
      label: 'Doctor Doom Mask Reveal',
      thumbnailDataUrl: '/sample/frames/doomsday_5.jpg',
      createdAt: '2026-11-28T05:00:00.000Z',
    },
    frames,
  });

  // Should reflect the nearby frame's custom label and thumbnail dataUrl
  assert.equal(preview.frameLabel, 'Doomsday_Frame_002');
  assert.equal(preview.thumbnailUrl, 'data:image/jpeg;base64,frame48_thumb');
  assert.equal(preview.dimensionsLabel, '1146×480 px');
});

test('sortKeyframes sorts keyframes by timestamp ascending/descending and by label alphabetically', () => {
  const frames = [
    {
      id: 'f_mid',
      timestamp: 65.0,
      formattedTime: '01:05.0',
      dataUrl: 'data:image/jpeg;base64,mid',
      originalDataUrl: 'data:image/jpeg;base64,mid',
      width: 1146,
      height: 480,
      originalWidth: 1146,
      originalHeight: 480,
      sizeBytes: 24000,
      sharpnessScore: 70,
      selected: true,
      isCropped: false,
      source: 'auto' as const,
      label: 'X-Mansion Courtyard',
    },
    {
      id: 'f_early',
      timestamp: 28.0,
      formattedTime: '00:28.0',
      dataUrl: 'data:image/jpeg;base64,early',
      originalDataUrl: 'data:image/jpeg;base64,early',
      width: 1146,
      height: 480,
      originalWidth: 1146,
      originalHeight: 480,
      sizeBytes: 24000,
      sharpnessScore: 75,
      selected: true,
      isCropped: false,
      source: 'auto' as const,
      label: '',
    },
    {
      id: 'f_late',
      timestamp: 138.0,
      formattedTime: '02:18.0',
      dataUrl: 'data:image/jpeg;base64,late',
      originalDataUrl: 'data:image/jpeg;base64,late',
      width: 1146,
      height: 480,
      originalWidth: 1146,
      originalHeight: 480,
      sizeBytes: 24000,
      sharpnessScore: 80,
      selected: true,
      isCropped: false,
      source: 'auto' as const,
      label: 'Avengers Title Slate',
    },
  ];

  const asc = sortKeyframes(frames, 'timestamp_asc');
  assert.deepEqual(
    asc.map((f) => f.id),
    ['f_early', 'f_mid', 'f_late']
  );

  const desc = sortKeyframes(frames, 'timestamp_desc');
  assert.deepEqual(
    desc.map((f) => f.id),
    ['f_late', 'f_mid', 'f_early']
  );

  const alpha = sortKeyframes(frames, 'label_asc');
  assert.deepEqual(
    alpha.map((f) => f.id),
    ['f_late', 'f_mid', 'f_early']
  );
});

test('suggestFrameAutoLabels uses Gemini visibleTextAndLogos and scene descriptions to suggest frame labels', () => {
  const frames = [
    {
      id: 'f1',
      timestamp: 28.0,
      formattedTime: '00:28.0',
      dataUrl: 'data:image/jpeg;base64,1',
      originalDataUrl: 'data:image/jpeg;base64,1',
      width: 1146,
      height: 480,
      originalWidth: 1146,
      originalHeight: 480,
      sizeBytes: 24000,
      sharpnessScore: 71,
      selected: true,
      isCropped: false,
      source: 'auto' as const,
    },
    {
      id: 'f2',
      timestamp: 86.0,
      formattedTime: '01:26.0',
      dataUrl: 'data:image/jpeg;base64,2',
      originalDataUrl: 'data:image/jpeg;base64,2',
      width: 1146,
      height: 480,
      originalWidth: 1146,
      originalHeight: 480,
      sizeBytes: 24000,
      sharpnessScore: 74,
      selected: true,
      isCropped: false,
      source: 'auto' as const,
    },
    {
      id: 'f3',
      timestamp: 138.0,
      formattedTime: '02:18.0',
      dataUrl: 'data:image/jpeg;base64,3',
      originalDataUrl: 'data:image/jpeg;base64,3',
      width: 1146,
      height: 480,
      originalWidth: 1146,
      originalHeight: 480,
      sizeBytes: 24000,
      sharpnessScore: 79,
      selected: true,
      isCropped: false,
      source: 'auto' as const,
    },
  ];

  const report = {
    likelyTitle: 'Avengers: Doomsday — Official Theatrical Trailer',
    likelyCreatorOrSource: 'Marvel Studios',
    confidenceLevel: 'High' as const,
    executiveSummary: 'Trailer breakdown.',
    visibleTextAndLogos: [
      'MARVEL STUDIOS · AVENGERS: DOOMSDAY',
      'DECEMBER 2026',
    ],
    spokenQuotesOrLyrics: ['Every timeline leads to the same throne.'],
    visualClues: {
      peopleOrCharacters: ['Victor von Doom / Doctor Doom', 'Thor Odinson'],
      locationsOrSettings: ['Citadel throne room', 'X-Mansion estate courtyard'],
      mediaOrGameElements: ['2.39:1 Cinemascope live-action theatrical master'],
    },
    searchQueriesSuggested: ['Avengers Doomsday trailer'],
    groundedLinks: [],
    analyzedWithVideoAudio: true,
  };

  const suggestions = suggestFrameAutoLabels({ frames, geminiReport: report });
  assert.equal(suggestions.length, 3);
  assert.ok(suggestions[0].suggestedLabel.includes('Doctor Doom'));
  assert.ok(suggestions[0].matchedTextOrLogo.includes('MARVEL STUDIOS'));
  assert.ok(suggestions[2].suggestedLabel.includes('Title Card:'));
  assert.ok(suggestions[2].candidateLabels.includes('DECEMBER 2026'));

  // Also verify computeDeepSearchSegmentCandidates covers 1% to 99% timeline
  const deepSegs = computeDeepSearchSegmentCandidates(100, 6, 5);
  assert.equal(deepSegs.length, 6);
  assert.equal(deepSegs[0][0], 1);
  assert.equal(deepSegs[5][4], 99);
});

test('findNearestKeyframeForScrubber snaps playhead to nearest extracted keyframe timestamp', () => {
  const frames = [
    {
      id: 'kf_1',
      timestamp: 28.0,
      formattedTime: '00:28.0',
      dataUrl: 'data:image/jpeg;base64,1',
      originalDataUrl: 'data:image/jpeg;base64,1',
      width: 1146,
      height: 480,
      originalWidth: 1146,
      originalHeight: 480,
      sizeBytes: 24000,
      sharpnessScore: 72,
      selected: true,
      isCropped: false,
      source: 'auto' as const,
      label: 'Doom Reveal',
    },
    {
      id: 'kf_2',
      timestamp: 65.0,
      formattedTime: '01:05.0',
      dataUrl: 'data:image/jpeg;base64,2',
      originalDataUrl: 'data:image/jpeg;base64,2',
      width: 800,
      height: 450,
      originalWidth: 1146,
      originalHeight: 480,
      sizeBytes: 19000,
      sharpnessScore: 76,
      selected: true,
      isCropped: true,
      source: 'auto' as const,
      label: 'X-Mansion Courtyard',
    },
    {
      id: 'kf_3',
      timestamp: 110.0,
      formattedTime: '01:50.0',
      dataUrl: 'data:image/jpeg;base64,3',
      originalDataUrl: 'data:image/jpeg;base64,3',
      width: 1146,
      height: 480,
      originalWidth: 1146,
      originalHeight: 480,
      sizeBytes: 25000,
      sharpnessScore: 81,
      selected: true,
      isCropped: false,
      source: 'auto' as const,
      label: 'Avengers Title Card',
    },
  ];

  // Dragging to 59.4s should snap to kf_2 at 65.0s
  const snapMid = findNearestKeyframeForScrubber({
    targetTimestamp: 59.4,
    frames,
    snapEnabled: true,
  });
  assert.equal(snapMid.nearestFrame?.id, 'kf_2');
  assert.equal(snapMid.nearestIndex, 1);
  assert.equal(snapMid.snappedTimestamp, 65.0);
  assert.equal(snapMid.didSnap, true);

  // When snapEnabled is false, nearestFrame is still identified for highlighting, but timestamp is unsnapped
  const unsnapped = findNearestKeyframeForScrubber({
    targetTimestamp: 59.4,
    frames,
    snapEnabled: false,
  });
  assert.equal(unsnapped.nearestFrame?.id, 'kf_2');
  assert.equal(unsnapped.snappedTimestamp, 59.4);
  assert.equal(unsnapped.didSnap, false);
});

test('formatSourceMonitorResolutionDisplay dynamically switches between source resolution and extracted frame resolution', () => {
  const loadedVideoMetadata = {
    width: 1920,
    height: 1080,
    frameRate: 24,
    mimeType: 'video/mp4',
  };

  const activeFrame = {
    id: 'kf_cropped',
    timestamp: 48.0,
    formattedTime: '00:48.0',
    dataUrl: 'data:image/jpeg;base64,cropped',
    originalDataUrl: 'data:image/jpeg;base64,orig',
    width: 840,
    height: 360,
    originalWidth: 1920,
    originalHeight: 1080,
    sizeBytes: 18432,
    sharpnessScore: 74.5,
    selected: true,
    isCropped: true,
    source: 'auto' as const,
    label: 'Doctor Doom Close-up',
  };

  const sourceMode = formatSourceMonitorResolutionDisplay({
    mode: 'source',
    loadedVideoMetadata,
    activeFrame,
    activeFrameIndex: 1,
    showDevTelemetry: false,
  });
  assert.equal(sourceMode.mode, 'source');
  assert.equal(sourceMode.resolutionText, '1920×1080 px');
  assert.ok(sourceMode.detailText.includes('Source: 1920×1080 px · 24 fps'));

  const frameMode = formatSourceMonitorResolutionDisplay({
    mode: 'frame',
    loadedVideoMetadata,
    activeFrame,
    activeFrameIndex: 1,
    showDevTelemetry: false,
  });
  assert.equal(frameMode.mode, 'frame');
  assert.equal(frameMode.resolutionText, '840×360 px');
  assert.ok(frameMode.detailText.includes('Frame #2 (TC 00:48.0) · 840×360 px'));
  assert.ok(frameMode.detailText.includes('Cropped from 1920×1080 px'));
});

test('computeAspectRatioCropRect calculates center-aligned normalized crop rects for 16:9, 4:3, 9:16, 1:1, and original', () => {
  // 1146x480 (~2.39:1 Cinemascope) cropped to 16:9
  const crop16x9 = computeAspectRatioCropRect({
    sourceWidth: 1146,
    sourceHeight: 480,
    aspectRatio: '16:9',
  });
  assert.equal(crop16x9.targetHeight, 480);
  assert.equal(crop16x9.targetWidth, Math.round(480 * (16 / 9))); // 853
  assert.equal(crop16x9.rect.y, 0);
  assert.equal(crop16x9.rect.height, 1);
  assert.ok(crop16x9.rect.x > 0.1 && crop16x9.rect.x < 0.15);

  // 1146x480 cropped to 4:3
  const crop4x3 = computeAspectRatioCropRect({
    sourceWidth: 1146,
    sourceHeight: 480,
    aspectRatio: '4:3',
  });
  assert.equal(crop4x3.targetHeight, 480);
  assert.equal(crop4x3.targetWidth, 640);

  // 1146x480 cropped to 9:16 (Vertical)
  const crop9x16 = computeAspectRatioCropRect({
    sourceWidth: 1146,
    sourceHeight: 480,
    aspectRatio: '9:16',
  });
  assert.equal(crop9x16.targetHeight, 480);
  assert.equal(crop9x16.targetWidth, 270);

  // 1146x480 restored to Original
  const cropOrig = computeAspectRatioCropRect({
    sourceWidth: 1146,
    sourceHeight: 480,
    aspectRatio: 'original',
  });
  assert.equal(cropOrig.isFullFrame, true);
  assert.deepEqual(cropOrig.rect, { x: 0, y: 0, width: 1, height: 1 });
  assert.equal(cropOrig.targetWidth, 1146);
  assert.equal(cropOrig.targetHeight, 480);
});

test('computeFrameSimilarityScore and filterKeyframes below_threshold identify low-similarity anomaly frames', () => {
  const lensMatches = [
    {
      url: 'https://www.youtube.com/watch?v=Wb8Tq_HD4E8',
      normalizedUrl: 'youtube.com/watch?v=Wb8Tq_HD4E8',
      title: 'Marvel Studios Avengers: Doomsday Official Trailer',
      domain: 'youtube.com',
      platform: 'YouTube' as const,
      thumbnail: '',
      hits: 2,
      totalFrames: 3,
      matchedTimestamps: ['00:28.0', '00:48.0'],
      matchedFrameIds: [],
      bestPosition: 1,
      matchClassification: 'Complete Match' as const,
      similarityScore: 98,
    },
    {
      url: 'https://archive.org/details/avengers-doomsday',
      normalizedUrl: 'archive.org/details/avengers-doomsday',
      title: 'Avengers: Doomsday Archive Master',
      domain: 'archive.org',
      platform: 'News & Web' as const,
      thumbnail: '',
      hits: 1,
      totalFrames: 3,
      matchedTimestamps: ['00:28.0'],
      matchedFrameIds: [],
      bestPosition: 1,
      matchClassification: 'Complete Match' as const,
      similarityScore: 96,
    },
  ];

  const frames = [
    {
      id: 'f_high',
      timestamp: 28.0,
      formattedTime: '00:28.0',
      dataUrl: 'data:image/jpeg;base64,1',
      originalDataUrl: 'data:image/jpeg;base64,1',
      width: 1146,
      height: 480,
      originalWidth: 1146,
      originalHeight: 480,
      sizeBytes: 24000,
      sharpnessScore: 76,
      selected: true,
      isCropped: false,
      source: 'auto' as const,
    },
    {
      id: 'f_mid',
      timestamp: 48.0,
      formattedTime: '00:48.0',
      dataUrl: 'data:image/jpeg;base64,2',
      originalDataUrl: 'data:image/jpeg;base64,2',
      width: 1146,
      height: 480,
      originalWidth: 1146,
      originalHeight: 480,
      sizeBytes: 24000,
      sharpnessScore: 70,
      selected: true,
      isCropped: true,
      source: 'auto' as const,
    },
    {
      id: 'f_anomaly',
      timestamp: 140.0,
      formattedTime: '02:20.0',
      dataUrl: 'data:image/jpeg;base64,3',
      originalDataUrl: 'data:image/jpeg;base64,3',
      width: 1146,
      height: 480,
      originalWidth: 1146,
      originalHeight: 480,
      sizeBytes: 21000,
      sharpnessScore: 68,
      selected: true,
      isCropped: false,
      source: 'manual' as const,
    },
  ];

  const highScore = computeFrameSimilarityScore({ frame: frames[0], lensMatches });
  const midScore = computeFrameSimilarityScore({ frame: frames[1], lensMatches });
  const anomalyScore = computeFrameSimilarityScore({ frame: frames[2], lensMatches });

  assert.ok(highScore.similarityScore >= 90);
  assert.equal(highScore.isPrimaryMatchHit, true);
  assert.ok(midScore.similarityScore < highScore.similarityScore);
  assert.ok(anomalyScore.similarityScore < 70);
  assert.equal(anomalyScore.isPrimaryMatchHit, false);

  const below85 = filterKeyframes(frames, 'below_threshold', {
    similarityThreshold: 85,
    lensMatches,
  });
  assert.deepEqual(
    below85.map((f) => f.id),
    ['f_mid', 'f_anomaly']
  );

  const below70 = filterKeyframes(frames, 'below_threshold', {
    similarityThreshold: 70,
    lensMatches,
  });
  assert.deepEqual(
    below70.map((f) => f.id),
    ['f_anomaly']
  );
});

test('computeMagnifierLensTransform clamps cursor coordinates and computes 2.5x zoom lens positioning', () => {
  const center = computeMagnifierLensTransform({
    normX: 0.5,
    normY: 0.5,
    viewportWidth: 640,
    viewportHeight: 360,
    lensSize: 176,
    zoomFactor: 2.5,
  });
  assert.equal(center.bgPosXPercent, 50);
  assert.equal(center.bgPosYPercent, 50);
  assert.equal(center.bgSizePercent, 250);
  assert.equal(center.lensLeftPx, 320 - 88);
  assert.equal(center.lensTopPx, 180 - 88);

  // Near top-left corner should stay clamped within 8px padding inside the viewport
  const corner = computeMagnifierLensTransform({
    normX: 0.01,
    normY: 0.01,
    viewportWidth: 640,
    viewportHeight: 360,
    lensSize: 176,
    zoomFactor: 2.5,
  });
  assert.equal(corner.lensLeftPx, 8);
  assert.equal(corner.lensTopPx, 8);
});

test('normalizeVideoTrimRange, computeTrimmedSegmentCandidates, filterAndClipFramesForTrimRange, and sliceVideoBase64ForTrimRange clip video analysis input', () => {
  const norm = normalizeVideoTrimRange({
    enabled: true,
    startTime: 25.0,
    endTime: 90.0,
    duration: 150.0,
  });
  assert.equal(norm.enabled, true);
  assert.equal(norm.startTime, 25);
  assert.equal(norm.endTime, 90);
  assert.equal(norm.clipDuration, 65);
  assert.equal(norm.formattedStart, '00:25.0');
  assert.equal(norm.formattedEnd, '01:30.0');
  assert.equal(norm.isSubClip, true);

  const candidates = computeTrimmedSegmentCandidates({
    startTime: 25.0,
    endTime: 85.0,
    durationSeconds: 150.0,
    segmentCount: 3,
    samplesPerSegment: 4,
  });
  assert.equal(candidates.length, 3);
  for (const seg of candidates) {
    for (const ts of seg) {
      assert.ok(ts >= 25.0 && ts <= 85.0, `Expected ${ts} within [25, 85]`);
    }
  }

  const frames = [
    {
      id: 'f1',
      timestamp: 28.0,
      formattedTime: '00:28.0',
      dataUrl: 'data:image/jpeg;base64,1',
      originalDataUrl: 'data:image/jpeg;base64,1',
      width: 1146,
      height: 480,
      originalWidth: 1146,
      originalHeight: 480,
      sizeBytes: 24000,
      sharpnessScore: 72,
      selected: true,
      isCropped: false,
      source: 'auto' as const,
    },
    {
      id: 'f2',
      timestamp: 65.0,
      formattedTime: '01:05.0',
      dataUrl: 'data:image/jpeg;base64,2',
      originalDataUrl: 'data:image/jpeg;base64,2',
      width: 1146,
      height: 480,
      originalWidth: 1146,
      originalHeight: 480,
      sizeBytes: 24000,
      sharpnessScore: 76,
      selected: true,
      isCropped: false,
      source: 'auto' as const,
    },
    {
      id: 'f3',
      timestamp: 138.0,
      formattedTime: '02:18.0',
      dataUrl: 'data:image/jpeg;base64,3',
      originalDataUrl: 'data:image/jpeg;base64,3',
      width: 1146,
      height: 480,
      originalWidth: 1146,
      originalHeight: 480,
      sizeBytes: 24000,
      sharpnessScore: 81,
      selected: true,
      isCropped: false,
      source: 'auto' as const,
    },
  ];

  const clipped = filterAndClipFramesForTrimRange({
    frames,
    trimRange: { enabled: true, startTime: 20, endTime: 80 },
    duration: 150,
  });
  assert.deepEqual(
    clipped.clippedFrames.map((f) => f.id),
    ['f1', 'f2']
  );
  assert.equal(clipped.excludedCount, 1);

  // Also test base64 stream clipping
  const fakePayload = 'data:video/mp4;base64,' + 'QUJD'.repeat(400);
  const sliced = sliceVideoBase64ForTrimRange({
    videoBase64: fakePayload,
    startTime: 30,
    endTime: 60,
    totalDuration: 150,
  });
  assert.ok(sliced.clippedBase64.startsWith('data:video/mp4;base64,'));
  assert.ok(sliced.clippedBytesEstimate < sliced.originalBytesEstimate);
});

test('computePixelDiffBuffer supports pixel-level subtraction and blending modes for Diff View', () => {
  // 2x1 image (2 pixels): pixel 0 is identical (100,100,100), pixel 1 differs (100,100,100 vs 180,60,100)
  const refRgba = new Uint8ClampedArray([100, 100, 100, 255, 100, 100, 100, 255]);
  const targetRgba = new Uint8ClampedArray([100, 100, 100, 255, 180, 60, 100, 255]);

  const subDiff = computePixelDiffBuffer({
    refRgba,
    targetRgba,
    width: 2,
    height: 1,
    blendMode: 'subtraction',
    threshold: 25,
    gain: 2,
  });

  // Pixel 0 delta is 0 -> (0, 0, 0, 255)
  assert.equal(subDiff.outputRgba[0], 0);
  assert.equal(subDiff.outputRgba[1], 0);
  assert.equal(subDiff.outputRgba[2], 0);
  // Pixel 1 delta is (|180-100|*2=160, |60-100|*2=80, |100-100|*2=0)
  assert.equal(subDiff.outputRgba[4], 160);
  assert.equal(subDiff.outputRgba[5], 80);
  assert.equal(subDiff.outputRgba[6], 0);
  assert.equal(subDiff.changedPixelsCount, 1);
  assert.equal(subDiff.changedPixelsPercent, 50);

  const exclDiff = computePixelDiffBuffer({
    refRgba,
    targetRgba,
    width: 2,
    height: 1,
    blendMode: 'exclusion',
    threshold: 25,
  });
  assert.equal(exclDiff.blendMode, 'exclusion');
  assert.ok(exclDiff.outputRgba[4] > 0);

  const onionDiff = computePixelDiffBuffer({
    refRgba,
    targetRgba,
    width: 2,
    height: 1,
    blendMode: 'onion_skin',
    threshold: 25,
  });
  assert.equal(onionDiff.outputRgba[0], 100);
  assert.ok(onionDiff.outputRgba[4] > 140);
});

test('computeFilmstripSelectionAnimation computes scale and border-glow states for selected and deselected keyframes', () => {
  const selectedAnim = computeFilmstripSelectionAnimation({ selected: true });
  const deselectedAnim = computeFilmstripSelectionAnimation({ selected: false });
  const playheadAnim = computeFilmstripSelectionAnimation({
    selected: true,
    isHighlightedByScrubber: true,
  });

  assert.equal(selectedAnim.scale, 1);
  assert.ok(selectedAnim.boxShadow.includes('217, 119, 87'));
  assert.equal(selectedAnim.opacity, 1);

  assert.ok(deselectedAnim.scale < selectedAnim.scale);
  assert.ok(deselectedAnim.opacity < selectedAnim.opacity);

  assert.ok(playheadAnim.scale > selectedAnim.scale);
  assert.equal(playheadAnim.borderColor, '#D97757');
});

test('formatImageAspectRatioLabel and buildStandaloneImageForensicMarkdown format standalone reverse image search dossiers', () => {
  assert.equal(formatImageAspectRatioLabel(1920, 1080), '16:9');
  assert.equal(formatImageAspectRatioLabel(1146, 480), '2.39:1');
  assert.equal(formatImageAspectRatioLabel(1000, 1000), '1:1');

  const md = buildStandaloneImageForensicMarkdown({
    imageFilename: 'doomsday_citadel_still.jpg',
    width: 1146,
    height: 480,
    sizeBytes: 24500,
    sharpnessScore: 78.4,
    isCropped: true,
    geminiReport: {
      likelyTitle: 'Avengers: Doomsday — Doctor Doom Still',
      likelyCreatorOrSource: 'Marvel Studios',
      confidenceLevel: 'High',
      executiveSummary: 'Theatrical production still showing Victor von Doom.',
      visibleTextAndLogos: ['MARVEL STUDIOS'],
      spokenQuotesOrLyrics: [],
      visualClues: {
        peopleOrCharacters: ['Doctor Doom'],
        locationsOrSettings: ['Citadel'],
        mediaOrGameElements: ['2.39:1 Still'],
      },
      searchQueriesSuggested: ['Doctor Doom Marvel still'],
      groundedLinks: [
        {
          title: 'Marvel Studios Official Page',
          uri: 'https://www.marvel.com/movies/avengers-doomsday',
          domain: 'marvel.com',
        },
      ],
      analyzedWithVideoAudio: false,
    },
    lensMatches: [],
  });

  assert.ok(md.includes('Standalone Reverse Image Search Dossier'));
  assert.ok(md.includes('doomsday_citadel_still.jpg'));
  assert.ok(md.includes('2.39:1'));
  assert.ok(md.includes('ROI Cropped'));
  assert.ok(md.includes('Avengers: Doomsday — Doctor Doom Still'));
});

test('computeExponentialBackoffDelayMs, isGeminiRateLimitResponse, enqueueSearchTask, and computeGeminiQuotaTelemetry manage 429 retries, task queueing, and quota tracking', () => {
  // 1. Exponential backoff delays for up to 3 retries (attempts 0, 1, 2)
  assert.equal(computeExponentialBackoffDelayMs(0, 1500, 12000), 1500);
  assert.equal(computeExponentialBackoffDelayMs(1, 1500, 12000), 3000);
  assert.equal(computeExponentialBackoffDelayMs(2, 1500, 12000), 6000);
  assert.equal(computeExponentialBackoffDelayMs(5, 1500, 12000), 12000);

  // 2. 429 rate-limit response detection
  assert.equal(isGeminiRateLimitResponse(429, {}), true);
  assert.equal(
    isGeminiRateLimitResponse(200, {
      code: 'GEMINI_QUOTA_EXCEEDED',
      error: '429 RESOURCE_EXHAUSTED',
    }),
    true
  );
  assert.equal(isGeminiRateLimitResponse(200, { error: 'Invalid input' }), false);

  // 3. FIFO search task queueing when a search is already running
  const queued = enqueueSearchTask([], {
    id: 'task_1',
    createdAt: '2026-11-28T09:35:00.000Z',
    videoFilename: 'marvel_doomsday_trailer.mp4',
    searchMode: 'deepsearch',
    selectedFramesCount: 6,
    selectedFrames: [],
    enableGeminiEngine: true,
    enableLensEngine: false,
    analyzeFullVideoAudio: true,
    isTrimEnabled: false,
    trimStartTime: 20,
    trimEndTime: 115,
    videoDuration: 150.92,
    autoLabelOnDeepSearch: true,
    status: 'queued',
    retryAttempt: 0,
    maxRetries: 3,
  });
  assert.equal(queued.length, 1);
  assert.equal(queued[0].id, 'task_1');
  assert.equal(queued[0].status, 'queued');

  // 4. Real-time Gemini API quota telemetry calculation
  const nowMs = 1_700_000_060_000;
  const telemetry = computeGeminiQuotaTelemetry({
    recentRequestTimestampsMs: [nowMs - 45_000, nowMs - 20_000, nowMs - 5_000],
    dailyRequestsUsed: 18,
    rpmLimit: 15,
    dailyLimit: 250,
    nowMs,
    activeModel: 'gemini-4-hydrogen',
    rateLimitHits429: 1,
    totalRetriesExecuted: 2,
  });

  assert.equal(telemetry.rpmLimit, 15);
  assert.equal(telemetry.rpmUsed, 3);
  assert.equal(telemetry.rateLimitRemaining, 12);
  assert.equal(telemetry.dailyUsed, 18);
  assert.equal(telemetry.dailyRemaining, 232);
  assert.equal(telemetry.dailyUsagePercent, 7.2);
  assert.equal(telemetry.healthLevel, 'nominal');
  assert.equal(telemetry.windowResetInSeconds, 15);
  assert.equal(telemetry.rateLimitHits429, 1);
  assert.equal(telemetry.totalRetriesExecuted, 2);
});

test('serializeAutoSavedSessionSnapshot and deserializeAutoSavedSessionSnapshot round-trip frames, settings, and bookmarks for localStorage auto-save', () => {
  const sampleFrames = [
    {
      id: 'frame_uncropped',
      timestamp: 28.0,
      formattedTime: '00:28.0',
      dataUrl: 'data:image/jpeg;base64,UNCROPPED_JPEG',
      originalDataUrl: 'data:image/jpeg;base64,UNCROPPED_JPEG',
      width: 1146,
      height: 480,
      originalWidth: 1146,
      originalHeight: 480,
      sizeBytes: 24500,
      sharpnessScore: 81.2,
      selected: true,
      isCropped: false,
      source: 'auto' as const,
      label: 'Citadel Throne Room',
    },
    {
      id: 'frame_cropped',
      timestamp: 48.0,
      formattedTime: '00:48.0',
      dataUrl: 'data:image/jpeg;base64,CROPPED_ROI_JPEG',
      originalDataUrl: 'data:image/jpeg;base64,FULL_ORIGINAL_JPEG',
      width: 640,
      height: 360,
      originalWidth: 1146,
      originalHeight: 480,
      sizeBytes: 14200,
      sharpnessScore: 76.5,
      selected: false,
      isCropped: true,
      source: 'manual' as const,
      label: 'Doom Mask Close-Up',
    },
  ];

  const sampleBookmarks = [
    {
      id: 'bm_1',
      timestamp: 48.0,
      formattedTime: '00:48.0',
      label: 'Doctor Doom Mask Reveal',
      thumbnailDataUrl: '/sample/frames/doomsday_5.jpg',
      createdAt: '2026-11-28T05:00:00.000Z',
    },
  ];

  const serialized = serializeAutoSavedSessionSnapshot({
    videoFilename: 'marvel_doomsday_trailer.mp4',
    videoSizeBytes: 14908571,
    videoDuration: 150.92,
    frames: sampleFrames,
    bookmarks: sampleBookmarks,
    settings: {
      searchMode: 'deepsearch',
      frameCountOption: 6,
      autoLabelOnDeepSearch: true,
      enableGeminiEngine: true,
      enableLensEngine: true,
      analyzeFullVideoAudio: true,
      isHighContrast: true,
      showDevTelemetry: true,
      isCompareMode: false,
      resolutionDisplayMode: 'frame',
      isSnapToNearestKeyframe: true,
      studioWorkstationMode: 'dual',
      retentionPolicy: 'keep_last_10',
      isTrimEnabled: true,
      trimStartTime: 25.0,
      trimEndTime: 110.0,
      currentPlayerTime: 48.0,
    },
    geminiReport: null,
    lensMatches: [],
    savedAt: '2026-11-28T09:50:00.000Z',
  });

  // Verify uncropped frame deduplicated originalDataUrl in JSON string to save localStorage space
  const rawParsed = JSON.parse(serialized);
  assert.equal(rawParsed.frames[0].originalDataUrl, '');
  assert.equal(rawParsed.frames[1].originalDataUrl, 'data:image/jpeg;base64,FULL_ORIGINAL_JPEG');

  // Verify deserialization restores originalDataUrl on uncropped frame and preserves all settings & bookmarks
  const restored = deserializeAutoSavedSessionSnapshot(serialized);
  assert.ok(restored);
  assert.equal(restored.videoFilename, 'marvel_doomsday_trailer.mp4');
  assert.equal(restored.frames.length, 2);
  assert.equal(restored.frames[0].originalDataUrl, 'data:image/jpeg;base64,UNCROPPED_JPEG');
  assert.equal(restored.frames[1].originalDataUrl, 'data:image/jpeg;base64,FULL_ORIGINAL_JPEG');
  assert.equal(restored.frames[1].dataUrl, 'data:image/jpeg;base64,CROPPED_ROI_JPEG');
  assert.equal(restored.bookmarks.length, 1);
  assert.equal(restored.bookmarks[0].label, 'Doctor Doom Mask Reveal');
  assert.equal(restored.settings.isHighContrast, true);
  assert.equal(restored.settings.isTrimEnabled, true);
  assert.equal(restored.settings.trimStartTime, 25.0);
  assert.equal(restored.settings.retentionPolicy, 'keep_last_10');
  assert.equal(deserializeAutoSavedSessionSnapshot('invalid_json'), null);
});

test('synthesizeVisualMatchesFromGeminiReport generates media-specific visual matches across platforms for any searched picture or video', () => {
  const customReport = {
    likelyTitle: 'Interstellar (2014) — Gargantua Black Hole Sequence',
    likelyCreatorOrSource: 'Paramount Pictures / Directed by Christopher Nolan',
    confidenceLevel: 'High' as const,
    executiveSummary: 'Visual keyframes depict the gravitational lensing accretion disk of Gargantua from Interstellar.',
    visibleTextAndLogos: ['PARAMOUNT', 'IMAX 70MM'],
    spokenQuotesOrLyrics: ['Do not go gentle into that good night'],
    visualClues: {
      peopleOrCharacters: ['Joseph Cooper'],
      locationsOrSettings: ['Gargantua Accretion Disk'],
      mediaOrGameElements: ['IMAX 70mm film frame'],
    },
    searchQueriesSuggested: [
      'Interstellar Gargantua black hole official IMAX clip',
      'Christopher Nolan Interstellar black hole VFX breakdown',
    ],
    groundedLinks: [
      {
        title: 'Interstellar — Gargantua Visual Effects Breakdown',
        uri: 'https://www.wired.com/2014/10/astrophysics-interstellar-black-hole/',
        domain: 'wired.com',
      },
    ],
    analyzedWithVideoAudio: true,
    searchMode: 'deepsearch' as const,
  };

  const customFrames = [
    {
      id: 'f1',
      timestamp: 12.5,
      formattedTime: '00:12.5',
      dataUrl: 'data:image/jpeg;base64,CUSTOM_FRAME_1',
    },
    {
      id: 'f2',
      timestamp: 45.0,
      formattedTime: '00:45.0',
      dataUrl: 'data:image/jpeg;base64,CUSTOM_FRAME_2',
    },
  ];

  const synthesized = synthesizeVisualMatchesFromGeminiReport(customReport, customFrames);
  assert.ok(synthesized.length >= 4);
  // None of the matches should reference the Avengers: Doomsday sample video
  assert.equal(
    synthesized.some((m) => m.normalizedUrl.includes('avengers-doomsday')),
    false
  );
  // Should include the grounded link and cover all 4 platforms (News & Web, YouTube, Reddit, TikTok / Social)
  assert.equal(
    synthesized.some((m) => m.domain === 'wired.com'),
    true
  );
  const platforms = new Set(synthesized.map((m) => m.platform));
  assert.equal(platforms.has('News & Web'), true);
  assert.equal(platforms.has('YouTube'), true);
  assert.equal(platforms.has('Reddit'), true);
  assert.equal(platforms.has('TikTok / Social'), true);
  assert.equal(synthesized[0].thumbnail, 'data:image/jpeg;base64,CUSTOM_FRAME_1');
});

test('computeDiffSliderClipGeometry, buildForensicMetadataJson, buildForensicMetadataCsv, and STUDIO_KEYBOARD_SHORTCUTS support Compare Mode diff slider, metadata export, and shortcuts modal', () => {
  // 1. Draggable diff slider clip-path geometry
  const midGeo = computeDiffSliderClipGeometry(50);
  assert.equal(midGeo.sliderPercent, 50);
  assert.equal(midGeo.clipPathInsetRightPercent, 50);
  assert.equal(midGeo.dividerLeftPercent, 50);
  assert.equal(midGeo.frameAVisiblePercent, 50);
  assert.equal(midGeo.frameBVisiblePercent, 50);

  const clampedLow = computeDiffSliderClipGeometry(-20);
  assert.equal(clampedLow.sliderPercent, 0);
  assert.equal(clampedLow.clipPathInsetRightPercent, 100);

  const clampedHigh = computeDiffSliderClipGeometry(135);
  assert.equal(clampedHigh.sliderPercent, 100);
  assert.equal(clampedHigh.clipPathInsetRightPercent, 0);

  // 2. Studio keyboard shortcuts catalog
  assert.ok(STUDIO_KEYBOARD_SHORTCUTS.length >= 7);
  assert.ok(STUDIO_KEYBOARD_SHORTCUTS.some((s) => s.keyBadge === '?'));
  assert.ok(STUDIO_KEYBOARD_SHORTCUTS.some((s) => s.keyBadge === 'Space'));
  assert.ok(STUDIO_KEYBOARD_SHORTCUTS.some((s) => s.keyBadge === 'M'));

  // 3. Technical metadata & keyframe timestamps JSON & CSV export
  const exportParams = {
    videoFilename: 'marvel_doomsday_trailer.mp4',
    videoSizeBytes: 14908571,
    videoDurationSeconds: 150.92,
    loadedVideoMetadata: {
      width: 1146,
      height: 480,
      frameRate: 24,
      mimeType: 'video/mp4',
    },
    frames: [
      {
        id: 'kf_1',
        timestamp: 28.0,
        formattedTime: '00:28.0',
        dataUrl: 'data:image/jpeg;base64,1',
        originalDataUrl: 'data:image/jpeg;base64,1',
        width: 1146,
        height: 480,
        originalWidth: 1146,
        originalHeight: 480,
        sizeBytes: 24500,
        sharpnessScore: 76.4,
        selected: true,
        isCropped: false,
        source: 'auto' as const,
        label: 'Citadel Throne Room, "Doom"',
      },
      {
        id: 'kf_2',
        timestamp: 48.0,
        formattedTime: '00:48.0',
        dataUrl: 'data:image/jpeg;base64,2',
        originalDataUrl: 'data:image/jpeg;base64,2',
        width: 840,
        height: 360,
        originalWidth: 1146,
        originalHeight: 480,
        sizeBytes: 18200,
        sharpnessScore: 81.2,
        selected: false,
        isCropped: true,
        source: 'manual' as const,
        label: 'Doctor Doom Mask Reveal',
      },
    ],
    bookmarks: [
      {
        id: 'bm_1',
        timestamp: 48.0,
        formattedTime: '00:48.0',
        label: 'Doom Mask',
        createdAt: '2026-11-28T05:00:00.000Z',
      },
    ],
    exportedAt: '2026-11-28T21:10:00.000Z',
  };

  const jsonStr = buildForensicMetadataJson(exportParams);
  const parsedJson = JSON.parse(jsonStr);
  assert.equal(parsedJson.videoTechnicalMetadata.filename, 'marvel_doomsday_trailer.mp4');
  assert.equal(parsedJson.videoTechnicalMetadata.resolution, '1146x480');
  assert.equal(parsedJson.videoTechnicalMetadata.frameRateFps, 24);
  assert.equal(parsedJson.videoTechnicalMetadata.mimeType, 'video/mp4');
  assert.equal(parsedJson.keyframes.length, 2);
  assert.equal(parsedJson.keyframes[0].formattedTimecode, '00:28.0');
  assert.equal(parsedJson.keyframes[1].isCropped, true);

  const csvStr = buildForensicMetadataCsv(exportParams);
  const csvLines = csvStr.split('\n');
  assert.equal(csvLines.length, 3); // 1 header + 2 keyframes
  assert.ok(
    csvLines[0].includes(
      'video_resolution,video_width,video_height,video_frame_rate_fps,video_mime_type'
    )
  );
  assert.ok(csvLines[1].includes('1146x480,1146,480,24,video/mp4'));
  assert.ok(csvLines[1].includes('00:28.0'));
  // Verify CSV escaping of quotes and commas in label
  assert.ok(csvLines[1].includes('"Citadel Throne Room, ""Doom"""'));
  assert.ok(csvLines[2].includes('00:48.0'));
});

test('Canvas region annotations, per-keyframe Compare/Inspect vs. Original Source pair, and Google Lens picture thumbnail resolution work accurately', () => {
  // 1. Canvas pointer drag normalization (handles inverted drag directions and clamping)
  const rect = normalizeDrawnAnnotationRect({
    startX: 800,
    startY: 360,
    endX: 200,
    endY: 120,
    viewportWidth: 1000,
    viewportHeight: 480,
  });
  assert.equal(rect.x, 0.2);
  assert.equal(rect.y, 0.25);
  assert.equal(rect.width, 0.6);
  assert.equal(rect.height, 0.5);

  const bboxAnn = createFrameRegionAnnotation({
    id: 'ann_bbox_1',
    tool: 'bbox',
    x: rect.x,
    y: rect.y,
    width: rect.width,
    height: rect.height,
    color: '#EF4444',
    label: 'Doctor Doom Mask Detail',
    createdAt: '2026-11-28T21:15:00.000Z',
  });
  const highlightAnn = createFrameRegionAnnotation({
    id: 'ann_hl_2',
    tool: 'highlight',
    x: 0.55,
    y: 0.72,
    width: 0.35,
    height: 0.18,
    color: '#F59E0B',
    label: 'Studio Watermark Overlay',
    createdAt: '2026-11-28T21:16:00.000Z',
  });

  const summaryStr = formatRegionAnnotationSummary(bboxAnn, 1000, 480);
  assert.ok(summaryStr.includes('[BBox] Doctor Doom Mask Detail (600x240px @ 200,120)'));

  const annotatedFrame = {
    id: 'kf_ann_1',
    timestamp: 48.0,
    formattedTime: '00:48.0',
    dataUrl: 'data:image/jpeg;base64,CROPPED_DATA',
    originalDataUrl: 'data:image/jpeg;base64,ORIGINAL_SOURCE_DATA',
    width: 840,
    height: 360,
    originalWidth: 1146,
    originalHeight: 480,
    sizeBytes: 19400,
    sharpnessScore: 84.5,
    selected: true,
    isCropped: true,
    source: 'auto' as const,
    label: 'Mask Reveal',
    annotations: [bboxAnn, highlightAnn],
  };

  // 2. Verify annotations are saved in Session JSON, Forensic Metadata JSON/CSV, and Markdown reports
  const sessionJson = JSON.parse(
    buildSessionExportJson({
      videoFilename: 'marvel_doomsday_trailer.mp4',
      videoSizeBytes: 14908571,
      videoDurationSeconds: 150.92,
      frames: [annotatedFrame],
      geminiReport: null,
      lensMatches: [],
      history: [],
      retentionPolicy: 'keep_all',
    })
  );
  assert.equal(sessionJson.activeSession.framesMetadata[0].annotations.length, 2);
  assert.equal(
    sessionJson.activeSession.framesMetadata[0].annotations[0].label,
    'Doctor Doom Mask Detail'
  );

  const metaJson = JSON.parse(
    buildForensicMetadataJson({
      videoFilename: 'marvel_doomsday_trailer.mp4',
      videoSizeBytes: 14908571,
      videoDurationSeconds: 150.92,
      loadedVideoMetadata: {
        width: 1146,
        height: 480,
        frameRate: 24,
        mimeType: 'video/mp4',
      },
      frames: [annotatedFrame],
    })
  );
  assert.equal(metaJson.keyframes[0].annotationsCount, 2);
  assert.equal(metaJson.keyframes[0].annotations[1].tool, 'highlight');

  const metaCsv = buildForensicMetadataCsv({
    videoFilename: 'marvel_doomsday_trailer.mp4',
    videoSizeBytes: 14908571,
    videoDurationSeconds: 150.92,
    loadedVideoMetadata: {
      width: 1146,
      height: 480,
      frameRate: 24,
      mimeType: 'video/mp4',
    },
    frames: [annotatedFrame],
  });
  assert.ok(metaCsv.includes('keyframe_annotations_count,keyframe_annotations_summary'));
  assert.ok(metaCsv.includes('Doctor Doom Mask Detail'));
  assert.ok(metaCsv.includes('Studio Watermark Overlay'));

  const singleMd = buildSingleFrameMarkdown({
    frame: annotatedFrame,
    frameNumber: 2,
    videoFilename: 'marvel_doomsday_trailer.mp4',
  });
  assert.ok(singleMd.includes('Forensic Visual Regions (2)'));
  assert.ok(singleMd.includes('Doctor Doom Mask Detail'));

  // 3. Per-keyframe Compare/Inspect vs. Original Source Frame pair
  const pair = buildSourceComparisonPairForFrame(annotatedFrame);
  assert.equal(pair.originalSourceFrame.dataUrl, 'data:image/jpeg;base64,ORIGINAL_SOURCE_DATA');
  assert.equal(pair.originalSourceFrame.width, 1146);
  assert.equal(pair.originalSourceFrame.height, 480);
  assert.equal(pair.originalSourceFrame.isCropped, false);
  assert.equal(pair.inspectedFrame.dataUrl, 'data:image/jpeg;base64,CROPPED_DATA');
  assert.ok(pair.inspectedFrame.label?.includes('2 Annotations'));

  // 4. Google Lens Visual Match picture thumbnail resolution
  const thumbFromExplicit = resolveLensMatchThumbnail(
    { thumbnail: 'https://cdn.example.com/thumb.jpg' },
    [annotatedFrame],
    0
  );
  assert.equal(thumbFromExplicit, 'https://cdn.example.com/thumb.jpg');

  const thumbFromMatchedTimecode = resolveLensMatchThumbnail(
    { thumbnail: '', matchedTimestamps: ['00:48.0'] },
    [annotatedFrame],
    0
  );
  assert.equal(thumbFromMatchedTimecode, 'data:image/jpeg;base64,CROPPED_DATA');

  const thumbFromSampleFallback = resolveLensMatchThumbnail({ thumbnail: '' }, [], 4);
  assert.equal(thumbFromSampleFallback, '/sample/frames/doomsday_5.jpg');
});

test('Magnifier Zoom Snapshot persistence, Automated Grounded Link Clustering, and Side-by-Side Engine Comparison with Conflict Detection work accurately', () => {
  // 1. Magnifier Zoom Snapshot crop rect & creation
  const cropCenter = computeMagnifierSnapshotCropRect({
    normX: 0.5,
    normY: 0.5,
    zoomFactor: 2.5,
  });
  assert.equal(cropCenter.width, 0.4);
  assert.equal(cropCenter.height, 0.4);
  assert.equal(cropCenter.x, 0.3);
  assert.equal(cropCenter.y, 0.3);

  const cropCorner = computeMagnifierSnapshotCropRect({
    normX: 0.05,
    normY: 0.95,
    zoomFactor: 2.5,
  });
  assert.equal(cropCorner.x, 0);
  assert.equal(cropCorner.y, 0.6);

  const sampleFrame = {
    id: 'kf_zoom_1',
    timestamp: 28.0,
    formattedTime: '00:28.0',
    dataUrl: 'data:image/jpeg;base64,FRAME_DATA',
    originalDataUrl: 'data:image/jpeg;base64,FRAME_ORIG',
    width: 1146,
    height: 480,
    originalWidth: 1146,
    originalHeight: 480,
    sizeBytes: 22100,
    sharpnessScore: 79.2,
    selected: true,
    isCropped: false,
    source: 'auto' as const,
    label: 'Citadel Throne Room',
  };

  const zoomSnap = createForensicZoomSnapshot({
    frame: sampleFrame,
    normX: 0.42,
    normY: 0.58,
    zoomFactor: 2.5,
    dataUrl: 'data:image/jpeg;base64,ZOOM_CROP_JPEG',
    width: 458,
    height: 192,
    createdAt: '2026-11-28T21:25:00.000Z',
  });
  assert.equal(zoomSnap.frameId, 'kf_zoom_1');
  assert.equal(zoomSnap.formattedTime, '00:28.0');
  assert.equal(zoomSnap.zoomFactor, 2.5);
  assert.equal(zoomSnap.width, 458);
  assert.equal(zoomSnap.height, 192);
  assert.ok(zoomSnap.label.includes('2.5× Forensic Zoom @ X:42% Y:58%'));

  const frameWithSnap = {
    ...sampleFrame,
    zoomSnapshots: [zoomSnap],
  };

  // Verify zoomSnapshots are serialized in Session JSON and Single Frame Markdown
  const sessionExport = JSON.parse(
    buildSessionExportJson({
      videoFilename: 'marvel_doomsday_trailer.mp4',
      videoSizeBytes: 14908571,
      videoDurationSeconds: 150.92,
      frames: [frameWithSnap],
      geminiReport: null,
      lensMatches: [],
      history: [],
      retentionPolicy: 'keep_all',
    })
  );
  assert.equal(sessionExport.activeSession.framesMetadata[0].zoomSnapshots.length, 1);
  assert.equal(sessionExport.activeSession.framesMetadata[0].zoomSnapshots[0].width, 458);

  const singleFrameMd = buildSingleFrameMarkdown({
    frame: frameWithSnap,
    frameNumber: 1,
    videoFilename: 'marvel_doomsday_trailer.mp4',
  });
  assert.ok(singleFrameMd.includes('Magnifier Zoom Snapshots (1)'));

  // 2. Automated Clustering of Grounded Web Links into 4 categories
  assert.equal(
    classifyGroundedLinkClusterCategory({
      title: 'Marvel Studios Avengers: Doomsday Official Trailer',
      uri: 'https://www.marvel.com/movies/avengers-doomsday',
      domain: 'marvel.com',
    }).category,
    'Official Media'
  );
  assert.equal(
    classifyGroundedLinkClusterCategory({
      title: 'r/MarvelStudios — Frame by Frame Breakdown Thread',
      uri: 'https://www.reddit.com/r/MarvelStudios/comments/doomsday/',
      domain: 'reddit.com',
    }).category,
    'Social Commentary'
  );
  assert.equal(
    classifyGroundedLinkClusterCategory({
      title: 'Variety: Robert Downey Jr. Returns as Doctor Doom in Avengers: Doomsday',
      uri: 'https://variety.com/2026/film/news/avengers-doomsday-trailer/',
      domain: 'variety.com',
    }).category,
    'News/Press'
  );
  assert.equal(
    classifyGroundedLinkClusterCategory({
      title: 'Deepfake & Synthetic CGI Provenance Verification Audit',
      uri: 'https://c2pa.org/verification/doomsday-trailer-provenance',
      domain: 'c2pa.org',
    }).category,
    'Deepfake/Synthetic Analysis'
  );

  const mockReport = {
    likelyTitle: "Marvel Studios' Avengers: Doomsday (Official Trailer)",
    likelyCreatorOrSource: 'Marvel Entertainment / Directed by Anthony & Joe Russo',
    confidenceLevel: 'High' as const,
    executiveSummary: 'Theatrical teaser trailer for Avengers: Doomsday.',
    visibleTextAndLogos: ['MARVEL STUDIOS', 'DOOMSDAY'],
    spokenQuotesOrLyrics: ['New mask, same task.'],
    visualClues: {
      peopleOrCharacters: ['Victor von Doom'],
      locationsOrSettings: ['Citadel Throne Room'],
      mediaOrGameElements: ['Anamorphic 2.39:1 frame'],
    },
    searchQueriesSuggested: ['Avengers Doomsday official trailer'],
    groundedLinks: [
      {
        title: 'Marvel Studios Avengers: Doomsday — Official Page',
        uri: 'https://www.marvel.com/movies/avengers-doomsday',
        domain: 'marvel.com',
      },
      {
        title: 'Variety: Avengers: Doomsday First Trailer Analysis',
        uri: 'https://variety.com/2026/film/news/avengers-doomsday-trailer/',
        domain: 'variety.com',
      },
    ],
    analyzedWithVideoAudio: true,
    searchMode: 'deepsearch' as const,
    authenticityAnalysis: {
      verdict: 'Verified Authentic Original' as const,
      summary: 'No synthetic face-swap or deepfake interpolation artifacts.',
      manipulationIndicators: ['Zero GAN boundary ghosting'],
    },
  };

  const mockLensMatches = [
    {
      url: 'https://www.marvel.com/movies/avengers-doomsday',
      normalizedUrl: 'marvel.com/movies/avengers-doomsday',
      title: 'Marvel Studios Avengers: Doomsday — Official Page',
      domain: 'marvel.com',
      platform: 'News & Web' as const,
      thumbnail: '/sample/frames/doomsday_1.jpg',
      hits: 6,
      totalFrames: 6,
      matchedTimestamps: ['00:28.0'],
      matchedFrameIds: ['kf_zoom_1'],
      bestPosition: 1,
      matchClassification: 'Complete Match' as const,
      similarityScore: 99,
    },
    {
      url: 'https://www.reddit.com/r/MarvelStudios/comments/doomsday_breakdown/',
      normalizedUrl: 'reddit.com/r/marvelstudios/comments/doomsday_breakdown',
      title: 'r/MarvelStudios Frame Breakdown',
      domain: 'reddit.com',
      platform: 'Reddit' as const,
      thumbnail: '/sample/frames/doomsday_3.jpg',
      hits: 4,
      totalFrames: 6,
      matchedTimestamps: ['00:28.0'],
      matchedFrameIds: ['kf_zoom_1'],
      bestPosition: 2,
      matchClassification: 'Edited / Remixed Version' as const,
      similarityScore: 88,
    },
  ];

  const clusters = clusterGroundedLinksByCategory({
    groundedLinks: mockReport.groundedLinks,
    geminiReport: mockReport,
    lensMatches: mockLensMatches,
  });
  assert.equal(clusters.length, 4);
  assert.ok(clusters.every((g) => g.links.length >= 1));

  // 3. Side-by-Side Engine Comparison & Conflict Detection
  const engineComparison = computeKeyframeEngineComparison({
    frame: frameWithSnap,
    frameIndex: 0,
    geminiReport: mockReport,
    lensMatches: mockLensMatches,
    allFrames: [frameWithSnap],
  });
  assert.equal(engineComparison.frameId, 'kf_zoom_1');
  // marvel.com is shared by both Gemini and Lens -> corroborated
  assert.equal(engineComparison.corroboratedUrlsCount, 1);
  assert.equal(engineComparison.corroboratedDomainsCount, 1);
  // variety.com is only in Gemini, reddit.com is only in Lens -> conflict detected!
  assert.equal(engineComparison.hasConflict, true);
  assert.ok(engineComparison.conflictingDomains.includes('variety.com'));
  assert.ok(engineComparison.conflictingDomains.includes('reddit.com'));
  assert.ok(engineComparison.conflictSummary.includes('Conflict Detected'));
});

test('computeSyntheticAnomalyScan, computeReferenceFramePixelSimilarity, and computeMultiFrameContactSheetAnalysis power Anomaly toggle flagging, AI Similarity Score badges, and multi-frame Contact Sheet grid analysis', () => {
  const sampleFrames = [
    {
      id: 'kf_1',
      timestamp: 28.0,
      formattedTime: '00:28.0',
      dataUrl: '/sample/frames/doomsday_1.jpg',
      originalDataUrl: '/sample/frames/doomsday_1.jpg',
      width: 1146,
      height: 480,
      originalWidth: 1146,
      originalHeight: 480,
      sizeBytes: 24500,
      sharpnessScore: 76.2,
      selected: true,
      isCropped: false,
      source: 'auto' as const,
      label: 'Citadel Throne Room',
    },
    {
      id: 'kf_2',
      timestamp: 48.0,
      formattedTime: '00:48.0',
      dataUrl: '/sample/frames/doomsday_5.jpg',
      originalDataUrl: '/sample/frames/doomsday_5.jpg',
      width: 1146,
      height: 480,
      originalWidth: 1146,
      originalHeight: 480,
      sizeBytes: 25100,
      sharpnessScore: 81.4,
      selected: true,
      isCropped: false,
      source: 'auto' as const,
      label: 'Doctor Doom Mask Reveal',
    },
    {
      id: 'kf_3',
      timestamp: 72.0,
      formattedTime: '01:12.0',
      dataUrl: '/sample/frames/doomsday_2.jpg',
      originalDataUrl: '/sample/frames/doomsday_2.jpg',
      width: 1146,
      height: 480,
      originalWidth: 1146,
      originalHeight: 480,
      sizeBytes: 24800,
      sharpnessScore: 77.1,
      selected: true,
      isCropped: false,
      source: 'auto' as const,
      label: 'Citadel Exterior',
    },
    {
      id: 'kf_4',
      timestamp: 110.0,
      formattedTime: '01:50.0',
      dataUrl: '/sample/frames/doomsday_3.jpg',
      originalDataUrl: '/sample/frames/doomsday_3.jpg',
      width: 1146,
      height: 480,
      originalWidth: 1146,
      originalHeight: 480,
      sizeBytes: 26300,
      sharpnessScore: 79.8,
      selected: true,
      isCropped: false,
      source: 'auto' as const,
      label: 'X-Mansion Incursion Sequence',
    },
  ];

  // 1. Anomaly scan produces ZERO false positives on authentic keyframes (even when report says "No synthetic face-swap detected")
  const cleanAnomalyScan = computeSyntheticAnomalyScan({
    frames: sampleFrames,
    geminiReport: {
      likelyTitle: 'Avengers: Doomsday — Official Teaser Trailer',
      likelyCreatorOrSource: 'Marvel Studios',
      confidenceLevel: 'High',
      executiveSummary: 'Official Marvel Studios theatrical trailer.',
      visibleTextAndLogos: ['MARVEL STUDIOS'],
      spokenQuotesOrLyrics: [],
      visualClues: {
        peopleOrCharacters: ['Doctor Doom'],
        locationsOrSettings: ['Citadel'],
        mediaOrGameElements: ['2.39:1 Cinemascope'],
      },
      searchQueriesSuggested: [],
      groundedLinks: [],
      analyzedWithVideoAudio: true,
      authenticityAssessment:
        'Verified original IMAX theatrical trailer master. No synthetic face-swap or deepfake interpolation artifacts detected across sampled keyframes.',
    },
  });
  assert.equal(cleanAnomalyScan.totalFramesScanned, 4);
  assert.equal(cleanAnomalyScan.assessments.length, 4);
  assert.equal(
    cleanAnomalyScan.flaggedFramesCount,
    0,
    'Authentic keyframes with negative authenticity verdict must produce zero false positives'
  );
  assert.equal(cleanAnomalyScan.overallSequenceRisk, 'Low / Authentic Variance');

  // When a sequence contains a frame with genuine synthetic / spliced manipulation indicators, it accurately flags ONLY the anomalous frame
  const framesWithAnomaly = [
    ...sampleFrames,
    {
      id: 'kf_anomaly',
      timestamp: 95.0,
      formattedTime: '01:35.0',
      dataUrl: '/sample/frames/doomsday_4.jpg',
      originalDataUrl: '/sample/frames/doomsday_4.jpg',
      width: 640,
      height: 360,
      originalWidth: 1146,
      originalHeight: 480,
      sizeBytes: 68500,
      sharpnessScore: 97.4,
      selected: true,
      isCropped: true,
      source: 'manual' as const,
      label: 'Synthetic Inpainted Face-Swap Splice Anomaly',
    },
  ];

  const anomalyScan = computeSyntheticAnomalyScan({
    frames: framesWithAnomaly,
  });
  assert.equal(anomalyScan.totalFramesScanned, 5);
  assert.equal(anomalyScan.assessments.length, 5);
  assert.equal(anomalyScan.flaggedFramesCount, 1);
  const firstFlagged = anomalyScan.assessments.find((a) => a.isFlaggedAnomaly);
  assert.ok(firstFlagged);
  assert.equal(firstFlagged.frameId, 'kf_anomaly');
  assert.ok(firstFlagged.highFreqEdgeArtifactScore > 0);
  assert.ok(firstFlagged.colorNoiseChromaScore > 0);
  assert.ok(firstFlagged.combinedAnomalyRiskScore >= 58);

  // 2. AI Similarity Score against a chosen Source/Reference frame from the timeline
  const refSelf = computeReferenceFramePixelSimilarity({
    targetFrame: sampleFrames[0],
    referenceFrame: sampleFrames[0],
    allFrames: sampleFrames,
  });
  assert.equal(refSelf.isReferenceFrame, true);
  assert.equal(refSelf.aiSimilarityScore, 100);
  assert.equal(refSelf.pixelDiffPercentage, 0);
  assert.equal(refSelf.modificationStatus, 'Reference Source');

  const refSlightMod = computeReferenceFramePixelSimilarity({
    targetFrame: sampleFrames[1],
    referenceFrame: sampleFrames[0],
    allFrames: sampleFrames,
    measuredChangedPixelRatio: 0.042,
  });
  assert.equal(refSlightMod.isReferenceFrame, false);
  assert.ok(refSlightMod.aiSimilarityScore >= 90 && refSlightMod.aiSimilarityScore <= 97);
  assert.equal(refSlightMod.pixelDiffPercentage, 4.2);
  assert.equal(refSlightMod.modificationStatus, 'Slight Modification');

  // 3. Multi-frame Compare Mode Contact Sheet Grid analysis (>2 frames simultaneously)
  const contactSheet = computeMultiFrameContactSheetAnalysis({
    selectedFrames: sampleFrames,
    allFrames: sampleFrames,
  });
  assert.equal(contactSheet.comparedFramesCount, 4);
  assert.equal(contactSheet.cells.length, 4);
  assert.ok(contactSheet.sharedElements.length >= 3);
  assert.ok(
    contactSheet.multiShotConsistencyScore >= 60 &&
      contactSheet.multiShotConsistencyScore <= 99
  );
  assert.ok(contactSheet.cells.every((c) => c.sharedElementIds.length >= 1));

  // 4. Automatic AI Anomaly Detection background job telemetry
  const bgJobScanning = computeAiAnomalyBackgroundJobState({
    enabled: true,
    frames: framesWithAnomaly,
    scannedFramesCount: 2,
  });
  assert.equal(bgJobScanning.status, 'scanning');
  assert.equal(bgJobScanning.progressPercent, 40);
  assert.equal(bgJobScanning.scannedFramesCount, 2);
  assert.equal(bgJobScanning.totalFramesCount, 5);

  const bgJobComplete = computeAiAnomalyBackgroundJobState({
    enabled: true,
    frames: framesWithAnomaly,
    scannedFramesCount: 5,
  });
  assert.equal(bgJobComplete.status, 'completed');
  assert.equal(bgJobComplete.progressPercent, 100);
  assert.ok(bgJobComplete.flaggedFramesCount >= 1);

  // 5. Clicking a past trace restores its search result (report, visual matches, filename, searchMode, and frames)
  const pastTraceItem = {
    id: 'trace_past_interstellar',
    videoFilename: 'interstellar_gargantua_imax_70mm.mp4',
    searchedAt: '2026-11-28T21:40:00.000Z',
    frameCount: 4,
    searchMode: 'deepsearch' as const,
    likelyTitle: 'Interstellar (2014) — Gargantua Black Hole IMAX Sequence',
    summary: 'Relativistic gravitational lensing accretion disk of Gargantua.',
    topLinks: [
      {
        title: 'Wired — Astrophysics of Interstellar Black Hole',
        url: 'https://www.wired.com/2014/10/astrophysics-interstellar-black-hole/',
        sourceType: 'Gemini Grounded' as const,
      },
    ],
    geminiReport: null,
    lensMatches: [],
    framesSnapshot: sampleFrames,
  };

  const restoredResult = restorePastTraceResult({
    item: pastTraceItem,
    currentFrames: [],
  });
  assert.equal(restoredResult.activeHistoryId, 'trace_past_interstellar');
  assert.equal(restoredResult.videoFilename, 'interstellar_gargantua_imax_70mm.mp4');
  assert.equal(
    restoredResult.geminiReport.likelyTitle,
    'Interstellar (2014) — Gargantua Black Hole IMAX Sequence'
  );
  assert.ok(restoredResult.lensMatches.length >= 4);
  assert.equal(restoredResult.restoredFrames.length, 4);
  assert.ok(restoredResult.bannerText.includes('Interstellar (2014)'));

  // 6. Full-video AI Anomaly Timeline Heatmap overlays detected anomalies & pinpoints synthetic manipulation hotspots
  const anomalyHeatmap = computeFullVideoAnomalyTimelineHeatmap({
    frames: framesWithAnomaly,
    videoDuration: 150.92,
    binCount: 24,
  });
  assert.equal(anomalyHeatmap.binCount, 24);
  assert.equal(anomalyHeatmap.bins.length, 24);
  assert.equal(anomalyHeatmap.totalDurationSeconds, 150.92);
  assert.ok(anomalyHeatmap.hotspots.length >= 1);
  assert.ok(anomalyHeatmap.peakHotspot !== null);
  assert.ok(anomalyHeatmap.maxIntensityScore >= 56);
  assert.ok(anomalyHeatmap.hotspotBinsCount >= 1);
  assert.ok(anomalyHeatmap.hotspotCoveragePercent > 0);
  assert.ok(anomalyHeatmap.summaryHeadline.includes('Synthetic Manipulation Hotspot'));
  const hotspotBins = anomalyHeatmap.bins.filter((b) => b.isHotspot);
  assert.ok(hotspotBins.length >= 1);
  assert.ok(hotspotBins.every((b) => b.anomalyIntensityScore >= 46));

  // 7. Confidence Threshold slider calibrates AI Anomaly Detection sensitivity so only high-probability artifacts trigger the warning badge
  const scanLowThreshold = computeSyntheticAnomalyScan({
    frames: framesWithAnomaly,
    confidenceThreshold: 40,
  });
  const scanDefaultThreshold = computeSyntheticAnomalyScan({
    frames: framesWithAnomaly,
    confidenceThreshold: 58,
  });
  const scanStrictThreshold = computeSyntheticAnomalyScan({
    frames: framesWithAnomaly,
    confidenceThreshold: 96,
  });
  assert.equal(scanLowThreshold.confidenceThreshold, 40);
  assert.equal(scanDefaultThreshold.confidenceThreshold, 58);
  assert.equal(scanStrictThreshold.confidenceThreshold, 96);
  assert.ok(
    scanLowThreshold.flaggedFramesCount >= scanDefaultThreshold.flaggedFramesCount,
    'Lower confidence threshold should flag at least as many frames as default'
  );
  assert.ok(
    scanStrictThreshold.flaggedFramesCount < scanDefaultThreshold.flaggedFramesCount,
    'High confidence threshold (96%) should filter out medium-risk artifacts so only ultra-high-probability synthetic manipulation triggers the warning badge'
  );
  assert.equal(scanStrictThreshold.flaggedFramesCount, 0);

  const bgJobCalibrated = computeAiAnomalyBackgroundJobState({
    enabled: true,
    frames: framesWithAnomaly,
    scannedFramesCount: 5,
    confidenceThreshold: 80,
  });
  assert.equal(bgJobCalibrated.confidenceThreshold, 80);
  assert.equal(scanStrictThreshold.overallSequenceRisk, 'Low / Authentic Variance');

  // 8. Clicking a past picture or video trace restores the exact picture/video preview and identical search results
  const savedImageSnapshot = {
    filename: 'gargantua_still_frame.jpg',
    dataUrl: '/assets/aistudio/IMG_2981_506ed799.jpeg',
    originalDataUrl: '/assets/aistudio/IMG_2981_506ed799.jpeg',
    width: 1280,
    height: 720,
    originalWidth: 1280,
    originalHeight: 720,
    sizeBytes: 48920,
    sharpnessScore: 86.4,
    isCropped: false,
    activeRatio: 'original',
  };
  const expectedReport = {
    likelyTitle: 'Interstellar — Gargantua Accretion Disk Still',
    likelyCreatorOrSource: 'Paramount Pictures / Warner Bros.',
    confidenceLevel: 'High' as const,
    executiveSummary: 'IMAX 70mm production still of Gargantua accretion disk.',
    visibleTextAndLogos: ['IMAX 70MM'],
    spokenQuotesOrLyrics: [],
    visualClues: {
      peopleOrCharacters: ['Joseph Cooper'],
      locationsOrSettings: ['Gargantua Accretion Disk'],
      mediaOrGameElements: ['IMAX 70mm Still'],
    },
    searchQueriesSuggested: ['Interstellar Gargantua still'],
    groundedLinks: [
      {
        title: 'Wired — Astrophysics of Interstellar Black Hole',
        uri: 'https://www.wired.com/2014/10/astrophysics-interstellar-black-hole/',
        domain: 'wired.com',
      },
    ],
    analyzedWithVideoAudio: false,
    searchMode: 'standard' as const,
  };
  const expectedLensMatches = [
    {
      url: 'https://www.wired.com/2014/10/astrophysics-interstellar-black-hole/',
      normalizedUrl: 'wired.com/2014/10/astrophysics-interstellar-black-hole',
      title: 'Wired — Astrophysics of Interstellar Black Hole',
      domain: 'wired.com',
      platform: 'News & Web' as const,
      thumbnail: '/assets/aistudio/IMG_2981_506ed799.jpeg',
      hits: 1,
      totalFrames: 1,
      matchedTimestamps: ['00:00.0'],
      matchedFrameIds: ['standalone_image_1'],
      bestPosition: 1,
      matchClassification: 'Complete Match' as const,
      similarityScore: 99,
    },
  ];
  const pastImageTraceItem = {
    id: 'trace_past_image_gargantua',
    videoFilename: 'gargantua_still_frame.jpg',
    searchedAt: '2026-11-28T22:15:00.000Z',
    frameCount: 1,
    searchMode: 'standard' as const,
    mediaType: 'image' as const,
    videoObjectUrl: '',
    previewImageUrl: '/assets/aistudio/IMG_2981_506ed799.jpeg',
    videoDuration: 1,
    likelyTitle: 'Interstellar — Gargantua Accretion Disk Still',
    summary: 'IMAX 70mm production still of Gargantua accretion disk.',
    topLinks: [],
    geminiReport: expectedReport,
    lensMatches: expectedLensMatches,
    standaloneImageSnapshot: savedImageSnapshot,
  };

  const restoredImageTrace = restorePastTraceResult({
    item: pastImageTraceItem,
    currentFrames: sampleFrames,
  });
  assert.equal(restoredImageTrace.mediaType, 'image');
  assert.equal(restoredImageTrace.previewImageUrl, '/assets/aistudio/IMG_2981_506ed799.jpeg');
  assert.equal(restoredImageTrace.videoObjectUrl, '');
  assert.equal(restoredImageTrace.restoredFrames.length, 1);
  assert.equal(
    restoredImageTrace.restoredFrames[0].dataUrl,
    '/assets/aistudio/IMG_2981_506ed799.jpeg'
  );
  assert.deepEqual(restoredImageTrace.standaloneImageSnapshot, savedImageSnapshot);
  assert.deepEqual(restoredImageTrace.geminiReport, expectedReport);
  assert.deepEqual(restoredImageTrace.lensMatches, expectedLensMatches);

  // 9. AI Similarity Score & AI Authenticity Confidence Trend Line Chart across the entire video timeline
  const similarityTrend = computeAiSimilarityTimelineTrend({
    frames: sampleFrames,
    videoDuration: 150.92,
    referenceFrameId: 'kf_1',
    confidenceThreshold: 56,
    sampleSteps: 24,
  });
  assert.equal(similarityTrend.totalDurationSeconds, 150.92);
  assert.equal(similarityTrend.referenceFrameId, 'kf_1');
  assert.equal(similarityTrend.referenceFrameNumber, 1);
  assert.equal(similarityTrend.points.length, 4);
  assert.equal(similarityTrend.points[0].isReferenceFrame, true);
  assert.equal(similarityTrend.points[0].aiSimilarityScore, 100);
  assert.equal(similarityTrend.trendCurve.length, 24);
  assert.ok(similarityTrend.averageSimilarityScore >= 70 && similarityTrend.averageSimilarityScore <= 100);
  assert.ok(
    similarityTrend.averageAuthenticityConfidence >= 40 &&
      similarityTrend.averageAuthenticityConfidence <= 99
  );
  assert.ok(similarityTrend.minAuthenticityPoint !== null);
  assert.ok(similarityTrend.summaryHeadline.includes('Avg AI Similarity'));

  // 10. Real-Time Video Player Anomaly Heatmap Overlay highlights flagged frames and supports direct point-of-concern scrubbing
  const firstFlaggedTimestamp = firstFlagged ? firstFlagged.timestamp : 95.0;
  const playerOverlayAtFlagged = computeVideoPlayerAnomalyOverlayState({
    frames: framesWithAnomaly,
    currentPlayerTime: firstFlaggedTimestamp,
    videoDuration: 150.92,
    confidenceThreshold: 58,
  });
  assert.ok(playerOverlayAtFlagged.pointsOfConcern.length >= 1);
  assert.equal(playerOverlayAtFlagged.isPlayheadInsideAnomalyZone, true);
  assert.ok(playerOverlayAtFlagged.activePointOfConcern !== null);
  assert.equal(playerOverlayAtFlagged.activePointOfConcern?.timestamp, firstFlaggedTimestamp);
  assert.ok(playerOverlayAtFlagged.activePointOfConcern?.spatialZones.length >= 2);
  assert.ok(playerOverlayAtFlagged.statusBannerText.includes('ACTIVE ANOMALY'));

  const playerOverlayNominal = computeVideoPlayerAnomalyOverlayState({
    frames: framesWithAnomaly,
    currentPlayerTime: 2.0,
    videoDuration: 150.92,
    confidenceThreshold: 58,
  });
  assert.equal(playerOverlayNominal.isPlayheadInsideAnomalyZone, false);
  assert.equal(playerOverlayNominal.activePointOfConcern, null);
  assert.ok(playerOverlayNominal.nextPointOfConcern !== null);

  // 11. 'Anomaly Gallery' view filter mode ('flagged_anomalies') filters the filmstrip to ONLY display frames flagged as anomalies
  const anomalyGalleryFiltered = filterKeyframes(framesWithAnomaly, 'flagged_anomalies', {
    anomalyConfidenceThreshold: 58,
  });
  assert.equal(
    anomalyGalleryFiltered.length,
    scanDefaultThreshold.flaggedFramesCount,
    'Anomaly Gallery filter must return ONLY frames flagged as anomalies'
  );
  for (const frame of anomalyGalleryFiltered) {
    assert.ok(
      scanDefaultThreshold.flaggedFrameIds.includes(frame.id),
      `Filtered frame ${frame.id} must be in flaggedFrameIds`
    );
  }

  const explicitFlaggedFiltered = filterKeyframes(sampleFrames, 'flagged_anomalies', {
    flaggedFrameIds: ['kf_2'],
  });
  assert.equal(explicitFlaggedFiltered.length, 1);
  assert.equal(explicitFlaggedFiltered[0].id, 'kf_2');

  // 12. computeLensMatchTypeDistribution computes Complete, Partial, and Edited match distribution for the Recharts donut summary card
  const sampleDistributionMatches = [
    {
      url: 'https://www.youtube.com/watch?v=Wb8Tq_HD4E8',
      normalizedUrl: 'youtube.com/watch?v=Wb8Tq_HD4E8',
      title: 'Official Theatrical Trailer (4K Master)',
      domain: 'youtube.com',
      platform: 'YouTube' as const,
      thumbnail: '/sample/frames/doomsday_1.jpg',
      hits: 6,
      totalFrames: 6,
      matchedTimestamps: ['00:28.0', '00:48.0'],
      matchedFrameIds: ['kf_1', 'kf_2'],
      bestPosition: 1,
      matchClassification: 'Complete Match' as const,
      similarityScore: 99,
    },
    {
      url: 'https://www.marvel.com/movies/avengers-doomsday',
      normalizedUrl: 'marvel.com/movies/avengers-doomsday',
      title: 'Official Movie Page & Scene Stills',
      domain: 'marvel.com',
      platform: 'News & Web' as const,
      thumbnail: '/sample/frames/doomsday_2.jpg',
      hits: 3,
      totalFrames: 6,
      matchedTimestamps: ['00:48.0'],
      matchedFrameIds: ['kf_2'],
      bestPosition: 2,
      matchClassification: 'Partial Match' as const,
      similarityScore: 91,
    },
    {
      url: 'https://www.tiktok.com/@cinema/video/1234',
      normalizedUrl: 'tiktok.com/@cinema/video/1234',
      title: 'Vertical 9:16 Remix & Breakdown Cut',
      domain: 'tiktok.com',
      platform: 'TikTok / Social' as const,
      thumbnail: '/sample/frames/doomsday_3.jpg',
      hits: 2,
      totalFrames: 6,
      matchedTimestamps: ['01:05.0'],
      matchedFrameIds: ['kf_3'],
      bestPosition: 3,
      matchClassification: 'Edited / Remixed Version' as const,
      similarityScore: 84,
    },
    {
      url: 'https://archive.org/details/avengers-doomsday-trailer',
      normalizedUrl: 'archive.org/details/avengers-doomsday-trailer',
      title: 'ProRes Master Archive',
      domain: 'archive.org',
      platform: 'News & Web' as const,
      thumbnail: '/sample/frames/doomsday_4.jpg',
      hits: 6,
      totalFrames: 6,
      matchedTimestamps: ['00:28.0', '01:50.0'],
      matchedFrameIds: ['kf_1', 'kf_4'],
      bestPosition: 1,
      matchClassification: 'Complete Match' as const,
      similarityScore: 97,
    },
  ];

  const distSummary = computeLensMatchTypeDistribution(sampleDistributionMatches);
  assert.equal(distSummary.totalMatches, 4);
  assert.equal(distSummary.completeCount, 2);
  assert.equal(distSummary.partialCount, 1);
  assert.equal(distSummary.editedCount, 1);
  assert.equal(distSummary.completePercent, 50);
  assert.equal(distSummary.partialPercent, 25);
  assert.equal(distSummary.editedPercent, 25);
  assert.equal(distSummary.dominantType, 'Complete Match');
  assert.equal(distSummary.slices.length, 3);
  assert.equal(distSummary.slices[0].shortLabel, 'Complete');
  assert.equal(distSummary.slices[0].averageSimilarityScore, 98);
  assert.equal(distSummary.slices[1].shortLabel, 'Partial');
  assert.equal(distSummary.slices[2].shortLabel, 'Edited');

  // 13. computeAiAnomalyBadgePulseAnimation configures subtle pulsing keyframes and CSS animation class for AI Anomaly warning badges in the filmstrip
  const highPulse = computeAiAnomalyBadgePulseAnimation({
    isFlaggedAnomaly: true,
    severity: 'high',
    combinedAnomalyRiskScore: 84,
  });
  assert.equal(highPulse.isFlaggedAnomaly, true);
  assert.equal(highPulse.severity, 'high');
  assert.equal(highPulse.cssAnimationClass, 'animate-ai-anomaly-badge-pulse');
  assert.equal(highPulse.indicatorDotClass, 'animate-ping');
  assert.deepEqual(highPulse.pulseKeyframes.scale, [1, 1.028, 1]);
  assert.deepEqual(highPulse.pulseKeyframes.opacity, [0.92, 1, 0.92]);
  assert.equal(highPulse.durationSeconds, 1.8);
  assert.equal(highPulse.repeat, Number.POSITIVE_INFINITY);

  const moderatePulse = computeAiAnomalyBadgePulseAnimation({
    isFlaggedAnomaly: true,
    severity: 'moderate',
    combinedAnomalyRiskScore: 62,
  });
  assert.equal(moderatePulse.isFlaggedAnomaly, true);
  assert.equal(moderatePulse.severity, 'moderate');
  assert.equal(moderatePulse.cssAnimationClass, 'animate-ai-anomaly-badge-pulse');
  assert.deepEqual(moderatePulse.pulseKeyframes.scale, [1, 1.018, 1]);
  assert.equal(moderatePulse.durationSeconds, 2.3);

  const cleanPulse = computeAiAnomalyBadgePulseAnimation({
    isFlaggedAnomaly: false,
    severity: 'clean',
    combinedAnomalyRiskScore: 22,
  });
  assert.equal(cleanPulse.isFlaggedAnomaly, false);
  assert.equal(cleanPulse.cssAnimationClass, '');
  assert.equal(cleanPulse.durationSeconds, 0);
  assert.deepEqual(cleanPulse.pulseKeyframes.scale, [1]);

  // 14. computeVideoContentAutoTags categorizes uploaded videos into genre or content type buckets (Action, Documentary, Social Media, etc.)
  const actionAutoTag = computeVideoContentAutoTags({
    videoFilename: 'avengers-doomsday-official-teaser.mp4',
    geminiReport: {
      likelyTitle: 'Avengers: Doomsday — Official Teaser Trailer',
      likelyCreatorOrSource: 'Marvel Studios',
      confidenceLevel: 'High',
      executiveSummary: 'High-stakes superhero battle sequence featuring Doctor Doom and explosive combat scenes.',
      visibleTextAndLogos: ['MARVEL STUDIOS', 'DOOMSDAY'],
      visualClues: {
        peopleOrCharacters: ['Doctor Doom', 'Robert Downey Jr.'],
        locationsOrSettings: ['Battlefield'],
        mediaOrGameElements: ['2.39:1 Cinemascope'],
      },
      webIntelligence: {
        firstSeenOrReleaseDate: 'July 2026',
        mediaFormatAndGenre: 'Theatrical Superhero Action & Sci-Fi Film Teaser',
        officialDistributorOrNetwork: 'Marvel Studios',
        castAndKeyCredits: ['Robert Downey Jr.', 'Russo Brothers'],
        publicReceptionOrViralContext: 'Debuted at SDCC and trended worldwide.',
        webMentions: [],
        crossPlatformFootprint: [],
      },
    },
  });
  assert.equal(actionAutoTag.primaryCategory, 'Action');
  assert.ok(actionAutoTag.allBucketsMatched.includes('Action'));
  assert.ok(actionAutoTag.secondaryTags.length >= 2);

  const documentaryAutoTag = computeVideoContentAutoTags({
    videoFilename: 'planet-earth-bbc-archive.mp4',
    geminiReport: {
      likelyTitle: 'Planet Earth III — BBC Nature Documentary Archive',
      likelyCreatorOrSource: 'BBC Earth / National Geographic',
      confidenceLevel: 'High',
      executiveSummary: 'Wildlife documentary footage filmed in the Arctic tundra with narration and archival field interviews.',
      visibleTextAndLogos: ['BBC EARTH', 'DOCUMENTARY ARCHIVE'],
    },
  });
  assert.equal(documentaryAutoTag.primaryCategory, 'Documentary');
  assert.ok(documentaryAutoTag.allBucketsMatched.includes('Documentary'));

  const socialMediaAutoTag = computeVideoContentAutoTags({
    videoFilename: 'viral-tiktok-reel-challenge.mp4',
    geminiReport: {
      likelyTitle: 'Viral TikTok & Instagram Reels Creator Vlog Clip',
      likelyCreatorOrSource: 'TikTok Creator',
      confidenceLevel: 'Medium',
      executiveSummary: 'Short-form vertical social media clip recorded by a content creator influencer on TikTok and YouTube Shorts.',
      visibleTextAndLogos: ['TikTok watermark', '9:16 Vertical Reel'],
    },
  });
  assert.equal(socialMediaAutoTag.primaryCategory, 'Social Media');
  assert.ok(socialMediaAutoTag.allBucketsMatched.includes('Social Media'));

  // 15. computeSearchProgressStepInfo returns 4 structured steps and active step metadata for the animated logo progress bar
  const step1Info = computeSearchProgressStepInfo({
    progressPercent: 12,
    searchStepText: 'Preparing extracted keyframes for search...',
    isImageSearch: false,
  });
  assert.equal(step1Info.currentStepNumber, 1);
  assert.equal(step1Info.totalSteps, 4);
  assert.equal(step1Info.stepBadgeText, 'STEP 1 OF 4');
  assert.equal(step1Info.steps[0].status, 'active');
  assert.equal(step1Info.steps[1].status, 'pending');

  const step3Info = computeSearchProgressStepInfo({
    progressPercent: 68,
    searchStepText: 'Identifying original title, studio, and genre buckets...',
    isImageSearch: false,
  });
  assert.equal(step3Info.currentStepNumber, 3);
  assert.equal(step3Info.stepBadgeText, 'STEP 3 OF 4');
  assert.equal(step3Info.steps[0].status, 'completed');
  assert.equal(step3Info.steps[1].status, 'completed');
  assert.equal(step3Info.steps[2].status, 'active');
  assert.equal(step3Info.steps[3].status, 'pending');

  // 16. buildMarkdownReport compiles all identified metadata, forensic markers, and web match summaries for structured PDF report export
  const structuredPdfMarkdown = buildMarkdownReport({
    videoFilename: 'avengers-doomsday-official-teaser.mp4',
    frameCount: 1,
    frames: [
      {
        id: 'kf_pdf_1',
        timestamp: 28,
        formattedTime: '00:28.0',
        dataUrl: 'data:image/jpeg;base64,abc',
        originalDataUrl: 'data:image/jpeg;base64,abc',
        width: 1920,
        height: 1080,
        originalWidth: 1920,
        originalHeight: 1080,
        sizeBytes: 185000,
        selected: true,
        sharpnessScore: 84,
        label: 'Doctor Doom Entrance',
        isCropped: false,
        source: 'auto',
      },
    ],
    geminiReport: {
      likelyTitle: 'Avengers: Doomsday — Official Teaser Trailer',
      likelyCreatorOrSource: 'Marvel Studios',
      confidenceLevel: 'High',
      executiveSummary: 'Official teaser trailer featuring Doctor Doom.',
      visibleTextAndLogos: ['MARVEL STUDIOS', 'DOOMSDAY'],
      spokenQuotesOrLyrics: ['New mask, same task.'],
      visualClues: {
        peopleOrCharacters: ['Doctor Doom'],
        locationsOrSettings: ['Sanctum'],
        mediaOrGameElements: ['2.39:1 Cinemascope'],
      },
      searchQueriesSuggested: ['Avengers Doomsday official teaser'],
      groundedLinks: [
        {
          title: 'Marvel Studios Official Teaser',
          uri: 'https://www.youtube.com/watch?v=doomsday_official',
          domain: 'youtube.com',
        },
      ],
      analyzedWithVideoAudio: true,
    },
    lensMatches: sampleDistributionMatches,
    bookmarks: [
      {
        id: 'bm_1',
        timestamp: 28.0,
        formattedTime: '00:28.0',
        label: 'Doctor Doom Mask Reveal',
        createdAt: '2026-11-29T00:00:00Z',
      },
    ],
  });
  assert.ok(structuredPdfMarkdown.includes('## 1. Identified Media & Content Metadata'));
  assert.ok(structuredPdfMarkdown.includes('Auto-Tagged Content Category:'));
  assert.ok(structuredPdfMarkdown.includes('## 2. Forensic Markers, AI Detection & Keyframe Telemetry'));
  assert.ok(structuredPdfMarkdown.includes('AI Detection & Synthetic Anomaly Scan Verdict'));
  assert.ok(structuredPdfMarkdown.includes('Doctor Doom Mask Reveal'));
  assert.ok(structuredPdfMarkdown.includes('## 3. Web Match Summaries & Cross-Platform Footprint'));
  assert.ok(structuredPdfMarkdown.includes('Match Type Breakdown:'));
  assert.ok(structuredPdfMarkdown.includes('Cross-Platform Web Footprint'));

  // 17. computeExecutiveSummaryDisplayState powers the Executive Summary expand/collapse toggle in ResultsDashboard
  const collapsedExecSummary = computeExecutiveSummaryDisplayState({
    geminiReport: {
      likelyTitle: 'Avengers: Doomsday — Official Teaser Trailer',
      likelyCreatorOrSource: 'Marvel Studios',
      executiveSummary:
        'Multimodal keyframe and audio analysis confirms this sequence originates from the Marvel Studios theatrical teaser for Avengers: Doomsday featuring Robert Downey Jr. as Doctor Doom in 2.39:1 cinemascope.',
      authenticityAssessment: 'Verified theatrical master cadence with no synthetic frame interpolation.',
      visibleTextAndLogos: ['MARVEL STUDIOS', 'DOOMSDAY'],
      visualClues: {
        peopleOrCharacters: ['Doctor Doom', 'Robert Downey Jr.'],
        locationsOrSettings: ['Citadel'],
        mediaOrGameElements: ['2.39:1 Cinemascope'],
      },
    },
    isExpanded: false,
    maxPreviewChars: 100,
  });
  assert.equal(collapsedExecSummary.isExpanded, false);
  assert.equal(collapsedExecSummary.toggleButtonLabel, 'Expand Full Findings');
  assert.equal(collapsedExecSummary.isTruncatable, true);
  assert.ok(collapsedExecSummary.previewText.endsWith('…'));
  assert.ok(collapsedExecSummary.detailedHighlights.length >= 4);

  const expandedExecSummary = computeExecutiveSummaryDisplayState({
    geminiReport: {
      likelyTitle: 'Avengers: Doomsday — Official Teaser Trailer',
      executiveSummary: 'Short summary.',
    },
    isExpanded: true,
  });
  assert.equal(expandedExecSummary.isExpanded, true);
  assert.equal(expandedExecSummary.toggleButtonLabel, 'Collapse Summary');
});

test('Hi-Fi Studio Music Player (258-Song Bundle): validateTrackForQueue, resolveCanonicalSongIdentity, parseLrcString, getActiveLyricIndex, and 258-song catalog', async () => {
  const {
    cleanSongTitleForLyrics,
    resolveCanonicalSongIdentity,
    parseLrcString,
    getActiveLyricIndex,
    getActiveLineProgress,
    scoreLrcLibCandidate,
  } = await import('../audio/songLyrics');
  const {
    isTruncatedPreviewUrl,
    validateTrackForQueue,
    SONG_TRACKS,
    AUDIO_QUALITY_PRESETS,
  } = await import('../audio/MusicPlayer');
  const { IMPORTED_PLAYLIST_TRACKS } = await import('../audio/importedTracks');

  // 1. Verify full 265-song catalog (10 core tracks + 255 imported tracks) and 4 EQ presets
  const totalSongs = SONG_TRACKS.length + IMPORTED_PLAYLIST_TRACKS.length;
  assert.equal(totalSongs, 265);
  assert.equal(AUDIO_QUALITY_PRESETS.length, 4);

  // 2. Audio Completeness & Truncation Validator rejects 30s preview URLs and short clips
  assert.equal(
    isTruncatedPreviewUrl('https://p.scdn.co/mp3-preview/abc123456'),
    true
  );
  assert.equal(
    isTruncatedPreviewUrl('/audio/trap-queen-full.mp3'),
    false
  );

  const validTrackReport = validateTrackForQueue(SONG_TRACKS[0]);
  assert.equal(validTrackReport.valid, true);

  // 3. Canonical track metadata cleaner strips Nightcore/Sped-Up tags and maps uploaders
  assert.equal(
    cleanSongTitleForLyrics('Trap Queen (Nightcore Sped Up TikTok Version)'),
    'Trap Queen'
  );
  const canonicalIdentity = resolveCanonicalSongIdentity(
    'clarity_nightcore',
    'Clarity (Nightcore)',
    'Syrex'
  );
  assert.equal(canonicalIdentity.canonicalTitle, 'Clarity');
  assert.equal(canonicalIdentity.primaryArtist, 'Zedd');

  // 4. LRC parser and real-time active line + word-by-word progress calculator
  const sampleLrc = [
    '[00:00.00] 1738, ayy, I am like hey what is up hello',
    '[00:05.00] Seen your pretty ass soon as you came in the door',
    '[00:10.00] I just wanna chill got a sack for us to roll',
  ].join('\n');
  const parsed = parseLrcString(sampleLrc, 1.0, 222);
  assert.equal(parsed.length, 3);
  assert.equal(parsed[0].timeSec, 0);
  assert.equal(parsed[1].timeSec, 5);

  const activeIdx = getActiveLyricIndex(parsed, 7.5, 0);
  assert.equal(activeIdx, 1);
  const progress = getActiveLineProgress(parsed, activeIdx, 7.5, 0);
  assert.ok(progress > 0.45 && progress < 0.6);

  // 5. Multi-factor canonical LRCLIB candidate scorer
  const scored = scoreLrcLibCandidate(
    {
      trackName: 'Clarity',
      artistName: 'Zedd',
      duration: 271,
      syncedLyrics:
        '[00:00.00] High dive into frozen waves\n[00:08.00] Where the past comes back to life\n[00:16.00] Fight fear for the selfish pain\n[00:24.00] It was worth it every time\n[00:32.00] Hold still right before we crash\n[00:40.00] Cause we both know how this ends',
    },
    canonicalIdentity,
    241
  );
  assert.ok(scored.score > 100);
});

test('Fast-First, Deep-on-Demand Hybrid Search Engine: 64-bit dHash, Hamming distance, black-bar stripping, scene clustering, Tier 0 local fingerprint cache, clue chips, and provenance ranking', async () => {
  const {
    compute64BitDHashFromLuminanceGrid,
    computeDeterministicDHash64,
    computeHammingDistance64,
    computeDHashSimilarityPercent,
    detectBlackBarCropBounds,
    clusterFramesByDHashAndPickSharpest,
    extractClickableClueChips,
    createInitialStreamingPipelineTelemetry,
  } = await import('./searchPrep');
  const { evaluateFingerprintCacheMatch } = await import('./localSearchCache');
  const {
    extractYoutubeVideoId,
    parseHtmlOpenGraphMetadata,
    parsePublishDateToTimestampMs,
    rankAndDeduplicateProvenanceMatches,
  } = await import('../../server/search/thumbnailVerifier');

  // 1. 64-bit dHash from 9x8 luminance grid and Hamming distance
  const ascendingGrid = new Array(72).fill(0).map((_, idx) => idx * 3);
  const descendingGrid = new Array(72).fill(0).map((_, idx) => 255 - idx * 3);
  const hashAsc = compute64BitDHashFromLuminanceGrid(ascendingGrid);
  const hashDesc = compute64BitDHashFromLuminanceGrid(descendingGrid);
  assert.equal(hashAsc.length, 16);
  assert.equal(hashDesc.length, 16);
  assert.equal(computeHammingDistance64(hashAsc, hashAsc), 0);
  assert.equal(computeDHashSimilarityPercent(hashAsc, hashAsc), 100);
  assert.equal(computeHammingDistance64(hashAsc, hashDesc), 64);
  assert.equal(computeDHashSimilarityPercent(hashAsc, hashDesc), 0);

  // 2. Deterministic dHash fallback
  const detHash1 = computeDeterministicDHash64('/sample/frames/doomsday_1.jpg');
  const detHash2 = computeDeterministicDHash64('/sample/frames/doomsday_5.jpg');
  assert.equal(detHash1.length, 16);
  assert.equal(detHash2.length, 16);
  assert.notEqual(detHash1, detHash2);

  // 3. Solid black letterbox / pillar-bar detection & stripping
  const w = 40;
  const h = 30;
  const rgbaWithLetterbox = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const isLetterboxBar = y < 4 || y >= 26;
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const val = isLetterboxBar ? 2 : 140 + ((x + y) % 30);
      rgbaWithLetterbox[idx] = val;
      rgbaWithLetterbox[idx + 1] = val;
      rgbaWithLetterbox[idx + 2] = val;
      rgbaWithLetterbox[idx + 3] = 255;
    }
  }
  const cropBounds = detectBlackBarCropBounds(rgbaWithLetterbox, w, h);
  assert.equal(cropBounds.hasBlackBars, true);
  assert.equal(cropBounds.top, 4);
  assert.equal(cropBounds.croppedHeight, 22);

  // 4. Cluster selected keyframes by dHash similarity and pick only sharpest per scene cluster
  const mockFrames = [
    {
      id: 'f1_blurry',
      timestamp: 10,
      formattedTime: '00:10.0',
      dataUrl: 'data:image/jpeg;base64,a',
      originalDataUrl: 'data:image/jpeg;base64,a',
      width: 1146,
      height: 480,
      originalWidth: 1146,
      originalHeight: 480,
      sizeBytes: 30000,
      sharpnessScore: 60.0,
      selected: true,
      isCropped: false,
      source: 'auto' as const,
      dHash64: 'ffffffffffffffff',
    },
    {
      id: 'f2_sharp_same_cluster',
      timestamp: 12,
      formattedTime: '00:12.0',
      dataUrl: 'data:image/jpeg;base64,b',
      originalDataUrl: 'data:image/jpeg;base64,b',
      width: 1146,
      height: 480,
      originalWidth: 1146,
      originalHeight: 480,
      sizeBytes: 32000,
      sharpnessScore: 92.5,
      selected: true,
      isCropped: false,
      source: 'auto' as const,
      dHash64: 'fffffffffffffffe', // Hamming distance 1 -> same scene cluster
    },
    {
      id: 'f3_distinct_scene',
      timestamp: 45,
      formattedTime: '00:45.0',
      dataUrl: 'data:image/jpeg;base64,c',
      originalDataUrl: 'data:image/jpeg;base64,c',
      width: 1146,
      height: 480,
      originalWidth: 1146,
      originalHeight: 480,
      sizeBytes: 35000,
      sharpnessScore: 81.0,
      selected: true,
      isCropped: false,
      source: 'auto' as const,
      dHash64: '0000000000000000', // Hamming distance 63 -> distinct cluster
    },
  ];

  const clusteredAuto = clusterFramesByDHashAndPickSharpest({
    frames: mockFrames,
    mode: 'auto',
    hammingClusterThreshold: 10,
  });
  assert.equal(clusteredAuto.length, 2);
  assert.equal(clusteredAuto[0].frame.id, 'f2_sharp_same_cluster');
  assert.equal(clusteredAuto[1].frame.id, 'f3_distinct_scene');

  // 5. Tier 0 Local Instant Fingerprint Index match evaluation
  const mockGeminiReport = {
    likelyTitle: 'Avengers: Doomsday — Official Trailer',
    likelyCreatorOrSource: 'Marvel Studios',
    confidenceLevel: 'High' as const,
    confidenceScore: 96,
    executiveSummary: 'Directed by @Russo_Brothers.',
    visibleTextAndLogos: ['MARVEL STUDIOS · AVENGERS: DOOMSDAY', 'DECEMBER 2026'],
    spokenQuotesOrLyrics: ['Every timeline you fought to save leads to the same throne.'],
    extractedHandles: ['@MarvelStudios', '@Russo_Brothers'],
    visualClues: {
      peopleOrCharacters: ['Victor von Doom / Doctor Doom'],
      locationsOrSettings: [],
      mediaOrGameElements: [],
    },
    searchQueriesSuggested: [],
    groundedLinks: [],
    analyzedWithVideoAudio: true,
  };

  const cacheEntries = [
    {
      id: 'fp_doomsday',
      videoFilename: 'marvel_doomsday_trailer.mp4',
      cachedAt: '2026-11-29T00:00:00Z',
      frameDHashes: ['ffffffffffffffff', '0000000000000000'],
      primaryDHash: 'ffffffffffffffff',
      geminiReport: mockGeminiReport,
      lensMatches: [],
      hybridMode: 'auto' as const,
    },
  ];
  const tier0Hit = evaluateFingerprintCacheMatch({
    queryDHashes: ['fffffffffffffffe'],
    entries: cacheEntries,
    maxHammingThreshold: 10,
  });
  assert.equal(tier0Hit.hit, true);
  assert.equal(tier0Hit.minHammingDistance, 1);
  assert.ok(tier0Hit.similarityPercent >= 98);
  assert.equal(tier0Hit.entry?.geminiReport.likelyTitle, 'Avengers: Doomsday — Official Trailer');

  // 6. Clickable Clue Chips extraction (OCR text, spoken quotes, @handles)
  const clueChips = extractClickableClueChips(mockGeminiReport);
  assert.ok(clueChips.length >= 5);
  assert.ok(clueChips.some((c) => c.category === 'handle' && c.text === '@MarvelStudios'));
  assert.ok(clueChips.some((c) => c.category === 'ocr' && c.text.includes('MARVEL STUDIOS')));
  assert.ok(clueChips.some((c) => c.category === 'quote' && c.query.startsWith('"')));

  // 7. YouTube ID, OpenGraph metadata parsing, and Provenance Ranking ("Earliest Known Source" & "Most Frames Matched")
  assert.equal(
    extractYoutubeVideoId('https://www.youtube.com/watch?v=Wb8Tq_HD4E8'),
    'Wb8Tq_HD4E8'
  );
  const ogParsed = parseHtmlOpenGraphMetadata(
    '<html><head><meta property="og:image" content="https://cdn.marvel.com/doomsday.jpg" /><meta property="article:published_time" content="2026-07-26T12:00:00Z" /></head></html>',
    'https://www.marvel.com/movies/avengers-doomsday'
  );
  assert.equal(ogParsed.ogImageUrl, 'https://cdn.marvel.com/doomsday.jpg');
  assert.equal(ogParsed.publishedDate, '2026-07-26T12:00:00Z');
  assert.ok((parsePublishDateToTimestampMs('2026-07-26') || 0) > 0);

  const rankedProvenance = rankAndDeduplicateProvenanceMatches({
    totalFrames: 6,
    matches: [
      {
        url: 'https://www.reddit.com/r/MarvelStudios/comments/doomsday',
        normalizedUrl: 'reddit.com/r/marvelstudios/comments/doomsday',
        title: 'Reddit Breakdown',
        domain: 'reddit.com',
        platform: 'Reddit',
        thumbnail: '',
        hits: 3,
        totalFrames: 6,
        matchedTimestamps: ['00:28.0', '00:48.0', '01:05.0'],
        matchedFrameIds: ['f1', 'f2', 'f3'],
        bestPosition: 2,
        publishedDate: '2026-07-28',
        verifiedVisualMatchPercent: 90,
      },
      {
        url: 'https://www.youtube.com/watch?v=Wb8Tq_HD4E8',
        normalizedUrl: 'youtube.com/watch?v=Wb8Tq_HD4E8',
        title: 'Official Marvel Trailer',
        domain: 'youtube.com',
        platform: 'YouTube',
        thumbnail: '',
        hits: 6,
        totalFrames: 6,
        matchedTimestamps: ['00:28.0', '00:48.0', '01:05.0', '01:26.0', '01:50.0', '02:18.0'],
        matchedFrameIds: ['f1', 'f2', 'f3', 'f4', 'f5', 'f6'],
        bestPosition: 1,
        publishedDate: '2026-07-26',
        verifiedVisualMatchPercent: 98,
      },
    ],
  });

  assert.equal(rankedProvenance.length, 2);
  assert.equal(rankedProvenance[0].url, 'https://www.youtube.com/watch?v=Wb8Tq_HD4E8');
  assert.equal(rankedProvenance[0].isEarliestKnownSource, true);
  assert.equal(rankedProvenance[0].isMostFramesMatched, true);

  // 8. Initial 4-stage streaming telemetry helper
  const initTel = createInitialStreamingPipelineTelemetry('auto');
  assert.equal(initTel.stages.length, 4);
  assert.equal(initTel.stages[0].id, 'local_cache');
  assert.equal(initTel.stages[3].id, 'tier2_deep');
});

test('Describe & Match Engine: buildDeterministicDescriptionSearchResult and computeSearchProgressStepInfo with isDescriptionSearch', () => {
  const doomDescResult = buildDeterministicDescriptionSearchResult({
    description: 'Man in a green hooded cloak removing a silver metallic mask on a stage',
    subjectCategory: 'person_character',
    eraOrYearHint: '2024–2026',
    quoteOrDialogueHint: 'New mask, same task',
  });
  assert.ok(doomDescResult.report.likelyTitle.includes('Doctor Doom'));
  assert.equal(doomDescResult.report.confidenceLevel, 'High');
  assert.ok(doomDescResult.candidateEntities.length >= 3);
  assert.equal(doomDescResult.candidateEntities[0].confidencePercent, 98);
  assert.ok(doomDescResult.matches.length >= 3);

  const customObjectResult = buildDeterministicDescriptionSearchResult({
    description: 'Vintage silver Sony Walkman cassette player with orange foam headphones',
    subjectCategory: 'object_product',
    eraOrYearHint: '1979',
    visualDetailsHint: 'Brushed aluminum body with orange hot-line button',
  });
  assert.ok(customObjectResult.report.likelyTitle.length > 5);
  assert.ok(customObjectResult.candidateEntities.length >= 3);
  assert.ok(customObjectResult.matches.length >= 4);

  const descProgressInfo = computeSearchProgressStepInfo({
    progressPercent: 45,
    isDescriptionSearch: true,
  });
  assert.equal(descProgressInfo.currentStepNumber, 2);
  assert.equal(descProgressInfo.steps[0].shortLabel, '1. Parse Traits');
  assert.equal(descProgressInfo.steps[1].shortLabel, '2. Entity & Quote Match');
});










