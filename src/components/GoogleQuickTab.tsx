/**
 * src/components/GoogleQuickTab.tsx
 * Fast 0-Credit Google-style SearXNG Quick Search Tab for FrameTrace Pro.
 * Orchestrates modular sub-components under ./quicksearch/.
 */
import React, { useState, useRef, useCallback, useEffect } from 'react';
import {
  SearchVideoPreviewModal,
  SearchVideoPreviewResultItem,
} from './SearchVideoPreviewModal';
import { SearchWebReaderModal } from './SearchWebReaderModal';
import {
  GoogleQuickHistoryDrawer,
  GoogleQuickHistoryStore,
  QuickHistoryViewedEntry,
  loadGoogleQuickHistory,
  saveGoogleQuickHistory,
  recordQuickSearchHistory,
  recordQuickViewedHistory,
} from './GoogleQuickHistoryDrawer';
import { evaluateSafeModeContent, useGlobalSafeMode } from '../utils/safeModeStore';
import {
  GoogleQuickTabProps,
  ImagePreviewGalleryItem,
  QuickResult,
  QuickTab,
} from './quicksearch/quickTabTypes';
import {
  ImagePreviewModal,
  PhotoLibrarySaveModal,
  preparedPhotoCache,
} from './quicksearch/QuickImageModals';
import { ImageGridTile, VideoResultCard } from './quicksearch/QuickResultCards';
import { QuickSearchHero, QuickSearchHeader } from './quicksearch/QuickSearchControls';
import { QuickWebResultRow } from './quicksearch/QuickWebResultRow';
import { QuickBlockedAiInspector } from './quicksearch/QuickBlockedAiInspector';
import { QuickPaginationBar } from './quicksearch/QuickPaginationBar';
import { useQuickSearchController } from './quicksearch/useQuickSearchController';

export type { GoogleQuickTabProps };

export function GoogleQuickTab({ searxngUrl }: GoogleQuickTabProps) {
  const [globalSafeMode] = useGlobalSafeMode();

  // Persistent Quick Search & Viewed History state
  const [history, setHistory] = useState<GoogleQuickHistoryStore>(() => loadGoogleQuickHistory());
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);

  const handleSearchRecorded = useCallback(
    (entry: { query: string; tab: QuickTab; resultCount: number }) => {
      setHistory((prev) => recordQuickSearchHistory(prev, entry));
    },
    []
  );

  const ctrl = useQuickSearchController({
    searxngUrl,
    globalSafeMode,
    onSearchRecorded: handleSearchRecorded,
  });

  // Modal states
  const [previewItems, setPreviewItems] = useState<SearchVideoPreviewResultItem[]>([]);
  const [previewIndex, setPreviewIndex] = useState(0);
  const [previewOpen, setPreviewOpen] = useState(false);

  const [readerItems, setReaderItems] = useState<QuickResult[]>([]);
  const [readerIndex, setReaderIndex] = useState(0);
  const [readerOpen, setReaderOpen] = useState(false);

  const [imgPreview, setImgPreview] = useState<{
    items: ImagePreviewGalleryItem[];
    index: number;
  } | null>(null);

  const [photoSaveModalTarget, setPhotoSaveModalTarget] = useState<{
    imageUrl: string;
    title: string;
  } | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);

  const handleRequestPhotoLibrarySave = useCallback((imageUrl: string, title: string) => {
    if (!imageUrl) return;
    const cachedAsset = preparedPhotoCache.get(imageUrl);
    if (cachedAsset) {
      const nav = navigator as Navigator & {
        canShare?: (data?: ShareData) => boolean;
      };
      if (
        typeof nav.share === 'function' &&
        (!nav.canShare || nav.canShare({ files: [cachedAsset.file] }))
      ) {
        nav
          .share({ files: [cachedAsset.file] })
          .catch((err) => {
            if (
              err &&
              typeof err === 'object' &&
              'name' in err &&
              (err as { name?: string }).name === 'AbortError'
            ) {
              return;
            }
            setPhotoSaveModalTarget({ imageUrl, title });
          });
        return;
      }
    }
    setPhotoSaveModalTarget({ imageUrl, title });
  }, []);

  // Record viewed video when previewOpen / previewIndex changes
  useEffect(() => {
    if (!previewOpen || previewItems.length === 0) return;
    const item = previewItems[previewIndex];
    if (!item?.url) return;
    setHistory((prev) =>
      recordQuickViewedHistory(prev, {
        title: item.title,
        url: item.url,
        domain: item.domain || '',
        type: 'video',
        thumbnail: item.thumbnail,
      })
    );
  }, [previewOpen, previewItems, previewIndex]);

  // Record viewed article when readerOpen / readerIndex changes
  useEffect(() => {
    if (!readerOpen || readerItems.length === 0) return;
    const item = readerItems[readerIndex];
    if (!item?.url) return;
    setHistory((prev) =>
      recordQuickViewedHistory(prev, {
        title: item.title,
        url: item.url,
        domain: item.displayDomain || '',
        type: 'article',
        thumbnail: item.thumbnail,
      })
    );
  }, [readerOpen, readerItems, readerIndex]);

  // Record viewed image when imgPreview opens or navigates
  useEffect(() => {
    if (!imgPreview || imgPreview.items.length === 0) return;
    const activeItem = imgPreview.items[imgPreview.index];
    if (!activeItem?.url) return;
    let domain = activeItem.displayDomain || '';
    if (!domain) {
      try {
        domain = new URL(activeItem.url).hostname.replace(/^www\./, '');
      } catch {
        domain = '';
      }
    }
    setHistory((prev) =>
      recordQuickViewedHistory(prev, {
        title: activeItem.title,
        url: activeItem.url,
        domain,
        type: 'image',
        thumbnail: activeItem.src,
      })
    );
  }, [imgPreview]);

  const openVideoPreview = (result: QuickResult) => {
    setPreviewItems([
      {
        id: result.url,
        title: result.title,
        url: result.url,
        thumbnail: result.thumbnail,
        duration: result.duration,
        domain: result.displayDomain,
        snippet: result.snippet,
        isVideo: true,
      },
    ]);
    setPreviewIndex(0);
    setPreviewOpen(true);
  };

  const openWebReader = (idx: number) => {
    if (!ctrl.results || ctrl.results.length === 0) return;
    setReaderItems(ctrl.results);
    setReaderIndex(idx);
    setReaderOpen(true);
  };

  const handleSelectHistoryViewed = (item: QuickHistoryViewedEntry) => {
    if (item.type === 'video') {
      setPreviewItems([
        {
          id: item.url,
          title: item.title,
          url: item.url,
          thumbnail: item.thumbnail,
          domain: item.domain,
          isVideo: true,
        },
      ]);
      setPreviewIndex(0);
      setPreviewOpen(true);
    } else if (item.type === 'image') {
      setImgPreview({
        items: [
          {
            src: item.thumbnail || item.url,
            title: item.title,
            url: item.url,
            displayDomain: item.domain,
          },
        ],
        index: 0,
      });
    } else {
      setReaderItems([
        {
          title: item.title,
          url: item.url,
          displayDomain: item.domain,
          thumbnail: item.thumbnail,
          snippet: '',
          engine: 'history',
        },
      ]);
      setReaderIndex(0);
      setReaderOpen(true);
    }
  };

  const handleRemoveSearchHistory = (id: string) => {
    setHistory((prev) => {
      const next = { ...prev, searches: prev.searches.filter((s) => s.id !== id) };
      saveGoogleQuickHistory(next);
      return next;
    });
  };

  const handleRemoveViewedHistory = (id: string) => {
    setHistory((prev) => {
      const next = { ...prev, viewedItems: prev.viewedItems.filter((v) => v.id !== id) };
      saveGoogleQuickHistory(next);
      return next;
    });
  };

  const handleClearAllHistory = () => {
    const empty: GoogleQuickHistoryStore = { searches: [], viewedItems: [] };
    saveGoogleQuickHistory(empty);
    setHistory(empty);
  };

  const recentChipSearches = history.searches
    .filter(
      (entry, idx, arr) =>
        arr.findIndex((x) => x.query.toLowerCase() === entry.query.toLowerCase()) === idx
    )
    .slice(0, 6);
  const historyTotalCount = history.searches.length + history.viewedItems.length;
  const companionQuery = ctrl.hasSearched ? ctrl.currentQuery : ctrl.inputValue;

  const isSafeItem = (r: QuickResult, thumb?: string) =>
    evaluateSafeModeContent(
      {
        title: r.title,
        snippet: r.snippet,
        url: r.url,
        domain: r.displayDomain,
        thumbnail: thumb,
      },
      globalSafeMode
    ).action !== 'hide';

  return (
    <div className="w-full min-h-[400px] flex flex-col">
      {!ctrl.hasSearched && (
        <QuickSearchHero
          inputRef={inputRef}
          inputValue={ctrl.inputValue}
          onInputChange={ctrl.setInputValue}
          onSubmit={ctrl.handleSubmit}
          loading={ctrl.loading}
          category={ctrl.category}
          globalSafeMode={globalSafeMode}
          onCategoryChange={ctrl.handleCategoryChange}
          recentChipSearches={recentChipSearches}
          onSelectHistorySearch={ctrl.runHistorySearch}
          historyTotalCount={historyTotalCount}
          onOpenHistory={() => setIsHistoryOpen(true)}
          companionQuery={companionQuery}
        />
      )}

      {ctrl.hasSearched && (
        <QuickSearchHeader
          inputValue={ctrl.inputValue}
          onInputChange={ctrl.setInputValue}
          onSubmit={ctrl.handleSubmit}
          loading={ctrl.loading}
          activeTab={ctrl.activeTab}
          onTabChange={ctrl.handleTabChange}
          category={ctrl.category}
          globalSafeMode={globalSafeMode}
          onCategoryChange={ctrl.handleCategoryChange}
          recentChipSearches={recentChipSearches}
          onSelectHistorySearch={ctrl.runHistorySearch}
          historyTotalCount={historyTotalCount}
          onOpenHistory={() => setIsHistoryOpen(true)}
          thumbnailsOnlyVideos={ctrl.thumbnailsOnlyVideos}
          onToggleThumbnailsOnlyVideos={() => ctrl.setThumbnailsOnlyVideos((prev) => !prev)}
          hideAiImages={ctrl.hideAiImages}
          onToggleHideAiImages={ctrl.handleToggleHideAiImages}
          companionQuery={companionQuery}
        />
      )}

      {ctrl.hasSearched && (
        <div className="flex-1 px-4 pt-2 pb-6">
          {ctrl.error && (
            <div className="mt-4 px-4 py-3 rounded-lg bg-red-500/10 border border-red-500/30 text-sm text-red-400">
              {ctrl.error}
            </div>
          )}

          {ctrl.loading && (
            <div className="mt-6 space-y-4">
              {[...Array(5)].map((_, i) => (
                <div key={i} className="flex gap-3 py-3 border-b border-[#1E1D1A] animate-pulse">
                  <div className="w-4 h-4 bg-[#2C2A26] rounded mt-1 shrink-0" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3 bg-[#2C2A26] rounded w-1/4" />
                    <div className="h-4 bg-[#2C2A26] rounded w-3/4" />
                    <div className="h-3 bg-[#2C2A26] rounded w-full" />
                  </div>
                </div>
              ))}
            </div>
          )}

          {!ctrl.loading && !ctrl.error && ctrl.results && ctrl.results.length === 0 && ctrl.pageno <= 1 && (
            <div className="mt-10 text-center text-sm text-[#6B6965]">
              No results found for{' '}
              <span className="text-[#A6A29A] font-mono">"{ctrl.currentQuery}"</span>
            </div>
          )}

          {!ctrl.loading && ctrl.activeTab !== 'images' && ctrl.endOfResultsReached && (
            <div className="mt-4 flex justify-center">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-mono rounded-full bg-[#1A1917] text-[#D4A853] border border-[#D4A853]/35">
                End of results reached
              </span>
            </div>
          )}

          {!ctrl.loading && ctrl.results && ctrl.results.length > 0 && (
            <>
              {!globalSafeMode && ctrl.activeTab === 'images' && ctrl.hideAiImages && (
                <QuickBlockedAiInspector
                  blockedAiImages={ctrl.blockedAiImages}
                  aiVisionStatus={ctrl.aiVisionStatus}
                  isExpanded={ctrl.showBlockedAiInspector}
                  onToggleExpanded={() => ctrl.setShowBlockedAiInspector((prev) => !prev)}
                  onAllowBack={ctrl.handleAllowBlockedAiImage}
                  onOpenLightbox={(items, index) => setImgPreview({ items, index })}
                />
              )}

              {ctrl.activeTab === 'images' && (
                <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2">
                  {ctrl.results
                    .filter((r) => isSafeItem(r, r.imgSrc || r.thumbnail))
                    .map((result, idx) => (
                      <ImageGridTile
                        key={`${ctrl.imageSearchRunId}-${result.url}-${result.imgSrc || result.thumbnail || idx}-${idx}`}
                        result={result}
                        index={idx}
                        onRequestPhotoLibrarySave={handleRequestPhotoLibrarySave}
                        onBlockDomain={ctrl.handleBlockDomain}
                        onSelect={(src) => {
                          const allResults = ctrl.results || [];
                          const galleryItems: ImagePreviewGalleryItem[] = [];
                          let clickedGalleryIdx = 0;
                          for (let i = 0; i < allResults.length; i++) {
                            const r = allResults[i];
                            const primary = i === idx ? src : r.imgSrc || r.thumbnail || '';
                            if (!primary) continue;
                            const fallback =
                              r.imgSrc && r.thumbnail && r.thumbnail !== primary
                                ? r.thumbnail
                                : undefined;
                            if (i === idx) clickedGalleryIdx = galleryItems.length;
                            galleryItems.push({
                              src: primary,
                              fallbackSrc: fallback,
                              title: r.title,
                              url: r.url,
                              displayDomain: r.displayDomain,
                            });
                          }
                          if (galleryItems.length === 0) {
                            galleryItems.push({
                              src,
                              title: result.title,
                              url: result.url,
                              displayDomain: result.displayDomain,
                            });
                            clickedGalleryIdx = 0;
                          }
                          setImgPreview({ items: galleryItems, index: clickedGalleryIdx });
                        }}
                      />
                    ))}
                </div>
              )}

              {ctrl.activeTab === 'videos' &&
                (() => {
                  const safeVideoResults = ctrl.results.filter((r) =>
                    isSafeItem(r, r.thumbnail)
                  );
                  const hiddenNoThumbCount = safeVideoResults.filter(
                    (r) =>
                      !r.thumbnail ||
                      !r.thumbnail.trim() ||
                      ctrl.failedVideoThumbUrls.has(r.url)
                  ).length;

                  return (
                    <div className="mt-3 max-w-2xl">
                      {safeVideoResults.map((result, idx) => (
                        <VideoResultCard
                          key={`${result.url}-${idx}`}
                          result={result}
                          onPreview={openVideoPreview}
                          onOpenInAppWebview={(targetResult) => {
                            if (ctrl.results && ctrl.results.length > 0) {
                              const foundIdx = ctrl.results.findIndex(
                                (r) => r.url === targetResult.url
                              );
                              setReaderItems(ctrl.results);
                              setReaderIndex(foundIdx >= 0 ? foundIdx : idx);
                            } else {
                              setReaderItems([targetResult]);
                              setReaderIndex(0);
                            }
                            setReaderOpen(true);
                          }}
                          onBlockDomain={ctrl.handleBlockDomain}
                          thumbnailsOnly={ctrl.thumbnailsOnlyVideos}
                          onThumbInvalid={ctrl.handleMarkVideoThumbInvalid}
                        />
                      ))}
                      {ctrl.thumbnailsOnlyVideos && hiddenNoThumbCount > 0 && (
                        <div className="mt-4 pt-2 flex justify-center">
                          <button
                            type="button"
                            onClick={() => ctrl.setThumbnailsOnlyVideos(false)}
                            className="px-3.5 py-1.5 rounded-lg bg-[#1A1917] hover:bg-[#2C2A26] text-[#A6A29A] hover:text-[#D4A853] border border-[#312F2B] hover:border-[#D4A853]/40 text-xs font-mono transition-colors cursor-pointer"
                          >
                            Hiding {hiddenNoThumbCount} result{hiddenNoThumbCount === 1 ? '' : 's'} without thumbnails (Show all)
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })()}

              {(ctrl.activeTab === 'all' || ctrl.activeTab === 'news') && (
                <div className="mt-2 max-w-2xl">
                  {ctrl.results
                    .filter((r) => isSafeItem(r, r.thumbnail))
                    .map((result, idx) => (
                      <QuickWebResultRow
                        key={`${result.url}-${idx}`}
                        result={result}
                        index={idx}
                        onOpenVideoPreview={openVideoPreview}
                        onOpenWebReader={openWebReader}
                        onBlockDomain={ctrl.handleBlockDomain}
                      />
                    ))}
                </div>
              )}

              <QuickPaginationBar
                activeTab={ctrl.activeTab}
                resultsCount={ctrl.results.length}
                pageno={ctrl.pageno}
                loading={ctrl.loading}
                loadingMore={ctrl.loadingMore}
                endOfResultsReached={ctrl.endOfResultsReached}
                onLoadMoreImages={ctrl.handleLoadMoreImages}
                onPrevPage={ctrl.handlePrevPage}
                onNextPage={ctrl.handleNextPage}
              />
            </>
          )}
        </div>
      )}

      {previewOpen && previewItems.length > 0 && (
        <SearchVideoPreviewModal
          results={previewItems}
          currentIndex={previewIndex}
          onChangeIndex={setPreviewIndex}
          onClose={() => setPreviewOpen(false)}
        />
      )}

      {readerOpen && readerItems.length > 0 && (
        <SearchWebReaderModal
          items={readerItems}
          currentIndex={readerIndex}
          onChangeIndex={setReaderIndex}
          onClose={() => setReaderOpen(false)}
        />
      )}

      {imgPreview && imgPreview.items.length > 0 && (
        <ImagePreviewModal
          items={imgPreview.items}
          currentIndex={imgPreview.index}
          onChangeIndex={(nextIdx) =>
            setImgPreview((prev) => (prev ? { ...prev, index: nextIdx } : null))
          }
          onClose={() => setImgPreview(null)}
          onRequestPhotoLibrarySave={handleRequestPhotoLibrarySave}
        />
      )}

      {photoSaveModalTarget && (
        <PhotoLibrarySaveModal
          imageUrl={photoSaveModalTarget.imageUrl}
          title={photoSaveModalTarget.title}
          onClose={() => setPhotoSaveModalTarget(null)}
        />
      )}

      <GoogleQuickHistoryDrawer
        isOpen={isHistoryOpen}
        onClose={() => setIsHistoryOpen(false)}
        history={history}
        onSelectSearch={ctrl.runHistorySearch}
        onSelectViewed={handleSelectHistoryViewed}
        onRemoveSearch={handleRemoveSearchHistory}
        onRemoveViewed={handleRemoveViewedHistory}
        onClearAll={handleClearAllHistory}
      />
    </div>
  );
}
