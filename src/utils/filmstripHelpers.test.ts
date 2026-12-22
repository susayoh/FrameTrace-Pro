import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBatchCropDimensionPreviews,
  detectFrameFormat,
  formatFrameBytes,
  getContactSheetGridClass,
  swapCompareFrameOrder,
} from './filmstripHelpers';
import { ExtractedFrame } from '../types/frametrace';

function makeFrame(id: string, formattedTime: string, width = 1280, height = 720): ExtractedFrame {
  return {
    id,
    dataUrl: 'data:image/jpeg;base64,abc',
    originalDataUrl: 'data:image/jpeg;base64,abc',
    timestamp: 1,
    formattedTime,
    width,
    height,
    originalWidth: width,
    originalHeight: height,
    sizeBytes: 1024,
    sharpnessScore: 50,
    selected: true,
    isCropped: false,
    source: 'auto',
  };
}

test('detectFrameFormat maps common data URL mime types and falls back cleanly', () => {
  assert.equal(detectFrameFormat('data:image/jpeg;base64,AAA'), 'JPEG (image/jpeg)');
  assert.equal(detectFrameFormat('data:image/jpg;base64,AAA'), 'JPEG (image/jpeg)');
  assert.equal(detectFrameFormat('data:image/png;base64,AAA'), 'PNG (image/png)');
  assert.equal(detectFrameFormat('data:image/webp;base64,AAA'), 'WebP (image/webp)');
  assert.equal(detectFrameFormat('data:image/avif;base64,AAA'), 'AVIF (image/avif)');
  assert.equal(detectFrameFormat('https://example.com/frame.jpg'), 'JPEG (image/jpeg)');
});

test('formatFrameBytes formats bytes, kilobytes, and megabytes', () => {
  assert.equal(formatFrameBytes(0), '0 B');
  assert.equal(formatFrameBytes(-5), '0 B');
  assert.equal(formatFrameBytes(512), '512 B');
  assert.equal(formatFrameBytes(2048), '2.0 KB');
  assert.equal(formatFrameBytes(15360), '15 KB');
  assert.equal(formatFrameBytes(2 * 1024 * 1024), '2.00 MB');
});

test('buildBatchCropDimensionPreviews respects limit and calculates target dimensions', () => {
  const frames = [
    makeFrame('f1', '00:01.0', 1280, 720),
    makeFrame('f2', '00:02.0', 1280, 720),
    makeFrame('f3', '00:03.0', 1280, 720),
  ];
  const previews = buildBatchCropDimensionPreviews(frames, '1:1', 2);
  assert.equal(previews.length, 2);
  assert.equal(previews[0].frameId, 'f1');
  assert.equal(previews[0].targetWidth, previews[0].targetHeight);
  assert.equal(previews[0].targetWidth, 720);
});

test('swapCompareFrameOrder swaps first two IDs and preserves trailing IDs', () => {
  assert.deepEqual(swapCompareFrameOrder(['a', 'b', 'c'], []), ['b', 'a', 'c']);
  assert.deepEqual(swapCompareFrameOrder(['only'], ['x', 'y', 'z']), ['y', 'x', 'z']);
  assert.deepEqual(swapCompareFrameOrder(['single'], []), []);
  assert.deepEqual(swapCompareFrameOrder([], ['single']), ['single']);
});

test('getContactSheetGridClass returns responsive grid classes for 2, 3, and 4+ frames', () => {
  assert.equal(getContactSheetGridClass(2), 'grid-cols-1 sm:grid-cols-2');
  assert.equal(getContactSheetGridClass(3), 'grid-cols-1 sm:grid-cols-3');
  assert.equal(
    getContactSheetGridClass(4),
    'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'
  );
});
