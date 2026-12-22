/**
 * src/components/results/ResultsMatchCard.tsx
 * Unified Matched Source card extracted from ResultsDashboard.tsx.
 */
import React from 'react';
import { AlertTriangle, Calendar, ExternalLink, Layers, RefreshCw, ShieldCheck } from 'lucide-react';
import { formatRelativeCacheAge } from '../../types/cache';
import {
  AggregatedLensMatch,
  ExtractedFrame,
  GeminiDetectiveReport,
  MatchClassification,
} from '../../types/frametrace';
import { resolveLensMatchThumbnail } from '../../utils/frameMath';
import { evaluateSafeModeContent } from '../../utils/safeModeStore';
import { upgradeClientMatchThumbnailToHighRes } from '../../utils/resultsHelpers';
import { RawVisualMatchViewItem, SerpApiStatusTelemetryView } from '../ResultsDashboard';

export interface ResultsMatchCardProps {
  match: AggregatedLensMatch;
  index: number;
  frames: ExtractedFrame[];
  brokenImages: Record<string, boolean>;
  onMarkImageBroken: (normalizedUrl: string) => void;
  classification: MatchClassification;
  globalSafeMode: boolean;
  geminiReport: GeminiDetectiveReport | null;
  activeSerpApiStatus: SerpApiStatusTelemetryView;
  isSearching: boolean;
  onForceFreshTrace?: () => void;
}

export function ResultsMatchCard({
  match,
  index: idx,
  frames,
  brokenImages,
  onMarkImageBroken,
  classification,
  globalSafeMode,
  geminiReport,
  activeSerpApiStatus,
  isSearching,
  onForceFreshTrace,
}: ResultsMatchCardProps) {
  const baseThumbUrl = brokenImages[match.normalizedUrl]
    ? resolveLensMatchThumbnail({ ...match, thumbnail: '' }, frames, idx)
    : resolveLensMatchThumbnail(match, frames, idx);
  const resolvedThumbUrl = upgradeClientMatchThumbnailToHighRes(baseThumbUrl, match.url);
  const primaryTimecode = match.matchedTimestamps[0] || '00:28.0';
  const matchView = match as RawVisualMatchViewItem;
  const isExactMatchItem = Boolean(
    matchView.isExactMatch ||
      matchView.rawMatchType === 'exact_match' ||
      matchView.matchSubtype === 'exact_match' ||
      classification === 'Complete Match'
  );
  const safeModeVerdict = evaluateSafeModeContent(
    {
      title: match.title,
      url: match.url,
      domain: match.domain,
      thumbnail: resolvedThumbUrl,
    },
    globalSafeMode
  );
  const shouldBlurThumb = safeModeVerdict.action === 'blur';

  const itemCacheMeta =
    match.cacheMeta ||
    geminiReport?.cacheMeta ||
    (activeSerpApiStatus as unknown as { cacheMeta?: typeof match.cacheMeta })?.cacheMeta;

  const currentVer =
    itemCacheMeta?.currentBuildVersion ||
    (typeof import.meta !== 'undefined' &&
      (import.meta as unknown as { env?: { VITE_APP_VERSION?: string } }).env
        ?.VITE_APP_VERSION) ||
    '1.0.2';
  const isLegacy =
    Boolean(itemCacheMeta?.isLegacyBuild) ||
    (Boolean(itemCacheMeta?.sourceBuildVersion) &&
      itemCacheMeta?.sourceBuildVersion !== currentVer);

  return (
    <article
      data-testid={`lens-match-card-${idx}`}
      className="flex flex-col justify-between rounded-md bg-[#1A1917] border border-[#312F2B] p-4 hover:border-[#49463F] transition-colors gap-3"
    >
      <div className="flex items-start gap-4">
        <div className="relative w-32 h-20 sm:w-36 sm:h-22 rounded-xs bg-[#141311] border border-[#312F2B] overflow-hidden shrink-0 flex flex-col items-center justify-center group/thumb">
          <img
            src={resolvedThumbUrl}
            alt={`Visual match preview for ${match.title}`}
            data-testid={`lens-match-thumbnail-${idx}`}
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
              if (!brokenImages[match.normalizedUrl]) {
                onMarkImageBroken(match.normalizedUrl);
              }
            }}
            className={`w-full h-full object-cover transition-all duration-200 ${
              shouldBlurThumb
                ? 'blur-xl scale-110 brightness-75 group-hover/thumb:blur-none group-hover/thumb:brightness-100'
                : 'group-hover/thumb:scale-105'
            }`}
          />
          {shouldBlurThumb && (
            <span
              data-testid={`safe-mode-blurred-badge-${idx}`}
              className="absolute inset-x-1 top-1 px-1.5 py-0.5 rounded bg-[#141311]/90 border border-emerald-500/40 text-[9px] font-mono text-emerald-300 text-center pointer-events-none group-hover/thumb:opacity-0 transition-opacity"
            >
              🛡️ Safe Mode · Blurred
            </span>
          )}
          <span className="absolute bottom-1 right-1 px-1.5 py-0.2 rounded bg-[#141311]/90 border border-[#312F2B] text-[9px] font-mono text-[#ECEAE4] shadow">
            {primaryTimecode}
          </span>
        </div>

        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5 text-xs font-mono text-[#A6A29A]">
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                classification === 'Complete Match'
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                  : classification === 'Edited / Remixed Version'
                    ? 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
                    : 'bg-[#D97757]/15 text-[#D97757] border border-[#D97757]/30'
              }`}
            >
              {classification}
            </span>

            {isExactMatchItem && (
              <span
                data-testid={`lens-exact-match-badge-${idx}`}
                title="Google Lens exact_matches weighted 3× higher than visual_matches"
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/25 border border-emerald-400/70 text-[10px] font-mono font-bold text-emerald-200"
              >
                <span>EXACT MATCH (3× BOOST)</span>
              </span>
            )}

            {typeof match.verifiedVisualMatchPercent === 'number' && (
              <span
                data-testid={`verified-visual-match-badge-${idx}`}
                title={
                  typeof match.thumbnailHammingDistance === 'number'
                    ? `64-bit dHash Hamming distance: ${match.thumbnailHammingDistance}/64`
                    : 'Mathematically verified via 64-bit dHash comparison against candidate OpenGraph thumbnail'
                }
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/50 text-[10px] font-mono font-bold text-emerald-200"
              >
                <ShieldCheck className="w-3 h-3 text-emerald-300 shrink-0" />
                <span>Verified Visual Match ({match.verifiedVisualMatchPercent}%)</span>
              </span>
            )}

            {match.isEarliestKnownSource && (
              <span
                data-testid={`earliest-known-source-badge-${idx}`}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-[10px] font-mono font-bold text-amber-200"
              >
                <Calendar className="w-3 h-3 text-amber-300 shrink-0" />
                <span>
                  Earliest Known Source
                  {match.publishedDate ? ` (${match.publishedDate})` : ''}
                </span>
              </span>
            )}

            {match.isMostFramesMatched && (
              <span
                data-testid={`most-frames-matched-badge-${idx}`}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#D97757]/20 border border-[#D97757]/60 text-[10px] font-mono font-bold text-[#F2A88D]"
              >
                <Layers className="w-3 h-3 text-[#D97757] shrink-0" />
                <span>
                  Most Frames Matched ({match.hits}/{match.totalFrames})
                </span>
              </span>
            )}

            <span className="text-[#D97757] font-semibold">
              {match.hits}/{match.totalFrames} frames
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-[#ECEAE4] truncate">{match.domain}</span>
            <span aria-hidden="true">·</span>
            <span>{match.platform}</span>

            {itemCacheMeta?.cached && (
              <>
                <span
                  data-testid={`result-card-cached-badge-${idx}`}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#141311] border border-[#312F2B] text-[10px] font-mono text-[#A6A29A]"
                >
                  <span>Cached · {formatRelativeCacheAge(itemCacheMeta.cachedAt)}</span>
                </span>
                {isLegacy && itemCacheMeta.sourceBuildVersion && (
                  <span
                    data-testid={`result-card-legacy-build-badge-${idx}`}
                    title={`Generated on older build v${itemCacheMeta.sourceBuildVersion} (current build v${currentVer})`}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/50 text-[10px] font-mono font-semibold text-amber-300"
                  >
                    <AlertTriangle className="w-2.5 h-2.5 text-amber-400 shrink-0" />
                    <span>Older Build (v{itemCacheMeta.sourceBuildVersion})</span>
                  </span>
                )}
              </>
            )}
          </div>

          <h3 className="text-sm font-medium text-[#ECEAE4] line-clamp-2 leading-snug">
            {match.title}
          </h3>
        </div>
      </div>

      <div className="pt-2.5 border-t border-[#2A2824] flex items-center justify-between gap-3">
        <span className="text-xs font-mono text-[#A6A29A] truncate">
          Timestamps: {match.matchedTimestamps.join(', ')}
          {match.publishedDate && !match.isEarliestKnownSource
            ? ` · Published ${match.publishedDate}`
            : ''}
        </span>

        <div className="flex items-center gap-2 shrink-0">
          {onForceFreshTrace && (
            <button
              type="button"
              onClick={onForceFreshTrace}
              disabled={isSearching}
              data-testid={`result-card-force-refresh-btn-${idx}`}
              title="Bypass local dHash cache (forceRefresh: true, SerpApi no_cache=true) and overwrite with fresh build results"
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-mono text-[#A6A29A] hover:text-[#D4A853] bg-[#141311] hover:bg-[#22211E] border border-[#312F2B] hover:border-[#D4A853]/50 rounded transition-colors cursor-pointer disabled:opacity-40"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Refresh</span>
            </button>
          )}
          <a
            href={match.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-[#ECEAE4] hover:text-white bg-[#22211E] hover:bg-[#2C2A26] border border-[#312F2B] rounded transition-colors whitespace-nowrap shrink-0"
          >
            <span>Open Source</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>
    </article>
  );
}
