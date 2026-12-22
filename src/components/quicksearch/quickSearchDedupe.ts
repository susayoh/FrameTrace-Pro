/**
 * src/components/quicksearch/quickSearchDedupe.ts
 * Pure deduplication, Vision telemetry merging, and blocked-AI key helpers
 * shared by the Quick Search controller.
 */
import {
  AiVisionScreenerStatus,
  BlockedAiImageRecord,
  normalizeMediaDedupKey,
} from './quickTabTypes';

export function extractBlockedAiKeys(item: {
  url?: string;
  thumbnail?: string;
  imgSrc?: string;
}): string[] {
  const keys = new Set<string>();
  const rawCandidates = [item.imgSrc, item.thumbnail, item.url];
  for (const candidate of rawCandidates) {
    const trimmed = (candidate || '').trim();
    if (!trimmed) continue;
    keys.add(trimmed.toLowerCase());
    const norm = normalizeMediaDedupKey(trimmed);
    if (norm) keys.add(norm);
  }
  return Array.from(keys);
}

export function mergeAiVisionStatus(
  prev: AiVisionScreenerStatus | null,
  incoming?: AiVisionScreenerStatus | null,
  preferIncomingError = false
): AiVisionScreenerStatus | null {
  if (!incoming) return prev;
  if (!prev) return { ...incoming };

  const nextInspected = prev.imagesInspected + incoming.imagesInspected;
  const nextFlagged = prev.flaggedCount + incoming.flaggedCount;
  const nextModel = prev.modelUsed || incoming.modelUsed;
  const nextError = preferIncomingError
    ? incoming.error || (nextInspected === 0 ? prev.error : undefined)
    : nextInspected === 0
    ? incoming.error || prev.error
    : undefined;

  return {
    ran: prev.ran || incoming.ran,
    ...(nextModel ? { modelUsed: nextModel } : {}),
    imagesInspected: nextInspected,
    flaggedCount: nextFlagged,
    ...(nextError ? { error: nextError } : {}),
  };
}

export function dedupeBlockedAiRecords(
  existing: BlockedAiImageRecord[],
  incoming: BlockedAiImageRecord[]
): BlockedAiImageRecord[] {
  if (incoming.length === 0) return existing;
  const seenKeys = new Set<string>();
  const dedupedRecords: BlockedAiImageRecord[] = [];
  for (const rec of [...existing, ...incoming]) {
    const keys = extractBlockedAiKeys(rec);
    if (keys.length === 0 || keys.some((k) => seenKeys.has(k))) continue;
    for (const k of keys) seenKeys.add(k);
    dedupedRecords.push(rec);
  }
  return dedupedRecords;
}
