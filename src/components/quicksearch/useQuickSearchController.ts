/**
 * src/components/quicksearch/useQuickSearchController.ts
 * Stateful controller hook for Quick Search queries, image batching/buffering,
 * AI-filter audit records, blocklists, and Global Safe Mode synchronization.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { evaluateSafeModeContent } from '../../utils/safeModeStore';
import {
  AiVisionScreenerStatus,
  BlockedAiImageRecord,
  extractClientImageSlug,
  getSavedCustomBlockedDomains,
  IMAGES_PAGE_BATCH_SIZE,
  isResultBlocked,
  MAX_IMAGES_PER_LOAD_BEFORE_BUFFER,
  MIN_IMAGES_PER_LOAD,
  normalizeMediaDedupKey,
  parseBlockedDomainSet,
  QuickCategory,
  QuickResult,
  QuickSearchResponse,
  QuickTab,
} from './quickTabTypes';
import {
  dedupeBlockedAiRecords,
  extractBlockedAiKeys,
  mergeAiVisionStatus,
} from './quickSearchDedupe';

export interface UseQuickSearchControllerOptions {
  searxngUrl?: string;
  globalSafeMode: boolean;
  onSearchRecorded: (entry: { query: string; tab: QuickTab; resultCount: number }) => void;
}

export function useQuickSearchController({
  searxngUrl,
  globalSafeMode,
  onSearchRecorded,
}: UseQuickSearchControllerOptions) {
  const [inputValue, setInputValue] = useState('');
  const [activeTab, setActiveTab] = useState<QuickTab>('all');
  const [category, setCategory] = useState<QuickCategory>('auto');
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<QuickResult[] | null>(null);
  const [currentQuery, setCurrentQuery] = useState('');
  const [pageno, setPageno] = useState(1);
  const [hasSearched, setHasSearched] = useState(false);
  const [endOfResultsReached, setEndOfResultsReached] = useState(false);

  const [thumbnailsOnlyVideos, setThumbnailsOnlyVideos] = useState(true);
  const [hideAiImages, setHideAiImages] = useState(true);
  const [blockedAiImages, setBlockedAiImages] = useState<BlockedAiImageRecord[]>([]);
  const [aiVisionStatus, setAiVisionStatus] = useState<AiVisionScreenerStatus | null>(null);
  const [showBlockedAiInspector, setShowBlockedAiInspector] = useState(false);
  const [imageSearchRunId, setImageSearchRunId] = useState(0);
  const [failedVideoThumbUrls, setFailedVideoThumbUrls] = useState<Set<string>>(() => new Set());

  const seenMediaKeysRef = useRef<Map<string, number>>(new Map());
  const seenQueryKeyRef = useRef<string>('');
  const nextCursorRef = useRef<string | undefined>(undefined);
  const consecutiveEmptyImagesRef = useRef<number>(0);
  const bufferedImagesRef = useRef<QuickResult[]>([]);
  const blockedAiMediaKeysRef = useRef<Set<string>>(new Set());
  const onSearchRecordedRef = useRef(onSearchRecorded);
  onSearchRecordedRef.current = onSearchRecorded;

  const handleMarkVideoThumbInvalid = useCallback((url: string) => {
    if (!url) return;
    setFailedVideoThumbUrls((prev) => {
      if (prev.has(url)) return prev;
      const next = new Set(prev);
      next.add(url);
      return next;
    });
  }, []);

  const isItemInBlockedAiKeys = useCallback(
    (item: { url?: string; thumbnail?: string; imgSrc?: string }): boolean => {
      const set = blockedAiMediaKeysRef.current;
      if (set.size === 0) return false;
      for (const k of extractBlockedAiKeys(item)) {
        if (set.has(k)) return true;
      }
      return false;
    },
    []
  );

  const recordBlockedAiKeys = useCallback((records?: BlockedAiImageRecord[]) => {
    if (!Array.isArray(records) || records.length === 0) return;
    for (const rec of records) {
      for (const k of extractBlockedAiKeys(rec)) {
        blockedAiMediaKeysRef.current.add(k);
      }
    }
  }, []);

  const resetPaginationRefs = useCallback(() => {
    seenMediaKeysRef.current = new Map();
    seenQueryKeyRef.current = '';
    nextCursorRef.current = undefined;
    consecutiveEmptyImagesRef.current = 0;
    bufferedImagesRef.current = [];
    blockedAiMediaKeysRef.current = new Set();
  }, []);

  const resolvedSearxng =
    searxngUrl ||
    (() => {
      try {
        return localStorage.getItem('frametrace_searxng_url_v1') || undefined;
      } catch {
        return undefined;
      }
    })();

  const doSearch = useCallback(
    async (
      query: string,
      tab: QuickTab,
      page: number,
      overrides?: { category?: QuickCategory; hideAiImages?: boolean }
    ) => {
      const trimmed = query.trim();
      if (!trimmed) return;
      const rawCategory = overrides?.category ?? category;
      const effectiveSafeSearch = !globalSafeMode;
      const effectiveHideAi = overrides?.hideAiImages ?? hideAiImages;
      const effectiveCategory: QuickCategory =
        globalSafeMode && rawCategory === 'unfiltered' ? 'auto' : rawCategory;

      setLoading(true);
      setError(null);
      setEndOfResultsReached(false);
      setFailedVideoThumbUrls(new Set());
      try {
        const queryKey = `${trimmed.toLowerCase()}::${tab}::${effectiveCategory}::${effectiveSafeSearch}::${tab === 'images' ? effectiveHideAi : 'na'}`;
        if (page === 1 || seenQueryKeyRef.current !== queryKey) {
          resetPaginationRefs();
          seenQueryKeyRef.current = queryKey;
          setBlockedAiImages([]);
          setAiVisionStatus(null);
          setShowBlockedAiInspector(false);
        }

        const customBlockedDomains = getSavedCustomBlockedDomains();
        const blockedList = parseBlockedDomainSet(customBlockedDomains);

        const fetchQuickSearchPage = async (
          targetPage: number,
          cursor?: string
        ): Promise<QuickSearchResponse> => {
          const resp = await fetch('/api/quick-search', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              query: trimmed,
              tab,
              pageno: targetPage,
              safeSearchOff: effectiveSafeSearch,
              searxngUrl: resolvedSearxng,
              nextCursor: cursor,
              category: effectiveCategory,
              customBlockedDomains,
              hideAiImages: tab === 'images' ? effectiveHideAi : undefined,
            }),
          });
          if (!resp.ok) {
            const err = await resp.json().catch(() => ({ error: `HTTP ${resp.status}` }));
            throw new Error(err.error || `HTTP ${resp.status}`);
          }
          return (await resp.json()) as QuickSearchResponse;
        };

        const data = await fetchQuickSearchPage(
          page,
          page > 1 ? nextCursorRef.current : undefined
        );
        let effectivePage = data.pageno || page;
        nextCursorRef.current = data.nextCursor;

        let finalResults: QuickResult[] = data.results.filter(
          (item) => !isResultBlocked(item, blockedList)
        );
        let hitImageExhaustion = false;

        if (tab === 'images') {
          const deduped: QuickResult[] = [];
          const collectUniqueSafeImages = (items: QuickResult[], pageTag: number): number => {
            let added = 0;
            for (const item of items) {
              if (isResultBlocked(item, blockedList)) continue;
              if (effectiveHideAi && isItemInBlockedAiKeys(item)) continue;
              const safeVerdict = evaluateSafeModeContent(
                {
                  title: item.title,
                  snippet: item.snippet,
                  url: item.url,
                  domain: item.displayDomain,
                  thumbnail: item.imgSrc || item.thumbnail,
                },
                globalSafeMode
              );
              if (safeVerdict.action === 'hide') continue;
              const rawKey = (item.imgSrc || item.thumbnail || item.url || '').trim();
              const key = normalizeMediaDedupKey(rawKey);
              if (!key) continue;
              const slugKey = extractClientImageSlug(
                item.imgSrc || item.thumbnail || item.url,
                item.title
              );
              if (seenMediaKeysRef.current.get(key) !== undefined) continue;
              if (slugKey && seenMediaKeysRef.current.get(slugKey) !== undefined) continue;
              seenMediaKeysRef.current.set(key, pageTag);
              if (slugKey) seenMediaKeysRef.current.set(slugKey, pageTag);
              deduped.push(item);
              added++;
            }
            return added;
          };

          const collectedBlockedAiMap = new Map<string, BlockedAiImageRecord>();
          let mergedVisionStatus: AiVisionScreenerStatus | null = null;

          const mergeBlockedAiRecords = (records?: BlockedAiImageRecord[]) => {
            if (!effectiveSafeSearch || !Array.isArray(records) || records.length === 0) return;
            recordBlockedAiKeys(records);
            for (const rec of records) {
              const key = normalizeMediaDedupKey(
                (rec.imgSrc || rec.thumbnail || rec.url || '').trim()
              );
              if (!key || collectedBlockedAiMap.has(key)) continue;
              collectedBlockedAiMap.set(key, rec);
            }
          };

          mergeBlockedAiRecords(data.blockedAiImages);
          if (effectiveSafeSearch) {
            mergedVisionStatus = mergeAiVisionStatus(mergedVisionStatus, data.aiVisionStatus);
          }
          const firstAdded = collectUniqueSafeImages(finalResults, effectivePage);
          let consecutiveZeroNew = firstAdded === 0 ? 1 : 0;
          let followUpAttempts = 0;

          while (
            deduped.length < MIN_IMAGES_PER_LOAD &&
            followUpAttempts < 3 &&
            consecutiveZeroNew < 2
          ) {
            const targetPage = effectivePage + 1;
            const followUp = await fetchQuickSearchPage(targetPage, nextCursorRef.current);
            effectivePage = followUp.pageno || targetPage;
            if (followUp.nextCursor) {
              nextCursorRef.current = followUp.nextCursor;
            }
            mergeBlockedAiRecords(followUp.blockedAiImages);
            if (effectiveSafeSearch) {
              mergedVisionStatus = mergeAiVisionStatus(
                mergedVisionStatus,
                followUp.aiVisionStatus
              );
            }
            const added = collectUniqueSafeImages(followUp.results, effectivePage);
            consecutiveZeroNew = added === 0 ? consecutiveZeroNew + 1 : 0;
            followUpAttempts++;
          }

          if (effectiveSafeSearch && effectiveHideAi) {
            setBlockedAiImages(Array.from(collectedBlockedAiMap.values()));
            setAiVisionStatus(mergedVisionStatus);
          } else {
            setBlockedAiImages([]);
            setAiVisionStatus(null);
            setShowBlockedAiInspector(false);
          }

          if (consecutiveZeroNew >= 2) {
            hitImageExhaustion = true;
          }

          const visibleCap = Math.max(IMAGES_PAGE_BATCH_SIZE, MAX_IMAGES_PER_LOAD_BEFORE_BUFFER);
          if (deduped.length > visibleCap) {
            finalResults = deduped.slice(0, visibleCap);
            bufferedImagesRef.current = deduped.slice(visibleCap);
          } else {
            finalResults = deduped;
            bufferedImagesRef.current = [];
          }
        }

        if (effectivePage > 1 && finalResults.length === 0) {
          setEndOfResultsReached(true);
          setPageno(Math.max(1, effectivePage - 1));
          setHasSearched(true);
        } else {
          setResults(finalResults);
          setCurrentQuery(data.query || trimmed);
          setPageno(effectivePage);
          setHasSearched(true);
          if (tab === 'images') {
            setImageSearchRunId((prev) => prev + 1);
          }
          if (tab === 'images' && hitImageExhaustion && bufferedImagesRef.current.length === 0) {
            setEndOfResultsReached(true);
          }
          onSearchRecordedRef.current({
            query: data.query || trimmed,
            tab,
            resultCount: finalResults.length,
          });
        }
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Search failed');
        if (page <= 1) {
          setResults([]);
        }
      } finally {
        setLoading(false);
      }
    },
    [
      globalSafeMode,
      resolvedSearxng,
      category,
      hideAiImages,
      isItemInBlockedAiKeys,
      recordBlockedAiKeys,
      resetPaginationRefs,
    ]
  );

  const handleToggleHideAiImages = useCallback(() => {
    const nextHideAi = !hideAiImages;
    setHideAiImages(nextHideAi);
    blockedAiMediaKeysRef.current = new Set();
    setBlockedAiImages([]);
    setAiVisionStatus(null);
    setShowBlockedAiInspector(false);
    if (hasSearched && currentQuery && activeTab === 'images') {
      resetPaginationRefs();
      setPageno(1);
      setEndOfResultsReached(false);
      void doSearch(currentQuery, 'images', 1, { hideAiImages: nextHideAi });
    }
  }, [hideAiImages, hasSearched, currentQuery, activeTab, doSearch, resetPaginationRefs]);

  const handleAllowBlockedAiImage = useCallback((record: BlockedAiImageRecord) => {
    const targetKey = normalizeMediaDedupKey(
      (record.imgSrc || record.thumbnail || record.url || '').trim()
    );
    for (const k of extractBlockedAiKeys(record)) {
      blockedAiMediaKeysRef.current.delete(k);
    }
    setBlockedAiImages((prev) =>
      prev.filter(
        (item) =>
          normalizeMediaDedupKey((item.imgSrc || item.thumbnail || item.url || '').trim()) !==
          targetKey
      )
    );
    const restoredItem: QuickResult = {
      title: record.title,
      url: record.url,
      snippet: record.reason,
      thumbnail: record.thumbnail,
      imgSrc: record.imgSrc || record.thumbnail,
      engine: record.source === 'vision' ? 'restored_vision' : 'restored_tag',
      displayDomain: record.displayDomain,
    };
    if (targetKey) {
      seenMediaKeysRef.current.set(targetKey, 1);
    }
    setResults((prev) => {
      const existing = prev || [];
      const alreadyPresent = existing.some(
        (r) =>
          normalizeMediaDedupKey((r.imgSrc || r.thumbnail || r.url || '').trim()) === targetKey
      );
      return alreadyPresent ? existing : [restoredItem, ...existing];
    });
  }, []);

  const prevGlobalSafeModeRef = useRef<boolean>(globalSafeMode);
  useEffect(() => {
    if (globalSafeMode) {
      blockedAiMediaKeysRef.current = new Set();
      setBlockedAiImages([]);
      setAiVisionStatus(null);
      setShowBlockedAiInspector(false);
    }
    if (globalSafeMode && category === 'unfiltered') {
      setCategory('auto');
    }
    if (prevGlobalSafeModeRef.current === globalSafeMode) return;
    prevGlobalSafeModeRef.current = globalSafeMode;
    const nextCat: QuickCategory =
      globalSafeMode && category === 'unfiltered' ? 'auto' : category;
    const activeQ = (currentQuery || inputValue).trim();
    if (!hasSearched || !activeQ) return;
    resetPaginationRefs();
    setPageno(1);
    setEndOfResultsReached(false);
    void doSearch(activeQ, activeTab, 1, { category: nextCat });
  }, [
    globalSafeMode,
    category,
    hasSearched,
    currentQuery,
    inputValue,
    activeTab,
    doSearch,
    resetPaginationRefs,
  ]);

  const handleLoadMoreImages = async () => {
    if (loading || loadingMore || endOfResultsReached || !currentQuery) return;

    const effectiveSafeSearch = !globalSafeMode;
    const effectiveCategory: QuickCategory =
      globalSafeMode && category === 'unfiltered' ? 'auto' : category;
    const customBlockedDomains = getSavedCustomBlockedDomains();
    const blockedList = parseBlockedDomainSet(customBlockedDomains);

    setLoadingMore(true);
    setError(null);
    try {
      const existingKeys = new Set<string>();
      for (const r of results || []) {
        const rawKey = (r.imgSrc || r.thumbnail || r.url || '').trim();
        const normKey = normalizeMediaDedupKey(rawKey);
        if (rawKey) existingKeys.add(rawKey);
        if (normKey) existingKeys.add(normKey);
        const slugKey = extractClientImageSlug(r.imgSrc || r.thumbnail || r.url, r.title);
        if (slugKey) existingKeys.add(slugKey);
      }

      let uniqueNewItems: QuickResult[] = [];
      if (bufferedImagesRef.current.length > 0) {
        const remainingBuffer: QuickResult[] = [];
        for (const item of bufferedImagesRef.current) {
          if (isResultBlocked(item, blockedList)) continue;
          if (hideAiImages && isItemInBlockedAiKeys(item)) continue;
          const safeVerdict = evaluateSafeModeContent(
            {
              title: item.title,
              snippet: item.snippet,
              url: item.url,
              domain: item.displayDomain,
              thumbnail: item.imgSrc || item.thumbnail,
            },
            globalSafeMode
          );
          if (safeVerdict.action === 'hide') continue;
          const rawKey = (item.imgSrc || item.thumbnail || item.url || '').trim();
          const normKey = normalizeMediaDedupKey(rawKey);
          if (!rawKey && !normKey) continue;
          if (existingKeys.has(rawKey) || existingKeys.has(normKey)) continue;
          if (uniqueNewItems.length < MAX_IMAGES_PER_LOAD_BEFORE_BUFFER) {
            if (rawKey) existingKeys.add(rawKey);
            if (normKey) existingKeys.add(normKey);
            uniqueNewItems.push(item);
          } else {
            remainingBuffer.push(item);
          }
        }
        bufferedImagesRef.current = remainingBuffer;
      }

      if (uniqueNewItems.length >= MIN_IMAGES_PER_LOAD) {
        consecutiveEmptyImagesRef.current = 0;
        setResults((prev) => [...(prev || []), ...uniqueNewItems]);
        return;
      }

      for (const r of bufferedImagesRef.current) {
        const rawKey = (r.imgSrc || r.thumbnail || r.url || '').trim();
        const normKey = normalizeMediaDedupKey(rawKey);
        if (rawKey) existingKeys.add(rawKey);
        if (normKey) existingKeys.add(normKey);
        const slugKey = extractClientImageSlug(r.imgSrc || r.thumbnail || r.url, r.title);
        if (slugKey) existingKeys.add(slugKey);
      }

      const fetchImagePage = async (targetPage: number): Promise<QuickSearchResponse> => {
        const resp = await fetch('/api/quick-search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query: currentQuery,
            tab: 'images',
            pageno: targetPage,
            safeSearchOff: effectiveSafeSearch,
            searxngUrl: resolvedSearxng,
            nextCursor: nextCursorRef.current,
            category: effectiveCategory,
            customBlockedDomains,
            hideAiImages: activeTab === 'images' ? hideAiImages : undefined,
          }),
        });
        if (!resp.ok) {
          const err = await resp.json().catch(() => ({ error: `HTTP ${resp.status}` }));
          throw new Error(err.error || `HTTP ${resp.status}`);
        }
        return (await resp.json()) as QuickSearchResponse;
      };

      const filterIncoming = (items: QuickResult[], pageTag: number): QuickResult[] => {
        const unique: QuickResult[] = [];
        for (const item of items) {
          if (isResultBlocked(item, blockedList)) continue;
          if (hideAiImages && isItemInBlockedAiKeys(item)) continue;
          const safeVerdict = evaluateSafeModeContent(
            {
              title: item.title,
              snippet: item.snippet,
              url: item.url,
              domain: item.displayDomain,
              thumbnail: item.imgSrc || item.thumbnail,
            },
            globalSafeMode
          );
          if (safeVerdict.action === 'hide') continue;
          const rawKey = (item.imgSrc || item.thumbnail || item.url || '').trim();
          const normKey = normalizeMediaDedupKey(rawKey);
          if (!rawKey && !normKey) continue;
          const slugKey = extractClientImageSlug(
            item.imgSrc || item.thumbnail || item.url,
            item.title
          );
          if (existingKeys.has(rawKey) || existingKeys.has(normKey)) continue;
          if (slugKey && existingKeys.has(slugKey)) continue;
          if (rawKey) existingKeys.add(rawKey);
          if (normKey) existingKeys.add(normKey);
          if (slugKey) existingKeys.add(slugKey);
          if (normKey) seenMediaKeysRef.current.set(normKey, pageTag);
          if (slugKey) seenMediaKeysRef.current.set(slugKey, pageTag);
          unique.push(item);
        }
        return unique;
      };

      let effectivePage = pageno;
      let attempts = 0;
      let consecutiveZeroNew = 0;
      const newBlockedAiBatch: BlockedAiImageRecord[] = [];
      let latestMoreVisionStatus: AiVisionScreenerStatus | null = null;

      while (
        uniqueNewItems.length < MIN_IMAGES_PER_LOAD &&
        attempts < 2 &&
        consecutiveZeroNew < 2 &&
        effectivePage < 40
      ) {
        const targetPage = effectivePage + 1;
        const sentCursor = nextCursorRef.current;
        const data = await fetchImagePage(targetPage);
        effectivePage = data.pageno || targetPage;
        nextCursorRef.current =
          data.nextCursor && data.nextCursor !== sentCursor ? data.nextCursor : undefined;
        if (effectiveSafeSearch && hideAiImages && Array.isArray(data.blockedAiImages)) {
          recordBlockedAiKeys(data.blockedAiImages);
          newBlockedAiBatch.push(...data.blockedAiImages);
        }
        if (effectiveSafeSearch && hideAiImages && data.aiVisionStatus) {
          latestMoreVisionStatus = mergeAiVisionStatus(
            latestMoreVisionStatus,
            data.aiVisionStatus,
            true
          );
        }
        const extraUnique = filterIncoming(data.results, effectivePage);
        if (extraUnique.length === 0) {
          nextCursorRef.current = undefined;
          consecutiveZeroNew++;
        } else {
          consecutiveZeroNew = 0;
          uniqueNewItems = [...uniqueNewItems, ...extraUnique];
        }
        attempts++;
      }

      if (effectiveSafeSearch && hideAiImages && latestMoreVisionStatus) {
        setAiVisionStatus((prev) =>
          mergeAiVisionStatus(prev, latestMoreVisionStatus, true)
        );
      }

      if (effectiveSafeSearch && hideAiImages && newBlockedAiBatch.length > 0) {
        setBlockedAiImages((prev) => dedupeBlockedAiRecords(prev, newBlockedAiBatch));
      }

      if (hideAiImages && blockedAiMediaKeysRef.current.size > 0) {
        uniqueNewItems = uniqueNewItems.filter((item) => !isItemInBlockedAiKeys(item));
      }

      if (uniqueNewItems.length === 0) {
        consecutiveEmptyImagesRef.current += Math.max(1, consecutiveZeroNew);
        nextCursorRef.current = undefined;
        if (
          (consecutiveZeroNew >= 2 || consecutiveEmptyImagesRef.current >= 2) &&
          bufferedImagesRef.current.length === 0
        ) {
          setEndOfResultsReached(true);
        }
      } else {
        consecutiveEmptyImagesRef.current = 0;
        const displayCap = Math.max(IMAGES_PAGE_BATCH_SIZE, MAX_IMAGES_PER_LOAD_BEFORE_BUFFER);
        const toDisplay = uniqueNewItems.slice(0, displayCap);
        const toBuffer = uniqueNewItems.slice(displayCap);
        if (toBuffer.length > 0) {
          bufferedImagesRef.current = [...bufferedImagesRef.current, ...toBuffer];
        }
        setResults((prev) => [...(prev || []), ...toDisplay]);
        if (consecutiveZeroNew >= 2 && bufferedImagesRef.current.length === 0) {
          setEndOfResultsReached(true);
        }
      }
      setPageno(effectivePage);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load more images');
    } finally {
      setLoadingMore(false);
    }
  };

  const handleCategoryChange = (nextCategory: QuickCategory) => {
    setCategory(nextCategory);
    nextCursorRef.current = undefined;
    if (hasSearched && currentQuery) {
      setPageno(1);
      void doSearch(currentQuery, activeTab, 1, { category: nextCategory });
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputValue.trim()) return;
    nextCursorRef.current = undefined;
    setPageno(1);
    void doSearch(inputValue, activeTab, 1);
  };

  const handleTabChange = (tab: QuickTab) => {
    setActiveTab(tab);
    nextCursorRef.current = undefined;
    blockedAiMediaKeysRef.current = new Set();
    setBlockedAiImages([]);
    setAiVisionStatus(null);
    setShowBlockedAiInspector(false);
    if (hasSearched && currentQuery) {
      setPageno(1);
      void doSearch(currentQuery, tab, 1);
    }
  };

  const handlePrevPage = () => {
    if (pageno <= 1 || loading) return;
    void doSearch(currentQuery, activeTab, pageno - 1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNextPage = () => {
    if (loading || endOfResultsReached) return;
    void doSearch(currentQuery, activeTab, pageno + 1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleBlockDomain = useCallback((rawDomain: string) => {
    const clean = rawDomain
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/^www\./, '')
      .replace(/\/.*$/, '');
    if (!clean) return;
    const currentRaw = getSavedCustomBlockedDomains();
    const nextList = Array.from(new Set([...parseBlockedDomainSet(currentRaw), clean]));
    try {
      localStorage.setItem('frametrace_custom_blocked_domains_v1', nextList.join(', '));
      window.dispatchEvent(new Event('frametrace-serp-config-updated'));
    } catch {
      // Ignore storage error
    }
    setResults((prev) => (prev ? prev.filter((item) => !isResultBlocked(item, nextList)) : prev));
    bufferedImagesRef.current = bufferedImagesRef.current.filter(
      (item) => !isResultBlocked(item, nextList)
    );
  }, []);

  const runHistorySearch = (query: string, tab: QuickTab) => {
    setInputValue(query);
    setActiveTab(tab);
    setPageno(1);
    void doSearch(query, tab, 1);
  };

  return {
    inputValue,
    setInputValue,
    activeTab,
    category,
    loading,
    loadingMore,
    error,
    results,
    currentQuery,
    pageno,
    hasSearched,
    endOfResultsReached,
    thumbnailsOnlyVideos,
    setThumbnailsOnlyVideos,
    hideAiImages,
    blockedAiImages,
    aiVisionStatus,
    showBlockedAiInspector,
    setShowBlockedAiInspector,
    imageSearchRunId,
    failedVideoThumbUrls,
    handleMarkVideoThumbInvalid,
    handleToggleHideAiImages,
    handleAllowBlockedAiImage,
    handleLoadMoreImages,
    handleCategoryChange,
    handleSubmit,
    handleTabChange,
    handlePrevPage,
    handleNextPage,
    handleBlockDomain,
    runHistorySearch,
  };
}
