import React, { useState, useEffect } from 'react';
import {
  AggregatedLensMatch,
  DescriptionCandidateEntity,
  DescriptionQueryHistorySnapshot,
  DescriptionSubjectCategory,
  GeminiDetectiveReport,
} from '../types/frametrace';
import { buildDeterministicDescriptionSearchResult } from '../utils/frameMath';
import {
  SearchVideoPreviewModal,
  type SearchVideoPreviewResultItem,
} from './SearchVideoPreviewModal';
import {
  buildSeenQueryKey,
  clientDescriptionCache,
  computeDisplayDomain,
  DEFAULT_SEARXNG_INSTANCE_URL,
  DescriptionProviderOption,
  DescriptionSearchEngineMode,
  DescriptionSerpApiStatusTelemetry,
  DescriptionSerpSearchResultItem,
  enrichSubjectReportWithResults,
  EXAMPLE_SUBJECT_PRESETS,
  formatDescribeDossierMarkdown,
  loadSeenUrlsByQueryFromStorage,
  parseDescribeApiResponse,
  saveSeenUrlsByQueryToStorage,
  SearchDepthMode,
  SearchIntentCategory,
  SeenQueryHistoryEntry,
  unwrapClientSearchRedirectUrl,
} from './search/descriptionSearchUtils';
import { SearchFilterToolbar } from './search/SearchFilterToolbar';
import { LightboxPhotoPayload, SearchResultGrid } from './search/SearchResultGrid';

export * from './search/descriptionSearchUtils';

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

const getStorageStr = (key: string, fallback = ''): string => {
  try {
    return typeof window !== 'undefined' ? localStorage.getItem(key) || fallback : fallback;
  } catch {
    return fallback;
  }
};

const setStorageStr = (key: string, val: string): void => {
  try {
    if (typeof window !== 'undefined') localStorage.setItem(key, val);
  } catch {
    // ignore storage quota errors
  }
};

export const DescriptionSearchPanel: React.FC<DescriptionSearchPanelProps> = ({
  restoredSnapshot,
  onRecordHistoryTrace,
}) => {
  const [subjectCategory, setSubjectCategory] = useState<DescriptionSubjectCategory>('any');
  const [description, setDescription] = useState<string>('');
  const [eraOrYearHint, setEraOrYearHint] = useState<string>('');
  const [quoteOrDialogueHint, setQuoteOrDialogueHint] = useState<string>('');
  const [visualDetailsHint, setVisualDetailsHint] = useState<string>('');

  const [engineMode, setEngineMode] = useState<DescriptionSearchEngineMode>('all');
  const [safeSearchOff, setSafeSearchOff] = useState<boolean>(
    () => getStorageStr('frametrace_safesearch_off_v1') === 'true'
  );
  const [excludeEncyclopedia, setExcludeEncyclopedia] = useState<boolean>(true);
  const [smartQueryMode, setSmartQueryMode] = useState<boolean>(true);
  const [smartQueryBoost, setSmartQueryBoost] = useState<boolean>(true);
  const [intentCategory, setIntentCategory] = useState<SearchIntentCategory>('auto');
  const [strictRelevance, setStrictRelevance] = useState<boolean>(true);
  const [hasThumbnailOnly, setHasThumbnailOnly] = useState<boolean>(false);
  const [searchDepth, setSearchDepth] = useState<SearchDepthMode>(() =>
    getStorageStr('frametrace_desc_search_depth_v1') === 'deep' ? 'deep' : 'standard'
  );
  const [seenUrlsByQuery, setSeenUrlsByQuery] = useState<Record<string, SeenQueryHistoryEntry>>(
    () => loadSeenUrlsByQueryFromStorage()
  );
  const [activeSearchRound, setActiveSearchRound] = useState<number>(1);
  const [lastExecutedQueryKey, setLastExecutedQueryKey] = useState<string>('');

  const [isSearching, setIsSearching] = useState(false);
  const [searchStepText, setSearchStepText] = useState('');
  const [progressPercent, setProgressPercent] = useState(0);
  const [geminiReport, setGeminiReport] = useState<GeminiDetectiveReport | null>(null);
  const [candidateEntities, setCandidateEntities] = useState<DescriptionCandidateEntity[]>([]);
  const [lensMatches, setLensMatches] = useState<AggregatedLensMatch[]>([]);
  const [serpResults, setSerpResults] = useState<DescriptionSerpSearchResultItem[]>([]);
  const [serpapiStatus, setSerpapiStatus] = useState<DescriptionSerpApiStatusTelemetry | null>(null);
  const [serverSerpApiConfigured, setServerSerpApiConfigured] = useState<boolean | null>(null);
  const [describeDossierCopied, setDescribeDossierCopied] = useState<boolean>(false);
  const [activeProviderPref, setActiveProviderPref] = useState<DescriptionProviderOption>(() => {
    const raw = getStorageStr('frametrace_search_provider_v1', 'auto').trim().toLowerCase();
    return raw === 'searxng' || raw === 'serper' || raw === 'serpapi' || raw === 'auto' ? raw : 'auto';
  });
  const [searxngUrl, setSearxngUrl] = useState<string>(() =>
    getStorageStr('frametrace_searxng_url_v1', DEFAULT_SEARXNG_INSTANCE_URL).replace(/\/+$/, '')
  );
  const [isTestingSearxng, setIsTestingSearxng] = useState<boolean>(false);
  const [searxngTestResult, setSearxngTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [lightboxPhoto, setLightboxPhoto] = useState<LightboxPhotoPayload | null>(null);
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const [previewItems, setPreviewItems] = useState<SearchVideoPreviewResultItem[] | null>(null);

  const openPreviewAt = (list: DescriptionSerpSearchResultItem[], idx: number) => {
    setPreviewItems(
      list.map((entry) => {
        const cleanUrl = unwrapClientSearchRedirectUrl(entry.url) || entry.url;
        return {
          id: entry.id,
          title: entry.title,
          url: cleanUrl,
          thumbnail: entry.imageUrl || entry.previewImageUrl || entry.thumbnail,
          duration: entry.duration,
          domain: computeDisplayDomain(cleanUrl, entry.domain),
          snippet: entry.snippet,
          isVideo: entry.isVideo,
        };
      })
    );
    setPreviewIndex(idx);
  };

  useEffect(() => {
    let active = true;
    const checkSerpApiStatus = async () => {
      try {
        const clientSerpKey = getStorageStr('frametrace_serpapi_key_v1');
        const clientSerperKey = getStorageStr('frametrace_serper_key_v1');
        const storedSearxng = getStorageStr('frametrace_searxng_url_v1');
        const clientSearxng = (storedSearxng || DEFAULT_SEARXNG_INSTANCE_URL).replace(/\/+$/, '');
        if (!storedSearxng) setStorageStr('frametrace_searxng_url_v1', clientSearxng);
        setSearxngUrl(clientSearxng);
        const storedProvider = getStorageStr('frametrace_search_provider_v1', 'auto').trim().toLowerCase();
        if (storedProvider === 'searxng' || storedProvider === 'serper' || storedProvider === 'serpapi' || storedProvider === 'auto') {
          setActiveProviderPref(storedProvider);
        }
        const [resp, sxResp] = await Promise.all([
          fetch('/api/config/serpapi').catch(() => null),
          fetch('/api/config/searxng').catch(() => null),
        ]);
        if (!active) return;
        const data = resp && resp.ok ? await resp.json().catch(() => null) : null;
        const sxData = sxResp && sxResp.ok ? await sxResp.json().catch(() => null) : null;
        setServerSerpApiConfigured(
          Boolean(
            data?.configured ||
              data?.serperConfigured ||
              sxData?.searxngConfigured ||
              sxData?.hasServerSearxngUrl ||
              clientSearxng.length > 5 ||
              clientSerpKey.trim().length > 5 ||
              clientSerperKey.trim().length > 5
          )
        );
      } catch {
        // Ignore network errors on initial check
      }
    };
    void checkSerpApiStatus();
    const handleConfigUpdate = () => void checkSerpApiStatus();
    window.addEventListener('frametrace-serp-config-updated', handleConfigUpdate);
    return () => {
      active = false;
      window.removeEventListener('frametrace-serp-config-updated', handleConfigUpdate);
    };
  }, []);

  const handleSelectProvider = (nextProvider: DescriptionProviderOption) => {
    setActiveProviderPref(nextProvider);
    setStorageStr('frametrace_search_provider_v1', nextProvider);
    window.dispatchEvent(new Event('frametrace-serp-config-updated'));
    void fetch('/api/config/searxng', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        clientSearxngUrl: searxngUrl.trim().replace(/\/+$/, ''),
        descriptionProvider: nextProvider,
      }),
    }).catch(() => {});
  };

  const handleSaveAndTestSearxngInline = async () => {
    const cleanUrl = searxngUrl.trim().replace(/\/+$/, '');
    setSearxngUrl(cleanUrl);
    setIsTestingSearxng(true);
    setSearxngTestResult(null);
    setStorageStr('frametrace_searxng_url_v1', cleanUrl);
    window.dispatchEvent(new Event('frametrace-serp-config-updated'));
    try {
      await fetch('/api/config/searxng', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientSearxngUrl: cleanUrl, descriptionProvider: activeProviderPref }),
      }).catch(() => {});
      const resp = await fetch('/api/searxng/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ searxngUrl: cleanUrl }),
      });
      const data = await resp.json().catch(() => null);
      if (data && typeof data.ok === 'boolean') {
        setSearxngTestResult({
          ok: data.ok,
          message:
            data.message ||
            (data.ok ? `Connected to ${data.url || cleanUrl} (0 credits)` : `Connection failed: ${data.error || 'Unreachable'}`),
        });
      } else {
        setSearxngTestResult({ ok: false, message: `SearXNG connection check failed (HTTP ${resp.status}).` });
      }
    } catch (err: unknown) {
      setSearxngTestResult({
        ok: false,
        message: err instanceof Error ? `Failed to test SearXNG connection: ${err.message}` : 'Failed to test SearXNG connection.',
      });
    } finally {
      setIsTestingSearxng(false);
    }
  };

  const handleToggleSafeSearchOff = () => {
    setSafeSearchOff((prev) => {
      const next = !prev;
      setStorageStr('frametrace_safesearch_off_v1', next ? 'true' : 'false');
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
  }, [restoredSnapshot]);

  const handleSelectIntentCategory = (nextCat: SearchIntentCategory) => {
    setIntentCategory(nextCat);
    if (nextCat === 'unfiltered') {
      setSafeSearchOff(true);
      setExcludeEncyclopedia(true);
      setStorageStr('frametrace_safesearch_off_v1', 'true');
    } else if (nextCat === 'social' || nextCat === 'music') {
      setExcludeEncyclopedia(true);
    }
  };

  const handleSelectSearchDepth = (nextDepth: SearchDepthMode) => {
    setSearchDepth(nextDepth);
    setStorageStr('frametrace_desc_search_depth_v1', nextDepth);
  };

  const handleResetSeenForCurrentQuery = () => {
    const cleanDesc = description.trim();
    const targetKey = lastExecutedQueryKey || buildSeenQueryKey(cleanDesc, intentCategory, subjectCategory);
    const alsoBaseKey = buildSeenQueryKey(cleanDesc, intentCategory, subjectCategory);
    const nextMap = { ...loadSeenUrlsByQueryFromStorage(), ...seenUrlsByQuery };
    delete nextMap[targetKey];
    delete nextMap[alsoBaseKey];
    setSeenUrlsByQuery(saveSeenUrlsByQueryToStorage(nextMap));
    setActiveSearchRound(1);
    setSerpapiStatus((prev) =>
      prev
        ? {
            ...prev,
            searchRound: 1,
            previouslySeenHiddenCount: 0,
            exhaustedFreshResults: false,
            exhaustedFreshMessage: undefined,
          }
        : null
    );
    clientDescriptionCache.clear();
    if (cleanDesc) {
      void handleRunDescriptionSearch(undefined, cleanDesc, { forcedRound: 1, resetSeen: true });
    }
  };

  const handleLoadFreshWave = () => {
    const cleanDesc = description.trim();
    if (!cleanDesc || isSearching) return;
    void handleRunDescriptionSearch(undefined, cleanDesc, {
      forcedRound: Math.max(2, activeSearchRound + 1),
    });
  };

  const handleClearForm = () => {
    setDescription('');
    setEraOrYearHint('');
    setQuoteOrDialogueHint('');
    setVisualDetailsHint('');
    setSubjectCategory('any');
    setIntentCategory('auto');
    setActiveSearchRound(1);
    setLastExecutedQueryKey('');
    setGeminiReport(null);
    setCandidateEntities([]);
    setLensMatches([]);
    setSerpResults([]);
    setSerpapiStatus(null);
    setLightboxPhoto(null);
  };

  const handleRunDescriptionSearch = async (
    e?: React.FormEvent,
    customDescription?: string,
    roundOptions?: { forcedRound?: number; resetSeen?: boolean }
  ) => {
    if (e) e.preventDefault();
    const cleanDesc = (customDescription ?? description).trim();
    if (!cleanDesc) return;
    if (customDescription !== undefined) setDescription(cleanDesc);

    const cleanEra = eraOrYearHint.trim();
    const cleanQuote = quoteOrDialogueHint.trim();
    const cleanVisual = visualDetailsHint.trim();
    const clientSerpApiKey = getStorageStr('frametrace_serpapi_key_v1');
    const clientSerperApiKey = getStorageStr('frametrace_serper_key_v1');
    const clientSearxngUrl = (searxngUrl || getStorageStr('frametrace_searxng_url_v1', DEFAULT_SEARXNG_INSTANCE_URL))
      .trim()
      .replace(/\/+$/, '');
    setStorageStr('frametrace_searxng_url_v1', clientSearxngUrl);
    const searchProvider: DescriptionProviderOption = activeProviderPref;

    let customBoostDomains: Record<string, string> = {};
    try {
      const rawBoost = getStorageStr('frametrace_custom_boost_domains_v1');
      if (rawBoost) {
        const parsed = JSON.parse(rawBoost);
        if (parsed && typeof parsed === 'object') customBoostDomains = parsed as Record<string, string>;
      }
    } catch {
      // ignore json parse errors
    }
    const customBlockedDomains = getStorageStr('frametrace_custom_blocked_domains_v1');

    const currentSeenMap = roundOptions?.resetSeen ? {} : loadSeenUrlsByQueryFromStorage();
    const querySignature = buildSeenQueryKey(cleanDesc, intentCategory, subjectCategory);
    const existingSeenEntry = roundOptions?.resetSeen
      ? undefined
      : currentSeenMap[querySignature] || seenUrlsByQuery[querySignature];

    const effectiveRound =
      roundOptions?.forcedRound !== undefined
        ? Math.max(1, roundOptions.forcedRound)
        : existingSeenEntry && existingSeenEntry.urls.length > 0
          ? Math.max(2, (existingSeenEntry.round || 1) + 1)
          : 1;

    const excludeUrls: string[] =
      effectiveRound > 1 && existingSeenEntry && Array.isArray(existingSeenEntry.urls)
        ? existingSeenEntry.urls
        : [];

    setActiveSearchRound(effectiveRound);
    setLastExecutedQueryKey(querySignature);

    const packedSubjectCategory = `${subjectCategory}||__FT_INTENT__||${JSON.stringify({
      category: intentCategory,
      smartQueryBoost,
      customBoostDomains,
      customBlockedDomains,
      searchDepth,
      searchRound: effectiveRound,
      excludeUrls,
    })}`;

    const cacheKey = [
      cleanDesc.toLowerCase(),
      subjectCategory,
      intentCategory,
      searchDepth,
      `round:${effectiveRound}`,
      `seen:${excludeUrls.length}`,
      smartQueryBoost ? 'boost:1' : 'boost:0',
      JSON.stringify(customBoostDomains),
      customBlockedDomains.toLowerCase(),
      cleanEra.toLowerCase(),
      cleanQuote.toLowerCase(),
      cleanVisual.toLowerCase(),
      engineMode,
      searchProvider,
      clientSearxngUrl.toLowerCase(),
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
      if (!onRecordHistoryTrace) return;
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
    };

    const cached = clientDescriptionCache.get(cacheKey);
    if (cached && cached.serpapiStatus?.called) {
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
    const providerDisplayLabel =
      searchProvider === 'searxng'
        ? 'SearXNG (0 credits)'
        : searchProvider === 'serper'
          ? 'Serper.dev'
          : searchProvider === 'serpapi'
            ? 'SerpApi'
            : clientSearxngUrl
              ? 'Auto (SearXNG 0-credit first → Serper.dev → SerpApi)'
              : 'Auto (Serper.dev → SerpApi)';
    setSearchStepText(
      `Querying ${providerDisplayLabel} (${engineMode === 'all' ? 'Google Videos + Google Web + Yandex' : engineMode}) for real video & web matches...`
    );

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 50000);

    try {
      const resp = await fetch('/api/search/describe', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(clientSerpApiKey.trim() ? { 'x-serpapi-key': clientSerpApiKey.trim() } : {}),
          ...(clientSerperApiKey.trim() ? { 'x-serper-key': clientSerperApiKey.trim() } : {}),
          ...(clientSearxngUrl ? { 'x-searxng-url': clientSearxngUrl } : {}),
          'x-search-provider': searchProvider,
          'x-description-provider': searchProvider,
        },
        body: JSON.stringify({
          description: cleanDesc,
          subjectCategory: packedSubjectCategory,
          category: intentCategory,
          smartQueryBoost,
          customBoostDomains,
          customBlockedDomains,
          eraOrYearHint: cleanEra,
          quoteOrDialogueHint: cleanQuote,
          visualDetailsHint: cleanVisual,
          engine: engineMode,
          safeSearchOff: intentCategory === 'unfiltered' ? true : safeSearchOff,
          excludeEncyclopedia:
            intentCategory === 'unfiltered' || intentCategory === 'social' || intentCategory === 'music'
              ? true
              : excludeEncyclopedia,
          smartQueryMode,
          searchDepth,
          searchRound: effectiveRound,
          excludeUrls,
          clientSerpApiKey: clientSerpApiKey.trim() || undefined,
          clientSerperApiKey: clientSerperApiKey.trim() || undefined,
          clientSearxngUrl: clientSearxngUrl || undefined,
          searxngUrl: clientSearxngUrl || undefined,
          searchProvider,
          descriptionProvider: searchProvider,
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);
      setProgressPercent(88);
      setSearchStepText('Ranking real video & web results...');

      const data = resp.ok ? await resp.json() : null;
      const parsed = parseDescribeApiResponse({
        data,
        cleanDesc,
        fallback,
        engineMode,
        searchProvider,
        safeSearchOff,
        excludeEncyclopedia,
        intentCategory,
        searchDepth,
        effectiveRound,
        excludeUrls,
      });

      if (parsed.autoSafeSearchOff && !safeSearchOff) setSafeSearchOff(true);
      if (parsed.nextSerpapiStatus) {
        setServerSerpApiConfigured(
          Boolean(
            parsed.nextSerpapiStatus.configured ||
              parsed.nextSerpapiStatus.serperConfigured ||
              parsed.nextSerpapiStatus.searxngConfigured
          )
        );
      }

      let nextSerpResults = parsed.nextSerpResults;
      const nextSerpapiStatus = parsed.nextSerpapiStatus;
      if (effectiveRound > 1 && !nextSerpapiStatus?.exhaustedFreshResults) {
        nextSerpResults = nextSerpResults.map((item) => ({
          ...item,
          isFresh: item.isFresh ?? true,
          searchRound: item.searchRound || effectiveRound,
        }));
      }

      if (nextSerpResults.length > 0) {
        const returnedUrls = nextSerpResults.map((r) => String(r.url || '').trim()).filter(Boolean);
        setSeenUrlsByQuery((prev) => {
          const baseMap = roundOptions?.resetSeen ? {} : { ...prev };
          const priorUrls = baseMap[querySignature]?.urls || excludeUrls;
          const mergedUrls = Array.from(new Set([...priorUrls, ...returnedUrls]));
          return saveSeenUrlsByQueryToStorage({
            ...baseMap,
            [querySignature]: { round: effectiveRound, urls: mergedUrls, updatedAt: Date.now() },
          });
        });
      }

      if (nextSerpapiStatus?.called && nextSerpResults.length > 0 && effectiveRound === 1) {
        clientDescriptionCache.set(cacheKey, {
          report: parsed.report,
          candidateEntities: parsed.entities,
          matches: parsed.matches,
          serpResults: nextSerpResults,
          serpapiStatus: nextSerpapiStatus,
        });
      }

      setProgressPercent(100);
      setGeminiReport(parsed.report);
      setCandidateEntities(parsed.entities);
      setLensMatches(parsed.matches);
      setSerpResults(nextSerpResults);
      setSerpapiStatus(nextSerpapiStatus);
      recordTrace(parsed.report, parsed.entities, parsed.matches);
    } catch (err: any) {
      clearTimeout(timeoutId);
      const enrichedFallbackReport = enrichSubjectReportWithResults(cleanDesc, fallback.report, []);
      setGeminiReport(enrichedFallbackReport);
      setCandidateEntities(fallback.candidateEntities);
      setLensMatches(fallback.matches);
      setSerpResults([]);
      setSerpapiStatus({
        configured: Boolean(serverSerpApiConfigured || clientSearxngUrl),
        searxngConfigured: Boolean(clientSearxngUrl),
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
      recordTrace(enrichedFallbackReport, fallback.candidateEntities, fallback.matches);
    } finally {
      setIsSearching(false);
      setSearchStepText('');
      setProgressPercent(0);
    }
  };

  const handleApplyExampleSubjectPreset = (preset: (typeof EXAMPLE_SUBJECT_PRESETS)[number]) => {
    setSubjectCategory(preset.category);
    setDescription(preset.description);
    setVisualDetailsHint(preset.visualHint);
    setQuoteOrDialogueHint(preset.quoteHint);
    setEraOrYearHint(preset.eraHint);
    void handleRunDescriptionSearch(undefined, preset.description);
  };

  const handleCopyDescribeDossierMarkdown = async () => {
    if (!geminiReport) return;
    const md = formatDescribeDossierMarkdown(geminiReport, description);
    try {
      await navigator.clipboard.writeText(md);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = md;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setDescribeDossierCopied(true);
    window.setTimeout(() => setDescribeDossierCopied(false), 2400);
  };

  const isSerpApiMissing = Boolean(
    (serpapiStatus &&
      !serpapiStatus.configured &&
      !serpapiStatus.serperConfigured &&
      !serpapiStatus.searxngConfigured &&
      !searxngUrl.trim()) ||
      (!serpapiStatus && serverSerpApiConfigured === false && !searxngUrl.trim())
  );

  return (
    <section
      data-testid="description-search-panel"
      className="bg-[#22211F] border border-[#D97757]/30 rounded-xl overflow-hidden shadow-xl"
    >
      <SearchFilterToolbar
        description={description}
        setDescription={setDescription}
        subjectCategory={subjectCategory}
        setSubjectCategory={setSubjectCategory}
        eraOrYearHint={eraOrYearHint}
        setEraOrYearHint={setEraOrYearHint}
        quoteOrDialogueHint={quoteOrDialogueHint}
        setQuoteOrDialogueHint={setQuoteOrDialogueHint}
        visualDetailsHint={visualDetailsHint}
        setVisualDetailsHint={setVisualDetailsHint}
        engineMode={engineMode}
        setEngineMode={setEngineMode}
        safeSearchOff={safeSearchOff}
        onToggleSafeSearchOff={handleToggleSafeSearchOff}
        excludeEncyclopedia={excludeEncyclopedia}
        setExcludeEncyclopedia={setExcludeEncyclopedia}
        smartQueryMode={smartQueryMode}
        setSmartQueryMode={setSmartQueryMode}
        smartQueryBoost={smartQueryBoost}
        setSmartQueryBoost={setSmartQueryBoost}
        intentCategory={intentCategory}
        onSelectIntentCategory={handleSelectIntentCategory}
        strictRelevance={strictRelevance}
        setStrictRelevance={setStrictRelevance}
        hasThumbnailOnly={hasThumbnailOnly}
        setHasThumbnailOnly={setHasThumbnailOnly}
        searchDepth={searchDepth}
        onSelectSearchDepth={handleSelectSearchDepth}
        activeProviderPref={activeProviderPref}
        onSelectProvider={handleSelectProvider}
        searxngUrl={searxngUrl}
        setSearxngUrl={setSearxngUrl}
        isTestingSearxng={isTestingSearxng}
        searxngTestResult={searxngTestResult}
        setSearxngTestResult={setSearxngTestResult}
        onSaveAndTestSearxngInline={handleSaveAndTestSearxngInline}
        serpapiStatus={serpapiStatus}
        isSerpApiMissing={isSerpApiMissing}
        isSearching={isSearching}
        onSearch={(e) => void handleRunDescriptionSearch(e)}
        onClearForm={handleClearForm}
        onApplyExampleSubjectPreset={handleApplyExampleSubjectPreset}
      />

      <SearchResultGrid
        results={serpResults}
        candidateEntities={candidateEntities}
        lensMatches={lensMatches}
        geminiReport={geminiReport}
        serpapiStatus={serpapiStatus}
        isSearching={isSearching}
        progressPercent={progressPercent}
        searchStepText={searchStepText}
        description={description}
        visualDetailsHint={visualDetailsHint}
        quoteOrDialogueHint={quoteOrDialogueHint}
        eraOrYearHint={eraOrYearHint}
        intentCategory={intentCategory}
        subjectCategory={subjectCategory}
        searchDepth={searchDepth}
        activeSearchRound={activeSearchRound}
        lastExecutedQueryKey={lastExecutedQueryKey}
        seenUrlsByQuery={seenUrlsByQuery}
        hasThumbnailOnly={hasThumbnailOnly}
        strictRelevance={strictRelevance}
        describeDossierCopied={describeDossierCopied}
        lightboxPhoto={lightboxPhoto}
        onOpenPreview={openPreviewAt}
        onOpenLightbox={setLightboxPhoto}
        onLoadFreshWave={handleLoadFreshWave}
        onResetSeenForCurrentQuery={handleResetSeenForCurrentQuery}
        onCopyDescribeDossierMarkdown={handleCopyDescribeDossierMarkdown}
        onRunSuggestedQuery={(q) => void handleRunDescriptionSearch(undefined, q)}
      />

      {previewIndex !== null && previewItems && (
        <SearchVideoPreviewModal
          results={previewItems}
          currentIndex={previewIndex}
          onChangeIndex={setPreviewIndex}
          onClose={() => {
            setPreviewIndex(null);
            setPreviewItems(null);
          }}
        />
      )}
    </section>
  );
};
