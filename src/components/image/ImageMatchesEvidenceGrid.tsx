import React, { useMemo } from 'react';
import { ExternalLink, Search } from 'lucide-react';
import type { AggregatedLensMatch } from '../../types/frametrace';
import { formatRelativeCacheAge } from '../../types/cache';
import { resolveLensMatchThumbnail } from '../../utils/frameMath';
import { evaluateSafeModeContent } from '../../utils/safeModeStore';
import type {
  ExtendedImageForensicReport,
  RankedStillLensMatch,
} from '../ReverseImageSearchPanel';
import {
  extractSocialHandleBadge,
  isFakeGenericSearchUrl,
  normalizeImageMatchKey,
} from './imagePanelHelpers';

export interface ImageMatchesEvidenceGridProps {
  report: ExtendedImageForensicReport;
  matches: AggregatedLensMatch[];
  fallbackImageDataUrl: string;
  globalSafeMode: boolean;
}

export const ImageMatchesEvidenceGrid: React.FC<ImageMatchesEvidenceGridProps> = ({
  report,
  matches,
  fallbackImageDataUrl,
  globalSafeMode,
}) => {
  const verifiedGrounded = useMemo(
    () => report.groundedLinks.filter((l) => !isFakeGenericSearchUrl(l.uri)),
    [report.groundedLinks]
  );

  const verifiedMatches = useMemo(() => {
    const seenMatchKeys = new Set<string>();
    const dedupedSafeMatches = matches.filter((m) => {
      if (!m || !m.url || isFakeGenericSearchUrl(m.url)) return false;
      if (
        evaluateSafeModeContent(
          {
            title: m.title,
            url: m.url,
            domain: m.domain,
            thumbnail: m.thumbnail,
          },
          globalSafeMode
        ).action === 'hide'
      ) {
        return false;
      }
      const normKey = normalizeImageMatchKey(m.normalizedUrl || m.url);
      if (!normKey || seenMatchKeys.has(normKey)) return false;
      seenMatchKeys.add(normKey);
      return true;
    });

    return [...dedupedSafeMatches].sort((a, b) => {
      const am = a as RankedStillLensMatch & { isLiveThumbnailVerified?: boolean };
      const bm = b as RankedStillLensMatch & { isLiveThumbnailVerified?: boolean };
      const aTier =
        am.isVisuallyIdenticalMatch || am.matchRankTier === 1
          ? 1
          : am.isExactQuotedSlugMatch || am.matchRankTier === 2
            ? 2
            : am.isLiveThumbnailVerified
              ? 3
              : 4;
      const bTier =
        bm.isVisuallyIdenticalMatch || bm.matchRankTier === 1
          ? 1
          : bm.isExactQuotedSlugMatch || bm.matchRankTier === 2
            ? 2
            : bm.isLiveThumbnailVerified
              ? 3
              : 4;
      if (aTier !== bTier) return aTier - bTier;
      const scoreA = am.verifiedVisualMatchPercent || am.similarityScore || 0;
      const scoreB = bm.verifiedVisualMatchPercent || bm.similarityScore || 0;
      return scoreB - scoreA;
    });
  }, [matches, globalSafeMode]);

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#312F2B]">
      {/* Col 1: OCR & Visual Clues */}
      <div className="p-3.5 sm:p-4 space-y-2.5">
        <h4 className="text-[11px] font-mono font-semibold text-[#A6A29A] uppercase tracking-wider">
          Detected Watermarks, OCR &amp; Clues
        </h4>
        {report.visibleTextAndLogos.length > 0 && (
          <div className="space-y-1">
            <span className="text-[11px] font-mono text-[#D97757] block">
              On-Image Text / Watermarks:
            </span>
            <ul className="space-y-1 text-xs font-mono text-[#ECEAE4]">
              {report.visibleTextAndLogos.map((txt, idx) => (
                <li key={idx}>{txt}</li>
              ))}
            </ul>
          </div>
        )}
        <div className="space-y-1.5 text-xs text-[#ECEAE4] leading-relaxed">
          {report.visualClues.peopleOrCharacters.length > 0 && (
            <p>
              <span className="text-[#A6A29A]">Subjects: </span>
              {report.visualClues.peopleOrCharacters.join(' · ')}
            </p>
          )}
          {report.visualClues.locationsOrSettings.length > 0 && (
            <p>
              <span className="text-[#A6A29A]">Environment: </span>
              {report.visualClues.locationsOrSettings.join(' · ')}
            </p>
          )}
          {report.visualClues.mediaOrGameElements.length > 0 && (
            <p>
              <span className="text-[#A6A29A]">Platform / Format: </span>
              {report.visualClues.mediaOrGameElements.join(' · ')}
            </p>
          )}
        </div>
      </div>

      {/* Col 2: Grounded Web Sources & Search Queries */}
      <div className="p-3.5 sm:p-4 space-y-2.5">
        <h4 className="text-[11px] font-mono font-semibold text-[#A6A29A] uppercase tracking-wider">
          Verified Web Origins &amp; Queries
        </h4>
        {verifiedGrounded.length > 0 ? (
          <div className="divide-y divide-[#312F2B]">
            {verifiedGrounded.slice(0, 6).map((link, idx) => (
              <a
                key={idx}
                href={link.uri}
                target="_blank"
                rel="noopener noreferrer"
                className="py-1.5 first:pt-0 last:pb-0 flex items-center justify-between gap-2 group"
              >
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[#ECEAE4] group-hover:text-[#D97757] truncate transition-colors">
                    {link.title}
                  </p>
                  <p className="text-[11px] font-mono text-[#A6A29A] truncate">
                    {link.domain}
                  </p>
                </div>
                <ExternalLink className="w-3.5 h-3.5 text-[#A6A29A] group-hover:text-[#D97757] shrink-0" />
              </a>
            ))}
          </div>
        ) : (
          <p className="text-xs text-[#6E6A63]">
            No direct indexed web page links returned for this still. Use the 1-click slug &amp; visual queries below.
          </p>
        )}

        {report.searchQueriesSuggested.length > 0 && (
          <div className="pt-1.5 space-y-1.5">
            <span className="text-[11px] font-mono text-[#A6A29A] block">
              1-Click Verification Searches:
            </span>
            <div className="flex flex-wrap gap-1.5">
              {report.searchQueriesSuggested.map((q, idx) => (
                <a
                  key={idx}
                  href={`https://www.google.com/search?q=${encodeURIComponent(q)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-mono text-[#ECEAE4] hover:text-white bg-[#1A1917] hover:bg-[#2C2A26] border border-[#312F2B] rounded transition-colors"
                >
                  <Search className="w-2.5 h-2.5 text-[#D97757] shrink-0" />
                  <span className="truncate max-w-[210px]">{q}</span>
                </a>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Col 3 (Ordered First): Ranked Real Verified Visual & Web Matches */}
      <div className="p-3.5 sm:p-4 space-y-2.5 order-first">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-[11px] font-mono font-semibold text-[#A6A29A] uppercase tracking-wider">
            Visual &amp; Web Matches ({verifiedMatches.length})
          </h4>
        </div>
        {verifiedMatches.length > 0 ? (
          <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
            {verifiedMatches.slice(0, 24).map((rawMatch, idx) => {
              const match = rawMatch as RankedStillLensMatch;
              const thumbSrc = resolveLensMatchThumbnail(
                match,
                [
                  {
                    id: 'standalone_image',
                    formattedTime: 'Still Image',
                    dataUrl: fallbackImageDataUrl,
                  },
                ],
                idx
              );
              const handleBadge = extractSocialHandleBadge(match.url, match.title);
              const isVisuallyIdentical =
                Boolean(match.isVisuallyIdenticalMatch) ||
                match.matchBadgeLabel === '★ Identical Visual Match' ||
                match.matchRankTier === 1 ||
                (match.matchClassification === 'Complete Match' &&
                  (match.similarityScore ?? 0) >= 94);
              const isExactQuotedPost =
                !isVisuallyIdentical &&
                (Boolean(match.isExactQuotedSlugMatch) ||
                  match.matchBadgeLabel === 'Exact Quoted Post Match' ||
                  match.matchRankTier === 2);
              const isSocialHighlight =
                /reddit\.com|redd\.it|pinterest\.|tiktok\.com|instagram\.com|x\.com|twitter\.com|tumblr\.com|deviantart\.com|artstation\.com/i.test(
                  match.domain
                );
              const safeVerdict = evaluateSafeModeContent(
                {
                  title: match.title,
                  url: match.url,
                  domain: match.domain,
                  thumbnail: thumbSrc,
                },
                globalSafeMode
              );
              const shouldBlurMatchThumb = safeVerdict.action === 'blur';
              return (
                <a
                  key={match.normalizedUrl || `${match.url}_${idx}`}
                  href={match.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid={`standalone-lens-match-card-${idx}`}
                  className={`flex items-center gap-2.5 p-2 rounded bg-[#141311] border transition-colors group ${
                    isVisuallyIdentical
                      ? 'border-[#E5A93C]/70 hover:border-[#F4D078] shadow-[0_0_12px_rgba(229,169,60,0.12)]'
                      : isExactQuotedPost || isSocialHighlight
                        ? 'border-[#D97757]/45 hover:border-[#E5A93C]'
                        : 'border-[#312F2B] hover:border-[#D97757]/60'
                  }`}
                >
                  <div className="relative w-14 h-10 rounded-xs bg-[#1A1917] border border-[#312F2B] overflow-hidden shrink-0">
                    <img
                      src={thumbSrc}
                      alt={`Visual match preview for ${match.title}`}
                      data-testid={`standalone-lens-match-thumbnail-${idx}`}
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        const imgEl = e.currentTarget;
                        if (imgEl.src !== fallbackImageDataUrl) {
                          imgEl.src = fallbackImageDataUrl;
                        }
                      }}
                      className={`w-full h-full object-cover transition-all duration-200 ${
                        shouldBlurMatchThumb
                          ? 'blur-md scale-110 brightness-75 group-hover:blur-none group-hover:brightness-100'
                          : ''
                      }`}
                    />
                    {shouldBlurMatchThumb && (
                      <span className="absolute inset-0 flex items-center justify-center bg-[#141311]/70 text-[8px] font-mono text-emerald-300 group-hover:opacity-0 transition-opacity">
                        Blurred
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] font-mono">
                      <div className="flex flex-wrap items-center gap-1">
                        {isVisuallyIdentical && (
                          <span
                            data-testid={`identical-visual-match-badge-${idx}`}
                            className="px-1.5 py-0.5 rounded bg-gradient-to-r from-[#E5A93C]/25 to-[#D4A853]/20 border border-[#E5A93C]/70 text-[#F4D078] font-semibold"
                          >
                            Identical Match
                          </span>
                        )}
                        {isExactQuotedPost && (
                          <span
                            data-testid={`exact-quoted-post-badge-${idx}`}
                            className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-semibold"
                          >
                            Exact Post Match
                          </span>
                        )}
                        <span className="text-[#D97757] font-semibold">
                          {match.similarityScore ?? 96}% · {match.platform}
                        </span>
                        {handleBadge && (
                          <span className="px-1 py-0.2 rounded bg-[#E5A93C]/15 border border-[#E5A93C]/45 text-[#F4D078] font-semibold">
                            {handleBadge}
                          </span>
                        )}
                        {(match.cacheMeta || report.cacheMeta)?.cached && (
                          <span className="px-1 py-0.2 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 font-semibold">
                            Cached · {formatRelativeCacheAge((match.cacheMeta || report.cacheMeta)?.cachedAt)}
                          </span>
                        )}
                        {(match.cacheMeta || report.cacheMeta)?.isLegacyBuild && (
                          <span
                            title={`Cached on older build v${(match.cacheMeta || report.cacheMeta)?.sourceBuildVersion}`}
                            className="px-1 py-0.2 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300 font-semibold"
                          >
                            v{(match.cacheMeta || report.cacheMeta)?.sourceBuildVersion}
                          </span>
                        )}
                      </div>
                      <span className="text-[#A6A29A] truncate">{match.domain}</span>
                    </div>
                    <p className="text-xs font-medium text-[#ECEAE4] group-hover:text-[#D97757] line-clamp-1 transition-colors">
                      {match.title}
                    </p>
                  </div>
                </a>
              );
            })}
          </div>
        ) : (
          <div className="p-3 rounded bg-[#141311] border border-[#2C2A26] text-xs text-[#A6A29A] space-y-1">
            <p className="font-medium text-[#ECEAE4]">
              No Direct Social / Web Post Indexed Yet
            </p>
            <p className="text-[11px] text-[#8E8A82] leading-relaxed">
              Use the 1-click verification queries or external reverse image lookup tools to inspect unindexed archives.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
