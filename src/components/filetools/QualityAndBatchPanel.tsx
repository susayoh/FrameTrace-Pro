import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  Download,
  FileArchive,
  Gauge,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  type AnalyzedImageItem,
  type ProcessedBatchImageResult,
  downloadFilesAsZip,
  formatBytes,
  processImagesCanvasConcurrent,
} from '../../utils/fileToolsMath';
import { FileImageLightboxModal, type LightboxImageItem } from './FileImageLightboxModal';

interface QualityAndBatchPanelProps {
  mode: 'quality' | 'batch';
  items: AnalyzedImageItem[];
  isAnalyzing: boolean;
  onClearAll: () => void;
}

export const QualityAndBatchPanel: React.FC<QualityAndBatchPanelProps> = ({
  mode,
  items,
  isAnalyzing,
  onClearAll,
}) => {
  // --- Mode A: Blur & Quality Sorter State ---
  const [sortOrder, setSortOrder] = useState<'sharpest' | 'blurriest'>('sharpest');
  const [tierFilter, setTierFilter] = useState<
    'all' | 'Razor Sharp' | 'Clear' | 'Soft' | 'Blurry'
  >('all');
  const [minSharpnessCutoff, setMinSharpnessCutoff] = useState<number>(28);
  const [isExportingQualityZip, setIsExportingQualityZip] = useState<boolean>(false);

  // --- Mode B: Batch Convert & EXIF Scrubber State ---
  const [targetFormat, setTargetFormat] = useState<'image/webp' | 'image/jpeg' | 'image/png'>(
    'image/webp'
  );
  const [qualityPercent, setQualityPercent] = useState<number>(85);
  const [maxWidthOption, setMaxWidthOption] = useState<number>(0); // 0 = Original
  const [processedResults, setProcessedResults] = useState<ProcessedBatchImageResult[]>([]);
  const [isBatchProcessing, setIsBatchProcessing] = useState<boolean>(false);
  const [batchProgress, setBatchProgress] = useState<{
    done: number;
    total: number;
    currentName: string;
  }>({ done: 0, total: 0, currentName: '' });
  const [isExportingBatchZip, setIsExportingBatchZip] = useState<boolean>(false);
  const batchAbortControllerRef = useRef<AbortController | null>(null);

  // --- Lightbox Viewer State ---
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const liveFiles = useMemo(
    () => items.map((it) => it.file).filter((f): f is File => Boolean(f)),
    [items]
  );

  // Automatically process live before/after file size savings when in 'batch' mode using 4-worker pool
  useEffect(() => {
    if (mode !== 'batch') return;
    if (liveFiles.length === 0) {
      setProcessedResults((prev) => {
        for (const r of prev) URL.revokeObjectURL(r.previewUrl);
        return [];
      });
      setIsBatchProcessing(false);
      return;
    }

    batchAbortControllerRef.current?.abort();
    const controller = new AbortController();
    batchAbortControllerRef.current = controller;

    setIsBatchProcessing(true);
    setBatchProgress({
      done: 0,
      total: liveFiles.length,
      currentName: liveFiles[0]?.name || '',
    });

    (async () => {
      const results = await processImagesCanvasConcurrent(
        liveFiles,
        {
          format: targetFormat,
          quality: qualityPercent / 100,
          maxWidth: maxWidthOption > 0 ? maxWidthOption : undefined,
        },
        {
          concurrency: 4,
          signal: controller.signal,
          onProgress: (done, total, currentName) => {
            if (!controller.signal.aborted) {
              setBatchProgress({ done, total, currentName });
            }
          },
        }
      );

      if (!controller.signal.aborted) {
        setProcessedResults((prev) => {
          for (const r of prev) URL.revokeObjectURL(r.previewUrl);
          return results;
        });
        setIsBatchProcessing(false);
      }
    })();

    return () => {
      controller.abort();
    };
  }, [mode, liveFiles, targetFormat, qualityPercent, maxWidthOption]);

  const handleCancelBatchConvert = () => {
    batchAbortControllerRef.current?.abort();
    setIsBatchProcessing(false);
  };

  // Sorted and filtered images for Blur & Quality Sorter
  const sortedQualityItems = useMemo(() => {
    const filtered = items.filter((item) => {
      if (tierFilter !== 'all' && item.sharpnessTier !== tierFilter) return false;
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortOrder === 'sharpest') {
        return b.sharpnessScore - a.sharpnessScore || b.width * b.height - a.width * a.height;
      }
      return a.sharpnessScore - b.sharpnessScore || a.width * a.height - b.width * b.height;
    });
  }, [items, sortOrder, tierFilter]);

  const passingSharpItems = useMemo(
    () => items.filter((it) => it.sharpnessScore >= minSharpnessCutoff && Boolean(it.file)),
    [items, minSharpnessCutoff]
  );

  const handleExportSharpOnlyZip = async () => {
    if (passingSharpItems.length === 0 || isExportingQualityZip) return;
    setIsExportingQualityZip(true);
    try {
      await downloadFilesAsZip(
        passingSharpItems
          .filter((it): it is AnalyzedImageItem & { file: File } => Boolean(it.file))
          .map((it) => ({ filename: it.name, file: it.file })),
        `FrameTrace_Sharp_Images_Score_${minSharpnessCutoff}+.zip`
      );
    } finally {
      setIsExportingQualityZip(false);
    }
  };

  // Batch conversion summary telemetry
  const batchStats = useMemo(() => {
    const totalBefore = processedResults.reduce((acc, r) => acc + r.originalSizeBytes, 0);
    const totalAfter = processedResults.reduce((acc, r) => acc + r.outputSizeBytes, 0);
    const savedBytes = totalBefore - totalAfter;
    const savedPercent =
      totalBefore > 0 ? Math.round(((totalBefore - totalAfter) / totalBefore) * 100) : 0;
    return {
      totalBefore,
      totalAfter,
      savedBytes,
      savedPercent,
    };
  }, [processedResults]);

  const batchLightboxItems: LightboxImageItem[] = useMemo(
    () =>
      processedResults.map((res) => ({
        id: res.id,
        name: res.outputFilename,
        relativePath: res.outputFilename,
        previewUrl: res.previewUrl,
        width: res.width,
        height: res.height,
        sizeBytes: res.outputSizeBytes,
      })),
    [processedResults]
  );

  const handleExportBatchZip = async () => {
    if (processedResults.length === 0 || isExportingBatchZip) return;
    setIsExportingBatchZip(true);
    try {
      await downloadFilesAsZip(
        processedResults.map((r) => ({
          filename: r.outputFilename,
          data: r.outputBytes,
        })),
        'FrameTrace_Clean_Converted_NoEXIF.zip'
      );
    } finally {
      setIsExportingBatchZip(false);
    }
  };

  const getSharpnessBadgeClasses = (tier: AnalyzedImageItem['sharpnessTier']) => {
    switch (tier) {
      case 'Razor Sharp':
        return 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300';
      case 'Clear':
        return 'bg-[#D4A853]/20 border-[#D4A853]/50 text-[#D4A853]';
      case 'Soft':
        return 'bg-amber-500/20 border-amber-500/50 text-amber-300';
      case 'Blurry':
      default:
        return 'bg-rose-500/20 border-rose-500/50 text-rose-300';
    }
  };

  // ============================================================================
  // RENDER MODE A: BLUR & QUALITY SORTER
  // ============================================================================
  if (mode === 'quality') {
    return (
      <div data-testid="blur-quality-sorter-panel" className="space-y-5">
        <div className="p-4 sm:p-5 rounded-xl bg-[#0B0C0E] border border-[#262830] flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              data-testid="sort-sharpest-btn"
              onClick={() => setSortOrder('sharpest')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono border transition-colors cursor-pointer ${
                sortOrder === 'sharpest'
                  ? 'bg-[#D4A853] border-[#D4A853] text-[#0B0C0E] font-bold'
                  : 'bg-[#14161A] border-[#262830] text-[#A6A29A] hover:text-[#ECEAE4]'
              }`}
            >
              <ArrowDownWideNarrow className="w-3.5 h-3.5" />
              <span>Sharpest → Blurriest</span>
            </button>

            <button
              type="button"
              data-testid="sort-blurriest-btn"
              onClick={() => setSortOrder('blurriest')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono border transition-colors cursor-pointer ${
                sortOrder === 'blurriest'
                  ? 'bg-[#D4A853] border-[#D4A853] text-[#0B0C0E] font-bold'
                  : 'bg-[#14161A] border-[#262830] text-[#A6A29A] hover:text-[#ECEAE4]'
              }`}
            >
              <ArrowUpNarrowWide className="w-3.5 h-3.5" />
              <span>Blurriest → Sharpest</span>
            </button>

            {/* Quick Tier Filter */}
            <div className="flex flex-wrap items-center gap-1 pl-1">
              {(['all', 'Razor Sharp', 'Clear', 'Soft', 'Blurry'] as const).map((tier) => (
                <button
                  key={tier}
                  type="button"
                  onClick={() => setTierFilter(tier)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-mono border transition-colors cursor-pointer ${
                    tierFilter === tier
                      ? 'bg-[#1E212B] border-[#D4A853] text-[#D4A853] font-semibold'
                      : 'bg-[#121418] border-[#23262F] text-[#A6A29A] hover:text-[#ECEAE4]'
                  }`}
                >
                  {tier === 'all' ? `All (${items.length})` : tier}
                </button>
              ))}
            </div>
          </div>

          {/* Minimum Sharpness Export Filter */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 text-xs font-mono text-[#ECEAE4]">
              <span>Min Sharpness Cutoff:</span>
              <input
                type="number"
                min={0}
                max={95}
                value={minSharpnessCutoff}
                onChange={(e) => setMinSharpnessCutoff(Number(e.target.value) || 0)}
                className="w-16 px-2 py-1 rounded bg-[#14161A] border border-[#2D313B] text-[#D4A853] font-bold text-center"
              />
            </div>

            {items.length > 0 && (
              <button
                type="button"
                data-testid="export-sharp-images-zip-btn"
                disabled={passingSharpItems.length === 0 || isExportingQualityZip}
                onClick={handleExportSharpOnlyZip}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E0B765] disabled:opacity-45 text-[#0B0C0E] text-xs font-semibold transition-colors cursor-pointer"
              >
                <FileArchive className="w-3.5 h-3.5" />
                <span>
                  {isExportingQualityZip
                    ? 'Packaging ZIP...'
                    : `Export Sharp Only (.zip) (${passingSharpItems.length})`}
                </span>
              </button>
            )}

            {items.length > 0 && (
              <button
                type="button"
                onClick={onClearAll}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#14161A] hover:bg-rose-950/50 border border-[#262830] text-xs font-mono text-[#A6A29A] hover:text-rose-300 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
            )}
          </div>
        </div>

        {items.length === 0 && !isAnalyzing && (
          <div className="p-4 sm:p-8 rounded-xl bg-[#0B0C0E] border border-[#22242C] text-center space-y-2">
            <Gauge className="w-7 h-7 text-[#D4A853] mx-auto opacity-80" />
            <p className="text-sm font-medium text-[#ECEAE4]">
              Drop photos or burst folders above to rank every image from Sharpest to Blurriest
            </p>
            <p className="text-xs text-[#A6A29A] max-w-xl mx-auto">
              Computes 3×3 Laplacian edge variance and megapixel density in-browser so out-of-focus
              or motion-blurred frames are isolated immediately.
            </p>
          </div>
        )}

        {sortedQualityItems.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {sortedQualityItems.map((item, idx) => (
              <div
                key={item.id}
                data-testid={`quality-ranked-card-${idx}`}
                className="rounded-xl bg-[#0B0C0E] border border-[#262830] p-3 flex flex-col justify-between gap-2.5"
              >
                <div className="space-y-2">
                  <div
                    role="button"
                    tabIndex={0}
                    data-testid={`quality-ranked-thumb-${idx}`}
                    onClick={() => setLightboxIndex(idx)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setLightboxIndex(idx);
                      }
                    }}
                    title="Click to inspect full-size with 2.5x / 4.0x Optical Loupe"
                    className="group relative aspect-video w-full rounded-lg bg-black overflow-hidden border border-[#22252E] hover:border-[#D4A853] cursor-zoom-in transition-colors"
                  >
                    <img
                      src={item.previewUrl}
                      alt={item.name}
                      className="w-full h-full object-contain"
                    />
                    <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-black/80 border border-white/15 text-[10px] font-mono font-bold text-[#D4A853]">
                      #{idx + 1}
                    </span>
                    <span
                      className={`absolute top-2 right-2 px-2 py-0.5 rounded border text-[10px] font-mono font-bold ${getSharpnessBadgeClasses(
                        item.sharpnessTier
                      )}`}
                    >
                      {item.sharpnessScore}/100 · {item.sharpnessTier}
                    </span>
                    <span className="opacity-0 group-hover:opacity-100 transition-opacity absolute bottom-2 left-2 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-black/85 border border-[#D4A853]/60 text-[10px] font-mono text-[#D4A853]">
                      <ZoomIn className="w-3 h-3" />
                      <span>Inspect</span>
                    </span>
                    <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-mono text-[#ECEAE4]">
                      {item.width}×{item.height} ({item.megapixels} MP)
                    </span>
                  </div>

                  <div>
                    <p
                      className="text-xs font-semibold text-[#ECEAE4] truncate"
                      title={item.relativePath}
                    >
                      {item.relativePath}
                    </p>
                    <p className="text-[11px] font-mono text-[#A6A29A]">
                      {formatBytes(item.sizeBytes)} · Laplacian Edge Score: {item.sharpnessScore}
                    </p>
                  </div>
                </div>

                <div className="pt-2 border-t border-[#1D2028] flex items-center justify-between">
                  <span
                    className={`text-[10px] font-mono ${
                      item.sharpnessScore >= minSharpnessCutoff
                        ? 'text-emerald-400'
                        : 'text-rose-400'
                    }`}
                  >
                    {item.sharpnessScore >= minSharpnessCutoff
                      ? '✓ Passes Cutoff'
                      : '✗ Below Cutoff'}
                  </span>
                  <a
                    href={item.previewUrl}
                    download={item.name}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#14171D] hover:bg-[#1F232C] border border-[#282C37] text-[10px] font-mono text-[#ECEAE4]"
                  >
                    <Download className="w-3 h-3 text-[#D4A853]" />
                    <span>Save</span>
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}

        {lightboxIndex !== null && sortedQualityItems.length > 0 && (
          <FileImageLightboxModal
            items={sortedQualityItems}
            currentIndex={lightboxIndex}
            onChangeIndex={setLightboxIndex}
            onClose={() => setLightboxIndex(null)}
          />
        )}
      </div>
    );
  }

  // ============================================================================
  // RENDER MODE B: BATCH CONVERT & EXIF SCRUBBER
  // ============================================================================
  const batchPercent =
    batchProgress.total > 0
      ? Math.min(100, Math.round((batchProgress.done / batchProgress.total) * 100))
      : 0;

  return (
    <div data-testid="batch-convert-exif-panel" className="space-y-5">
      {/* Conversion & EXIF Scrubber Controls */}
      <div className="p-4 sm:p-5 rounded-xl bg-[#0B0C0E] border border-[#262830] space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Format Picker */}
          <div className="space-y-1.5">
            <span className="text-xs font-mono uppercase tracking-wider text-[#D4A853] font-semibold block">
              1. Output Format (100% EXIF Scrubbed)
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'image/webp', label: 'WebP' },
                  { id: 'image/jpeg', label: 'JPEG' },
                  { id: 'image/png', label: 'PNG' },
                ] as const
              ).map((fmt) => (
                <button
                  key={fmt.id}
                  type="button"
                  data-testid={`batch-format-${fmt.label.toLowerCase()}-btn`}
                  onClick={() => setTargetFormat(fmt.id)}
                  className={`py-2 px-3 rounded-lg text-xs font-mono font-semibold border transition-colors cursor-pointer ${
                    targetFormat === fmt.id
                      ? 'bg-[#D4A853] border-[#D4A853] text-[#0B0C0E]'
                      : 'bg-[#14161A] border-[#262830] text-[#ECEAE4] hover:border-[#D4A853]/50'
                  }`}
                >
                  {fmt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Max Width Selector */}
          <div className="space-y-1.5">
            <label
              htmlFor="batch-max-width-select"
              className="text-xs font-mono uppercase tracking-wider text-[#D4A853] font-semibold block"
            >
              2. Max Width Resize
            </label>
            <select
              id="batch-max-width-select"
              data-testid="batch-max-width-select"
              value={maxWidthOption}
              onChange={(e) => setMaxWidthOption(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-lg bg-[#14161A] border border-[#262830] text-xs font-mono text-[#ECEAE4] focus:outline-none focus:border-[#D4A853]"
            >
              <option value={0}>Original Dimensions (No Resize)</option>
              <option value={3840}>4K UHD (Max 3840px width)</option>
              <option value={1920}>Full HD 1080p (Max 1920px width)</option>
              <option value={1280}>HD 720p (Max 1280px width)</option>
              <option value={800}>Web Compact (Max 800px width)</option>
            </select>
          </div>

          {/* Quality Slider */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="batch-quality-slider"
                className="text-xs font-mono uppercase tracking-wider text-[#D4A853] font-semibold"
              >
                3. Compression Quality: {targetFormat === 'image/png' ? 'Lossless' : `${qualityPercent}%`}
              </label>
              <span className="text-[11px] font-mono text-emerald-400">GPS &amp; EXIF Stripped</span>
            </div>
            <input
              id="batch-quality-slider"
              data-testid="batch-quality-slider"
              type="range"
              min={30}
              max={100}
              step={1}
              disabled={targetFormat === 'image/png'}
              value={qualityPercent}
              onChange={(e) => setQualityPercent(Number(e.target.value))}
              className="w-full accent-[#D4A853] disabled:opacity-40 cursor-pointer"
            />
          </div>
        </div>

        {/* Crisp Live Progress Bar for 4-Worker Batch Convert & Scrubbing */}
        {isBatchProcessing && batchProgress.total > 0 && (
          <div
            data-testid="batch-convert-progress-bar"
            className="p-3.5 rounded-lg bg-[#12151B] border border-[#D4A853]/45 space-y-2"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
              <span className="text-[#ECEAE4] font-semibold">
                Converting &amp; Scrubbing {batchProgress.done} / {batchProgress.total} (
                {batchPercent}%)
                {batchProgress.currentName ? ` — ${batchProgress.currentName}` : ''}
              </span>
              <button
                type="button"
                data-testid="batch-convert-cancel-btn"
                onClick={handleCancelBatchConvert}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/45 text-[11px] font-mono text-rose-300 transition-colors cursor-pointer"
              >
                <X className="w-3 h-3" />
                <span>Cancel</span>
              </button>
            </div>
            <div className="w-full h-2 rounded-full bg-[#1C2029] overflow-hidden">
              <div
                style={{ width: `${batchPercent}%` }}
                className="h-full bg-[#D4A853] transition-all duration-150"
              />
            </div>
          </div>
        )}

        {/* Live Before/After Savings Bar & Export Button */}
        <div className="pt-3 border-t border-[#1F222A] flex flex-wrap items-center justify-between gap-3">
          <div
            data-testid="batch-savings-summary"
            className="flex flex-wrap items-center gap-3 text-xs font-mono"
          >
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-semibold">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>100% EXIF / GPS / Camera Metadata Stripped</span>
            </span>
            {processedResults.length > 0 && (
              <span className="text-[#ECEAE4]">
                Before: <strong>{formatBytes(batchStats.totalBefore)}</strong> → After:{' '}
                <strong className="text-[#D4A853]">{formatBytes(batchStats.totalAfter)}</strong>
                {batchStats.savedBytes > 0 && (
                  <span className="text-emerald-400 ml-1.5">
                    (Saved {formatBytes(batchStats.savedBytes)} · {batchStats.savedPercent}%)
                  </span>
                )}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="strip-metadata-export-zip-btn"
              disabled={processedResults.length === 0 || isBatchProcessing || isExportingBatchZip}
              onClick={handleExportBatchZip}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E0B765] disabled:opacity-45 text-[#0B0C0E] text-xs font-semibold transition-colors cursor-pointer shadow"
            >
              {isBatchProcessing || isExportingBatchZip ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileArchive className="w-3.5 h-3.5" />
              )}
              <span>
                {isBatchProcessing
                  ? `Converting & Scrubbing (${batchProgress.done}/${batchProgress.total})...`
                  : isExportingBatchZip
                    ? 'Packaging ZIP...'
                    : `Strip Metadata & Export ZIP (${processedResults.length})`}
              </span>
            </button>

            {items.length > 0 && (
              <button
                type="button"
                onClick={onClearAll}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-[#14161A] hover:bg-rose-950/50 border border-[#262830] text-xs font-mono text-[#A6A29A] hover:text-rose-300 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {items.length === 0 && !isAnalyzing && (
        <div className="p-4 sm:p-8 rounded-xl bg-[#0B0C0E] border border-[#22242C] text-center space-y-2">
          <Sparkles className="w-7 h-7 text-[#D4A853] mx-auto opacity-80" />
          <p className="text-sm font-medium text-[#ECEAE4]">
            Drop images above to batch convert formats (WebP / JPEG / PNG) and scrub all hidden EXIF
            metadata
          </p>
          <p className="text-xs text-[#A6A29A] max-w-xl mx-auto">
            Re-encodes pure pixel buffers through an offscreen HTML5 Canvas, permanently removing
            embedded GPS coordinates, device serial numbers, timestamps, and color profile bloat.
          </p>
        </div>
      )}

      {/* Processed Results Grid */}
      {processedResults.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {processedResults.map((res, rIdx) => {
            const deltaPct =
              res.originalSizeBytes > 0
                ? Math.round(((res.originalSizeBytes - res.outputSizeBytes) / res.originalSizeBytes) * 100)
                : 0;
            return (
              <div
                key={res.id}
                data-testid={`batch-result-card-${res.id}`}
                className="rounded-xl bg-[#0B0C0E] border border-[#262830] p-3 flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div
                    role="button"
                    tabIndex={0}
                    data-testid={`batch-result-thumb-${rIdx}`}
                    onClick={() => setLightboxIndex(rIdx)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setLightboxIndex(rIdx);
                      }
                    }}
                    title="Click to inspect converted output with 2.5x / 4.0x Optical Loupe"
                    className="group relative aspect-video w-full rounded-lg bg-black overflow-hidden border border-[#22252E] hover:border-[#D4A853] cursor-zoom-in transition-colors"
                  >
                    <img
                      src={res.previewUrl}
                      alt={res.outputFilename}
                      className="w-full h-full object-contain"
                    />
                    <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-emerald-950/90 border border-emerald-500/50 text-[10px] font-mono text-emerald-300 font-semibold">
                      EXIF Scrubbed
                    </span>
                    <span className="opacity-0 group-hover:opacity-100 transition-opacity absolute top-2 right-2 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-black/85 border border-[#D4A853]/60 text-[10px] font-mono text-[#D4A853]">
                      <ZoomIn className="w-3 h-3" />
                      <span>Inspect</span>
                    </span>
                    <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-mono text-[#ECEAE4]">
                      {res.width}×{res.height}
                    </span>
                  </div>

                  <div className="space-y-1">
                    <p
                      className="text-xs font-semibold text-[#ECEAE4] truncate"
                      title={res.outputFilename}
                    >
                      {res.outputFilename}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
                      <span className="text-[#A6A29A]">
                        {formatBytes(res.originalSizeBytes)}
                      </span>
                      <span className="text-[#7C7972]">→</span>
                      <span className="text-[#D4A853] font-semibold">
                        {formatBytes(res.outputSizeBytes)}
                      </span>
                      {deltaPct > 0 && (
                        <span className="text-emerald-400">(-{deltaPct}%)</span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="pt-2 border-t border-[#1D2028] flex items-center justify-between">
                  <span className="text-[10px] font-mono text-[#A6A29A]">
                    Clean Pixel Buffer
                  </span>
                  <a
                    href={res.previewUrl}
                    download={res.outputFilename}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#14171D] hover:bg-[#1E222B] border border-[#2C303D] text-[11px] font-mono text-[#D4A853]"
                  >
                    <Download className="w-3 h-3" />
                    <span>Download</span>
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {lightboxIndex !== null && batchLightboxItems.length > 0 && (
        <FileImageLightboxModal
          items={batchLightboxItems}
          currentIndex={lightboxIndex}
          onChangeIndex={setLightboxIndex}
          onClose={() => setLightboxIndex(null)}
        />
      )}
    </div>
  );
};
