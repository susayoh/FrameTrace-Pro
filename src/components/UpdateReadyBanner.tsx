import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, RefreshCw, RotateCw, X } from 'lucide-react';
import type {
  DesktopUpdaterBridge,
  DesktopUpdaterStatusPayload,
} from './filetools/DuplicateImagesPanel';
import { formatUpdaterReleaseNotes } from '../utils/updaterNotes';
import { getUpdaterBridge } from './AppUpdatesControl';

function getManualCheckForUpdatesFn():
  | (() => Promise<DesktopUpdaterStatusPayload>)
  | null {
  if (typeof window === 'undefined') return null;
  if (typeof window.electron?.checkForUpdates === 'function') {
    return () => window.electron!.checkForUpdates();
  }
  if (typeof window.frametraceDesktop?.updater?.checkForUpdates === 'function') {
    return () => window.frametraceDesktop!.updater!.checkForUpdates();
  }
  return null;
}

interface ToastState {
  message: string;
  tone: 'success' | 'info' | 'error';
}

export const UpdateReadyBanner: React.FC = () => {
  const [bridge, setBridge] = useState<DesktopUpdaterBridge | null>(() =>
    getUpdaterBridge()
  );
  const [state, setState] = useState<DesktopUpdaterStatusPayload | null>(null);
  const [dismissedVersionKey, setDismissedVersionKey] = useState<string | null>(null);
  const [isRestarting, setIsRestarting] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const manualCheckPendingRef = useRef(false);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = (message: string, tone: ToastState['tone'] = 'success') => {
    setToast({ message, tone });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 4500);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const activeBridge = getUpdaterBridge();
    setBridge(activeBridge);
    if (!activeBridge) return;

    let cancelled = false;
    const unsubscribe = activeBridge.onStatus((payload) => {
      if (cancelled || !payload) return;
      setState(payload);
      if (payload.status !== 'downloaded') {
        setActionError(null);
      }
      if (payload.status !== 'checking') {
        setIsChecking(false);
      }
      if (payload.status === 'error') {
        setIsRestarting(false);
        manualCheckPendingRef.current = false;
      } else if (
        payload.status === 'not-available' &&
        manualCheckPendingRef.current
      ) {
        manualCheckPendingRef.current = false;
        const version = payload.currentVersion
          ? `v${payload.currentVersion.replace(/^v/i, '')}`
          : '';
        showToast(
          payload.message ||
            (version
              ? `You're already up to date (${version}).`
              : "You're already up to date."),
          'success'
        );
      } else if (payload.status === 'available' || payload.status === 'downloaded') {
        manualCheckPendingRef.current = false;
      }
    });

    if (typeof activeBridge.getStatus === 'function') {
      void activeBridge
        .getStatus()
        .then((payload) => {
          if (cancelled || !payload) return;
          setState(payload);
        })
        .catch(() => {
          // Ignore initial sync failure; future updater:status events will still arrive
        });
    }

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  const versionKey = state?.availableVersion
    ? state.availableVersion.replace(/^v/i, '')
    : 'unknown';

  const manualCheckFn = getManualCheckForUpdatesFn();
  const showBanner = Boolean(
    bridge &&
      state &&
      state.status === 'downloaded' &&
      dismissedVersionKey !== versionKey
  );

  if (!showBanner && !toast) {
    return null;
  }

  const versionLabel = state?.availableVersion ? `v${versionKey}` : 'new version';
  const releaseNotes = state ? formatUpdaterReleaseNotes(state.releaseNotes) : null;

  const handleCheckForUpdates = async () => {
    const checkFn = getManualCheckForUpdatesFn();
    if (!checkFn || isChecking || isRestarting) return;

    manualCheckPendingRef.current = true;
    setIsChecking(true);
    setActionError(null);
    try {
      const result = await checkFn();
      if (result) {
        setState((prev) => ({ ...(prev ?? result), ...result }));
        if (result.status === 'not-available') {
          manualCheckPendingRef.current = false;
          const currentVer = result.currentVersion
            ? `v${result.currentVersion.replace(/^v/i, '')}`
            : '';
          showToast(
            result.message ||
              (currentVer
                ? `You're already up to date (${currentVer}).`
                : "You're already up to date."),
            'success'
          );
        } else if (result.status === 'dev') {
          manualCheckPendingRef.current = false;
          showToast(
            result.message || 'Auto-updates are disabled in development mode.',
            'info'
          );
        } else if (result.status === 'error') {
          manualCheckPendingRef.current = false;
          setActionError(result.message || 'Unable to check for updates.');
        }
      }
    } catch (err) {
      manualCheckPendingRef.current = false;
      setActionError(
        err instanceof Error ? err.message : 'Unable to check for updates.'
      );
    } finally {
      setIsChecking(false);
    }
  };

  const handleRestartToUpdate = async () => {
    if (!bridge || isRestarting) return;
    setIsRestarting(true);
    setActionError(null);
    try {
      const result = await bridge.installUpdate();
      if (!result?.ok) {
        setIsRestarting(false);
        setActionError(result?.message || 'Unable to restart to install the update.');
      }
    } catch (err) {
      setIsRestarting(false);
      setActionError(
        err instanceof Error ? err.message : 'Unable to restart to install the update.'
      );
    }
  };

  return (
    <>
      {showBanner && (
        <div
          role="status"
          aria-live="polite"
          data-testid="update-ready-banner"
          className="px-3 sm:px-6 py-2.5 bg-[#13161A] border-b border-emerald-500/35 shrink-0"
        >
          <div className="max-w-[1600px] mx-auto flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <p className="text-xs font-mono text-[#ECEAE4] leading-snug">
                  <span className="font-semibold text-emerald-400">
                    Update {versionLabel} ready
                  </span>{' '}
                  <span className="text-[#A6A29A]">
                    — Downloaded in the background. Restart to apply.
                  </span>
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {manualCheckFn && (
                  <button
                    type="button"
                    data-testid="update-ready-banner-check-btn"
                    disabled={isChecking || isRestarting}
                    onClick={() => void handleCheckForUpdates()}
                    className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1 rounded bg-[#0B0C0E] hover:bg-[#1A1917] border border-[#312F2B] hover:border-[#D4A853]/60 text-[11px] font-mono font-medium text-[#ECEAE4] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <RefreshCw
                      className={`w-3 h-3 shrink-0 ${isChecking ? 'animate-spin' : ''}`}
                    />
                    <span>{isChecking ? 'Checking...' : 'Check for updates'}</span>
                  </button>
                )}

                <button
                  type="button"
                  data-testid="update-ready-banner-restart-btn"
                  disabled={isRestarting}
                  onClick={() => void handleRestartToUpdate()}
                  className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1 rounded bg-[#D97757] hover:bg-[#E28769] text-[#141311] text-[11px] font-mono font-semibold transition-colors cursor-pointer disabled:opacity-60"
                >
                  <RotateCw
                    className={`w-3 h-3 shrink-0 ${isRestarting ? 'animate-spin' : ''}`}
                  />
                  <span>{isRestarting ? 'Restarting...' : 'Restart to update'}</span>
                </button>

                <button
                  type="button"
                  data-testid="update-ready-banner-dismiss-btn"
                  aria-label="Dismiss update notification"
                  onClick={() => setDismissedVersionKey(versionKey)}
                  className="p-1 rounded text-[#A6A29A] hover:text-[#ECEAE4] hover:bg-[#1E2126] transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div
              data-testid="update-ready-banner-notes"
              className="px-3 py-2 rounded bg-[#0B0C0E] border border-[#312F2B] max-h-36 overflow-y-auto"
            >
              <p className="text-[10px] font-mono uppercase tracking-wider text-[#D4A853] mb-1">
                Release Notes
              </p>
              <p className="text-xs font-mono text-[#ECEAE4]/90 whitespace-pre-line leading-relaxed">
                {releaseNotes || 'No release notes were provided for this update.'}
              </p>
            </div>

            {actionError && (
              <p
                data-testid="update-ready-banner-error"
                className="text-[11px] font-mono text-rose-400"
              >
                {actionError}
              </p>
            )}
          </div>
        </div>
      )}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          data-testid="update-ready-banner-toast"
          className={`fixed bottom-4 right-4 z-50 flex items-center gap-2.5 px-3.5 py-2.5 rounded-md bg-[#13161A] border shadow-lg text-xs font-mono text-[#ECEAE4] ${
            toast.tone === 'error'
              ? 'border-rose-500/50'
              : toast.tone === 'info'
              ? 'border-[#D4A853]/50'
              : 'border-emerald-500/50'
          }`}
        >
          <CheckCircle2
            className={`w-4 h-4 shrink-0 ${
              toast.tone === 'error'
                ? 'text-rose-400'
                : toast.tone === 'info'
                ? 'text-[#D4A853]'
                : 'text-emerald-400'
            }`}
          />
          <span>{toast.message}</span>
          <button
            type="button"
            aria-label="Dismiss toast notification"
            onClick={() => {
              if (toastTimerRef.current !== null) {
                window.clearTimeout(toastTimerRef.current);
                toastTimerRef.current = null;
              }
              setToast(null);
            }}
            className="p-0.5 rounded text-[#A6A29A] hover:text-[#ECEAE4] hover:bg-[#1E2126] transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </>
  );
};
