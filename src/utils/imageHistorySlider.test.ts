import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSessionHistoryDedupeKey,
  clampSessionHistoryIndex,
  removeReverseImageSessionHistoryEntry,
  ReverseImageSessionHistoryEntry,
  upsertReverseImageSessionHistory,
} from './imageHistorySlider';

function makeDummyEntry(
  id: string,
  filename: string,
  dataUrl: string,
  title = 'Sample Title'
): ReverseImageSessionHistoryEntry {
  return {
    id,
    filename,
    processedAt: '2026-12-01T22:00:00.000Z',
    imageSnapshot: {
      filename,
      dataUrl,
      originalDataUrl: dataUrl,
      width: 1280,
      height: 720,
      originalWidth: 1280,
      originalHeight: 720,
      sizeBytes: 42000,
      sharpnessScore: 88.2,
      isCropped: false,
      activeRatio: 'original',
    },
    report: {
      likelyTitle: title,
      likelyCreatorOrSource: 'Creator',
      confidenceLevel: 'High',
      executiveSummary: 'Summary',
      visibleTextAndLogos: [],
      spokenQuotesOrLyrics: [],
      visualClues: {
        peopleOrCharacters: [],
        locationsOrSettings: [],
        mediaOrGameElements: [],
      },
      searchQueriesSuggested: [],
      groundedLinks: [],
      analyzedWithVideoAudio: false,
    },
    matches: [],
  };
}

test('upsertReverseImageSessionHistory appends distinct processed images chronologically', () => {
  const entry1 = makeDummyEntry('h1', 'gargantua.jpg', 'data:image/jpeg;base64,AAA111', 'Gargantua');
  const entry2 = makeDummyEntry('h2', 'doomsday_5.jpg', 'data:image/jpeg;base64,BBB222', 'Doctor Doom');

  const first = upsertReverseImageSessionHistory([], entry1);
  assert.equal(first.entries.length, 1);
  assert.equal(first.activeIndex, 0);

  const second = upsertReverseImageSessionHistory(first.entries, entry2);
  assert.equal(second.entries.length, 2);
  assert.equal(second.activeIndex, 1);
  assert.equal(second.entries[0].filename, 'gargantua.jpg');
  assert.equal(second.entries[1].filename, 'doomsday_5.jpg');
});

test('upsertReverseImageSessionHistory updates existing entry in place without duplicating', () => {
  const entry1 = makeDummyEntry('h1', 'gargantua.jpg', 'data:image/jpeg;base64,AAA111', 'Initial');
  const entry2 = makeDummyEntry('h2', 'doomsday_5.jpg', 'data:image/jpeg;base64,BBB222', 'Second');
  const updatedEntry1 = makeDummyEntry('h3', 'gargantua.jpg', 'data:image/jpeg;base64,AAA111', 'Refined Gargantua');

  const step1 = upsertReverseImageSessionHistory([], entry1);
  const step2 = upsertReverseImageSessionHistory(step1.entries, entry2);
  const step3 = upsertReverseImageSessionHistory(step2.entries, updatedEntry1);

  assert.equal(step3.entries.length, 2);
  assert.equal(step3.activeIndex, 0);
  assert.equal(step3.entries[0].report?.likelyTitle, 'Refined Gargantua');
});

test('clampSessionHistoryIndex clamps out-of-bounds indices safely', () => {
  assert.equal(clampSessionHistoryIndex(-5, 3), 0);
  assert.equal(clampSessionHistoryIndex(1, 3), 1);
  assert.equal(clampSessionHistoryIndex(99, 3), 2);
  assert.equal(clampSessionHistoryIndex(0, 0), -1);
});

test('removeReverseImageSessionHistoryEntry removes entry and adjusts activeIndex', () => {
  const e1 = makeDummyEntry('h1', 'one.jpg', 'data:1');
  const e2 = makeDummyEntry('h2', 'two.jpg', 'data:2');
  const e3 = makeDummyEntry('h3', 'three.jpg', 'data:3');

  const outcome = removeReverseImageSessionHistoryEntry([e1, e2, e3], 1, 2);
  assert.equal(outcome.entries.length, 2);
  assert.equal(outcome.activeIndex, 1);
  assert.equal(outcome.entries[1].filename, 'three.jpg');
});

test('buildSessionHistoryDedupeKey distinguishes cropped vs full geometry', () => {
  const e1 = makeDummyEntry('h1', 'one.jpg', 'data:1');
  const k1 = buildSessionHistoryDedupeKey(e1.filename, e1.imageSnapshot);
  const k2 = buildSessionHistoryDedupeKey(e1.filename, {
    ...e1.imageSnapshot,
    isCropped: true,
    activeRatio: '1:1',
  });
  assert.notEqual(k1, k2);
});
