import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractMatchDomainOptions,
  filterAndSortMatchedSources,
  upgradeClientMatchThumbnailToHighRes,
} from './resultsHelpers';

test('upgradeClientMatchThumbnailToHighRes promotes YouTube, Vimeo, Google, and Wikimedia thumbnails', () => {
  assert.equal(
    upgradeClientMatchThumbnailToHighRes(
      'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
    ),
    'https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg'
  );
  assert.equal(
    upgradeClientMatchThumbnailToHighRes(
      'https://i.vimeocdn.com/video/12345_640x360.jpg',
      'https://vimeo.com/12345'
    ),
    'https://i.vimeocdn.com/video/12345_1920x1080.jpg'
  );
  assert.equal(
    upgradeClientMatchThumbnailToHighRes('https://lh3.googleusercontent.com/abc=w320-h180'),
    'https://lh3.googleusercontent.com/abc=w2048'
  );
  assert.equal(
    upgradeClientMatchThumbnailToHighRes(
      'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Sample.jpg/320px-Sample.jpg'
    ),
    'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Sample.jpg/2048px-Sample.jpg'
  );
  assert.equal(
    upgradeClientMatchThumbnailToHighRes('', 'https://www.dailymotion.com/video/x8abcde'),
    'https://www.dailymotion.com/thumbnail/video/x8abcde'
  );
});

test('extractMatchDomainOptions normalizes www prefix and sorts by count desc then alpha', () => {
  const options = extractMatchDomainOptions([
    { domain: 'www.reddit.com' },
    { domain: 'youtube.com' },
    { domain: 'reddit.com' },
    { domain: 'alpha.org' },
    { domain: '' },
  ]);
  assert.deepEqual(options, [
    { domain: 'reddit.com', count: 2 },
    { domain: 'alpha.org', count: 1 },
    { domain: 'youtube.com', count: 1 },
  ]);
});

test('filterAndSortMatchedSources filters by query and domain and sorts stably', () => {
  const sample = [
    {
      title: 'Zeta Trailer Breakdown',
      url: 'https://www.youtube.com/watch?v=1',
      domain: 'www.youtube.com',
      platform: 'YouTube' as const,
      hits: 2,
      matchedTimestamps: ['00:12.0'],
    },
    {
      title: 'Alpha Frame Discussion',
      url: 'https://reddit.com/r/movies/1',
      domain: 'reddit.com',
      platform: 'Reddit' as const,
      hits: 5,
      matchedTimestamps: ['00:45.0'],
    },
    {
      title: 'Beta Official Teaser',
      url: 'https://youtube.com/watch?v=2',
      domain: 'youtube.com',
      platform: 'YouTube' as const,
      hits: 5,
      matchedTimestamps: ['01:02.0'],
    },
  ];

  // Free-text query matching timestamp
  const byTime = filterAndSortMatchedSources(sample, {
    query: '00:45',
    domain: 'All',
    sortMode: 'default',
  });
  assert.equal(byTime.length, 1);
  assert.equal(byTime[0].title, 'Alpha Frame Discussion');

  // Domain filter normalizes www.
  const onlyYt = filterAndSortMatchedSources(sample, {
    query: '',
    domain: 'youtube.com',
    sortMode: 'default',
  });
  assert.equal(onlyYt.length, 2);

  // Hits desc is stable when counts tie
  const byHits = filterAndSortMatchedSources(sample, {
    query: '',
    domain: 'All',
    sortMode: 'hits_desc',
  });
  assert.deepEqual(
    byHits.map((m) => m.title),
    ['Alpha Frame Discussion', 'Beta Official Teaser', 'Zeta Trailer Breakdown']
  );

  // Domain asc
  const byDomain = filterAndSortMatchedSources(sample, {
    query: '',
    domain: 'All',
    sortMode: 'domain_asc',
  });
  assert.deepEqual(
    byDomain.map((m) => m.domain),
    ['reddit.com', 'www.youtube.com', 'youtube.com']
  );

  // Title asc
  const byTitle = filterAndSortMatchedSources(sample, {
    query: '',
    domain: 'All',
    sortMode: 'title_asc',
  });
  assert.deepEqual(
    byTitle.map((m) => m.title),
    ['Alpha Frame Discussion', 'Beta Official Teaser', 'Zeta Trailer Breakdown']
  );
});
