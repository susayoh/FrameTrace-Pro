/**
 * src/components/quicksearch/QuickSearchControls.tsx
 * Pre-search hero, sticky post-search header, category pills, and live Google companion bar
 * extracted from GoogleQuickTab.tsx.
 */
import React from 'react';
import {
  EyeOff,
  Globe,
  History,
  Image as ImageIcon,
  Loader2,
  Newspaper,
  Search,
  Video,
} from 'lucide-react';
import { QuickHistorySearchEntry } from '../GoogleQuickHistoryDrawer';
import {
  buildGoogleSearchUrl,
  CATEGORY_PILLS,
  openGoogleCompanion,
  QuickCategory,
  QuickTab,
} from './quickTabTypes';

const TAB_CONFIG: { id: QuickTab; label: string; Icon: React.FC<{ className?: string }> }[] = [
  { id: 'all', label: 'All', Icon: Search },
  { id: 'images', label: 'Images', Icon: ImageIcon },
  { id: 'videos', label: 'Videos', Icon: Video },
  { id: 'news', label: 'News', Icon: Newspaper },
];

export function CompanionBar({ query }: { query: string }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 mt-2">
      <span className="text-[10px] text-[#6B6965] font-mono uppercase tracking-wider mr-1">
        Live Google
      </span>
      {(
        [
          { label: 'Google ↗', tab: 'all' as QuickTab },
          { label: 'Images ↗', tab: 'images' as QuickTab },
          { label: 'Videos ↗', tab: 'videos' as QuickTab },
          { label: 'Lens ↗', tab: null },
        ] as { label: string; tab: QuickTab | null }[]
      ).map(({ label, tab: btnTab }) => {
        const url =
          btnTab === null
            ? `https://lens.google.com/?q=${encodeURIComponent(query)}`
            : buildGoogleSearchUrl(query, btnTab);
        return (
          <button
            key={label}
            onClick={() => openGoogleCompanion(url)}
            title="Open in companion window"
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-mono rounded bg-[#1E1D1A] hover:bg-[#2C2A26] text-[#A6A29A] hover:text-[#ECEAE4] border border-[#312F2B] transition-colors"
          >
            <Globe className="w-3 h-3" />
            {label}
          </button>
        );
      })}
    </div>
  );
}

interface CategoryPillsBarProps {
  category: QuickCategory;
  globalSafeMode: boolean;
  centered?: boolean;
  onCategoryChange: (nextCategory: QuickCategory) => void;
}

export function CategoryPillsBar({
  category,
  globalSafeMode,
  centered = false,
  onCategoryChange,
}: CategoryPillsBarProps) {
  const visibleCategoryPills: { id: QuickCategory; label: string }[] = !globalSafeMode
    ? [...CATEGORY_PILLS, { id: 'unfiltered', label: 'Unfiltered' }]
    : CATEGORY_PILLS;

  return (
    <div
      className={`flex flex-wrap items-center gap-1.5 ${
        centered ? 'justify-center mt-3 max-w-xl w-full' : ''
      }`}
    >
      {visibleCategoryPills.map((pill) => {
        const isActive = category === pill.id;
        const isUnfilteredPill = pill.id === 'unfiltered';
        return (
          <button
            key={pill.id}
            type="button"
            data-testid={`quick-category-${pill.id}`}
            onClick={() => onCategoryChange(pill.id)}
            className={`px-2.5 py-1 text-[11px] font-mono rounded-full border transition-colors ${
              isActive
                ? isUnfilteredPill
                  ? 'bg-rose-500/20 text-rose-200 border-rose-400/60 font-semibold'
                  : 'bg-[#D4A853]/20 text-[#D4A853] border-[#D4A853]/60 font-semibold'
                : 'bg-[#1A1917] text-[#A6A29A] hover:text-[#ECEAE4] border-[#2C2A26] hover:border-[#3A3733]'
            }`}
          >
            {pill.label}
          </button>
        );
      })}
    </div>
  );
}

export interface QuickSearchHeroProps {
  inputRef: React.RefObject<HTMLInputElement | null>;
  inputValue: string;
  onInputChange: (value: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  loading: boolean;
  category: QuickCategory;
  globalSafeMode: boolean;
  onCategoryChange: (nextCategory: QuickCategory) => void;
  recentChipSearches: QuickHistorySearchEntry[];
  onSelectHistorySearch: (query: string, tab: QuickTab) => void;
  historyTotalCount: number;
  onOpenHistory: () => void;
  companionQuery: string;
}

export function QuickSearchHero({
  inputRef,
  inputValue,
  onInputChange,
  onSubmit,
  loading,
  category,
  globalSafeMode,
  onCategoryChange,
  recentChipSearches,
  onSelectHistorySearch,
  historyTotalCount,
  onOpenHistory,
  companionQuery,
}: QuickSearchHeroProps) {
  return (
    <div className="flex flex-col items-center justify-center flex-1 py-10 sm:py-16 px-3 sm:px-4">
      <div className="flex flex-wrap items-center justify-center gap-2 mb-6">
        <Globe className="w-6 h-6 sm:w-7 sm:h-7 text-[#C8A44A]" />
        <span className="text-xl sm:text-2xl font-bold text-[#ECEAE4] tracking-tight">
          FrameTrace <span className="text-[#C8A44A]">Search</span>
        </span>
        <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-[#1A1917] text-[#C8A44A] border border-[#C8A44A]/35">
          Powered by FrameTrace Engine
        </span>
        <button
          type="button"
          onClick={onOpenHistory}
          className="ml-1 sm:ml-2 inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono rounded-lg bg-[#1A1917] hover:bg-[#2C2A26] text-[#A6A29A] hover:text-[#D4A853] border border-[#312F2B] transition-colors"
          title="Open Search & Viewed History"
        >
          <History className="w-3.5 h-3.5 text-[#D4A853]" />
          <span>History</span>
          {historyTotalCount > 0 && (
            <span className="px-1.5 py-0.2 rounded bg-[#D4A853]/15 text-[#D4A853] text-[10px]">
              {historyTotalCount}
            </span>
          )}
        </button>
      </div>
      <form onSubmit={onSubmit} className="w-full max-w-xl">
        <div className="relative flex items-center">
          <Search className="absolute left-3.5 sm:left-4 w-4 h-4 text-[#6B6965] pointer-events-none" />
          <input
            ref={inputRef}
            type="text"
            value={inputValue}
            onChange={(e) => onInputChange(e.target.value)}
            placeholder="Search anything…"
            className="w-full pl-10 sm:pl-11 pr-20 sm:pr-24 py-3 sm:py-3.5 rounded-xl bg-[#1A1917] border border-[#312F2B] focus:border-[#C8A44A]/60 focus:outline-none text-[#ECEAE4] placeholder-[#4A4845] text-sm transition-colors"
            autoFocus
          />
          <button
            type="submit"
            disabled={loading}
            className="absolute right-2.5 sm:right-3 px-3 py-1.5 rounded-lg bg-[#C8A44A]/20 hover:bg-[#C8A44A]/30 text-[#C8A44A] text-xs font-semibold transition-colors disabled:opacity-50"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Search'}
          </button>
        </div>
      </form>
      <CategoryPillsBar
        category={category}
        globalSafeMode={globalSafeMode}
        centered
        onCategoryChange={onCategoryChange}
      />
      {!inputValue.trim() && recentChipSearches.length > 0 && (
        <div className="w-full max-w-xl flex flex-wrap items-center justify-center gap-1.5 mt-3">
          <span className="text-[11px] font-mono text-[#6B6965] mr-1">Recent:</span>
          {recentChipSearches.map((entry) => (
            <button
              key={entry.id}
              type="button"
              onClick={() => onSelectHistorySearch(entry.query, entry.tab)}
              className="px-2.5 py-1 text-xs font-mono rounded-full bg-[#1A1917] hover:bg-[#2C2A26] text-[#A6A29A] hover:text-[#D4A853] border border-[#312F2B] hover:border-[#D4A853]/40 transition-colors"
            >
              {entry.query}
            </button>
          ))}
        </div>
      )}
      <div className="mt-4">
        <CompanionBar query={companionQuery} />
      </div>
    </div>
  );
}

export interface QuickSearchHeaderProps {
  inputValue: string;
  onInputChange: (value: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  loading: boolean;
  activeTab: QuickTab;
  onTabChange: (tab: QuickTab) => void;
  category: QuickCategory;
  globalSafeMode: boolean;
  onCategoryChange: (nextCategory: QuickCategory) => void;
  recentChipSearches: QuickHistorySearchEntry[];
  onSelectHistorySearch: (query: string, tab: QuickTab) => void;
  historyTotalCount: number;
  onOpenHistory: () => void;
  thumbnailsOnlyVideos: boolean;
  onToggleThumbnailsOnlyVideos: () => void;
  hideAiImages: boolean;
  onToggleHideAiImages: () => void;
  companionQuery: string;
}

export function QuickSearchHeader({
  inputValue,
  onInputChange,
  onSubmit,
  loading,
  activeTab,
  onTabChange,
  category,
  globalSafeMode,
  onCategoryChange,
  recentChipSearches,
  onSelectHistorySearch,
  historyTotalCount,
  onOpenHistory,
  thumbnailsOnlyVideos,
  onToggleThumbnailsOnlyVideos,
  hideAiImages,
  onToggleHideAiImages,
  companionQuery,
}: QuickSearchHeaderProps) {
  return (
    <div className="sticky top-0 z-10 bg-[#141311]/95 backdrop-blur-sm border-b border-[#312F2B] px-3 sm:px-4 py-2.5 sm:py-3 space-y-2">
      <form onSubmit={onSubmit} className="flex items-center gap-1.5 sm:gap-2">
        <div className="relative flex-1 min-w-0 flex items-center">
          <Search className="absolute left-3 w-3.5 h-3.5 text-[#6B6965] pointer-events-none" />
          <input
            type="text"
            value={inputValue}
            onChange={(e) => onInputChange(e.target.value)}
            placeholder="Search…"
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#1A1917] border border-[#312F2B] focus:border-[#C8A44A]/60 focus:outline-none text-[#ECEAE4] placeholder-[#4A4845] text-sm transition-colors"
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="px-3 py-2 rounded-lg bg-[#C8A44A]/20 hover:bg-[#C8A44A]/30 text-[#C8A44A] text-xs font-semibold transition-colors shrink-0 disabled:opacity-50"
        >
          {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Go'}
        </button>
        <button
          type="button"
          onClick={onOpenHistory}
          className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg bg-[#1A1917] hover:bg-[#2C2A26] text-[#A6A29A] hover:text-[#D4A853] border border-[#312F2B] text-xs font-mono transition-colors shrink-0"
          title="Open Search & Viewed History"
        >
          <History className="w-3.5 h-3.5 text-[#D4A853]" />
          <span className="hidden sm:inline">History</span>
          {historyTotalCount > 0 && (
            <span className="px-1.5 py-0.2 rounded bg-[#D4A853]/15 text-[#D4A853] text-[10px]">
              {historyTotalCount}
            </span>
          )}
        </button>
      </form>

      {!inputValue.trim() && recentChipSearches.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-mono text-[#6B6965] mr-1">Recent:</span>
          {recentChipSearches.map((entry) => (
            <button
              key={entry.id}
              type="button"
              onClick={() => onSelectHistorySearch(entry.query, entry.tab)}
              className="px-2.5 py-0.5 text-[11px] font-mono rounded-full bg-[#1A1917] hover:bg-[#2C2A26] text-[#A6A29A] hover:text-[#D4A853] border border-[#312F2B] hover:border-[#D4A853]/40 transition-colors"
            >
              {entry.query}
            </button>
          ))}
        </div>
      )}

      <CategoryPillsBar
        category={category}
        globalSafeMode={globalSafeMode}
        onCategoryChange={onCategoryChange}
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1">
          {TAB_CONFIG.map(({ id, label, Icon }) => (
            <button
              key={id}
              onClick={() => onTabChange(id)}
              className={`inline-flex items-center gap-1 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                activeTab === id
                  ? 'bg-[#C8A44A]/20 text-[#C8A44A] border border-[#C8A44A]/40'
                  : 'text-[#A6A29A] hover:text-[#ECEAE4] hover:bg-[#1E1D1A]'
              }`}
            >
              <Icon className="w-3 h-3" />
              {label}
            </button>
          ))}
          {activeTab === 'videos' && (
            <button
              type="button"
              onClick={onToggleThumbnailsOnlyVideos}
              title={
                thumbnailsOnlyVideos
                  ? 'Showing only video results with valid thumbnails (click to show all)'
                  : 'Showing all video results including cards without thumbnails (click for thumbnails only)'
              }
              className={`ml-1 inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-mono rounded-full border transition-colors ${
                thumbnailsOnlyVideos
                  ? 'bg-[#D4A853]/20 text-[#D4A853] border-[#D4A853]/50 font-semibold'
                  : 'bg-[#1A1917] text-[#A6A29A] hover:text-[#ECEAE4] border-[#312F2B]'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  thumbnailsOnlyVideos ? 'bg-[#D4A853]' : 'bg-[#6B6965]'
                }`}
              />
              Thumbnails Only
            </button>
          )}
          {activeTab === 'images' && (
            <button
              type="button"
              aria-pressed={hideAiImages}
              onClick={onToggleHideAiImages}
              title={
                hideAiImages
                  ? 'Hiding AI-generated image farms and AI spam (click to show all images)'
                  : 'Showing all images including AI-generated galleries (click to hide AI)'
              }
              className={`ml-1 inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-mono rounded-full border transition-colors ${
                hideAiImages
                  ? 'bg-[#D4A853]/20 text-[#D4A853] border-[#D4A853]/50 font-semibold'
                  : 'bg-[#1A1917] text-[#A6A29A] hover:text-[#ECEAE4] border-[#312F2B]'
              }`}
            >
              <EyeOff className="w-3 h-3" />
              Hide AI
            </button>
          )}
        </div>
        <CompanionBar query={companionQuery} />
      </div>
    </div>
  );
}
