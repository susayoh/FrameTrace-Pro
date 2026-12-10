import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fetchDuckDuckGoVideos,
  fetchYouTubeDataApiVideos,
} from './freeProviders';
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

test('runQaFusionPipeline fixes Vimeo/Dailymotion 2-card starvation when nonVimeoDmCount < 4 and matches title + snippet', () => {
  // Only 1 non-Vimeo/DM result + 5 Dailymotion results where keywords appear across title + snippet
  const sparsePool = [
    {
      title: 'Samurai Champloo Opening Creditless',
      url: 'https://www.youtube.com/watch?v=4OuRajFzMYI',
      snippet: 'Nujabes Battlecry HD',
      thumbnail: 'https://i.ytimg.com/vi/4OuRajFzMYI/hqdefault.jpg',
      displayDomain: 'youtube.com',
      engine: 'youtube',
    },
    ...Array.from({ length: 5 }, (_, idx) => ({
      title: `Episode ${idx + 1} Full HD Stream`,
      url: `https://www.dailymotion.com/video/x8samurai${idx + 1}`,
      snippet: `Samurai Champloo classic anime episode ${idx + 1} soundtrack`,
      thumbnail: `https://www.dailymotion.com/thumbnail/video/x8samurai${idx + 1}`,
      displayDomain: 'dailymotion.com',
      engine: 'dailymotion',
    })),
  ];

  const outcome = runQaFusionPipeline(sparsePool, {
    query: 'samurai champloo episode',
    tab: 'videos',
    isVideoSearch: true,
    safeSearchOff: false,
  });

  // Because nonVimeoDmCount is 1 (< 4), all 5 Dailymotion items should survive (up to 12 cap)
  // AND snippet matching ensures "Episode N Full HD Stream" with snippet "Samurai Champloo..." is not wiped out!
  assert.equal(outcome.items.length, 6);

  // Verify permanent minor safety guard remains 100% active
  assert.equal(
    isBlockedByPermanentMinorSafetyGuard(
      { title: 'loli anime clip', url: 'https://example.com/v1' },
      'anime clip'
    ),
    true
  );
});
