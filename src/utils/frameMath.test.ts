import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateAndRankLensMatches,
  buildMarkdownReport,
  buildSessionExportJson,
  classifyPlatform,
  computeAutoExtractTimestamps,
  enforceHistoryRetentionPolicy,
  evaluateFrameSharpness,
  filterHistoryItems,
  formatTimestamp,
  formatVideoMetadataSummary,
  getHighContrastVideoFilter,
  inferVideoMimeType,
  parseFormattedTimestampToSeconds,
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

test('buildMarkdownReport generates clean markdown output with Gemini and Lens sections', () => {
  const md = buildMarkdownReport({
    videoFilename: 'mystery_clip.mp4',
    frameCount: 4,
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

