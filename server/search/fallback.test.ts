import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFreeWebFallbackQuery,
  buildFreeWebFallbackReport,
} from './pipeline';
import {
  resetVisionRateLimitCooldown,
  triggerVisionRateLimitCooldown,
} from './videoClassifier';
import {
  classifyGeminiBannerMode,
  parseCooldownSecondsFromMessage,
} from '../../src/components/results/GeminiPausedFallbackBanner';
import { buildImageOriginFallbackMetadata } from './imageOriginPipeline';
import { estimateLocalStorageCacheStats } from '../../src/utils/localSearchCache';
import {
  isFakeGenericSearchUrl,
  normalizeImageMatchKey,
} from '../../src/components/image/imagePanelHelpers';
import type { FreeProviderSearchItem } from './freeProviders';

test('buildFreeWebFallbackQuery prefers pivotClue and strips codec/resolution tokens', () => {
  assert.equal(
    buildFreeWebFallbackQuery('interstellar_docking_1080p_h264_final.mp4', 'no time for caution'),
    'no time for caution'
  );
  assert.equal(
    buildFreeWebFallbackQuery('Interstellar.Docking.Scene_1440p_HEVC_copy.mp4'),
    'Interstellar Docking Scene'
  );
  assert.equal(buildFreeWebFallbackQuery('clip_1080p_final.mp4'), '');
});

test('buildFreeWebFallbackReport detects rate-limit cooldown and deduplicates free web links', () => {
  resetVisionRateLimitCooldown();
  triggerVisionRateLimitCooldown(Date.now(), 25_000);

  const freeWebItems: FreeProviderSearchItem[] = [
    {
      title: 'Wikipedia Overview',
      url: 'https://en.wikipedia.org/wiki/Interstellar_(film)',
      snippet: 'Film overview',
      isVideo: false,
      engine: 'duckduckgo',
      engines: ['duckduckgo'],
      enginesMatched: ['duckduckgo'],
      displayDomain: 'en.wikipedia.org',
    },
    {
      title: 'Interstellar Docking Scene YouTube',
      url: 'https://www.youtube.com/watch?v=a3lcJJCWJRg',
      snippet: 'Official scene',
      isVideo: true,
      engine: 'duckduckgo',
      engines: ['duckduckgo'],
      enginesMatched: ['duckduckgo'],
      displayDomain: 'youtube.com',
    },
    {
      title: 'Duplicate YouTube Entry',
      url: 'https://www.youtube.com/watch?v=a3lcJJCWJRg',
      snippet: 'Duplicate',
      isVideo: true,
      engine: 'reddit',
      engines: ['reddit'],
      enginesMatched: ['reddit'],
      displayDomain: 'youtube.com',
    },
  ];

  const result = buildFreeWebFallbackReport({
    geminiErrorMessage: '429 RESOURCE_EXHAUSTED quota exceeded',
    videoFilename: 'interstellar_docking_1080p.mp4',
    frameCount: 4,
    rawVisualMatches: [],
    freeWebItems,
    safeSearchOff: false,
  });

  assert.match(result.fallbackReason, /rate limit/i);
  assert.match(result.fallbackReason, /paused for \d+s/i);
  assert.equal(result.groundedLinks.length, 2);
  // Wikipedia should be deprioritized behind non-wiki sources
  assert.equal(result.groundedLinks[0].domain, 'youtube.com');
  assert.equal(result.parsed.confidenceScore, 48);
  assert.equal(result.parsed.confidenceLevel, 'Exploratory');

  resetVisionRateLimitCooldown();
});

test('buildFreeWebFallbackReport handles offline state with no matches honestly', () => {
  resetVisionRateLimitCooldown();

  const result = buildFreeWebFallbackReport({
    geminiErrorMessage: 'ECONNREFUSED network offline',
    videoFilename: 'unknown_clip.mp4',
    frameCount: 2,
    rawVisualMatches: [],
    freeWebItems: [],
    safeSearchOff: false,
  });

  assert.match(result.fallbackReason, /unavailable or offline/i);
  assert.equal(result.groundedLinks.length, 0);
  assert.equal(result.parsed.confidenceScore, 30);
  assert.equal(result.parsed.likelyTitle, 'Gemini Paused — Free Web Fallback Active');
});

test('classifyGeminiBannerMode and parseCooldownSecondsFromMessage classify states accurately', () => {
  assert.equal(classifyGeminiBannerMode('429 RESOURCE_EXHAUSTED — paused for 42s'), 'paused');
  assert.equal(classifyGeminiBannerMode('Gemini temporarily paused during rate limit cooldown'), 'paused');
  assert.equal(classifyGeminiBannerMode('Failed to fetch — network offline'), 'offline');
  assert.equal(classifyGeminiBannerMode('Service unavailable (missing config)'), 'offline');
  assert.equal(classifyGeminiBannerMode('Unexpected JSON parsing failure'), 'error');

  assert.equal(parseCooldownSecondsFromMessage('Resumes in 35s after cooldown'), 35);
  assert.equal(parseCooldownSecondsFromMessage('Wait 12 seconds before retrying'), 12);
  assert.equal(parseCooldownSecondsFromMessage('No timer present'), 0);
  assert.equal(parseCooldownSecondsFromMessage('Wait 9999s'), 600);
});

test('buildImageOriginFallbackMetadata formats paused and offline fallback reasons accurately', () => {
  assert.deepEqual(
    buildImageOriginFallbackMetadata({
      rateLimited: false,
      cooldownRemainingMs: 0,
      visualMatchCount: 3,
      freeFallbackCount: 0,
    }),
    { fallbackUsed: false }
  );

  const paused = buildImageOriginFallbackMetadata({
    rateLimited: true,
    cooldownRemainingMs: 18_200,
    visualMatchCount: 2,
    freeFallbackCount: 4,
  });
  assert.equal(paused.fallbackUsed, true);
  assert.match(paused.fallbackReason || '', /paused for 19s/i);
  assert.match(paused.fallbackReason || '', /6 matches/i);

  const offline = buildImageOriginFallbackMetadata({
    rateLimited: false,
    geminiErrorMsg: 'Gemini unavailable',
    cooldownRemainingMs: 0,
    visualMatchCount: 0,
    freeFallbackCount: 0,
  });
  assert.equal(offline.fallbackUsed, true);
  assert.match(offline.fallbackReason || '', /unavailable or offline/i);
});

test('estimateLocalStorageCacheStats separates clearable caches from user settings', () => {
  const fakeEntries: Array<[string, string]> = [
    ['frametrace_dhash_index_fallback_v1', '[{"id":"a"}]'],
    ['frametrace_describe_cache_v2', '{"items":[]}'],
    ['frametrace_global_safe_mode', 'true'],
    ['frametrace_retention_policy', 'keep_all'],
  ];
  const fakeStorage = {
    length: fakeEntries.length,
    key: (i: number) => fakeEntries[i]?.[0] ?? null,
    getItem: (k: string) => fakeEntries.find(([ek]) => ek === k)?.[1] ?? null,
  };

  const stats = estimateLocalStorageCacheStats(fakeStorage);
  assert.equal(stats.totalKeys, 4);
  assert.equal(stats.cacheKeys.length, 2);
  assert.ok(stats.cacheKeys.includes('frametrace_dhash_index_fallback_v1'));
  assert.ok(stats.cacheKeys.includes('frametrace_describe_cache_v2'));
  assert.ok(!stats.cacheKeys.includes('frametrace_global_safe_mode'));
  assert.ok(stats.cacheBytes > 0 && stats.totalBytes > stats.cacheBytes);
});

test('imagePanelHelpers normalize match keys and reject fake generic search links', () => {
  assert.equal(
    normalizeImageMatchKey('https://www.reddit.com/r/movies/comments/abc/#top/'),
    'reddit.com/r/movies/comments/abc'
  );
  assert.equal(isFakeGenericSearchUrl('https://www.google.com/search?q=test'), true);
  assert.equal(isFakeGenericSearchUrl('https://www.reddit.com/r/movies/comments/abc'), false);
});
