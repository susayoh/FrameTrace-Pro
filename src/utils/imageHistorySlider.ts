import {
  AggregatedLensMatch,
  GeminiDetectiveReport,
  StandaloneImageHistorySnapshot,
} from '../types/frametrace';

export interface ReverseImageSessionHistoryEntry {
  id: string;
  filename: string;
  processedAt: string;
  imageSnapshot: StandaloneImageHistorySnapshot;
  report: GeminiDetectiveReport | null;
  matches: AggregatedLensMatch[];
  isDemo?: boolean;
  label?: string;
}

export interface UpsertSessionHistoryOutcome {
  entries: ReverseImageSessionHistoryEntry[];
  activeIndex: number;
}

/**
 * Computes a deterministic identity key for a processed image snapshot in the current session
 * based on filename, dimensions, crop ratio, and a lightweight signature of the dataUrl.
 */
export function buildSessionHistoryDedupeKey(
  filename: string,
  imageSnapshot: Pick<
    StandaloneImageHistorySnapshot,
    'dataUrl' | 'width' | 'height' | 'isCropped' | 'activeRatio'
  >
): string {
  const cleanName = String(filename || 'image.jpg').trim().toLowerCase();
  const ratio = String(imageSnapshot.activeRatio || 'original').toLowerCase();
  const cropFlag = imageSnapshot.isCropped ? 'crop' : 'full';
  const rawUrl = String(imageSnapshot.dataUrl || '');
  const urlHead = rawUrl.slice(0, 64);
  const urlTail = rawUrl.length > 64 ? rawUrl.slice(-64) : '';
  return `${cleanName}::${imageSnapshot.width}x${imageSnapshot.height}::${cropFlag}::${ratio}::${rawUrl.length}::${urlHead}::${urlTail}`;
}

/**
 * Upserts a processed image trace into the session history slider list.
 * - If an identical image (same dedupe key or matching ID) already exists in the session,
 *   updates its report/matches in place and selects its index so the slider never duplicates the same frame.
 * - Otherwise appends the new entry to the end of the chronological slider track and sets activeIndex to the newest entry.
 * - Enforces a maximum session slider capacity (default 24 items).
 */
export function upsertReverseImageSessionHistory(
  existingEntries: ReverseImageSessionHistoryEntry[],
  incoming: ReverseImageSessionHistoryEntry,
  maxEntries = 24
): UpsertSessionHistoryOutcome {
  const safeMax = Math.max(2, maxEntries);
  const incomingKey = buildSessionHistoryDedupeKey(
    incoming.filename,
    incoming.imageSnapshot
  );

  const existingIndex = existingEntries.findIndex(
    (item) =>
      item.id === incoming.id ||
      buildSessionHistoryDedupeKey(item.filename, item.imageSnapshot) === incomingKey
  );

  if (existingIndex !== -1) {
    const updated = existingEntries.map((item, idx) =>
      idx === existingIndex
        ? {
            ...item,
            ...incoming,
            id: item.id,
          }
        : item
    );
    return {
      entries: updated,
      activeIndex: existingIndex,
    };
  }

  const appended = [...existingEntries, incoming];
  if (appended.length > safeMax) {
    const trimmed = appended.slice(appended.length - safeMax);
    return {
      entries: trimmed,
      activeIndex: trimmed.length - 1,
    };
  }

  return {
    entries: appended,
    activeIndex: appended.length - 1,
  };
}

/**
 * Clamps and resolves a target index on the History Slider track, supporting prev/next/direct scrub navigation.
 */
export function clampSessionHistoryIndex(
  targetIndex: number,
  totalEntries: number
): number {
  if (totalEntries <= 0) return -1;
  if (!Number.isFinite(targetIndex)) return 0;
  return Math.max(0, Math.min(totalEntries - 1, Math.round(targetIndex)));
}

/**
 * Removes an entry at `removeIndex` from the session history slider and returns the updated list
 * plus the next valid activeIndex.
 */
export function removeReverseImageSessionHistoryEntry(
  existingEntries: ReverseImageSessionHistoryEntry[],
  removeIndex: number,
  currentActiveIndex: number
): UpsertSessionHistoryOutcome {
  if (removeIndex < 0 || removeIndex >= existingEntries.length) {
    return {
      entries: existingEntries,
      activeIndex: clampSessionHistoryIndex(currentActiveIndex, existingEntries.length),
    };
  }

  const nextEntries = existingEntries.filter((_, idx) => idx !== removeIndex);
  if (nextEntries.length === 0) {
    return {
      entries: [],
      activeIndex: -1,
    };
  }

  let nextActive = currentActiveIndex;
  if (removeIndex < currentActiveIndex) {
    nextActive = currentActiveIndex - 1;
  } else if (removeIndex === currentActiveIndex) {
    nextActive = Math.min(removeIndex, nextEntries.length - 1);
  }

  return {
    entries: nextEntries,
    activeIndex: clampSessionHistoryIndex(nextActive, nextEntries.length),
  };
}
