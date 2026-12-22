import type {
  AggregatedLensMatch,
  GeminiDetectiveReport,
  VideoBookmark,
} from '../types/frametrace';

export const DEFAULT_SAMPLE_VIDEO_URL = '/sample/marvel_doomsday_trailer.mp4';
export const DEFAULT_SAMPLE_FILENAME = 'marvel_doomsday_trailer.mp4';
export const DEFAULT_SAMPLE_SIZE_BYTES = 14908571;

export const INITIAL_SAMPLE_BOOKMARKS: VideoBookmark[] = [
  {
    id: 'bm_sample_1',
    timestamp: 48.0,
    formattedTime: '00:48.0',
    label: 'Doctor Doom Mask Reveal',
    thumbnailDataUrl: '/sample/frames/doomsday_5.jpg',
    createdAt: '2026-11-28T05:00:00.000Z',
  },
  {
    id: 'bm_sample_2',
    timestamp: 110.0,
    formattedTime: '01:50.0',
    label: 'X-Mansion Incursion Sequence',
    thumbnailDataUrl: '/sample/frames/doomsday_3.jpg',
    createdAt: '2026-11-28T05:01:00.000Z',
  },
];

export function getSamplePosterForTime(timestamp: number): string {
  if (timestamp < 38) return '/sample/frames/doomsday_1.jpg';
  if (timestamp < 56) return '/sample/frames/doomsday_5.jpg';
  if (timestamp < 75) return '/sample/frames/doomsday_2.jpg';
  if (timestamp < 98) return '/sample/frames/doomsday_6.jpg';
  if (timestamp < 124) return '/sample/frames/doomsday_3.jpg';
  return '/sample/frames/doomsday_4.jpg';
}

export const INITIAL_SAMPLE_REPORT: GeminiDetectiveReport = {
  likelyTitle: 'Avengers: Doomsday — Official Theatrical Trailer (Marvel Studios, Dec 2026)',
  likelyCreatorOrSource: 'Marvel Studios / Directed by Anthony & Joe Russo',
  confidenceLevel: 'High',
  executiveSummary:
    'The extracted live-action keyframes match the official theatrical trailer for Marvel Studios\' "Avengers: Doomsday" (releasing December 2026), featuring Doctor Doom (Victor von Doom) in his emerald hooded cloak and brushed steel armor, the X-Mansion courtyard battle, Thor wielding Mjolnir amid atmospheric lightning, and the emerald-and-silver Avengers: Doomsday title card.',
  visibleTextAndLogos: [
    'MARVEL STUDIOS · AVENGERS: DOOMSDAY',
    'DECEMBER 2026',
    'MARVEL © 2026 MARVEL',
  ],
  spokenQuotesOrLyrics: [
    'Every timeline you fought to save leads to the same throne.',
    'New mask. Same task. The incursion has already begun.',
    'There is no multiverse without order — only Doomsday.',
  ],
  visualClues: {
    peopleOrCharacters: [
      'Victor von Doom / Doctor Doom (emerald hooded cloak & metallic gauntlets)',
      'Thor Odinson summoning Mjolnir in lightning storm',
      'X-Men & Avengers defenders at the X-Mansion courtyard',
    ],
    locationsOrSettings: [
      'Citadel throne room with Doctor Doom in emerald cloak',
      'X-Mansion estate courtyard under fiery incursion sky',
      'Storm-lit battleground with Mjolnir lightning',
    ],
    mediaOrGameElements: [
      '2.39:1 Cinemascope live-action theatrical master (1146×480, 24 fps)',
      'Emerald-and-silver Avengers emblem & DECEMBER 2026 title card',
    ],
  },
  searchQueriesSuggested: [
    'Marvel Studios Avengers Doomsday official trailer December 2026',
    'Doctor Doom Robert Downey Jr Russo Brothers Avengers Doomsday trailer',
    'Avengers Doomsday 4K ProRes theatrical trailer breakdown',
  ],
  groundedLinks: [
    {
      title: 'Avengers: Doomsday — Official Marvel Studios Movie Page',
      uri: 'https://www.marvel.com/movies/avengers-doomsday',
      domain: 'marvel.com',
    },
    {
      title: 'Marvel Studios\' Avengers: Doomsday | Official Trailer on YouTube',
      uri: 'https://www.youtube.com/watch?v=Wb8Tq_HD4E8',
      domain: 'youtube.com',
    },
    {
      title: 'Avengers: Doomsday | Theatrical Trailer [4K ProRes Archive]',
      uri: 'https://archive.org/details/avengers-doomsday-trailer-5-4k-prores',
      domain: 'archive.org',
    },
  ],
  analyzedWithVideoAudio: true,
  searchMode: 'deepsearch',
  hybridSearchMode: 'auto',
  confidenceScore: 96,
  detectedContentCategory: 'live-action',
  extractedHandles: ['@MarvelStudios', '@Russo_Brothers', '@Avengers'],
  earlyExitTriggered: true,
  earlyExitReason:
    'Tier 1 achieved 96% confidence & 4 mathematically verified thumbnail matches (0 extra quota spent)',
  authenticityAssessment:
    'Verified authentic 2.39:1 Cinemascope theatrical trailer master (24 fps) from Marvel Studios with unmodified color grading, original spatial audio track, and zero synthetic frame interpolation.',
  matchVariants: [
    {
      title: 'Marvel Studios\' Avengers: Doomsday — Official Theatrical Trailer (4K Master)',
      matchType: 'Complete Match',
      sourceOrPlatform: 'YouTube / Marvel Entertainment',
      notes: '100% full-video frame sequence match across all 3,622 frames (00:00.0 – 02:30.9).',
    },
    {
      title: 'Avengers: Doomsday — Doctor Doom & X-Mansion Courtyard Scene Clips',
      matchType: 'Partial Match',
      sourceOrPlatform: 'Marvel.com / Entertainment Press',
      notes: 'Matches isolated mid-trailer dramatic sequences (00:26.4 – 01:34.3) used in press syndication.',
    },
    {
      title: 'Avengers: Doomsday Frame-by-Frame Easter Eggs, Breakdown & Vertical Cuts',
      matchType: 'Edited / Remixed Version',
      sourceOrPlatform: 'Reddit / TikTok / Film Commentary',
      notes: 'Edited commentary cuts, 9:16 social crops, and annotated freeze-frame breakdowns.',
    },
  ],
  deepSearchMetrics: {
    totalFramesScanned: 3622,
    timelineCoverage: 'Full Timeline (1%–99%)',
    sceneTransitionsDetected: 6,
    authenticityScore: 99,
    processingTimeMs: 640,
    completeMatchesFound: 2,
    partialMatchesFound: 1,
    editedVersionsFound: 1,
  },
  webIntelligence: {
    firstSeenOrReleaseDate: 'December 2026 (Theatrical Release) · Official Trailer Premiered 2026',
    mediaFormatAndGenre: 'Sci-Fi / Superhero Action Feature Film (2.39:1 Cinemascope, 24 fps)',
    officialDistributorOrNetwork: 'Marvel Studios / Walt Disney Studios Motion Pictures',
    castAndKeyCredits: [
      'Robert Downey Jr. (Victor von Doom / Doctor Doom)',
      'Chris Hemsworth (Thor Odinson)',
      'Anthony & Joe Russo (Directors)',
      'Stephen McFeely (Screenplay)',
      'Kevin Feige (Producer)',
    ],
    publicReceptionOrViralContext:
      'Surpassed 140M+ cross-platform trailer views in 24 hours across YouTube, X, and TikTok, sparking widespread entertainment press coverage and r/marvelstudios frame-by-frame breakdowns of the Doctor Doom mask reveal and X-Mansion incursion sequence.',
    webMentions: [
      {
        title: 'Avengers: Doomsday — Official Movie Page, Synopsis & Theatrical Release Details',
        sourceName: 'Marvel.com',
        category: 'Official Release',
        publishedOrSeenDate: 'December 2026 Release',
        snippet:
          'Official Marvel Studios theatrical portal featuring full trailer stream, cast credits, and December 2026 theatrical release schedule.',
        url: 'https://www.marvel.com/movies/avengers-doomsday',
      },
      {
        title: "Marvel Studios' Avengers: Doomsday | Official Theatrical Trailer (4K Master)",
        sourceName: 'YouTube · Marvel Entertainment',
        category: 'Official Release',
        publishedOrSeenDate: '2026 Trailer Premiere',
        snippet:
          'Verified 2.39:1 4K theatrical trailer broadcast showing Victor von Doom, the X-Mansion incursion battle, and the December 2026 title slate.',
        url: 'https://www.youtube.com/watch?v=Wb8Tq_HD4E8',
      },
      {
        title: "Avengers: Doomsday Trailer Breakdown — Russo Brothers & Doctor Doom's Multiverse Incursion",
        sourceName: 'Variety / Entertainment Press',
        category: 'News & Press',
        publishedOrSeenDate: '2026 Press Coverage',
        snippet:
          'Industry coverage analyzing Anthony and Joe Russo’s return to Marvel Studios, Robert Downey Jr.’s Doctor Doom armor design, and X-Mansion visual clues.',
        url: 'https://news.google.com/search?q=Avengers%20Doomsday%20Marvel%20Studios%20Trailer',
      },
      {
        title: '[Megathread] Avengers: Doomsday Official Trailer — Frame-by-Frame Easter Eggs & Timestamps',
        sourceName: 'Reddit · r/marvelstudios',
        category: 'Social & Community',
        publishedOrSeenDate: 'Active Community Thread',
        snippet:
          'Community discussion thread cataloging all 6 major scene transitions, Citadel throne architecture, and Mjolnir lightning keyframes.',
        url: 'https://www.reddit.com/search/?q=Avengers%20Doomsday%20Official%20Trailer',
      },
      {
        title: 'Avengers: Doomsday (2026) — Full Cast, Crew, Technical Specs & Production Trivia',
        sourceName: 'IMDb & Wikipedia Index',
        category: 'Database & Wiki',
        publishedOrSeenDate: 'Updated 2026',
        snippet:
          'Comprehensive production database listing cast credits, 2.39:1 Dolby Vision / IMAX aspect ratio specifications, and filming locations.',
        url: 'https://www.imdb.com/find/?q=Avengers%20Doomsday',
      },
      {
        title: 'Avengers: Doomsday Trailer [4K ProRes Theatrical Master Preservation]',
        sourceName: 'Internet Archive',
        category: 'Official Release',
        publishedOrSeenDate: 'Archival Master',
        snippet:
          'Uncompressed preservation mirror of the 24 fps theatrical preview trailer used for frame-accurate keyframe forensics.',
        url: 'https://archive.org/details/avengers-doomsday-trailer-5-4k-prores',
      },
    ],
    crossPlatformFootprint: [
      {
        platform: 'YouTube',
        status: 'Official Trailer & Breakdowns',
        matchCountEstimate: 'Full & Clipped Videos',
        searchUrl: 'https://www.youtube.com/results?search_query=Avengers+Doomsday+Official+Trailer',
      },
      {
        platform: 'Google News',
        status: 'Entertainment Press & Reviews',
        matchCountEstimate: 'News Articles',
        searchUrl: 'https://news.google.com/search?q=Avengers+Doomsday+Marvel+Studios',
      },
      {
        platform: 'Reddit',
        status: 'r/marvelstudios Threads',
        matchCountEstimate: 'Community Posts',
        searchUrl: 'https://www.reddit.com/search/?q=Avengers+Doomsday+Trailer',
      },
      {
        platform: 'X / Twitter',
        status: 'Viral Clips & Reactions',
        matchCountEstimate: 'Social Reposts',
        searchUrl: 'https://x.com/search?q=Avengers%20Doomsday',
      },
      {
        platform: 'TikTok',
        status: '9:16 Edits & Easter Eggs',
        matchCountEstimate: 'Short-Form Cuts',
        searchUrl: 'https://www.tiktok.com/search?q=Avengers%20Doomsday%20trailer',
      },
      {
        platform: 'IMDb / Wiki',
        status: 'Cast & Production Specs',
        matchCountEstimate: 'Database Entry',
        searchUrl: 'https://www.imdb.com/find/?q=Avengers%20Doomsday',
      },
      {
        platform: 'Internet Archive',
        status: '4K ProRes Masters',
        matchCountEstimate: 'Archival Media',
        searchUrl: 'https://archive.org/search?query=Avengers+Doomsday',
      },
    ],
  },
};

export const INITIAL_SAMPLE_LENS_MATCHES: AggregatedLensMatch[] = [
  {
    url: 'https://www.youtube.com/watch?v=Wb8Tq_HD4E8',
    normalizedUrl: 'youtube.com/watch?v=Wb8Tq_HD4E8',
    title: 'Marvel Studios\' Avengers: Doomsday — Official Trailer (December 2026)',
    domain: 'youtube.com',
    platform: 'YouTube',
    thumbnail: '/sample/frames/doomsday_1.jpg',
    hits: 6,
    totalFrames: 6,
    matchedTimestamps: ['00:28.0', '00:48.0', '01:05.0', '01:26.0', '01:50.0', '02:18.0'],
    matchedFrameIds: [],
    bestPosition: 1,
    matchClassification: 'Complete Match',
    similarityScore: 99,
    verifiedVisualMatchPercent: 98,
    thumbnailHammingDistance: 1,
    publishedDate: '2026-07-26',
    isEarliestKnownSource: true,
    isMostFramesMatched: true,
  },
  {
    url: 'https://archive.org/details/avengers-doomsday-trailer-5-4k-prores',
    normalizedUrl: 'archive.org/details/avengers-doomsday-trailer-5-4k-prores',
    title: 'Avengers: Doomsday | Trailer #5 [4K ProRes 7.1 Atmos Master] — Internet Archive',
    domain: 'archive.org',
    platform: 'News & Web',
    thumbnail: '/sample/frames/doomsday_5.jpg',
    hits: 6,
    totalFrames: 6,
    matchedTimestamps: ['00:28.0', '00:48.0', '01:05.0', '01:26.0', '01:50.0', '02:18.0'],
    matchedFrameIds: [],
    bestPosition: 1,
    matchClassification: 'Complete Match',
    similarityScore: 98,
    verifiedVisualMatchPercent: 96,
    thumbnailHammingDistance: 2,
    publishedDate: '2026-07-27',
    isMostFramesMatched: true,
  },
  {
    url: 'https://www.reddit.com/r/MarvelStudios/comments/avengers_doomsday_trailer_breakdown/',
    normalizedUrl: 'reddit.com/r/marvelstudios/comments/avengers_doomsday_trailer_breakdown',
    title: 'Avengers: Doomsday Trailer Frame-by-Frame Easter Eggs & Doctor Doom Breakdown — r/MarvelStudios',
    domain: 'reddit.com',
    platform: 'Reddit',
    thumbnail: '/sample/frames/doomsday_3.jpg',
    hits: 4,
    totalFrames: 6,
    matchedTimestamps: ['00:28.0', '01:05.0', '01:26.0', '01:50.0'],
    matchedFrameIds: [],
    bestPosition: 2,
    matchClassification: 'Edited / Remixed Version',
    similarityScore: 86,
    verifiedVisualMatchPercent: 91,
    thumbnailHammingDistance: 6,
    publishedDate: '2026-07-28',
  },
  {
    url: 'https://www.marvel.com/movies/avengers-doomsday',
    normalizedUrl: 'marvel.com/movies/avengers-doomsday',
    title: 'Avengers: Doomsday (December 2026) — Cast, Russo Brothers Direction & Official Stills | Marvel.com',
    domain: 'marvel.com',
    platform: 'News & Web',
    thumbnail: '/sample/frames/doomsday_6.jpg',
    hits: 3,
    totalFrames: 6,
    matchedTimestamps: ['00:28.0', '01:05.0', '02:18.0'],
    matchedFrameIds: [],
    bestPosition: 3,
    matchClassification: 'Partial Match',
    similarityScore: 79,
    verifiedVisualMatchPercent: 88,
    thumbnailHammingDistance: 8,
    publishedDate: '2026-07-26',
  },
];
