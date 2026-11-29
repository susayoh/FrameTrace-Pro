import React, { useState, useEffect } from 'react';
import {
  Sparkles,
  Search,
  User,
  Film,
  Box,
  Gamepad2,
  Flame,
  Layers,
  ExternalLink,
  Check,
  Quote,
  Calendar,
  Eye,
  Compass,
  ShieldCheck,
  Globe,
  Play,
  Video,
  AlertTriangle,
  Clock,
  Wand2,
  Filter,
} from 'lucide-react';
import {
  AggregatedLensMatch,
  DescriptionCandidateEntity,
  DescriptionQueryHistorySnapshot,
  DescriptionSubjectCategory,
  GeminiDetectiveReport,
} from '../types/frametrace';
import {
  buildDeterministicDescriptionSearchResult,
  computeSearchProgressStepInfo,
} from '../utils/frameMath';

export type DescriptionSearchEngineMode = 'google_videos' | 'google' | 'yandex' | 'all';

export interface DescriptionSerpApiStatusTelemetry {
  configured: boolean;
  serperConfigured?: boolean;
  providerMode?: 'auto' | 'serper' | 'serpapi';
  providerUsed?: 'serper' | 'serpapi' | 'hybrid';
  called: boolean;
  engine: DescriptionSearchEngineMode;
  enginesExecuted: Array<'google_videos' | 'google' | 'yandex'>;
  callsMade: number;
  totalResults: number;
  googleVideosCount: number;
  googleWebCount: number;
  yandexWebCount: number;
  safeSearchOff: boolean;
  excludeEncyclopedia: boolean;
  smartQueryRewritten: boolean;
  executedQueries: string[];
  error?: string;
}

export function extractClientYouTubeId(rawUrl?: string): string | null {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return null;

  const ytImgMatch = trimmed.match(
    /(?:i\d*\.|img\.)?ytimg\.com\/vi(?:_webp)?\/([A-Za-z0-9_-]{6,})\//i
  );
  if (ytImgMatch?.[1]) return ytImgMatch[1];

  try {
    const parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    const host = parsed.hostname.toLowerCase().replace(/^(www|m|mobile)\./, '');
    if (host === 'google.com' || host.endsWith('.google.com')) {
      const inner =
        parsed.searchParams.get('q') ||
        parsed.searchParams.get('url') ||
        parsed.searchParams.get('imgrefurl');
      if (inner && inner.startsWith('http')) {
        const innerId = extractClientYouTubeId(inner);
        if (innerId) return innerId;
      }
    }
    if (host === 'youtu.be') {
      const seg = parsed.pathname.split('/').filter(Boolean)[0];
      if (seg && /^[A-Za-z0-9_-]{6,}$/.test(seg)) return seg;
    } else if (host.endsWith('youtube.com') || host === 'youtube-nocookie.com') {
      const v = parsed.searchParams.get('v');
      if (v && /^[A-Za-z0-9_-]{6,}$/.test(v)) return v;
      const parts = parsed.pathname.split('/').filter(Boolean);
      const pIdx = parts.findIndex((p) =>
        ['shorts', 'embed', 'live', 'v'].includes(p.toLowerCase())
      );
      if (pIdx !== -1 && parts[pIdx + 1] && /^[A-Za-z0-9_-]{6,}$/.test(parts[pIdx + 1])) {
        return parts[pIdx + 1];
      }
    }
  } catch {
    // ignore invalid URL
  }
  return null;
}

export function resolveEmbeddableHdVideoUrl(
  pageUrl?: string,
  rawImageUrl?: string
): string | null {
  const ytId = extractClientYouTubeId(pageUrl) || extractClientYouTubeId(rawImageUrl);
  if (ytId) {
    return `https://www.youtube.com/embed/${ytId}?autoplay=1&vq=hd1080&rel=0&modestbranding=1`;
  }

  const page = String(pageUrl || '').trim();
  const vimeoMatch = page.match(/vimeo\.com\/(?:video\/)?(\d{5,})/i);
  if (vimeoMatch?.[1]) {
    return `https://player.vimeo.com/video/${vimeoMatch[1]}?autoplay=1&quality=1080p`;
  }

  const dmMatch =
    page.match(/dailymotion\.com\/(?:embed\/)?video\/([a-zA-Z0-9]+)/i) ||
    page.match(/dai\.ly\/([a-zA-Z0-9]+)/i);
  if (dmMatch?.[1]) {
    return `https://www.dailymotion.com/embed/video/${dmMatch[1]}?autoplay=1&quality=1080`;
  }

  return null;
}

export function buildDescribeHighResThumbnailChain(
  rawImageUrl?: string,
  pageUrl?: string,
  proxyImageUrl?: string
): string[] {
  const trimmed = String(rawImageUrl || '').trim();
  const page = String(pageUrl || '').trim();
  const proxy = String(proxyImageUrl || '').trim();
  const candidates: string[] = [];

  const pushUnique = (u?: string) => {
    const clean = String(u || '').trim();
    if (clean && !candidates.includes(clean)) {
      candidates.push(clean);
    }
  };

  // 1. Check YouTube video ID from either pageUrl or rawImageUrl
  const ytId = extractClientYouTubeId(page) || extractClientYouTubeId(trimmed);
  if (ytId) {
    // Full HD 1920x1080 -> 1280x720 chain without ?sqp= downscaling parameters
    pushUnique(`https://i.ytimg.com/vi/${ytId}/maxresdefault.jpg`);
    pushUnique(`https://i.ytimg.com/vi/${ytId}/hq720.jpg`);
    pushUnique(`https://i.ytimg.com/vi/${ytId}/sddefault.jpg`);
    pushUnique(`https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`);
    if (proxy) pushUnique(proxy);
    if (trimmed && !trimmed.includes('encrypted-tbn')) {
      pushUnique(trimmed);
    }
    return candidates;
  }

  // 2. Check Dailymotion video ID
  const dmMatch =
    page.match(/dailymotion\.com\/(?:embed\/)?video\/([a-zA-Z0-9]+)/i) ||
    page.match(/dai\.ly\/([a-zA-Z0-9]+)/i);
  if (dmMatch?.[1]) {
    pushUnique(`https://www.dailymotion.com/thumbnail/video/${dmMatch[1]}`);
  }

  if (!trimmed) {
    if (proxy) pushUnique(proxy);
    return candidates;
  }

  // 3. Vimeo CDN 1080p upgrade
  if (trimmed.includes('i.vimeocdn.com/video/')) {
    pushUnique(
      trimmed
        .replace(/_\d+x\d+(\.(?:jpg|webp|png))/i, '_1920x1080$1')
        .replace(/_\d+(\.(?:jpg|webp|png))/i, '_1920$1')
    );
  }

  // 4. Google usercontent / ggpht / lh3 2048px upgrade
  if (
    /googleusercontent\.com\//i.test(trimmed) ||
    /ggpht\.com\//i.test(trimmed) ||
    /lh3\.google\.com\//i.test(trimmed) ||
    /bp\.blogspot\.com\//i.test(trimmed)
  ) {
    pushUnique(
      trimmed
        .replace(/=w\d+-h\d+[^&?\s]*/i, '=w2048')
        .replace(/=w\d+[^&?\s]*/i, '=w2048')
        .replace(/=s\d+(-c)?[^&?\s]*/i, '=s2048')
    );
  }

  // 5. Wikimedia Commons 2048px upgrade
  if (/upload\.wikimedia\.org\/wikipedia\/commons\/thumb\//i.test(trimmed)) {
    pushUnique(trimmed.replace(/\/\d+px-([^/]+)$/i, '/2048px-$1'));
  }

  // 6. Yandex CBIR thumbnail upgrade
  if (trimmed.includes('avatars.mds.yandex.net/get-images-cbir/')) {
    pushUnique(trimmed.replace(/&n=13\b/, '&n=33'));
  }

  // 7. If the raw thumbnail is a tiny SERP encrypted-tbn URL and a proxy URL is available,
  // try the backend 2048px high-res proxy/og:image resolver before falling back to the tiny SERP thumb
  if (trimmed.includes('encrypted-tbn') && proxy) {
    pushUnique(proxy);
  }

  // Include original direct URL and proxy fallback
  pushUnique(trimmed);
  if (proxy) pushUnique(proxy);
  return candidates;
}

export function upgradeDescribeThumbnailToHighRes(
  rawImageUrl?: string,
  pageUrl?: string,
  proxyImageUrl?: string
): string | undefined {
  const chain = buildDescribeHighResThumbnailChain(rawImageUrl, pageUrl, proxyImageUrl);
  return chain[0];
}

export interface DescriptionSerpSearchResultItem {
  id: string;
  title: string;
  url: string;
  thumbnail?: string;
  imageUrl?: string;
  previewImageUrl?: string;
  proxyImageUrl?: string;
  thumbnailQuality?: '1080p+' | 'hd' | 'standard';
  duration?: string;
  platform: string;
  domain: string;
  snippet?: string;
  publishedDate?: string;
  channelOrAuthor?: string;
  engine: 'google_videos' | 'google' | 'yandex';
  isVideo: boolean;
}

interface DescriptionSearchPanelProps {
  restoredSnapshot?: {
    token: number;
    snapshot: DescriptionQueryHistorySnapshot;
    geminiReport: GeminiDetectiveReport | null;
    lensMatches: AggregatedLensMatch[];
  } | null;
  onRecordHistoryTrace?: (payload: {
    queryTitle: string;
    geminiReport: GeminiDetectiveReport | null;
    lensMatches: AggregatedLensMatch[];
    descriptionSnapshot: DescriptionQueryHistorySnapshot;
  }) => void;
}

const CATEGORY_OPTIONS: Array<{
  id: DescriptionSubjectCategory;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'any', label: 'All / Any Subject', icon: Layers },
  { id: 'person_character', label: 'Person or Character', icon: User },
  { id: 'object_product', label: 'Thing / Object / Product', icon: Box },
  { id: 'movie_tv_scene', label: 'Movie / TV Scene', icon: Film },
  { id: 'anime_gaming', label: 'Anime / Game', icon: Gamepad2 },
  { id: 'viral_clip_meme', label: 'Viral Clip / Meme', icon: Flame },
];

const ENGINE_OPTIONS: Array<{
  id: DescriptionSearchEngineMode;
  label: string;
  badge: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'google_videos', label: 'Google Videos', badge: 'Video Clips & Duration', icon: Video },
  { id: 'google', label: 'Google Web', badge: 'Full Web Index', icon: Globe },
  { id: 'yandex', label: 'Yandex Web', badge: 'Unfiltered Global Web', icon: Compass },
  { id: 'all', label: 'All Engines', badge: 'Parallel Multi-Engine', icon: Layers },
];

const clientDescriptionCache = new Map<
  string,
  {
    report: GeminiDetectiveReport;
    candidateEntities: DescriptionCandidateEntity[];
    matches: AggregatedLensMatch[];
    serpResults: DescriptionSerpSearchResultItem[];
    serpapiStatus: DescriptionSerpApiStatusTelemetry | null;
  }
>();

export const DescriptionSearchPanel: React.FC<DescriptionSearchPanelProps> = ({
  restoredSnapshot,
  onRecordHistoryTrace,
}) => {
  const [subjectCategory, setSubjectCategory] = useState<DescriptionSubjectCategory>('any');
  const [description, setDescription] = useState<string>('');
  const [eraOrYearHint, setEraOrYearHint] = useState<string>('');
  const [quoteOrDialogueHint, setQuoteOrDialogueHint] = useState<string>('');
  const [visualDetailsHint, setVisualDetailsHint] = useState<string>('');

  // Multi-Engine SerpApi / Serper.dev controls
  const [engineMode, setEngineMode] = useState<DescriptionSearchEngineMode>('google_videos');
  const [safeSearchOff, setSafeSearchOff] = useState<boolean>(() => {
    try {
      return localStorage.getItem('frametrace_safesearch_off_v1') === 'true';
    } catch {
      return false;
    }
  });
  const [excludeEncyclopedia, setExcludeEncyclopedia] = useState<boolean>(true);
  const [smartQueryMode, setSmartQueryMode] = useState<boolean>(true);

  const [isSearching, setIsSearching] = useState(false);
  const [searchStepText, setSearchStepText] = useState('');
  const [progressPercent, setProgressPercent] = useState(0);
  const [geminiReport, setGeminiReport] = useState<GeminiDetectiveReport | null>(null);
  const [candidateEntities, setCandidateEntities] = useState<DescriptionCandidateEntity[]>([]);
  const [lensMatches, setLensMatches] = useState<AggregatedLensMatch[]>([]);
  const [serpResults, setSerpResults] = useState<DescriptionSerpSearchResultItem[]>([]);
  const [serpapiStatus, setSerpapiStatus] = useState<DescriptionSerpApiStatusTelemetry | null>(null);
  const [serverSerpApiConfigured, setServerSerpApiConfigured] = useState<boolean | null>(null);
  const [activeProviderPref, setActiveProviderPref] = useState<'auto' | 'serper' | 'serpapi'>(() => {
    try {
      const raw = localStorage.getItem('frametrace_search_provider_v1');
      if (raw === 'serper' || raw === 'serpapi') return raw;
      return 'auto';
    } catch {
      return 'auto';
    }
  });
  const [activePhotoIndexByCard, setActivePhotoIndexByCard] = useState<Record<string, number>>({});
  const [failedImageUrls, setFailedImageUrls] = useState<Record<string, boolean>>({});
  const [loadedImageDims, setLoadedImageDims] = useState<Record<string, { w: number; h: number }>>(
    {}
  );
  const [activeInlineVideoCardId, setActiveInlineVideoCardId] = useState<string | null>(null);
  const [lightboxPhoto, setLightboxPhoto] = useState<{
    url: string;
    title: string;
    subtitle: string;
    primaryUrl: string;
  } | null>(null);

  // Sync initial SerpApi / Serper.dev configuration & SafeSearch state
  useEffect(() => {
    let active = true;
    const checkSerpApiStatus = async () => {
      try {
        const clientSerpKey = localStorage.getItem('frametrace_serpapi_key_v1') || '';
        const clientSerperKey = localStorage.getItem('frametrace_serper_key_v1') || '';
        const storedProvider = localStorage.getItem('frametrace_search_provider_v1');
        if (storedProvider === 'serper' || storedProvider === 'serpapi' || storedProvider === 'auto') {
          setActiveProviderPref(storedProvider);
        }
        const resp = await fetch('/api/config/serpapi');
        if (!resp.ok || !active) return;
        const data = await resp.json();
        setServerSerpApiConfigured(
          Boolean(
            data?.configured ||
              data?.serperConfigured ||
              clientSerpKey.trim().length > 5 ||
              clientSerperKey.trim().length > 5
          )
        );
      } catch {
        // Ignore network errors on initial check
      }
    };
    void checkSerpApiStatus();
    const handleConfigUpdate = () => {
      void checkSerpApiStatus();
    };
    window.addEventListener('frametrace-serp-config-updated', handleConfigUpdate);
    return () => {
      active = false;
      window.removeEventListener('frametrace-serp-config-updated', handleConfigUpdate);
    };
  }, []);

  const handleToggleSafeSearchOff = () => {
    setSafeSearchOff((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('frametrace_safesearch_off_v1', next ? 'true' : 'false');
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  };

  useEffect(() => {
    if (!restoredSnapshot) return;
    const snap = restoredSnapshot.snapshot;
    setDescription(snap.description);
    setSubjectCategory(snap.subjectCategory);
    setEraOrYearHint(snap.eraOrYearHint || '');
    setQuoteOrDialogueHint(snap.quoteOrDialogueHint || '');
    setVisualDetailsHint(snap.visualDetailsHint || '');
    setCandidateEntities(snap.candidateEntities || []);
    setGeminiReport(restoredSnapshot.geminiReport);
    setLensMatches(restoredSnapshot.lensMatches);
    setActivePhotoIndexByCard({});
  }, [restoredSnapshot]);

  const handleClearForm = () => {
    setDescription('');
    setEraOrYearHint('');
    setQuoteOrDialogueHint('');
    setVisualDetailsHint('');
    setSubjectCategory('any');
    setGeminiReport(null);
    setCandidateEntities([]);
    setLensMatches([]);
    setSerpResults([]);
    setSerpapiStatus(null);
    setActivePhotoIndexByCard({});
    setLightboxPhoto(null);
  };

  const handleRunDescriptionSearch = async (e?: React.FormEvent, customDescription?: string) => {
    if (e) e.preventDefault();
    const cleanDesc = (customDescription ?? description).trim();
    if (!cleanDesc) return;
    if (customDescription !== undefined) {
      setDescription(cleanDesc);
    }

    const cleanEra = eraOrYearHint.trim();
    const cleanQuote = quoteOrDialogueHint.trim();
    const cleanVisual = visualDetailsHint.trim();
    const clientSerpApiKey =
      typeof window !== 'undefined'
        ? localStorage.getItem('frametrace_serpapi_key_v1') || ''
        : '';
    const clientSerperApiKey =
      typeof window !== 'undefined'
        ? localStorage.getItem('frametrace_serper_key_v1') || ''
        : '';
    const searchProvider =
      typeof window !== 'undefined'
        ? (localStorage.getItem('frametrace_search_provider_v1') as 'auto' | 'serper' | 'serpapi') ||
          'auto'
        : 'auto';

    const cacheKey = [
      cleanDesc.toLowerCase(),
      subjectCategory,
      cleanEra.toLowerCase(),
      cleanQuote.toLowerCase(),
      cleanVisual.toLowerCase(),
      engineMode,
      searchProvider,
      safeSearchOff ? 'safe:off' : 'safe:on',
      excludeEncyclopedia ? 'nowiki:1' : 'nowiki:0',
      smartQueryMode ? 'smart:1' : 'smart:0',
      clientSerpApiKey ? 'ckey:1' : 'ckey:0',
      clientSerperApiKey ? 'skey:1' : 'skey:0',
    ].join('||');

    const recordTrace = (
      report: GeminiDetectiveReport,
      entities: DescriptionCandidateEntity[],
      matches: AggregatedLensMatch[]
    ) => {
      if (onRecordHistoryTrace) {
        onRecordHistoryTrace({
          queryTitle: `Search: "${report.likelyTitle.slice(0, 48)}${report.likelyTitle.length > 48 ? '…' : ''}"`,
          geminiReport: report,
          lensMatches: matches,
          descriptionSnapshot: {
            description: cleanDesc,
            subjectCategory,
            eraOrYearHint: cleanEra || undefined,
            quoteOrDialogueHint: cleanQuote || undefined,
            visualDetailsHint: cleanVisual || undefined,
            candidateEntities: entities,
          },
        });
      }
    };

    const cached = clientDescriptionCache.get(cacheKey);
    if (cached && cached.serpapiStatus?.called) {
      setActivePhotoIndexByCard({});
      setGeminiReport(cached.report);
      setCandidateEntities(cached.candidateEntities);
      setLensMatches(cached.matches);
      setSerpResults(cached.serpResults);
      setSerpapiStatus(cached.serpapiStatus);
      recordTrace(cached.report, cached.candidateEntities, cached.matches);
      return;
    }

    const fallback = buildDeterministicDescriptionSearchResult({
      description: cleanDesc,
      subjectCategory,
      eraOrYearHint: cleanEra,
      quoteOrDialogueHint: cleanQuote,
      visualDetailsHint: cleanVisual,
    });

    setIsSearching(true);
    setProgressPercent(28);
    setSearchStepText(
      `Querying ${searchProvider === 'serper' ? 'Serper.dev' : searchProvider === 'serpapi' ? 'SerpApi' : 'Auto (Serper.dev + SerpApi)'} (${engineMode === 'all' ? 'Google Videos + Google Web + Yandex' : engineMode}) for real video & web matches...`
    );

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 18000);

    try {
      const resp = await fetch('/api/search/describe', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(clientSerpApiKey.trim() ? { 'x-serpapi-key': clientSerpApiKey.trim() } : {}),
          ...(clientSerperApiKey.trim() ? { 'x-serper-key': clientSerperApiKey.trim() } : {}),
          'x-search-provider': searchProvider,
        },
        body: JSON.stringify({
          description: cleanDesc,
          subjectCategory,
          eraOrYearHint: cleanEra,
          quoteOrDialogueHint: cleanQuote,
          visualDetailsHint: cleanVisual,
          engine: engineMode,
          safeSearchOff,
          excludeEncyclopedia,
          smartQueryMode,
          clientSerpApiKey: clientSerpApiKey.trim() || undefined,
          clientSerperApiKey: clientSerperApiKey.trim() || undefined,
          searchProvider,
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);
      setProgressPercent(88);
      setSearchStepText('Ranking real video & web results...');

      let report = fallback.report;
      let entities = fallback.candidateEntities;
      let matches = fallback.matches;
      let nextSerpResults: DescriptionSerpSearchResultItem[] = [];
      let nextSerpapiStatus: DescriptionSerpApiStatusTelemetry | null = null;

      if (resp.ok) {
        const data = await resp.json();
        if (data) {
          if (data.report) report = data.report;
          if (Array.isArray(data.candidateEntities)) entities = data.candidateEntities;
          if (Array.isArray(data.matches)) matches = data.matches;
          if (Array.isArray(data.results)) {
            nextSerpResults = data.results;
          } else if (Array.isArray(data.serpResults)) {
            nextSerpResults = data.serpResults;
          }
          if (data.serpapiStatus) {
            nextSerpapiStatus = {
              ...data.serpapiStatus,
              smartQueryRewritten: Boolean(
                data.serpapiStatus.smartQueryRewritten ?? data.serpapiStatus.smartQueryUsed
              ),
            };
            setServerSerpApiConfigured(
              Boolean(data.serpapiStatus.configured || data.serpapiStatus.serperConfigured)
            );
          }
        }
      }

      const finalResult = {
        report,
        candidateEntities: entities,
        matches,
        serpResults: nextSerpResults,
        serpapiStatus: nextSerpapiStatus,
      };
      if (nextSerpapiStatus?.called) {
        clientDescriptionCache.set(cacheKey, finalResult);
      }

      setActivePhotoIndexByCard({});
      setProgressPercent(100);
      setGeminiReport(report);
      setCandidateEntities(entities);
      setLensMatches(matches);
      setSerpResults(nextSerpResults);
      setSerpapiStatus(nextSerpapiStatus);
      recordTrace(report, entities, matches);
    } catch (err: any) {
      clearTimeout(timeoutId);
      setActivePhotoIndexByCard({});
      setGeminiReport(fallback.report);
      setCandidateEntities(fallback.candidateEntities);
      setLensMatches(fallback.matches);
      setSerpResults([]);
      setSerpapiStatus({
        configured: Boolean(serverSerpApiConfigured),
        providerMode: searchProvider,
        called: false,
        engine: engineMode,
        enginesExecuted: [],
        callsMade: 0,
        totalResults: 0,
        googleVideosCount: 0,
        googleWebCount: 0,
        yandexWebCount: 0,
        safeSearchOff,
        excludeEncyclopedia,
        smartQueryRewritten: false,
        executedQueries: [],
        error: err?.message || 'Description search request timed out or failed',
      });
      recordTrace(fallback.report, fallback.candidateEntities, fallback.matches);
    } finally {
      setIsSearching(false);
      setSearchStepText('');
      setProgressPercent(0);
    }
  };

  const progressInfo = computeSearchProgressStepInfo({
    progressPercent,
    searchStepText,
    isDescriptionSearch: true,
  });

  const groundedLinks = geminiReport?.groundedLinks || [];
  const visibleClues = [
    ...(geminiReport?.visualClues?.peopleOrCharacters || []),
    ...(geminiReport?.visualClues?.locationsOrSettings || []),
    ...(geminiReport?.visualClues?.mediaOrGameElements || []),
    ...(geminiReport?.visibleTextAndLogos || []),
  ].filter(Boolean);

  const wordCount = description
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;

  const isSerpApiMissing =
    (serpapiStatus && !serpapiStatus.configured && !serpapiStatus.serperConfigured) ||
    (!serpapiStatus && serverSerpApiConfigured === false);

  const formatEngineBadgeLabel = (eng: 'google_videos' | 'google' | 'yandex') => {
    if (eng === 'google_videos') return 'Google Videos';
    if (eng === 'yandex') return 'Yandex Web';
    return 'Google Web';
  };

  return (
    <section
      data-testid="description-search-panel"
      className="bg-[#22211F] border border-[#D97757]/30 rounded-xl overflow-hidden shadow-xl"
    >
      {/* Header Bar with Serper.dev / SerpApi Live Status Badge */}
      <div className="px-4 py-3 border-b border-[#33312E] bg-[#181715]/95 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-[#D97757]/15 border border-[#D97757]/40 flex items-center justify-center">
            <Compass className="w-3.5 h-3.5 text-[#D97757]" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#ECEAE4]">
                Search Engine
              </h2>
              <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-[#D97757]/15 text-[#D97757] border border-[#D97757]/30">
                Serper.dev &amp; SerpApi Multi-Engine Video &amp; Web Finder
              </span>
            </div>
            <p className="text-[11px] text-[#A6A29A] mt-0.5">
              Search real Google Videos, Google Web, and Yandex Web results with high-res thumbnails, durations, and direct video links.
            </p>
          </div>
        </div>

        {/* SerpApi / Serper.dev Status Telemetry Badge */}
        <div
          data-testid="describe-serpapi-status-badge"
          className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-mono flex flex-wrap items-center gap-2 ${
            serpapiStatus?.error
              ? 'bg-[#C85A5A]/15 border-[#C85A5A]/40 text-[#F2B8B8]'
              : serpapiStatus?.called && serpapiStatus.totalResults > 0
                ? 'bg-[#6B9E78]/15 border-[#6B9E78]/40 text-[#CBE3D0]'
                : isSerpApiMissing
                  ? 'bg-[#E5A93C]/15 border-[#E5A93C]/40 text-[#F5D99B]'
                  : 'bg-[#22211E] border-[#383632] text-[#C7C4BC]'
          }`}
        >
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              serpapiStatus?.error
                ? 'bg-[#C85A5A]'
                : serpapiStatus?.called
                  ? 'bg-[#6B9E78]'
                  : isSerpApiMissing
                    ? 'bg-[#E5A93C]'
                    : 'bg-[#D97757]'
            }`}
          />
          {serpapiStatus ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-semibold">
                Provider:{' '}
                {serpapiStatus.providerUsed
                  ? serpapiStatus.providerUsed
                  : serpapiStatus.providerMode || activeProviderPref}
              </span>
              <span>·</span>
              <span className="font-semibold">
                {serpapiStatus.called
                  ? `Fired (${serpapiStatus.enginesExecuted.join(' + ') || serpapiStatus.engine})`
                  : serpapiStatus.configured
                    ? 'Standby'
                    : 'Not Configured'}
              </span>
              <span>·</span>
              <span>callsMade: {serpapiStatus.callsMade}</span>
              <span>·</span>
              <span className="font-semibold text-[#ECEAE4]">
                Results: {serpapiStatus.totalResults}
              </span>
              {(serpapiStatus.googleVideosCount > 0 ||
                serpapiStatus.googleWebCount > 0 ||
                serpapiStatus.yandexWebCount > 0) && (
                <span className="text-[10px] text-[#A6A29A]">
                  (Vid:{serpapiStatus.googleVideosCount} / Web:{serpapiStatus.googleWebCount} / Yan:{serpapiStatus.yandexWebCount})
                </span>
              )}
              {serpapiStatus.error && (
                <span className="text-[#F2B8B8] font-semibold">
                  · Error: {serpapiStatus.error}
                </span>
              )}
            </div>
          ) : (
            <span>
              Search Provider ({activeProviderPref}):{' '}
              {serverSerpApiConfigured === false
                ? 'Key Missing (Grounding Fallback)'
                : `Ready (${engineMode})`}
            </span>
          )}
        </div>
      </div>

      <div className="p-4 space-y-5">
        {/* Missing Search API Key Warning Banner */}
        {isSerpApiMissing && (
          <div
            data-testid="describe-serpapi-required-banner"
            className="rounded-xl bg-[#E5A93C]/12 border border-[#E5A93C]/40 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-[#F5D99B]"
          >
            <AlertTriangle className="w-4 h-4 text-[#E5A93C] shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-semibold text-[#ECEAE4]">
                Serper.dev or SerpApi Key Required for Real Video &amp; Web Search Results
              </p>
              <p className="text-[11px] text-[#D8C59A] leading-relaxed">
                No <code className="font-mono text-[#ECEAE4]">SERPER_API_KEY</code> or <code className="font-mono text-[#ECEAE4]">SERPAPI_KEY</code> was detected in the server environment or Settings drawer. Showing Gemini Grounding fallback — add a Serper.dev or SerpApi key in Settings to unlock live Google Videos, Google Web, and Yandex Web results.
              </p>
            </div>
          </div>
        )}

        {/* Form Area */}
        <form onSubmit={(e) => void handleRunDescriptionSearch(e)} className="space-y-4">
          {/* Engine Selector Pills + Compact Toggles Bar */}
          <div className="bg-[#181715] border border-[#2E2C29] rounded-xl p-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-[10px] font-mono uppercase tracking-wider text-[#A6A29A] flex items-center gap-1.5">
                <Video className="w-3.5 h-3.5 text-[#D97757]" />
                1. Select Live Search Engine
              </label>
              <span className="text-[10px] font-mono text-[#78756E]">
                Direct SerpApi video &amp; web indexing — never defaults to Wikipedia bios
              </span>
            </div>

            {/* Engine Selector Pills: Google Videos | Google Web | Yandex Web | All Engines */}
            <div
              data-testid="describe-engine-selector"
              className="grid grid-cols-2 sm:grid-cols-4 gap-2"
            >
              {ENGINE_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = engineMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`describe-engine-${opt.id}`}
                    onClick={() => setEngineMode(opt.id)}
                    className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs border transition-all cursor-pointer text-left ${
                      active
                        ? 'bg-[#D97757] text-[#1A1917] border-[#D97757] font-semibold shadow-sm'
                        : 'bg-[#121110] text-[#C7C4BC] hover:text-[#ECEAE4] border-[#33312E] hover:border-[#4A4742]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{opt.label}</span>
                      </div>
                      <span
                        className={`block text-[10px] font-mono truncate mt-0.5 ${
                          active ? 'text-[#1A1917]/80' : 'text-[#78756E]'
                        }`}
                      >
                        {opt.badge}
                      </span>
                    </div>
                    {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                  </button>
                );
              })}
            </div>

            {/* Compact Search Filter Toggles */}
            <div className="pt-2 border-t border-[#262421] flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {/* Hide Wikipedia / Bios Toggle (ON by default) */}
                <button
                  type="button"
                  data-testid="describe-exclude-encyclopedia-toggle"
                  onClick={() => setExcludeEncyclopedia((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono border transition-colors cursor-pointer ${
                    excludeEncyclopedia
                      ? 'bg-[#6B9E78]/15 text-[#CBE3D0] border-[#6B9E78]/40'
                      : 'bg-[#141311] text-[#8E8A82] border-[#2E2C29] hover:text-[#ECEAE4]'
                  }`}
                  title="Appends -site:wikipedia.org -site:imdb.com and filters out generic biography pages"
                >
                  <Filter className="w-3 h-3" />
                  <span>Hide Wikipedia/Bios: {excludeEncyclopedia ? 'ON' : 'OFF'}</span>
                </button>

                {/* SafeSearch Off Toggle */}
                <button
                  type="button"
                  data-testid="describe-safesearch-off-toggle"
                  onClick={handleToggleSafeSearchOff}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono border transition-colors cursor-pointer ${
                    safeSearchOff
                      ? 'bg-[#D97757]/15 text-[#F4E3DC] border-[#D97757]/40'
                      : 'bg-[#141311] text-[#8E8A82] border-[#2E2C29] hover:text-[#ECEAE4]'
                  }`}
                  title="Passes safe=off to SerpApi Google Videos and Google Web"
                >
                  <span>SafeSearch Off: {safeSearchOff ? 'ON (safe=off)' : 'OFF'}</span>
                </button>

                {/* Smart Query Mode Toggle */}
                <button
                  type="button"
                  data-testid="describe-smart-query-toggle"
                  onClick={() => setSmartQueryMode((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono border transition-colors cursor-pointer ${
                    smartQueryMode
                      ? 'bg-[#252422] text-[#ECEAE4] border-[#4A4742]'
                      : 'bg-[#141311] text-[#8E8A82] border-[#2E2C29]'
                  }`}
                  title="When description is > 6 words, uses Gemini 2.5 Flash only to rewrite it into 1–2 crisp search queries for SerpApi"
                >
                  <Wand2 className="w-3 h-3 text-[#D97757]" />
                  <span>
                    Smart Query Rewrite (&gt;6 words): {smartQueryMode ? 'ON' : 'OFF'}
                  </span>
                </button>
              </div>

              {wordCount > 6 && smartQueryMode && (
                <span className="text-[10px] font-mono text-[#D97757]">
                  Long description ({wordCount} words) — Smart Query will distill 1–2 crisp SerpApi queries
                </span>
              )}
            </div>
          </div>

          {/* Subject Category Selector */}
          <div>
            <label className="block text-[10px] font-mono uppercase tracking-wider text-[#A6A29A] mb-1.5">
              2. Subject Category (Optional Context)
            </label>
            <div className="flex flex-wrap items-center gap-1.5">
              {CATEGORY_OPTIONS.map((cat) => {
                const Icon = cat.icon;
                const active = subjectCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    data-testid={`describe-category-${cat.id}`}
                    onClick={() => setSubjectCategory(cat.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-all cursor-pointer ${
                      active
                        ? 'bg-[#D97757] text-[#1A1917] border-[#D97757] font-semibold shadow-sm'
                        : 'bg-[#1A1917] text-[#C7C4BC] hover:text-[#ECEAE4] border-[#33312E] hover:border-[#4A4742]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {cat.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Main Description Input */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="describe-search-textarea"
                className="text-[10px] font-mono uppercase tracking-wider text-[#A6A29A]"
              >
                3. Describe the Video, Scene, Clip, or Subject
              </label>
              <span className="text-[10px] font-mono text-[#78756E]">
                Type keywords or a natural-language scene description
              </span>
            </div>
            <textarea
              id="describe-search-textarea"
              data-testid="describe-search-textarea"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g., Interstellar docking scene spinning station No Time for Caution clip, or guy explaining retro CRT monitors on YouTube, or stainless-steel DeLorean time machine test drive..."
              className="w-full rounded-xl bg-[#161513] border border-[#383632] focus:border-[#D97757] focus:outline-none px-3.5 py-2.5 text-xs text-[#ECEAE4] placeholder-[#6E6B64] leading-relaxed"
            />
          </div>

          {/* Optional Clue Filters */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="bg-[#181715] border border-[#2E2C29] rounded-lg p-2.5">
              <label className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[#A6A29A] mb-1">
                <Eye className="w-3 h-3 text-[#D97757]" />
                Distinctive Visual Trait (Optional)
              </label>
              <input
                type="text"
                data-testid="describe-visual-hint-input"
                value={visualDetailsHint}
                onChange={(e) => setVisualDetailsHint(e.target.value)}
                placeholder="e.g., Gull-wing doors, red cheeks, green hood..."
                className="w-full bg-[#121110] border border-[#2E2C29] focus:border-[#D97757] rounded px-2.5 py-1.5 text-xs text-[#ECEAE4] placeholder-[#6E6B64] focus:outline-none"
              />
            </div>

            <div className="bg-[#181715] border border-[#2E2C29] rounded-lg p-2.5">
              <label className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[#A6A29A] mb-1">
                <Quote className="w-3 h-3 text-[#6B9E78]" />
                Remembered Quote / Lyric / Text (Optional)
              </label>
              <input
                type="text"
                data-testid="describe-quote-hint-input"
                value={quoteOrDialogueHint}
                onChange={(e) => setQuoteOrDialogueHint(e.target.value)}
                placeholder="e.g., Remembered line of dialogue, lyric, or caption..."
                className="w-full bg-[#121110] border border-[#2E2C29] focus:border-[#D97757] rounded px-2.5 py-1.5 text-xs text-[#ECEAE4] placeholder-[#6E6B64] focus:outline-none"
              />
            </div>

            <div className="bg-[#181715] border border-[#2E2C29] rounded-lg p-2.5">
              <label className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[#A6A29A] mb-1">
                <Calendar className="w-3 h-3 text-[#E5A93C]" />
                Approximate Era or Year (Optional)
              </label>
              <input
                type="text"
                data-testid="describe-era-hint-input"
                value={eraOrYearHint}
                onChange={(e) => setEraOrYearHint(e.target.value)}
                placeholder="e.g., 1980s, 1999, 2023..."
                className="w-full bg-[#121110] border border-[#2E2C29] focus:border-[#D97757] rounded px-2.5 py-1.5 text-xs text-[#ECEAE4] placeholder-[#6E6B64] focus:outline-none"
              />
            </div>
          </div>

          {/* Submit Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2 text-[11px] text-[#A6A29A]">
              <ShieldCheck className="w-3.5 h-3.5 text-[#6B9E78]" />
              <span>
                Queries real SerpApi video &amp; web indexes directly ({engineMode}) with live thumbnails and durations.
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                data-testid="describe-clear-btn"
                onClick={handleClearForm}
                className="px-3 py-2 rounded-lg text-xs font-medium bg-[#252422] hover:bg-[#2E2C29] text-[#A6A29A] hover:text-[#ECEAE4] border border-[#383632] transition-colors cursor-pointer"
              >
                Clear
              </button>
              <button
                type="submit"
                data-testid="run-description-search-btn"
                disabled={isSearching || !description.trim()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-[#D97757] hover:bg-[#C46547] disabled:opacity-45 text-[#1A1917] transition-all shadow-md cursor-pointer"
              >
                <Search className="w-3.5 h-3.5" />
                {isSearching ? 'Searching Live SerpApi...' : 'Find Matches'}
              </button>
            </div>
          </div>
        </form>

        {/* Sleek Editorial 4-Step Progress Bar */}
        {isSearching && (
          <div
            data-testid="description-search-progress-bar"
            className="bg-[#181715] border border-[#33312E] rounded-xl p-3.5 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-2 h-2 rounded-full bg-[#D97757] animate-ping shrink-0" />
                <span className="text-xs font-medium text-[#ECEAE4] truncate">
                  {progressInfo.detailMessage}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="px-2 py-0.5 rounded bg-[#252422] border border-[#383632] text-[10px] font-mono text-[#A6A29A]">
                  {progressInfo.stepBadgeText}
                </span>
                <span className="text-xs font-mono font-semibold text-[#D97757] tabular-nums">
                  {Math.round(progressPercent)}%
                </span>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {progressInfo.steps.map((step) => {
                const isDone = step.status === 'completed';
                const isCurrent = step.status === 'active';
                return (
                  <div key={step.stepNumber} className="space-y-1">
                    <div className="h-1.5 w-full rounded-full bg-[#262421] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          isDone
                            ? 'w-full bg-[#6B9E78]'
                            : isCurrent
                              ? 'w-2/3 bg-[#D97757]'
                              : 'w-0 bg-transparent'
                        }`}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[10px] font-mono">
                      <span
                        className={
                          isCurrent
                            ? 'text-[#ECEAE4] font-semibold'
                            : isDone
                              ? 'text-[#6B9E78]'
                              : 'text-[#6E6B64]'
                        }
                      >
                        {step.shortLabel}
                      </span>
                      {isDone && <Check className="w-2.5 h-2.5 text-[#6B9E78]" />}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Clean Empty Slate when no description search has been run yet */}
        {!isSearching &&
          serpResults.length === 0 &&
          candidateEntities.length === 0 &&
          !geminiReport && (
            <div
              data-testid="describe-clean-slate-empty"
              className="rounded-xl bg-[#181715] border border-[#2E2C29] p-6 text-center space-y-2"
            >
              <p className="text-xs font-semibold text-[#ECEAE4]">
                Ready for Real SerpApi Video &amp; Web Search
              </p>
              <p className="text-xs text-[#A6A29A] max-w-lg mx-auto leading-relaxed">
                Select an engine above (<strong className="text-[#ECEAE4]">Google Videos</strong>,{' '}
                <strong className="text-[#ECEAE4]">Google Web</strong>,{' '}
                <strong className="text-[#ECEAE4]">Yandex Web</strong>, or{' '}
                <strong className="text-[#ECEAE4]">All Engines</strong>), describe the video or scene, and click{' '}
                <strong className="text-[#ECEAE4]">Find Matches</strong>.
              </p>
            </div>
          )}

        {/* Executed SerpApi Queries Pill Bar */}
        {serpapiStatus && serpapiStatus.executedQueries.length > 0 && (
          <div
            data-testid="describe-executed-queries-bar"
            className="bg-[#181715] border border-[#2E2C29] rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
          >
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-mono uppercase tracking-wider text-[#A6A29A]">
                {serpapiStatus.smartQueryRewritten
                  ? 'Smart Rewritten SerpApi Queries:'
                  : 'Executed SerpApi Query:'}
              </span>
              {serpapiStatus.executedQueries.map((q, idx) => (
                <span
                  key={idx}
                  className="px-2 py-0.5 rounded bg-[#252422] border border-[#383632] text-[11px] font-mono text-[#D97757]"
                >
                  {q}
                </span>
              ))}
            </div>
            {serpapiStatus.excludeEncyclopedia && (
              <span className="text-[10px] font-mono text-[#6B9E78]">
                -site:wikipedia.org -site:imdb.com active
              </span>
            )}
          </div>
        )}

        {/* PRIMARY SECTION: Real SerpApi Video & Web Result Cards */}
        {serpResults.length > 0 && (
          <div className="space-y-3.5" data-testid="describe-serpapi-results-section">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2E2C29] pb-2">
              <div className="flex items-center gap-2">
                <Video className="w-4 h-4 text-[#D97757]" />
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#ECEAE4]">
                  Live SerpApi Video &amp; Web Results ({serpResults.length})
                </h3>
              </div>
              <span className="text-[11px] font-mono text-[#A6A29A]">
                Direct unedited SerpApi results — click any card to watch or open source
              </span>
            </div>

            <div
              data-testid="describe-serpapi-results-grid"
              className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5"
            >
              {serpResults.map((item, idx) => {
                const cardKey = `${item.id || item.url}_${idx}`;
                const bestRawImage = item.imageUrl || item.previewImageUrl || item.thumbnail;
                const candidateChain = buildDescribeHighResThumbnailChain(
                  bestRawImage,
                  item.url,
                  item.proxyImageUrl
                );
                const resolvedThumb = candidateChain.find((u) => !failedImageUrls[u]);
                const hasThumb = Boolean(resolvedThumb);
                const embedVideoUrl = resolveEmbeddableHdVideoUrl(item.url, bestRawImage);
                const isPlayingInline =
                  activeInlineVideoCardId === cardKey && Boolean(embedVideoUrl);
                const imgDims = resolvedThumb ? loadedImageDims[resolvedThumb] : undefined;
                const isSmallSerpThumb = Boolean(imgDims && imgDims.w > 0 && imgDims.w < 240);
                const isHdThumb = Boolean(
                  item.thumbnailQuality === '1080p+' ||
                    (imgDims && imgDims.w >= 640) ||
                    (resolvedThumb &&
                      (resolvedThumb.includes('maxresdefault') ||
                        resolvedThumb.includes('hq720') ||
                        resolvedThumb.includes('1920') ||
                        resolvedThumb.includes('2048') ||
                        resolvedThumb.includes('1280')))
                );

                return (
                  <div
                    key={cardKey}
                    data-testid={`describe-result-card-${idx}`}
                    className="rounded-xl overflow-hidden bg-[#181715] border border-[#2E2C29] hover:border-[#D97757]/60 flex flex-col justify-between transition-all shadow-md group"
                  >
                    <div>
                      {/* Video / Web 16:9 HD Thumbnail or Inline 1080p Video Player Header */}
                      <div className="relative aspect-video w-full bg-[#100F0E] border-b border-[#2A2825] overflow-hidden">
                        {isPlayingInline && embedVideoUrl ? (
                          <div className="relative w-full h-full bg-black">
                            <iframe
                              src={embedVideoUrl}
                              title={item.title}
                              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                              allowFullScreen
                              className="w-full h-full border-0"
                            />
                            <button
                              type="button"
                              onClick={() => setActiveInlineVideoCardId(null)}
                              className="absolute top-2 right-2 z-30 px-2 py-0.5 rounded bg-black/85 hover:bg-[#D97757] text-[#ECEAE4] hover:text-[#1A1917] border border-[#383632] text-[10px] font-mono font-semibold transition-colors cursor-pointer"
                            >
                              Close Player ✕
                            </button>
                          </div>
                        ) : (
                          <a
                            href={item.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => {
                              if (embedVideoUrl) {
                                e.preventDefault();
                                setActiveInlineVideoCardId(cardKey);
                              }
                            }}
                            className="relative w-full h-full block"
                          >
                            {hasThumb ? (
                              <>
                                <img
                                  src={resolvedThumb}
                                  alt=""
                                  aria-hidden="true"
                                  className="absolute inset-0 w-full h-full object-cover opacity-30 blur-lg scale-110"
                                />
                                <img
                                  src={resolvedThumb}
                                  alt={item.title}
                                  loading="lazy"
                                  decoding="async"
                                  onLoad={(e) => {
                                    const nw = e.currentTarget.naturalWidth;
                                    const nh = e.currentTarget.naturalHeight;
                                    // YouTube returns a 120x90 gray placeholder when maxresdefault/hq720 doesn't exist
                                    if (
                                      nw > 0 &&
                                      nw <= 120 &&
                                      resolvedThumb &&
                                      resolvedThumb.includes('ytimg.com') &&
                                      !resolvedThumb.includes('hqdefault.jpg')
                                    ) {
                                      setFailedImageUrls((prev) => ({
                                        ...prev,
                                        [resolvedThumb]: true,
                                      }));
                                      return;
                                    }
                                    if (resolvedThumb && nw > 0) {
                                      setLoadedImageDims((prev) => ({
                                        ...prev,
                                        [resolvedThumb]: { w: nw, h: nh },
                                      }));
                                    }
                                  }}
                                  onError={() => {
                                    if (resolvedThumb) {
                                      setFailedImageUrls((prev) => ({
                                        ...prev,
                                        [resolvedThumb]: true,
                                      }));
                                    }
                                  }}
                                  className={`relative z-10 w-full h-full transition-transform duration-300 ${
                                    isSmallSerpThumb
                                      ? 'object-contain p-3'
                                      : 'object-cover group-hover:scale-105'
                                  }`}
                                />
                              </>
                            ) : (
                              <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center gap-1.5 bg-[#141311]">
                                {item.isVideo ? (
                                  <Video className="w-7 h-7 text-[#D97757]/75" />
                                ) : (
                                  <Globe className="w-7 h-7 text-[#D97757]/75" />
                                )}
                                <span className="text-xs font-mono text-[#ECEAE4] truncate max-w-full">
                                  {item.platform || item.domain}
                                </span>
                                <span className="text-[10px] font-mono text-[#78756E] truncate max-w-full">
                                  {item.domain}
                                </span>
                              </div>
                            )}

                            {/* Top Engine, HD Resolution & Platform Overlay Badges */}
                            <div className="absolute top-2 left-2 right-2 z-20 flex items-center justify-between gap-1.5 pointer-events-none">
                              <div className="flex items-center gap-1">
                                <span
                                  className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold shadow ${
                                    item.engine === 'google_videos'
                                      ? 'bg-[#D97757] text-[#1A1917]'
                                      : item.engine === 'yandex'
                                        ? 'bg-[#E5A93C] text-[#1A1917]'
                                        : 'bg-[#181715]/90 text-[#ECEAE4] border border-[#383632]'
                                  }`}
                                >
                                  {formatEngineBadgeLabel(item.engine)}
                                </span>
                                {hasThumb && isHdThumb && (
                                  <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-[#6B9E78]/90 text-[#121110] shadow">
                                    HD
                                  </span>
                                )}
                              </div>

                              <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-[#161513]/90 text-[#ECEAE4] border border-[#383632] truncate max-w-[140px]">
                                {item.platform || item.domain}
                              </span>
                            </div>

                            {/* Play Button Overlay for Video Results */}
                            {(item.isVideo || Boolean(embedVideoUrl)) && (
                              <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none">
                                <div className="w-11 h-11 rounded-full bg-[#161513]/85 border border-[#D97757]/80 flex items-center justify-center shadow-lg group-hover:scale-110 group-hover:bg-[#D97757] transition-all">
                                  <Play className="w-4 h-4 text-[#ECEAE4] group-hover:text-[#1A1917] fill-current ml-0.5" />
                                </div>
                              </div>
                            )}

                            {/* Duration Badge */}
                            {item.duration && (
                              <div
                                data-testid={`describe-result-duration-badge-${idx}`}
                                className="absolute bottom-2 right-2 z-20 px-2 py-0.5 rounded bg-black/85 border border-[#383632] text-[10px] font-mono font-semibold text-[#ECEAE4] inline-flex items-center gap-1"
                              >
                                <Clock className="w-2.5 h-2.5 text-[#D97757]" />
                                <span>{item.duration}</span>
                              </div>
                            )}
                          </a>
                        )}

                        {/* Full-Res Lightbox Inspect Button */}
                        {!isPlayingInline && hasThumb && resolvedThumb && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setLightboxPhoto({
                                url: resolvedThumb,
                                title: item.title,
                                subtitle: `${item.platform || item.domain}${imgDims ? ` · ${imgDims.w}×${imgDims.h} px` : ''}`,
                                primaryUrl: item.url,
                              });
                            }}
                            title="Inspect full-resolution preview"
                            className="absolute bottom-2 left-2 z-20 px-2 py-0.5 rounded bg-black/80 hover:bg-[#D97757] text-[#ECEAE4] hover:text-[#1A1917] border border-[#383632] text-[10px] font-mono transition-colors cursor-pointer"
                          >
                            HD Preview
                          </button>
                        )}
                      </div>

                      {/* Card Body */}
                      <div className="p-3.5 space-y-2">
                        <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-[#A6A29A]">
                          <span className="truncate text-[#D97757] font-medium">
                            {item.domain}
                          </span>
                          {item.publishedDate && (
                            <span className="shrink-0 text-[#8E8A82]">
                              {item.publishedDate}
                            </span>
                          )}
                        </div>

                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="block group-hover:text-[#D97757] transition-colors"
                        >
                          <h4 className="text-xs font-semibold text-[#ECEAE4] leading-snug line-clamp-2">
                            {item.title}
                          </h4>
                        </a>

                        {item.channelOrAuthor && (
                          <p className="text-[11px] font-mono text-[#A6A29A] truncate">
                            Channel / Source: <span className="text-[#ECEAE4]">{item.channelOrAuthor}</span>
                          </p>
                        )}

                        {item.snippet && (
                          <p className="text-[11px] text-[#C7C4BC] leading-relaxed line-clamp-3">
                            {item.snippet}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Direct Clickable Link Footer */}
                    <div className="px-3.5 py-2.5 border-t border-[#2A2825] bg-[#161513]/70 flex items-center justify-between gap-2">
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid={`describe-result-link-${idx}`}
                        className="inline-flex items-center gap-1.5 text-[11px] font-mono font-semibold text-[#D97757] hover:underline truncate"
                      >
                        <span>{item.isVideo ? 'Watch Video' : 'Open Source'}</span>
                        <ExternalLink className="w-3 h-3 shrink-0" />
                      </a>
                      <span className="text-[10px] font-mono text-[#6E6B64] truncate max-w-[140px]">
                        #{idx + 1}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Fallback Candidate Entities Grid (Only shown when SerpApi is unavailable / returns 0 results) */}
        {serpResults.length === 0 && candidateEntities.length > 0 && (
          <div className="space-y-4" data-testid="description-candidate-matches">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2E2C29] pb-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#D97757]" />
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#ECEAE4]">
                  Fallback Candidate Matches ({candidateEntities.length})
                </h3>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
              {candidateEntities.map((entity, idx) => {
                const isPrimary = idx === 0;
                const validPhotos = Array.from(
                  new Set(
                    [
                      ...(entity.thumbnailUrl ? [entity.thumbnailUrl] : []),
                      ...(entity.imageGallery || []),
                    ].filter((u) => Boolean(u && !failedImageUrls[u]))
                  )
                );
                const selectedIdx = Math.min(
                  activePhotoIndexByCard[entity.id] ?? 0,
                  Math.max(0, validPhotos.length - 1)
                );
                const activePhotoUrl = validPhotos[selectedIdx];

                return (
                  <div
                    key={`${entity.id}_${idx}`}
                    data-testid={`description-candidate-card-${idx + 1}`}
                    className={`rounded-xl overflow-hidden border flex flex-col justify-between transition-all ${
                      isPrimary
                        ? 'bg-[#1D1B18] border-[#D97757]/60 shadow-lg'
                        : 'bg-[#181715] border-[#2E2C29]'
                    }`}
                  >
                    <div>
                      {activePhotoUrl && (
                        <div className="relative h-44 w-full bg-[#121110] border-b border-[#2A2825] overflow-hidden">
                          <img
                            src={activePhotoUrl}
                            alt={entity.name}
                            onError={() =>
                              setFailedImageUrls((prev) => ({
                                ...prev,
                                [activePhotoUrl]: true,
                              }))
                            }
                            className="w-full h-full object-contain p-2"
                          />
                        </div>
                      )}
                      <div className="p-3.5 space-y-2">
                        <h4 className="text-sm font-semibold text-[#ECEAE4]">{entity.name}</h4>
                        <p className="text-[11px] font-mono text-[#D97757]">
                          {entity.creatorOrOrigin} · {entity.releaseYearOrEra}
                        </p>
                        <p className="text-xs text-[#C7C4BC] leading-relaxed">
                          {entity.whyItMatches}
                        </p>
                      </div>
                    </div>
                    <div className="px-3.5 py-2.5 border-t border-[#2A2825] bg-[#161513]/60 flex items-center justify-between">
                      <a
                        href={entity.primaryUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[#D97757] hover:underline"
                      >
                        Open Link
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Secondary Summary & Pivot Queries Footer */}
        {geminiReport && (
          <div
            data-testid="describe-findings-dossier"
            className="pt-3 border-t border-[#2E2C29] grid grid-cols-1 lg:grid-cols-12 gap-4"
          >
            <div className="lg:col-span-7 bg-[#181715] border border-[#2E2C29] rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[10px] font-mono uppercase tracking-wider text-[#D97757] font-semibold">
                  Search Summary &amp; Query Refinements
                </span>
                <span className="px-2 py-0.5 rounded text-[11px] font-mono font-semibold bg-[#6B9E78]/15 text-[#6B9E78] border border-[#6B9E78]/30">
                  {geminiReport.confidenceScore ?? 92}% Confidence
                </span>
              </div>

              <div>
                <h3 className="text-base font-serif-editorial font-semibold text-[#ECEAE4]">
                  {geminiReport.likelyTitle}
                </h3>
                <p className="text-xs font-mono text-[#A6A29A] mt-0.5">
                  {geminiReport.likelyCreatorOrSource}
                </p>
              </div>

              <p className="text-xs text-[#C7C4BC] leading-relaxed">
                {geminiReport.executiveSummary}
              </p>

              {visibleClues.length > 0 && (
                <div className="pt-2 border-t border-[#262421] space-y-1.5">
                  <span className="block text-[10px] font-mono uppercase tracking-wider text-[#A6A29A]">
                    Detected Platforms &amp; Clues
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {visibleClues.slice(0, 8).map((clue, idx) => (
                      <span
                        key={idx}
                        className="px-2 py-0.5 rounded bg-[#22211E] border border-[#33312E] text-[11px] text-[#ECEAE4]"
                      >
                        {clue}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {(geminiReport.searchQueriesSuggested || []).length > 0 && (
                <div className="pt-2 border-t border-[#262421] space-y-1.5">
                  <span className="block text-[10px] font-mono uppercase tracking-wider text-[#A6A29A]">
                    Re-run with Crisp Query
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {geminiReport.searchQueriesSuggested.map((q, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => void handleRunDescriptionSearch(undefined, q)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#22211E] hover:bg-[#2C2A26] border border-[#383632] hover:border-[#D97757]/50 text-[11px] font-mono text-[#D97757] transition-colors cursor-pointer"
                      >
                        <Search className="w-3 h-3" />
                        <span>{q}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="lg:col-span-5 bg-[#181715] border border-[#2E2C29] rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5 text-[#D97757]" />
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[#ECEAE4]">
                    Direct Web Links ({groundedLinks.length})
                  </h4>
                </div>
                <span className="text-[10px] font-mono text-[#A6A29A]">
                  {serpapiStatus?.called ? 'SerpApi Index' : 'Search Grounding'}
                </span>
              </div>

              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {groundedLinks.map((link, idx) => (
                  <a
                    key={idx}
                    href={link.uri}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block p-2.5 rounded-lg bg-[#1F1E1B] hover:bg-[#282622] border border-[#2E2C29] hover:border-[#D97757]/40 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#ECEAE4] line-clamp-1">
                        {link.title}
                      </span>
                      <ExternalLink className="w-3 h-3 text-[#D97757] shrink-0" />
                    </div>
                    <span className="block text-[10px] font-mono text-[#A6A29A] mt-0.5 truncate">
                      {link.domain} · {link.uri}
                    </span>
                  </a>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Full-Resolution Photo Lightbox Modal */}
      {lightboxPhoto && (
        <div
          data-testid="describe-photo-lightbox"
          onClick={() => setLightboxPhoto(null)}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#1A1917] border border-[#383632] rounded-xl max-w-2xl w-full overflow-hidden shadow-2xl"
          >
            <div className="px-4 py-3 border-b border-[#2E2C29] flex items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-semibold text-[#ECEAE4]">
                  {lightboxPhoto.title}
                </h4>
                <p className="text-[11px] font-mono text-[#A6A29A]">
                  {lightboxPhoto.subtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLightboxPhoto(null)}
                className="px-2.5 py-1 rounded bg-[#252422] hover:bg-[#33312E] text-xs font-mono text-[#ECEAE4] cursor-pointer"
              >
                Close
              </button>
            </div>
            <div className="bg-[#100F0E] max-h-[65vh] flex items-center justify-center p-4">
              <img
                src={lightboxPhoto.url}
                alt={lightboxPhoto.title}
                className="max-h-[58vh] w-auto object-contain rounded"
              />
            </div>
            <div className="px-4 py-2.5 border-t border-[#2E2C29] bg-[#161513] flex items-center justify-between gap-2">
              <a
                href={lightboxPhoto.primaryUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-mono text-[#D97757] hover:underline"
              >
                Open Original Source Page
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <a
                href={lightboxPhoto.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-mono text-[#A6A29A] hover:text-[#ECEAE4]"
              >
                Open Raw Image URL
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
