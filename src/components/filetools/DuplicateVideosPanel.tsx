import React, { useMemo, useState } from 'react';
import {
  Check,
  Film,
  FileArchive,
  FileText,
  Sparkles,
  Trash2,
  Sliders,
  ShieldCheck,
} from 'lucide-react';
import {
  type AnalyzedVideoItem,
  type DuplicateVideoGroup,
  downloadFilesAsZip,
  formatBytes,
  formatDuration,
  groupSimilarVideos,
  triggerBrowserDownload,
} from '../../utils/fileToolsMath';

interface DuplicateVideosPanelProps {
  items: AnalyzedVideoItem[];
  isAnalyzing: boolean;
  onClearAll: () => void;
}

export const DuplicateVideosPanel: React.FC<DuplicateVideosPanelProps> = ({
  items,
  isAnalyzing,
  onClearAll,
}) => {
  const [similarityThreshold, setSimilarityThreshold] = useState<number>(85);
  const [manualKeepOverrides, setManualKeepOverrides] = useState<Record<string, boolean>>({});
  const [isPackagingZip, setIsPackagingZip] = useState<boolean>(false);

  const rawGroups: DuplicateVideoGroup[] = useMemo(
    () => groupSimilarVideos(items, similarityThreshold),
    [items, similarityThreshold]
  );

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
      uniqueCount: items.length - duplicateCount,
    };
  }, [groups, items.length]);

  const toggleKeepItem = (id: string, currentKeep: boolean) => {
    setManualKeepOverrides((prev) => ({
      ...prev,
      [id]: !currentKeep,
    }));
  };

  const handleDownloadKeptZip = async () => {
    if (items.length === 0 || isPackagingZip) return;
    setIsPackagingZip(true);
    try {
      const keptFiles: Array<{ filename: string; file: File }> = [];
      for (const item of items) {
        if (!groupedItemIds.has(item.id)) {
          keptFiles.push({ filename: item.name, file: item.file });
        }
      }
      for (const g of groups) {
        for (const it of g.items) {
          if (it.keep) {
            keptFiles.push({ filename: it.name, file: it.file });
          }
        }
      }
      await downloadFilesAsZip(keptFiles, 'FrameTrace_Deduplicated_Kept_Videos.zip');
    } finally {
      setIsPackagingZip(false);
    }
  };

  const handleDownloadDeleteListTxt = () => {
    const discardItems: AnalyzedVideoItem[] = [];
    for (const g of groups) {
      for (const it of g.items) {
        if (!it.keep) discardItems.push(it);
      }
    }

    const lines: string[] = [
      '# FrameTrace Pro — Duplicate Video Clean List & Safe Delete Script',
      `# Generated: ${new Date().toISOString()}`,
      `# Frame Signature Similarity Threshold: ${similarityThreshold}%`,
      `# Total Duplicate Clips Marked for Removal: ${discardItems.length} (${formatBytes(stats.savableBytes)} savable)`,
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
    triggerBrowserDownload(blob, 'FrameTrace_Duplicate_Videos_Delete_List.txt');
  };

  return (
    <div data-testid="duplicate-videos-panel" className="space-y-5">
      {/* Control Bar */}
      <div className="p-4 sm:p-5 rounded-xl bg-[#0B0C0E] border border-[#262830] flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1.5 min-w-[240px] flex-1">
          <div className="flex items-center justify-between gap-3">
            <label
              htmlFor="dup-vid-similarity-slider"
              className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#D4A853] font-semibold"
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>3-Keyframe Signature Threshold (20% / 50% / 80%): {similarityThreshold}%</span>
            </label>
            <span className="text-[11px] font-mono text-[#A6A29A]">
              {similarityThreshold >= 95
                ? 'Exact & Near-Lossless Copies'
                : 'Matches Re-encoded / Resized Clips'}
            </span>
          </div>
          <input
            id="dup-vid-similarity-slider"
            data-testid="dup-vid-similarity-slider"
            type="range"
            min={75}
            max={100}
            step={1}
            value={similarityThreshold}
            onChange={(e) => setSimilarityThreshold(Number(e.target.value))}
            className="w-full accent-[#D4A853] cursor-pointer"
          />
          <div className="flex justify-between text-[10px] font-mono text-[#7C7972]">
            <span>75% (Heavy Compression Match)</span>
            <span>85% (Balanced Re-encode Match)</span>
            <span>100% (Exact Signature)</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div
            data-testid="dup-vid-summary-stats"
            className="px-3.5 py-2 rounded-lg bg-[#14161A] border border-[#D4A853]/35 text-xs font-mono text-[#ECEAE4]"
          >
            <span className="text-[#D4A853] font-bold">{stats.duplicateCount}</span> duplicate clips
            {' · '}
            <span className="text-emerald-400 font-bold">{formatBytes(stats.savableBytes)}</span>{' '}
            savable
            {' · '}
            <span className="text-[#A6A29A]">{stats.groupCount} clusters</span>
          </div>
        </div>
      </div>

      {/* Action Buttons Row */}
      {items.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="download-kept-videos-zip-btn"
              disabled={isPackagingZip || items.length === 0}
              onClick={handleDownloadKeptZip}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E0B765] disabled:opacity-50 text-[#0B0C0E] text-xs font-semibold transition-colors cursor-pointer shadow"
            >
              <FileArchive className="w-3.5 h-3.5" />
              <span>
                {isPackagingZip
                  ? 'Packaging ZIP...'
                  : `Download Kept Videos (.zip) (${stats.uniqueCount})`}
              </span>
            </button>

            <button
              type="button"
              data-testid="download-video-delete-script-txt-btn"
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
            <span>Clear Videos ({items.length})</span>
          </button>
        </div>
      )}

      {/* Empty or No-Duplicates State */}
      {items.length === 0 && !isAnalyzing && (
        <div className="p-4 sm:p-8 rounded-xl bg-[#0B0C0E] border border-[#22242C] text-center space-y-2">
          <Film className="w-7 h-7 text-[#D4A853] mx-auto opacity-80" />
          <p className="text-sm font-medium text-[#ECEAE4]">
            Drop video files (MP4, WebM, MOV) or a folder above to detect duplicate &amp; re-encoded
            clips
          </p>
          <p className="text-xs text-[#A6A29A] max-w-xl mx-auto">
            Samples 3 keyframes (20%, 50%, 80% timestamps) per video in-browser to compute 64-bit
            dHash visual signatures alongside duration, resolution, and SHA-256 byte verification.
          </p>
        </div>
      )}

      {items.length > 0 && groups.length === 0 && !isAnalyzing && (
        <div className="p-4 sm:p-6 rounded-xl bg-[#0B0C0E] border border-emerald-500/35 text-center space-y-1.5">
          <ShieldCheck className="w-6 h-6 text-emerald-400 mx-auto" />
          <p className="text-sm font-semibold text-emerald-300">
            0 Duplicate Video Clusters Found at {similarityThreshold}% Threshold
          </p>
          <p className="text-xs text-[#A6A29A]">
            All {items.length} analyzed video clips have distinct temporal frame signatures.
          </p>
        </div>
      )}

      {/* Duplicate Video Cluster Cards */}
      <div className="space-y-4">
        {groups.map((group, gIdx) => (
          <div
            key={group.groupId}
            data-testid={`dup-video-group-${gIdx}`}
            className="rounded-xl bg-[#0B0C0E] border border-[#262830] overflow-hidden"
          >
            <div className="px-4 py-3 bg-[#121418] border-b border-[#22242C] flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-[#D4A853]/15 border border-[#D4A853]/45 text-[11px] font-mono font-bold text-[#D4A853]">
                  VIDEO CLUSTER #{gIdx + 1} · {group.items.length} CLIPS
                </span>
                <span className="px-2 py-0.5 rounded bg-[#181B20] border border-[#2B2E38] text-[11px] font-mono text-[#ECEAE4]">
                  {group.isExactByteMatch
                    ? '100% SHA-256 Exact File Match'
                    : `${group.similarityPercent}% 3-Frame Temporal Signature Match`}
                </span>
              </div>
              <span className="text-xs font-mono text-emerald-400">
                Savable in cluster: {formatBytes(group.savableBytes)}
              </span>
            </div>

            <div className="p-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
              {group.items.map((item) => (
                <div
                  key={item.id}
                  data-testid={`dup-video-card-${item.id}`}
                  className={`rounded-lg border p-3.5 flex flex-col justify-between gap-3 transition-all ${
                    item.keep
                      ? 'bg-[#13161B] border-[#D4A853]/65 shadow-[0_0_15px_rgba(212,168,83,0.08)]'
                      : 'bg-[#0E1014] border-[#22252D] opacity-80'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        {item.isBestInGroup ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#D4A853] text-[#0B0C0E] text-[10px] font-mono font-bold">
                            <Sparkles className="w-2.5 h-2.5" />
                            <span>Best / Recommended Keep</span>
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded bg-[#1C1F26] border border-[#2E323E] text-[10px] font-mono text-amber-300">
                            Duplicate / Re-encoded Copy
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] font-mono text-[#ECEAE4] bg-[#171A21] px-2 py-0.5 rounded border border-[#272B35]">
                        {item.width}×{item.height} · {formatDuration(item.durationSec)} ·{' '}
                        {formatBytes(item.sizeBytes)}
                      </span>
                    </div>

                    {/* 3 Sampled Frame Previews (20%, 50%, 80%) */}
                    <div className="grid grid-cols-3 gap-1.5">
                      {item.framePreviews.map((thumb, idx) => (
                        <div
                          key={idx}
                          className="relative aspect-video rounded bg-black overflow-hidden border border-[#252830]"
                        >
                          <img
                            src={thumb}
                            alt={`${item.name} sample ${idx + 1}`}
                            className="w-full h-full object-cover"
                          />
                          <span className="absolute bottom-1 right-1 px-1 py-0.2 rounded bg-black/80 text-[9px] font-mono text-[#D4A853]">
                            {idx === 0 ? '20%' : idx === 1 ? '50%' : '80%'}
                          </span>
                        </div>
                      ))}
                    </div>

                    <div className="space-y-0.5">
                      <p
                        className="text-xs font-semibold text-[#ECEAE4] truncate"
                        title={item.relativePath}
                      >
                        {item.relativePath}
                      </p>
                      <p className="text-[10px] font-mono text-[#7C7972] truncate">
                        3-Frame dHashes: {item.frameHashesHex.join(' · ')}
                      </p>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-[#1F222A] flex items-center justify-between gap-2">
                    <button
                      type="button"
                      data-testid={`toggle-keep-video-btn-${item.id}`}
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
                          <span>KEEP VIDEO</span>
                        </>
                      ) : (
                        <>
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>DISCARD DUPLICATE</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
