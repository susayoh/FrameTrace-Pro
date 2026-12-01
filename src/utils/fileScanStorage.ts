/**
 * IndexedDB HD File Tools Scan Store (`frametrace_file_scans_db`, object store `scans`, keyPath `id`).
 * Stores crisp HD (1280px @ 0.88 quality) preview images for saved File Tools history entries
 * so `localStorage` only holds lightweight text metadata while restored scan cards & the 2.5x/4.0x
 * Lightbox Optical Loupe display high-definition imagery.
 */

import type {
  FileToolsClusterSnapshot,
  FileToolsScanFileSummary,
} from '../types/frametrace';

const DB_NAME = 'frametrace_file_scans_db';
const DB_VERSION = 1;
const STORE_NAME = 'scans';

export interface HdFileScanStoredRecord {
  id: string;
  savedAt: string;
  clusterSnapshots: FileToolsClusterSnapshot[];
  topQualityFiles: FileToolsScanFileSummary[];
}

function openFileScansDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('IndexedDB is not available in this environment'));
      return;
    }

    const req = window.indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };

    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open frametrace_file_scans_db'));
  });
}

/**
 * Renders a crisp HD JPEG preview data URL (maxWidth = 1280, quality = 0.88) from a File
 * using high-quality bicubic canvas resampling (`imageSmoothingQuality = 'high'`).
 */
export async function renderHdPreviewDataUrl(
  file: File,
  maxWidth = 1280,
  quality = 0.88
): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Failed to decode image for HD preview: ${file.name}`));
      el.src = objectUrl;
    });

    const srcW = img.naturalWidth || img.width || 1;
    const srcH = img.naturalHeight || img.height || 1;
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
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, targetW, targetH);

    return canvas.toDataURL('image/jpeg', quality);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Saves an HD File Tools scan payload (up to 30 duplicate clusters + top quality files with 1280px @ 0.88 previews)
 * into IndexedDB `frametrace_file_scans_db`.
 */
export async function saveHdFileScanSnapshot(
  scanId: string,
  payload: {
    clusterSnapshots: FileToolsClusterSnapshot[];
    topQualityFiles: FileToolsScanFileSummary[];
  }
): Promise<void> {
  try {
    const db = await openFileScansDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const record: HdFileScanStoredRecord = {
        id: scanId,
        savedAt: new Date().toISOString(),
        clusterSnapshots: payload.clusterSnapshots,
        topQualityFiles: payload.topQualityFiles,
      };
      store.put(record);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error || new Error('Failed to save HD file scan snapshot'));
      };
    });
  } catch {
    // Gracefully ignore if IndexedDB is blocked or in private browsing mode
  }
}

/**
 * Loads an HD File Tools scan payload by `scanId` from IndexedDB `frametrace_file_scans_db`.
 */
export async function loadHdFileScanSnapshot(
  scanId: string
): Promise<HdFileScanStoredRecord | null> {
  if (!scanId) return null;
  try {
    const db = await openFileScansDb();
    return await new Promise<HdFileScanStoredRecord | null>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(scanId);
      req.onsuccess = () => {
        db.close();
        resolve((req.result as HdFileScanStoredRecord) || null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    });
  } catch {
    return null;
  }
}

/**
 * Deletes a single HD File Tools scan snapshot from IndexedDB when its history item is deleted.
 */
export async function deleteHdFileScanSnapshot(scanId: string): Promise<void> {
  if (!scanId) return;
  try {
    const db = await openFileScansDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(scanId);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // ignore errors
  }
}

/**
 * Clears all HD File Tools scan records from IndexedDB when the user clears PAST TRACES history.
 */
export async function clearAllHdFileScanSnapshots(): Promise<void> {
  try {
    const db = await openFileScansDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.clear();
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // ignore errors
  }
}
