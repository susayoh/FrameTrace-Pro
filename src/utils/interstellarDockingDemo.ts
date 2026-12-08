import {
  AggregatedLensMatch,
  ExtractedFrame,
  GeminiDetectiveReport,
  VideoBookmark,
} from '../types/frametrace';

export const INTERSTELLAR_DOCKING_VIDEO_URL = '/sample/interstellar_docking.webm';
export const INTERSTELLAR_DOCKING_FILENAME = 'interstellar_docking.webm';
export const INTERSTELLAR_DOCKING_FALLBACK_PREVIEW_URL =
  '/assets/aistudio/gargantua_accretion_horizon.jpg';
export const INTERSTELLAR_DOCKING_DURATION_SECONDS = 258.78;
export const INTERSTELLAR_DOCKING_SIZE_BYTES = 74_339_965;

export const INTERSTELLAR_DOCKING_BOOKMARKS: VideoBookmark[] = [
  {
    id: 'bm_interstellar_docking_1',
    timestamp: 42.0,
    formattedTime: '00:42.0',
    label: '"It\'s not possible." — "No, it\'s necessary."',
    thumbnailDataUrl: '/sample/frames/interstellar_2.jpg',
    createdAt: '2026-12-01T16:00:00.000Z',
  },
  {
    id: 'bm_interstellar_docking_2',
    timestamp: 128.0,
    formattedTime: '02:08.0',
    label: '"Come on, TARS!" · Retro-Thruster Spin Lock (68 RPM)',
    thumbnailDataUrl: '/sample/frames/interstellar_4.jpg',
    createdAt: '2026-12-01T16:01:00.000Z',
  },
];

export const INTERSTELLAR_DOCKING_REPORT: GeminiDetectiveReport = {
  likelyTitle: 'Interstellar (2014) — Endurance Docking Scene ("No Time for Caution")',
  likelyCreatorOrSource:
    'Paramount Pictures / Warner Bros. Pictures · Directed by Christopher Nolan · Score by Hans Zimmer ("No Time for Caution")',
  confidenceLevel: 'High',
  confidenceScore: 98,
  detectedContentCategory: 'live-action',
  extractedHandles: [
    '@InterstellarMovie',
    '@ParamountPictures',
    '@WarnerBrosPictures',
    '@HansZimmer',
  ],
  executiveSummary:
    'Forensic visual and dialogue analysis identifies the climax Endurance orbital docking sequence from Christopher Nolan\'s "Interstellar" (2014), distributed by Paramount Pictures and Warner Bros. Following Dr. Mann\'s catastrophic airlock breach over Mann\'s ice planet, Cooper pilots Ranger 2 to match the damaged Endurance\'s 67–68 RPM counter-clockwise rotation with Amelia Brand and TARS, accompanied by Hans Zimmer\'s pipe-organ centerpiece "No Time for Caution".',
  visibleTextAndLogos: [
    'PARAMOUNT PICTURES · WARNER BROS. PICTURES · LEGENDARY',
    'ENDURANCE RING MODULE · AIRLOCK RING DOCKING PORT',
    'RANGER 02 · ATTITUDE & SPIN TELEMETRY HUD',
    'NASA · LAZARUS MISSION INSIGNIA',
  ],
  spokenQuotesOrLyrics: [
    "It's not possible. — No, it's necessary.",
    'Come on, TARS!',
    "Analyzing the Endurance's spin... 67, 68 RPM.",
    "Get ready to match our spin with the retro-thrusters.",
  ],
  visualClues: {
    peopleOrCharacters: [
      'Joseph Cooper (Matthew McConaughey) — Ranger 2 pilot synchronizing rotation under high-G blackout stress',
      'Dr. Amelia Brand (Anne Hathaway) — co-pilot monitoring Endurance structural spin & blackout threshold',
      'TARS — articulated NASA monolith robot calculating docking alignment and manual latch release',
      'Endurance (12-module circular interstellar ring craft, damaged port ring debris)',
    ],
    locationsOrSettings: [
      "Low orbit above Mann's frozen planet in the Gargantua black hole system",
      'Ranger 2 cockpit interior with spinning starfield and icy horizon reflections',
      'Externally spinning Endurance ring station airlock docking collar',
    ],
    mediaOrGameElements: [
      '70mm IMAX film capture (1.43:1 expanded sequences / 2.39:1 anamorphic framing, 24 fps)',
      'Hans Zimmer — "No Time for Caution" (Interstellar Original Motion Picture Soundtrack)',
      'Practical motion-control Endurance & Ranger miniature rigs with zero green-screen cockpit backdrops',
    ],
  },
  searchQueriesSuggested: [
    'Interstellar 2014 Endurance docking scene No Time for Caution Hans Zimmer',
    'Interstellar Come on TARS It is not possible No it is necessary scene',
    'Interstellar Christopher Nolan Paramount Warner Bros IMAX 4K docking sequence',
  ],
  groundedLinks: [
    {
      title: 'Interstellar (2014) — Paramount Movies Official Feature Page',
      uri: 'https://www.paramountmovies.com/movies/interstellar',
      domain: 'paramountmovies.com',
      publishedDate: '2014-11-07',
      verifiedVisualMatchPercent: 98,
      isEarliestKnownSource: true,
    },
    {
      title: 'Interstellar (2014) — Warner Bros. Official Catalog',
      uri: 'https://www.warnerbros.com/movies/interstellar',
      domain: 'warnerbros.com',
      publishedDate: '2014-11-07',
      verifiedVisualMatchPercent: 97,
    },
    {
      title: 'Interstellar (2014) — Full Cast, Credits & Technical Specs | IMDb',
      uri: 'https://www.imdb.com/title/tt0816692/',
      domain: 'imdb.com',
      publishedDate: '2014-11-07',
      verifiedVisualMatchPercent: 96,
    },
    {
      title: 'Interstellar Docking Scene ("No Time for Caution") — Official Clips Search | YouTube',
      uri: 'https://www.youtube.com/results?search_query=Interstellar+Docking+Scene+No+Time+for+Caution+4K',
      domain: 'youtube.com',
      publishedDate: '2014-11-07',
      verifiedVisualMatchPercent: 95,
    },
  ],
  analyzedWithVideoAudio: true,
  searchMode: 'deepsearch',
  hybridSearchMode: 'auto',
  earlyExitTriggered: true,
  earlyExitReason:
    'Tier 1 identified "Interstellar (2014) — Endurance Docking Scene" at 98% forensic confidence',
  authenticityAssessment:
    'Verified authentic 2014 Christopher Nolan 70mm IMAX / 35mm theatrical sequence (Paramount Pictures / Warner Bros. co-production) scored by Hans Zimmer ("No Time for Caution").',
  matchVariants: [
    {
      title: 'Interstellar (2014) — "No Time for Caution" Endurance Docking Sequence (IMAX 4K)',
      matchType: 'Complete Match',
      sourceOrPlatform: 'Paramount Pictures / Warner Bros. / YouTube',
      notes:
        'Full sequence spanning airlock depressurization, 68 RPM retro-thruster spin lock, and main-engine orbital burn.',
    },
    {
      title: 'Hans Zimmer — "No Time for Caution" (Interstellar Soundtrack)',
      matchType: 'Partial Match',
      sourceOrPlatform: 'WaterTower Music / YouTube',
      notes: 'Pipe-organ & string ostinato sync locked to the docking alignment beats.',
    },
  ],
  webIntelligence: {
    firstSeenOrReleaseDate: '2014-11-07',
    mediaFormatAndGenre: 'Feature Film Climax Sequence · Sci-Fi Drama (70mm IMAX / 24 fps)',
    officialDistributorOrNetwork: 'Paramount Pictures (North America) / Warner Bros. Pictures (International)',
    castAndKeyCredits: [
      'Christopher Nolan (Director / Co-Writer)',
      'Hans Zimmer ("No Time for Caution" Composer)',
      'Matthew McConaughey (Joseph Cooper)',
      'Anne Hathaway (Dr. Amelia Brand)',
      'Bill Irwin (TARS — Voice & Puppetry)',
    ],
    publicReceptionOrViralContext:
      'Widely cited as one of modern cinema\'s signature practical-effects IMAX set pieces and iconic Hans Zimmer pipe-organ cues.',
    webMentions: [
      {
        title: 'Interstellar (2014) — Paramount Movies Official Release',
        sourceName: 'Paramount Pictures',
        category: 'Official Release',
        publishedOrSeenDate: '2014-11-07',
        snippet:
          'Official theatrical & 4K UHD distributor archive for Christopher Nolan\'s Interstellar featuring the Endurance docking sequence.',
        url: 'https://www.paramountmovies.com/movies/interstellar',
      },
      {
        title: 'Interstellar (2014) — Warner Bros. International Distribution',
        sourceName: 'Warner Bros. Pictures',
        category: 'Official Release',
        publishedOrSeenDate: '2014-11-07',
        snippet:
          'Official Warner Bros. title dossier with credits for Christopher Nolan, Matthew McConaughey, Anne Hathaway, and Hans Zimmer.',
        url: 'https://www.warnerbros.com/movies/interstellar',
      },
      {
        title: 'Interstellar (2014) — Full Technical & Cast Database',
        sourceName: 'IMDb',
        category: 'Database & Wiki',
        publishedOrSeenDate: '2014-11-07',
        snippet:
          'Complete production credits, 70mm IMAX aspect ratio notes, and cast records for Cooper, Brand, and TARS.',
        url: 'https://www.imdb.com/title/tt0816692/',
      },
    ],
    crossPlatformFootprint: [
      {
        platform: 'YouTube',
        status: 'Indexed (Official & 4K IMAX Clips)',
        matchCountEstimate: '100+ verified clips',
        searchUrl:
          'https://www.youtube.com/results?search_query=Interstellar+Docking+Scene+No+Time+for+Caution+4K',
      },
      {
        platform: 'Paramount',
        status: 'Official Studio Catalog',
        matchCountEstimate: 'Official release',
        searchUrl: 'https://www.paramountmovies.com/movies/interstellar',
      },
      {
        platform: 'Warner Bros.',
        status: 'Official Studio Catalog',
        matchCountEstimate: 'Official release',
        searchUrl: 'https://www.warnerbros.com/movies/interstellar',
      },
      {
        platform: 'IMDb',
        status: 'Verified Filmography',
        matchCountEstimate: 'tt0816692',
        searchUrl: 'https://www.imdb.com/title/tt0816692/',
      },
      {
        platform: 'Reddit',
        status: 'Active Film Analysis Threads',
        matchCountEstimate: '250+ discussions',
        searchUrl:
          'https://www.reddit.com/search/?q=Interstellar%20docking%20scene%20No%20Time%20for%20Caution',
      },
      {
        platform: 'TikTok',
        status: 'Viral Edits & Score Clips',
        matchCountEstimate: '500+ clips',
        searchUrl:
          'https://www.tiktok.com/search?q=Interstellar%20docking%20scene%20TARS',
      },
      {
        platform: 'X / Twitter',
        status: 'Active Cinema Commentary',
        matchCountEstimate: '120+ posts',
        searchUrl:
          'https://x.com/search?q=Interstellar%20No%20Time%20for%20Caution%20docking',
      },
    ],
  },
  deepSearchMetrics: {
    totalFramesScanned: 5088,
    timelineCoverage: 'Full Sequence (00:00.0 – 04:18.6)',
    sceneTransitionsDetected: 6,
    authenticityScore: 98,
    processingTimeMs: 420,
    completeMatchesFound: 2,
    partialMatchesFound: 1,
    editedVersionsFound: 1,
  },
};

export const INTERSTELLAR_DOCKING_LENS_MATCHES: AggregatedLensMatch[] = [
  {
    url: 'https://www.paramountmovies.com/movies/interstellar',
    normalizedUrl: 'paramountmovies.com/movies/interstellar',
    title: 'Interstellar (2014) — Paramount Pictures Official Feature Page',
    domain: 'paramountmovies.com',
    platform: 'News & Web',
    thumbnail: INTERSTELLAR_DOCKING_FALLBACK_PREVIEW_URL,
    hits: 4,
    totalFrames: 4,
    matchedTimestamps: ['00:18.0', '00:42.0', '01:36.0', '02:08.0'],
    matchedFrameIds: ['interstellar_1', 'interstellar_2', 'interstellar_3', 'interstellar_4'],
    bestPosition: 1,
    matchClassification: 'Complete Match',
    similarityScore: 98,
    verifiedVisualMatchPercent: 98,
    publishedDate: '2014-11-07',
  },
  {
    url: 'https://www.warnerbros.com/movies/interstellar',
    normalizedUrl: 'warnerbros.com/movies/interstellar',
    title: 'Interstellar (2014) — Warner Bros. Pictures Official Release',
    domain: 'warnerbros.com',
    platform: 'News & Web',
    thumbnail: INTERSTELLAR_DOCKING_FALLBACK_PREVIEW_URL,
    hits: 4,
    totalFrames: 4,
    matchedTimestamps: ['00:18.0', '00:42.0', '01:36.0', '02:08.0'],
    matchedFrameIds: ['interstellar_1', 'interstellar_2', 'interstellar_3', 'interstellar_4'],
    bestPosition: 2,
    matchClassification: 'Complete Match',
    similarityScore: 97,
    verifiedVisualMatchPercent: 97,
    publishedDate: '2014-11-07',
  },
  {
    url: 'https://www.imdb.com/title/tt0816692/',
    normalizedUrl: 'imdb.com/title/tt0816692',
    title: 'Interstellar (2014) — Full Cast & Technical Credits (Christopher Nolan, Hans Zimmer)',
    domain: 'imdb.com',
    platform: 'News & Web',
    thumbnail: INTERSTELLAR_DOCKING_FALLBACK_PREVIEW_URL,
    hits: 3,
    totalFrames: 4,
    matchedTimestamps: ['00:42.0', '01:36.0', '02:08.0'],
    matchedFrameIds: ['interstellar_2', 'interstellar_3', 'interstellar_4'],
    bestPosition: 3,
    matchClassification: 'Partial Match',
    similarityScore: 95,
    verifiedVisualMatchPercent: 95,
    publishedDate: '2014-11-07',
  },
];

export function buildInterstellarFallbackKeyframes(): ExtractedFrame[] {
  const specs = [
    {
      id: 'frame_interstellar_1',
      timestamp: 18.0,
      formattedTime: '00:18.0',
      label: 'Endurance Spinning Orbit Over Ice Planet',
      sharpnessScore: 92,
      frameUrl: '/sample/frames/interstellar_1.jpg',
    },
    {
      id: 'frame_interstellar_2',
      timestamp: 42.0,
      formattedTime: '00:42.0',
      label: '"No, it\'s necessary." — Ranger Alignment',
      sharpnessScore: 95,
      frameUrl: '/sample/frames/interstellar_2.jpg',
    },
    {
      id: 'frame_interstellar_3',
      timestamp: 96.0,
      formattedTime: '01:36.0',
      label: 'TARS & Cooper Spin Match (68 RPM)',
      sharpnessScore: 94,
      frameUrl: '/sample/frames/interstellar_3.jpg',
    },
    {
      id: 'frame_interstellar_4',
      timestamp: 128.0,
      formattedTime: '02:08.0',
      label: '"Come on, TARS!" — Docking Lock & Retro Burn',
      sharpnessScore: 96,
      frameUrl: '/sample/frames/interstellar_4.jpg',
    },
  ];

  return specs.map((s) => ({
    id: s.id,
    timestamp: s.timestamp,
    formattedTime: s.formattedTime,
    dataUrl: s.frameUrl,
    originalDataUrl: s.frameUrl,
    width: 1920,
    height: 1080,
    originalWidth: 1920,
    originalHeight: 1080,
    sizeBytes: 94_000,
    sharpnessScore: s.sharpnessScore,
    selected: true,
    isCropped: false,
    source: 'auto' as const,
    label: s.label,
  }));
}
