/**
 * src/components/results/ResultsGroundedClustersSection.tsx
 * Automated domain clustering grid and 1-click verification queries extracted from ResultsDashboard.tsx.
 */
import React from 'react';
import { ExternalLink, Search } from 'lucide-react';
import { GroundedLinkClusterCategory } from '../../types/frametrace';
import { clusterGroundedLinksByCategory } from '../../utils/frameMath';

type GroundedClusterGroup = ReturnType<typeof clusterGroundedLinksByCategory>[number];

const CLUSTER_FILTER_TABS: Array<'All' | GroundedLinkClusterCategory> = [
  'All',
  'Official Media',
  'Social Commentary',
  'News/Press',
  'Deepfake/Synthetic Analysis',
];

export interface ResultsGroundedClustersSectionProps {
  clusteredGroundedGroups: GroundedClusterGroup[];
  visibleClusterGroups: GroundedClusterGroup[];
  totalClusteredLinksCount: number;
  activeClusterFilter: 'All' | GroundedLinkClusterCategory;
  onChangeClusterFilter: (filter: 'All' | GroundedLinkClusterCategory) => void;
  searchQueriesSuggested: string[];
}

export function ResultsGroundedClustersSection({
  clusteredGroundedGroups,
  visibleClusterGroups,
  totalClusteredLinksCount,
  activeClusterFilter,
  onChangeClusterFilter,
  searchQueriesSuggested,
}: ResultsGroundedClustersSectionProps) {
  return (
    <div className="border-t border-[#312F2B]">
      <div className="p-3.5 sm:p-5 space-y-3.5 sm:space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-xs font-mono font-semibold text-[#ECEAE4] uppercase">
              Verified Web Sources — Automated Domain Clustering ({totalClusteredLinksCount})
            </h3>
            <p className="text-[11px] font-mono text-[#A6A29A]">
              Grounded web links automatically organized by forensic domain analysis into{' '}
              <span className="text-[#ECEAE4]">Official Media</span>,{' '}
              <span className="text-[#ECEAE4]">Social Commentary</span>,{' '}
              <span className="text-[#ECEAE4]">News/Press</span>, and{' '}
              <span className="text-[#ECEAE4]">Deepfake/Synthetic Analysis</span>.
            </p>
          </div>

          <div
            data-testid="grounded-cluster-filter-tabs"
            className="flex flex-wrap items-center gap-1 p-1 rounded-md bg-[#141311] border border-[#312F2B]"
          >
            {CLUSTER_FILTER_TABS.map((cat) => {
              const isActive = activeClusterFilter === cat;
              const count =
                cat === 'All'
                  ? totalClusteredLinksCount
                  : clusteredGroundedGroups.find((g) => g.category === cat)?.links.length || 0;
              return (
                <button
                  key={cat}
                  type="button"
                  data-testid={`cluster-filter-tab-${cat.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
                  onClick={() => onChangeClusterFilter(cat)}
                  className={`px-2.5 py-1 rounded-xs text-[11px] font-mono transition-colors cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'bg-[#D97757] text-[#141311] font-semibold'
                      : 'text-[#A6A29A] hover:text-[#ECEAE4]'
                  }`}
                >
                  {cat} ({count})
                </button>
              );
            })}
          </div>
        </div>

        <div
          data-testid="grounded-links-cluster-grid"
          className="grid grid-cols-1 md:grid-cols-2 gap-3.5"
        >
          {visibleClusterGroups.map((group) => {
            const slug = group.category.toLowerCase().replace(/[^a-z0-9]+/g, '-');
            const badgeStyle =
              group.category === 'Official Media'
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                : group.category === 'Social Commentary'
                  ? 'bg-sky-500/15 text-sky-300 border-sky-500/35'
                  : group.category === 'Deepfake/Synthetic Analysis'
                    ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                    : 'bg-[#D97757]/15 text-[#D97757] border-[#D97757]/35';

            return (
              <div
                key={group.category}
                data-testid={`grounded-cluster-card-${slug}`}
                className="p-3.5 rounded-md bg-[#1A1917] border border-[#312F2B] space-y-2.5 flex flex-col justify-between"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#2A2824]">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`px-2 py-0.5 rounded border text-[11px] font-mono font-semibold whitespace-nowrap ${badgeStyle}`}
                      >
                        {group.category}
                      </span>
                      <span className="text-[11px] font-mono text-[#A6A29A]">
                        {group.links.length} source{group.links.length === 1 ? '' : 's'}
                      </span>
                    </div>
                  </div>
                  <p className="text-[11px] text-[#A6A29A] leading-relaxed">{group.description}</p>

                  <div className="divide-y divide-[#2A2824]">
                    {group.links.map((link, lIdx) => (
                      <a
                        key={`${link.uri}_${lIdx}`}
                        href={link.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid={`clustered-link-${slug}-${lIdx}`}
                        className="py-2 first:pt-1 last:pb-0 flex items-start justify-between gap-2.5 group"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-xs font-medium text-[#ECEAE4] group-hover:text-[#D97757] line-clamp-1 transition-colors">
                            {link.title}
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono text-[#A6A29A]">
                            <span className="text-[#D97757] font-semibold">{link.domain}</span>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">{link.domainRationale}</span>
                          </div>
                        </div>
                        <ExternalLink className="w-3.5 h-3.5 text-[#A6A29A] group-hover:text-[#D97757] shrink-0 mt-0.5" />
                      </a>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {searchQueriesSuggested.length > 0 && (
          <div className="pt-3 border-t border-[#2A2824] space-y-2">
            <h3 className="text-xs font-mono font-medium text-[#A6A29A]">
              1-CLICK VERIFICATION QUERIES
            </h3>
            <div className="flex flex-wrap gap-2">
              {searchQueriesSuggested.map((q, idx) => (
                <a
                  key={idx}
                  href={`https://www.google.com/search?q=${encodeURIComponent(q)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-mono text-[#ECEAE4] hover:text-white bg-[#1A1917] hover:bg-[#2C2A26] border border-[#312F2B] rounded-md transition-colors"
                >
                  <Search className="w-3 h-3 text-[#D97757] shrink-0" />
                  <span>{q}</span>
                </a>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
