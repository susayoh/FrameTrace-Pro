/**
 * src/components/quicksearch/QuickPaginationBar.tsx
 * Pagination / Load More footer for Quick Search results extracted from GoogleQuickTab.tsx.
 */
import React from 'react';
import { ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import { QuickTab } from './quickTabTypes';

export interface QuickPaginationBarProps {
  activeTab: QuickTab;
  resultsCount: number;
  pageno: number;
  loading: boolean;
  loadingMore: boolean;
  endOfResultsReached: boolean;
  onLoadMoreImages: () => void;
  onPrevPage: () => void;
  onNextPage: () => void;
}

export function QuickPaginationBar({
  activeTab,
  resultsCount,
  pageno,
  loading,
  loadingMore,
  endOfResultsReached,
  onLoadMoreImages,
  onPrevPage,
  onNextPage,
}: QuickPaginationBarProps) {
  if (activeTab === 'images') {
    return (
      <div className="flex flex-col items-center justify-center gap-2.5 mt-8 py-4 border-t border-[#1E1D1A]">
        <span className="text-xs font-mono text-[#A6A29A]">
          Showing {resultsCount} images{endOfResultsReached ? '' : ' · Click to load more'}
        </span>
        {endOfResultsReached ? (
          <span className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-mono rounded-full bg-[#1A1917] text-[#D4A853] border border-[#D4A853]/35">
            All available images loaded
          </span>
        ) : (
          <button
            type="button"
            onClick={onLoadMoreImages}
            disabled={loadingMore}
            className="w-full max-w-md inline-flex items-center justify-center gap-2 px-6 py-2.5 text-xs font-mono font-semibold rounded-lg bg-[#1A1917] hover:bg-[#2C2A26] text-[#D4A853] border border-[#D4A853]/35 hover:border-[#D4A853]/60 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {loadingMore ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Loading more images…
              </>
            ) : (
              'Load More Images'
            )}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="flex items-center justify-center gap-4 mt-8 py-4 border-t border-[#1E1D1A]">
      <button
        onClick={onPrevPage}
        disabled={pageno <= 1 || loading}
        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-mono rounded-lg bg-[#1A1917] hover:bg-[#2C2A26] text-[#A6A29A] hover:text-[#ECEAE4] border border-[#312F2B] disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
      >
        <ChevronLeft className="w-3.5 h-3.5" />
        Previous Page
      </button>
      <span className="text-xs font-mono text-[#6B6965] min-w-[4rem] text-center">
        Page {pageno}
      </span>
      <button
        onClick={onNextPage}
        disabled={loading || endOfResultsReached}
        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-mono rounded-lg bg-[#1A1917] hover:bg-[#2C2A26] text-[#A6A29A] hover:text-[#ECEAE4] border border-[#312F2B] disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
      >
        Next Page
        <ChevronRight className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
