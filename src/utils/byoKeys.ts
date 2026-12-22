/**
 * Bring-your-own-key helpers for the web build.
 *
 * Keys entered in Settings are kept in this browser's localStorage and sent
 * to the FrameTrace server per-request as headers; the server uses them for
 * that request only and never persists them. If no user key is set, the
 * server falls back to its own environment variables (if any).
 */
export const GEMINI_KEY_STORAGE_KEY = 'frametrace_gemini_key_v1';

export function getStoredGeminiApiKey(): string {
  try {
    return (localStorage.getItem(GEMINI_KEY_STORAGE_KEY) || '').trim();
  } catch {
    return '';
  }
}

/** Spread into a fetch headers object: `{ ...geminiKeyHeader() }`. */
export function geminiKeyHeader(): Record<string, string> {
  const key = getStoredGeminiApiKey();
  return key ? { 'x-gemini-key': key } : {};
}
