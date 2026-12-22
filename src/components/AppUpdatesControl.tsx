import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  RefreshCw,
  RotateCw,
} from 'lucide-react';
import type {
  DesktopUpdaterBridge,
  DesktopUpdaterStatusPayload,
} from './filetools/DuplicateImagesPanel';
import {
  compareReleaseVersions,
  formatUpdaterReleaseNotes,
  isSafeGitHubReleaseUrl,
} from '../utils/updaterNotes';
import {
  GITHUB_RELEASES_API_URL,
  GITHUB_RELEASES_PAGE_URL,
  GITHUB_REPO,
  normalizeVersionString,
  readCachedReleaseCheck,
  shouldRunSilentStartupCheck,
  writeCachedReleaseCheck,
} from '../utils/appVersionMeta';

interface AppUpdatesControlProps {
  fallbackVersion?: string;
}

export interface WebReleaseState {
  status: 'idle' | 'checking' | 'available' | 'not-available' | 'error';
  latestVersion: string | null;
  releaseUrl: string | null;
  releaseNotes: string | null;
  message: string;
}

export function getUpdaterBridge(): DesktopUpdaterBridge | null {
  if (typeof window === 'undefined') return null;
  const desktop = window.frametraceDesktop;
  if (!desktop?.isDesktop || !desktop.updater) return null;
  return desktop.updater;
}

export interface AppUpdaterController {
  bridge: DesktopUpdaterBridge | null;
  isDesktop: boolean;
  appVersion: string;
  state: DesktopUpdaterStatusPayload;
  webState: WebReleaseState;
  isRestarting: boolean;
  lastCheckedAt: number | null;
  releaseNotesUrl: string;
  handleCheckGitHubReleases: () => Promise<void>;
  handleCheckForUpdates: () => Promise<void>;
  handleRestartToUpdate: () => Promise<void>;
  handleCheckNow: () => Promise<void>;
}

/**
 * Shared hook encapsulating the existing Electron IPC auto-updater and Web
 * GitHub Releases check state and handlers.
 */
export function useAppUpdaterState(fallbackVersion = '1.0.2'): AppUpdaterController {
  const [bridge, setBridge] = useState<DesktopUpdaterBridge | null>(() =>
    getUpdaterBridge()
  );
  const [state, setState] = useState<DesktopUpdaterStatusPayload>({
    status: 'idle',
    currentVersion: fallbackVersion,
    availableVersion: null,
    percent: null,
    message: '',
  });
  const [webState, setWebState] = useState<WebReleaseState>({
    status: 'idle',
    latestVersion: null,
    releaseUrl: null,
    releaseNotes: null,
    message: 'Auto-install runs in the desktop app. Check GitHub Releases for newer versions.',
  });
  const [isRestarting, setIsRestarting] = useState(false);
  const [lastCheckedAt, setLastCheckedAt] = useState<number | null>(null);
  const didRunStartupCheckRef = useRef(false);

  useEffect(() => {
    const activeBridge = getUpdaterBridge();
    setBridge(activeBridge);
    if (!activeBridge) return;

    let cancelled = false;
    const unsubscribe = activeBridge.onStatus((payload) => {
      if (cancelled || !payload) return;
      setState((prev) => ({
        ...prev,
        ...payload,
        currentVersion: payload.currentVersion || prev.currentVersion || fallbackVersion,
      }));
      if (
        payload.status === 'available' ||
        payload.status === 'not-available' ||
        payload.status === 'downloaded'
      ) {
        setLastCheckedAt(Date.now());
      }
      if (payload.status === 'error') {
        setIsRestarting(false);
      }
    });

    if (typeof activeBridge.getStatus === 'function') {
      void activeBridge
        .getStatus()
        .then((payload) => {
          if (cancelled || !payload) return;
          setState((prev) => ({
            ...prev,
            ...payload,
            currentVersion: payload.currentVersion || prev.currentVersion || fallbackVersion,
          }));
        })
        .catch(() => {
          // Ignore initial status sync failure; user can still click Check now
        });
    }

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [fallbackVersion]);

  // Silent 24h-cached startup check in web mode (zero background API spam, zero error noise)
  useEffect(() => {
    if (getUpdaterBridge()) return;
    if (didRunStartupCheckRef.current) return;
    didRunStartupCheckRef.current = true;

    const storage = typeof window !== 'undefined' ? window.localStorage : null;
    const currentVer = normalizeVersionString(fallbackVersion);
    const cached = readCachedReleaseCheck(storage);

    if (cached) {
      setLastCheckedAt(cached.checkedAt);
      const safeCachedUrl =
        cached.releaseUrl && isSafeGitHubReleaseUrl(cached.releaseUrl, GITHUB_REPO)
          ? cached.releaseUrl
          : GITHUB_RELEASES_PAGE_URL;
      if (cached.latestVersion && compareReleaseVersions(cached.latestVersion, currentVer) > 0) {
        setWebState({
          status: 'available',
          latestVersion: cached.latestVersion,
          releaseUrl: safeCachedUrl,
          releaseNotes: cached.releaseNotes,
          message: `Desktop release v${cached.latestVersion} is available on GitHub.`,
        });
      } else {
        setWebState({
          status: 'not-available',
          latestVersion: cached.latestVersion || currentVer,
          releaseUrl: safeCachedUrl,
          releaseNotes: null,
          message: `You are up to date (v${currentVer}).`,
        });
      }
    }

    if (!shouldRunSilentStartupCheck(cached)) {
      return;
    }

    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch(GITHUB_RELEASES_API_URL, {
          headers: {
            Accept: 'application/vnd.github+json',
          },
        });
        if (cancelled) return;

        const now = Date.now();
        if (response.status === 404) {
          writeCachedReleaseCheck(storage, {
            checkedAt: now,
            latestVersion: null,
            releaseUrl: GITHUB_RELEASES_PAGE_URL,
            releaseNotes: null,
            hasRelease: false,
          });
          setLastCheckedAt(now);
          setWebState({
            status: 'not-available',
            latestVersion: null,
            releaseUrl: GITHUB_RELEASES_PAGE_URL,
            releaseNotes: null,
            message: 'No published GitHub releases found yet.',
          });
          return;
        }

        if (!response.ok) return;

        const data = (await response.json()) as {
          tag_name?: string;
          html_url?: string;
          body?: string;
        };
        if (cancelled) return;

        const tag = typeof data.tag_name === 'string' ? data.tag_name.trim() : '';
        const cleanLatest = tag.replace(/^v/i, '');
        const safeUrl = isSafeGitHubReleaseUrl(data.html_url, GITHUB_REPO)
          ? data.html_url!
          : GITHUB_RELEASES_PAGE_URL;
        const notes = formatUpdaterReleaseNotes(data.body, 1500);
        const isNewer = Boolean(cleanLatest && compareReleaseVersions(cleanLatest, currentVer) > 0);

        writeCachedReleaseCheck(storage, {
          checkedAt: now,
          latestVersion: cleanLatest || currentVer,
          releaseUrl: safeUrl,
          releaseNotes: isNewer ? notes : null,
          hasRelease: true,
        });

        setLastCheckedAt(now);
        if (isNewer) {
          setWebState({
            status: 'available',
            latestVersion: cleanLatest,
            releaseUrl: safeUrl,
            releaseNotes: notes,
            message: `Desktop release v${cleanLatest} is available on GitHub.`,
          });
        } else {
          setWebState({
            status: 'not-available',
            latestVersion: cleanLatest || currentVer,
            releaseUrl: safeUrl,
            releaseNotes: null,
            message: `You are up to date (v${currentVer}).`,
          });
        }
      } catch {
        // Silent failure: never show error banners or overwrite a valid cache when offline
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [fallbackVersion]);

  const handleCheckGitHubReleases = useCallback(async () => {
    if (webState.status === 'checking') return;
    setWebState((prev) => ({
      ...prev,
      status: 'checking',
      message: 'Checking GitHub Releases...',
    }));

    const storage = typeof window !== 'undefined' ? window.localStorage : null;

    try {
      const response = await fetch(GITHUB_RELEASES_API_URL, {
        headers: {
          Accept: 'application/vnd.github+json',
        },
      });

      if (response.status === 404) {
        const now = Date.now();
        writeCachedReleaseCheck(storage, {
          checkedAt: now,
          latestVersion: null,
          releaseUrl: GITHUB_RELEASES_PAGE_URL,
          releaseNotes: null,
          hasRelease: false,
        });
        setLastCheckedAt(now);
        setWebState({
          status: 'not-available',
          latestVersion: null,
          releaseUrl: GITHUB_RELEASES_PAGE_URL,
          releaseNotes: null,
          message: 'No published GitHub releases found yet.',
        });
        return;
      }

      if (!response.ok) {
        throw new Error(`GitHub API returned ${response.status}`);
      }

      const data = (await response.json()) as {
        tag_name?: string;
        html_url?: string;
        body?: string;
      };

      const tag = typeof data.tag_name === 'string' ? data.tag_name.trim() : '';
      const cleanLatest = tag.replace(/^v/i, '');
      const safeUrl = isSafeGitHubReleaseUrl(data.html_url, GITHUB_REPO)
        ? data.html_url!
        : GITHUB_RELEASES_PAGE_URL;
      const notes = formatUpdaterReleaseNotes(data.body, 1500);
      const currentVer = normalizeVersionString(fallbackVersion);
      const now = Date.now();
      const isNewer = Boolean(cleanLatest && compareReleaseVersions(cleanLatest, currentVer) > 0);

      writeCachedReleaseCheck(storage, {
        checkedAt: now,
        latestVersion: cleanLatest || currentVer,
        releaseUrl: safeUrl,
        releaseNotes: isNewer ? notes : null,
        hasRelease: true,
      });

      setLastCheckedAt(now);
      if (isNewer) {
        setWebState({
          status: 'available',
          latestVersion: cleanLatest,
          releaseUrl: safeUrl,
          releaseNotes: notes,
          message: `Desktop release v${cleanLatest} is available on GitHub.`,
        });
      } else {
        setWebState({
          status: 'not-available',
          latestVersion: cleanLatest || currentVer,
          releaseUrl: safeUrl,
          releaseNotes: null,
          message: `You are up to date (v${currentVer}).`,
        });
      }
    } catch {
      setLastCheckedAt(Date.now());
      setWebState({
        status: 'error',
        latestVersion: null,
        releaseUrl: GITHUB_RELEASES_PAGE_URL,
        releaseNotes: null,
        message: 'Could not reach GitHub Releases right now.',
      });
    }
  }, [fallbackVersion, webState.status]);

  const handleCheckForUpdates = useCallback(async () => {
    if (!bridge) return;
    const isBusy =
      state.status === 'checking' ||
      state.status === 'downloading' ||
      state.status === 'available' ||
      isRestarting;
    if (isBusy) return;

    setState((prev) => ({
      ...prev,
      status: 'checking',
      message: 'Checking for updates...',
    }));
    try {
      const next = await bridge.checkForUpdates();
      setLastCheckedAt(Date.now());
      if (next) {
        setState((prev) => ({
          ...prev,
          ...next,
          currentVersion: next.currentVersion || prev.currentVersion || fallbackVersion,
        }));
      }
    } catch (err) {
      setLastCheckedAt(Date.now());
      setState((prev) => ({
        ...prev,
        status: 'error',
        message: err instanceof Error ? err.message : 'Unable to check for updates.',
      }));
    }
  }, [bridge, fallbackVersion, isRestarting, state.status]);

  const handleRestartToUpdate = useCallback(async () => {
    if (!bridge || isRestarting) return;
    setIsRestarting(true);
    try {
      const result = await bridge.installUpdate();
      if (!result?.ok) {
        setIsRestarting(false);
        setState((prev) => ({
          ...prev,
          status: 'error',
          message: result?.message || 'Unable to install update right now.',
        }));
      }
    } catch (err) {
      setIsRestarting(false);
      setState((prev) => ({
        ...prev,
        status: 'error',
        message: err instanceof Error ? err.message : 'Unable to restart for update.',
      }));
    }
  }, [bridge, isRestarting]);

  const handleCheckNow = useCallback(async () => {
    if (bridge) {
      await handleCheckForUpdates();
    } else {
      await handleCheckGitHubReleases();
    }
  }, [bridge, handleCheckForUpdates, handleCheckGitHubReleases]);

  const isDesktop = Boolean(bridge);
  const appVersion = normalizeVersionString(
    isDesktop ? state.currentVersion || fallbackVersion : fallbackVersion
  );
  const releaseNotesUrl =
    !isDesktop && webState.releaseUrl && isSafeGitHubReleaseUrl(webState.releaseUrl, GITHUB_REPO)
      ? webState.releaseUrl
      : GITHUB_RELEASES_PAGE_URL;

  return {
    bridge,
    isDesktop,
    appVersion,
    state,
    webState,
    isRestarting,
    lastCheckedAt,
    releaseNotesUrl,
    handleCheckGitHubReleases,
    handleCheckForUpdates,
    handleRestartToUpdate,
    handleCheckNow,
  };
}

export const AppUpdatesControl: React.FC<AppUpdatesControlProps> = ({
  fallbackVersion = '1.0.2',
}) => {
  const {
    bridge,
    appVersion,
    state,
    webState,
    isRestarting,
    handleCheckGitHubReleases,
    handleCheckForUpdates,
    handleRestartToUpdate,
  } = useAppUpdaterState(fallbackVersion);

  if (!bridge) {
    const cleanFallback = appVersion;
    const isWebChecking = webState.status === 'checking';
    const isWebAvailable = webState.status === 'available';
    const webVersionLabel = webState.latestVersion
      ? `v${webState.latestVersion.replace(/^v/i, '')}`
      : null;

    return (
      <div
        data-testid="app-updates-control"
        className="p-3 rounded-md bg-[#13161A] border border-[#312F2B] space-y-2"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {webState.status === 'error' ? (
              <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
            ) : webState.status === 'not-available' ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            ) : isWebAvailable ? (
              <Download className="w-3.5 h-3.5 text-[#D97757] shrink-0" />
            ) : (
              <RefreshCw
                className={`w-3.5 h-3.5 text-[#D4A853] shrink-0 ${
                  isWebChecking ? 'animate-spin' : ''
                }`}
              />
            )}
            <span className="text-xs font-semibold text-[#ECEAE4] font-mono">
              Updates
            </span>
            <span
              data-testid="app-updates-version"
              className="px-1.5 py-0.5 rounded bg-[#0B0C0E] border border-[#312F2B] text-[10px] font-mono text-[#D4A853]"
            >
              v{cleanFallback}
            </span>
            <span
              data-testid="app-updates-web-badge"
              className="px-1.5 py-0.5 rounded bg-[#0B0C0E] border border-[#312F2B] text-[10px] font-mono text-[#A6A29A]"
            >
              Web mode
            </span>
            {isWebAvailable && (
              <span
                role="status"
                aria-live="polite"
                data-testid="app-updates-available-badge"
                className="inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded bg-[#D97757]/15 border border-[#D97757]/50 text-[10px] font-mono font-semibold text-[#D97757] animate-pulse motion-reduce:animate-none"
              >
                <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
                  <span className="absolute inline-flex h-full w-full rounded-full bg-[#D97757] opacity-75 animate-ping motion-reduce:animate-none" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-[#D97757]" />
                </span>
                <span>
                  {webVersionLabel ? `${webVersionLabel} available` : 'New update'}
                </span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {isWebAvailable && webState.releaseUrl && (
              <a
                href={webState.releaseUrl}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="app-updates-release-link"
                className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1 rounded bg-[#D97757] hover:bg-[#E28769] text-[#141311] text-[11px] font-mono font-semibold transition-colors"
              >
                <span>View Release</span>
                <ExternalLink className="w-3 h-3 shrink-0" />
              </a>
            )}
            <button
              type="button"
              data-testid="app-updates-check-btn"
              disabled={isWebChecking}
              onClick={() => void handleCheckGitHubReleases()}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1 rounded bg-[#0B0C0E] hover:bg-[#1A1917] border border-[#312F2B] hover:border-[#D4A853]/60 text-[11px] font-mono font-medium text-[#ECEAE4] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <RefreshCw
                className={`w-3 h-3 shrink-0 ${isWebChecking ? 'animate-spin' : ''}`}
              />
              <span>{isWebChecking ? 'Checking...' : 'Check for updates'}</span>
            </button>
          </div>
        </div>

        <p
          data-testid="app-updates-status-text"
          className={`text-[11px] font-mono leading-snug ${
            webState.status === 'error'
              ? 'text-rose-400'
              : webState.status === 'not-available'
              ? 'text-emerald-400'
              : 'text-[#A6A29A]'
          }`}
        >
          {webState.message}
        </p>

        {isWebAvailable && webState.releaseNotes && (
          <div
            data-testid="app-updates-web-notes"
            className="px-2.5 py-2 rounded bg-[#0B0C0E] border border-[#312F2B] max-h-28 overflow-y-auto"
          >
            <p className="text-[10px] font-mono uppercase tracking-wider text-[#D4A853] mb-1">
              Release Notes
            </p>
            <p className="text-[11px] font-mono text-[#ECEAE4]/90 whitespace-pre-line leading-relaxed">
              {webState.releaseNotes}
            </p>
          </div>
        )}
      </div>
    );
  }

  const displayVersion = appVersion;
  const isChecking = state.status === 'checking';
  const isDownloading = state.status === 'downloading';
  const isAvailable = state.status === 'available';
  const isDownloaded = state.status === 'downloaded';
  const isBusy = isChecking || isDownloading || isAvailable || isRestarting;
  const availableVersionLabel = state.availableVersion
    ? `v${state.availableVersion.replace(/^v/i, '')}`
    : null;
  const clampedPercent =
    typeof state.percent === 'number'
      ? Math.max(0, Math.min(100, Math.round(state.percent)))
      : 0;

  let statusText = state.message || '';
  if (!statusText) {
    switch (state.status) {
      case 'checking':
        statusText = 'Checking for updates...';
        break;
      case 'available':
        statusText = availableVersionLabel
          ? `Update ${availableVersionLabel} available. Starting download...`
          : 'Update available. Starting download...';
        break;
      case 'downloading':
        statusText = `Downloading update... ${clampedPercent}%`;
        break;
      case 'downloaded':
        statusText = availableVersionLabel
          ? `Update ${availableVersionLabel} ready to install.`
          : 'Update ready to install.';
        break;
      case 'not-available':
        statusText = `You are up to date (v${displayVersion}).`;
        break;
      case 'dev':
        statusText = 'Auto-updates are disabled in development mode.';
        break;
      default:
        statusText = 'Desktop updates via GitHub Releases';
    }
  }

  return (
    <div
      data-testid="app-updates-control"
      className="p-3 rounded-md bg-[#13161A] border border-[#312F2B] space-y-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {isDownloaded ? (
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          ) : state.status === 'error' ? (
            <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
          ) : isDownloading || isAvailable ? (
            <Download className="w-3.5 h-3.5 text-[#D97757] shrink-0" />
          ) : (
            <RefreshCw
              className={`w-3.5 h-3.5 text-[#D4A853] shrink-0 ${
                isChecking ? 'animate-spin' : ''
              }`}
            />
          )}
          <span className="text-xs font-semibold text-[#ECEAE4] font-mono">
            Updates
          </span>
          <span
            data-testid="app-updates-version"
            className="px-1.5 py-0.5 rounded bg-[#0B0C0E] border border-[#312F2B] text-[10px] font-mono text-[#D4A853]"
          >
            v{displayVersion}
          </span>
          {isAvailable && (
            <span
              role="status"
              aria-live="polite"
              data-testid="app-updates-available-badge"
              className="inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded bg-[#D97757]/15 border border-[#D97757]/50 text-[10px] font-mono font-semibold text-[#D97757] animate-pulse motion-reduce:animate-none"
            >
              <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
                <span className="absolute inline-flex h-full w-full rounded-full bg-[#D97757] opacity-75 animate-ping motion-reduce:animate-none" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-[#D97757]" />
              </span>
              <span>
                {availableVersionLabel
                  ? `${availableVersionLabel} available`
                  : 'New update'}
              </span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {isDownloaded ? (
            <button
              type="button"
              data-testid="app-updates-restart-btn"
              disabled={isRestarting}
              onClick={() => void handleRestartToUpdate()}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1 rounded bg-[#D97757] hover:bg-[#E28769] text-[#141311] text-[11px] font-mono font-semibold transition-colors cursor-pointer disabled:opacity-60"
            >
              <RotateCw className={`w-3 h-3 shrink-0 ${isRestarting ? 'animate-spin' : ''}`} />
              <span>{isRestarting ? 'Restarting...' : 'Restart to update'}</span>
            </button>
          ) : (
            <button
              type="button"
              data-testid="app-updates-check-btn"
              disabled={isBusy}
              onClick={() => void handleCheckForUpdates()}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1 rounded bg-[#0B0C0E] hover:bg-[#1A1917] border border-[#312F2B] hover:border-[#D4A853]/60 text-[11px] font-mono font-medium text-[#ECEAE4] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <RefreshCw className={`w-3 h-3 shrink-0 ${isChecking ? 'animate-spin' : ''}`} />
              <span>
                {isChecking
                  ? 'Checking...'
                  : isDownloading
                  ? `Downloading ${clampedPercent}%`
                  : 'Check for updates'}
              </span>
            </button>
          )}
        </div>
      </div>

      {isDownloading && (
        <div
          role="progressbar"
          aria-label="Update download progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={clampedPercent}
          data-testid="app-updates-progress"
          className="h-1.5 w-full overflow-hidden rounded-full bg-[#0B0C0E] border border-[#312F2B]"
        >
          <div
            className="h-full bg-[#D97757] transition-all duration-200"
            style={{ width: `${clampedPercent}%` }}
          />
        </div>
      )}

      <p
        data-testid="app-updates-status-text"
        className={`text-[11px] font-mono leading-snug ${
          state.status === 'error'
            ? 'text-rose-400'
            : isDownloaded
            ? 'text-emerald-400'
            : 'text-[#A6A29A]'
        }`}
      >
        {statusText}
      </p>
    </div>
  );
};
