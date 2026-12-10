import React from 'react';
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts';
import { PieChart as PieChartIcon, Layers } from 'lucide-react';
import { AggregatedLensMatch, MatchClassification } from '../types/frametrace';
import { computeLensMatchTypeDistribution } from '../utils/frameMath';

export interface MatchTypeDistributionCardProps {
  lensMatches: AggregatedLensMatch[];
  activeMatchType?: 'All Results' | MatchClassification;
  onSelectMatchType?: (matchType: 'All Results' | MatchClassification) => void;
}

export const MatchTypeDistributionCard: React.FC<MatchTypeDistributionCardProps> = ({
  lensMatches,
  activeMatchType = 'All Results',
  onSelectMatchType,
}) => {
  const distribution = computeLensMatchTypeDistribution(lensMatches);

  const chartData =
    distribution.totalMatches > 0
      ? distribution.slices.map((s) => ({
          name: s.matchType,
          shortLabel: s.shortLabel,
          value: s.count,
          percentage: s.percentage,
          color: s.color,
          averageSimilarityScore: s.averageSimilarityScore,
          topDomain: s.topDomain,
        }))
      : [
          {
            name: 'No Visual Matches',
            shortLabel: 'None',
            value: 1,
            percentage: 0,
            color: '#312F2B',
            averageSimilarityScore: 0,
            topDomain: null,
          },
        ];

  return (
    <section
      data-testid="match-type-distribution-card"
      aria-label="Visual Match Type Distribution Donut Chart"
      className="bg-[#22211E] border border-[#312F2B] rounded-lg p-3.5 sm:p-5 space-y-3.5 sm:space-y-4"
    >
      {/* Top Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="p-2 rounded-md bg-[#D97757]/15 border border-[#D97757]/40 text-[#D97757] shrink-0">
            <PieChartIcon className="w-4 h-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-serif-editorial font-semibold text-[#ECEAE4]">
                Visual Match Type Distribution · Complete, Partial &amp; Edited Breakdown
              </h3>
              <span
                data-testid="match-distribution-total-badge"
                className="px-2 py-0.5 rounded bg-[#141311] border border-[#312F2B] text-[10px] font-mono font-bold text-[#D97757]"
              >
                {distribution.totalMatches} TOTAL MATCH
                {distribution.totalMatches === 1 ? '' : 'ES'}
              </span>
            </div>
            <p
              data-testid="match-distribution-summary-headline"
              className="text-xs text-[#A6A29A] mt-0.5"
            >
              {distribution.summaryHeadline}
            </p>
          </div>
        </div>

        {onSelectMatchType && activeMatchType !== 'All Results' && (
          <button
            type="button"
            data-testid="match-distribution-reset-filter-btn"
            onClick={() => onSelectMatchType('All Results')}
            className="px-2.5 py-1 rounded bg-[#1A1917] hover:bg-[#2C2A26] border border-[#D97757]/50 text-xs font-mono text-[#ECEAE4] transition-colors cursor-pointer"
          >
            Show All Match Types ({distribution.totalMatches})
          </button>
        )}
      </div>

      {/* Main Content Grid: Left Recharts Donut Chart / Right 3-Category Breakdown Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
        {/* Recharts Donut Chart Column */}
        <div className="lg:col-span-5 bg-[#161513] border border-[#2A2824] rounded-md p-3 flex flex-col items-center justify-center relative min-h-[210px]">
          <div className="w-full h-[190px] relative">
            <ResponsiveContainer width="100%" height={190}>
              <PieChart>
                <Pie
                  data={chartData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={54}
                  outerRadius={78}
                  paddingAngle={distribution.totalMatches > 0 ? 4 : 0}
                  stroke="#161513"
                  strokeWidth={2}
                  isAnimationActive={false}
                  onClick={(entry) => {
                    if (
                      onSelectMatchType &&
                      distribution.totalMatches > 0 &&
                      entry &&
                      entry.name
                    ) {
                      const clickedType = entry.name as MatchClassification;
                      onSelectMatchType(
                        activeMatchType === clickedType ? 'All Results' : clickedType
                      );
                    }
                  }}
                >
                  {chartData.map((entry, idx) => (
                    <Cell
                      key={`cell-${idx}`}
                      fill={entry.color}
                      className={onSelectMatchType ? 'cursor-pointer' : ''}
                      opacity={
                        activeMatchType === 'All Results' || activeMatchType === entry.name
                          ? 1
                          : 0.35
                      }
                    />
                  ))}
                </Pie>
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const item = payload[0].payload as (typeof chartData)[number];
                    if (distribution.totalMatches === 0) return null;
                    return (
                      <div className="px-3 py-2 rounded bg-[#141311] border border-[#312F2B] shadow-xl text-xs font-mono space-y-1">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-xs inline-block"
                            style={{ backgroundColor: item.color }}
                          />
                          <span className="font-bold text-[#ECEAE4]">{item.name}</span>
                        </div>
                        <div className="text-[#A6A29A]">
                          Count: <strong className="text-[#ECEAE4]">{item.value}</strong> (
                          {item.percentage}%)
                        </div>
                        {item.averageSimilarityScore > 0 && (
                          <div className="text-[#A6A29A]">
                            Avg Similarity:{' '}
                            <strong className="text-[#D97757]">
                              {item.averageSimilarityScore}%
                            </strong>
                          </div>
                        )}
                        {item.topDomain && (
                          <div className="text-[#A6A29A]">
                            Top Source: <strong className="text-[#ECEAE4]">{item.topDomain}</strong>
                          </div>
                        )}
                      </div>
                    );
                  }}
                />
              </PieChart>
            </ResponsiveContainer>

            {/* Center Donut Metric Overlay */}
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="text-xl font-mono font-bold text-[#ECEAE4] leading-none">
                {distribution.totalMatches}
              </span>
              <span className="text-[10px] font-mono text-[#A6A29A] uppercase mt-1">
                {distribution.totalMatches === 1 ? 'Lens Match' : 'Lens Matches'}
              </span>
              {distribution.totalMatches > 0 && (
                <span className="text-[9px] font-mono text-emerald-400 mt-0.5">
                  {distribution.completePercent}% Complete
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Right 7 Columns: Interactive Breakdown Cards for Complete, Partial & Edited Matches */}
        <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-3">
          {distribution.slices.map((slice) => {
            const isSelected = activeMatchType === slice.matchType;
            const slug = slice.shortLabel.toLowerCase();

            return (
              <button
                key={slice.matchType}
                type="button"
                data-testid={`match-distribution-slice-${slug}`}
                aria-pressed={isSelected}
                onClick={() => {
                  if (!onSelectMatchType) return;
                  onSelectMatchType(isSelected ? 'All Results' : slice.matchType);
                }}
                className={`text-left p-3.5 rounded-md border transition-all flex flex-col justify-between gap-2.5 ${
                  onSelectMatchType ? 'cursor-pointer' : 'cursor-default'
                } ${
                  isSelected
                    ? 'bg-[#1D1C19] border-[#D97757] ring-1 ring-[#D97757]/50'
                    : 'bg-[#161513] hover:bg-[#1B1A17] border-[#2A2824]'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-mono font-bold text-[#ECEAE4]">
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: slice.color }}
                      />
                      <span>{slice.shortLabel}</span>
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-[#141311] border border-[#312F2B] text-[10px] font-mono font-bold text-[#ECEAE4]">
                      {slice.percentage}%
                    </span>
                  </div>

                  <div>
                    <div className="text-xl font-mono font-bold text-[#ECEAE4]">
                      {slice.count}{' '}
                      <span className="text-xs font-normal text-[#A6A29A]">
                        {slice.count === 1 ? 'match' : 'matches'}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#A6A29A] mt-0.5 truncate">
                      {slice.matchType}
                    </p>
                  </div>

                  {/* Proportional Distribution Bar */}
                  <div className="w-full h-1.5 bg-[#22211E] rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${Math.max(slice.count > 0 ? 8 : 0, slice.percentage)}%`,
                        backgroundColor: slice.color,
                      }}
                    />
                  </div>
                </div>

                <div className="pt-2 border-t border-[#2A2824] flex items-center justify-between text-[10px] font-mono text-[#A6A29A]">
                  <span>
                    Avg Sim:{' '}
                    <strong className="text-[#ECEAE4]">
                      {slice.count > 0 ? `${slice.averageSimilarityScore}%` : '—'}
                    </strong>
                  </span>
                  <span className="truncate max-w-[95px]" title={slice.topDomain || 'No matches'}>
                    {slice.topDomain || 'No hits'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Footer Legend Note */}
      <div className="pt-2 border-t border-[#2A2824] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[#A6A29A]">
        <div className="flex items-center gap-1.5">
          <Layers className="w-3.5 h-3.5 text-[#D97757]" />
          <span>
            Dominant Classification:{' '}
            <strong className="text-[#ECEAE4]">{distribution.dominantType}</strong>
          </span>
        </div>
        <span>Click any slice or category card to filter the Google Lens match list below</span>
      </div>
    </section>
  );
};
