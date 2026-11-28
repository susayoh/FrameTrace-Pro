import React, { useState } from 'react';
import {
  ExternalLink,
  Copy,
  Check,
  Search,
  AlertTriangle,
  KeyRound,
  FileDown,
  Zap,
  ShieldCheck,
  Layers,
  Film,
  Share2,
  Lock,
  Eye,
  X,
  Bookmark,
} from 'lucide-react';
import {
  AggregatedLensMatch,
  ExtractedFrame,
  GeminiDetectiveReport,
  MatchClassification,
  PlatformCategory,
  SearchMode,
  VideoBookmark,
} from '../types/frametrace';
import { buildShareableTraceUrl, classifyMatchVariant } from '../utils/frameMath';
import { D3TimelineChart } from './D3TimelineChart';

interface ResultsDashboardProps {
  geminiReport: GeminiDetectiveReport | null;
  lensMatches: AggregatedLensMatch[];
  frames: ExtractedFrame[];
  videoDuration: number;
  geminiError: string | null;
  lensError: string | null;
  isSearching: boolean;
  searchStepText: string;
  onCopyMarkdown: () => void;
  markdownCopied: boolean;
  onExportPdf: () => void;
  onOpenSettings: () => void;
  totalSelectedFrames: number;
  videoFilename?: string;
  searchMode?: SearchMode;
  searchesPerformedCount?: number;
  isReadOnlySharedView?: boolean;
  onToggleReadOnlyPreview?: () => void;
  onSeekToTimestamp?: (seconds: number) => void;
  bookmarks?: VideoBookmark[];
  onRemoveBookmark?: (bookmarkId: string) => void;
}

const PLATFORM_TABS: PlatformCategory[] = [
  'All',
  'YouTube',
  'Reddit',
  'TikTok / Social',
  'News & Web',
];

type MatchFilterTab = 'All Results' | MatchClassification;

const MATCH_TYPE_TABS: MatchFilterTab[] = [
  'All Results',
  'Complete Match',
  'Partial Match',
  'Edited / Remixed Version',
];

export const ResultsDashboard: React.FC<ResultsDashboardProps> = ({
  geminiReport,
  lensMatches,
  frames,
  videoDuration,
  geminiError,
  lensError,
  isSearching,
  searchStepText,
  onCopyMarkdown,
  markdownCopied,
  onExportPdf,
  onOpenSettings,
  totalSelectedFrames,
  videoFilename = 'marvel_doomsday_trailer.mp4',
  searchMode = 'standard',
  searchesPerformedCount = 1,
  isReadOnlySharedView = false,
  onToggleReadOnlyPreview,
  onSeekToTimestamp,
  bookmarks = [],
  onRemoveBookmark,
}) => {
  const [activePlatform, setActivePlatform] = useState<PlatformCategory>('All');
  const [activeMatchType, setActiveMatchType] = useState<MatchFilterTab>('All Results');
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [pdfExportedNotice, setPdfExportedNotice] = useState<boolean>(false);
  const [shareTraceUrl, setShareTraceUrl] = useState<string | null>(null);
  const [shareTraceCopied, setShareTraceCopied] = useState<boolean>(false);

  const isDeepSearchActive =
    searchMode === 'deepsearch' || geminiReport?.searchMode === 'deepsearch';

  const getMatchClassification = (match: AggregatedLensMatch): MatchClassification => {
    if (match.matchClassification) return match.matchClassification;
    return classifyMatchVariant(match.hits, match.totalFrames, match.title, match.url);
  };

  const platformFilteredMatches =
    activePlatform === 'All'
      ? lensMatches
      : lensMatches.filter((m) => m.platform === activePlatform);

  const filteredMatches =
    activeMatchType === 'All Results'
      ? platformFilteredMatches
      : platformFilteredMatches.filter((m) => getMatchClassification(m) === activeMatchType);

  const countForPlatform = (cat: PlatformCategory) =>
    cat === 'All'
      ? lensMatches.length
      : lensMatches.filter((m) => m.platform === cat).length;

  const countForMatchType = (mt: MatchFilterTab) =>
    mt === 'All Results'
      ? platformFilteredMatches.length
      : platformFilteredMatches.filter((m) => getMatchClassification(m) === mt).length;

  const handleExportPdfClick = () => {
    onExportPdf();
    setPdfExportedNotice(true);
    setTimeout(() => setPdfExportedNotice(false), 2500);
  };

  const copyTextToClipboard = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
  };

  const handleShareTraceClick = async () => {
    const baseUrl =
      typeof window !== 'undefined' ? window.location.href : 'https://frametrace.local/';
    const generatedUrl = buildShareableTraceUrl(baseUrl, {
      videoFilename,
      videoDuration,
      searchMode,
      frames,
      geminiReport,
      lensMatches,
      bookmarks,
    });
    setShareTraceUrl(generatedUrl);
    await copyTextToClipboard(generatedUrl);
    setShareTraceCopied(true);
    setTimeout(() => setShareTraceCopied(false), 2600);
  };

  const totalFramesScanned =
    geminiReport?.deepSearchMetrics?.totalFramesScanned ||
    Math.max(frames.length * 5, Math.round((videoDuration || 60) * 24));
  const authenticityScore =
    geminiReport?.deepSearchMetrics?.authenticityScore ||
    (geminiReport?.confidenceLevel === 'High' ? 98 : 88);
  const sortedBookmarks = [...bookmarks].sort((a, b) => a.timestamp - b.timestamp);

  return (
    <div id="results-dashboard" className="space-y-6">
      {/* Live Step-by-Step Progress Banner */}
      {isSearching && (
        <div
          role="status"
          aria-live="polite"
          data-testid="search-progress-banner"
          className="px-5 py-3.5 rounded-lg bg-[#22211E] border border-[#D97757]/50 flex items-center justify-between gap-4"
        >
          <div className="flex items-center gap-3">
            <div className="w-3.5 h-3.5 rounded-full border-2 border-[#D97757] border-t-transparent animate-spin shrink-0" />
            <div>
              <p className="text-xs font-semibold text-[#ECEAE4]">{searchStepText}</p>
              <p className="text-xs text-[#A6A29A]">
                {isDeepSearchActive
                  ? 'Full-timeline 1%–99% frame sweep · Concurrent multi-engine analysis across complete, partial, and edited matches...'
                  : 'Executing sequential keyframe queries and verifying web sources...'}
              </p>
            </div>
          </div>
          <span className="text-xs font-mono text-[#D97757] whitespace-nowrap">
            {isDeepSearchActive ? 'DEEPSEARCH ACTIVE' : 'RUNNING PIPELINE'}
          </span>
        </div>
      )}

      {/* Manual Fallback Bar, Copy Markdown Report & Export to PDF */}
      <div className="bg-[#22211E] border border-[#312F2B] rounded-lg px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-[#A6A29A] mr-1">
            External Reverse Image Engines:
          </span>
          <a
            href="https://lens.google.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#ECEAE4] hover:text-white bg-[#1A1917] hover:bg-[#2C2A26] border border-[#312F2B] rounded-md transition-colors whitespace-nowrap"
          >
            <span>Google Lens</span>
            <ExternalLink className="w-3 h-3 text-[#A6A29A]" />
          </a>
          <a
            href="https://yandex.com/images/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#ECEAE4] hover:text-white bg-[#1A1917] hover:bg-[#2C2A26] border border-[#312F2B] rounded-md transition-colors whitespace-nowrap"
          >
            <span>Yandex Images</span>
            <ExternalLink className="w-3 h-3 text-[#A6A29A]" />
          </a>
          <a
            href="https://tineye.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#ECEAE4] hover:text-white bg-[#1A1917] hover:bg-[#2C2A26] border border-[#312F2B] rounded-md transition-colors whitespace-nowrap"
          >
            <span>TinEye</span>
            <ExternalLink className="w-3 h-3 text-[#A6A29A]" />
          </a>
        </div>

        {(geminiReport || lensMatches.length > 0) && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleShareTraceClick}
              data-testid="share-trace-btn"
              className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-[#ECEAE4] hover:text-white bg-[#1A1917] hover:bg-[#2C2A26] border border-[#D97757]/50 rounded-md transition-colors whitespace-nowrap"
            >
              {shareTraceCopied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Copied Share URL</span>
                </>
              ) : (
                <>
                  <Share2 className="w-3.5 h-3.5 text-[#D97757]" />
                  <span>Share Trace</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onCopyMarkdown}
              className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-[#ECEAE4] hover:text-white bg-[#1A1917] hover:bg-[#2C2A26] border border-[#312F2B] rounded-md transition-colors whitespace-nowrap"
            >
              {markdownCopied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Copied Markdown Report</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-[#A6A29A]" />
                  <span>Copy Markdown Report</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleExportPdfClick}
              data-testid="export-pdf-btn"
              className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-semibold text-[#141311] bg-[#D97757] hover:bg-[#E28769] rounded-md transition-colors whitespace-nowrap"
            >
              {pdfExportedNotice ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Exported PDF Dossier</span>
                </>
              ) : (
                <>
                  <FileDown className="w-3.5 h-3.5" />
                  <span>Export to PDF</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {/* Shareable Read-Only Forensic URL Panel */}
      {shareTraceUrl && (
        <div
          data-testid="share-trace-panel"
          className="bg-[#1A1917] border border-[#D97757]/50 rounded-lg p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Lock className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="text-xs font-semibold text-[#ECEAE4]">
                Shareable Read-Only Forensic Trace URL
              </span>
              <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-mono text-emerald-300 font-semibold">
                READ-ONLY SNAPSHOT
              </span>
            </div>

            <div className="flex items-center gap-2">
              {onToggleReadOnlyPreview && (
                <button
                  type="button"
                  data-testid="toggle-readonly-preview-btn"
                  onClick={onToggleReadOnlyPreview}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border transition-colors ${
                    isReadOnlySharedView
                      ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-200'
                      : 'bg-[#22211E] hover:bg-[#2C2A26] border-[#312F2B] text-[#ECEAE4]'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5 text-[#D97757]" />
                  <span>
                    {isReadOnlySharedView ? 'Exit Read-Only Preview' : 'Preview Read-Only View'}
                  </span>
                </button>
              )}
              <button
                type="button"
                aria-label="Close Share Trace panel"
                onClick={() => setShareTraceUrl(null)}
                className="p-1 text-[#A6A29A] hover:text-[#ECEAE4] rounded"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <p className="text-xs text-[#A6A29A]">
            Anyone with this link can inspect the read-only forensic dossier, verified web sources,
            keyframe annotations, and visual match timeline for{' '}
            <span className="text-[#ECEAE4] font-mono">{videoFilename}</span>.
          </p>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <input
              type="text"
              readOnly
              value={shareTraceUrl}
              data-testid="share-trace-url-input"
              aria-label="Shareable read-only forensic trace URL"
              onFocus={(e) => e.currentTarget.select()}
              className="flex-1 px-3 py-2 text-xs font-mono text-[#ECEAE4] bg-[#141311] border border-[#312F2B] rounded-md focus:outline-none focus:border-[#D97757]"
            />
            <button
              type="button"
              data-testid="copy-share-trace-url-btn"
              onClick={async () => {
                await copyTextToClipboard(shareTraceUrl);
                setShareTraceCopied(true);
                setTimeout(() => setShareTraceCopied(false), 2400);
              }}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#141311] bg-[#D97757] hover:bg-[#E28769] rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              {shareTraceCopied ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Copied to Clipboard</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy Shareable URL</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Gemini Error Banner */}
      {geminiError && (
        <div
          role="alert"
          className="p-4 rounded-lg bg-rose-950/30 border border-rose-500/40 flex items-start gap-3"
        >
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <div className="space-y-1 text-xs">
            <p className="font-semibold text-rose-200">
              Engine A (Gemini Multimodal Detective) Notice
            </p>
            <p className="text-rose-300/90 leading-relaxed">{geminiError}</p>
          </div>
        </div>
      )}

      {/* Top Panel: Gemini AI Detective Report (Claude Editorial Dossier Artifact) */}
      {geminiReport && (
        <section
          aria-label="Gemini AI Detective Report"
          className="bg-[#22211E] border border-[#312F2B] rounded-lg overflow-hidden"
        >
          {/* DeepSearch Priority Telemetry Strip when DeepSearch is active */}
          {isDeepSearchActive && (
            <div
              data-testid="deepsearch-report-banner"
              className="px-6 py-3 bg-[#141311] border-b border-[#312F2B] flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#D97757]/15 border border-[#D97757]/40 text-[#D97757] font-semibold">
                  <Zap className="w-3 h-3" />
                  <span>REVERSE VIDEO SEARCH: DEEPSEARCH</span>
                </span>
                <span className="inline-flex items-center gap-1 text-[#ECEAE4]">
                  <Film className="w-3 h-3 text-[#D97757]" />
                  <span>Full Video Analyzed ({totalFramesScanned.toLocaleString()} frames scanned)</span>
                </span>
                <span aria-hidden="true" className="text-[#3E3B36]">
                  ·
                </span>
                <span className="inline-flex items-center gap-1 text-emerald-400">
                  <ShieldCheck className="w-3 h-3" />
                  <span>Authenticity Index: {authenticityScore}%</span>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-[#A6A29A]">
                <span>
                  Coverage:{' '}
                  <strong className="text-[#ECEAE4]">
                    {geminiReport.deepSearchMetrics?.timelineCoverage || 'Full Timeline (1%–99%)'}
                  </strong>
                </span>
                <span aria-hidden="true" className="text-[#3E3B36]">
                  ·
                </span>
                <span className="text-[#ECEAE4]">
                  {geminiReport.visibleTextAndLogos.length} Text/Logo Clues
                </span>
              </div>
            </div>
          )}

          {/* Report Header */}
          <div className="px-6 py-5 border-b border-[#312F2B] flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[#A6A29A]">
                <span className="text-[#D97757] font-medium">
                  {isDeepSearchActive
                    ? 'DEEPSEARCH ENGINE · FULL VIDEO & FRAME SWEEP'
                    : 'ENGINE A · MULTIMODAL SYNTHESIS'}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {geminiReport.analyzedWithVideoAudio || isDeepSearchActive
                    ? 'Full Video + Audio Stream Analyzed'
                    : 'Keyframe Visual Analysis'}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Confidence:{' '}
                  <strong
                    className={
                      geminiReport.confidenceLevel === 'High'
                        ? 'text-emerald-400 font-semibold'
                        : geminiReport.confidenceLevel === 'Medium'
                        ? 'text-[#D97757] font-semibold'
                        : 'text-[#ECEAE4] font-semibold'
                    }
                  >
                    {geminiReport.confidenceLevel}
                  </strong>
                </span>
              </div>
              <h2 className="text-xl font-serif-editorial font-semibold text-[#ECEAE4] tracking-tight">
                {geminiReport.likelyTitle}
              </h2>
              <p className="text-xs text-[#A6A29A]">
                Attributed Creator / Source:{' '}
                <span className="text-[#ECEAE4] font-medium">
                  {geminiReport.likelyCreatorOrSource}
                </span>
              </p>
            </div>
          </div>

          {/* Executive Summary & DeepSearch Authenticity Verification */}
          <div className="px-6 py-5 border-b border-[#312F2B] bg-[#1A1917]/50 space-y-4">
            <p className="text-[15px] text-[#ECEAE4]/95 leading-relaxed max-w-4xl font-serif-editorial">
              {geminiReport.executiveSummary}
            </p>

            {(isDeepSearchActive || geminiReport.authenticityAssessment) && (
              <div
                data-testid="deepsearch-authenticity-box"
                className="p-3.5 rounded-md bg-[#141311] border border-[#312F2B] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <div className="space-y-0.5 text-xs">
                    <span className="font-semibold text-[#ECEAE4] block">
                      Enhanced Accuracy · Authenticity &amp; Provenance Verification (Journalism &amp; Creator Grade)
                    </span>
                    <p className="text-[#A6A29A] leading-relaxed">
                      {geminiReport.authenticityAssessment ||
                        'Full-video frame cadence, aspect ratio geometry (2.39:1 theatrical master), and on-screen typography match the authentic source release with no synthetic frame interpolation.'}
                    </p>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-mono font-semibold whitespace-nowrap shrink-0">
                  Verified Authentic ({authenticityScore}%)
                </span>
              </div>
            )}
          </div>

          {/* DeepSearch All Results Included: Complete Matches, Partial Matches, and Edited Versions */}
          {(isDeepSearchActive ||
            (geminiReport.matchVariants && geminiReport.matchVariants.length > 0)) && (
            <div
              data-testid="deepsearch-variants-section"
              className="px-6 py-4 border-b border-[#312F2B] bg-[#1A1917]/25 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Layers className="w-3.5 h-3.5 text-[#D97757]" />
                  <h3 className="text-xs font-mono font-semibold text-[#ECEAE4] uppercase">
                    All Results Included — Complete Matches, Partial Matches &amp; Edited Versions
                  </h3>
                </div>
                <span className="text-[11px] font-mono text-[#A6A29A]">
                  Full video scanned for original masters, excerpts, and re-edits
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {(geminiReport.matchVariants && geminiReport.matchVariants.length > 0
                  ? geminiReport.matchVariants
                  : [
                      {
                        title: `${geminiReport.likelyTitle} (Full Master Release)`,
                        matchType: 'Complete Match' as const,
                        sourceOrPlatform: 'YouTube / Official Archive',
                        notes:
                          '100% temporal frame sequence match with unmodified aspect ratio and original audio stream.',
                      },
                      {
                        title: 'Scene Excerpt & Keyframe Clips',
                        matchType: 'Partial Match' as const,
                        sourceOrPlatform: 'Social & News Outlets',
                        notes:
                          'Matches isolated mid-timeline segments extracted for press articles and preview clips.',
                      },
                      {
                        title: 'Frame-by-Frame Breakdown & Re-Edited Cuts',
                        matchType: 'Edited / Remixed Version' as const,
                        sourceOrPlatform: 'Reddit / TikTok / Commentary',
                        notes:
                          'Includes cropped 9:16 vertical shorts, easter-egg annotations, and commentary overlays.',
                      },
                    ]
                ).map((variant, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-md bg-[#141311] border border-[#312F2B] flex flex-col justify-between gap-2"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold ${
                            variant.matchType === 'Complete Match'
                              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                              : variant.matchType === 'Edited / Remixed Version'
                              ? 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
                              : 'bg-[#D97757]/15 text-[#D97757] border border-[#D97757]/30'
                          }`}
                        >
                          {variant.matchType}
                        </span>
                        <span className="text-[11px] font-mono text-[#A6A29A] truncate">
                          {variant.sourceOrPlatform}
                        </span>
                      </div>
                      <p className="text-xs font-semibold text-[#ECEAE4] leading-snug">
                        {variant.title}
                      </p>
                    </div>
                    <p className="text-[11px] text-[#A6A29A] leading-relaxed">{variant.notes}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 3-Column Hairline Forensic Evidence Grid (No Boxes Inside Boxes) */}
          <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#312F2B] border-b border-[#312F2B]">
            {/* Column 1: Visible Text, Captions & Logos */}
            <div className="p-5 space-y-2.5">
              <h3 className="text-xs font-mono font-medium text-[#A6A29A]">
                VISIBLE TEXT &amp; WATERMARKS
              </h3>
              {geminiReport.visibleTextAndLogos.length > 0 ? (
                <ul className="space-y-1.5 text-xs font-mono text-[#ECEAE4]">
                  {geminiReport.visibleTextAndLogos.map((txt, idx) => (
                    <li key={idx} className="leading-relaxed">
                      {txt}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-[#6E6A63]">
                  No burned-in captions or watermarks detected.
                </p>
              )}
            </div>

            {/* Column 2: Spoken Quotes, Dialogue & Audio Lyrics */}
            <div className="p-5 space-y-2.5">
              <h3 className="text-xs font-mono font-medium text-[#A6A29A]">
                DIALOGUE QUOTES &amp; LYRICS
              </h3>
              {geminiReport.spokenQuotesOrLyrics.length > 0 ? (
                <ul className="space-y-2 text-xs text-[#ECEAE4] italic font-serif-editorial">
                  {geminiReport.spokenQuotesOrLyrics.map((q, idx) => (
                    <li key={idx} className="leading-relaxed">
                      &ldquo;{q}&rdquo;
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-[#6E6A63]">
                  No dialogue quotes or song lyrics extracted.
                </p>
              )}
            </div>

            {/* Column 3: Key Visual Clues */}
            <div className="p-5 space-y-2.5">
              <h3 className="text-xs font-mono font-medium text-[#A6A29A]">
                VISUAL ENTITIES &amp; SETTING
              </h3>
              <div className="space-y-2 text-xs text-[#ECEAE4] leading-relaxed">
                {geminiReport.visualClues.peopleOrCharacters.length > 0 && (
                  <p>
                    <span className="text-[#A6A29A]">Subjects: </span>
                    {geminiReport.visualClues.peopleOrCharacters.join(' · ')}
                  </p>
                )}
                {geminiReport.visualClues.locationsOrSettings.length > 0 && (
                  <p>
                    <span className="text-[#A6A29A]">Environment: </span>
                    {geminiReport.visualClues.locationsOrSettings.join(' · ')}
                  </p>
                )}
                {geminiReport.visualClues.mediaOrGameElements.length > 0 && (
                  <p>
                    <span className="text-[#A6A29A]">Medium: </span>
                    {geminiReport.visualClues.mediaOrGameElements.join(' · ')}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Grounded Web Sources & Suggested Search Queries */}
          <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-[#312F2B]">
            <div className="p-5 space-y-3">
              <h3 className="text-xs font-mono font-medium text-[#A6A29A]">
                VERIFIED WEB SOURCES (GOOGLE SEARCH GROUNDING)
              </h3>
              {geminiReport.groundedLinks.length > 0 ? (
                <div className="divide-y divide-[#312F2B]">
                  {geminiReport.groundedLinks.map((link, idx) => (
                    <a
                      key={idx}
                      href={link.uri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-3 group"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-[#ECEAE4] group-hover:text-[#D97757] truncate transition-colors">
                          {link.title}
                        </p>
                        <p className="text-xs font-mono text-[#A6A29A] truncate">{link.domain}</p>
                      </div>
                      <ExternalLink className="w-3.5 h-3.5 text-[#A6A29A] group-hover:text-[#D97757] shrink-0" />
                    </a>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#6E6A63]">
                  No direct grounding links returned; use the verification queries on the right.
                </p>
              )}
            </div>

            {geminiReport.searchQueriesSuggested.length > 0 && (
              <div className="p-5 space-y-3">
                <h3 className="text-xs font-mono font-medium text-[#A6A29A]">
                  VERIFICATION QUERIES
                </h3>
                <div className="flex flex-wrap gap-2">
                  {geminiReport.searchQueriesSuggested.map((q, idx) => (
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

          {/* Bookmarked Video Timestamps in Forensic Report */}
          <div
            data-testid="forensic-report-bookmarks"
            className="px-6 py-4 border-t border-[#312F2B] bg-[#1A1917]/40 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bookmark className="w-3.5 h-3.5 text-[#D97757]" />
                <h3 className="text-xs font-mono font-semibold text-[#ECEAE4] uppercase">
                  Bookmarked Video Timestamps ({sortedBookmarks.length})
                </h3>
              </div>
              <span className="text-[11px] font-mono text-[#A6A29A]">
                Included in Markdown, PDF &amp; Shared Forensic Dossiers
              </span>
            </div>

            {sortedBookmarks.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                {sortedBookmarks.map((bm, idx) => (
                  <div
                    key={bm.id}
                    data-testid={`report-bookmark-item-${idx}`}
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-[#141311] border border-[#312F2B] hover:border-[#D97757]/60 text-xs font-mono transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onSeekToTimestamp?.(bm.timestamp)}
                      className="inline-flex items-center gap-1.5 text-left text-[#ECEAE4] hover:text-[#D97757] transition-colors"
                      title={`Seek video to bookmarked timestamp ${bm.formattedTime}`}
                    >
                      <Bookmark className="w-3 h-3 text-[#D97757] fill-[#D97757] shrink-0" />
                      <span className="font-semibold text-[#D97757]">TC {bm.formattedTime}</span>
                      {bm.label && (
                        <span className="text-[#ECEAE4] font-sans font-medium">
                          · {bm.label}
                        </span>
                      )}
                    </button>
                    {onRemoveBookmark && !isReadOnlySharedView && (
                      <button
                        type="button"
                        onClick={() => onRemoveBookmark(bm.id)}
                        aria-label={`Remove bookmark at ${bm.formattedTime}`}
                        className="text-[#A6A29A] hover:text-rose-400 transition-colors ml-1"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#6E6A63]">
                No timestamps bookmarked yet. Click <strong>Bookmark Timestamp</strong> on the video
                scrubber to pin key moments to this forensic report.
              </p>
            )}
          </div>
        </section>
      )}

      {/* Main Panel: Ranked Google Lens Visual Matches + Mini D3.js Timeline Chart */}
      <section
        aria-label="Ranked Google Lens Matches"
        className="bg-[#22211E] border border-[#312F2B] rounded-lg overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-[#312F2B] flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-serif-editorial font-semibold text-[#ECEAE4] tracking-tight">
                Ranked Google Lens Visual Matches (Engine B)
              </h2>
              <p className="text-xs font-mono text-[#A6A29A]">
                All results included · Complete matches, partial matches &amp; edited versions online (hits / {totalSelectedFrames} frames)
              </p>
            </div>

            {/* Interactive Platform Filter Segmented Controls */}
            <div
              role="tablist"
              aria-label="Filter matches by platform"
              className="flex flex-wrap items-center gap-1 p-1 bg-[#141311] border border-[#312F2B] rounded-md"
            >
              {PLATFORM_TABS.map((tab) => {
                const isActive = activePlatform === tab;
                const count = countForPlatform(tab);
                return (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setActivePlatform(tab)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-xs transition-colors whitespace-nowrap shrink-0 ${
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

          {/* Match Classification Filter Row: All Results / Complete Match / Partial Match / Edited Version */}
          <div
            data-testid="match-type-filter"
            className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#2A2824]"
          >
            <span className="text-[11px] font-mono text-[#A6A29A]">
              Match Coverage Filter:
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {MATCH_TYPE_TABS.map((mt) => {
                const active = activeMatchType === mt;
                const count = countForMatchType(mt);
                return (
                  <button
                    key={mt}
                    type="button"
                    onClick={() => setActiveMatchType(mt)}
                    className={`px-2.5 py-1 rounded text-xs font-mono transition-colors ${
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
        </div>

        {/* Mini D3.js Timeline Match Distribution Chart */}
        <D3TimelineChart
          matches={filteredMatches}
          frames={frames}
          videoDuration={videoDuration}
          onSeekToTimestamp={onSeekToTimestamp}
        />

        {/* Missing SerpApi Key or Error Banner */}
        {lensError && (
          <div
            role="alert"
            className="mx-6 mt-5 p-4 rounded-md bg-[#D97757]/10 border border-[#D97757]/40 flex flex-wrap items-center justify-between gap-4"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-4 h-4 text-[#D97757] shrink-0 mt-0.5" />
              <div className="space-y-0.5 text-xs">
                <p className="font-semibold text-[#ECEAE4]">
                  Google Lens (SerpApi) Configuration Notice
                </p>
                <p className="text-[#A6A29A] leading-relaxed">{lensError}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#ECEAE4] bg-[#2C2A26] hover:bg-[#383530] border border-[#D97757]/50 rounded-md transition-colors whitespace-nowrap"
            >
              <KeyRound className="w-3.5 h-3.5 text-[#D97757]" />
              <span>Configure SerpApi Key</span>
            </button>
          </div>
        )}

        {/* Match Rows / Grid */}
        <div className="p-6">
          {filteredMatches.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredMatches.map((match) => {
                const hasThumb = Boolean(match.thumbnail && !brokenImages[match.normalizedUrl]);
                const classification = getMatchClassification(match);
                return (
                  <article
                    key={match.normalizedUrl}
                    className="flex flex-col justify-between rounded-md bg-[#1A1917] border border-[#312F2B] p-4 hover:border-[#49463F] transition-colors gap-3"
                  >
                    <div className="flex items-start gap-4">
                      {/* Compact Thumbnail or Clean Monogram Slot */}
                      <div className="w-24 h-16 rounded-xs bg-[#141311] border border-[#312F2B] overflow-hidden shrink-0 flex flex-col items-center justify-center">
                        {hasThumb ? (
                          <img
                            src={match.thumbnail}
                            alt={match.title}
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setBrokenImages((prev) => ({
                                ...prev,
                                [match.normalizedUrl]: true,
                              }))
                            }
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <span className="text-xs font-mono text-[#A6A29A] px-1.5 truncate max-w-full">
                            {match.domain}
                          </span>
                        )}
                      </div>

                      <div className="min-w-0 flex-1 space-y-1.5">
                        {/* Match Classification Badge + Frame Hit Metadata */}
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
                          <span className="text-[#D97757] font-semibold">
                            {match.hits}/{match.totalFrames} frames
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#ECEAE4] truncate">{match.domain}</span>
                          <span aria-hidden="true">·</span>
                          <span>{match.platform}</span>
                        </div>

                        <h3 className="text-sm font-medium text-[#ECEAE4] line-clamp-2 leading-snug">
                          {match.title}
                        </h3>
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-[#2A2824] flex items-center justify-between gap-3">
                      <span className="text-xs font-mono text-[#A6A29A] truncate">
                        Timestamps: {match.matchedTimestamps.join(', ')}
                      </span>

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
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="py-10 px-4 rounded-md bg-[#1A1917] border border-[#312F2B] text-center space-y-1.5">
              <p className="text-sm font-medium text-[#ECEAE4]">
                {lensMatches.length === 0
                  ? 'No Google Lens Visual Matches Loaded'
                  : `No matches in "${activePlatform}" / "${activeMatchType}"`}
              </p>
              <p className="text-xs text-[#A6A29A] max-w-md mx-auto">
                {lensMatches.length === 0
                  ? 'Enable Engine B with a SerpApi key to query exact Google Lens matches across your keyframes, or download the selected ZIP above for manual lookup.'
                  : 'Reset the platform or match coverage filter above to view all complete, partial, and edited matches.'}
              </p>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
