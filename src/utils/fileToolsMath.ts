/**
 * 100% Client-Side Local Media Forensic & File Tools Engine (Zero Backend / Zero API Calls).
 * Implements:
 *  - SHA-256 exact hash computation via Web Crypto API
 *  - Offscreen Canvas 64-bit display dHash, 256-bit high-precision dHash (17x16),
 *    Center-60% crop dHash (ignoring UI/dark outer borders), and 24-bin normalized RGB color histogram
 *  - Hybrid weighted perceptual similarity (0.45 * sim256 + 0.35 * simCenter + 0.20 * simColorHist, with aspect penalty)
 *  - Laplacian edge sharpness scoring
 *  - 4-worker concurrent batch execution pool with live onProgress & AbortSignal support
 *  - Tiny compressed JPEG thumbnail snapshot builder (maxWidth: 200px, quality: 0.5) for PAST TRACES history
 *  - Video quick signature extraction (duration, resolution, 3 sampled frame dHashes at 20%/50%/80%)
 *  - Canvas batch image format converter, resizer, and 100% EXIF/metadata scrubber
 *  - Zero-dependency ZIP packager helper reusing src/utils/zipBuilder.ts
 */

import type {
  FileToolsClusterSnapshot,
  FileToolsScanFileSummary,
  FileToolsScanHistorySnapshot,
} from '../types/frametrace';
import { createZipArchive, type ZipEntryInput } from './zipBuilder';

export interface AnalyzedImageItem {
  id: string;
  file?: File;
  name: string;
  relativePath: string;
  sizeBytes: number;
  width: number;
  height: number;
  megapixels: number;
  sha256: string;
  dHashBinary: string;
  dHashHex: string;
  /** 17x16 grayscale grid = 256-bit horizontal difference hash */
  dHash256: string;
  /** 9x8 dHash computed strictly from the center 60% bounding box */
  centerDHash: string;
  /** Normalized 24-bin RGB color histogram (8 bins per channel) */
  colorHist: number[];
  sharpnessScore: number;
  sharpnessTier: 'Razor Sharp' | 'Clear' | 'Soft' | 'Blurry';
  previewUrl: string;
  /** Tiny compressed JPEG dataUrl (maxWidth 200px, quality 0.5) for quota-safe localStorage history */
  tinyThumbDataUrl?: string;
  keep: boolean;
  isBestInGroup?: boolean;
  isRestoredSnapshot?: boolean;
}

export interface DuplicateImageGroup {
  groupId: string;
  items: AnalyzedImageItem[];
  bestItemId: string;
  maxSimilarityPercent: number;
  isExactByteMatch: boolean;
  savableBytes: number;
}

export interface AnalyzedVideoItem {
  id: string;
  file: File;
  name: string;
  relativePath: string;
  sizeBytes: number;
  durationSec: number;
  width: number;
  height: number;
  sha256: string;
  frameHashesBinary: string[]; // 3 sampled frames (20%, 50%, 80%)
  frameHashesHex: string[];
  framePreviews: string[]; // 3 sampled frame thumbnail data URLs
  keep: boolean;
  isBestInGroup?: boolean;
}

export interface DuplicateVideoGroup {
  groupId: string;
  items: AnalyzedVideoItem[];
  bestItemId: string;
  similarityPercent: number;
  isExactByteMatch: boolean;
  savableBytes: number;
}

export interface ProcessedBatchImageResult {
  id: string;
  originalFile?: File;
  originalSizeBytes: number;
  outputFilename: string;
  outputBlob: Blob;
  outputBytes: Uint8Array;
  outputSizeBytes: number;
  width: number;
  height: number;
  previewUrl: string;
  savedBytes: number;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val.toFixed(idx === 0 ? 0 : idx === 1 ? 1 : 2)} ${units[idx]}`;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const totalSec = Math.round(seconds);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

/**
 * Computes exact SHA-256 hex digest of a File using browser Web Crypto API.
 */
export async function computeSha256Hex(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const hashBuffer = await window.crypto.subtle.digest('SHA-256', buffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Computes 64-bit horizontal difference hash (dHash) from an HTMLImageElement or HTMLVideoElement.
 * Resamples onto a 9x8 grayscale grid and compares adjacent horizontal neighbors.
 */
function computeDHashFromSource(source: CanvasImageSource): {
  binary: string;
  hex: string;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 9;
  canvas.height = 8;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return {
      binary: '0'.repeat(64),
      hex: '0'.repeat(16),
    };
  }

  ctx.drawImage(source, 0, 0, 9, 8);
  const rgba = ctx.getImageData(0, 0, 9, 8).data;

  const gray = new Float32Array(9 * 8);
  for (let i = 0; i < 9 * 8; i++) {
    const r = rgba[i * 4];
    const g = rgba[i * 4 + 1];
    const b = rgba[i * 4 + 2];
    gray[i] = 0.299 * r + 0.587 * g + 0.114 * b;
  }

  let binary = '';
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const left = gray[y * 9 + x];
      const right = gray[y * 9 + x + 1];
      binary += left > right ? '1' : '0';
    }
  }

  let hex = '';
  for (let i = 0; i < 64; i += 4) {
    const nibble = parseInt(binary.slice(i, i + 4), 2);
    hex += nibble.toString(16);
  }

  return { binary, hex };
}

/**
 * Computes 256-bit horizontal difference hash (17x16 grayscale grid) for high-granularity
 * structural matching that avoids false positives on dark UI frames.
 */
function computeDHash256FromSource(source: CanvasImageSource): string {
  const cols = 17;
  const rows = 16;
  const canvas = document.createElement('canvas');
  canvas.width = cols;
  canvas.height = rows;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return '0'.repeat(256);
  }

  ctx.drawImage(source, 0, 0, cols, rows);
  const rgba = ctx.getImageData(0, 0, cols, rows).data;

  const gray = new Float32Array(cols * rows);
  for (let i = 0; i < cols * rows; i++) {
    gray[i] = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2];
  }

  let binary = '';
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < rows; x++) {
      const left = gray[y * cols + x];
      const right = gray[y * cols + x + 1];
      binary += left > right ? '1' : '0';
    }
  }
  return binary;
}

/**
 * Computes a 64-bit dHash (9x8 grid) strictly from the center 60% bounding box of the source image,
 * ignoring outer 20% borders/headers/status bars.
 */
function computeCenterDHashFromImage(
  img: HTMLImageElement,
  srcW: number,
  srcH: number
): string {
  const canvas = document.createElement('canvas');
  canvas.width = 9;
  canvas.height = 8;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return '0'.repeat(64);
  }

  const cropX = Math.floor(srcW * 0.2);
  const cropY = Math.floor(srcH * 0.2);
  const cropW = Math.max(1, Math.floor(srcW * 0.6));
  const cropH = Math.max(1, Math.floor(srcH * 0.6));

  ctx.drawImage(img, cropX, cropY, cropW, cropH, 0, 0, 9, 8);
  const rgba = ctx.getImageData(0, 0, 9, 8).data;

  const gray = new Float32Array(9 * 8);
  for (let i = 0; i < 9 * 8; i++) {
    gray[i] = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2];
  }

  let binary = '';
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const left = gray[y * 9 + x];
      const right = gray[y * 9 + x + 1];
      binary += left > right ? '1' : '0';
    }
  }
  return binary;
}

/**
 * Computes a normalized 24-bin RGB color histogram (8 bins per R, G, B channel)
 * from a 64x64 downsample of the image.
 */
function computeNormalizedColorHistFromSource(source: CanvasImageSource): number[] {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return new Array<number>(24).fill(0);
  }

  ctx.drawImage(source, 0, 0, size, size);
  const rgba = ctx.getImageData(0, 0, size, size).data;
  const bins = new Array<number>(24).fill(0);
  const totalPixels = size * size;

  for (let i = 0; i < totalPixels; i++) {
    const rBin = Math.min(7, rgba[i * 4] >>> 5);
    const gBin = Math.min(7, rgba[i * 4 + 1] >>> 5);
    const bBin = Math.min(7, rgba[i * 4 + 2] >>> 5);
    bins[rBin]++;
    bins[8 + gBin]++;
    bins[16 + bBin]++;
  }

  // Normalize each 8-bin channel so each channel sums to 1.0
  return bins.map((count) => Number((count / Math.max(1, totalPixels)).toFixed(4)));
}

/**
 * Computes histogram intersection similarity (0 - 100%) across the 24 normalized RGB bins.
 */
export function colorHistogramSimilarityPercent(histA?: number[], histB?: number[]): number {
  if (!histA || !histB || histA.length !== 24 || histB.length !== 24) return 0;

  let intersectionSum = 0;
  for (let i = 0; i < 24; i++) {
    intersectionSum += Math.min(histA[i], histB[i]);
  }
  // Since 3 channels each sum to 1.0, max intersectionSum is 3.0
  return Math.min(100, Math.max(0, Math.round((intersectionSum / 3) * 100)));
}

/**
 * Computes Laplacian edge variance / energy score on a normalized 128x128 grayscale sample
 * to rank image sharpness and detect motion or focus blur.
 */
function computeLaplacianSharpnessFromSource(source: CanvasImageSource): {
  score: number;
  tier: 'Razor Sharp' | 'Clear' | 'Soft' | 'Blurry';
} {
  const sampleSize = 128;
  const canvas = document.createElement('canvas');
  canvas.width = sampleSize;
  canvas.height = sampleSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { score: 0, tier: 'Blurry' };
  }

  ctx.drawImage(source, 0, 0, sampleSize, sampleSize);
  const rgba = ctx.getImageData(0, 0, sampleSize, sampleSize).data;

  const gray = new Float32Array(sampleSize * sampleSize);
  for (let i = 0; i < sampleSize * sampleSize; i++) {
    gray[i] = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2];
  }

  let sum = 0;
  let sumSq = 0;
  let count = 0;

  for (let y = 1; y < sampleSize - 1; y++) {
    for (let x = 1; x < sampleSize - 1; x++) {
      const idx = y * sampleSize + x;
      // 3x3 Laplacian kernel: [0, 1, 0; 1, -4, 1; 0, 1, 0]
      const lap =
        gray[idx - sampleSize] +
        gray[idx - 1] +
        gray[idx + 1] +
        gray[idx + sampleSize] -
        4 * gray[idx];
      const absLap = Math.abs(lap);
      sum += absLap;
      sumSq += lap * lap;
      count++;
    }
  }

  const mean = count > 0 ? sum / count : 0;
  const variance = count > 0 ? sumSq / count - mean * mean : 0;
  // Normalize into an intuitive 0 - 100 sharpness score
  const rawMetric = Math.sqrt(Math.max(0, variance)) * 1.4 + mean * 0.8;
  const score = Math.min(100, Math.round(rawMetric * 1.85));

  let tier: 'Razor Sharp' | 'Clear' | 'Soft' | 'Blurry' = 'Blurry';
  if (score >= 65) tier = 'Razor Sharp';
  else if (score >= 42) tier = 'Clear';
  else if (score >= 24) tier = 'Soft';

  return { score, tier };
}

/**
 * Generates a tiny compressed JPEG thumbnail dataURL (maxWidth: 200px, quality: 0.5)
 * so PAST TRACES history snapshots never exceed localStorage quota.
 */
function buildTinyCompressedThumb(img: HTMLImageElement, srcW: number, srcH: number): string {
  const maxWidth = 200;
  const scale = srcW > maxWidth ? maxWidth / srcW : 1;
  const targetW = Math.max(1, Math.round(srcW * scale));
  const targetH = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.fillStyle = '#0B0C0E';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(img, 0, 0, targetW, targetH);
  return canvas.toDataURL('image/jpeg', 0.5);
}

/**
 * Analyzes an image File using an offscreen Canvas:
 * Extracts width, height, SHA-256, 64-bit dHash (binary & hex), 256-bit dHash (17x16),
 * center-60% dHash (9x8), 24-bin RGB color histogram, Laplacian edge sharpness score,
 * and a tiny compressed thumbnail for history persistence.
 */
export async function analyzeImageFile(file: File): Promise<AnalyzedImageItem> {
  const sha256Promise = computeSha256Hex(file);
  const objectUrl = URL.createObjectURL(file);

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error(`Failed to decode image: ${file.name}`));
    el.src = objectUrl;
  });

  const width = img.naturalWidth || img.width || 1;
  const height = img.naturalHeight || img.height || 1;
  const megapixels = Number(((width * height) / 1_000_000).toFixed(2));
  const { binary: dHashBinary, hex: dHashHex } = computeDHashFromSource(img);
  const dHash256 = computeDHash256FromSource(img);
  const centerDHash = computeCenterDHashFromImage(img, width, height);
  const colorHist = computeNormalizedColorHistFromSource(img);
  const { score: sharpnessScore, tier: sharpnessTier } = computeLaplacianSharpnessFromSource(img);
  const tinyThumbDataUrl = buildTinyCompressedThumb(img, width, height);
  const sha256 = await sha256Promise;

  const relPath =
    (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;

  return {
    id: `${sha256.slice(0, 12)}_${file.name}_${file.size}_${Math.random().toString(36).slice(2, 7)}`,
    file,
    name: file.name,
    relativePath: relPath,
    sizeBytes: file.size,
    width,
    height,
    megapixels,
    sha256,
    dHashBinary,
    dHashHex,
    dHash256,
    centerDHash,
    colorHist,
    sharpnessScore,
    sharpnessTier,
    previewUrl: objectUrl,
    tinyThumbDataUrl,
    keep: true,
  };
}

/**
 * 4-Worker Concurrent Batch Pool with live progress callbacks, AbortSignal support,
 * and brief UI thread yields so large folder scans (250+ files) finish ~4x faster without freezing the browser.
 */
export async function runConcurrentBatchPool<TInput, TOutput>(
  items: TInput[],
  workerFn: (item: TInput, index: number) => Promise<TOutput>,
  opts?: {
    concurrency?: number;
    signal?: AbortSignal;
    getItemName?: (item: TInput) => string;
    onProgress?: (done: number, total: number, currentName: string) => void;
  }
): Promise<TOutput[]> {
  const total = items.length;
  if (total === 0) return [];

  const concurrency = Math.max(1, Math.min(8, opts?.concurrency ?? 4));
  const results = new Array<TOutput | undefined>(total);
  let nextIndex = 0;
  let completedCount = 0;

  const runWorker = async (): Promise<void> => {
    while (true) {
      if (opts?.signal?.aborted) break;
      const currentIdx = nextIndex++;
      if (currentIdx >= total) break;

      const item = items[currentIdx];
      const itemName = opts?.getItemName ? opts.getItemName(item) : '';

      try {
        const res = await workerFn(item, currentIdx);
        if (!opts?.signal?.aborted) {
          results[currentIdx] = res;
        }
      } catch {
        // Skip corrupt/unreadable individual files without failing the batch
      }

      if (opts?.signal?.aborted) break;
      completedCount++;
      opts?.onProgress?.(completedCount, total, itemName);

      // Yield briefly every few items so React can repaint progress smoothly
      if (completedCount % 4 === 0) {
        await new Promise<void>((r) => window.setTimeout(r, 0));
      }
    }
  };

  const workers = Array.from({ length: Math.min(concurrency, total) }, () => runWorker());
  await Promise.all(workers);

  return results.filter((r): r is TOutput => r !== undefined);
}

/**
 * Analyzes a batch of image Files concurrently (4 workers) with live progress & AbortSignal support.
 */
export async function analyzeImageFilesConcurrent(
  files: File[],
  opts?: {
    concurrency?: number;
    signal?: AbortSignal;
    onProgress?: (done: number, total: number, currentName: string) => void;
  }
): Promise<AnalyzedImageItem[]> {
  return runConcurrentBatchPool(files, (file) => analyzeImageFile(file), {
    concurrency: opts?.concurrency ?? 4,
    signal: opts?.signal,
    getItemName: (f) => f.name,
    onProgress: opts?.onProgress,
  });
}

/**
 * Processes a batch of image Files through Canvas format conversion & EXIF scrubbing concurrently (4 workers).
 */
export async function processImagesCanvasConcurrent(
  files: File[],
  convertOpts: {
    format: 'image/jpeg' | 'image/png' | 'image/webp';
    quality: number;
    maxWidth?: number;
  },
  poolOpts?: {
    concurrency?: number;
    signal?: AbortSignal;
    onProgress?: (done: number, total: number, currentName: string) => void;
  }
): Promise<ProcessedBatchImageResult[]> {
  return runConcurrentBatchPool(
    files,
    (file) => processImageCanvas(file, convertOpts),
    {
      concurrency: poolOpts?.concurrency ?? 4,
      signal: poolOpts?.signal,
      getItemName: (f) => f.name,
      onProgress: poolOpts?.onProgress,
    }
  );
}

/**
 * Builds a lightweight, quota-safe `FileToolsScanHistorySnapshot` from analyzed images
 * for saving into the left PAST TRACES sidebar.
 */
export function buildFileToolsScanHistorySnapshot(
  items: AnalyzedImageItem[],
  thresholdPercent = 90
): FileToolsScanHistorySnapshot {
  // Detect root folder name from webkitRelativePath if available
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

  const toSummary = (it: AnalyzedImageItem): FileToolsScanFileSummary => ({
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
    thumbnailDataUrl: it.tinyThumbDataUrl || it.previewUrl,
  });

  const clusterSnapshots: FileToolsClusterSnapshot[] = groups.slice(0, 12).map((g) => ({
    groupId: g.groupId,
    maxSimilarityPercent: g.maxSimilarityPercent,
    isExactByteMatch: g.isExactByteMatch,
    savableBytes: g.savableBytes,
    items: g.items.map(toSummary),
  }));

  const sortedBySharpness = [...items].sort((a, b) => b.sharpnessScore - a.sharpnessScore);
  let topQualitySelection: AnalyzedImageItem[] = [];
  if (sortedBySharpness.length <= 12) {
    topQualitySelection = sortedBySharpness;
  } else {
    // Include top 6 sharpest + bottom 6 blurriest so both extremes are preserved in the snapshot
    topQualitySelection = [
      ...sortedBySharpness.slice(0, 6),
      ...sortedBySharpness.slice(-6),
    ];
  }

  return {
    sourceType: 'filetools',
    title,
    fileCount: items.length,
    totalSizeBytes,
    duplicatesFound,
    savableBytes,
    timestamp: new Date().toISOString(),
    clusterSnapshots,
    topQualityFiles: topQualitySelection.map(toSummary),
  };
}

/**
 * Reconstructs `AnalyzedImageItem[]` from a saved `FileToolsScanHistorySnapshot`
 * so clicking "View Scan Result ->" in PAST TRACES restores the clusters and quality cards.
 */
export function restoreAnalyzedImagesFromSnapshot(
  snapshot: FileToolsScanHistorySnapshot
): AnalyzedImageItem[] {
  const byId = new Map<string, AnalyzedImageItem>();

  const toItem = (s: FileToolsScanFileSummary): AnalyzedImageItem => ({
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
    previewUrl: s.thumbnailDataUrl,
    tinyThumbDataUrl: s.thumbnailDataUrl,
    keep: s.keep,
    isBestInGroup: s.isBest,
    isRestoredSnapshot: true,
  });

  for (const cluster of snapshot.clusterSnapshots || []) {
    for (const item of cluster.items || []) {
      byId.set(item.id, toItem(item));
    }
  }
  for (const item of snapshot.topQualityFiles || []) {
    if (!byId.has(item.id)) {
      byId.set(item.id, toItem(item));
    }
  }

  return Array.from(byId.values());
}

/**
 * Computes Hamming similarity percentage (0% - 100%) between two binary or hex dHashes of any length (64-bit or 256-bit).
 */
export function hammingSimilarityPercent(hashA: string, hashB: string): number {
  if (!hashA || !hashB) return 0;

  // Convert hex to binary if needed; preserve native binary length (64 or 256 bits)
  const toBin = (h: string): string => {
    if (/^[01]+$/.test(h)) return h;
    let out = '';
    for (let i = 0; i < h.length; i++) {
      const n = parseInt(h[i], 16);
      out += (Number.isNaN(n) ? 0 : n).toString(2).padStart(4, '0');
    }
    return out;
  };

  const binA = toBin(hashA);
  const binB = toBin(hashB);
  const len = Math.min(binA.length, binB.length);
  if (len === 0) return 0;

  let diff = 0;
  for (let i = 0; i < len; i++) {
    if (binA[i] !== binB[i]) diff++;
  }

  return Math.round(((len - diff) / len) * 100);
}

/**
 * Computes pairwise hybrid visual similarity (0 - 100%) between two AnalyzedImageItem objects:
 *  - Exact SHA-256 match => 100%
 *  - Otherwise: Math.round(0.45 * sim256 + 0.35 * simCenter + 0.20 * simColorHist)
 *  - Applies a -12 penalty if aspect ratios differ by more than 20%.
 */
export function computeHybridImageSimilarityPercent(
  a: AnalyzedImageItem,
  b: AnalyzedImageItem
): number {
  if (a.sha256 && b.sha256 && a.sha256 === b.sha256) {
    return 100;
  }

  const sim256 =
    a.dHash256 && b.dHash256
      ? hammingSimilarityPercent(a.dHash256, b.dHash256)
      : hammingSimilarityPercent(a.dHashBinary || a.dHashHex, b.dHashBinary || b.dHashHex);

  const simCenter =
    a.centerDHash && b.centerDHash
      ? hammingSimilarityPercent(a.centerDHash, b.centerDHash)
      : sim256;

  const simColorHist =
    a.colorHist?.length === 24 && b.colorHist?.length === 24
      ? colorHistogramSimilarityPercent(a.colorHist, b.colorHist)
      : sim256;

  let weighted = Math.round(0.45 * sim256 + 0.35 * simCenter + 0.2 * simColorHist);

  const aspectA = a.width / Math.max(1, a.height);
  const aspectB = b.width / Math.max(1, b.height);
  const aspectDiffRatio = Math.abs(aspectA - aspectB) / Math.max(aspectA, aspectB, 0.001);
  if (aspectDiffRatio > 0.2) {
    weighted -= 12;
  }

  return Math.max(0, Math.min(100, weighted));
}

/**
 * Ranks which image copy is the highest quality ("Best / Keep"):
 * Prioritizes total pixel resolution (width * height), then sharpness score, then larger file size.
 */
function pickBestImageInGroup(items: AnalyzedImageItem[]): AnalyzedImageItem {
  return [...items].sort((a, b) => {
    const areaDiff = b.width * b.height - a.width * a.height;
    if (areaDiff !== 0) return areaDiff;
    const sharpDiff = b.sharpnessScore - a.sharpnessScore;
    if (sharpDiff !== 0) return sharpDiff;
    return b.sizeBytes - a.sizeBytes;
  })[0];
}

/**
 * Clusters exact and visually similar images at or above `thresholdPercent` (80% - 100%)
 * using the 3-factor hybrid score (256-bit dHash + Center-60% dHash + 24-bin RGB Color Histogram).
 * Auto-marks the highest-res/sharpest copy in each cluster as `keep: true` and duplicates as `keep: false`.
 */
export function groupSimilarImages(
  items: AnalyzedImageItem[],
  thresholdPercent: number
): DuplicateImageGroup[] {
  const n = items.length;
  if (n < 2) return [];

  const visited = new Array<boolean>(n).fill(false);
  const groups: DuplicateImageGroup[] = [];

  for (let i = 0; i < n; i++) {
    if (visited[i]) continue;

    const clusterIndices: number[] = [i];
    visited[i] = true;
    let maxSim = 0;
    let allExact = true;

    for (let j = i + 1; j < n; j++) {
      if (visited[j]) continue;

      const isExact = items[i].sha256 === items[j].sha256;
      const sim = isExact ? 100 : computeHybridImageSimilarityPercent(items[i], items[j]);

      if (sim >= thresholdPercent) {
        visited[j] = true;
        clusterIndices.push(j);
        if (sim > maxSim) maxSim = sim;
        if (!isExact) allExact = false;
      }
    }

    if (clusterIndices.length > 1) {
      const rawCluster = clusterIndices.map((idx) => items[idx]);
      const best = pickBestImageInGroup(rawCluster);

      const decoratedItems = rawCluster.map((item) => {
        const isBest = item.id === best.id;
        return {
          ...item,
          isBestInGroup: isBest,
          keep: isBest,
        };
      });

      const savableBytes = decoratedItems
        .filter((it) => !it.keep)
        .reduce((acc, it) => acc + it.sizeBytes, 0);

      groups.push({
        groupId: `img_dup_group_${groups.length + 1}_${best.id}`,
        items: decoratedItems,
        bestItemId: best.id,
        maxSimilarityPercent: maxSim || 100,
        isExactByteMatch: allExact,
        savableBytes,
      });
    }
  }

  return groups;
}

/**
 * Extracts a quick client-side video signature using a hidden <video> + <canvas>:
 * Extracts duration, width, height, and 3 sampled frame dHashes & thumbnails at 20%, 50%, and 80%.
 */
export async function analyzeVideoQuickSignature(file: File): Promise<AnalyzedVideoItem> {
  const sha256Promise = computeSha256Hex(file);
  const objectUrl = URL.createObjectURL(file);

  const video = document.createElement('video');
  video.preload = 'metadata';
  video.muted = true;
  video.playsInline = true;
  video.src = objectUrl;

  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(new Error('Video metadata timeout')), 12000);
      video.onloadedmetadata = () => {
        window.clearTimeout(timeout);
        resolve();
      };
      video.onerror = () => {
        window.clearTimeout(timeout);
        reject(new Error(`Unable to decode video file: ${file.name}`));
      };
    });

    const durationSec = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1;
    const width = video.videoWidth || 640;
    const height = video.videoHeight || 360;

    const sampleRatios = [0.2, 0.5, 0.8];
    const frameHashesBinary: string[] = [];
    const frameHashesHex: string[] = [];
    const framePreviews: string[] = [];

    const thumbCanvas = document.createElement('canvas');
    const thumbW = 160;
    const thumbH = Math.max(90, Math.round((height / Math.max(1, width)) * thumbW));
    thumbCanvas.width = thumbW;
    thumbCanvas.height = thumbH;
    const thumbCtx = thumbCanvas.getContext('2d');

    for (const ratio of sampleRatios) {
      const targetTime = Math.min(Math.max(0.05, durationSec * ratio), Math.max(0.05, durationSec - 0.05));
      await new Promise<void>((resolve) => {
        const timeout = window.setTimeout(() => resolve(), 3000);
        const onSeeked = () => {
          window.clearTimeout(timeout);
          video.removeEventListener('seeked', onSeeked);
          resolve();
        };
        video.addEventListener('seeked', onSeeked);
        try {
          video.currentTime = targetTime;
        } catch {
          window.clearTimeout(timeout);
          video.removeEventListener('seeked', onSeeked);
          resolve();
        }
      });

      const { binary, hex } = computeDHashFromSource(video);
      frameHashesBinary.push(binary);
      frameHashesHex.push(hex);

      if (thumbCtx) {
        thumbCtx.drawImage(video, 0, 0, thumbW, thumbH);
        framePreviews.push(thumbCanvas.toDataURL('image/jpeg', 0.72));
      }
    }

    const sha256 = await sha256Promise;
    const relPath =
      (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;

    return {
      id: `vid_${sha256.slice(0, 10)}_${file.name}_${file.size}_${Math.random().toString(36).slice(2, 6)}`,
      file,
      name: file.name,
      relativePath: relPath,
      sizeBytes: file.size,
      durationSec,
      width,
      height,
      sha256,
      frameHashesBinary,
      frameHashesHex,
      framePreviews,
      keep: true,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
    video.removeAttribute('src');
    video.load();
  }
}

/**
 * Computes average perceptual similarity across the 3 sampled keyframes (20%, 50%, 80%) of two videos.
 */
export function compareVideoSignatures(a: AnalyzedVideoItem, b: AnalyzedVideoItem): number {
  if (a.sha256 === b.sha256) return 100;

  // If durations differ by more than 25% and over 4 seconds, they are likely different edits/videos
  const durationDiff = Math.abs(a.durationSec - b.durationSec);
  const maxDur = Math.max(a.durationSec, b.durationSec, 1);
  if (durationDiff > 4 && durationDiff / maxDur > 0.25) {
    return 0;
  }

  const count = Math.min(a.frameHashesBinary.length, b.frameHashesBinary.length);
  if (count === 0) return 0;

  let totalSim = 0;
  for (let i = 0; i < count; i++) {
    totalSim += hammingSimilarityPercent(a.frameHashesBinary[i], b.frameHashesBinary[i]);
  }
  return Math.round(totalSim / count);
}

/**
 * Groups duplicate or re-encoded video clips at or above `thresholdPercent`.
 */
export function groupSimilarVideos(
  items: AnalyzedVideoItem[],
  thresholdPercent = 85
): DuplicateVideoGroup[] {
  const n = items.length;
  if (n < 2) return [];

  const visited = new Array<boolean>(n).fill(false);
  const groups: DuplicateVideoGroup[] = [];

  for (let i = 0; i < n; i++) {
    if (visited[i]) continue;

    const clusterIndices: number[] = [i];
    visited[i] = true;
    let maxSim = 0;
    let allExact = true;

    for (let j = i + 1; j < n; j++) {
      if (visited[j]) continue;

      const isExact = items[i].sha256 === items[j].sha256;
      const sim = isExact ? 100 : compareVideoSignatures(items[i], items[j]);

      if (sim >= thresholdPercent) {
        visited[j] = true;
        clusterIndices.push(j);
        if (sim > maxSim) maxSim = sim;
        if (!isExact) allExact = false;
      }
    }

    if (clusterIndices.length > 1) {
      const rawCluster = clusterIndices.map((idx) => items[idx]);
      // Best video = highest resolution (width * height), then largest file size
      const best = [...rawCluster].sort((a, b) => {
        const resDiff = b.width * b.height - a.width * a.height;
        if (resDiff !== 0) return resDiff;
        return b.sizeBytes - a.sizeBytes;
      })[0];

      const decorated = rawCluster.map((item) => {
        const isBest = item.id === best.id;
        return {
          ...item,
          isBestInGroup: isBest,
          keep: isBest,
        };
      });

      const savableBytes = decorated
        .filter((it) => !it.keep)
        .reduce((acc, it) => acc + it.sizeBytes, 0);

      groups.push({
        groupId: `vid_dup_group_${groups.length + 1}_${best.id}`,
        items: decorated,
        bestItemId: best.id,
        similarityPercent: maxSim || 100,
        isExactByteMatch: allExact,
        savableBytes,
      });
    }
  }

  return groups;
}

/**
 * Resizes/converts an image File and cleanly strips 100% of EXIF, GPS, camera serials,
 * and XMP/IPTC metadata via clean HTML5 Canvas pixel re-encoding.
 */
export async function processImageCanvas(
  file: File,
  opts: {
    format: 'image/jpeg' | 'image/png' | 'image/webp';
    quality: number;
    maxWidth?: number;
  }
): Promise<ProcessedBatchImageResult> {
  const objectUrl = URL.createObjectURL(file);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Failed to load image: ${file.name}`));
      el.src = objectUrl;
    });

    const srcW = img.naturalWidth || img.width || 1;
    const srcH = img.naturalHeight || img.height || 1;

    let targetW = srcW;
    let targetH = srcH;
    if (opts.maxWidth && opts.maxWidth > 0 && srcW > opts.maxWidth) {
      const scale = opts.maxWidth / srcW;
      targetW = Math.round(srcW * scale);
      targetH = Math.max(1, Math.round(srcH * scale));
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable');
    }

    // If exporting as JPEG, fill a clean dark/white background for transparent PNG inputs
    if (opts.format === 'image/jpeg') {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, targetW, targetH);
    }

    ctx.drawImage(img, 0, 0, targetW, targetH);

    const normalizedQuality = Math.min(1, Math.max(0.1, opts.quality));
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => {
          if (b) resolve(b);
          else reject(new Error('Canvas encoding failed'));
        },
        opts.format,
        opts.format === 'image/png' ? undefined : normalizedQuality
      );
    });

    const arrayBuffer = await blob.arrayBuffer();
    const outputBytes = new Uint8Array(arrayBuffer);
    const ext =
      opts.format === 'image/webp' ? 'webp' : opts.format === 'image/png' ? 'png' : 'jpg';
    const baseName = file.name.replace(/\.[^.]+$/, '');
    const outputFilename = `${baseName}_clean.${ext}`;
    const previewUrl = URL.createObjectURL(blob);

    return {
      id: `batch_${file.name}_${file.size}_${Math.random().toString(36).slice(2, 6)}`,
      originalFile: file,
      originalSizeBytes: file.size,
      outputFilename,
      outputBlob: blob,
      outputBytes,
      outputSizeBytes: outputBytes.byteLength,
      width: targetW,
      height: targetH,
      previewUrl,
      savedBytes: file.size - outputBytes.byteLength,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Bundles an array of File or raw Uint8Array payloads into a downloadable .zip archive
 * using the zero-dependency PKZIP builder in src/utils/zipBuilder.ts.
 */
export async function downloadFilesAsZip(
  files: Array<{ filename: string; file?: File; data?: Uint8Array }>,
  zipFilename: string
): Promise<void> {
  const usedNames = new Set<string>();
  const entries: ZipEntryInput[] = [];

  for (const item of files) {
    let finalName = item.filename;
    let counter = 1;
    while (usedNames.has(finalName.toLowerCase())) {
      const dotIdx = item.filename.lastIndexOf('.');
      if (dotIdx > 0) {
        finalName = `${item.filename.slice(0, dotIdx)}_${counter}${item.filename.slice(dotIdx)}`;
      } else {
        finalName = `${item.filename}_${counter}`;
      }
      counter++;
    }
    usedNames.add(finalName.toLowerCase());

    let bytes: Uint8Array;
    if (item.data) {
      bytes = item.data;
    } else if (item.file) {
      const buf = await item.file.arrayBuffer();
      bytes = new Uint8Array(buf);
    } else {
      continue;
    }

    entries.push({
      filename: finalName,
      data: bytes,
      lastModified: new Date(),
    });
  }

  const zipBytes = createZipArchive(entries);
  const blob = new Blob([zipBytes as unknown as BlobPart], { type: 'application/zip' });
  triggerBrowserDownload(blob, zipFilename);
}

/**
 * Triggers a clean client-side browser download for a Blob or text payload.
 */
export function triggerBrowserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 3000);
}
