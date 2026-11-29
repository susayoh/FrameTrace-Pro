import test from 'node:test';
import assert from 'node:assert/strict';
import {
  countDescriptionWords,
  detectSearchIntentProfile,
  executeMultiEngineDescriptionSerpSearch,
  formatOutgoingQueryForEngine,
  isAdultVideoOrPerformerDomain,
  isEncyclopediaOrBioUrl,
  isForbiddenOrBlockedSearchUrl,
  parseGoogleVideosSerpResponse,
  parseGoogleWebSerpResponse,
  parseYandexWebSerpResponse,
  scoreAndFilterDescriptionResults,
} from './descriptionSearch';

test('formatOutgoingQueryForEngine sanitizes queries and handles encyclopedia exclusion strictly in post-processing', () => {
  const gvQuery = formatOutgoingQueryForEngine({
    baseQuery: 'Doctor Doom mask reveal trailer',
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

test('executeMultiEngineDescriptionSerpSearch defaults to all engines in parallel and filters out dailymotion.com', async () => {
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
            {
              position: 2,
              title: 'Broken Dailymotion Car Clip',
              link: 'https://www.dailymotion.com/video/x8abcde',
              thumbnail: 'https://www.dailymotion.com/thumbnail/video/x8abcde',
              duration: '1:15',
              source: 'Dailymotion',
              snippet: 'Dailymotion video that returns Forbidden.',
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
              snippet: 'Community video and build thread for stainless steel gull wing doors.',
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

  // Omit engineMode to verify default is 'all'
  const outcome = await executeMultiEngineDescriptionSerpSearch({
    description: 'stainless steel car gull wing doors',
    safeSearchOff: true,
    excludeEncyclopedia: true,
    apiKey: 'test_serpapi_key_999',
    fetchImpl: mockFetch,
  });

  assert.equal(outcome.serpapiStatus.engine, 'all');
  assert.equal(outcome.serpapiStatus.configured, true);
  assert.equal(outcome.serpapiStatus.called, true);
  assert.equal(outcome.serpapiStatus.callsMade, 3);
  assert.equal(outcome.serpapiStatus.totalResults, 3);
  assert.equal(outcome.results[0].duration, '3:45');
  assert.equal(outcome.results[0].platform, 'YouTube');
  // Verify dailymotion.com result was filtered out completely
  assert.equal(
    outcome.results.some((r) => r.url.includes('dailymotion.com')),
    false
  );

  // Verify safe=off was sent to Google engines
  const gvCall = calledUrls.find((u) => u.includes('engine=google_videos')) || '';
  assert.ok(gvCall.includes('safe=off'));

  // Verify Yandex received text=...
  const yandexCall = calledUrls.find((u) => u.includes('engine=yandex')) || '';
  assert.ok(yandexCall.includes('text='));

  // Verify the synthesized subject forensic dossier includes full provenance, webIntelligence, and contentAutoTags
  assert.ok(outcome.report.likelyTitle.length > 0);
  assert.ok(outcome.report.likelyCreatorOrSource.length > 0);
  assert.ok((outcome.report.authenticityAssessment || '').length > 15);
  assert.ok(outcome.report.webIntelligence);
  assert.equal(outcome.report.webIntelligence.crossPlatformFootprint.length, 7);
  assert.ok(outcome.report.contentAutoTags);
});

test('detectSearchIntentProfile and scoreAndFilterDescriptionResults gear adult actress queries toward adult video sites and filter irrelevant noise', () => {
  assert.equal(isForbiddenOrBlockedSearchUrl('https://www.dailymotion.com/video/x123'), true);
  assert.equal(isForbiddenOrBlockedSearchUrl('https://dai.ly/x123'), true);
  assert.equal(isForbiddenOrBlockedSearchUrl('https://www.youtube.com/watch?v=123'), false);

  assert.equal(isAdultVideoOrPerformerDomain('https://www.pornhub.com/view_video.php?viewkey=123'), true);
  assert.equal(isAdultVideoOrPerformerDomain('https://www.xvideos.com/video123/scene'), true);
  assert.equal(isAdultVideoOrPerformerDomain('https://www.iafd.com/person.rme/id=test'), true);
  assert.equal(isAdultVideoOrPerformerDomain('https://www.boobpedia.com/boobs/Example'), true);

  const intentProfile = detectSearchIntentProfile({
    description: 'adult actress with blonde hair in a Vixen poolside scene',
    safeSearchOff: false,
  });

  assert.equal(intentProfile.intent, 'adult_performer_or_video');
  assert.equal(intentProfile.autoSafeSearchOff, true);
  assert.equal(intentProfile.effectiveSafeSearchOff, true);
  assert.ok(
    intentProfile.gearedQueries.some((q) =>
      /pornhub|xvideos|xhamster|spankbang|iafd|freeones|porn/i.test(q)
    )
  );

  const scoredOutcome = scoreAndFilterDescriptionResults({
    description: 'adult actress Eva Elfie poolside scene',
    intentProfile,
    items: [
      {
        id: 'irrelevant_1',
        position: 1,
        title: 'Quarterly Municipal Water Tariff Report 2024',
        url: 'https://www.citywaterboard.gov/reports/2024',
        normalizedUrl: 'citywaterboard.gov/reports/2024',
        domain: 'citywaterboard.gov',
        platform: 'citywaterboard.gov',
        engine: 'google',
        isVideo: false,
        snippet: 'Annual summary of municipal plumbing regulations and water rates.',
        queryExecuted: 'eva elfie',
      },
      {
        id: 'forbidden_dm',
        position: 2,
        title: 'Eva Elfie Poolside Clip — Dailymotion',
        url: 'https://www.dailymotion.com/video/x9999',
        normalizedUrl: 'dailymotion.com/video/x9999',
        domain: 'dailymotion.com',
        platform: 'Dailymotion',
        engine: 'google_videos',
        isVideo: true,
        snippet: 'Dailymotion clip that returns 403 Forbidden.',
        queryExecuted: 'eva elfie',
      },
      {
        id: 'adult_1',
        position: 3,
        title: 'Eva Elfie — Poolside Vacation Full Scene Video | Pornhub',
        url: 'https://www.pornhub.com/view_video.php?viewkey=ph654321',
        normalizedUrl: 'pornhub.com/view_video.php?viewkey=ph654321',
        domain: 'pornhub.com',
        platform: 'Pornhub',
        engine: 'google_videos',
        isVideo: true,
        duration: '24:15',
        thumbnail: 'https://ci.phncdn.com/videos/202405/eva_elfie_1080p.jpg',
        snippet: 'Watch adult actress Eva Elfie in her full HD poolside scene.',
        queryExecuted: 'eva elfie porn video scene',
      },
      {
        id: 'adult_2',
        position: 4,
        title: 'Eva Elfie Performer Filmography & Scene Index — IAFD',
        url: 'https://www.iafd.com/person.rme/perfid=evaelfie/gender=f/eva-elfie.htm',
        normalizedUrl: 'iafd.com/person.rme/perfid=evaelfie',
        domain: 'iafd.com',
        platform: 'IAFD',
        engine: 'google',
        isVideo: false,
        snippet: 'Complete adult actress filmography, studio scenes, and credits for Eva Elfie.',
        queryExecuted: 'eva elfie pornhub xvideos xhamster iafd',
      },
    ],
  });

  // Verify dailymotion.com and completely irrelevant municipal water report were filtered out
  assert.equal(scoredOutcome.results.length, 2);
  assert.equal(scoredOutcome.irrelevantFilteredCount, 1);
  assert.equal(scoredOutcome.results[0].platform, 'Pornhub');
  assert.equal(scoredOutcome.results[0].intentMatched, true);
  assert.equal(scoredOutcome.results[1].platform, 'IAFD');
  assert.equal(scoredOutcome.results[1].intentMatched, true);
});
