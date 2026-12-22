import { SearchHistoryItem } from '../types/frametrace';
import { filterHistoryItems } from './frameMath';

/**
 * Filters search history items by query and optional pinned-only flag,
 * then stably sorts pinned items above unpinned items while preserving
 * relative order within each group.
 */
export function sortAndFilterHistory(
  items: SearchHistoryItem[],
  searchQuery: string,
  pinnedOnly = false
): SearchHistoryItem[] {
  const matched = filterHistoryItems(items, searchQuery);
  const scoped = pinnedOnly ? matched.filter((item) => Boolean(item.pinned)) : matched;
  const pinned: SearchHistoryItem[] = [];
  const unpinned: SearchHistoryItem[] = [];
  for (const item of scoped) {
    if (item.pinned) {
      pinned.push(item);
    } else {
      unpinned.push(item);
    }
  }
  return [...pinned, ...unpinned];
}

/**
 * Estimates the UTF-8 byte footprint of a single saved history record
 * as persisted in browser localStorage.
 */
export function estimateHistoryItemBytes(item: SearchHistoryItem): number {
  try {
    const serialized = JSON.stringify(item);
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(serialized).length;
    }
    return serialized.length * 2;
  } catch {
    return 0;
  }
}

/**
 * Formats a byte count into a compact human-readable storage label.
 */
export function formatCompactBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 B';
  }
  if (bytes < 1024) {
    return `${Math.round(bytes)} B`;
  }
  const kb = bytes / 1024;
  if (kb < 1024) {
    return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
  }
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}

/**
 * Partitions history records so pinned traces are preserved when clearing
 * unpinned items.
 */
export function removeUnpinnedHistoryItems(items: SearchHistoryItem[]): {
  kept: SearchHistoryItem[];
  removed: SearchHistoryItem[];
} {
  const kept: SearchHistoryItem[] = [];
  const removed: SearchHistoryItem[] = [];
  for (const item of items) {
    if (item.pinned) {
      kept.push(item);
    } else {
      removed.push(item);
    }
  }
  return { kept, removed };
}

export const HISTORY_BACKUP_SCHEMA = 'frametrace-history-backup-v1';

/**
 * Serializes Past Traces history into a portable local-first JSON backup file.
 */
export function buildHistoryBackupJson(items: SearchHistoryItem[]): string {
  return JSON.stringify(
    {
      schema: HISTORY_BACKUP_SCHEMA,
      exportedAt: new Date().toISOString(),
      count: items.length,
      items,
    },
    null,
    2
  );
}

export type HistoryImportResult =
  | {
      ok: true;
      merged: SearchHistoryItem[];
      addedCount: number;
      skippedCount: number;
    }
  | {
      ok: false;
      error: string;
    };

function isValidHistoryRecordCandidate(raw: unknown): raw is SearchHistoryItem {
  if (!raw || typeof raw !== 'object') return false;
  const rec = raw as Record<string, unknown>;
  return (
    typeof rec.id === 'string' &&
    rec.id.trim().length > 0 &&
    typeof rec.videoFilename === 'string' &&
    rec.videoFilename.trim().length > 0 &&
    typeof rec.searchedAt === 'string' &&
    rec.searchedAt.trim().length > 0
  );
}

/**
 * Parses a local JSON backup (either the wrapped backup schema or a raw array of
 * trace items), validates required fields, and merges unseen traces into existing
 * history without overwriting or duplicating existing IDs.
 */
export function parseAndMergeHistoryBackup(
  rawJson: string,
  existing: SearchHistoryItem[]
): HistoryImportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'Selected file is not valid JSON.' };
  }

  let candidateList: unknown[] | null = null;
  if (Array.isArray(parsed)) {
    candidateList = parsed;
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj.items)) {
      candidateList = obj.items;
    }
  }

  if (!candidateList) {
    return {
      ok: false,
      error: 'Backup JSON must contain a trace array or an "items" list.',
    };
  }

  const existingIds = new Set(existing.map((item) => item.id));
  const added: SearchHistoryItem[] = [];
  let skippedCount = 0;

  for (const raw of candidateList) {
    if (!isValidHistoryRecordCandidate(raw)) {
      skippedCount += 1;
      continue;
    }
    const id = raw.id.trim();
    if (existingIds.has(id)) {
      skippedCount += 1;
      continue;
    }
    existingIds.add(id);
    added.push({
      ...raw,
      id,
      videoFilename: raw.videoFilename.trim(),
      searchedAt: raw.searchedAt.trim(),
      frameCount: typeof raw.frameCount === 'number' && Number.isFinite(raw.frameCount) ? raw.frameCount : 0,
      summary: typeof raw.summary === 'string' ? raw.summary : '',
      likelyTitle: typeof raw.likelyTitle === 'string' ? raw.likelyTitle : raw.videoFilename.trim(),
      topLinks: Array.isArray(raw.topLinks) ? raw.topLinks : [],
      lensMatches: Array.isArray(raw.lensMatches) ? raw.lensMatches : [],
      geminiReport: raw.geminiReport ?? null,
      pinned: Boolean(raw.pinned),
    });
  }

  if (added.length === 0 && skippedCount === candidateList.length && candidateList.length > 0) {
    return { ok: true, merged: [...existing], addedCount: 0, skippedCount };
  }

  return {
    ok: true,
    merged: [...added, ...existing],
    addedCount: added.length,
    skippedCount,
  };
}
