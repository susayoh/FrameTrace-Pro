import test from 'node:test';
import assert from 'node:assert/strict';
import {
  countDescriptionWords,
  executeMultiEngineDescriptionSerpSearch,
  formatOutgoingQueryForEngine,
  isEncyclopediaOrBioUrl,
  parseGoogleVideosSerpResponse,
  parseGoogleWebSerpResponse,
  parseYandexWebSerpResponse,
} from './descriptionSearch';

test('formatOutgoingQueryForEngine strips site:/-site: operators and handles encyclopedia exclusion strictly in post-processing', () => {
  const gvQuery = formatOutgoingQueryForEngine({
    baseQuery: 'Doctor Doom mask reveal trailer -site:wikipedia.org -site:imdb.com',
    engine: 'google_videos',
    excludeEncyclopedia: true,
  });
  assert.equal(
    gvQuery,
    'Doctor Doom mask reveal trailer'
  );

  const unfilteredQuery = formatOutgoingQueryForEngine({
    baseQuery: 'Doctor Doom mask reveal trailer',
    engine: 'google_videos',
    excludeEncyclopedia: false,
  });
  assert.equal(unfilteredQuery, 'Doctor Doom mask reveal trailer');

  assert.equal(isEncyclopediaOrBioUrl('https://en.wikipedia.org/wiki/Doctor_Doom'), true);
  assert.equal(isEncyclopediaOrBioUrl('https://commons.wikimedia.org/wiki/File:Doom.jpg'), true);
  assert.equal(isEncyclopediaOrBioUrl('https://www.imdb.com/title/tt123456/'), true);
  assert.equal(isEncyclopediaOrBioUrl('https://www.youtube.com/watch?v=abc123'), false);
});

test('parseGoogleVideosSerpResponse extracts video thumbnails, durations, platforms, and filters out Wikipedia/IMDb when excludeEncyclopedia is true', () => {
  const payload = {
    video_results: [
      {
        position: 1,
        title: 'Marvel Studios Avengers: Doomsday — Official Teaser Clip',
        link: 'https://www.youtube.com/watch?v=doomsday99',
        thumbnail: 'https://i.ytimg.com/vi/doomsday99/hqdefault.jpg',
        duration: '2:31',
        date: '2 days ago',
        source: 'YouTube',
        channel: 'Marvel Entertainment',
        snippet: 'Official 4K teaser trailer reveal of Doctor Doom.',
      },
      {
        position: 2,
        title: 'Robert Downey Jr. — Wikipedia',
        link: 'https://en.wikipedia.org/wiki/Robert_Downey_Jr.',
        snippet: 'Wikipedia biography article.',
      },
    ],
  };

  const results = parseGoogleVideosSerpResponse(payload, 'avengers doomsday clip', true);
  assert.equal(results.length, 1);
  assert.equal(results[0].title, 'Marvel Studios Avengers: Doomsday — Official Teaser Clip');
  assert.equal(results[0].duration, '2:31');
  assert.equal(results[0].platform, 'YouTube');
  assert.equal(results[0].channelOrAuthor, 'Marvel Entertainment');
  assert.equal(results[0].isVideo, true);
});

test('parseGoogleWebSerpResponse and parseYandexWebSerpResponse parse web and video results accurately', () => {
  const googleWebPayload = {
    inline_videos: [
      {
        title: 'Interstellar Gargantua Slingshot Scene 4K',
        link: 'https://www.youtube.com/watch?v=gargantua4k',
        thumbnail: 'https://i.ytimg.com/vi/gargantua4k/hqdefault.jpg',
        duration: '4:12',
        channel: 'Apex Clips',
      },
    ],
    organic_results: [
      {
        position: 1,
        title: 'Relativistic Gravitational Lensing Breakdown — Reddit',
        link: 'https://www.reddit.com/r/movies/comments/interstellar_gargantua_scene/',
        snippet: 'Full scene breakdown and IMAX 70mm frame comparison.',
      },
      {
        position: 2,
        title: 'Interstellar (2014) - IMDb',
        link: 'https://www.imdb.com/title/tt0816692/',
        snippet: 'IMDb cast and crew page.',
      },
    ],
  };

  const gwResults = parseGoogleWebSerpResponse(googleWebPayload, 'interstellar gargantua scene', true);
  assert.equal(gwResults.length, 2);
  assert.equal(gwResults[0].duration, '4:12');
  assert.equal(gwResults[1].platform, 'Reddit');

  const yandexPayload = {
    organic_results: [
      {
        position: 1,
        title: 'Endurance Slingshot Clip — Vimeo Staff Pick',
        link: 'https://vimeo.com/99887766',
        snippet: 'Original HD clip upload on Vimeo.',
      },
    ],
  };

  const ywResults = parseYandexWebSerpResponse(yandexPayload, 'interstellar slingshot clip', true);
  assert.equal(ywResults.length, 1);
  assert.equal(ywResults[0].platform, 'Vimeo');
  assert.equal(ywResults[0].engine, 'yandex');
  assert.equal(ywResults[0].isVideo, true);
});

test('executeMultiEngineDescriptionSerpSearch runs all engines in parallel with safe=off and -site:wikipedia.org -site:imdb.com', async () => {
  const calledUrls: string[] = [];

  const mockFetch = (async (input: RequestInfo | URL) => {
    const urlStr = String(input);
    calledUrls.push(urlStr);

    if (urlStr.includes('engine=google_videos')) {
      return new Response(
        JSON.stringify({
          video_results: [
            {
              position: 1,
              title: 'Cybertruck Stainless Steel Gull Wing Concept Video',
              link: 'https://www.youtube.com/watch?v=video111',
              thumbnail: 'https://i.ytimg.com/vi/video111/hqdefault.jpg',
              duration: '3:45',
              date: 'Oct 2025',
              source: 'YouTube',
              channel: 'AutoVision',
              snippet: 'Direct video walkaround of the stainless steel gull-wing car.',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (urlStr.includes('engine=google&')) {
      return new Response(
        JSON.stringify({
          organic_results: [
            {
              position: 1,
              title: 'DeLorean DMC-12 Gull-Wing Doors Restoration Thread',
              link: 'https://www.reddit.com/r/cars/comments/dmc12_restoration/',
              snippet: 'Community video and build thread.',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (urlStr.includes('engine=yandex')) {
      return new Response(
        JSON.stringify({
          organic_results: [
            {
              position: 1,
              title: 'DMC-12 Time Machine Scene Clip — TikTok',
              link: 'https://www.tiktok.com/@cinema/video/778899',
              snippet: 'Viral TikTok clip of the stainless-steel gull-wing car.',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    return new Response('Not found', { status: 404 });
  }) as typeof fetch;

  assert.ok(countDescriptionWords('stainless steel car gull wing doors') <= 6);

  const outcome = await executeMultiEngineDescriptionSerpSearch({
    description: 'stainless steel car gull wing doors',
    engineMode: 'all',
    safeSearchOff: true,
    excludeEncyclopedia: true,
    apiKey: 'test_serpapi_key_999',
    fetchImpl: mockFetch,
  });

  assert.equal(outcome.serpapiStatus.configured, true);
  assert.equal(outcome.serpapiStatus.called, true);
  assert.equal(outcome.serpapiStatus.callsMade, 3);
  assert.equal(outcome.serpapiStatus.googleVideosCount, 1);
  assert.equal(outcome.serpapiStatus.googleWebCount, 1);
  assert.equal(outcome.serpapiStatus.yandexWebCount, 1);
  assert.equal(outcome.serpapiStatus.totalResults, 3);
  assert.equal(outcome.results[0].duration, '3:45');
  assert.equal(outcome.results[0].platform, 'YouTube');

  // Verify safe=off was sent to Google engines and no -site: operators were appended
  const gvCall = calledUrls.find((u) => u.includes('engine=google_videos')) || '';
  assert.ok(gvCall.includes('safe=off'));
  assert.ok(!decodeURIComponent(gvCall).includes('-site:wikipedia.org'));
  assert.ok(!decodeURIComponent(gvCall).includes('-site:imdb.com'));

  // Verify Yandex received text=...
  const yandexCall = calledUrls.find((u) => u.includes('engine=yandex')) || '';
  assert.ok(yandexCall.includes('text='));
});
