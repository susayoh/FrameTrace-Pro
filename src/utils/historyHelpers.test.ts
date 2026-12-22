import assert from 'node:assert/strict';
import test from 'node:test';
import type { SearchHistoryItem } from '../types/frametrace.ts';
import {
  buildHistoryBackupJson,
  estimateHistoryItemBytes,
  formatCompactBytes,
  HISTORY_BACKUP_SCHEMA,
  parseAndMergeHistoryBackup,
  removeUnpinnedHistoryItems,
  sortAndFilterHistory,
} from './historyHelpers.ts';

function makeTrace(overrides: Partial<SearchHistoryItem>): SearchHistoryItem {
  return {
    id: overrides.id ?? 'trace_1',
    videoFilename: overrides.videoFilename ?? 'clip.mp4',
    searchedAt: overrides.searchedAt ?? '2026-12-19T10:00:00.000Z',
    frameCount: overrides.frameCount ?? 3,
    summary: overrides.summary ?? 'Sample forensic trace summary',
    likelyTitle: overrides.likelyTitle ?? 'Sample Title',
    topLinks: overrides.topLinks ?? [],
    geminiReport: overrides.geminiReport ?? null,
    lensMatches: overrides.lensMatches ?? [],
    pinned: overrides.pinned,
  };
}

test('sortAndFilterHistory floats pinned items first while preserving order within groups', () => {
  const items = [
    makeTrace({ id: 'a', videoFilename: 'alpha.mp4', pinned: false }),
    makeTrace({ id: 'b', videoFilename: 'beta.mp4', pinned: true }),
    makeTrace({ id: 'c', videoFilename: 'gamma.mp4', pinned: false }),
    makeTrace({ id: 'd', videoFilename: 'delta.mp4', pinned: true }),
  ];

  const sorted = sortAndFilterHistory(items, '', false);
  assert.deepEqual(
    sorted.map((item) => item.id),
    ['b', 'd', 'a', 'c']
  );

  const pinnedOnly = sortAndFilterHistory(items, '', true);
  assert.deepEqual(
    pinnedOnly.map((item) => item.id),
    ['b', 'd']
  );

  const searched = sortAndFilterHistory(items, 'alpha', false);
  assert.deepEqual(
    searched.map((item) => item.id),
    ['a']
  );
});

test('estimateHistoryItemBytes returns positive UTF-8 byte count matching JSON length', () => {
  const item = makeTrace({ id: 'utf8', summary: '日本語テスト clip summary' });
  const bytes = estimateHistoryItemBytes(item);
  assert.ok(bytes > JSON.stringify(item).length, 'UTF-8 multibyte summary should exceed UTF-16 code unit count');
});

test('formatCompactBytes formats bytes, KB, and MB cleanly', () => {
  assert.equal(formatCompactBytes(0), '0 B');
  assert.equal(formatCompactBytes(-10), '0 B');
  assert.equal(formatCompactBytes(512), '512 B');
  assert.equal(formatCompactBytes(1536), '1.5 KB');
  assert.equal(formatCompactBytes(42 * 1024), '42 KB');
  assert.equal(formatCompactBytes(1.5 * 1024 * 1024), '1.50 MB');
});

test('removeUnpinnedHistoryItems keeps pinned traces and returns unpinned items for cleanup', () => {
  const items = [
    makeTrace({ id: 'keep_1', pinned: true }),
    makeTrace({ id: 'drop_1', pinned: false }),
    makeTrace({ id: 'drop_2' }),
    makeTrace({ id: 'keep_2', pinned: true }),
  ];

  const { kept, removed } = removeUnpinnedHistoryItems(items);
  assert.deepEqual(
    kept.map((item) => item.id),
    ['keep_1', 'keep_2']
  );
  assert.deepEqual(
    removed.map((item) => item.id),
    ['drop_1', 'drop_2']
  );
});

test('buildHistoryBackupJson and parseAndMergeHistoryBackup round-trip and deduplicate cleanly', () => {
  const existing = [makeTrace({ id: 'keep_1', videoFilename: 'old.mp4', pinned: true })];
  const exported = buildHistoryBackupJson([
    makeTrace({ id: 'keep_1', videoFilename: 'duplicate.mp4', pinned: false }),
    makeTrace({ id: 'new_1', videoFilename: 'restored.mp4', pinned: true }),
  ]);

  const parsedWrapper = JSON.parse(exported) as { schema: string; count: number; items: unknown[] };
  assert.equal(parsedWrapper.schema, HISTORY_BACKUP_SCHEMA);
  assert.equal(parsedWrapper.count, 2);

  const result = parseAndMergeHistoryBackup(exported, existing);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.addedCount, 1);
    assert.equal(result.skippedCount, 1);
    assert.deepEqual(
      result.merged.map((item) => item.id),
      ['new_1', 'keep_1']
    );
    assert.equal(result.merged[0].pinned, true);
    assert.equal(result.merged[1].videoFilename, 'old.mp4');
  }

  // Raw array format with one malformed entry
  const rawArrResult = parseAndMergeHistoryBackup(
    JSON.stringify([{ bad: true }, makeTrace({ id: 'new_2', videoFilename: 'raw.mp4' })]),
    existing
  );
  assert.equal(rawArrResult.ok, true);
  if (rawArrResult.ok) {
    assert.equal(rawArrResult.addedCount, 1);
    assert.equal(rawArrResult.skippedCount, 1);
  }

  // Malformed JSON rejected cleanly
  const badJson = parseAndMergeHistoryBackup('{broken', existing);
  assert.equal(badJson.ok, false);
});
