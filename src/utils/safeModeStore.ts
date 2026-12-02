import { useCallback, useEffect, useState } from 'react';

export const GLOBAL_SAFE_MODE_STORAGE_KEY = 'frametrace_global_safe_mode_v1';
export const SAFE_MODE_CHANGED_EVENT = 'frametrace-safe-mode-changed';

export const FRAMETRACE_RATE_LIMIT_MESSAGE =
  'FrameTrace Engine is temporarily busy. Please wait a moment and try again, or use the instant lookup tools below.';
export const FRAMETRACE_UNAVAILABLE_MESSAGE =
  'FrameTrace Deep Analysis is temporarily unavailable. Instant visual lookup tools remain ready below.';
export const FRAMETRACE_GENERIC_ERROR_MESSAGE =
  "FrameTrace Engine couldn't complete this scan right now. Please retry in a moment.";

/**
 * Reads the Global Safe Mode setting from localStorage.
 * Strictly defaults to `true` (Safe Mode ON) when unset or unreadable.
 */
export function getGlobalSafeMode(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return true;
    }
    const stored = window.localStorage.getItem(GLOBAL_SAFE_MODE_STORAGE_KEY);
    if (stored === 'false') {
      return false;
    }
    return true;
  } catch {
    return true;
  }
}

/**
 * Persists Global Safe Mode and dispatches a `frametrace-safe-mode-changed` event
 * so all 4 search tabs stay synced in real time when toggled in Studio Settings.
 */
export function setGlobalSafeMode(enabled: boolean): boolean {
  const normalized = Boolean(enabled);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(
        GLOBAL_SAFE_MODE_STORAGE_KEY,
        normalized ? 'true' : 'false'
      );
      window.localStorage.setItem(
        'frametrace_safesearch_off_v1',
        normalized ? 'false' : 'true'
      );
    }
  } catch {
    // ignore storage errors
  }

  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(
        new CustomEvent(SAFE_MODE_CHANGED_EVENT, { detail: { enabled: normalized } })
      );
      window.dispatchEvent(new Event('frametrace-serp-config-updated'));
    } catch {
      // ignore event dispatch errors
    }
  }

  return normalized;
}

/**
 * React hook keeping any search tab or panel synchronized with Global Safe Mode.
 */
export function useGlobalSafeMode(): readonly [boolean, (enabled: boolean) => void] {
  const [safeMode, setSafeModeState] = useState<boolean>(() => getGlobalSafeMode());

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleCustomEvent = (event: Event) => {
      const detail = (event as CustomEvent<{ enabled?: boolean }> | undefined)?.detail;
      if (detail && typeof detail.enabled === 'boolean') {
        setSafeModeState(detail.enabled);
      } else {
        setSafeModeState(getGlobalSafeMode());
      }
    };

    const handleStorage = (event: StorageEvent) => {
      if (!event.key || event.key === GLOBAL_SAFE_MODE_STORAGE_KEY) {
        setSafeModeState(getGlobalSafeMode());
      }
    };

    window.addEventListener(SAFE_MODE_CHANGED_EVENT, handleCustomEvent);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener(SAFE_MODE_CHANGED_EVENT, handleCustomEvent);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const updateSafeMode = useCallback((enabled: boolean) => {
    const next = setGlobalSafeMode(enabled);
    setSafeModeState(next);
  }, []);

  return [safeMode, updateSafeMode] as const;
}

/**
 * Normalizes backend or provider errors into clean, product-grade FrameTrace Engine copy,
 * removing internal provider names, raw billing links, "AI Studio", and "Secrets panel".
 */
export function sanitizeFrameTraceErrorMessage(rawMessage?: string | null): string {
  const msg = String(rawMessage || '').trim();
  if (!msg) return FRAMETRACE_GENERIC_ERROR_MESSAGE;

  if (
    /^(?:Please (?:upload|select|enable|enter)|Unsupported file format|No image found on clipboard)/i.test(
      msg
    )
  ) {
    return msg;
  }

  if (
    /429|RESOURCE_EXHAUSTED|rate[\s_-]*limit|too many requests|quota|temporarily busy/i.test(
      msg
    )
  ) {
    return FRAMETRACE_RATE_LIMIT_MESSAGE;
  }

  if (
    /AI Studio|aistudio|Secrets\s*panel|Secrets\b|billing-enabled|GEMINI_API_KEY|SERPAPI_KEY|SERPER_API_KEY|PERMISSION_DENIED|API_KEY_INVALID|not configured|temporarily unavailable|\b401\b|\b403\b/i.test(
      msg
    )
  ) {
    return FRAMETRACE_UNAVAILABLE_MESSAGE;
  }

  return FRAMETRACE_GENERIC_ERROR_MESSAGE;
}
