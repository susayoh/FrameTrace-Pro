import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Clock,
  Copy,
  Film,
  FolderOpen,
  Gauge,
  Loader2,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import type {
  FileToolsClusterSnapshot,
  FileToolsScanFileSummary,
  FileToolsScanHistorySnapshot,
} from '../../types/frametrace';
import {
  loadHdFileScanSnapshot,
  renderHdPreviewDataUrl,
  saveHdFileScanSnapshot,
} from '../../utils/fileScanStorage';
import {
  type AnalyzedImageItem,
  type AnalyzedVideoItem,
  analyzeImageFilesConcurrent,
  analyzeVideoQuickSignature,
  formatBytes,
  groupSimilarImages,
  restoreAnalyzedImagesFromSnapshot,
  runConcurrentBatchPool,
} from '../../utils/fileToolsMath';
import { DuplicateImagesPanel } from './DuplicateImagesPanel';
import { DuplicateVideosPanel } from './DuplicateVideosPanel';
import { QualityAndBatchPanel } from './QualityAndBatchPanel';

type FileToolsSubMode = 'dup-images' | 'dup-videos' | 'quality-sorter' | 'batch-convert';

interface FileToolsTabProps {
  restoredSnapshot?: {
    token: number;
    scanId?: string;
    snapshot: FileToolsScanHistorySnapshot;
  } | null;
  onRecordHistoryScan?: (
    snapshot: FileToolsScanHistorySnapshot,
    scanId: string,
    sidebarThumbUrl?: string
  ) => void;
}

const IMAGE_EXTENSIONS = /\.(jpe?g|png|webp|gif|bmp|avif)$/i;
const VIDEO_EXTENSIONS = /\.(mp4|webm|mov|m4v|mkv|ogv)$/i;

/**
 * Recursively traverses FileSystemEntry trees when a user drags and drops
 * one or more folders directly from Finder / Windows Explorer.
 */
async function extractFilesFromDataTransferItems(
  items: DataTransferItemList
): Promise<File[]> {
  const collected: File[] = [];

  const readEntry = async (entry: FileSystemEntry, pathPrefix = ''): Promise<void> => {
    if (entry.isFile) {
      const fileEntry = entry as FileSystemFileEntry;
      await new Promise<void>((resolve) => {
        fileEntry.file(
          (file) => {
            if (pathPrefix && !(file as File & { webkitRelativePath?: string }).webkitRelativePath) {
              try {
                Object.defineProperty(file, 'webkitRelativePath', {
                  value: `${pathPrefix}${file.name}`,
                  configurable: true,
                });
              } catch {
                // ignore read-only property environments
              }
            }
            collected.push(file);
            resolve();
          },
          () => resolve()
        );
      });
    } else if (entry.isDirectory) {
      const dirEntry = entry as FileSystemDirectoryEntry;
      const reader = dirEntry.createReader();
      const readAllEntries = async (): Promise<FileSystemEntry[]> => {
        const all: FileSystemEntry[] = [];
        while (true) {
          const batch = await new Promise<FileSystemEntry[]>((resolve) => {
            reader.readEntries(
              (entries) => resolve(entries || []),
              () => resolve([])
            );
          });
          if (batch.length === 0) break;
          all.push(...batch);
        }
        return all;
      };
      const children = await readAllEntries();
      for (const child of children) {
        await readEntry(child, `${pathPrefix}${dirEntry.name}/`);
      }
    }
  };

  const entries: FileSystemEntry[] = [];
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const webkitEntry =
      typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null;
    if (webkitEntry) {
      entries.push(webkitEntry);
    }
  }

  if (entries.length > 0) {
    for (const entry of entries) {
      await readEntry(entry);
    }
  }

  return collected;
}

/**
 * Builds both a lightweight localStorage-safe metadata snapshot (0 bulky base64 strings in localStorage)
 * and an HD IndexedDB payload (up to 30 duplicate clusters + top 12 quality previews rendered at 1280px @ 0.88 quality).
 */
async function buildAndPersistHdFileScanSnapshot(
  scanId: string,
  items: AnalyzedImageItem[],
  thresholdPercent = 90
): Promise<{
  lightweightSnapshot: FileToolsScanHistorySnapshot;
  sidebarThumbUrl: string;
}> {
  let detectedRootFolder = '';
  for (const it of items) {
    if (it.relativePath && it.relativePath.includes('/')) {
      const candidate = it.relativePath.split('/')[0].trim();
      if (candidate) {
        detectedRootFolder = candidate;
        break;
      }
    }
  }

  const title = detectedRootFolder
    ? `${detectedRootFolder} (${items.length} files)`
    : `Batch Scan (${items.length} ${items.length === 1 ? 'file' : 'files'})`;

  const totalSizeBytes = items.reduce((acc, it) => acc + it.sizeBytes, 0);
  const groups = groupSimilarImages(items, thresholdPercent);

  let duplicatesFound = 0;
  let savableBytes = 0;
  for (const g of groups) {
    for (const it of g.items) {
      if (!it.keep) {
        duplicatesFound++;
        savableBytes += it.sizeBytes;
      }
    }
  }

  const topClusters = groups.slice(0, 30);
  const sortedBySharpness = [...items].sort((a, b) => b.sharpnessScore - a.sharpnessScore);
  const topQualitySelection =
    sortedBySharpness.length <= 12
      ? sortedBySharpness
      : [...sortedBySharpness.slice(0, 6), ...sortedBySharpness.slice(-6)];

  // Collect unique items that need crisp 1280px @ 0.88 HD previews in IndexedDB
  const uniqueTargetMap = new Map<string, AnalyzedImageItem>();
  for (const g of topClusters) {
    for (const it of g.items) {
      uniqueTargetMap.set(it.id, it);
    }
  }
  for (const it of topQualitySelection) {
    uniqueTargetMap.set(it.id, it);
  }

  const hdPreviewById = new Map<string, string>();
  const uniqueTargets = Array.from(uniqueTargetMap.values());

  await runConcurrentBatchPool(
    uniqueTargets,
    async (it) => {
      if (it.file) {
        try {
          const hdUrl = await renderHdPreviewDataUrl(it.file, 1280, 0.88);
          if (hdUrl) {
            hdPreviewById.set(it.id, hdUrl);
            return;
          }
        } catch {
          // fallback below
        }
      }
      hdPreviewById.set(it.id, it.tinyThumbDataUrl || it.previewUrl || '');
    },
    { concurrency: 4 }
  );

  const toLightweightSummary = (it: AnalyzedImageItem): FileToolsScanFileSummary => ({
    id: it.id,
    name: it.name,
    relativePath: it.relativePath,
    width: it.width,
    height: it.height,
    megapixels: it.megapixels,
    sizeBytes: it.sizeBytes,
    sharpnessScore: it.sharpnessScore,
    sharpnessTier: it.sharpnessTier,
    sha256: it.sha256,
    dHashHex: it.dHashHex,
    dHashBinary: it.dHashBinary,
    dHash256: it.dHash256,
    centerDHash: it.centerDHash,
    colorHist: it.colorHist,
    isBest: Boolean(it.isBestInGroup),
    keep: it.keep,
    // Keep localStorage completely free of base64 image strings!
    thumbnailDataUrl: '',
  });

  const toHdSummary = (it: AnalyzedImageItem): FileToolsScanFileSummary => ({
    ...toLightweightSummary(it),
    thumbnailDataUrl: hdPreviewById.get(it.id) || it.tinyThumbDataUrl || '',
  });

  const lightweightClusters: FileToolsClusterSnapshot[] = topClusters.map((g) => ({
    groupId: g.groupId,
    maxSimilarityPercent: g.maxSimilarityPercent,
    isExactByteMatch: g.isExactByteMatch,
    savableBytes: g.savableBytes,
    items: g.items.map(toLightweightSummary),
  }));

  const hdClusters: FileToolsClusterSnapshot[] = topClusters.map((g) => ({
    groupId: g.groupId,
    maxSimilarityPercent: g.maxSimilarityPercent,
    isExactByteMatch: g.isExactByteMatch,
    savableBytes: g.savableBytes,
    items: g.items.map(toHdSummary),
  }));

  const lightweightTopQuality = topQualitySelection.map(toLightweightSummary);
  const hdTopQuality = topQualitySelection.map(toHdSummary);

  // Persist crisp 1280px @ 0.88 HD previews into IndexedDB
  await saveHdFileScanSnapshot(scanId, {
    clusterSnapshots: hdClusters,
    topQualityFiles: hdTopQuality,
  });

  const firstRepresentative =
    topClusters[0]?.items?.[0] || topQualitySelection[0] || items[0];
  const sidebarThumbUrl =
    firstRepresentative?.tinyThumbDataUrl || '/sample/frames/doomsday_1.jpg';

  return {
    lightweightSnapshot: {
      sourceType: 'filetools',
      title,
      fileCount: items.length,
      totalSizeBytes,
      duplicatesFound,
      savableBytes,
      timestamp: new Date().toISOString(),
      clusterSnapshots: lightweightClusters,
      topQualityFiles: lightweightTopQuality,
    },
    sidebarThumbUrl,
  };
}

export const FileToolsTab: React.FC<FileToolsTabProps> = ({
  restoredSnapshot,
  onRecordHistoryScan,
}) => {
  const [activeSubMode, setActiveSubMode] = useState<FileToolsSubMode>('dup-images');
  const [imageItems, setImageItems] = useState<AnalyzedImageItem[]>([]);
  const [videoItems, setVideoItems] = useState<AnalyzedVideoItem[]>([]);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [isHydratingHdSnapshot, setIsHydratingHdSnapshot] = useState<boolean>(false);
  const [scanProgress, setScanProgress] = useState<{
    done: number;
    total: number;
    currentName: string;
  }>({ done: 0, total: 0, currentName: '' });
  const [isDragOver, setIsDragOver] = useState<boolean>(false);
  const [activeRestoredSnapshot, setActiveRestoredSnapshot] =
    useState<FileToolsScanHistorySnapshot | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const scanAbortControllerRef = useRef<AbortController | null>(null);
  const imageItemsRef = useRef<AnalyzedImageItem[]>(imageItems);
  imageItemsRef.current = imageItems;

  // Hydrate saved scan snapshot from IndexedDB (1280px @ 0.88 HD) when user clicks a FILE SCAN item in PAST TRACES
  useEffect(() => {
    if (!restoredSnapshot?.snapshot) return;
    let cancelled = false;
    const baseSnap = restoredSnapshot.snapshot;
    const scanId = restoredSnapshot.scanId || '';

    setIsHydratingHdSnapshot(true);
    setActiveSubMode('dup-images');

    (async () => {
      const hdRecord = scanId ? await loadHdFileScanSnapshot(scanId) : null;
      if (cancelled) return;

      const hydratedSnap: FileToolsScanHistorySnapshot = hdRecord
        ? {
            ...baseSnap,
            clusterSnapshots:
              hdRecord.clusterSnapshots?.length > 0
                ? hdRecord.clusterSnapshots
                : baseSnap.clusterSnapshots,
            topQualityFiles:
              hdRecord.topQualityFiles?.length > 0
                ? hdRecord.topQualityFiles
                : baseSnap.topQualityFiles,
          }
        : baseSnap;

      const restoredItems = restoreAnalyzedImagesFromSnapshot(hydratedSnap);
      setImageItems((prev) => {
        for (const it of prev) {
          if (!it.isRestoredSnapshot) URL.revokeObjectURL(it.previewUrl);
        }
        return restoredItems;
      });
      setActiveRestoredSnapshot(hydratedSnap);
      setIsHydratingHdSnapshot(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [restoredSnapshot]);

  const handleCancelScan = useCallback(() => {
    scanAbortControllerRef.current?.abort();
    setIsAnalyzing(false);
    setScanProgress({ done: 0, total: 0, currentName: '' });
  }, []);

  const ingestFiles = useCallback(
    async (rawFiles: File[]) => {
      if (!rawFiles || rawFiles.length === 0) return;

      const desktopApi = typeof window !== 'undefined' ? window.frametraceDesktop : undefined;
      if (desktopApi?.isDesktop && typeof desktopApi.getPathForFile === 'function') {
        for (const f of rawFiles) {
          const annotated = f as File & { frametraceFullPath?: string };
          if (!annotated.frametraceFullPath) {
            const osPath = desktopApi.getPathForFile(f);
            if (osPath) {
              try {
                Object.defineProperty(f, 'frametraceFullPath', {
                  value: osPath,
                  configurable: true,
                });
              } catch {
                // ignore if read-only
              }
            }
          }
        }
      }

      const imgFiles = rawFiles.filter(
        (f) => f.type.startsWith('image/') || IMAGE_EXTENSIONS.test(f.name)
      );
      const vidFiles = rawFiles.filter(
        (f) => f.type.startsWith('video/') || VIDEO_EXTENSIONS.test(f.name)
      );

      if (imgFiles.length === 0 && vidFiles.length === 0) return;

      // Auto-switch sub-tab if user only dropped videos while on an image tab
      if (vidFiles.length > 0 && imgFiles.length === 0) {
        setActiveSubMode('dup-videos');
      }

      scanAbortControllerRef.current?.abort();
      const controller = new AbortController();
      scanAbortControllerRef.current = controller;

      setIsAnalyzing(true);
      setActiveRestoredSnapshot(null);

      try {
        if (imgFiles.length > 0) {
          setScanProgress({
            done: 0,
            total: imgFiles.length,
            currentName: imgFiles[0]?.name || '',
          });

          const analyzedImgs = await analyzeImageFilesConcurrent(imgFiles, {
            concurrency: 4,
            signal: controller.signal,
            onProgress: (done, total, currentName) => {
              if (!controller.signal.aborted) {
                setScanProgress({ done, total, currentName });
              }
            },
          });

          if (analyzedImgs.length > 0 && !controller.signal.aborted) {
            const livePrev = imageItemsRef.current.filter((it) => !it.isRestoredSnapshot);
            const combined = [...livePrev, ...analyzedImgs];
            setImageItems(combined);

            if (onRecordHistoryScan) {
              const scanId = `filescan_${Date.now()}`;
              void (async () => {
                try {
                  const { lightweightSnapshot, sidebarThumbUrl } =
                    await buildAndPersistHdFileScanSnapshot(scanId, combined, 90);
                  onRecordHistoryScan(lightweightSnapshot, scanId, sidebarThumbUrl);
                } catch {
                  // ignore snapshot generation errors
                }
              })();
            }
          }
        }

        if (vidFiles.length > 0 && !controller.signal.aborted) {
          setScanProgress({
            done: 0,
            total: vidFiles.length,
            currentName: vidFiles[0]?.name || '',
          });

          const analyzedVids = await runConcurrentBatchPool(
            vidFiles,
            (file) => analyzeVideoQuickSignature(file),
            {
              concurrency: 2,
              signal: controller.signal,
              getItemName: (f) => f.name,
              onProgress: (done, total, currentName) => {
                if (!controller.signal.aborted) {
                  setScanProgress({ done, total, currentName });
                }
              },
            }
          );

          if (analyzedVids.length > 0 && !controller.signal.aborted) {
            setVideoItems((prev) => [...prev, ...analyzedVids]);
          }
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsAnalyzing(false);
          setScanProgress({ done: 0, total: 0, currentName: '' });
        }
      }
    },
    [onRecordHistoryScan]
  );

  const handleDrop = useCallback(
    async (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragOver(false);

      if (e.dataTransfer.items && e.dataTransfer.items.length > 0) {
        const extracted = await extractFilesFromDataTransferItems(e.dataTransfer.items);
        if (extracted.length > 0) {
          await ingestFiles(extracted);
          return;
        }
      }

      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        await ingestFiles(Array.from(e.dataTransfer.files));
      }
    },
    [ingestFiles]
  );

  const handleSelectFolderClick = useCallback(async () => {
    const desktopApi = typeof window !== 'undefined' ? window.frametraceDesktop : undefined;
    if (desktopApi?.isDesktop && typeof desktopApi.pickMediaFolder === 'function') {
      setIsAnalyzing(true);
      setScanProgress({ done: 0, total: 0, currentName: 'Selecting folder...' });
      try {
        const picked = await desktopApi.pickMediaFolder();
        if (!picked || picked.canceled || !Array.isArray(picked.files) || picked.files.length === 0) {
          setIsAnalyzing(false);
          setScanProgress({ done: 0, total: 0, currentName: '' });
          return;
        }

        const convertedFiles: File[] = [];
        for (const entry of picked.files) {
          let bytes: Uint8Array | null = null;
          if (entry.data instanceof Uint8Array) {
            bytes = entry.data;
          } else if (entry.data && ArrayBuffer.isView(entry.data)) {
            const view = entry.data as ArrayBufferView;
            bytes = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
          } else if (typeof entry.bufferBase64 === 'string' && entry.bufferBase64.length > 0) {
            const binary = atob(entry.bufferBase64);
            bytes = new Uint8Array(binary.length);
            for (let i = 0; i < binary.length; i++) {
              bytes[i] = binary.charCodeAt(i);
            }
          }
          if (!bytes) continue;

          const file = new File([bytes as unknown as BlobPart], entry.name, {
            type: entry.mimeType || 'application/octet-stream',
          });
          if (entry.relativePath) {
            try {
              Object.defineProperty(file, 'webkitRelativePath', {
                value: entry.relativePath,
                configurable: true,
              });
            } catch {
              // ignore read-only property environments
            }
          }
          if (entry.fullPath) {
            try {
              Object.defineProperty(file, 'frametraceFullPath', {
                value: entry.fullPath,
                configurable: true,
              });
            } catch {
              // ignore read-only property environments
            }
          }
          convertedFiles.push(file);
        }

        if (convertedFiles.length > 0) {
          await ingestFiles(convertedFiles);
        } else {
          setIsAnalyzing(false);
          setScanProgress({ done: 0, total: 0, currentName: '' });
        }
      } catch {
        setIsAnalyzing(false);
        setScanProgress({ done: 0, total: 0, currentName: '' });
      }
      return;
    }

    folderInputRef.current?.click();
  }, [ingestFiles]);

  const handleRemoveTrashedImages = useCallback((trashedIds: string[]) => {
    if (!trashedIds || trashedIds.length === 0) return;
    const idSet = new Set(trashedIds);
    setImageItems((prev) => {
      const remaining: AnalyzedImageItem[] = [];
      for (const it of prev) {
        if (idSet.has(it.id)) {
          if (!it.isRestoredSnapshot && it.previewUrl.startsWith('blob:')) {
            URL.revokeObjectURL(it.previewUrl);
          }
        } else {
          remaining.push(it);
        }
      }
      return remaining;
    });
  }, []);

  const handleClearImages = useCallback(() => {
    setImageItems((prev) => {
      for (const it of prev) {
        if (!it.isRestoredSnapshot) URL.revokeObjectURL(it.previewUrl);
      }
      return [];
    });
    setActiveRestoredSnapshot(null);
  }, []);

  const handleClearVideos = useCallback(() => {
    setVideoItems([]);
  }, []);

  const totalBytesLoaded = activeRestoredSnapshot
    ? activeRestoredSnapshot.totalSizeBytes
    : imageItems.reduce((acc, i) => acc + i.sizeBytes, 0) +
      videoItems.reduce((acc, v) => acc + v.sizeBytes, 0);

  const scanPercent =
    scanProgress.total > 0
      ? Math.min(100, Math.round((scanProgress.done / scanProgress.total) * 100))
      : 0;

  return (
    <section
      data-testid="file-tools-tab"
      className="rounded-2xl bg-[#0B0C0E] border border-[#24262E] p-4 sm:p-6 space-y-6 shadow-xl"
    >
      {/* Top Header & 100% Local Privacy Guarantee Badge */}
      <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#1E2028]">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2 py-0.5 rounded bg-[#D4A853]/15 border border-[#D4A853]/45 text-[10px] font-mono font-bold uppercase tracking-wider text-[#D4A853]">
              100% CLIENT-SIDE MEDIA ENGINE
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/35 text-[10px] font-mono text-emerald-300">
              <ShieldCheck className="w-3 h-3" />
              <span>0 Bytes Uploaded · 4× Concurrent Pool · HD IndexedDB Vault</span>
            </span>
          </div>
          <h2 className="text-lg sm:text-xl font-serif-editorial font-semibold text-[#ECEAE4]">
            Local File Deduplicator, Blur Sorter &amp; Metadata Scrubber
          </h2>
          <p className="text-xs text-[#A6A29A] max-w-2xl">
            Scan entire folders for exact or visually duplicate photos and videos, rank image
            sharpness via Laplacian edge energy, or batch-convert &amp; strip EXIF/GPS metadata
            entirely inside your browser.
          </p>
        </div>

        {(imageItems.length > 0 || videoItems.length > 0) && (
          <div className="px-3 py-1.5 rounded-lg bg-[#13151A] border border-[#262932] text-xs font-mono text-[#ECEAE4]">
            Loaded:{' '}
            <strong className="text-[#D4A853]">
              {activeRestoredSnapshot ? activeRestoredSnapshot.fileCount : imageItems.length}
            </strong>{' '}
            images · <strong className="text-[#D4A853]">{videoItems.length}</strong> videos (
            {formatBytes(totalBytesLoaded)})
          </div>
        )}
      </div>

      {/* Saved Scan Snapshot Notice Banner when restored from PAST TRACES */}
      {(activeRestoredSnapshot || isHydratingHdSnapshot) && (
        <div
          data-testid="filetools-restored-snapshot-banner"
          className="px-4 py-3 rounded-xl bg-[#D4A853]/10 border border-[#D4A853]/45 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5 text-xs text-[#ECEAE4]">
            {isHydratingHdSnapshot ? (
              <Loader2 className="w-4 h-4 text-[#D4A853] shrink-0 animate-spin" />
            ) : (
              <Clock className="w-4 h-4 text-[#D4A853] shrink-0" />
            )}
            <span>
              {isHydratingHdSnapshot ? (
                <strong className="text-[#D4A853] font-mono">
                  Hydrating HD 1280p Scan Snapshot from IndexedDB...
                </strong>
              ) : (
                <>
                  <strong className="text-[#D4A853] font-mono">
                    Viewing Saved HD Scan Snapshot ({activeRestoredSnapshot?.title})
                  </strong>{' '}
                  — Drop folder again to export full-res files. (
                  {activeRestoredSnapshot?.duplicatesFound} duplicates ·{' '}
                  {formatBytes(activeRestoredSnapshot?.savableBytes || 0)} savable)
                </>
              )}
            </span>
          </div>
          {!isHydratingHdSnapshot && (
            <button
              type="button"
              onClick={handleClearImages}
              className="px-2.5 py-1 rounded bg-[#151820] hover:bg-[#1E222D] border border-[#2D313E] text-[11px] font-mono text-[#A6A29A] hover:text-[#ECEAE4] transition-colors cursor-pointer"
            >
              Dismiss Snapshot
            </button>
          )}
        </div>
      )}

      {/* 4-Tool Sub-Mode Switcher */}
      <div
        role="tablist"
        aria-label="File Tools utilities"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 p-1.5 rounded-xl bg-[#111318] border border-[#23262F]"
      >
        <button
          type="button"
          role="tab"
          data-testid="filetools-mode-dup-images"
          aria-selected={activeSubMode === 'dup-images'}
          onClick={() => setActiveSubMode('dup-images')}
          className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
            activeSubMode === 'dup-images'
              ? 'bg-[#D4A853] text-[#0B0C0E] font-bold shadow'
              : 'text-[#A6A29A] hover:text-[#ECEAE4] hover:bg-[#171A21]'
          }`}
        >
          <Copy className="w-3.5 h-3.5 shrink-0" />
          <span>
            Duplicate Images (
            {activeRestoredSnapshot ? activeRestoredSnapshot.fileCount : imageItems.length})
          </span>
        </button>

        <button
          type="button"
          role="tab"
          data-testid="filetools-mode-dup-videos"
          aria-selected={activeSubMode === 'dup-videos'}
          onClick={() => setActiveSubMode('dup-videos')}
          className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
            activeSubMode === 'dup-videos'
              ? 'bg-[#D4A853] text-[#0B0C0E] font-bold shadow'
              : 'text-[#A6A29A] hover:text-[#ECEAE4] hover:bg-[#171A21]'
          }`}
        >
          <Film className="w-3.5 h-3.5 shrink-0" />
          <span>Duplicate Videos ({videoItems.length})</span>
        </button>

        <button
          type="button"
          role="tab"
          data-testid="filetools-mode-quality-sorter"
          aria-selected={activeSubMode === 'quality-sorter'}
          onClick={() => setActiveSubMode('quality-sorter')}
          className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
            activeSubMode === 'quality-sorter'
              ? 'bg-[#D4A853] text-[#0B0C0E] font-bold shadow'
              : 'text-[#A6A29A] hover:text-[#ECEAE4] hover:bg-[#171A21]'
          }`}
        >
          <Gauge className="w-3.5 h-3.5 shrink-0" />
          <span>Blur &amp; Quality Sorter</span>
        </button>

        <button
          type="button"
          role="tab"
          data-testid="filetools-mode-batch-convert"
          aria-selected={activeSubMode === 'batch-convert'}
          onClick={() => setActiveSubMode('batch-convert')}
          className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
            activeSubMode === 'batch-convert'
              ? 'bg-[#D4A853] text-[#0B0C0E] font-bold shadow'
              : 'text-[#A6A29A] hover:text-[#ECEAE4] hover:bg-[#171A21]'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5 shrink-0" />
          <span>Batch Convert &amp; Strip Metadata</span>
        </button>
      </div>

      {/* Unified Multi-File & Folder (webkitdirectory) Drag-and-Drop Dropzone */}
      <div
        data-testid="filetools-dropzone"
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDragOver(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDragOver(false);
        }}
        onDrop={handleDrop}
        className={`rounded-xl border-2 border-dashed p-5 sm:p-6 transition-all space-y-4 ${
          isDragOver
            ? 'border-[#D4A853] bg-[#D4A853]/10'
            : 'border-[#2A2D38] bg-[#101217] hover:border-[#D4A853]/60'
        }`}
      >
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 text-center sm:text-left">
            <div className="w-11 h-11 rounded-xl bg-[#D4A853]/15 border border-[#D4A853]/40 flex items-center justify-center text-[#D4A853] shrink-0 mx-auto sm:mx-0">
              {isAnalyzing ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <Upload className="w-5 h-5" />
              )}
            </div>
            <div className="space-y-0.5">
              <p className="text-xs sm:text-sm font-semibold text-[#ECEAE4]">
                {isAnalyzing
                  ? `Scanning ${scanProgress.done} / ${scanProgress.total} files (${scanPercent}%)...`
                  : 'Drag & drop files or entire folders here'}
              </p>
              <p className="text-xs text-[#A6A29A]">
                {isAnalyzing && scanProgress.currentName
                  ? `Current file: ${scanProgress.currentName}`
                  : 'Supports JPEG, PNG, WebP, GIF, AVIF, MP4, WebM, MOV — recursive folder scanning supported.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2.5 shrink-0">
            {/* Hidden multi-file picker */}
            <input
              ref={fileInputRef}
              data-testid="filetools-file-input"
              type="file"
              multiple
              accept={
                activeSubMode === 'dup-videos'
                  ? 'video/*,.mp4,.webm,.mov,.mkv'
                  : 'image/*,video/*,.jpg,.jpeg,.png,.webp,.gif,.avif,.mp4,.webm,.mov'
              }
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  void ingestFiles(Array.from(e.target.files));
                  e.target.value = '';
                }
              }}
              className="hidden"
            />

            {/* Hidden folder picker (webkitdirectory) */}
            <input
              ref={(el) => {
                folderInputRef.current = el;
                if (el) {
                  el.setAttribute('webkitdirectory', '');
                  el.setAttribute('directory', '');
                }
              }}
              data-testid="filetools-folder-input"
              type="file"
              multiple
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  void ingestFiles(Array.from(e.target.files));
                  e.target.value = '';
                }
              }}
              className="hidden"
            />

            {isAnalyzing ? (
              <button
                type="button"
                data-testid="filetools-cancel-scan-btn"
                onClick={handleCancelScan}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/50 text-rose-200 text-xs font-mono font-semibold transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Cancel Scan</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  data-testid="filetools-select-files-btn"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E0B765] text-[#0B0C0E] text-xs font-semibold transition-colors cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Select Files</span>
                </button>

                <button
                  type="button"
                  data-testid="filetools-select-folder-btn"
                  onClick={() => {
                    void handleSelectFolderClick();
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#161920] hover:bg-[#1E222B] border border-[#D4A853]/45 text-[#ECEAE4] text-xs font-mono transition-colors cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5 text-[#D4A853]" />
                  <span>Scan Entire Folder</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Crisp Live Progress Bar during Folder / Batch Scan */}
        {isAnalyzing && scanProgress.total > 0 && (
          <div data-testid="filetools-scan-progress-bar" className="space-y-1.5 pt-2 border-t border-[#1E222B]">
            <div className="flex items-center justify-between text-[11px] font-mono text-[#D4A853]">
              <span>
                Scanning {scanProgress.done} / {scanProgress.total} files...
              </span>
              <span>{scanPercent}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-[#1A1D26] overflow-hidden">
              <div
                style={{ width: `${scanPercent}%` }}
                className="h-full bg-[#D4A853] transition-all duration-150"
              />
            </div>
          </div>
        )}
      </div>

      {/* Active Utility Workspace — kept mounted so switching sub-tabs never loses progress */}
      <div className={activeSubMode === 'dup-images' ? 'block' : 'hidden'}>
        <DuplicateImagesPanel
          items={imageItems}
          isAnalyzing={isAnalyzing || isHydratingHdSnapshot}
          onClearAll={handleClearImages}
          onRemoveTrashedItems={handleRemoveTrashedImages}
          restoredClusters={activeRestoredSnapshot?.clusterSnapshots}
          isRestoredSnapshotView={Boolean(activeRestoredSnapshot)}
        />
      </div>

      <div className={activeSubMode === 'dup-videos' ? 'block' : 'hidden'}>
        <DuplicateVideosPanel
          items={videoItems}
          isAnalyzing={isAnalyzing}
          onClearAll={handleClearVideos}
        />
      </div>

      <div className={activeSubMode === 'quality-sorter' ? 'block' : 'hidden'}>
        <QualityAndBatchPanel
          mode="quality"
          items={imageItems}
          isAnalyzing={isAnalyzing || isHydratingHdSnapshot}
          onClearAll={handleClearImages}
        />
      </div>

      <div className={activeSubMode === 'batch-convert' ? 'block' : 'hidden'}>
        <QualityAndBatchPanel
          mode="batch"
          items={imageItems}
          isAnalyzing={isAnalyzing || isHydratingHdSnapshot}
          onClearAll={handleClearImages}
        />
      </div>
    </section>
  );
};
