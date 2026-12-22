import React, { useEffect, useState } from 'react';
import { AlertTriangle, Clock, RefreshCw, ShieldAlert, WifiOff } from 'lucide-react';
import { sanitizeFrameTraceErrorMessage } from '../../utils/safeModeStore';

export interface GeminiPausedFallbackBannerProps {
  /** Error or status message from Gemini (e.g., 429 cooldown, offline, API unavailable). */
  message: string;
  /** Optional cooldown remaining in seconds for a live ticking countdown. */
  cooldownSeconds?: number;
  /** True when the app automatically fell back to local cache / free web search. */
  fallbackActive?: boolean;
  /** Human-readable summary of what fallback source was used. */
  fallbackSummary?: string;
  /** Called when the user clicks the one-click Retry button. */
  onRetry?: () => void;
  /** Disable retry button while a search is already in flight. */
  isRetrying?: boolean;
  /** Optional test ID override. */
  testId?: string;
  /** Title label override (e.g., "Video Search Notice" vs "Image Search Notice"). */
  contextLabel?: string;
}

export function classifyGeminiBannerMode(message: string): 'paused' | 'offline' | 'error' {
  const lower = String(message || '').toLowerCase();
  if (/cooldown|429|rate[\s_-]*limit|quota|resource_exhausted|temporarily paused/i.test(lower)) {
    return 'paused';
  }
  if (/offline|network|failed to fetch|unavailable|missing|not configured|econnrefused|timeout/i.test(lower)) {
    return 'offline';
  }
  return 'error';
}

export function parseCooldownSecondsFromMessage(message: string): number {
  const match = String(message || '').match(/(\d+)\s*(?:s|sec|seconds?)\b/i);
  if (!match) return 0;
  const val = Number(match[1]);
  return Number.isFinite(val) && val > 0 ? Math.min(600, Math.round(val)) : 0;
}

export const GeminiPausedFallbackBanner: React.FC<GeminiPausedFallbackBannerProps> = ({
  message,
  cooldownSeconds,
  fallbackActive = false,
  fallbackSummary = 'Showing results from local fingerprint cache and free web search instead.',
  onRetry,
  isRetrying = false,
  testId = 'gemini-paused-fallback-banner',
  contextLabel = 'Search Notice',
}) => {
  const mode = classifyGeminiBannerMode(message);
  const initialSeconds =
    typeof cooldownSeconds === 'number' && cooldownSeconds > 0
      ? Math.round(cooldownSeconds)
      : mode === 'paused'
        ? parseCooldownSecondsFromMessage(message)
        : 0;

  const [secondsLeft, setSecondsLeft] = useState<number>(initialSeconds);

  useEffect(() => {
    setSecondsLeft(initialSeconds);
  }, [initialSeconds, message]);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [secondsLeft]);

  const isWarning = mode === 'paused' || mode === 'offline' || fallbackActive;
  const wrapperClass = isWarning
    ? 'bg-amber-950/30 border-amber-500/45'
    : 'bg-rose-950/30 border-rose-500/40';
  const titleClass = isWarning ? 'text-amber-200' : 'text-rose-200';
  const bodyClass = isWarning ? 'text-amber-100/85' : 'text-rose-300/90';

  const headingText =
    mode === 'paused'
      ? 'Gemini Temporarily Paused — Rate Limit Cooldown'
      : mode === 'offline'
        ? fallbackActive
          ? 'Gemini Offline — Using Local & Free Web Search'
          : 'Gemini Unavailable or Offline'
        : contextLabel;

  const sanitizedMsg = sanitizeFrameTraceErrorMessage(message);

  return (
    <div
      role="alert"
      data-testid={testId}
      className={`p-3.5 sm:p-4 rounded-lg border flex flex-wrap items-start justify-between gap-3 ${wrapperClass}`}
    >
      <div className="flex items-start gap-3 min-w-0 flex-1">
        {mode === 'paused' ? (
          <Clock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        ) : mode === 'offline' ? (
          <WifiOff className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        ) : fallbackActive ? (
          <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        ) : (
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
        )}

        <div className="space-y-1 text-xs min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className={`font-semibold ${titleClass}`}>{headingText}</p>
            {secondsLeft > 0 && (
              <span
                data-testid="gemini-cooldown-countdown"
                className="px-2 py-0.5 rounded bg-[#141311] border border-amber-500/40 font-mono text-[10px] text-amber-300"
              >
                Resumes in {secondsLeft}s
              </span>
            )}
            {fallbackActive && (
              <span
                data-testid="gemini-fallback-active-badge"
                className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 font-mono text-[10px] text-emerald-300"
              >
                Auto-Fallback Active
              </span>
            )}
          </div>
          <p className={`${bodyClass} leading-relaxed`}>{sanitizedMsg}</p>
          {fallbackActive && (
            <p className="text-[11px] font-mono text-[#C7C4BC]">{fallbackSummary}</p>
          )}
        </div>
      </div>

      {onRetry && (
        <button
          type="button"
          data-testid="gemini-retry-btn"
          disabled={isRetrying}
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#141311] hover:bg-[#2C2A26] disabled:opacity-50 border border-[#49463F] text-xs font-mono font-medium text-[#ECEAE4] transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-[#D97757] ${isRetrying ? 'animate-spin' : ''}`} />
          <span>
            {isRetrying
              ? 'Retrying...'
              : secondsLeft > 0
                ? 'Retry Now'
                : 'Retry with Gemini'}
          </span>
        </button>
      )}
    </div>
  );
};
