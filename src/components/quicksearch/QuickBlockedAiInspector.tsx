/**
 * src/components/quicksearch/QuickBlockedAiInspector.tsx
 * Dev-only collapsible audit drawer for AI-flagged images (only mounted when Global Safe Mode is OFF).
 */
import React from 'react';
import { ChevronDown, ChevronUp, ExternalLink, RotateCcw, ZoomIn } from 'lucide-react';
import {
  AiVisionScreenerStatus,
  BlockedAiImageRecord,
  ImagePreviewGalleryItem,
} from './quickTabTypes';

export interface QuickBlockedAiInspectorProps {
  blockedAiImages: BlockedAiImageRecord[];
  aiVisionStatus: AiVisionScreenerStatus | null;
  isExpanded: boolean;
  onToggleExpanded: () => void;
  onAllowBack: (record: BlockedAiImageRecord) => void;
  onOpenLightbox: (items: ImagePreviewGalleryItem[], index: number) => void;
}

export function QuickBlockedAiInspector({
  blockedAiImages,
  aiVisionStatus,
  isExpanded,
  onToggleExpanded,
  onAllowBack,
  onOpenLightbox,
}: QuickBlockedAiInspectorProps) {
  if (blockedAiImages.length === 0 && !aiVisionStatus) return null;

  const visionCount = blockedAiImages.filter((r) => r.source === 'vision').length;
  const tagCount = blockedAiImages.filter((r) => r.source === 'domain_or_tag').length;
  const visionStatusLabel = aiVisionStatus
    ? aiVisionStatus.error
      ? `Vision: ${aiVisionStatus.error}`
      : aiVisionStatus.modelUsed
      ? `Vision: ${aiVisionStatus.modelUsed} · ${aiVisionStatus.imagesInspected} inspected`
      : aiVisionStatus.ran
      ? `Vision: ${aiVisionStatus.imagesInspected} inspected`
      : 'Vision: skipped'
    : null;
  const isVisionError = Boolean(aiVisionStatus?.error);

  const openBlockedAiLightbox = (clickedIdx: number) => {
    const galleryItems: ImagePreviewGalleryItem[] = [];
    let targetGalleryIdx = 0;
    for (let i = 0; i < blockedAiImages.length; i++) {
      const item = blockedAiImages[i];
      const primary = item.imgSrc || item.thumbnail || '';
      if (!primary) continue;
      const fallback =
        item.thumbnail && item.imgSrc && item.thumbnail !== primary
          ? item.thumbnail
          : undefined;
      if (i === clickedIdx) {
        targetGalleryIdx = galleryItems.length;
      }
      galleryItems.push({
        src: primary,
        fallbackSrc: fallback,
        title: item.title,
        url: item.url,
        displayDomain: item.displayDomain,
        aiReason: item.reason,
        aiSource: item.source,
      });
    }
    if (galleryItems.length > 0) {
      onOpenLightbox(galleryItems, targetGalleryIdx);
    }
  };

  return (
    <div
      data-testid="dev-blocked-ai-inspector"
      className="mt-3 rounded-lg border border-amber-500/25 bg-[#161513] overflow-hidden"
    >
      <button
        type="button"
        aria-expanded={isExpanded}
        onClick={onToggleExpanded}
        className="w-full flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[11px] font-mono text-amber-300/90 hover:bg-[#1E1C18] transition-colors cursor-pointer"
      >
        <span className="inline-flex flex-wrap items-center gap-2 min-w-0">
          <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-300 text-[10px] font-semibold uppercase tracking-wide shrink-0">
            Dev
          </span>
          <span className="truncate">
            Blocked {blockedAiImages.length} AI Image{blockedAiImages.length === 1 ? '' : 's'} ({visionCount} Vision · {tagCount} Tag) — {isExpanded ? 'Hide' : 'Inspect'}
          </span>
          {visionStatusLabel && (
            <span
              data-testid="dev-vision-status-pill"
              className={`px-2 py-0.5 rounded text-[10px] font-mono border shrink-0 ${
                isVisionError
                  ? 'bg-rose-500/15 text-rose-300 border-rose-500/35'
                  : 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
              }`}
            >
              {visionStatusLabel}
            </span>
          )}
        </span>
        {isExpanded ? (
          <ChevronUp className="w-3.5 h-3.5 text-[#A6A29A] shrink-0" />
        ) : (
          <ChevronDown className="w-3.5 h-3.5 text-[#A6A29A] shrink-0" />
        )}
      </button>

      {isExpanded && (
        <div className="border-t border-[#2A2824] p-2.5 max-h-72 overflow-y-auto">
          {blockedAiImages.length === 0 ? (
            <p className="text-[11px] font-mono text-[#A6A29A] px-1 py-1">
              No AI-generated images were flagged in this batch.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {blockedAiImages.map((rec, idx) => {
                const thumb = rec.thumbnail || rec.imgSrc || '';
                return (
                  <div
                    key={`${rec.url}-${thumb}-${idx}`}
                    className="flex gap-2.5 p-2 rounded-md border border-[#2C2A26] bg-[#1A1917]"
                  >
                    {thumb ? (
                      <button
                        type="button"
                        onClick={() => openBlockedAiLightbox(idx)}
                        aria-label={`Inspect blocked AI image full-size: ${rec.title || rec.displayDomain}`}
                        title="Click to inspect full-size in Lightbox"
                        className="group relative w-16 h-16 rounded overflow-hidden border border-[#312F2B] hover:border-amber-400/70 bg-[#121110] shrink-0 cursor-zoom-in focus:outline-none focus:ring-1 focus:ring-amber-400/70 transition-colors"
                      >
                        <img
                          src={thumb}
                          alt={rec.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-110"
                          onError={(e) => {
                            if (rec.imgSrc && e.currentTarget.src !== rec.imgSrc) {
                              e.currentTarget.src = rec.imgSrc;
                            }
                          }}
                        />
                        <span className="pointer-events-none absolute inset-0 bg-black/0 group-hover:bg-black/45 transition-colors flex items-center justify-center">
                          <ZoomIn className="w-4 h-4 text-amber-300 opacity-0 group-hover:opacity-100 transition-opacity drop-shadow" />
                        </span>
                      </button>
                    ) : (
                      <div className="w-16 h-16 rounded overflow-hidden border border-[#312F2B] bg-[#121110] shrink-0 flex items-center justify-center text-[10px] font-mono text-[#6B6965]">
                        No img
                      </div>
                    )}
                    <div className="flex-1 min-w-0 flex flex-col justify-between gap-1">
                      <div>
                        <div className="flex items-center gap-1.5 mb-0.5">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-semibold border shrink-0 ${
                              rec.source === 'vision'
                                ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                                : 'bg-zinc-800 text-zinc-300 border-zinc-700'
                            }`}
                          >
                            {rec.source === 'vision' ? 'Vision' : 'Domain/Tag'}
                          </span>
                          <span className="text-[10px] font-mono text-[#A6A29A] truncate">
                            {rec.displayDomain}
                          </span>
                        </div>
                        <p
                          className="text-[11px] text-[#ECEAE4] line-clamp-2 leading-snug"
                          title={rec.reason}
                        >
                          {rec.reason}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 pt-0.5">
                        <button
                          type="button"
                          onClick={() => onAllowBack(rec)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono bg-[#23211D] hover:bg-[#D4A853]/20 text-[#D4A853] border border-[#D4A853]/35 transition-colors cursor-pointer"
                        >
                          <RotateCcw className="w-2.5 h-2.5" />
                          Allow back
                        </button>
                        <a
                          href={rec.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono bg-[#23211D] hover:bg-[#2C2A26] text-[#A6A29A] hover:text-[#ECEAE4] border border-[#312F2B] transition-colors"
                        >
                          Open
                          <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
