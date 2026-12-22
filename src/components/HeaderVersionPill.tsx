import React, { useMemo, useState } from 'react';
import { useAppUpdaterState } from './AppUpdatesControl';
import { AboutVersionModal } from './AboutVersionModal';
import { deriveVersionStatusSummary } from '../utils/appVersionMeta';

interface HeaderVersionPillProps {
  fallbackVersion?: string;
}

export const HeaderVersionPill: React.FC<HeaderVersionPillProps> = ({
  fallbackVersion,
}) => {
  const resolvedFallback =
    fallbackVersion ||
    (import.meta as unknown as { env?: { VITE_APP_VERSION?: string } }).env
      ?.VITE_APP_VERSION ||
    '1.0.2';

  const updater = useAppUpdaterState(resolvedFallback);
  const [isOpen, setIsOpen] = useState(false);

  const statusSummary = useMemo(
    () =>
      deriveVersionStatusSummary({
        isDesktop: updater.isDesktop,
        desktopStatus: updater.state.status,
        webStatus: updater.webState.status,
        availableVersion: updater.state.availableVersion,
        latestWebVersion: updater.webState.latestVersion,
        downloadPercent: updater.state.percent,
        customMessage: updater.isDesktop ? updater.state.message : updater.webState.message,
      }),
    [
      updater.isDesktop,
      updater.state.availableVersion,
      updater.state.message,
      updater.state.percent,
      updater.state.status,
      updater.webState.latestVersion,
      updater.webState.message,
      updater.webState.status,
    ]
  );

  const showRedDot = statusSummary.isUpdateAvailable;
  const showErrorDot = statusSummary.tone === 'amber';

  const statusTitle = statusSummary.isUpdateAvailable
    ? `${statusSummary.headline} — Click to view new release`
    : `FrameTrace Pro v${updater.appVersion} — ${statusSummary.headline}`;

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        data-testid="topbar-version-pill-btn"
        aria-label={`Version ${updater.appVersion} — Open About and Updates`}
        title={statusTitle}
        className={`inline-flex items-center gap-1 px-1.5 py-[3px] rounded border text-[9.5px] font-mono leading-none tracking-tight transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          showRedDot
            ? 'bg-rose-500/12 hover:bg-rose-500/20 border-rose-500/55 text-rose-200 hover:border-rose-400/80'
            : 'bg-[#22211E]/90 hover:bg-[#2C2A26] border-[#312F2B] text-[#A6A29A] hover:text-[#ECEAE4] hover:border-[#44413B]'
        }`}
      >
        {showRedDot ? (
          <span
            className="relative flex h-[5px] w-[5px] shrink-0 items-center justify-center"
            aria-hidden="true"
          >
            <span
              data-testid="topbar-version-status-ping"
              className="absolute inline-flex h-full w-full rounded-full animate-ping motion-reduce:animate-none bg-rose-400/80"
            />
            <span
              data-testid="topbar-version-status-dot"
              className="relative inline-flex h-[5px] w-[5px] rounded-full bg-rose-500"
            />
          </span>
        ) : showErrorDot ? (
          <span
            data-testid="topbar-version-status-dot"
            className="inline-flex h-[5px] w-[5px] rounded-full shrink-0 bg-amber-400"
            aria-hidden="true"
          />
        ) : (
          <span
            data-testid="topbar-version-hash"
            className={`text-[#7E7A72] font-semibold ${
              statusSummary.isChecking ? 'animate-pulse motion-reduce:animate-none' : ''
            }`}
            aria-hidden="true"
          >
            #
          </span>
        )}
        <span>v{updater.appVersion}</span>
      </button>

      <AboutVersionModal
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        updater={updater}
      />
    </>
  );
};
