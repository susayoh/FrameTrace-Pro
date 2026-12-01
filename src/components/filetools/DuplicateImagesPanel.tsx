import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileArchive,
  FileText,
  Sparkles,
  Trash2,
  Sliders,
  ShieldCheck,
  ZoomIn,
} from 'lucide-react';
import type { FileToolsClusterSnapshot } from '../../types/frametrace';
import {
  type AnalyzedImageItem,
  type DuplicateImageGroup,
  downloadFilesAsZip,
  formatBytes,
  groupSimilarImages,
  triggerBrowserDownload,
} from '../../utils/fileToolsMath';
import { FileImageLightboxModal } from './FileImageLightboxModal';

interface DuplicateImagesPanelProps {
  items: AnalyzedImageItem[];
  isAnalyzing: boolean;
  onClearAll: () => void;
  restoredClusters?: FileToolsClusterSnapshot[];
  isRestoredSnapshotView?: boolean;
}

export const DuplicateImagesPanel: React.FC<DuplicateImagesPanelProps> = ({
  items,
  isAnalyzing,
  onClearAll,
  restoredClusters,
  isRestoredSnapshotView = false,
}) => {
  const [similarityThreshold, setSimilarityThreshold] = useState<number>(90);
  const [manualKeepOverrides, setManualKeepOverrides] = useState<Record<string, boolean>>({});
  const [isPackagingZip, setIsPackagingZip] = useState<boolean>(false);
  const [lightboxState, setLightboxState] = useState<{
    groupItems: AnalyzedImageItem[];
    index: number;
  } | null>(null);

  // Cluster duplicate groups dynamically based on the 80% - 100% hybrid similarity slider
  const rawGroups: DuplicateImageGroup[] = useMemo(() => {
    // When viewing a restored PAST TRACES snapshot with hydrated HD IndexedDB clusters, use those directly
    if (
      isRestoredSnapshotView &&
      restoredClusters &&
      restoredClusters.length > 0 &&
      restoredClusters.some((c) => c.items.some((s) => Boolean(s.thumbnailDataUrl)))
    ) {
      return restoredClusters.map((c) => {
        const mappedItems: AnalyzedImageItem[] = c.items.map((s) => ({
          id: s.id,
          name: s.name,
          relativePath: s.relativePath,
          sizeBytes: s.sizeBytes,
          width: s.width,
          height: s.height,
          megapixels: s.megapixels,
          sha256: s.sha256,
          dHashBinary: s.dHashBinary || '',
          dHashHex: s.dHashHex,
          dHash256: s.dHash256 || '',
          centerDHash: s.centerDHash || '',
          colorHist: s.colorHist || [],
          sharpnessScore: s.sharpnessScore,
          sharpnessTier: s.sharpnessTier,
          previewUrl: s.thumbnailDataUrl || '/sample/frames/doomsday_1.jpg',
          tinyThumbDataUrl: s.thumbnailDataUrl,
          keep: s.keep,
          isBestInGroup: s.isBest,
          isRestoredSnapshot: true,
        }));
        const bestItem = mappedItems.find((it) => it.isBestInGroup) || mappedItems[0];
        return {
          groupId: c.groupId,
          items: mappedItems,
          bestItemId: bestItem?.id || '',
          maxSimilarityPercent: c.maxSimilarityPercent,
          isExactByteMatch: c.isExactByteMatch,
          savableBytes: c.savableBytes,
        };
      });
    }

    const computed = groupSimilarImages(items, similarityThreshold);
    if (computed.length > 0) return computed;

    if (isRestoredSnapshotView && restoredClusters && restoredClusters.length > 0) {
      return restoredClusters.map((c) => {
        const mappedItems: AnalyzedImageItem[] = c.items.map((s) => ({
          id: s.id,
          name: s.name,
          relativePath: s.relativePath,
          sizeBytes: s.sizeBytes,
          width: s.width,
          height: s.height,
          megapixels: s.megapixels,
          sha256: s.sha256,
          dHashBinary: s.dHashBinary || '',
          dHashHex: s.dHashHex,
          dHash256: s.dHash256 || '',
          centerDHash: s.centerDHash || '',
          colorHist: s.colorHist || [],
          sharpnessScore: s.sharpnessScore,
          sharpnessTier: s.sharpnessTier,
          previewUrl: s.thumbnailDataUrl || '/sample/frames/doomsday_1.jpg',
          tinyThumbDataUrl: s.thumbnailDataUrl,
          keep: s.keep,
          isBestInGroup: s.isBest,
          isRestoredSnapshot: true,
        }));
        const bestItem = mappedItems.find((it) => it.isBestInGroup) || mappedItems[0];
        return {
          groupId: c.groupId,
          items: mappedItems,
          bestItemId: bestItem?.id || '',
          maxSimilarityPercent: c.maxSimilarityPercent,
          isExactByteMatch: c.isExactByteMatch,
          savableBytes: c.savableBytes,
        };
      });
    }

    return [];
  }, [items, similarityThreshold, isRestoredSnapshotView, restoredClusters]);

  // Apply user Keep/Discard overrides on top of the auto-recommended Best copy
  const groups = useMemo(() => {
    return rawGroups.map((group) => {
      const updatedItems = group.items.map((item) => {
        const effectiveKeep =
          item.id in manualKeepOverrides ? manualKeepOverrides[item.id] : item.keep;
        return {
          ...item,
          keep: effectiveKeep,
        };
      });
      const savableBytes = updatedItems
        .filter((it) => !it.keep)
        .reduce((acc, it) => acc + it.sizeBytes, 0);
      return {
        ...group,
        items: updatedItems,
        savableBytes,
      };
    });
  }, [rawGroups, manualKeepOverrides]);

  const groupedItemIds = useMemo(() => {
    const set = new Set<string>();
    for (const g of groups) {
      for (const it of g.items) {
        set.add(it.id);
      }
    }
    return set;
  }, [groups]);

  // Effective keep map across all items in clusters for the Lightbox viewer
  const effectiveKeepMap = useMemo(() => {
    const map: Record<string, boolean> = {};
    for (const g of groups) {
      for (const it of g.items) {
        map[it.id] = it.keep;
      }
    }
    return map;
  }, [groups]);

  const hasLiveFiles = useMemo(() => items.some((it) => Boolean(it.file)), [items]);

  const stats = useMemo(() => {
    let duplicateCount = 0;
    let savableBytes = 0;
    for (const g of groups) {
      for (const it of g.items) {
        if (!it.keep) {
          duplicateCount++;
          savableBytes += it.sizeBytes;
        }
      }
    }
    return {
      groupCount: groups.length,
      duplicateCount,
      savableBytes,
      uniqueCount: Math.max(0, items.length - duplicateCount),
    };
  }, [groups, items.length]);

  const toggleKeepItem = (id: string, currentKeep: boolean) => {
    setManualKeepOverrides((prev) => ({
      ...prev,
      [id]: !currentKeep,
    }));
  };

  const handleResetRecommendations = () => {
    setManualKeepOverrides({});
  };

  const handleDownloadKeptZip = async () => {
    if (items.length === 0 || isPackagingZip || !hasLiveFiles) return;
    setIsPackagingZip(true);
    try {
      const keptFiles: Array<{ filename: string; file: File }> = [];

      // Include all non-duplicate standalone items + all kept items inside duplicate groups
      for (const item of items) {
        if (!groupedItemIds.has(item.id) && item.file) {
          keptFiles.push({ filename: item.name, file: item.file });
        }
      }
      for (const g of groups) {
        for (const it of g.items) {
          if (it.keep && it.file) {
            keptFiles.push({ filename: it.name, file: it.file });
          }
        }
      }

      if (keptFiles.length > 0) {
        await downloadFilesAsZip(keptFiles, 'FrameTrace_Deduplicated_Kept_Images.zip');
      }
    } finally {
      setIsPackagingZip(false);
    }
  };

  const handleDownloadDeleteListTxt = () => {
    const discardItems: AnalyzedImageItem[] = [];
    for (const g of groups) {
      for (const it of g.items) {
        if (!it.keep) discardItems.push(it);
      }
    }

    const lines: string[] = [
      '# FrameTrace Pro — Duplicate Image Clean List & Safe Delete Script',
      `# Generated: ${new Date().toISOString()}`,
      `# Similarity Threshold: ${similarityThreshold}%`,
      `# Total Duplicates Marked for Removal: ${discardItems.length} (${formatBytes(stats.savableBytes)} savable)`,
      '',
      '# --- PLAIN RELATIVE FILE LIST ---',
      ...discardItems.map((it) => it.relativePath),
      '',
      '# --- MACOS / LINUX BASH CLEANUP COMMANDS (Review before running) ---',
      ...discardItems.map((it) => `rm -f "${it.relativePath.replace(/"/g, '\\"')}"`),
      '',
      '# --- WINDOWS POWERSHELL CLEANUP COMMANDS (Review before running) ---',
      ...discardItems.map((it) => `Remove-Item -LiteralPath "${it.relativePath}" -Force`),
      '',
    ];

    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    triggerBrowserDownload(blob, 'FrameTrace_Duplicate_Images_Delete_List.txt');
  };

  return (
    <div data-testid="duplicate-images-panel" className="space-y-5">
      {/* Control Bar: Similarity Slider (80%-100%) + Summary Stats + Export Actions */}
      <div className="p-4 sm:p-5 rounded-xl bg-[#0B0C0E] border border-[#262830] flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1.5 min-w-[240px] flex-1">
          <div className="flex items-center justify-between gap-3">
            <label
              htmlFor="dup-img-similarity-slider"
              className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#D4A853] font-semibold"
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Hybrid Similarity Threshold (256-Bit + Center + Color): {similarityThreshold}%</span>
            </label>
            <span className="text-[11px] font-mono text-[#A6A29A]">
              {similarityThreshold === 100
                ? 'Exact & Near-Identical Re-saves'
                : similarityThreshold >= 90
                  ? 'Recommended (Ignores Dark UI Borders)'
                  : 'Broad Visual Clustering'}
            </span>
          </div>
          <input
            id="dup-img-similarity-slider"
            data-testid="dup-img-similarity-slider"
            type="range"
            min={80}
            max={100}
            step={1}
            value={similarityThreshold}
            onChange={(e) => setSimilarityThreshold(Number(e.target.value))}
            className="w-full accent-[#D4A853] cursor-pointer"
          />
          <div className="flex justify-between text-[10px] font-mono text-[#7C7972]">
            <span>80% (Looser Visual Match)</span>
            <span>90% (Balanced Hybrid Match)</span>
            <span>100% (Exact Match)</span>
          </div>
        </div>

        {/* Summary Telemetry Badges */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div
            data-testid="dup-img-summary-stats"
            className="px-3.5 py-2 rounded-lg bg-[#14161A] border border-[#D4A853]/35 text-xs font-mono text-[#ECEAE4]"
          >
            <span className="text-[#D4A853] font-bold">{stats.duplicateCount}</span> duplicates found
            {' · '}
            <span className="text-emerald-400 font-bold">{formatBytes(stats.savableBytes)}</span>{' '}
            savable
            {' · '}
            <span className="text-[#A6A29A]">{stats.groupCount} clusters</span>
          </div>

          {Object.keys(manualKeepOverrides).length > 0 && (
            <button
              type="button"
              onClick={handleResetRecommendations}
              className="px-2.5 py-1.5 rounded-lg bg-[#16181D] hover:bg-[#1E2128] border border-[#2C2F3A] text-[11px] font-mono text-[#A6A29A] hover:text-[#ECEAE4] transition-colors cursor-pointer"
            >
              Reset Auto-Keep
            </button>
          )}
        </div>
      </div>

      {/* Action Buttons Row */}
      {(items.length > 0 || groups.length > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="download-kept-images-zip-btn"
              disabled={isPackagingZip || !hasLiveFiles}
              onClick={handleDownloadKeptZip}
              title={
                !hasLiveFiles
                  ? 'Drop the folder again to export full-resolution Kept files as a ZIP'
                  : 'Download Kept unique images as a ZIP archive'
              }
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E0B765] disabled:opacity-45 text-[#0B0C0E] text-xs font-semibold transition-colors cursor-pointer shadow"
            >
              <FileArchive className="w-3.5 h-3.5" />
              <span>
                {isPackagingZip
                  ? 'Packaging ZIP...'
                  : `Download Kept Only (.zip) (${stats.uniqueCount})`}
              </span>
            </button>

            <button
              type="button"
              data-testid="download-delete-script-txt-btn"
              disabled={stats.duplicateCount === 0}
              onClick={handleDownloadDeleteListTxt}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#14161A] hover:bg-[#1C1F26] disabled:opacity-45 border border-[#D4A853]/40 text-[#ECEAE4] text-xs font-mono transition-colors cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-[#D4A853]" />
              <span>Download Clean Script / Delete List (.txt)</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onClearAll}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#14161A] hover:bg-rose-950/50 border border-[#262830] hover:border-rose-500/40 text-xs font-mono text-[#A6A29A] hover:text-rose-300 transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear Images ({items.length})</span>
          </button>
        </div>
      )}

      {/* Empty or No-Duplicates State */}
      {items.length === 0 && groups.length === 0 && !isAnalyzing && (
        <div className="p-8 rounded-xl bg-[#0B0C0E] border border-[#22242C] text-center space-y-2">
          <Copy className="w-7 h-7 text-[#D4A853] mx-auto opacity-80" />
          <p className="text-sm font-medium text-[#ECEAE4]">
            Drop images or an entire photo folder above to scan for exact &amp; visual duplicates
          </p>
          <p className="text-xs text-[#A6A29A] max-w-xl mx-auto">
            Combines Web Crypto SHA-256 byte matching with 256-bit structural dHash, center-crop
            dHash (ignoring dark UI borders), 24-bin RGB color histograms, and Laplacian sharpness.
          </p>
        </div>
      )}

      {items.length > 0 && groups.length === 0 && !isAnalyzing && (
        <div className="p-6 rounded-xl bg-[#0B0C0E] border border-emerald-500/35 text-center space-y-1.5">
          <ShieldCheck className="w-6 h-6 text-emerald-400 mx-auto" />
          <p className="text-sm font-semibold text-emerald-300">
            0 Duplicate Clusters Found at {similarityThreshold}% Threshold
          </p>
          <p className="text-xs text-[#A6A29A]">
            All {items.length} scanned images are unique at this threshold. Lower the slider toward
            80% to check for broader visual similarities or burst shots.
          </p>
        </div>
      )}

      {/* Grouped Duplicate Cluster Cards */}
      <div className="space-y-4">
        {groups.map((group, gIdx) => (
          <div
            key={group.groupId}
            data-testid={`dup-image-group-${gIdx}`}
            className="rounded-xl bg-[#0B0C0E] border border-[#262830] overflow-hidden"
          >
            <div className="px-4 py-3 bg-[#121418] border-b border-[#22242C] flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-[#D4A853]/15 border border-[#D4A853]/45 text-[11px] font-mono font-bold text-[#D4A853]">
                  CLUSTER #{gIdx + 1} · {group.items.length} COPIES
                </span>
                <span
                  data-testid={`dup-group-match-badge-${gIdx}`}
                  className="px-2 py-0.5 rounded bg-[#181B20] border border-[#2B2E38] text-[11px] font-mono text-[#ECEAE4]"
                >
                  {group.isExactByteMatch
                    ? '100% Exact SHA-256'
                    : `${group.maxSimilarityPercent}% Hybrid Match (256-bit + Color)`}
                </span>
              </div>
              <span className="text-xs font-mono text-emerald-400">
                Savable in cluster: {formatBytes(group.savableBytes)}
              </span>
            </div>

            <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {group.items.map((item, itemIdx) => (
                <div
                  key={item.id}
                  data-testid={`dup-image-card-${item.id}`}
                  className={`rounded-lg border p-3 flex flex-col justify-between gap-3 transition-all ${
                    item.keep
                      ? 'bg-[#13161B] border-[#D4A853]/65 shadow-[0_0_15px_rgba(212,168,83,0.08)]'
                      : 'bg-[#0E1014] border-[#22252D] opacity-80'
                  }`}
                >
                  <div className="space-y-2.5">
                    <div
                      role="button"
                      tabIndex={0}
                      data-testid={`dup-image-thumb-${item.id}`}
                      onClick={() =>
                        setLightboxState({
                          groupItems: group.items,
                          index: itemIdx,
                        })
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setLightboxState({
                            groupItems: group.items,
                            index: itemIdx,
                          });
                        }
                      }}
                      title="Click to inspect full-size with 2.5x / 4.0x Optical Loupe"
                      className="group relative aspect-video w-full rounded-md bg-black overflow-hidden border border-[#23262E] hover:border-[#D4A853] cursor-zoom-in transition-colors"
                    >
                      <img
                        src={item.previewUrl}
                        alt={item.name}
                        className="w-full h-full object-contain"
                      />
                      <div className="absolute top-2 left-2 flex flex-wrap items-center gap-1">
                        {item.isBestInGroup && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#D4A853] text-[#0B0C0E] text-[10px] font-mono font-bold shadow">
                            <Sparkles className="w-2.5 h-2.5" />
                            <span>Best / Keep</span>
                          </span>
                        )}
                        {!item.isBestInGroup && (
                          <span className="px-2 py-0.5 rounded bg-black/80 border border-white/15 text-[10px] font-mono text-[#A6A29A]">
                            Duplicate Copy
                          </span>
                        )}
                      </div>
                      <span className="opacity-0 group-hover:opacity-100 transition-opacity absolute top-2 right-2 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-black/85 border border-[#D4A853]/60 text-[10px] font-mono text-[#D4A853]">
                        <ZoomIn className="w-3 h-3" />
                        <span>Inspect</span>
                      </span>
                      <div className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/80 border border-white/10 text-[10px] font-mono text-[#ECEAE4]">
                        {item.width}×{item.height} ({item.megapixels} MP)
                      </div>
                    </div>

                    <div className="space-y-1">
                      <p
                        className="text-xs font-semibold text-[#ECEAE4] truncate"
                        title={item.relativePath}
                      >
                        {item.relativePath}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-[#A6A29A]">
                        <span>{formatBytes(item.sizeBytes)}</span>
                        <span>·</span>
                        <span className="text-[#D4A853]">
                          Sharpness: {item.sharpnessScore}/100 ({item.sharpnessTier})
                        </span>
                      </div>
                      <p className="text-[10px] font-mono text-[#6E6B64] truncate">
                        dHash: {item.dHashHex} · SHA256: {item.sha256.slice(0, 10)}…
                      </p>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-[#1F222A] flex items-center justify-between gap-2">
                    <button
                      type="button"
                      data-testid={`toggle-keep-btn-${item.id}`}
                      onClick={() => toggleKeepItem(item.id, item.keep)}
                      className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-mono font-semibold transition-colors cursor-pointer ${
                        item.keep
                          ? 'bg-emerald-500/15 border border-emerald-500/50 text-emerald-300 hover:bg-emerald-500/25'
                          : 'bg-rose-500/15 border border-rose-500/40 text-rose-300 hover:bg-rose-500/25'
                      }`}
                    >
                      {item.keep ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>KEEP FILE</span>
                        </>
                      ) : (
                        <>
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>DISCARD DUPLICATE</span>
                        </>
                      )}
                    </button>

                    <a
                      href={item.previewUrl}
                      download={item.name}
                      title="Download this individual copy"
                      className="p-1.5 rounded-md bg-[#16181E] hover:bg-[#22252E] border border-[#282B36] text-[#A6A29A] hover:text-[#ECEAE4] transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Click-to-Inspect Full-Screen Lightbox Modal with 2.5x / 4.0x Optical Loupe */}
      {lightboxState && (
        <FileImageLightboxModal
          items={lightboxState.groupItems}
          currentIndex={lightboxState.index}
          onChangeIndex={(nextIdx) =>
            setLightboxState((prev) => (prev ? { ...prev, index: nextIdx } : null))
          }
          onClose={() => setLightboxState(null)}
          keepMap={effectiveKeepMap}
          onToggleKeep={toggleKeepItem}
        />
      )}
    </div>
  );
};
