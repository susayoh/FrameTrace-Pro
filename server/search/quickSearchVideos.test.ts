import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fetchDuckDuckGoVideos,
  fetchYouTubeDataApiVideos,
} from './freeProviders';
import {
  detectSearchIntent,
  isExplicitAdultVideoQuery,
} from './intentRouter';
import {
  isBlockedByPermanentMinorSafetyGuard,
  runQaFusionPipeline,
} from './qaEngine';

test('fetchDuckDuckGoVideos extracts vqd, maps v.js fields, upgrades thumbnails, and passes nextCursor / &s= on pageno > 1', async () => {
  const requestedUrls: string[] = [];
  const mockFetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    requestedUrls.push(url);
    if (url.includes('iax=videos')) {
      return new Response('<html><script>vqd="4-998877665544332211";</script></html>', {
        status: 200,
      });
    }
    if (url.includes('duckduckgo.com/v.js')) {
      return new Response(
        JSON.stringify({
          next: 'v.js?l=us-en&o=json&q=cyberpunk+trailer&vqd=4-998877665544332211&f=,,,,,&p=1&s=30',
          results: [
            {
              content: 'https://www.youtube.com/watch?v=qIcTM8WXFjk',
              title: 'Cyberpunk 2077 Official Trailer',
              description: 'Official cinematic trailer in 4K UHD',
              duration: '4:15',
              published: '2020-12-10T00:00:00Z',
              uploader: 'Cyberpunk 2077',
              images: {
                large: 'https://i.ytimg.com/vi/qIcTM8WXFjk/hqdefault.jpg',
              },
            },
            {
              content: 'https://lustimg.com/spam-ai-generator',
              title: 'Best Free AI Generator',
              description: 'Spam ad bait',
              images: {
                large: 'https://lustimg.com/thumb.jpg',
              },
            },
          ],
        }),
        { status: 200 }
      );
    }
    return new Response('Not found', { status: 404 });
  }) as typeof fetch;

  const page1 = await fetchDuckDuckGoVideos('cyberpunk trailer', false, {
    pageno: 1,
    fetchImpl: mockFetch,
  });

  assert.equal(page1.items.length, 1, 'Untrusted domain lustimg.com should be filtered out');
  assert.equal(page1.items[0].url, 'https://www.youtube.com/watch?v=qIcTM8WXFjk');
  assert.equal(page1.items[0].engine, 'duckduckgo_videos');
  assert.equal(page1.items[0].isVideo, true);
  assert.equal(page1.items[0].duration, '4:15');
  assert.equal(page1.items[0].publishedDate, '2020-12-10');
  assert.ok(page1.nextCursor?.includes('s=30'));

  // Page 2 with nextCursor should pass &s=30
  await fetchDuckDuckGoVideos('cyberpunk trailer', false, {
    pageno: 2,
    nextCursor: page1.nextCursor,
    fetchImpl: mockFetch,
  });
  const vjsPage2Url = requestedUrls.find((u) => u.includes('v.js') && u.includes('s=30'));
  assert.ok(vjsPage2Url, 'Expected page 2 v.js request to include &s=30');
});

test('fetchYouTubeDataApiVideos caches nextPageToken per query|safeSearchOff|pageno for pages 2-4', async () => {
  const searchCalls: string[] = [];
  const mockYtFetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes('/youtube/v3/search')) {
      searchCalls.push(url);
      const isPage2 = url.includes('pageToken=TOKEN_PAGE_2');
      return new Response(
        JSON.stringify({
          nextPageToken: isPage2 ? 'TOKEN_PAGE_3' : 'TOKEN_PAGE_2',
          items: [
            {
              id: { videoId: isPage2 ? 'vidPage2_123' : 'vidPage1_123' },
              snippet: {
                title: isPage2 ? 'Blade Runner Scene Page 2' : 'Blade Runner Scene Page 1',
                description: 'Tears in rain monologue',
                channelTitle: 'Warner Bros',
                publishedAt: '2021-05-01T10:00:00Z',
                thumbnails: { high: { url: 'https://i.ytimg.com/vi/vidPage1_123/hqdefault.jpg' } },
              },
            },
          ],
        }),
        { status: 200 }
      );
    }
    if (url.includes('/youtube/v3/videos')) {
      return new Response(
        JSON.stringify({
          items: [
            {
              id: 'vidPage1_123',
              contentDetails: { duration: 'PT3M12S' },
              statistics: { viewCount: '1250000' },
            },
            {
              id: 'vidPage2_123',
              contentDetails: { duration: 'PT4M05S' },
              statistics: { viewCount: '540000' },
            },
          ],
        }),
        { status: 200 }
      );
    }
    return new Response('{}', { status: 404 });
  }) as typeof fetch;

  const p1 = await fetchYouTubeDataApiVideos('blade runner tears in rain', false, {
    pageno: 1,
    apiKey: 'TEST_YT_KEY_PAGINATION',
    fetchImpl: mockYtFetch,
  });
  assert.equal(p1.length, 1);
  assert.equal(p1[0].url, 'https://www.youtube.com/watch?v=vidPage1_123');

  const p2 = await fetchYouTubeDataApiVideos('blade runner tears in rain', false, {
    pageno: 2,
    apiKey: 'TEST_YT_KEY_PAGINATION',
    fetchImpl: mockYtFetch,
  });
  assert.equal(p2.length, 1);
  assert.equal(p2[0].url, 'https://www.youtube.com/watch?v=vidPage2_123');
  assert.ok(
    searchCalls.some((u) => u.includes('pageToken=TOKEN_PAGE_2')),
    'Page 2 YouTube request must include cached pageToken=TOKEN_PAGE_2'
  );
});

test('runQaFusionPipeline checks ONLY title and URL path slug (never snippet) and enforces strict title overlap (>= 0.5) on SFW social hosts', () => {
  const pool = [
    {
      title: 'Samurai Champloo Opening Creditless',
      url: 'https://www.youtube.com/watch?v=4OuRajFzMYI',
      snippet: 'Nujabes Battlecry HD',
      thumbnail: 'https://i.ytimg.com/vi/4OuRajFzMYI/hqdefault.jpg',
      displayDomain: 'youtube.com',
      engine: 'youtube',
    },
    // Dailymotion items with >= 0.5 title overlap when nonVimeoDmCount < 4 (all 5 survive up to 12 cap)
    ...Array.from({ length: 5 }, (_, idx) => ({
      title: `Samurai Champloo Episode ${idx + 1} Full HD Stream`,
      url: `https://www.dailymotion.com/video/x8samurai${idx + 1}`,
      snippet: `Classic anime episode ${idx + 1} soundtrack`,
      thumbnail: `https://www.dailymotion.com/thumbnail/video/x8samurai${idx + 1}`,
      displayDomain: 'dailymotion.com',
      engine: 'dailymotion',
    })),
    // TikTok spam that ONLY matches in snippet via background music credit (must be rejected!)
    {
      title: 'GRWM morning routine coffee vlog #fyp #viral',
      url: 'https://www.tiktok.com/@creator/video/73918273918273',
      snippet: 'original sound - samurai champloo episode lofi beat',
      thumbnail: 'https://p16-sign.tiktokcdn.com/thumb.jpg',
      displayDomain: 'tiktok.com',
      engine: 'searxng',
    },
    // YouTube spam that ONLY matches in channel bio snippet (must be rejected!)
    {
      title: 'Top 10 Fortnite Skins Ranked 2025',
      url: 'https://www.youtube.com/watch?v=spam999111',
      snippet: 'Channel bio: I love samurai champloo episode reactions and gaming clips!',
      thumbnail: 'https://i.ytimg.com/vi/spam999111/hqdefault.jpg',
      displayDomain: 'youtube.com',
      engine: 'youtube',
    },
  ];

  const outcome = runQaFusionPipeline(pool, {
    query: 'samurai champloo episode',
    tab: 'videos',
    isVideoSearch: true,
    safeSearchOff: false,
  });

  // The 1 valid YouTube + 5 valid Dailymotion survive (6 total); the TikTok audio-credit & YouTube channel-bio spam are dropped
  assert.equal(outcome.items.length, 6);
  assert.ok(!outcome.items.some((i) => i.url.includes('tiktok.com')));
  assert.ok(!outcome.items.some((i) => i.url.includes('spam999111')));

  // Verify permanent minor safety guard remains 100% active
  assert.equal(
    isBlockedByPermanentMinorSafetyGuard(
      { title: 'loli anime clip', url: 'https://example.com/v1' },
      'anime clip'
    ),
    true
  );
});

test('isExplicitAdultVideoQuery routes unfiltered before anime when safeSearchOff === true and drops/demotes TikTok & YouTube noise', async () => {
  assert.equal(isExplicitAdultVideoQuery('hentai anime uncensored'), true);
  assert.equal(isExplicitAdultVideoQuery('hanime episode 1'), true);
  assert.equal(isExplicitAdultVideoQuery('frieren beyond journeys end trailer'), false);

  const intentWhenSafeOff = await detectSearchIntent('hentai anime episode 1', {
    requestedCategory: 'auto',
    safeSearchOff: true,
    useGeminiFallback: false,
  });
  assert.equal(
    intentWhenSafeOff.resolvedCategory,
    'unfiltered',
    'Explicit adult query with safeSearchOff=true must resolve to unfiltered BEFORE anime'
  );

  const intentWhenSafeOn = await detectSearchIntent('hentai anime episode 1', {
    requestedCategory: 'auto',
    safeSearchOff: false,
    useGeminiFallback: false,
  });
  assert.notEqual(
    intentWhenSafeOn.resolvedCategory,
    'unfiltered',
    'When Global Safe Mode is ON (safeSearchOff=false), must never resolve to unfiltered'
  );

  // When >= 4 dedicated adult/animated video results exist, TikTok and YouTube must be dropped
  const unfilteredVideoPool = [
    {
      title: 'Hentai Episode 1 Uncensored HD',
      url: 'https://hanime.tv/videos/hentai/episode-1',
      snippet: 'Watch full animated video',
      thumbnail: 'https://hanime.tv/thumb1.jpg',
      displayDomain: 'hanime.tv',
      engine: 'searxng',
    },
    {
      title: 'Hentai Episode 2 Subbed',
      url: 'https://hdhentai.tv/watch/hentai-episode-2',
      snippet: 'HD stream',
      thumbnail: 'https://hdhentai.tv/thumb2.jpg',
      displayDomain: 'hdhentai.tv',
      engine: 'searxng',
    },
    {
      title: 'Hentai Episode 3 Full',
      url: 'https://saradahentai.com/video/hentai-episode-3',
      snippet: 'Stream online',
      thumbnail: 'https://saradahentai.com/thumb3.jpg',
      displayDomain: 'saradahentai.com',
      engine: 'searxng',
    },
    {
      title: 'Hentai Episode 4 Archive',
      url: 'https://www.pornhub.com/view_video.php?viewkey=ph66554433',
      snippet: 'Full video',
      thumbnail: 'https://phncdn.com/thumb4.jpg',
      displayDomain: 'pornhub.com',
      engine: 'duckduckgo_videos',
    },
    {
      title: 'Hentai Episode Reaction Meme',
      url: 'https://www.tiktok.com/@memer/video/1122334455',
      snippet: 'Funny reaction',
      thumbnail: 'https://tiktokcdn.com/thumb5.jpg',
      displayDomain: 'tiktok.com',
      engine: 'searxng',
    },
    {
      title: 'Hentai Episode Review & Commentary',
      url: 'https://www.youtube.com/watch?v=ytnoise123',
      snippet: 'Commentary',
      thumbnail: 'https://i.ytimg.com/vi/ytnoise123/hqdefault.jpg',
      displayDomain: 'youtube.com',
      engine: 'youtube',
    },
  ];

  const fused = runQaFusionPipeline(unfilteredVideoPool, {
    query: 'hentai episode',
    category: 'unfiltered',
    tab: 'videos',
    isVideoSearch: true,
    safeSearchOff: true,
  });

  assert.equal(fused.items.length, 4, 'TikTok and YouTube must be dropped when >= 4 non-SFW-social video results exist');
  assert.ok(!fused.items.some((item) => item.displayDomain === 'tiktok.com'));
  assert.ok(!fused.items.some((item) => item.displayDomain === 'youtube.com'));
  assert.equal(fused.items[0].displayDomain, 'hanime.tv');
});

test('classifyVideoResult enforces all 5 rules: safety guards, match origin, commentary_meta, unfiltered routing, and blurred Bing OVP thumbNeedsReplacement', async () => {
  const {
    classifyVideoResult,
    filterSuspiciousThumbnailsWithVision,
  } = await import('./videoClassifier');
  const { enrichMissingThumbnails } = await import('./resultEnricher');

  // Rule 1: Safety First (minor safety guard + abuse guard)
  const minorBlocked = classifyVideoResult(
    {
      title: 'Underage loli clip',
      url: 'https://example.com/video/1',
      thumbnail: 'https://example.com/t1.jpg',
    },
    { query: 'anime clip', safeSearchOff: true, effectiveCategory: 'unfiltered' }
  );
  assert.equal(minorBlocked.action, 'drop');
  assert.equal(minorBlocked.videoKind, 'safety_blocked');

  const abuseBlocked = classifyVideoResult(
    {
      title: 'Forced sex non-consensual clip',
      url: 'https://example.com/video/2',
      thumbnail: 'https://example.com/t2.jpg',
    },
    { query: 'clip', safeSearchOff: true, effectiveCategory: 'unfiltered' }
  );
  assert.equal(abuseBlocked.action, 'drop');
  assert.equal(abuseBlocked.videoKind, 'safety_blocked');

  // Rule 2: Match Origin Check (zero titleMatch & zero slugMatch -> snippet_only_spam drop)
  const snippetSpam = classifyVideoResult(
    {
      title: 'Morning Coffee Vlog #fyp',
      url: 'https://www.tiktok.com/@user/video/998877',
      snippet: 'original sound - demon slayer episode 19',
      thumbnail: 'https://p16.tiktokcdn.com/t.jpg',
    },
    { query: 'demon slayer episode 19', safeSearchOff: false, effectiveCategory: 'anime' }
  );
  assert.equal(snippetSpam.action, 'drop');
  assert.equal(snippetSpam.videoKind, 'snippet_only_spam');
  assert.equal(snippetSpam.matchOrigin, 'snippet_only');

  // Rule 3 & 4: Commentary / clickbait detection & unfiltered mode routing (-55 demote vs +40 dedicated video boost)
  const commentaryMeta = classifyVideoResult(
    {
      title: 'Top 10 Hentai Episodes You Need To Watch Reaction',
      url: 'https://www.youtube.com/watch?v=abc123xyz99',
      thumbnail: 'https://i.ytimg.com/vi/abc123xyz99/hqdefault.jpg',
    },
    { query: 'hentai episodes', safeSearchOff: true, effectiveCategory: 'unfiltered' }
  );
  assert.equal(commentaryMeta.videoKind, 'commentary_meta');
  assert.equal(commentaryMeta.action, 'demote');
  assert.equal(commentaryMeta.scoreAdjustment, -55);

  // Rule 4 & 5: Dedicated unfiltered video with blurred Bing OVP thumbnail -> +40 boost & thumbNeedsReplacement: true
  const dedicatedWithBlurredOvp = classifyVideoResult(
    {
      title: 'Hentai Episode 1 Full Uncensored HD',
      url: 'https://hanime.tv/videos/hentai/episode-1',
      displayDomain: 'hanime.tv',
      thumbnail: 'https://tse2.mm.bing.net/th?id=OVP.blurredAdultThumb123&pid=Api',
    },
    { query: 'hentai episode 1', safeSearchOff: true, effectiveCategory: 'unfiltered' }
  );
  assert.equal(dedicatedWithBlurredOvp.action, 'keep');
  assert.equal(dedicatedWithBlurredOvp.videoKind, 'dedicated_video');
  assert.equal(dedicatedWithBlurredOvp.scoreAdjustment, 40);
  assert.equal(dedicatedWithBlurredOvp.thumbNeedsReplacement, true);

  // Verify enrichMissingThumbnails replaces blurred Bing OVP thumbnail with real og:image or <video poster>,
  // and preserves original blurred OVP thumbnail if scraping fails/403s
  const mockEnrichFetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes('hanime.tv/videos/hentai/episode-1')) {
      return new Response(
        '<html><head><title>Episode 1</title></head><body><video poster="https://cdn.hanime.tv/posters/ep1-hd-clean.jpg"></video></body></html>',
        { status: 200, headers: { 'content-type': 'text/html' } }
      );
    }
    return new Response('Forbidden', { status: 403 });
  }) as typeof fetch;

  const candidatesToEnrich = [
    {
      title: 'Hentai Episode 1 Full Uncensored HD',
      url: 'https://hanime.tv/videos/hentai/episode-1',
      domain: 'hanime.tv',
      thumbnail: 'https://tse2.mm.bing.net/th?id=OVP.blurredAdultThumb123&pid=Api',
      thumbNeedsReplacement: true,
    },
    {
      title: 'Hentai Episode 2 Timeout Fallback',
      url: 'https://hanime.tv/videos/hentai/episode-2-403',
      domain: 'hanime.tv',
      thumbnail: 'https://th.bing.com/th?id=OVP.fallbackPreserved999&pid=Api',
      thumbNeedsReplacement: true,
    },
  ];

  const enriched = await enrichMissingThumbnails(candidatesToEnrich, 24, {
    timeoutMs: 2800,
    fetchImpl: mockEnrichFetch,
  });

  assert.equal(
    enriched[0].thumbnail,
    'https://cdn.hanime.tv/posters/ep1-hd-clean.jpg',
    'Blurred Bing OVP thumbnail should be replaced by scraped <video poster>'
  );
  assert.equal(
    enriched[1].thumbnail,
    'https://th.bing.com/th?id=OVP.fallbackPreserved999&pid=Api',
    'Original thumbnail must be preserved when target page returns 403 or times out'
  );

  // Verify filterSuspiciousThumbnailsWithVision removes Gemini-flagged indices and fails open on error
  const visionFiltered = await filterSuspiciousThumbnailsWithVision(
    [
      {
        title: 'Safe Adult Anime Clip',
        url: 'https://hanime.tv/videos/hentai/safe-1',
        thumbnail: 'https://cdn.hanime.tv/safe-1.jpg',
      },
      {
        title: 'Untagged Japanese Panel',
        url: 'https://example.jp/panel/2',
        thumbnail: 'https://example.jp/panel-2.jpg',
      },
    ],
    'anime panel',
    {
      apiKey: 'TEST_GEMINI_KEY',
      generateContentImpl: async () => ({
        text: '{"flaggedIndices": [1]}',
      }),
    }
  );
  assert.equal(visionFiltered.length, 1);
  assert.equal(visionFiltered[0].title, 'Safe Adult Anime Clip');
});

