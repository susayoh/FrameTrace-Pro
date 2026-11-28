import React, { useState } from 'react';
import {
  ExternalLink,
  Copy,
  Check,
  Search,
  AlertTriangle,
  KeyRound,
  FileDown,
} from 'lucide-react';
import {
  AggregatedLensMatch,
  ExtractedFrame,
  GeminiDetectiveReport,
  PlatformCategory,
} from '../types/frametrace';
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
  onSeekToTimestamp?: (seconds: number) => void;
}

const PLATFORM_TABS: PlatformCategory[] = [
  'All',
  'YouTube',
  'Reddit',
  'TikTok / Social',
  'News & Web',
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
  onSeekToTimestamp,
}) => {
  const [activePlatform, setActivePlatform] = useState<PlatformCategory>('All');
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [pdfExportedNotice, setPdfExportedNotice] = useState<boolean>(false);

  const filteredMatches =
    activePlatform === 'All'
      ? lensMatches
      : lensMatches.filter((m) => m.platform === activePlatform);

  const countForPlatform = (cat: PlatformCategory) =>
    cat === 'All'
      ? lensMatches.length
      : lensMatches.filter((m) => m.platform === cat).length;

  const handleExportPdfClick = () => {
    onExportPdf();
    setPdfExportedNotice(true);
    setTimeout(() => setPdfExportedNotice(false), 2500);
  };

  return (
    <div id="results-dashboard" className="space-y-6">
      {/* Live Step-by-Step Progress Banner */}
      {isSearching && (
        <div
          role="status"
          aria-live="polite"
          className="px-5 py-3.5 rounded-lg bg-[#22211E] border border-[#D97757]/50 flex items-center justify-between gap-4"
        >
          <div className="flex items-center gap-3">
            <div className="w-3.5 h-3.5 rounded-full border-2 border-[#D97757] border-t-transparent animate-spin shrink-0" />
            <div>
              <p className="text-xs font-semibold text-[#ECEAE4]">{searchStepText}</p>
              <p className="text-xs text-[#A6A29A]">
                Executing sequential keyframe queries and verifying web sources...
              </p>
            </div>
          </div>
          <span className="text-xs font-mono text-[#D97757] whitespace-nowrap">
            RUNNING PIPELINE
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
          {/* Report Header */}
          <div className="px-6 py-5 border-b border-[#312F2B] flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[#A6A29A]">
                <span className="text-[#D97757] font-medium">
                  ENGINE A · MULTIMODAL SYNTHESIS
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {geminiReport.analyzedWithVideoAudio
                    ? 'Full Video + Audio Stream'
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

          {/* Executive Summary */}
          <div className="px-6 py-5 border-b border-[#312F2B] bg-[#1A1917]/50">
            <p className="text-[15px] text-[#ECEAE4]/95 leading-relaxed max-w-4xl font-serif-editorial">
              {geminiReport.executiveSummary}
            </p>
          </div>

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
        </section>
      )}

      {/* Main Panel: Ranked Google Lens Visual Matches + Mini D3.js Timeline Chart */}
      <section
        aria-label="Ranked Google Lens Matches"
        className="bg-[#22211E] border border-[#312F2B] rounded-lg overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-[#312F2B] flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-serif-editorial font-semibold text-[#ECEAE4] tracking-tight">
              Ranked Google Lens Visual Matches (Engine B)
            </h2>
            <p className="text-xs font-mono text-[#A6A29A]">
              Deduplicated by URL · Ranked by keyframe hit frequency (hits / {totalSelectedFrames} frames)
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

                      <div className="min-w-0 flex-1 space-y-1">
                        {/* Unboxed metadata line */}
                        <div className="flex flex-wrap items-center gap-1.5 text-xs font-mono text-[#A6A29A]">
                          <span className="text-[#D97757] font-semibold">
                            {match.hits}/{match.totalFrames} frames matched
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
                  : `No matches in "${activePlatform}"`}
              </p>
              <p className="text-xs text-[#A6A29A] max-w-md mx-auto">
                {lensMatches.length === 0
                  ? 'Enable Engine B with a SerpApi key to query exact Google Lens matches across your keyframes, or download the selected ZIP above for manual lookup.'
                  : 'Select the "All" filter tab to view matches from other platforms.'}
              </p>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
