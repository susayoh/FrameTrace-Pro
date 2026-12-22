/**
 * src/utils/filmstripHelpers.ts
 * Pure helper utilities extracted from Filmstrip.tsx for clean reuse and unit testing.
 */
import { ExtractedFrame } from '../types/frametrace';
import { BatchCropAspectRatio, computeAspectRatioCropRect } from './frameMath';

/**
 * Detects the human-readable image format label from a base64 data URL.
 */
export function detectFrameFormat(dataUrl: string): string {
  const match = (dataUrl || '').match(/^data:image\/([a-zA-Z0-9+.-]+);base64,/);
  if (!match) return 'JPEG (image/jpeg)';
  const subtype = match[1].toLowerCase();
  if (subtype === 'jpeg' || subtype === 'jpg') return 'JPEG (image/jpeg)';
  if (subtype === 'png') return 'PNG (image/png)';
  if (subtype === 'webp') return 'WebP (image/webp)';
  return `${subtype.toUpperCase()} (image/${subtype})`;
}

/**
 * Formats a byte size into a compact KB/MB label for frame metadata displays.
 */
export function formatFrameBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

/**
 * Computes the list of preview dimension transformations for a batch crop operation.
 */
export function buildBatchCropDimensionPreviews(
  frames: ExtractedFrame[],
  aspectRatio: BatchCropAspectRatio,
  limit = 4
): Array<{
  frameId: string;
  formattedTime: string;
  origW: number;
  origH: number;
  targetWidth: number;
  targetHeight: number;
}> {
  return frames.slice(0, Math.max(0, limit)).map((f) => {
    const origW = f.originalWidth || f.width || 1146;
    const origH = f.originalHeight || f.height || 480;
    const previewSpec = computeAspectRatioCropRect({
      sourceWidth: origW,
      sourceHeight: origH,
      aspectRatio,
    });
    return {
      frameId: f.id,
      formattedTime: f.formattedTime,
      origW,
      origH,
      targetWidth: previewSpec.targetWidth,
      targetHeight: previewSpec.targetHeight,
    };
  });
}

/**
 * Swaps the first two frame IDs in a compare selection array while preserving
 * any additional frames selected for multi-shot contact sheets.
 */
export function swapCompareFrameOrder(
  currentIds: string[],
  fallbackIds: string[]
): string[] {
  const base = currentIds.length >= 2 ? [...currentIds] : [...fallbackIds];
  if (base.length < 2) return base;
  return [base[1], base[0], ...base.slice(2)];
}

/**
 * Maps the count of compared contact-sheet frames to the responsive Tailwind grid classes.
 */
export function getContactSheetGridClass(frameCount: number): string {
  if (frameCount === 2) return 'grid-cols-1 sm:grid-cols-2';
  if (frameCount === 3) return 'grid-cols-1 sm:grid-cols-3';
  return 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4';
}
