/**
 * src/components/results/ResultsMatchToolbar.tsx
 * Unified Matched Sources toolbar with platform tabs, match coverage filter chips,
 * plus fast instant search, domain filter, sort selector, and one-click reset.
 */
import React from 'react';
import { ArrowUpDown, RotateCcw, Search, X } from 'lucide-react';
import { MatchClassification, PlatformCategory } from '../../types/frametrace';
import { DomainFilterOption, ResultSortMode } from '../../utils/resultsHelpers';

type MatchFilterTab = 'All Results' | MatchClassification;

export interface ResultsMatchToolbarProps {
  visibleCount: number;
  totalSelectedFrames: number;
  platformTabs: PlatformCategory[];
  activePlatform: PlatformCategory;
  onChangePlatform: (platform: PlatformCategory) => void;
  countForPlatform: (platform: PlatformCategory) => number;
  matchTypeTabs: MatchFilterTab[];
  activeMatchType: MatchFilterTab;
  onChangeMatchType: (matchType: MatchFilterTab) => void;
  countForMatchType: (matchType: MatchFilterTab) => number;
  searchQuery: string;
  onChangeSearchQuery: (query: string) => void;
  domainOptions: DomainFilterOption[];
  activeDomain: string;
  onChangeDomain: (domain: string) => void;
  sortMode: ResultSortMode;
  onChangeSortMode: (mode: ResultSortMode) => void;
  hasActiveQuickFilters: boolean;
  onResetQuickFilters: () => void;
}

export function ResultsMatchToolbar({
  visibleCount,
  totalSelectedFrames,
  platformTabs,
  activePlatform,
  onChangePlatform,
  countForPlatform,
  matchTypeTabs,
  activeMatchType,
  onChangeMatchType,
  countForMatchType,
  searchQuery,
  onChangeSearchQuery,
  domainOptions,
  activeDomain,
  onChangeDomain,
  sortMode,
  onChangeSortMode,
  hasActiveQuickFilters,
  onResetQuickFilters,
}: ResultsMatchToolbarProps) {
  return (
    <div className="px-3.5 sm:px-6 py-3 sm:py-4 border-b border-[#312F2B] flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-serif-editorial font-semibold text-[#ECEAE4] tracking-tight">
            Matched Sources ({visibleCount})
          </h2>
          <p className="text-xs font-mono text-[#A6A29A]">
            Deduplicated visual &amp; web matches across platforms ({totalSelectedFrames} keyframes searched)
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Filter matches by platform"
          className="flex flex-wrap items-center gap-1 p-1 bg-[#141311] border border-[#312F2B] rounded-md"
        >
          {platformTabs.map((tab) => {
            const isActive = activePlatform === tab;
            const count = countForPlatform(tab);
            return (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => onChangePlatform(tab)}
                className={`px-2.5 py-1 text-xs font-medium rounded-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-[#2C2A26] text-[#ECEAE4]'
                    : 'text-[#A6A29A] hover:text-[#ECEAE4]'
                }`}
              >
                {tab} ({count})
              </button>
            );
          })}
        </div>
      </div>

      <div
        data-testid="match-type-filter"
        className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#2A2824]"
      >
        <span className="text-[11px] font-mono text-[#A6A29A]">Match Coverage Filter:</span>
        <div className="flex flex-wrap items-center gap-1.5">
          {matchTypeTabs.map((mt) => {
            const active = activeMatchType === mt;
            const count = countForMatchType(mt);
            return (
              <button
                key={mt}
                type="button"
                onClick={() => onChangeMatchType(mt)}
                className={`px-2.5 py-1 rounded text-xs font-mono transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#D97757] text-[#141311] font-semibold'
                    : 'bg-[#141311] hover:bg-[#2C2A26] text-[#A6A29A] hover:text-[#ECEAE4] border border-[#312F2B]'
                }`}
              >
                {mt} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Fast Client-Side Filter, Domain & Sort Bar */}
      <div
        data-testid="matched-sources-quick-controls"
        className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#2A2824]"
      >
        <div className="relative flex-1 min-w-[180px] max-w-sm">
          <Search className="w-3.5 h-3.5 text-[#6E6A63] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onChangeSearchQuery(e.target.value)}
            data-testid="matched-sources-search-input"
            aria-label="Filter matched sources by title, domain, or timestamp"
            placeholder="Filter by title, domain, or timestamp…"
            className="w-full pl-8 pr-7 py-1.5 rounded-md bg-[#141311] border border-[#312F2B] focus:border-[#D97757] text-xs font-mono text-[#ECEAE4] placeholder-[#6E6A63] focus:outline-none transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onChangeSearchQuery('')}
              aria-label="Clear matched sources filter"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-[#6E6A63] hover:text-[#ECEAE4] cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        <select
          data-testid="matched-sources-domain-select"
          aria-label="Filter matched sources by domain"
          value={activeDomain}
          onChange={(e) => onChangeDomain(e.target.value)}
          className="px-2.5 py-1.5 rounded-md bg-[#141311] border border-[#312F2B] focus:border-[#D97757] text-xs font-mono text-[#ECEAE4] focus:outline-none cursor-pointer max-w-[200px]"
        >
          <option value="All">All Domains ({domainOptions.length})</option>
          {domainOptions.map((opt) => (
            <option key={opt.domain} value={opt.domain}>
              {opt.domain} ({opt.count})
            </option>
          ))}
        </select>

        <div className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-[#141311] border border-[#312F2B]">
          <ArrowUpDown className="w-3 h-3 text-[#D97757] shrink-0" />
          <select
            data-testid="matched-sources-sort-select"
            aria-label="Sort matched sources"
            value={sortMode}
            onChange={(e) => onChangeSortMode(e.target.value as ResultSortMode)}
            className="bg-transparent text-xs font-mono text-[#ECEAE4] focus:outline-none cursor-pointer"
          >
            <option value="default" className="bg-[#141311]">
              Sort: Relevance
            </option>
            <option value="hits_desc" className="bg-[#141311]">
              Sort: Most Frames
            </option>
            <option value="domain_asc" className="bg-[#141311]">
              Sort: Domain A–Z
            </option>
            <option value="title_asc" className="bg-[#141311]">
              Sort: Title A–Z
            </option>
          </select>
        </div>

        {hasActiveQuickFilters && (
          <button
            type="button"
            data-testid="matched-sources-reset-filters-btn"
            onClick={onResetQuickFilters}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#141311] hover:bg-[#2C2A26] border border-[#D97757]/50 text-[11px] font-mono text-[#D97757] transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset</span>
          </button>
        )}
      </div>
    </div>
  );
}
