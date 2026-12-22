import React from 'react';
import { ExternalLink, ShieldCheck } from 'lucide-react';
import { ExtractedFrame } from '../../types/frametrace';
import { resolveLensMatchThumbnail } from '../../utils/frameMath';
import { upgradeClientMatchThumbnailToHighRes } from '../ResultsDashboard';
import type {
  RawVisualMatchViewItem,
  SerpApiStatusTelemetryView,
} from '../ResultsDashboard';

interface ResultsRawMatchesSectionProps {
  rawVisualMatchesRanked: RawVisualMatchViewItem[];
  activeSerpApiStatus: SerpApiStatusTelemetryView;
  frames: ExtractedFrame[];
  totalSelectedFrames: number;
  brokenImages: Record<string, boolean>;
  onMarkBrokenImage: (key: string) => void;
}

export const ResultsRawMatchesSection: React.FC<ResultsRawMatchesSectionProps> = ({
  rawVisualMatchesRanked,
  activeSerpApiStatus,
  frames,
  totalSelectedFrames,
  brokenImages,
  onMarkBrokenImage,
}) => {
  return (
    <section
      id="raw-visual-matches-section"
      data-testid="raw-visual-matches-section"
      aria-label="Raw Visual Matches from Google Lens and Yandex Ranked by Frame Hit Count"
      className="bg-[#22211E] border border-[#D97757]/60 rounded-lg overflow-hidden shadow-md"
    >
      <div className="px-3.5 sm:px-6 py-3 sm:py-4 bg-[#141311] border-b border-[#312F2B] flex flex-wrap items-center justify-between gap-3 sm:gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2 py-0.5 rounded bg-[#D97757]/20 border border-[#D97757]/60 text-[10px] font-mono font-bold text-[#D97757]">
              UNFILTERED VISUAL ENGINE OUTPUT · RANKED BY FRAME HIT COUNT
            </span>
            <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-[10px] font-mono font-semibold text-emerald-300">
              NEVER OVERWRITTEN BY GEMINI OR WIKIPEDIA BIOS
            </span>
          </div>
          <h2 className="text-base sm:text-lg font-serif-editorial font-semibold text-[#ECEAE4] tracking-tight">
            Raw Visual Matches (Google Lens &amp; Yandex Images)
          </h2>
          <p className="text-xs font-mono text-[#A6A29A]">
            Direct frame-by-frame visual matches from Google Lens (<code className="text-[#ECEAE4]">exact_matches</code> + <code className="text-[#ECEAE4]">visual_matches</code>) and Yandex Images (<code className="text-[#ECEAE4]">image_results</code> + <code className="text-[#ECEAE4]">similar_images</code>), ranked strictly by how many keyframes matched each source.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
          <span
            data-testid="raw-visual-matches-count-badge"
            className="px-2.5 py-1 rounded bg-[#1A1917] border border-[#312F2B] text-[#ECEAE4] font-semibold"
          >
            {rawVisualMatchesRanked.length} Ranked Visual Source{rawVisualMatchesRanked.length === 1 ? '' : 's'}
          </span>
          <span className="px-2.5 py-1 rounded bg-[#1A1917] border border-emerald-500/40 text-emerald-300">
            Lens Hits: {activeSerpApiStatus.lensMatchesCount}
          </span>
          <span className="px-2.5 py-1 rounded bg-[#1A1917] border border-sky-500/40 text-sky-300">
            Yandex Hits: {activeSerpApiStatus.yandexMatchesCount}
          </span>
        </div>
      </div>

      <div className="p-3.5 sm:p-6">
        {rawVisualMatchesRanked.length > 0 ? (
          <div
            data-testid="raw-visual-matches-grid"
            className="grid grid-cols-1 md:grid-cols-2 gap-4"
          >
            {rawVisualMatchesRanked.map((match, idx) => {
              const matchKey = `${match.normalizedUrl || match.url}_${idx}`;
              const baseThumbUrl = brokenImages[matchKey]
                ? resolveLensMatchThumbnail({ ...match, thumbnail: '' }, frames, idx)
                : resolveLensMatchThumbnail(match, frames, idx);
              const resolvedThumbUrl = upgradeClientMatchThumbnailToHighRes(
                baseThumbUrl,
                match.url
              );
              const isExact = Boolean(
                match.isExactMatch ||
                  match.rawMatchType === 'exact_match' ||
                  match.matchSubtype === 'exact_match'
              );
              const engineLabel =
                match.engineSource === 'multi_engine'
                  ? 'Google Lens + Yandex'
                  : match.engineSource === 'yandex_images'
                    ? match.matchSubtype === 'yandex_site' || match.rawMatchType === 'yandex_site'
                      ? 'Yandex · Site Match'
                      : 'Yandex Images'
                    : isExact
                      ? 'Google Lens · Exact Match'
                      : 'Google Lens · Visual Match';
              const engineBadgeStyle =
                match.engineSource === 'multi_engine'
                  ? 'bg-purple-500/20 border-purple-400/50 text-purple-200'
                  : match.engineSource === 'yandex_images'
                    ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                    : isExact
                      ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                      : 'bg-[#D97757]/20 border-[#D97757]/50 text-[#F2A88D]';
              const totalChecked = Math.max(match.totalFrames || totalSelectedFrames || 1, match.hits || 1);
              const rankScore =
                typeof match.weightedRankScore === 'number'
                  ? match.weightedRankScore
                  : isExact
                    ? (match.hits || 1) * 3
                    : (match.hits || 1) * 1;

              return (
                <article
                  key={matchKey}
                  data-testid={`raw-visual-match-card-${idx}`}
                  className={`flex flex-col justify-between rounded-md bg-[#1A1917] border p-4 transition-colors gap-3 ${
                    isExact
                      ? 'border-emerald-500/60 hover:border-emerald-400'
                      : 'border-[#312F2B] hover:border-[#D97757]/60'
                  }`}
                >
                  <div className="flex items-start gap-4">
                    <div className="relative w-32 h-20 sm:w-36 sm:h-22 rounded-xs bg-[#141311] border border-[#312F2B] overflow-hidden shrink-0 flex flex-col items-center justify-center">
                      <img
                        src={resolvedThumbUrl}
                        alt={`Raw visual match preview for ${match.title}`}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        decoding="async"
                        onLoad={(e) => {
                          const curSrc = e.currentTarget.src || '';
                          if (
                            e.currentTarget.naturalWidth > 0 &&
                            e.currentTarget.naturalWidth <= 120 &&
                            curSrc.includes('ytimg.com/') &&
                            !curSrc.includes('/hqdefault.jpg')
                          ) {
                            e.currentTarget.src = curSrc.replace(
                              /\/(maxresdefault|hq720|sddefault)\.jpg$/i,
                              '/hqdefault.jpg'
                            );
                          }
                        }}
                        onError={(e) => {
                          const curSrc = e.currentTarget.src || '';
                          if (curSrc.includes('ytimg.com/') && !curSrc.includes('/hqdefault.jpg')) {
                            e.currentTarget.src = curSrc.replace(
                              /\/(maxresdefault|hq720|sddefault)\.jpg$/i,
                              '/hqdefault.jpg'
                            );
                            return;
                          }
                          if (!brokenImages[matchKey]) {
                            onMarkBrokenImage(matchKey);
                          }
                        }}
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute top-1 left-1 px-1.5 py-0.2 rounded bg-[#141311]/90 border border-[#D97757]/60 text-[10px] font-mono font-bold text-[#D97757]">
                        #{idx + 1}
                      </span>
                    </div>

                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs font-mono">
                        <span
                          data-testid={`raw-visual-match-hits-badge-${idx}`}
                          className="px-2 py-0.5 rounded bg-[#D97757] text-[#141311] text-[10px] font-bold"
                        >
                          {match.hits}/{totalChecked} Frame{match.hits === 1 ? '' : 's'} Matched
                        </span>
                        {isExact && (
                          <span
                            data-testid={`raw-exact-match-badge-${idx}`}
                            title="Google Lens exact_matches are weighted 3× higher than visual_matches when ranking top results"
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500 text-[#141311] text-[10px] font-mono font-bold"
                          >
                            <ShieldCheck className="w-3 h-3 shrink-0" />
                            <span>EXACT MATCH (3× RANK BOOST · Score {rankScore})</span>
                          </span>
                        )}
                        <span
                          className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${engineBadgeStyle}`}
                        >
                          {engineLabel}
                        </span>
                        <span className="text-[#ECEAE4] font-semibold truncate">
                          {match.domain}
                        </span>
                      </div>

                      <h3 className="text-sm font-medium text-[#ECEAE4] line-clamp-2 leading-snug">
                        {match.title}
                      </h3>
                    </div>
                  </div>

                  <div className="pt-2.5 border-t border-[#2A2824] flex items-center justify-between gap-3">
                    <span className="text-xs font-mono text-[#A6A29A] truncate">
                      Matched Frame Timecodes: {(match.matchedTimestamps || []).join(', ') || 'TC 00:00.0'}
                    </span>

                    <a
                      href={match.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid={`raw-visual-match-open-link-${idx}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-[#ECEAE4] hover:text-white bg-[#22211E] hover:bg-[#2C2A26] border border-[#312F2B] rounded transition-colors whitespace-nowrap shrink-0"
                    >
                      <span>Open Visual Match</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="py-8 px-4 rounded-md bg-[#1A1917] border border-[#312F2B] text-center space-y-2">
            <p className="text-sm font-medium text-[#ECEAE4]">
              Run a Reverse Trace to Populate Live Visual Matches
            </p>
            <p className="text-xs text-[#A6A29A] max-w-xl mx-auto">
              FrameTrace Visual Engine will scan your selected keyframes for exact and visual web matches on your next trace.
            </p>
          </div>
        )}
      </div>
    </section>
  );
};
