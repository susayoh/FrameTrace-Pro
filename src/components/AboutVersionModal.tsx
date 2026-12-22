import React, { useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  ArrowRight,
  Download,
  ExternalLink,
  RefreshCw,
  RotateCw,
  X,
} from 'lucide-react';
import { BrandLogoMark } from './StartupSplashScreen';
import type { AppUpdaterController } from './AppUpdatesControl';
import {
  deriveVersionStatusSummary,
  formatLastCheckedLabel,
  normalizeVersionString,
  resolveAppBuildMetadata,
} from '../utils/appVersionMeta';
import { formatUpdaterReleaseNotes } from '../utils/updaterNotes';

interface AboutVersionModalProps {
  isOpen: boolean;
  onClose: () => void;
  updater: AppUpdaterController;
}

export const AboutVersionModal: React.FC<AboutVersionModalProps> = ({
  isOpen,
  onClose,
  updater,
}) => {
  const {
    isDesktop,
    appVersion,
    state,
    webState,
    isRestarting,
    lastCheckedAt,
    releaseNotesUrl,
    handleCheckNow,
    handleRestartToUpdate,
  } = updater;

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const statusSummary = useMemo(
    () =>
      deriveVersionStatusSummary({
        isDesktop,
        desktopStatus: state.status,
        webStatus: webState.status,
        availableVersion: state.availableVersion,
        latestWebVersion: webState.latestVersion,
        downloadPercent: state.percent,
        customMessage: isDesktop ? state.message : webState.message,
      }),
    [
      isDesktop,
      state.availableVersion,
      state.message,
      state.percent,
      state.status,
      webState.latestVersion,
      webState.message,
      webState.status,
    ]
  );

  const buildMeta = useMemo(() => {
    const env = (import.meta as unknown as { env?: { VITE_APP_COMMIT?: string } }).env;
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
    const desktopWithPath =
      typeof window !== 'undefined'
        ? (window.frametraceDesktop as { installPath?: string } | undefined)
        : undefined;

    return resolveAppBuildMetadata({
      version: appVersion,
      isDesktop,
      userAgent: ua,
      rawCommit: env?.VITE_APP_COMMIT || '',
      rawInstallPath: desktopWithPath?.installPath || '',
    });
  }, [appVersion, isDesktop]);

  const formattedReleaseNotes = useMemo(() => {
    if (!isDesktop) {
      return webState.releaseNotes || null;
    }
    const rawDesktopNotes = (state as { releaseNotes?: string | null }).releaseNotes;
    return rawDesktopNotes ? formatUpdaterReleaseNotes(rawDesktopNotes, 1500) : null;
  }, [isDesktop, state, webState.releaseNotes]);

  if (!isOpen || typeof document === 'undefined') {
    return null;
  }

  const isDownloading = isDesktop && state.status === 'downloading';
  const isDownloaded = isDesktop && state.status === 'downloaded';
  const isUpdateAvailable = statusSummary.isUpdateAvailable;
  const targetVersionRaw = isDesktop ? state.availableVersion : webState.latestVersion;
  const targetVersion = targetVersionRaw ? normalizeVersionString(targetVersionRaw) : null;
  const isBusy =
    statusSummary.isChecking ||
    isDownloading ||
    (isDesktop && state.status === 'available') ||
    isRestarting;
  const clampedPercent =
    typeof state.percent === 'number'
      ? Math.max(0, Math.min(100, Math.round(state.percent)))
      : 0;
  const lastCheckedLabel = formatLastCheckedLabel(lastCheckedAt);

  const statusColorClass =
    statusSummary.tone === 'red'
      ? 'text-rose-300'
      : statusSummary.tone === 'amber'
      ? 'text-amber-300'
      : 'text-[#ECEAE4]';

  const rows: Array<{ label: string; value: string; title?: string; testId: string }> = [
    {
      label: 'Version',
      value: `v${buildMeta.version}`,
      testId: 'about-meta-version',
    },
    {
      label: 'Distribution',
      value: buildMeta.distribution,
      testId: 'about-meta-distribution',
    },
    {
      label: 'Runtime',
      value: buildMeta.runtime,
      testId: 'about-meta-runtime',
    },
    {
      label: 'Commit',
      value: buildMeta.commit,
      testId: 'about-meta-commit',
    },
    {
      label: 'Install Path',
      value: buildMeta.installPath,
      title: buildMeta.installPathTitle,
      testId: 'about-meta-install-path',
    },
  ];

  return createPortal(
    <div
      data-testid="about-version-modal-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="about-version-modal-title"
        data-testid="about-version-modal"
        className="relative w-full max-w-[420px] rounded-xl bg-[#1A1917] border border-[#312F2B] shadow-[0_24px_64px_rgba(0,0,0,0.65)] overflow-hidden"
      >
        <button
          type="button"
          onClick={onClose}
          data-testid="about-version-close-btn"
          aria-label="Close About dialog"
          className="absolute top-3.5 right-3.5 inline-flex items-center justify-center w-7 h-7 rounded-md text-[#A6A29A] hover:text-[#ECEAE4] hover:bg-[#2A2824] transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="p-5 space-y-4">
          {/* Header */}
          <div className="flex items-center gap-3.5 pr-8">
            <div className="flex items-center justify-center w-12 h-12 rounded-xl bg-[#13161A] border border-[#312F2B] shadow-inner shrink-0">
              <BrandLogoMark size={28} />
            </div>
            <div className="min-w-0">
              <h2
                id="about-version-modal-title"
                className="text-lg font-serif-editorial font-semibold text-[#ECEAE4] leading-tight tracking-tight"
              >
                FrameTrace Pro
              </h2>
              <p
                data-testid="about-version-subtitle"
                className="mt-0.5 text-xs font-mono text-[#A6A29A]"
              >
                Version {buildMeta.version} · Stable
              </p>
            </div>
          </div>

          {/* New Release UI when an update is available */}
          {isUpdateAvailable ? (
            <div
              data-testid="about-new-release-card"
              className="rounded-lg bg-[#1A1315] border border-rose-500/45 p-3.5 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5">
                  <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
                    <span className="absolute inline-flex h-full w-full rounded-full bg-rose-400/80 animate-ping motion-reduce:animate-none" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-rose-500" />
                  </span>
                  <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-rose-300">
                    New Release Available
                  </span>
                </div>
                {targetVersion && (
                  <span
                    data-testid="about-new-release-version-diff"
                    className="inline-flex items-center gap-1 text-[10px] font-mono text-[#A6A29A]"
                  >
                    <span>v{buildMeta.version}</span>
                    <ArrowRight className="w-2.5 h-2.5 text-rose-400 shrink-0" />
                    <span className="font-semibold text-rose-200">v{targetVersion}</span>
                  </span>
                )}
              </div>

              <div>
                <p
                  data-testid="about-version-status-headline"
                  className="text-[13px] font-medium tracking-normal [word-spacing:0.04em] leading-snug text-[#ECEAE4]"
                >
                  {statusSummary.headline}
                </p>
                <p
                  data-testid="about-version-last-checked"
                  className="mt-0.5 text-[11px] font-mono text-[#A6A29A]"
                >
                  Last checked: {lastCheckedLabel}
                </p>
              </div>

              {formattedReleaseNotes && (
                <div
                  data-testid="about-new-release-notes"
                  className="max-h-28 overflow-y-auto rounded-md bg-[#0B0C0E]/90 border border-[#312F2B] px-2.5 py-2"
                >
                  <p className="text-[10px] font-mono uppercase tracking-wider text-[#A6A29A] mb-1">
                    What&apos;s New
                  </p>
                  <p className="text-[11px] font-mono text-[#ECEAE4]/90 whitespace-pre-line leading-relaxed">
                    {formattedReleaseNotes}
                  </p>
                </div>
              )}

              {isDownloading && (
                <div
                  role="progressbar"
                  aria-label="Update download progress"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={clampedPercent}
                  className="h-1.5 w-full overflow-hidden rounded-full bg-[#0B0C0E] border border-[#312F2B]"
                >
                  <div
                    className="h-full bg-rose-500 transition-all duration-200"
                    style={{ width: `${clampedPercent}%` }}
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                {isDownloaded ? (
                  <button
                    type="button"
                    data-testid="about-version-restart-btn"
                    disabled={isRestarting}
                    onClick={() => void handleRestartToUpdate()}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md bg-rose-500 hover:bg-rose-400 text-[#0B0C0E] text-xs font-mono font-semibold transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <RotateCw
                      className={`w-3.5 h-3.5 shrink-0 ${isRestarting ? 'animate-spin' : ''}`}
                    />
                    <span>{isRestarting ? 'Restarting...' : 'Restart to update'}</span>
                  </button>
                ) : isDesktop ? (
                  <button
                    type="button"
                    data-testid="about-version-check-now-btn"
                    disabled={isBusy}
                    onClick={() => void handleCheckNow()}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md bg-rose-500 hover:bg-rose-400 text-[#0B0C0E] text-xs font-mono font-semibold transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <Download className="w-3.5 h-3.5 shrink-0" />
                    <span>{isDownloading ? `${clampedPercent}%` : 'Updating...'}</span>
                  </button>
                ) : (
                  <a
                    href={releaseNotesUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="about-version-release-notes-link"
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md bg-rose-500 hover:bg-rose-400 text-[#0B0C0E] text-xs font-mono font-semibold transition-colors"
                  >
                    <Download className="w-3.5 h-3.5 shrink-0" />
                    <span>View release</span>
                  </a>
                )}

                {isDesktop ? (
                  <a
                    href={releaseNotesUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="about-version-release-notes-link"
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md bg-[#0B0C0E] hover:bg-[#22211E] border border-[#312F2B] text-xs font-mono font-medium text-[#ECEAE4] transition-colors"
                  >
                    <span>Release notes</span>
                    <ExternalLink className="w-3 h-3 text-[#A6A29A] shrink-0" />
                  </a>
                ) : (
                  <button
                    type="button"
                    data-testid="about-version-check-now-btn"
                    disabled={isBusy}
                    onClick={() => void handleCheckNow()}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md bg-[#0B0C0E] hover:bg-[#22211E] border border-[#312F2B] text-xs font-mono font-medium text-[#ECEAE4] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 shrink-0 ${
                        statusSummary.isChecking ? 'animate-spin' : ''
                      }`}
                    />
                    <span>{statusSummary.isChecking ? 'Checking...' : 'Check again'}</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            /* Standard Status Card when up to date / checking / error */
            <div
              data-testid="about-version-status-card"
              className="rounded-lg bg-[#13161A] border border-[#312F2B] p-3.5 space-y-3"
            >
              <div className="space-y-1">
                <div className="flex items-start gap-2.5">
                  {statusSummary.isChecking ? (
                    <RefreshCw className="w-4 h-4 text-sky-400 animate-spin shrink-0 mt-0.5" />
                  ) : statusSummary.tone === 'amber' ? (
                    <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  ) : (
                    <span
                      className="inline-flex items-center justify-center w-4 text-xs font-mono font-semibold text-[#7E7A72] shrink-0 mt-px"
                      aria-hidden="true"
                    >
                      #
                    </span>
                  )}
                  <div className="min-w-0">
                    <p
                      data-testid="about-version-status-headline"
                      className={`text-[13px] font-medium tracking-normal [word-spacing:0.04em] leading-snug ${statusColorClass}`}
                    >
                      {statusSummary.headline}
                    </p>
                    <p
                      data-testid="about-version-last-checked"
                      className="mt-0.5 text-[11px] font-mono text-[#7E7A72]"
                    >
                      Last checked: {lastCheckedLabel}
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  data-testid="about-version-check-now-btn"
                  disabled={isBusy}
                  onClick={() => void handleCheckNow()}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md bg-[#0B0C0E] hover:bg-[#22211E] border border-[#312F2B] hover:border-sky-400/50 text-xs font-mono font-medium text-[#ECEAE4] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 shrink-0 ${
                      statusSummary.isChecking ? 'animate-spin' : ''
                    }`}
                  />
                  <span>{statusSummary.isChecking ? 'Checking...' : 'Check now'}</span>
                </button>

                <a
                  href={releaseNotesUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="about-version-release-notes-link"
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md bg-[#0B0C0E] hover:bg-[#22211E] border border-[#312F2B] hover:border-[#D4A853]/50 text-xs font-mono font-medium text-[#ECEAE4] transition-colors"
                >
                  <span>Release notes</span>
                  <ExternalLink className="w-3 h-3 text-[#A6A29A] shrink-0" />
                </a>
              </div>
            </div>
          )}

          {/* Build info table */}
          <div
            data-testid="about-version-build-table"
            className="rounded-lg bg-[#13161A]/75 border border-[#2A2824] divide-y divide-[#2A2824]"
          >
            {rows.map((row) => (
              <div
                key={row.label}
                className="flex items-center justify-between gap-4 px-3.5 py-2 text-[11px]"
              >
                <span className="font-mono text-[#7E7A72] shrink-0">{row.label}</span>
                <span
                  data-testid={row.testId}
                  title={row.title || row.value}
                  className="font-mono text-[#ECEAE4] text-right truncate min-w-0"
                >
                  {row.value}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
