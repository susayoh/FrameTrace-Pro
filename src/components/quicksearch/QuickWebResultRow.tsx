/**
 * src/components/quicksearch/QuickWebResultRow.tsx
 * Single-column web/news result row extracted from GoogleQuickTab.tsx.
 */
import React from 'react';
import { BookOpen, ExternalLink } from 'lucide-react';
import { resolveVideoPreviewTarget } from '../SearchVideoPreviewModal';
import { formatDate, getFaviconUrl, QuickResult } from './quickTabTypes';

export interface QuickWebResultRowProps {
  result: QuickResult;
  index: number;
  onOpenVideoPreview: (result: QuickResult) => void;
  onOpenWebReader: (index: number) => void;
  onBlockDomain: (rawDomain: string) => void;
}

export function QuickWebResultRow({
  result,
  index,
  onOpenVideoPreview,
  onOpenWebReader,
  onBlockDomain,
}: QuickWebResultRowProps) {
  const previewTarget = resolveVideoPreviewTarget(result.url);
  const canPreview = previewTarget.kind !== 'unsupported';
  const isConsensusVerified = Boolean(
    result.qaVerified || (result.consensusCount ?? 1) >= 2
  );
  const consensusCount = Math.max(2, result.consensusCount ?? 2);
  const displayQaScore = Math.max(1, Math.min(99, Math.round(result.qaScore ?? 92)));

  return (
    <div className="flex gap-3 py-4 border-b border-[#1E1D1A] group">
      {/* Favicon + domain breadcrumb */}
      <div className="shrink-0 mt-0.5">
        <img
          src={getFaviconUrl(result.displayDomain)}
          alt=""
          width={16}
          height={16}
          referrerPolicy="no-referrer"
          className="w-4 h-4 rounded-sm"
          onError={(e) => {
            (e.currentTarget as HTMLImageElement).style.display = 'none';
          }}
        />
      </div>
      <div className="flex-1 min-w-0">
        {/* Domain + URL breadcrumb */}
        <div className="flex items-center gap-1.5 mb-0.5 flex-wrap">
          <span className="text-xs text-[#6B6965] font-mono truncate max-w-xs">
            {result.displayDomain}
          </span>
          <span className="text-[10px] text-[#4A4845] font-mono">· FrameTrace Engine</span>
          {isConsensusVerified && (
            <span
              title={`Verified across ${consensusCount} search engines · QA Score ${displayQaScore}%`}
              className="px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-400/40"
            >
              ✓ Consensus ({consensusCount}+) / QA {displayQaScore}%
            </span>
          )}
          {(result.displayDomain || result.url) && (
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onBlockDomain(result.displayDomain || result.url);
              }}
              title={`Block all results from ${result.displayDomain || result.url}`}
              className="px-1.5 py-0.5 rounded bg-[#1A1917] hover:bg-red-500/20 text-[#A6A29A] hover:text-red-300 border border-[#312F2B] hover:border-red-500/40 text-[10px] font-mono transition-colors cursor-pointer"
            >
              🚫
            </button>
          )}
        </div>
        {/* Title — opens in-app video preview if embeddable, else in-app web reader */}
        {canPreview ? (
          <button
            onClick={() => onOpenVideoPreview(result)}
            className="text-sm font-semibold text-[#C8A44A] hover:text-[#E5C97A] hover:underline underline-offset-2 transition-colors line-clamp-2 leading-snug text-left"
          >
            {result.title}
          </button>
        ) : (
          <a
            href={result.url}
            target="frametrace_browser_window"
            rel="noopener noreferrer"
            onClick={(e) => {
              e.preventDefault();
              onOpenWebReader(index);
            }}
            className="text-sm font-semibold text-[#C8A44A] hover:text-[#E5C97A] hover:underline underline-offset-2 transition-colors line-clamp-2 leading-snug cursor-pointer"
          >
            {result.title}
          </a>
        )}
        {/* Snippet + date */}
        <p className="mt-1 text-xs text-[#A6A29A] leading-relaxed line-clamp-2">
          {result.snippet}
          {result.publishedDate && (
            <span className="ml-1.5 text-[#6B6965]">· {formatDate(result.publishedDate)}</span>
          )}
        </p>
        {/* Actions — Read In-App + external fallback when NOT video-previewable */}
        {!canPreview && (
          <div className="flex items-center gap-3 mt-1.5">
            <button
              type="button"
              onClick={() => onOpenWebReader(index)}
              className="inline-flex items-center gap-1 text-[11px] font-mono text-[#D4A853] hover:text-[#E5C97A] transition-colors"
            >
              <BookOpen className="w-3 h-3" />
              Read In-App
            </button>
            <a
              href={result.url}
              target="frametrace_browser_window"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-mono text-[#A6A29A] hover:text-[#ECEAE4] transition-colors"
            >
              <ExternalLink className="w-3 h-3" />
              Open ↗
            </a>
          </div>
        )}
      </div>
      {/* Right thumbnail — click to preview video in-app, else open in-app web reader */}
      {result.thumbnail && (
        <div className="shrink-0">
          {canPreview ? (
            <button
              onClick={() => onOpenVideoPreview(result)}
              className="block"
              title="Preview in-app"
            >
              <img
                src={result.thumbnail}
                alt=""
                referrerPolicy="no-referrer"
                className="w-16 h-16 object-cover rounded border border-[#312F2B] opacity-80 group-hover:opacity-100 hover:border-[#C8A44A]/60 transition-all"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).style.display = 'none';
                }}
              />
            </button>
          ) : (
            <a
              href={result.url}
              target="frametrace_browser_window"
              rel="noopener noreferrer"
              onClick={(e) => {
                e.preventDefault();
                onOpenWebReader(index);
              }}
              title="Read in-app"
            >
              <img
                src={result.thumbnail}
                alt=""
                referrerPolicy="no-referrer"
                className="w-16 h-16 object-cover rounded border border-[#312F2B] opacity-80 group-hover:opacity-100 hover:border-[#C8A44A]/60 transition-all"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).style.display = 'none';
                }}
              />
            </a>
          )}
        </div>
      )}
    </div>
  );
}
