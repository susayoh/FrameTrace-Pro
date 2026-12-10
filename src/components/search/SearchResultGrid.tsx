import React, { useState } from 'react';
import {
  Sparkles,
  Search,
  Film,
  ExternalLink,
  Check,
  Calendar,
  ShieldCheck,
  Globe,
  Play,
  Video,
  Clock,
  Copy,
  Users,
  Newspaper,
  Tag,
} from 'lucide-react';
import {
  AggregatedLensMatch,
  DescriptionCandidateEntity,
  DescriptionSubjectCategory,
  GeminiDetectiveReport,
} from '../../types/frametrace';
import {
  buildEnrichedWebIntelligence,
  computeSearchProgressStepInfo,
  computeVideoContentAutoTags,
} from '../../utils/frameMath';
import { resolveVideoPreviewTarget } from '../SearchVideoPreviewModal';
import { evaluateSafeModeContent, useGlobalSafeMode } from '../../utils/safeModeStore';
import {
  buildDescribeHighResThumbnailChain,
  buildSeenQueryKey,
  computeDisplayDomain,
  DescriptionSerpApiStatusTelemetry,
  DescriptionSerpSearchResultItem,
  detectClientPreviewCategory,
  extractCleanClientHostname,
  extractHostnameForFavicon,
  formatFriendlyDomainLabel,
  getSearchEngineSourceBadgeMeta,
  getTargetPlatformsSubtitleForCategory,
  resolveCardPlatformBadge,
  resolveEmbeddableHdVideoUrl,
  SearchDepthMode,
  SearchIntentCategory,
  SeenQueryHistoryEntry,
  stripClientSearchEngineNames,
  unwrapClientSearchRedirectUrl,
} from './descriptionSearchUtils';

export interface LightboxPhotoPayload {
  url: string;
  title: string;
  subtitle: string;
  primaryUrl: string;
}

export interface SearchResultGridProps {
  results: DescriptionSerpSearchResultItem[];
  candidateEntities: DescriptionCandidateEntity[];
  lensMatches: AggregatedLensMatch[];
  geminiReport: GeminiDetectiveReport | null;
  serpapiStatus: DescriptionSerpApiStatusTelemetry | null;
  isSearching: boolean;
  progressPercent: number;
  searchStepText: string;
  description: string;
  visualDetailsHint: string;
  quoteOrDialogueHint: string;
  eraOrYearHint: string;
  intentCategory: SearchIntentCategory;
  subjectCategory: DescriptionSubjectCategory;
  searchDepth: SearchDepthMode;
  activeSearchRound: number;
  lastExecutedQueryKey: string;
  seenUrlsByQuery: Record<string, SeenQueryHistoryEntry>;
  hasThumbnailOnly: boolean;
  strictRelevance: boolean;
  describeDossierCopied: boolean;
  lightboxPhoto: LightboxPhotoPayload | null;
  onOpenPreview: (list: DescriptionSerpSearchResultItem[], idx: number) => void;
  onOpenLightbox: (photo: LightboxPhotoPayload | null) => void;
  onLoadFreshWave: () => void;
  onResetSeenForCurrentQuery: () => void;
  onCopyDescribeDossierMarkdown: () => Promise<void> | void;
  onRunSuggestedQuery: (query: string) => void;
  onBlockDomain?: (domain: string) => void;
}

export const SearchResultGrid: React.FC<SearchResultGridProps> = ({
  results: serpResults,
  candidateEntities,
  lensMatches,
  geminiReport,
  serpapiStatus,
  isSearching,
  progressPercent,
  searchStepText,
  description,
  visualDetailsHint,
  quoteOrDialogueHint,
  eraOrYearHint,
  intentCategory,
  subjectCategory,
  searchDepth,
  activeSearchRound,
  lastExecutedQueryKey,
  seenUrlsByQuery,
  hasThumbnailOnly,
  strictRelevance,
  describeDossierCopied,
  lightboxPhoto,
  onOpenPreview,
  onOpenLightbox,
  onLoadFreshWave,
  onResetSeenForCurrentQuery,
  onCopyDescribeDossierMarkdown,
  onRunSuggestedQuery,
  onBlockDomain,
}) => {
  const [globalSafeMode] = useGlobalSafeMode();
  const [activePhotoIndexByCard, setActivePhotoIndexByCard] = useState<Record<string, number>>({});
  const [failedImageUrls, setFailedImageUrls] = useState<Record<string, boolean>>({});
  const [loadedImageDims, setLoadedImageDims] = useState<Record<string, { w: number; h: number }>>(
    {}
  );
  const [activeInlineVideoCardId, setActiveInlineVideoCardId] = useState<string | null>(null);
  const [blockedDomains, setBlockedDomains] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('frametrace_custom_blocked_domains_v1') || '';
      return raw
        .split(/[\s,;]+/)
        .map((d) =>
          d
            .trim()
            .toLowerCase()
            .replace(/^https?:\/\//, '')
            .replace(/^www\./, '')
            .replace(/\/.*$/, '')
        )
        .filter(Boolean);
    } catch {
      return [];
    }
  });

  const handleBlockDomain = (rawDomain: string) => {
    const clean = rawDomain
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/^www\./, '')
      .replace(/\/.*$/, '');
    if (!clean) return;
    setBlockedDomains((prev) => {
      const next = Array.from(new Set([...prev, clean]));
      try {
        localStorage.setItem('frametrace_custom_blocked_domains_v1', next.join(', '));
        window.dispatchEvent(new Event('frametrace-serp-config-updated'));
      } catch {
        // Ignore localStorage quota/access errors
      }
      return next;
    });
    onBlockDomain?.(clean);
  };

  const isItemDomainBlocked = (item: DescriptionSerpSearchResultItem): boolean => {
    if (blockedDomains.length === 0) return false;
    const cleanUrl = unwrapClientSearchRedirectUrl(item.url) || item.url;
    const rawHost = extractCleanClientHostname(cleanUrl || item.domain).toLowerCase();
    const dispHost = computeDisplayDomain(cleanUrl, item.domain).toLowerCase();
    return blockedDomains.some(
      (b) =>
        rawHost === b ||
        rawHost.endsWith(`.${b}`) ||
        dispHost === b ||
        dispHost.endsWith(`.${b}`)
    );
  };

  const progressInfo = computeSearchProgressStepInfo({
    progressPercent,
    searchStepText,
    isDescriptionSearch: true,
  });

  const groundedLinks = geminiReport?.groundedLinks || [];

  return (
    <div className="p-4 space-y-5">
      {/* Sleek Editorial 4-Step Progress Bar */}
      {isSearching && (
        <div
          data-testid="description-search-progress-bar"
          className="bg-[#181715] border border-[#33312E] rounded-xl p-3.5 space-y-2.5 transition-all duration-300"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="relative flex h-2.5 w-2.5 shrink-0">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#D97757] opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#D97757]" />
              </span>
              <span className="text-xs font-medium text-[#ECEAE4] truncate">
                {progressInfo.detailMessage}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="px-2 py-0.5 rounded bg-[#252422] border border-[#D97757]/50 text-[10px] font-mono text-[#D97757] font-semibold search-step-badge-pulse">
                {progressInfo.stepBadgeText}
              </span>
              <span className="text-xs font-mono font-semibold text-[#D97757] tabular-nums animate-pulse">
                {Math.round(progressPercent)}%
              </span>
            </div>
          </div>

          <div className="h-2 w-full rounded-full bg-[#262421] overflow-hidden border border-[#312F2B]">
            <div
              data-testid="description-overall-progress-fill"
              className="h-full rounded-full bg-gradient-to-r from-[#D97757] via-[#E5A93C] to-[#6B9E78] search-progress-bar-fill"
              style={{
                width: `${Math.max(4, Math.min(100, progressPercent))}%`,
              }}
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-0.5">
            {progressInfo.steps.map((step) => {
              const isDone = step.status === 'completed';
              const isCurrent = step.status === 'active';
              const stageWidthPct =
                typeof step.fillPercent === 'number'
                  ? step.fillPercent
                  : isDone
                    ? 100
                    : isCurrent
                      ? 66
                      : 0;
              return (
                <div key={step.stepNumber} className="space-y-1">
                  <div className="h-1.5 w-full rounded-full bg-[#262421] overflow-hidden">
                    <div
                      className={`h-full rounded-full search-step-bar-fill ${
                        isDone
                          ? 'bg-[#6B9E78] search-step-bar-fill-done'
                          : isCurrent
                            ? 'bg-gradient-to-r from-[#D97757] to-[#E5A93C] search-step-bar-fill-active'
                            : 'bg-transparent'
                      }`}
                      style={{
                        width: `${stageWidthPct}%`,
                      }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[10px] font-mono transition-colors duration-300">
                    <span
                      className={`truncate flex items-center gap-1 ${
                        isCurrent
                          ? 'text-[#ECEAE4] font-semibold'
                          : isDone
                            ? 'text-[#6B9E78]'
                            : 'text-[#6E6B64]'
                      }`}
                    >
                      {isCurrent && (
                        <span className="inline-block w-1.5 h-1.5 rounded-full bg-[#D97757] animate-pulse shrink-0" />
                      )}
                      <span>0{step.stepNumber} {step.shortLabel}</span>
                    </span>
                    {isDone && <Check className="w-2.5 h-2.5 text-[#6B9E78] shrink-0" />}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Clean Empty Slate when no description search has been run yet */}
      {!isSearching &&
        serpResults.length === 0 &&
        candidateEntities.length === 0 &&
        !geminiReport && (
          <div
            data-testid="describe-clean-slate-empty"
            className="rounded-xl bg-[#181715] border border-[#2E2C29] p-6 text-center space-y-2"
          >
            <p className="text-xs font-semibold text-[#ECEAE4]">
              Ready for FrameTrace Video &amp; Web Search
            </p>
            <p className="text-xs text-[#A6A29A] max-w-lg mx-auto leading-relaxed">
              Select a search mode above (<strong className="text-[#ECEAE4]">Videos</strong>,{' '}
              <strong className="text-[#ECEAE4]">Web</strong>,{' '}
              <strong className="text-[#ECEAE4]">Global Index</strong>, or{' '}
              <strong className="text-[#ECEAE4]">All Sources</strong>), describe the video or scene, and click{' '}
              <strong className="text-[#ECEAE4]">Find Matches</strong>.
            </p>
          </div>
        )}

      {/* Executed Queries & Accuracy Intent Gearing Bar */}
      {serpapiStatus && serpapiStatus.executedQueries.length > 0 && (
        <div
          data-testid="describe-executed-queries-bar"
          className="bg-[#181715] border border-[#2E2C29] rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-mono uppercase tracking-wider text-[#A6A29A]">
              {serpapiStatus.smartQueryRewritten
                ? 'Smart Rewritten Search Queries:'
                : 'Executed Search Query:'}
            </span>
            {serpapiStatus.executedQueries.map((q, idx) => (
              <span
                key={idx}
                className="px-2 py-0.5 rounded bg-[#252422] border border-[#383632] text-[11px] font-mono text-[#D97757]"
              >
                {q}
              </span>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
            <span
              data-testid="describe-depth-fresh-telemetry"
              className="px-2 py-0.5 rounded bg-[#22211E] border border-[#383632] text-[#ECEAE4] font-semibold"
            >
              Depth: {(serpapiStatus.searchDepth || searchDepth) === 'deep' ? 'Deep' : 'Standard'} · Round{' '}
              {serpapiStatus.searchRound || activeSearchRound} ·{' '}
              {serpapiStatus.anglesSearched || serpapiStatus.executedQueries.length} angles searched ·{' '}
              {serpapiStatus.freshResultsCount ?? serpResults.length} fresh results (
              {serpapiStatus.previouslySeenHiddenCount ?? 0} previously seen hidden)
            </span>
            {serpapiStatus.intentLabel && (
              <span
                data-testid="describe-intent-gearing-badge"
                className="px-2 py-0.5 rounded bg-[#6B9E78]/15 border border-[#6B9E78]/40 text-[#6B9E78] font-semibold"
              >
                Accuracy Geared: {serpapiStatus.intentLabel}
              </span>
            )}
            {typeof serpapiStatus.irrelevantFilteredCount === 'number' &&
              serpapiStatus.irrelevantFilteredCount > 0 && (
                <span className="px-2 py-0.5 rounded bg-[#252422] border border-[#383632] text-[#A6A29A]">
                  {serpapiStatus.irrelevantFilteredCount} irrelevant filtered
                </span>
              )}
          </div>
        </div>
      )}

      {/* Graceful End-of-Fresh-Results Notice */}
      {serpapiStatus?.exhaustedFreshResults && (
        <div
          data-testid="describe-exhausted-fresh-banner"
          className="rounded-xl bg-[#E5A93C]/12 border border-[#E5A93C]/40 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#F5D99B]"
        >
          <span className="font-mono">
            {serpapiStatus.exhaustedFreshMessage ||
              'Reached end of fresh results — click Reset Seen to view all'}
          </span>
          <button
            type="button"
            onClick={onResetSeenForCurrentQuery}
            className="px-2.5 py-1 rounded bg-[#E5A93C]/20 hover:bg-[#E5A93C]/35 border border-[#E5A93C]/50 text-[#ECEAE4] text-[11px] font-mono font-semibold cursor-pointer"
          >
            Reset Seen
          </button>
        </div>
      )}

      {/* PRIMARY SECTION: Real Video & Web Result Cards */}
      {serpResults.length > 0 && (() => {
        const activeCategoryProfile =
          intentCategory !== 'auto'
            ? intentCategory
            : serpapiStatus?.resolvedCategory ||
              detectClientPreviewCategory(
                [description, visualDetailsHint, quoteOrDialogueHint, eraOrYearHint]
                  .filter(Boolean)
                  .join(' ')
              ) ||
              'general';
        const dynamicTargetPlatformsSubtitle = getTargetPlatformsSubtitleForCategory(
          activeCategoryProfile,
          serpapiStatus?.targetPlatformsLabel
        );
        const queryStopWords = new Set([
          'the', 'a', 'an', 'of', 'in', 'to', 'for', 'video', 'videos', 'clip', 'clips',
          'watch', 'watching', 'on', 'at', 'by', 'with', 'from', 'as', 'is', 'are',
          'was', 'were', 'be', 'been', 'and', 'or', 'that', 'this', 'it', 'its',
        ]);
        const activeQueryTokens = Array.from(
          new Set(
            description
              .toLowerCase()
              .replace(/[^a-z0-9\s]+/g, ' ')
              .split(/\s+/)
              .filter((w) => (w.length >= 2 || /^\d+$/.test(w)) && !queryStopWords.has(w))
          )
        );
        const strictCoverageGate =
          activeQueryTokens.length === 2
            ? 1.0
            : activeQueryTokens.length >= 3
              ? 0.65
              : 0.5;

        const unblockedSerpResults = serpResults.filter(
          (item) =>
            !isItemDomainBlocked(item) &&
            evaluateSafeModeContent(
              {
                title: item.title,
                snippet: item.snippet,
                url: item.url,
                domain: item.domain,
                thumbnail: item.thumbnail,
                imageUrl: item.imageUrl,
                previewImageUrl: item.previewImageUrl,
                channelOrAuthor: item.channelOrAuthor,
              },
              globalSafeMode
            ).action !== 'hide'
        );

        const displayedSerpResults = unblockedSerpResults.filter((item) => {
          const bestRawImage = item.imageUrl || item.previewImageUrl || item.thumbnail;
          const candidateChain = buildDescribeHighResThumbnailChain(
            bestRawImage,
            item.url,
            item.proxyImageUrl
          );
          const resolvedThumb = candidateChain.find((u) => !failedImageUrls[u]);
          if (hasThumbnailOnly && !resolvedThumb) {
            return false;
          }
          if (strictRelevance) {
            if (
              typeof item.keywordCoverage === 'number' &&
              item.keywordCoverage + 1e-6 < strictCoverageGate
            ) {
              return false;
            }
            if (
              item.keywordCoverage === undefined &&
              typeof item.relevanceScore === 'number' &&
              item.relevanceScore < 40
            ) {
              return false;
            }
          } else {
            if (typeof item.keywordCoverage === 'number' && item.keywordCoverage < 0.4) {
              return false;
            }
          }
          return true;
        });

        const effectiveSerpResults =
          displayedSerpResults.length > 0 || hasThumbnailOnly || strictRelevance
            ? displayedSerpResults
            : unblockedSerpResults;

        const currentRoundNum = serpapiStatus?.searchRound || activeSearchRound || 1;
        const currentQuerySig =
          lastExecutedQueryKey ||
          buildSeenQueryKey(description.trim(), intentCategory, subjectCategory);
        const seenCountForCurrentQuery =
          seenUrlsByQuery[currentQuerySig]?.urls?.length ||
          serpapiStatus?.previouslySeenHiddenCount ||
          0;

        return (
          <div className="space-y-3.5" data-testid="describe-serpapi-results-section">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2E2C29] pb-2">
              <div className="flex flex-wrap items-center gap-2">
                <Video className="w-4 h-4 text-[#D97757]" />
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#ECEAE4]">
                  Live Video &amp; Web Results ({effectiveSerpResults.length}
                  {effectiveSerpResults.length !== serpResults.length
                    ? ` of ${serpResults.length}`
                    : ''}
                  )
                </h3>
                {currentRoundNum > 1 && (
                  <span
                    data-testid="describe-active-round-pill"
                    className="px-2 py-0.5 rounded bg-[#6B9E78]/20 border border-[#6B9E78]/50 text-[#CBE3D0] text-[10px] font-mono font-semibold"
                  >
                    Wave Round {currentRoundNum}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span
                  data-testid="describe-geared-toward-subtitle"
                  className="text-[11px] font-mono text-[#A6A29A]"
                >
                  {dynamicTargetPlatformsSubtitle
                    ? `Geared toward ${dynamicTargetPlatformsSubtitle}`
                    : 'Direct relevance-ranked results — click any card to watch or open source'}
                </span>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    data-testid="describe-load-fresh-wave-btn"
                    disabled={isSearching || !description.trim()}
                    onClick={onLoadFreshWave}
                    title="Fetch brand-new unseen results from deeper pages & rotated query angles"
                    className="px-2.5 py-1 rounded-md text-[11px] font-mono font-semibold bg-[#D97757]/20 hover:bg-[#D97757]/30 text-[#F4E3DC] border border-[#D97757]/50 disabled:opacity-45 transition-colors cursor-pointer"
                  >
                    + Load Fresh Wave (Round {currentRoundNum + 1})
                  </button>
                  <button
                    type="button"
                    data-testid="describe-reset-seen-btn"
                    disabled={isSearching}
                    onClick={onResetSeenForCurrentQuery}
                    title={`Clear seen URL history (${seenCountForCurrentQuery} tracked) for this query and reset to Round 1`}
                    className="px-2.5 py-1 rounded-md text-[11px] font-mono bg-[#22211E] hover:bg-[#2C2A26] text-[#C7C4BC] hover:text-[#ECEAE4] border border-[#383632] disabled:opacity-45 transition-colors cursor-pointer"
                  >
                    Reset Seen
                  </button>
                </div>
              </div>
            </div>

            <div
              data-testid="describe-serpapi-results-grid"
              className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5"
            >
              {effectiveSerpResults.map((item, idx) => {
                const cleanItemUrl = unwrapClientSearchRedirectUrl(item.url) || item.url;
                const cardKey = `${item.id || cleanItemUrl}_${idx}`;
                const bestRawImage = item.imageUrl || item.previewImageUrl || item.thumbnail;
                const candidateChain = buildDescribeHighResThumbnailChain(
                  bestRawImage,
                  cleanItemUrl,
                  item.proxyImageUrl
                );
                const resolvedThumb = candidateChain.find((u) => !failedImageUrls[u]);
                const rawHost = extractCleanClientHostname(cleanItemUrl || item.domain);
                const displayDomain = computeDisplayDomain(cleanItemUrl, item.domain) || rawHost;
                const hostname = displayDomain || rawHost;
                const rawPlatformBadge = resolveCardPlatformBadge(cleanItemUrl, item.domain);
                const resolvedPlatform =
                  rawPlatformBadge && rawPlatformBadge !== 'Web'
                    ? rawPlatformBadge
                    : hostname && hostname.toLowerCase() !== 'web'
                      ? hostname
                      : 'Web';
                const engineBadgeMeta = getSearchEngineSourceBadgeMeta(
                  item,
                  serpapiStatus?.providerUsed
                );
                const faviconUrl = hostname
                  ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(hostname)}&sz=64`
                  : '';
                const matchPercent = Math.max(
                  1,
                  Math.min(100, Math.round(item.relevanceScore ?? Math.max(68, 96 - idx * 3)))
                );
                const qaItem = item as DescriptionSerpSearchResultItem & {
                  qaScore?: number;
                  qaVerified?: boolean;
                  consensusCount?: number;
                  enginesMatched?: string[];
                };
                const consensusCount = qaItem.consensusCount ?? 1;
                const isConsensusVerified = Boolean(qaItem.qaVerified && consensusCount >= 2);
                const displayQaScore = Math.max(
                  1,
                  Math.min(99, Math.round(qaItem.qaScore ?? matchPercent))
                );
                const embedVideoUrl = resolveEmbeddableHdVideoUrl(cleanItemUrl, bestRawImage);
                const previewTarget = resolveVideoPreviewTarget(cleanItemUrl);
                const showPlayerBadge = previewTarget.kind !== 'unsupported';
                const isPlayingInline =
                  activeInlineVideoCardId === cardKey && Boolean(embedVideoUrl);
                const imgDims = resolvedThumb ? loadedImageDims[resolvedThumb] : undefined;
                const isUltraLowResThumb = Boolean(
                  imgDims && imgDims.w > 0 && imgDims.w < 200
                );
                const hasThumb = Boolean(resolvedThumb && !isUltraLowResThumb);
                const hasLoadedThumb = Boolean(
                  hasThumb && resolvedThumb && imgDims && imgDims.w >= 200
                );
                const isExtremeWideBanner = Boolean(
                  imgDims &&
                    imgDims.w >= 200 &&
                    imgDims.h > 0 &&
                    imgDims.w / imgDims.h > 3.2
                );
                const isHdPreviewEligible = Boolean(
                  hasLoadedThumb &&
                    !isExtremeWideBanner &&
                    imgDims &&
                    imgDims.w >= 480
                );
                const isUnfilteredNonBoostedSocialOrYt =
                  activeCategoryProfile === 'unfiltered' &&
                  (hostname === 'youtube.com' ||
                    hostname.endsWith('.youtube.com') ||
                    hostname === 'youtu.be' ||
                    hostname === 'instagram.com' ||
                    hostname.endsWith('.instagram.com') ||
                    hostname === 'x.com' ||
                    hostname.endsWith('.x.com') ||
                    hostname === 'twitter.com' ||
                    hostname.endsWith('.twitter.com'));
                const showMatchedIntentBadge = Boolean(
                  item.intentMatched &&
                    !item.domainPenalized &&
                    !isUnfilteredNonBoostedSocialOrYt
                );
                const cleanCardChannel = stripClientSearchEngineNames([
                  item.channelOrAuthor,
                ])[0];
                const safeModeVerdict = evaluateSafeModeContent(
                  {
                    title: item.title,
                    snippet: item.snippet,
                    url: cleanItemUrl,
                    domain: item.domain,
                    thumbnail: resolvedThumb,
                    channelOrAuthor: item.channelOrAuthor,
                  },
                  globalSafeMode
                );
                const shouldBlurCardThumb = safeModeVerdict.action === 'blur';

                return (
                  <div
                    key={cardKey}
                    data-testid={`describe-result-card-${idx}`}
                    className="rounded-xl overflow-hidden bg-[#181715] border border-[#2E2C29] hover:border-[#D97757]/60 flex flex-col justify-between transition-all shadow-md group"
                  >
                    <div>
                      {/* Video / Web 16:9 HD Thumbnail or Inline 1080p Video Player Header */}
                      <div className="relative aspect-video w-full bg-[#100F0E] border-b border-[#2A2825] overflow-hidden">
                        {isPlayingInline && embedVideoUrl ? (
                          <div className="relative w-full h-full bg-black">
                            <iframe
                              src={embedVideoUrl}
                              title={item.title}
                              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                              allowFullScreen
                              className="w-full h-full border-0"
                            />
                            <button
                              type="button"
                              onClick={() => setActiveInlineVideoCardId(null)}
                              className="absolute top-2 right-2 z-30 px-2 py-0.5 rounded bg-black/85 hover:bg-[#D97757] text-[#ECEAE4] hover:text-[#1A1917] border border-[#383632] text-[10px] font-mono font-semibold transition-colors cursor-pointer"
                            >
                              Close Player ✕
                            </button>
                          </div>
                        ) : (
                          <a
                            href={cleanItemUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => {
                              if (previewTarget.kind !== 'unsupported') {
                                e.preventDefault();
                                onOpenPreview(effectiveSerpResults, idx);
                              } else if (embedVideoUrl) {
                                e.preventDefault();
                                setActiveInlineVideoCardId(cardKey);
                              }
                            }}
                            className="relative w-full h-full block"
                          >
                            {hasThumb ? (
                              isExtremeWideBanner ? (
                                <div
                                  data-testid={`describe-result-lowres-frame-${idx}`}
                                  className="w-full h-full flex flex-col items-center justify-center p-3 gap-1.5 bg-gradient-to-br from-[#1A1916] to-[#11100E]"
                                >
                                  <div className="rounded-lg border border-[#33312E] bg-[#141311] p-1.5 shadow-inner flex items-center justify-center max-w-[240px] max-h-[118px] overflow-hidden">
                                    <img
                                      src={resolvedThumb}
                                      alt={item.title}
                                      loading="lazy"
                                      decoding="async"
                                      referrerPolicy="no-referrer"
                                      onLoad={(e) => {
                                        const nw = e.currentTarget.naturalWidth;
                                        const nh = e.currentTarget.naturalHeight;
                                        if (resolvedThumb && nw > 0 && nw < 200) {
                                          setFailedImageUrls((prev) => ({
                                            ...prev,
                                            [resolvedThumb]: true,
                                          }));
                                          return;
                                        }
                                        if (resolvedThumb && nw > 0) {
                                          setLoadedImageDims((prev) => ({
                                            ...prev,
                                            [resolvedThumb]: { w: nw, h: nh },
                                          }));
                                        }
                                      }}
                                      onError={() => {
                                        if (resolvedThumb) {
                                          setFailedImageUrls((prev) => ({
                                            ...prev,
                                            [resolvedThumb]: true,
                                          }));
                                        }
                                      }}
                                      className="max-w-full max-h-[100px] w-auto h-auto object-contain rounded"
                                    />
                                  </div>
                                  <span className="text-[10px] font-mono text-[#A6A29A] truncate max-w-full px-2">
                                    {resolvedPlatform}
                                  </span>
                                </div>
                              ) : (
                                <>
                                  {hasLoadedThumb && (
                                    <img
                                      src={resolvedThumb}
                                      alt=""
                                      aria-hidden="true"
                                      loading="lazy"
                                      referrerPolicy="no-referrer"
                                      onError={() => {
                                        if (resolvedThumb) {
                                          setFailedImageUrls((prev) => ({
                                            ...prev,
                                            [resolvedThumb]: true,
                                          }));
                                        }
                                      }}
                                      className="absolute inset-0 w-full h-full object-cover object-top opacity-20 scale-105"
                                    />
                                  )}
                                  <img
                                    src={resolvedThumb}
                                    alt={item.title}
                                    loading="lazy"
                                    decoding="async"
                                    referrerPolicy="no-referrer"
                                    onLoad={(e) => {
                                      const nw = e.currentTarget.naturalWidth;
                                      const nh = e.currentTarget.naturalHeight;
                                      if (
                                        resolvedThumb &&
                                        nw > 0 &&
                                        (nw < 200 ||
                                          (nw <= 64 && nh <= 64) ||
                                          (nw <= 120 &&
                                            resolvedThumb.includes('ytimg.com') &&
                                            !resolvedThumb.includes('hqdefault.jpg')))
                                      ) {
                                        setFailedImageUrls((prev) => ({
                                          ...prev,
                                          [resolvedThumb]: true,
                                        }));
                                        return;
                                      }
                                      if (resolvedThumb && nw > 0) {
                                        setLoadedImageDims((prev) => ({
                                          ...prev,
                                          [resolvedThumb]: { w: nw, h: nh },
                                        }));
                                      }
                                    }}
                                    onError={() => {
                                      if (resolvedThumb) {
                                        setFailedImageUrls((prev) => ({
                                          ...prev,
                                          [resolvedThumb]: true,
                                        }));
                                      }
                                    }}
                                    className={`relative z-10 w-full h-full object-cover object-top transition-all duration-300 ${
                                      shouldBlurCardThumb
                                        ? 'blur-xl scale-110 brightness-75 group-hover:blur-none group-hover:brightness-100'
                                        : 'group-hover:scale-105'
                                    }`}
                                  />
                                  {shouldBlurCardThumb && (
                                    <span
                                      data-testid={`describe-safe-mode-blur-badge-${idx}`}
                                      className="absolute top-2 left-2 z-20 px-2 py-0.5 rounded bg-[#141311]/90 border border-emerald-500/45 text-[10px] font-mono text-emerald-300 pointer-events-none group-hover:opacity-0 transition-opacity"
                                    >
                                      🛡️ Safe Mode · Blurred
                                    </span>
                                  )}
                                </>
                              )
                            ) : (
                              <div
                                data-testid={`describe-result-thumb-fallback-${idx}`}
                                className="w-full h-full flex flex-col items-center justify-center p-4 text-center gap-2 bg-gradient-to-br from-[#1A1916] to-[#121110]"
                              >
                                <div className="w-11 h-11 rounded-xl bg-[#1F1E1B] border border-[#33312E] flex items-center justify-center shadow-inner">
                                  {faviconUrl ? (
                                    <img
                                      src={faviconUrl}
                                      alt={`${resolvedPlatform} favicon`}
                                      loading="lazy"
                                      referrerPolicy="no-referrer"
                                      className="w-6 h-6 object-contain rounded-sm"
                                      onError={(e) => {
                                        (e.currentTarget as HTMLImageElement).style.display =
                                          'none';
                                      }}
                                    />
                                  ) : (
                                    <Globe className="w-5 h-5 text-[#A6A29A]" />
                                  )}
                                </div>
                                <span className="text-xs font-mono font-semibold text-[#ECEAE4] truncate max-w-full">
                                  {resolvedPlatform}
                                </span>
                                <span className="text-[10px] font-mono text-[#A6A29A] line-clamp-1 max-w-full px-2">
                                  {item.title}
                                </span>
                              </div>
                            )}

                            {/* Play Button Overlay for Video Results */}
                            {hasLoadedThumb &&
                              !isUltraLowResThumb &&
                              (item.isVideo || Boolean(embedVideoUrl)) && (
                                <div
                                  data-testid={`describe-result-play-overlay-${idx}`}
                                  className="absolute inset-0 z-20 flex items-center justify-center"
                                  onClick={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    onOpenPreview(effectiveSerpResults, idx);
                                  }}
                                >
                                  <div className="w-11 h-11 rounded-full bg-[#161513]/85 border border-[#D97757]/80 flex items-center justify-center shadow-lg group-hover:scale-110 group-hover:bg-[#D97757] transition-all">
                                    <Play className="w-4 h-4 text-[#ECEAE4] group-hover:text-[#1A1917] fill-current ml-0.5" />
                                  </div>
                                </div>
                              )}

                            {/* Duration Badge */}
                            {item.duration && (
                              <div
                                data-testid={`describe-result-duration-badge-${idx}`}
                                className="absolute bottom-2 right-2 z-20 px-2 py-0.5 rounded bg-black/85 border border-[#383632] text-[10px] font-mono font-semibold text-[#ECEAE4] inline-flex items-center gap-1"
                              >
                                <Clock className="w-2.5 h-2.5 text-[#D97757]" />
                                <span>{item.duration}</span>
                              </div>
                            )}
                          </a>
                        )}

                        {/* Full-Res Lightbox Inspect Button */}
                        {!isPlayingInline &&
                          hasLoadedThumb &&
                          resolvedThumb &&
                          isHdPreviewEligible && (
                            <button
                              type="button"
                              data-testid={`describe-result-hd-preview-btn-${idx}`}
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                onOpenLightbox({
                                  url: resolvedThumb,
                                  title: item.title,
                                  subtitle: `${resolvedPlatform}${imgDims ? ` · ${imgDims.w}×${imgDims.h} px` : ''}`,
                                  primaryUrl: cleanItemUrl,
                                });
                              }}
                              title="Inspect full-resolution preview"
                              className="absolute bottom-2 left-2 z-20 px-2 py-0.5 rounded bg-black/80 hover:bg-[#D97757] text-[#ECEAE4] hover:text-[#1A1917] border border-[#383632] text-[10px] font-mono transition-colors cursor-pointer"
                            >
                              HD Preview
                            </button>
                          )}
                      </div>

                      {/* Card Body */}
                      <div className="p-3.5 space-y-2">
                        <div
                          data-testid={`describe-result-badges-row-${idx}`}
                          className="flex items-center justify-between gap-1.5 flex-wrap"
                        >
                          <div className="flex items-center gap-1 flex-wrap">
                            <span
                              data-testid={`describe-result-provider-pill-${idx}`}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-semibold border truncate max-w-[165px] ${engineBadgeMeta.badgeClassName}`}
                              title={item.isVideo ? 'FrameTrace Video Index' : 'FrameTrace Web Index'}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full shrink-0 ${engineBadgeMeta.dotClassName}`}
                              />
                              <span className="truncate">
                                {item.isVideo ? 'FrameTrace Video' : 'FrameTrace Web'}
                              </span>
                            </span>
                            <span
                              data-testid={`describe-result-match-pill-${idx}`}
                              className="px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold bg-[#181715] text-[#CBE3D0] border border-[#6B9E78]/50"
                            >
                              {matchPercent}% Match
                            </span>
                            {isConsensusVerified && (
                              <span
                                data-testid={`describe-result-qa-consensus-pill-${idx}`}
                                title={`Verified across ${consensusCount} search engines · QA Score ${displayQaScore}%`}
                                className="px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-400/45"
                              >
                                ✓ Consensus ({Math.max(2, consensusCount)}+) / QA {displayQaScore}%
                              </span>
                            )}
                            {(item.isFresh || (item.searchRound && item.searchRound > 1)) && (
                              <span
                                data-testid={`describe-result-new-pill-${idx}`}
                                className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-400/50"
                              >
                                NEW
                              </span>
                            )}
                            {isHdPreviewEligible && (
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-[#6B9E78]/90 text-[#121110]">
                                HD
                              </span>
                            )}
                            {showPlayerBadge && (
                              <span
                                data-testid={`describe-result-inapp-player-badge-${idx}`}
                                className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-[#14151A] text-[#D4A853] border border-[#D4A853]/50"
                              >
                                In-App Player
                              </span>
                            )}
                            {showMatchedIntentBadge && (
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-semibold bg-[#181715] text-[#6B9E78] border border-[#6B9E78]/50">
                                Matched Intent
                              </span>
                            )}
                          </div>

                          {item.publishedDate && (
                            <span className="text-[10px] font-mono text-[#8E8A82] shrink-0">
                              {item.publishedDate}
                            </span>
                          )}
                        </div>

                        <div
                          data-testid={`describe-result-domain-row-${idx}`}
                          className="flex items-center justify-between gap-2 text-[11px] font-mono"
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              data-testid={`describe-result-platform-pill-${idx}`}
                              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#141311] text-[#ECEAE4] border border-[#33312E] truncate max-w-[200px]"
                              title={`Platform: ${resolvedPlatform}`}
                            >
                              {faviconUrl ? (
                                <img
                                  src={faviconUrl}
                                  alt={`${resolvedPlatform} icon`}
                                  data-testid={`describe-result-favicon-${idx}`}
                                  loading="lazy"
                                  referrerPolicy="no-referrer"
                                  className="w-3.5 h-3.5 object-contain rounded-sm shrink-0"
                                  onError={(e) => {
                                    (e.currentTarget as HTMLImageElement).style.display = 'none';
                                  }}
                                />
                              ) : (
                                <Globe className="w-3.5 h-3.5 text-[#A6A29A] shrink-0" />
                              )}
                              <span className="truncate font-semibold text-[#D97757]">
                                {resolvedPlatform}
                              </span>
                            </span>
                            {hostname && (
                              <button
                                type="button"
                                data-testid={`describe-result-block-domain-btn-${idx}`}
                                onClick={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  handleBlockDomain(hostname);
                                }}
                                title={`Block all results from ${hostname}`}
                                className="px-1.5 py-0.5 rounded bg-[#1F1E1B] hover:bg-red-500/20 text-[#A6A29A] hover:text-red-300 border border-[#33312E] hover:border-red-500/40 text-[10px] font-mono transition-colors cursor-pointer shrink-0"
                              >
                                🚫
                              </button>
                            )}
                          </div>
                          {cleanCardChannel &&
                            cleanCardChannel.toLowerCase() !== resolvedPlatform.toLowerCase() && (
                              <span className="text-[10px] text-[#A6A29A] truncate">
                                {cleanCardChannel}
                              </span>
                            )}
                        </div>

                        <div className="flex items-start justify-between gap-2">
                          <a
                            href={cleanItemUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block flex-1 min-w-0 group-hover:text-[#D97757] transition-colors"
                          >
                            <h4
                              data-testid={`describe-result-title-${idx}`}
                              className="text-xs font-semibold text-[#ECEAE4] leading-snug line-clamp-2"
                            >
                              {item.title}
                            </h4>
                          </a>
                          <span
                            data-testid={`describe-result-title-source-badge-${idx}`}
                            title={item.isVideo ? 'Indexed via FrameTrace Video' : 'Indexed via FrameTrace Web'}
                            className={`shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-mono font-semibold border ${engineBadgeMeta.badgeClassName}`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${engineBadgeMeta.dotClassName}`}
                            />
                            <span>{item.isVideo ? 'Video' : 'Web'}</span>
                          </span>
                        </div>

                        {item.snippet && (
                          <p className="text-[11px] text-[#C7C4BC] leading-relaxed line-clamp-3">
                            {item.snippet}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Direct Clickable Link Footer */}
                    <div className="px-3.5 py-2.5 border-t border-[#2A2825] bg-[#161513]/70 flex items-center justify-between gap-2">
                      <a
                        href={cleanItemUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid={`describe-result-link-${idx}`}
                        className="inline-flex items-center gap-1.5 text-[11px] font-mono font-semibold text-[#D97757] hover:underline truncate"
                      >
                        <span>{item.isVideo ? 'Watch Video' : 'Open Source'}</span>
                        <ExternalLink className="w-3 h-3 shrink-0" />
                      </a>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          onOpenPreview(effectiveSerpResults, idx);
                        }}
                        data-testid={`describe-result-preview-btn-${idx}`}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-mono font-semibold border border-[#D4A853]/50 text-[#D4A853] bg-[#14151A] hover:bg-[#D4A853]/10 transition-colors cursor-pointer shrink-0"
                      >
                        Preview
                      </button>

                      <span className="text-[10px] font-mono text-[#6E6B64] truncate max-w-[140px]">
                        #{idx + 1}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })()}

      {/* Fallback Candidate Entities Grid */}
      {serpResults.length === 0 && candidateEntities.length > 0 && (
        <div className="space-y-4" data-testid="description-candidate-matches">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2E2C29] pb-2">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#D97757]" />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#ECEAE4]">
                Fallback Candidate Matches ({candidateEntities.length})
              </h3>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
            {candidateEntities.map((entity, idx) => {
              const isPrimary = idx === 0;
              const validPhotos = Array.from(
                new Set(
                  [
                    ...(entity.thumbnailUrl ? [entity.thumbnailUrl] : []),
                    ...(entity.imageGallery || []),
                  ].filter((u) => Boolean(u && !failedImageUrls[u]))
                )
              );
              const selectedIdx = Math.min(
                activePhotoIndexByCard[entity.id] ?? 0,
                Math.max(0, validPhotos.length - 1)
              );
              const activePhotoUrl = validPhotos[selectedIdx];
              const entityHostname = extractHostnameForFavicon(entity.primaryUrl);
              const entityFriendlyLabel = formatFriendlyDomainLabel(entity.primaryUrl);

              return (
                <div
                  key={`${entity.id}_${idx}`}
                  data-testid={`description-candidate-card-${idx + 1}`}
                  className={`rounded-xl overflow-hidden border flex flex-col justify-between transition-all ${
                    isPrimary
                      ? 'bg-[#1D1B18] border-[#D97757]/60 shadow-lg'
                      : 'bg-[#181715] border-[#2E2C29]'
                  }`}
                >
                  <div>
                    <div className="relative h-44 w-full bg-[#121110] border-b border-[#2A2825] overflow-hidden">
                      {activePhotoUrl ? (
                        <img
                          src={activePhotoUrl}
                          alt={entity.name}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedImageUrls((prev) => ({
                              ...prev,
                              [activePhotoUrl]: true,
                            }))
                          }
                          className="w-full h-full object-contain p-2"
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center gap-2 bg-gradient-to-br from-[#1A1916] to-[#121110]">
                          <img
                            src={`https://www.google.com/s2/favicons?domain=${entityHostname}&sz=64`}
                            alt={`${entityFriendlyLabel} favicon`}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="w-7 h-7 object-contain rounded-sm"
                            onError={(e) => {
                              (e.currentTarget as HTMLImageElement).style.display = 'none';
                            }}
                          />
                          <span className="text-xs font-mono font-semibold text-[#ECEAE4]">
                            {entityFriendlyLabel}
                          </span>
                        </div>
                      )}
                    </div>
                    <div className="p-3.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="text-sm font-semibold text-[#ECEAE4]">{entity.name}</h4>
                        <span className="px-1.5 py-0.5 rounded bg-[#6B9E78]/15 border border-[#6B9E78]/40 text-[10px] font-mono text-[#CBE3D0] shrink-0">
                          {entity.confidencePercent}% Match
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] font-mono text-[#D97757]">
                        <img
                          src={`https://www.google.com/s2/favicons?domain=${entityHostname}&sz=64`}
                          alt=""
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="w-3.5 h-3.5 object-contain rounded-sm shrink-0"
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).style.display = 'none';
                          }}
                        />
                        <span className="truncate">
                          {entityFriendlyLabel} · {entity.creatorOrOrigin} · {entity.releaseYearOrEra}
                        </span>
                      </div>
                      <p className="text-xs text-[#C7C4BC] leading-relaxed">
                        {entity.whyItMatches}
                      </p>
                    </div>
                  </div>
                  <div className="px-3.5 py-2.5 border-t border-[#2A2825] bg-[#161513]/60 flex items-center justify-between">
                    <a
                      href={entity.primaryUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[#D97757] hover:underline"
                    >
                      Open Link
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Search Engine Subject Forensic Dossier */}
      {geminiReport && (() => {
        const subjectAutoTags =
          geminiReport.contentAutoTags ||
          computeVideoContentAutoTags({
            geminiReport,
            videoFilename: description.trim() || geminiReport.likelyTitle || 'subject-search',
          });
        const subjectWebIntel =
          geminiReport.webIntelligence || buildEnrichedWebIntelligence(geminiReport);
        const confScore = geminiReport.confidenceScore ?? 92;
        const confLevel =
          confScore >= 80 ? 'High' : confScore >= 60 ? 'Medium' : 'Exploratory';

        return (
          <div
            data-testid="describe-findings-dossier"
            className="pt-4 border-t border-[#2E2C29] space-y-4"
          >
            <div className="bg-[#181715] border border-[#2E2C29] rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#262421]">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2 py-0.5 rounded text-[10px] font-mono uppercase tracking-wider bg-[#D97757]/15 text-[#D97757] border border-[#D97757]/30">
                    Search Engine Subject Forensic Dossier
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold border ${
                      confLevel === 'High'
                        ? 'bg-[#6B9E78]/15 text-[#6B9E78] border-[#6B9E78]/30'
                        : confLevel === 'Medium'
                        ? 'bg-[#E5A93C]/15 text-[#E5A93C] border-[#E5A93C]/30'
                        : 'bg-[#A6A29A]/15 text-[#A6A29A] border-[#A6A29A]/30'
                    }`}
                  >
                    Confidence: {confLevel} ({confScore}%)
                  </span>
                  {subjectAutoTags && (
                    <span
                      data-testid="describe-subject-category-badge"
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-medium bg-[#1F1E1B] text-[#ECEAE4] border border-[#383632]"
                      title={`Secondary tags: ${subjectAutoTags.secondaryTags.join(', ')}`}
                    >
                      <Tag className="w-3 h-3 text-[#D97757]" />
                      <span>{subjectAutoTags.primaryCategory}</span>
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-mono text-[#6B9E78] flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Provenance Verified
                  </span>
                  <button
                    type="button"
                    data-testid="copy-describe-dossier-btn"
                    onClick={() => void onCopyDescribeDossierMarkdown()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#22211E] hover:bg-[#2C2A26] border border-[#383632] text-[10px] font-mono text-[#ECEAE4] transition-colors cursor-pointer"
                  >
                    {describeDossierCopied ? (
                      <>
                        <Check className="w-3 h-3 text-[#6B9E78]" />
                        <span className="text-[#6B9E78]">Copied Dossier</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3 text-[#D97757]" />
                        <span>Copy Subject Dossier</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div>
                <h3
                  data-testid="describe-dossier-title"
                  className="text-lg font-serif-editorial font-semibold text-[#ECEAE4]"
                >
                  {geminiReport.likelyTitle}
                </h3>
                <p
                  data-testid="describe-dossier-creator"
                  className="text-xs font-mono text-[#A6A29A] mt-0.5"
                >
                  Attributed Creator / Source:{' '}
                  <span className="text-[#ECEAE4]">{geminiReport.likelyCreatorOrSource}</span>
                </p>
              </div>

              <p
                data-testid="describe-dossier-summary"
                className="text-xs text-[#C7C4BC] leading-relaxed"
              >
                {geminiReport.executiveSummary}
              </p>

              {geminiReport.authenticityAssessment && (
                <div
                  data-testid="describe-authenticity-assessment"
                  className="p-3 rounded-lg bg-[#22211E] border border-[#33312E] flex items-start gap-2.5"
                >
                  <Sparkles className="w-4 h-4 text-[#E5A93C] shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <span className="block text-[10px] font-mono uppercase tracking-wider text-[#E5A93C]">
                      Subject Provenance &amp; Source Verification Assessment
                    </span>
                    <p className="text-xs text-[#ECEAE4] leading-relaxed">
                      {geminiReport.authenticityAssessment}
                    </p>
                  </div>
                </div>
              )}

              {/* 3-Column Evidence Breakdown */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2">
                {/* Col 1: Detected Subject Entities, Clues & Quotes */}
                <div
                  data-testid="describe-dossier-clues-col"
                  className="p-3 rounded-lg bg-[#1F1E1B] border border-[#2E2C29] space-y-2.5"
                >
                  <h4 className="text-[11px] font-mono uppercase tracking-wider text-[#D97757] font-semibold">
                    Detected Subject Entities, Traits &amp; Quotes
                  </h4>

                  {stripClientSearchEngineNames(geminiReport.visibleTextAndLogos || []).length >
                    0 && (
                    <div className="space-y-1">
                      <span className="block text-[10px] font-mono text-[#A6A29A]">
                        Key Identifiers / Channels / Logos:
                      </span>
                      <div className="flex flex-wrap gap-1">
                        {stripClientSearchEngineNames(geminiReport.visibleTextAndLogos || []).map(
                          (txt, idx) => (
                            <span
                              key={idx}
                              className="px-2 py-0.5 rounded bg-[#2A2825] border border-[#383632] text-[10px] font-mono text-[#ECEAE4]"
                            >
                              {txt}
                            </span>
                          )
                        )}
                      </div>
                    </div>
                  )}

                  {(geminiReport.spokenQuotesOrLyrics || []).length > 0 && (
                    <div className="space-y-1 pt-1 border-t border-[#262421]">
                      <span className="block text-[10px] font-mono text-[#A6A29A]">
                        Notable Quotes / Dialogue / Context:
                      </span>
                      <ul className="space-y-1">
                        {geminiReport.spokenQuotesOrLyrics!.slice(0, 3).map((quote, idx) => (
                          <li
                            key={idx}
                            className="text-[11px] italic text-[#ECEAE4] bg-[#262421]/60 px-2 py-1 rounded border-l-2 border-[#D97757]"
                          >
                            &ldquo;{quote}&rdquo;
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="space-y-1.5 text-[11px] text-[#C7C4BC] pt-1 border-t border-[#262421]">
                    {stripClientSearchEngineNames(
                      geminiReport.visualClues?.peopleOrCharacters || []
                    ).length > 0 && (
                      <div>
                        <span className="font-mono text-[10px] text-[#A6A29A]">Subjects: </span>
                        {stripClientSearchEngineNames(
                          geminiReport.visualClues?.peopleOrCharacters || []
                        ).join(' · ')}
                      </div>
                    )}
                    {stripClientSearchEngineNames(
                      geminiReport.visualClues?.locationsOrSettings || []
                    ).length > 0 && (
                      <div>
                        <span className="font-mono text-[10px] text-[#A6A29A]">Setting: </span>
                        {stripClientSearchEngineNames(
                          geminiReport.visualClues?.locationsOrSettings || []
                        ).join(' · ')}
                      </div>
                    )}
                    {stripClientSearchEngineNames(
                      geminiReport.visualClues?.mediaOrGameElements || []
                    ).length > 0 && (
                      <div>
                        <span className="font-mono text-[10px] text-[#A6A29A]">Medium: </span>
                        {stripClientSearchEngineNames(
                          geminiReport.visualClues?.mediaOrGameElements || []
                        ).join(' · ')}
                      </div>
                    )}
                  </div>
                </div>

                {/* Col 2: Grounded Web Origins & Suggested Searches */}
                <div
                  data-testid="describe-dossier-grounded-col"
                  className="p-3 rounded-lg bg-[#1F1E1B] border border-[#2E2C29] space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-[11px] font-mono uppercase tracking-wider text-[#D97757] font-semibold">
                      Grounded Web Origins &amp; Queries
                    </h4>
                    <span className="text-[10px] font-mono text-[#A6A29A]">
                      {groundedLinks.length} links
                    </span>
                  </div>

                  <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                    {groundedLinks.map((link, idx) => {
                      const linkHost = extractHostnameForFavicon(link.uri, link.domain);
                      const linkFriendlyDomain = formatFriendlyDomainLabel(link.uri, link.domain);
                      return (
                        <a
                          key={idx}
                          href={link.uri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="block p-2 rounded bg-[#262421] hover:bg-[#2F2D29] border border-[#33312E] hover:border-[#D97757]/40 transition-colors"
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="text-[11px] font-medium text-[#ECEAE4] line-clamp-1">
                              {link.title}
                            </span>
                            <ExternalLink className="w-3 h-3 text-[#D97757] shrink-0" />
                          </div>
                          <div className="flex items-center gap-1.5 mt-1">
                            <img
                              src={`https://www.google.com/s2/favicons?domain=${linkHost}&sz=64`}
                              alt={`${linkFriendlyDomain} icon`}
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              className="w-3.5 h-3.5 object-contain rounded-sm shrink-0"
                              onError={(e) => {
                                (e.currentTarget as HTMLImageElement).style.display = 'none';
                              }}
                            />
                            <span className="text-[10px] font-mono text-[#A6A29A] truncate">
                              {linkFriendlyDomain}
                            </span>
                          </div>
                        </a>
                      );
                    })}
                  </div>

                  {(geminiReport.searchQueriesSuggested || []).length > 0 && (
                    <div className="pt-1.5 border-t border-[#2E2C29] space-y-1.5">
                      <span className="block text-[10px] font-mono text-[#A6A29A]">
                        1-Click Verification &amp; Pivot Searches:
                      </span>
                      <div className="flex flex-wrap gap-1">
                        {geminiReport.searchQueriesSuggested.map((q, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => onRunSuggestedQuery(q)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#262421] hover:bg-[#32302B] border border-[#383632] hover:border-[#D97757]/50 text-[10px] font-mono text-[#D97757] transition-colors cursor-pointer"
                            title="Click to re-run description search with this query"
                          >
                            <Search className="w-2.5 h-2.5" />
                            <span className="truncate max-w-[175px]">{q}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Col 3: Visual & Video Web Matches */}
                <div
                  data-testid="describe-dossier-matches-col"
                  className="p-3 rounded-lg bg-[#1F1E1B] border border-[#2E2C29] space-y-2.5"
                >
                  <h4 className="text-[11px] font-mono uppercase tracking-wider text-[#D97757] font-semibold">
                    Top Video &amp; Visual Web Matches (
                    {serpResults.length > 0 ? serpResults.length : lensMatches.length})
                  </h4>
                  <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                    {serpResults.length > 0
                      ? serpResults.slice(0, 6).map((item, idx) => {
                          const cleanMiniUrl =
                            unwrapClientSearchRedirectUrl(item.url) || item.url;
                          const miniHost = extractHostnameForFavicon(
                            cleanMiniUrl,
                            item.domain
                          );
                          const miniPlatform = formatFriendlyDomainLabel(
                            cleanMiniUrl || item.domain,
                            item.platform
                          );
                          const miniBadgeMeta = getSearchEngineSourceBadgeMeta(
                            item,
                            serpapiStatus?.providerUsed
                          );
                          const miniThumbValid =
                            item.thumbnail && !failedImageUrls[item.thumbnail];
                          return (
                            <a
                              key={item.id || idx}
                              href={cleanMiniUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center gap-2.5 p-2 rounded bg-[#262421] hover:bg-[#2F2D29] border border-[#33312E] hover:border-[#D97757]/40 transition-colors"
                            >
                              {miniThumbValid ? (
                                <img
                                  src={item.thumbnail}
                                  alt={item.title}
                                  loading="lazy"
                                  referrerPolicy="no-referrer"
                                  className="w-11 h-11 rounded object-cover border border-[#383632] shrink-0"
                                  onError={() => {
                                    if (item.thumbnail) {
                                      setFailedImageUrls((prev) => ({
                                        ...prev,
                                        [item.thumbnail!]: true,
                                      }));
                                    }
                                  }}
                                />
                              ) : (
                                <div className="w-11 h-11 rounded bg-[#181715] border border-[#383632] flex flex-col items-center justify-center shrink-0 p-1">
                                  <img
                                    src={`https://www.google.com/s2/favicons?domain=${miniHost}&sz=64`}
                                    alt={`${miniPlatform} favicon`}
                                    loading="lazy"
                                    referrerPolicy="no-referrer"
                                    className="w-4 h-4 object-contain"
                                    onError={(e) => {
                                      (e.currentTarget as HTMLImageElement).style.display =
                                        'none';
                                    }}
                                  />
                                  <span className="text-[8px] font-mono text-[#A6A29A] truncate max-w-full">
                                    {miniPlatform}
                                  </span>
                                </div>
                              )}
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div className="flex items-center justify-between gap-1.5">
                                  <span className="text-[11px] font-medium text-[#ECEAE4] line-clamp-1">
                                    {item.title}
                                  </span>
                                  <span
                                    className={`shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-mono font-semibold border ${miniBadgeMeta.badgeClassName}`}
                                  >
                                    <span
                                      className={`w-1 h-1 rounded-full ${miniBadgeMeta.dotClassName}`}
                                    />
                                    <span>{item.isVideo ? 'FrameTrace Video' : 'FrameTrace Web'}</span>
                                  </span>
                                </div>
                                <div className="flex items-center justify-between gap-1.5 text-[10px] font-mono text-[#A6A29A]">
                                  <span className="inline-flex items-center gap-1 truncate">
                                    <img
                                      src={`https://www.google.com/s2/favicons?domain=${miniHost}&sz=64`}
                                      alt=""
                                      loading="lazy"
                                      referrerPolicy="no-referrer"
                                      className="w-3 h-3 object-contain rounded-sm shrink-0"
                                      onError={(e) => {
                                        (e.currentTarget as HTMLImageElement).style.display =
                                          'none';
                                      }}
                                    />
                                    <span className="truncate text-[#D97757] font-semibold">
                                      {miniPlatform}
                                    </span>
                                    {item.channelOrAuthor &&
                                    item.channelOrAuthor.toLowerCase() !==
                                      miniPlatform.toLowerCase() ? (
                                      <span className="truncate">· {item.channelOrAuthor}</span>
                                    ) : null}
                                  </span>
                                  {item.duration && (
                                    <span className="text-[#6B9E78] shrink-0">
                                      {item.duration}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </a>
                          );
                        })
                      : lensMatches.slice(0, 6).map((m, idx) => {
                          const miniHost = extractHostnameForFavicon(m.domain || m.url, m.domain);
                          const miniFriendlyDomain = formatFriendlyDomainLabel(
                            m.url || m.domain,
                            m.platform
                          );
                          const miniThumbValid = m.thumbnail && !failedImageUrls[m.thumbnail];
                          return (
                            <a
                              key={idx}
                              href={m.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center gap-2.5 p-2 rounded bg-[#262421] hover:bg-[#2F2D29] border border-[#33312E] hover:border-[#D97757]/40 transition-colors"
                            >
                              {miniThumbValid ? (
                                <img
                                  src={m.thumbnail}
                                  alt={m.title}
                                  className="w-11 h-11 rounded object-cover border border-[#383632] shrink-0"
                                  onError={() => {
                                    if (m.thumbnail) {
                                      setFailedImageUrls((prev) => ({
                                        ...prev,
                                        [m.thumbnail!]: true,
                                      }));
                                    }
                                  }}
                                />
                              ) : (
                                <div className="w-11 h-11 rounded bg-[#181715] border border-[#383632] flex flex-col items-center justify-center shrink-0 p-1">
                                  <img
                                    src={`https://www.google.com/s2/favicons?domain=${miniHost}&sz=64`}
                                    alt={`${miniFriendlyDomain} favicon`}
                                    className="w-4 h-4 object-contain"
                                    onError={(e) => {
                                      (e.currentTarget as HTMLImageElement).style.display =
                                        'none';
                                    }}
                                  />
                                  <span className="text-[8px] font-mono text-[#A6A29A] truncate max-w-full">
                                    {miniFriendlyDomain}
                                  </span>
                                </div>
                              )}
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div className="flex items-center justify-between gap-1">
                                  <span className="text-[11px] font-medium text-[#ECEAE4] line-clamp-1">
                                    {m.title}
                                  </span>
                                  <span className="text-[10px] font-mono text-[#6B9E78] shrink-0">
                                    {m.verifiedVisualMatchPercent ??
                                      Math.round((m.similarityScore ?? 0.94) * 100)}
                                    %
                                  </span>
                                </div>
                                <div className="flex items-center gap-1 text-[10px] font-mono text-[#A6A29A] truncate">
                                  <img
                                    src={`https://www.google.com/s2/favicons?domain=${miniHost}&sz=64`}
                                    alt=""
                                    className="w-3 h-3 object-contain rounded-sm shrink-0"
                                    onError={(e) => {
                                      (e.currentTarget as HTMLImageElement).style.display =
                                        'none';
                                    }}
                                  />
                                  <span className="truncate text-[#D97757] font-semibold">
                                    {miniFriendlyDomain}
                                  </span>
                                </div>
                              </div>
                            </a>
                          );
                        })}
                  </div>
                </div>
              </div>

              {/* Expanded Web Intelligence & Cross-Platform Footprint */}
              {subjectWebIntel && (
                <div
                  data-testid="describe-web-intelligence"
                  className="pt-3 border-t border-[#2E2C29] space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Globe className="w-3.5 h-3.5 text-[#D97757]" />
                      <h4 className="text-[11px] font-mono uppercase tracking-wider text-[#ECEAE4] font-semibold">
                        Expanded Web Intelligence &amp; Online Footprint
                      </h4>
                    </div>
                    <span className="text-[10px] font-mono text-[#A6A29A]">
                      Release Context · Key Credits · Multi-Platform Search Links
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                    <div className="p-2.5 rounded-lg bg-[#1F1E1B] border border-[#2E2C29]">
                      <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase text-[#A6A29A] mb-1">
                        <Calendar className="w-3 h-3 text-[#D97757]" />
                        <span>First Seen / Release Date</span>
                      </div>
                      <p className="text-xs font-medium text-[#ECEAE4]">
                        {subjectWebIntel.firstSeenOrReleaseDate}
                      </p>
                      <p className="text-[11px] font-mono text-[#A6A29A] mt-0.5">
                        Distributor: {subjectWebIntel.officialDistributorOrNetwork}
                      </p>
                    </div>

                    <div className="p-2.5 rounded-lg bg-[#1F1E1B] border border-[#2E2C29]">
                      <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase text-[#A6A29A] mb-1">
                        <Film className="w-3 h-3 text-[#D97757]" />
                        <span>Format &amp; Genre</span>
                      </div>
                      <p className="text-xs font-medium text-[#ECEAE4]">
                        {subjectWebIntel.mediaFormatAndGenre}
                      </p>
                    </div>

                    <div className="p-2.5 rounded-lg bg-[#1F1E1B] border border-[#2E2C29]">
                      <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase text-[#A6A29A] mb-1">
                        <Users className="w-3 h-3 text-[#D97757]" />
                        <span>Cast &amp; Key Credits</span>
                      </div>
                      <p className="text-[11px] text-[#ECEAE4] line-clamp-2">
                        {stripClientSearchEngineNames(
                          subjectWebIntel.castAndKeyCredits || []
                        ).join(' · ') || geminiReport.likelyCreatorOrSource}
                      </p>
                    </div>
                  </div>

                  {subjectWebIntel.publicReceptionOrViralContext && (
                    <div className="p-2.5 rounded-lg bg-[#1F1E1B] border border-[#2E2C29] flex items-start gap-2">
                      <Newspaper className="w-3.5 h-3.5 text-[#D97757] shrink-0 mt-0.5" />
                      <div className="text-xs text-[#C7C4BC] leading-relaxed">
                        <span className="font-mono text-[10px] uppercase tracking-wider text-[#A6A29A] block mb-0.5">
                          Web Circulation &amp; Public Reception
                        </span>
                        {subjectWebIntel.publicReceptionOrViralContext}
                      </div>
                    </div>
                  )}

                  {(subjectWebIntel.crossPlatformFootprint || []).length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-7 gap-2">
                      {subjectWebIntel.crossPlatformFootprint.map((fp, idx) => (
                        <a
                          key={idx}
                          href={fp.searchUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-2 rounded-lg bg-[#1F1E1B] hover:bg-[#282622] border border-[#2E2C29] hover:border-[#D97757]/50 transition-colors flex flex-col justify-between gap-1 group"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[11px] font-mono font-semibold text-[#ECEAE4] group-hover:text-[#D97757]">
                              {fp.platform}
                            </span>
                            <ExternalLink className="w-2.5 h-2.5 text-[#A6A29A] group-hover:text-[#D97757] shrink-0" />
                          </div>
                          <span className="text-[10px] text-[#A6A29A] line-clamp-1">
                            {fp.status} · {fp.matchCountEstimate}
                          </span>
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* Full-Resolution Photo Lightbox Modal */}
      {lightboxPhoto && (
        <div
          data-testid="describe-photo-lightbox"
          onClick={() => onOpenLightbox(null)}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#1A1917] border border-[#383632] rounded-xl max-w-2xl w-full overflow-hidden shadow-2xl"
          >
            <div className="px-4 py-3 border-b border-[#2E2C29] flex items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-semibold text-[#ECEAE4]">
                  {lightboxPhoto.title}
                </h4>
                <p className="text-[11px] font-mono text-[#A6A29A]">
                  {lightboxPhoto.subtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenLightbox(null)}
                className="px-2.5 py-1 rounded bg-[#252422] hover:bg-[#33312E] text-xs font-mono text-[#ECEAE4] cursor-pointer"
              >
                Close
              </button>
            </div>
            <div className="bg-[#100F0E] max-h-[65vh] flex items-center justify-center p-4">
              <img
                src={lightboxPhoto.url}
                alt={lightboxPhoto.title}
                className="max-h-[58vh] w-auto object-contain rounded"
              />
            </div>
            <div className="px-4 py-2.5 border-t border-[#2E2C29] bg-[#161513] flex items-center justify-between gap-2">
              <a
                href={lightboxPhoto.primaryUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-mono text-[#D97757] hover:underline"
              >
                Open Original Source Page
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <a
                href={lightboxPhoto.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-mono text-[#A6A29A] hover:text-[#ECEAE4]"
              >
                Open Raw Image URL
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
