import React from 'react';
import {
  Compass,
  Film,
  Globe,
  Image as ImageIcon,
  Tag,
  Wrench,
} from 'lucide-react';
import { BrandLogoMark } from '../StartupSplashScreen';
import { HistoryRetentionPolicy } from '../../types/frametrace';
import { BatteryStatusPill } from './BatteryStatusPill';

export type StudioWorkstationMode =
  | 'video'
  | 'dual'
  | 'image'
  | 'describe'
  | 'songs'
  | 'google'
  | 'filetools'
  | 'codebase';

export interface WorkstationHeaderStripProps {
  studioWorkstationMode: StudioWorkstationMode;
  hasLoadedVideo: boolean;
  videoFilename: string;
  videoSizeBytes: number;
  videoAutoTags: {
    primaryCategory: string;
    rationale: string;
  };
  isAutoSaveEnabled: boolean;
  retentionPolicy: HistoryRetentionPolicy;
  lastAutoSavedAt: string | number | null;
  lastShortcutTriggered: string | null;
  showDevTelemetry: boolean;
  selectedFramesCount: number;
  totalFramesCount: number;
  lensMatchesCount: number;
  isSongsUnlocked: boolean;
  isDevUnlocked: boolean;
  showSearchResultsSection: boolean;
  onOpenAutoSaveSettings: () => void;
  onChangeMode: (mode: StudioWorkstationMode) => void;
  onOpenCodebaseView: () => void;
}

export const WorkstationHeaderStrip: React.FC<WorkstationHeaderStripProps> = ({
  studioWorkstationMode,
  hasLoadedVideo,
  videoFilename,
  videoSizeBytes,
  videoAutoTags,
  isAutoSaveEnabled,
  retentionPolicy,
  lastAutoSavedAt,
  lastShortcutTriggered,
  showDevTelemetry,
  selectedFramesCount,
  totalFramesCount,
  lensMatchesCount,
  isSongsUnlocked,
  isDevUnlocked,
  showSearchResultsSection,
  onOpenAutoSaveSettings,
  onChangeMode,
  onOpenCodebaseView,
}) => {
  return (
    <div className="space-y-3 sm:space-y-4 pb-4 border-b border-[#2A2824]">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <BrandLogoMark size={15} />
            <p className="text-[11px] sm:text-xs font-mono uppercase tracking-wider text-[#D97757] font-semibold">
              {studioWorkstationMode === 'describe'
                ? 'Search Engine'
                : studioWorkstationMode === 'image'
                  ? 'Reverse Image Search Engine'
                  : studioWorkstationMode === 'google'
                    ? 'FrameTrace Search'
                    : studioWorkstationMode === 'filetools'
                      ? 'Local File & Media Tools'
                      : studioWorkstationMode === 'codebase'
                        ? 'Developer Source Architecture & Telemetry'
                        : 'Reverse Video & Image Search Engine'}
            </p>
          </div>
          <h1 className="text-xl sm:text-3xl font-serif-editorial font-semibold text-[#ECEAE4] tracking-tight">
            {studioWorkstationMode === 'describe'
              ? 'Search Engine'
              : studioWorkstationMode === 'image'
                ? 'Find the Original Source of Any Image'
                : studioWorkstationMode === 'google'
                  ? 'FrameTrace Search'
                  : studioWorkstationMode === 'filetools'
                    ? 'Local File & Media Tools'
                    : studioWorkstationMode === 'codebase'
                      ? 'Source Diagnostics & Codebase Dossier'
                      : 'Find the Original Source of Any Video Clip'}
          </h1>
          <p className="text-xs sm:text-sm text-[#A6A29A] max-w-2xl leading-relaxed">
            {studioWorkstationMode === 'describe'
              ? 'Describe what you are looking for in plain words — visual traits, clothing, objects, setting, quotes, or year — and get ranked matches and verified web links.'
              : studioWorkstationMode === 'image'
                ? 'Upload, paste, or crop any still image or screenshot to identify its original source, creator, and matching appearances across the web.'
                : studioWorkstationMode === 'google'
                  ? 'FrameTrace Search — Powered by FrameTrace Engine with All, Images, Videos, and News tabs plus a live Google companion window.'
                  : studioWorkstationMode === 'filetools'
                    ? 'Batch-convert local images cleanly and detect visual duplicates across folders with safe Recycle Bin cleanup.'
                    : studioWorkstationMode === 'codebase'
                      ? 'Live source architecture introspection, subsystem telemetry, and exportable 7-section executive engineering dossier.'
                      : 'Upload a video or inspect extracted keyframes to identify the movie, show, creator, spoken quotes, and exact matching links across YouTube, TikTok, Reddit, and the web.'}
          </p>
        </div>

        <div className="flex flex-col items-start sm:items-end gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            {(studioWorkstationMode === 'video' || studioWorkstationMode === 'dual') && hasLoadedVideo && (
              <div
                data-testid="active-clip-status-pill"
                className="px-2.5 py-1 rounded-md bg-[#22211E] border border-[#312F2B] text-xs font-mono text-[#A6A29A] inline-flex flex-wrap items-center gap-1.5"
              >
                <span>
                  Active Clip: <span className="text-[#ECEAE4] font-semibold">{videoFilename}</span> ·{' '}
                  {(videoSizeBytes / (1024 * 1024)).toFixed(1)} MB
                </span>
                <span
                  title={videoAutoTags.rationale}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#D97757]/15 border border-[#D97757]/45 text-[10px] font-mono font-semibold text-[#D97757]"
                >
                  <Tag className="w-2.5 h-2.5 shrink-0" />
                  <span>{videoAutoTags.primaryCategory}</span>
                </span>
              </div>
            )}
            <button
              type="button"
              data-testid="autosave-status-indicator"
              onClick={onOpenAutoSaveSettings}
              title="Click to configure periodic session auto-save in Studio Settings"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#141311] hover:bg-[#22211E] border border-[#2A2824] text-[11px] font-mono text-[#A6A29A] transition-colors cursor-pointer"
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  isAutoSaveEnabled && retentionPolicy !== 'clear_on_close'
                    ? 'bg-emerald-400'
                    : 'bg-[#7E7A72]'
                }`}
              />
              <span>
                {isAutoSaveEnabled && retentionPolicy !== 'clear_on_close'
                  ? lastAutoSavedAt
                    ? `Saved ${new Date(lastAutoSavedAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}`
                    : 'Auto-save ON'
                  : 'Auto-save OFF'}
              </span>
            </button>
            <BatteryStatusPill />
            {lastShortcutTriggered && (
              <span
                data-testid="shortcut-feedback-badge"
                className="px-2 py-0.5 rounded bg-[#D97757]/15 border border-[#D97757]/40 text-[11px] font-mono text-[#D97757] font-semibold"
              >
                {lastShortcutTriggered}
              </span>
            )}
          </div>
          {showDevTelemetry && (
            <div
              data-testid="studio-keyboard-shortcuts"
              className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-[#A6A29A]"
            >
              <span className="inline-flex items-center gap-1">
                <kbd className="px-1.5 py-0.5 rounded bg-[#141311] border border-[#312F2B] text-[#ECEAE4]">
                  Space
                </kbd>
                <span>Play/Pause</span>
              </span>
              <span aria-hidden="true" className="text-[#3E3B36]">
                ·
              </span>
              <span className="inline-flex items-center gap-1">
                <kbd className="px-1.5 py-0.5 rounded bg-[#141311] border border-[#312F2B] text-[#ECEAE4]">
                  C
                </kbd>
                <span>Capture Frame</span>
              </span>
              <span aria-hidden="true" className="text-[#3E3B36]">
                ·
              </span>
              <span className="inline-flex items-center gap-1">
                <kbd className="px-1.5 py-0.5 rounded bg-[#141311] border border-[#312F2B] text-[#ECEAE4]">
                  Enter
                </kbd>
                <span>Run Search</span>
              </span>
            </div>
          )}
        </div>
      </div>

      {/* 3-Step Visual Workflow Strip: Only rendered in Reverse Video Search mode */}
      {(studioWorkstationMode === 'video' || studioWorkstationMode === 'dual') && (
        <div
          data-testid="reverse-video-quick-guide"
          className="grid grid-cols-1 md:grid-cols-3 gap-2.5 p-3 rounded-lg bg-[#22211E]/90 border border-[#312F2B]"
        >
          <a
            href="#workspace"
            className="flex items-start gap-3 p-2.5 rounded-md bg-[#1A1917] hover:bg-[#262420] border border-[#2A2824] transition-colors"
          >
            <span className="w-6 h-6 rounded-full bg-[#D97757]/20 border border-[#D97757]/50 text-[#D97757] font-mono text-xs font-bold inline-flex items-center justify-center shrink-0 mt-0.5">
              1
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#ECEAE4]">Load or Preview Video</p>
              <p className="text-[11px] text-[#A6A29A] leading-snug mt-0.5 break-words">
                Upload an <code className="font-mono text-[#ECEAE4] break-all">.mp4/.mov/.webm</code> clip to extract keyframes and run a trace.
              </p>
            </div>
          </a>

          <a
            href="#filmstrip"
            className="flex items-start gap-3 p-2.5 rounded-md bg-[#1A1917] hover:bg-[#262420] border border-[#2A2824] transition-colors"
          >
            <span className="w-6 h-6 rounded-full bg-[#D97757]/20 border border-[#D97757]/50 text-[#D97757] font-mono text-xs font-bold inline-flex items-center justify-center shrink-0 mt-0.5">
              2
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#ECEAE4]">
                Review Keyframes ({selectedFramesCount} of {totalFramesCount} Selected)
              </p>
              <p className="text-[11px] text-[#A6A29A] leading-snug mt-0.5">
                Smart extraction picks the clearest frames automatically, or click <strong>Capture Frame</strong> at any timestamp.
              </p>
            </div>
          </a>

          <a
            href="#results-dashboard"
            className="flex items-start gap-3 p-2.5 rounded-md bg-[#1A1917] hover:bg-[#262420] border border-[#2A2824] transition-colors"
          >
            <span className="w-6 h-6 rounded-full bg-emerald-500/20 border border-emerald-500/50 text-emerald-300 font-mono text-xs font-bold inline-flex items-center justify-center shrink-0 mt-0.5">
              3
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#ECEAE4]">
                Run Search &amp; Read Findings
              </p>
              <p className="text-[11px] text-[#A6A29A] leading-snug mt-0.5">
                See the identified title, creator, verified links, and visual matches ({lensMatchesCount} found).
              </p>
            </div>
          </a>
        </div>
      )}

      {/* Simple Workstation Mode Switcher */}
      <div
        data-testid="workstation-modality-switcher"
        className="flex flex-wrap items-center justify-between gap-2"
      >
        <div
          role="tablist"
          aria-label="Select search mode"
          className="grid grid-cols-2 sm:inline-flex sm:flex-wrap items-center w-full sm:w-auto gap-1 p-1 bg-[#141311] border border-[#312F2B] rounded-md"
        >
          <button
            type="button"
            role="tab"
            data-testid="workstation-mode-video-btn"
            aria-selected={studioWorkstationMode === 'video' || studioWorkstationMode === 'dual'}
            onClick={() => onChangeMode('video')}
            className={`min-h-[40px] lg:min-h-0 inline-flex items-center justify-center sm:justify-start gap-1.5 px-3 sm:px-3.5 py-2 sm:py-1.5 text-xs font-medium rounded-xs transition-colors cursor-pointer ${
              studioWorkstationMode === 'video' || studioWorkstationMode === 'dual'
                ? 'bg-[#D97757] text-[#141311] font-semibold'
                : 'text-[#A6A29A] hover:text-[#ECEAE4]'
            }`}
          >
            <Film className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Reverse Video Search</span>
          </button>
          <button
            type="button"
            role="tab"
            data-testid="workstation-mode-image-btn"
            aria-selected={studioWorkstationMode === 'image'}
            onClick={() => onChangeMode('image')}
            className={`min-h-[40px] lg:min-h-0 inline-flex items-center justify-center sm:justify-start gap-1.5 px-3 sm:px-3.5 py-2 sm:py-1.5 text-xs font-medium rounded-xs transition-colors cursor-pointer ${
              studioWorkstationMode === 'image'
                ? 'bg-[#D97757] text-[#141311] font-semibold'
                : 'text-[#A6A29A] hover:text-[#ECEAE4]'
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Reverse Image Search</span>
          </button>
          <button
            type="button"
            role="tab"
            data-testid="workstation-mode-describe-btn"
            aria-selected={studioWorkstationMode === 'describe'}
            onClick={() => onChangeMode('describe')}
            className={`min-h-[40px] lg:min-h-0 inline-flex items-center justify-center sm:justify-start gap-1.5 px-3 sm:px-3.5 py-2 sm:py-1.5 text-xs font-medium rounded-xs transition-colors cursor-pointer ${
              studioWorkstationMode === 'describe'
                ? 'bg-[#D97757] text-[#141311] font-semibold'
                : 'text-[#A6A29A] hover:text-[#ECEAE4]'
            }`}
          >
            <Compass className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Search Engine</span>
          </button>
          <button
            type="button"
            role="tab"
            data-testid="workstation-mode-google-btn"
            aria-selected={studioWorkstationMode === 'google'}
            onClick={() => onChangeMode('google')}
            className={`min-h-[40px] lg:min-h-0 inline-flex items-center justify-center sm:justify-start gap-1.5 px-3 sm:px-3.5 py-2 sm:py-1.5 text-xs font-medium rounded-xs transition-colors cursor-pointer ${
              studioWorkstationMode === 'google'
                ? 'bg-[#C8A44A] text-[#141311] font-semibold'
                : 'text-[#A6A29A] hover:text-[#C8A44A]'
            }`}
          >
            <Globe className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Search</span>
          </button>
          <button
            type="button"
            role="tab"
            data-testid="workstation-mode-filetools-btn"
            aria-selected={studioWorkstationMode === 'filetools'}
            onClick={() => onChangeMode('filetools')}
            className={`last:odd:col-span-2 sm:last:odd:col-span-1 min-h-[40px] lg:min-h-0 inline-flex items-center justify-center sm:justify-start gap-1.5 px-3 sm:px-3.5 py-2 sm:py-1.5 text-xs font-medium rounded-xs transition-colors cursor-pointer ${
              studioWorkstationMode === 'filetools'
                ? 'bg-[#D4A853] text-[#141311] font-semibold'
                : 'text-[#A6A29A] hover:text-[#D4A853]'
            }`}
          >
            <Wrench className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">File Tools</span>
          </button>
          {isSongsUnlocked && (
            <button
              type="button"
              role="tab"
              data-testid="workstation-mode-songs-btn"
              aria-selected={studioWorkstationMode === 'songs'}
              onClick={() => onChangeMode('songs')}
              className={`col-span-2 sm:col-span-1 inline-flex items-center justify-center sm:justify-start gap-1.5 px-2.5 sm:px-3.5 py-1.5 text-xs font-medium rounded-xs transition-colors cursor-pointer ${
                studioWorkstationMode === 'songs'
                  ? 'bg-[#1DB954] text-[#0b0e0c] font-bold shadow-[0_0_15px_rgba(29,185,84,0.35)]'
                  : 'text-[#A6A29A] hover:text-[#1ed760]'
              }`}
            >
              <span>🎵 Songs</span>
            </button>
          )}
          {isDevUnlocked && (
            <button
              type="button"
              role="tab"
              data-testid="workstation-mode-codebase-btn"
              aria-selected={studioWorkstationMode === 'codebase'}
              onClick={() => {
                onChangeMode('codebase');
                onOpenCodebaseView();
              }}
              className={`col-span-2 sm:col-span-1 inline-flex items-center justify-center sm:justify-start gap-1.5 px-2.5 sm:px-3.5 py-1.5 text-xs font-medium rounded-xs transition-colors cursor-pointer ${
                studioWorkstationMode === 'codebase'
                  ? 'bg-[#D4A853] text-[#141311] font-semibold'
                  : 'text-[#A6A29A] hover:text-[#D4A853]'
              }`}
            >
              <span>&lt;/&gt; Source Diagnostics</span>
            </button>
          )}
        </div>

        {showSearchResultsSection &&
          studioWorkstationMode !== 'image' &&
          studioWorkstationMode !== 'describe' &&
          studioWorkstationMode !== 'songs' &&
          studioWorkstationMode !== 'google' &&
          studioWorkstationMode !== 'filetools' &&
          studioWorkstationMode !== 'codebase' && (
            <div className="flex items-center gap-3">
              <a
                href="#results-dashboard"
                className="inline-flex items-center gap-1.5 text-xs font-mono text-emerald-400 hover:text-emerald-300 underline underline-offset-4"
              >
                <span>Jump to Search Results ↓</span>
              </a>
            </div>
          )}
      </div>
    </div>
  );
};
