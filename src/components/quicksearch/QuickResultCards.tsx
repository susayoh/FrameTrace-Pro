/**
 * src/components/quicksearch/QuickResultCards.tsx
 * ImageGridTile and VideoResultCard components extracted from GoogleQuickTab.tsx.
 */
import React, { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Download, ExternalLink, Eye, Share2 } from 'lucide-react';
import { resolveVideoPreviewTarget } from '../SearchVideoPreviewModal';
import { evaluateSafeModeContent, useGlobalSafeMode } from '../../utils/safeModeStore';
import { getFaviconUrl, QuickResult } from './quickTabTypes';
import {
  downloadQuickSearchImageFile,
  prepareQuickSearchPhotoAsset,
} from './QuickImageModals';

export function ImageGridTile({
  result,
  index,
  onSelect,
  onRequestPhotoLibrarySave,
  onBlockDomain,
}: {
  result: QuickResult;
  index: number;
  onSelect: (src: string) => void;
  onRequestPhotoLibrarySave: (imageUrl: string, title: string) => void;
  onBlockDomain?: (domain: string) => void;
}) {
  const prefersReducedMotion = useReducedMotion();
  const primarySrc = result.imgSrc || result.thumbnail || '';
  const fallbackSrc =
    result.imgSrc && result.thumbnail && result.thumbnail !== result.imgSrc
      ? result.thumbnail
      : '';
  const [activeSrc, setActiveSrc] = useState<string>(primarySrc);
  const [triedFallback, setTriedFallback] = useState(false);
  const [hidden, setHidden] = useState(!primarySrc);
  const [showDownloadMenu, setShowDownloadMenu] = useState(false);

  const [globalSafeMode] = useGlobalSafeMode();
  const safeVerdict = evaluateSafeModeContent(
    {
      title: result.title,
      snippet: result.snippet,
      url: result.url,
      domain: result.displayDomain,
      thumbnail: activeSrc,
    },
    globalSafeMode
  );

  if (hidden || !activeSrc || safeVerdict.action === 'hide') {
    return null;
  }
  const shouldBlurTile = safeVerdict.action === 'blur';
  const staggerDelay = prefersReducedMotion ? 0 : Math.min(index % 20, 15) * 0.026;

  return (
    <motion.div
      initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 14, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{
        duration: prefersReducedMotion ? 0.15 : 0.36,
        delay: staggerDelay,
        ease: [0.22, 1, 0.36, 1],
      }}
      role="button"
      tabIndex={0}
      onClick={() => {
        if (showDownloadMenu) {
          setShowDownloadMenu(false);
          return;
        }
        onSelect(activeSrc);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(activeSrc);
        }
      }}
      className="group relative rounded-lg overflow-hidden border border-[#312F2B] bg-[#1A1917] hover:border-[#C8A44A]/50 transition-colors aspect-square cursor-pointer"
      title={result.title}
    >
      <img
        src={activeSrc}
        alt={result.title}
        referrerPolicy="no-referrer"
        className={`w-full h-full object-cover transition-all duration-200 ${
          shouldBlurTile
            ? 'blur-xl scale-110 brightness-75 group-hover:blur-none group-hover:brightness-100'
            : 'group-hover:scale-105'
        }`}
        onError={() => {
          if (!triedFallback && fallbackSrc) {
            setTriedFallback(true);
            setActiveSrc(fallbackSrc);
          } else {
            setHidden(true);
          }
        }}
      />
      {shouldBlurTile && (
        <span className="absolute inset-x-2 top-1/2 -translate-y-1/2 z-10 px-2 py-1 rounded bg-[#141311]/90 border border-emerald-500/45 text-[10px] font-mono text-emerald-300 text-center pointer-events-none group-hover:opacity-0 transition-opacity">
          🛡️ Safe Mode · Blurred
        </span>
      )}
      {onBlockDomain && (result.displayDomain || result.url) && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onBlockDomain(result.displayDomain || result.url);
          }}
          title={`Block all results from ${result.displayDomain || result.url}`}
          aria-label={`Block domain ${result.displayDomain || result.url}`}
          className="absolute top-1.5 left-1.5 z-20 px-1.5 py-1 rounded-md bg-black/80 hover:bg-red-500/85 text-[#ECEAE4] text-[10px] font-mono border border-white/20 shadow-md opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
        >
          🚫
        </button>
      )}
      <button
        type="button"
        onTouchStart={() => {
          void prepareQuickSearchPhotoAsset(activeSrc, result.title);
        }}
        onMouseEnter={() => {
          void prepareQuickSearchPhotoAsset(activeSrc, result.title);
        }}
        onClick={(e) => {
          e.stopPropagation();
          void prepareQuickSearchPhotoAsset(activeSrc, result.title);
          setShowDownloadMenu((prev) => !prev);
        }}
        title="Download or Save to Photo Library"
        aria-label={`Download options for ${result.title}`}
        className="absolute top-1.5 right-1.5 z-20 p-1.5 rounded-md bg-black/80 hover:bg-black/95 text-[#ECEAE4] hover:text-[#D4A853] border border-white/20 shadow-md opacity-95 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity cursor-pointer"
      >
        <Download className="w-3.5 h-3.5" />
      </button>

      {/* Download / Save to Photo Library Action Menu */}
      {showDownloadMenu && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute top-9 right-1.5 left-1.5 z-30 rounded-lg bg-[#141311]/96 backdrop-blur-md border border-[#D4A853]/50 shadow-2xl p-1.5 flex flex-col gap-1"
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setShowDownloadMenu(false);
              onRequestPhotoLibrarySave(activeSrc, result.title);
            }}
            className="w-full flex items-center gap-1.5 px-2 py-1.5 rounded text-[11px] font-medium text-emerald-300 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-left transition-colors cursor-pointer"
          >
            <Share2 className="w-3 h-3 shrink-0" />
            <span className="truncate">Save to Photo Library</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setShowDownloadMenu(false);
              void downloadQuickSearchImageFile(activeSrc, result.title);
            }}
            className="w-full flex items-center gap-1.5 px-2 py-1.5 rounded text-[11px] font-medium text-[#ECEAE4] bg-[#22211E] hover:bg-[#2C2A26] border border-[#312F2B] text-left transition-colors cursor-pointer"
          >
            <Download className="w-3 h-3 text-[#D4A853] shrink-0" />
            <span className="truncate">Download Image File</span>
          </button>
        </div>
      )}

      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-1.5 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
        <p className="text-[10px] text-white truncate">{result.title}</p>
        <p className="text-[9px] text-[#A6A29A] truncate">{result.displayDomain}</p>
      </div>
    </motion.div>
  );
}

export function VideoResultCard({
  result,
  onPreview,
  onOpenInAppWebview,
  onBlockDomain,
  thumbnailsOnly = false,
  onThumbInvalid,
}: {
  result: QuickResult;
  onPreview: (result: QuickResult) => void;
  onOpenInAppWebview?: (result: QuickResult) => void;
  onBlockDomain?: (domain: string) => void;
  thumbnailsOnly?: boolean;
  onThumbInvalid?: (url: string) => void;
}) {
  const previewTarget = resolveVideoPreviewTarget(result.url);
  const isNativeVideoPreviewable = previewTarget.kind !== 'unsupported';
  const isElectronDesktop = Boolean(
    typeof window !== 'undefined' &&
      (window as Window & { frametraceDesktop?: { isDesktop?: boolean } }).frametraceDesktop
        ?.isDesktop
  );
  const canPreview = isNativeVideoPreviewable || (isElectronDesktop && Boolean(onOpenInAppWebview));
  const handlePreviewClick = () => {
    if (isNativeVideoPreviewable) {
      onPreview(result);
    } else if (isElectronDesktop && onOpenInAppWebview) {
      onOpenInAppWebview(result);
    }
  };

  const [thumbFailed, setThumbFailed] = useState(false);
  const hasThumb = Boolean(result.thumbnail && result.thumbnail.trim()) && !thumbFailed;
  const isConsensusVerified = Boolean(
    result.qaVerified || (result.consensusCount ?? 1) >= 2
  );
  const consensusCount = Math.max(2, result.consensusCount ?? 2);
  const displayQaScore = Math.max(1, Math.min(99, Math.round(result.qaScore ?? 92)));

  const [globalSafeMode] = useGlobalSafeMode();
  const safeVerdict = evaluateSafeModeContent(
    {
      title: result.title,
      snippet: result.snippet,
      url: result.url,
      domain: result.displayDomain,
      thumbnail: result.thumbnail,
    },
    globalSafeMode
  );
  if (safeVerdict.action === 'hide') {
    return null;
  }
  if (thumbnailsOnly && !hasThumb) {
    return null;
  }
  const shouldBlurVideoThumb = safeVerdict.action === 'blur';

  return (
    <div className="flex gap-3 py-3 border-b border-[#1E1D1A]">
      {/* Thumbnail with duration badge — swaps cleanly to compact dark site/favicon card when missing or naturalWidth < 180 */}
      {hasThumb ? (
        <div
          className={`group/vthumb relative shrink-0 w-32 h-20 rounded-md overflow-hidden bg-[#1A1917] border border-[#312F2B] ${canPreview ? 'cursor-pointer hover:border-[#C8A44A]/60 hover:ring-1 hover:ring-[#C8A44A]/30 transition-all' : ''}`}
          onClick={canPreview ? handlePreviewClick : undefined}
          title={canPreview ? 'Preview in-app' : undefined}
        >
          <img
            src={result.thumbnail}
            alt={result.title}
            referrerPolicy="no-referrer"
            className={`w-full h-full object-cover object-top transition-all duration-200 ${
              shouldBlurVideoThumb
                ? 'blur-xl scale-110 brightness-75 group-hover/vthumb:blur-none group-hover/vthumb:brightness-100'
                : ''
            }`}
            onLoad={(e) => {
              const el = e.currentTarget;
              if (el.naturalWidth > 0 && el.naturalWidth < 60) {
                setThumbFailed(true);
                onThumbInvalid?.(result.url);
              }
            }}
            onError={() => {
              setThumbFailed(true);
              onThumbInvalid?.(result.url);
            }}
          />
          {shouldBlurVideoThumb && (
            <span className="absolute inset-x-1 top-1 px-1 py-0.5 rounded bg-[#141311]/90 border border-emerald-500/40 text-[9px] font-mono text-emerald-300 text-center pointer-events-none group-hover/vthumb:opacity-0 transition-opacity">
              🛡️ Blurred
            </span>
          )}
          {result.duration && (
            <span className="absolute bottom-1 right-1 px-1 py-0.5 text-[10px] font-mono font-bold bg-black/80 text-white rounded">
              {result.duration}
            </span>
          )}
        </div>
      ) : (
        <div
          className={`relative shrink-0 w-32 h-20 rounded-md overflow-hidden bg-[#151412] border border-[#2C2A26] flex flex-col items-center justify-center gap-1 px-2 text-center ${
            canPreview
              ? 'cursor-pointer hover:border-[#C8A44A]/60 hover:ring-1 hover:ring-[#C8A44A]/30 transition-all'
              : ''
          }`}
          onClick={canPreview ? handlePreviewClick : undefined}
          title={canPreview ? 'Preview in-app' : undefined}
        >
          <img
            src={getFaviconUrl(result.displayDomain)}
            alt=""
            width={18}
            height={18}
            referrerPolicy="no-referrer"
            className="w-4 h-4 rounded-sm shrink-0 opacity-90"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).style.display = 'none';
            }}
          />
          <span className="text-[10px] font-mono text-[#A6A29A] truncate max-w-full">
            {result.displayDomain}
          </span>
          {result.duration && (
            <span className="absolute bottom-1 right-1 px-1 py-0.5 text-[10px] font-mono font-bold bg-black/80 text-white rounded">
              {result.duration}
            </span>
          )}
        </div>
      )}

      {/* Info */}
      <div className="flex-1 min-w-0">
        {/* Compact platform favicon + domain + duration row when no thumbnail is shown */}
        {!hasThumb && (
          <div className="flex items-center gap-1.5 mb-1 flex-wrap">
            <img
              src={getFaviconUrl(result.displayDomain)}
              alt=""
              width={14}
              height={14}
              referrerPolicy="no-referrer"
              className="w-3.5 h-3.5 rounded-sm shrink-0"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = 'none';
              }}
            />
            <span className="text-xs text-[#6B6965] font-mono truncate">
              {result.displayDomain}
            </span>
            {result.duration && (
              <span className="px-1.5 py-0.5 text-[10px] font-mono font-semibold bg-[#1E1D1A] text-[#A6A29A] border border-[#312F2B] rounded">
                {result.duration}
              </span>
            )}
            {isConsensusVerified && (
              <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-400/40">
                ✓ Consensus ({consensusCount}+) / QA {displayQaScore}%
              </span>
            )}
          </div>
        )}

        {/* Title — click opens in-app modal if embeddable or running in Electron desktop, else named browser window */}
        {canPreview ? (
          <button
            onClick={handlePreviewClick}
            className="text-sm font-semibold text-[#C8A44A] hover:text-[#E5C97A] hover:underline underline-offset-2 transition-colors line-clamp-2 text-left"
          >
            {result.title}
          </button>
        ) : (
          <a
            href={result.url}
            target="frametrace_browser_window"
            rel="noopener noreferrer"
            className="text-sm font-semibold text-[#C8A44A] hover:text-[#E5C97A] hover:underline underline-offset-2 transition-colors line-clamp-2"
          >
            {result.title}
          </a>
        )}

        {hasThumb && (
          <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
            <p className="text-xs text-[#6B6965] font-mono">{result.displayDomain}</p>
            {isConsensusVerified && (
              <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-400/40">
                ✓ Consensus ({consensusCount}+) / QA {displayQaScore}%
              </span>
            )}
          </div>
        )}
        {result.snippet && (
          <p className="text-xs text-[#A6A29A] mt-1 line-clamp-2">{result.snippet}</p>
        )}
        <div className="flex items-center gap-2 mt-1.5">
          {/* Watch ↗ always opens in the named browser window */}
          <a
            href={result.url}
            target="frametrace_browser_window"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[11px] font-mono text-[#A6A29A] hover:text-[#ECEAE4] transition-colors"
          >
            <ExternalLink className="w-3 h-3" />
            Watch ↗
          </a>
          {/* Preview button as secondary CTA when in-app playback or Electron Live Website <webview> is available */}
          {canPreview && (
            <button
              onClick={handlePreviewClick}
              className="inline-flex items-center gap-1 text-[11px] font-mono text-[#D97757] hover:text-[#F09070] transition-colors"
            >
              <Eye className="w-3 h-3" />
              Preview
            </button>
          )}
          {onBlockDomain && (result.displayDomain || result.url) && (
            <button
              type="button"
              onClick={() => onBlockDomain(result.displayDomain || result.url)}
              title={`Block all results from ${result.displayDomain || result.url}`}
              className="px-1.5 py-0.5 rounded bg-[#1A1917] hover:bg-red-500/20 text-[#A6A29A] hover:text-red-300 border border-[#312F2B] hover:border-red-500/40 text-[10px] font-mono transition-colors cursor-pointer"
            >
              🚫
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
