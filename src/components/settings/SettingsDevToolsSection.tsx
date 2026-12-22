import React from 'react';
import {
  AlertTriangle,
  Archive,
  Columns2,
  Contrast,
  Cpu,
  FileJson,
  Film,
  Keyboard,
  Trash2,
  Wrench,
} from 'lucide-react';
import { formatVideoMetadataSummary, type LoadedVideoMetadata } from '../../utils/frameMath';

export interface SettingsDevToolsSectionProps {
  isStandaloneTab: boolean;
  isHighContrast: boolean;
  onToggleHighContrast?: () => void;
  isCompareMode: boolean;
  onToggleCompareMode?: () => void;
  showDevTelemetry: boolean;
  onToggleDevTelemetry?: () => void;
  isAnomalyFlaggingEnabled: boolean;
  onToggleAnomalyFlagging?: () => void;
  selectedFramesCount: number;
  totalFramesCount: number;
  videoFilename: string;
  videoSizeBytes: number;
  loadedVideoMetadata?: LoadedVideoMetadata;
  onDownloadSelectedZip?: () => void;
  onDownloadSessionJson?: () => void;
  onLoadSampleVideo?: () => void;
  onBulkDeleteSelected?: () => void;
}

export const SettingsDevToolsSection: React.FC<SettingsDevToolsSectionProps> = ({
  isStandaloneTab,
  isHighContrast,
  onToggleHighContrast,
  isCompareMode,
  onToggleCompareMode,
  showDevTelemetry,
  onToggleDevTelemetry,
  isAnomalyFlaggingEnabled,
  onToggleAnomalyFlagging,
  selectedFramesCount,
  totalFramesCount,
  videoFilename,
  videoSizeBytes,
  loadedVideoMetadata,
  onDownloadSelectedZip,
  onDownloadSessionJson,
  onLoadSampleVideo,
  onBulkDeleteSelected,
}) => {
  return (
    <div
      data-testid="settings-devtools-section"
      className={`space-y-5 ${isStandaloneTab ? 'block' : 'pt-5 border-t border-[#312F2B]'}`}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Wrench className="w-4 h-4 text-[#D97757]" />
          <h3 className="text-xs font-semibold text-[#ECEAE4] uppercase tracking-wider font-mono">
            DevTools &amp; Forensic Utilities
          </h3>
        </div>
        <span className="text-[11px] font-mono text-[#A6A29A]">Advanced Controls</span>
      </div>

      {/* Optical & Telemetry Toggles */}
      <div className="rounded-md bg-[#1A1917] border border-[#312F2B] divide-y divide-[#312F2B] text-xs">
        <div className="p-3.5 flex items-center justify-between gap-3">
          <div className="space-y-0.5">
            <span className="font-medium text-[#ECEAE4] block">
              High Contrast Video Filter
            </span>
            <p className="text-[11px] text-[#A6A29A]">
              Boosts luminance and edge contrast on the source video monitor for dark scenes.
            </p>
          </div>
          <button
            type="button"
            data-testid="toggle-high-contrast-btn"
            aria-pressed={isHighContrast}
            onClick={onToggleHighContrast}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
              isHighContrast
                ? 'bg-[#D97757] border-[#D97757] text-[#141311] font-semibold'
                : 'bg-[#22211E] hover:bg-[#2C2A26] border-[#312F2B] text-[#ECEAE4]'
            }`}
          >
            <Contrast className="w-3.5 h-3.5" />
            <span>{isHighContrast ? 'Enabled' : 'Enable'}</span>
          </button>
        </div>

        <div className="p-3.5 flex items-center justify-between gap-3">
          <div className="space-y-0.5">
            <span className="font-medium text-[#ECEAE4] block">
              Custom Pair Compare Mode
            </span>
            <p className="text-[11px] text-[#A6A29A]">
              Manually pick individual Frame A / Frame B slots in the filmstrip.
            </p>
          </div>
          <button
            type="button"
            data-testid="devtools-compare-mode-btn"
            aria-pressed={isCompareMode}
            onClick={onToggleCompareMode}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
              isCompareMode
                ? 'bg-[#D97757] border-[#D97757] text-[#141311] font-semibold'
                : 'bg-[#22211E] hover:bg-[#2C2A26] border-[#312F2B] text-[#ECEAE4]'
            }`}
          >
            <Columns2 className="w-3.5 h-3.5" />
            <span>{isCompareMode ? 'Active' : 'Toggle'}</span>
          </button>
        </div>

        <div className="p-3.5 flex items-center justify-between gap-3">
          <div className="space-y-0.5">
            <span className="font-medium text-[#ECEAE4] block">
              Show Inline Edge Sharpness &amp; Raw Dimensions
            </span>
            <p className="text-[11px] text-[#A6A29A]">
              Displays Sobel edge sharpness scores and raw pixel dimensions on filmstrip cards.
            </p>
          </div>
          <button
            type="button"
            data-testid="devtools-telemetry-toggle-btn"
            aria-pressed={showDevTelemetry}
            onClick={onToggleDevTelemetry}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
              showDevTelemetry
                ? 'bg-[#D97757] border-[#D97757] text-[#141311] font-semibold'
                : 'bg-[#22211E] hover:bg-[#2C2A26] border-[#312F2B] text-[#ECEAE4]'
            }`}
          >
            <Cpu className="w-3.5 h-3.5" />
            <span>{showDevTelemetry ? 'Visible' : 'Hidden'}</span>
          </button>
        </div>

        <div className="p-3.5 flex items-center justify-between gap-3">
          <div className="space-y-0.5">
            <span className="font-medium text-[#ECEAE4] block">
              Automatic AI Anomaly Detection (Background Scan)
            </span>
            <p className="text-[11px] text-[#A6A29A]">
              Scans all extracted keyframes for high-frequency edge artifacts or unexpected
              color noise and tags them with an &lsquo;AI Anomaly&rsquo; badge in the filmstrip.
            </p>
          </div>
          <button
            type="button"
            data-testid="settings-ai-anomaly-detection-toggle"
            aria-pressed={isAnomalyFlaggingEnabled}
            onClick={onToggleAnomalyFlagging}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isAnomalyFlaggingEnabled
                ? 'bg-rose-500 border-rose-400 text-[#141311] font-semibold'
                : 'bg-[#22211E] hover:bg-[#2C2A26] border-[#312F2B] text-[#ECEAE4]'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>{isAnomalyFlaggingEnabled ? 'Enabled' : 'Enable'}</span>
          </button>
        </div>
      </div>

      {/* Extra Bulk Actions & Developer Utilities */}
      <div className="space-y-2">
        <h4 className="text-[11px] font-mono text-[#A6A29A] uppercase">
          Batch Utilities &amp; Media Controls
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {onDownloadSelectedZip && (
            <button
              type="button"
              disabled={selectedFramesCount === 0}
              onClick={onDownloadSelectedZip}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-[#ECEAE4] bg-[#1A1917] hover:bg-[#2C2A26] border border-[#312F2B] disabled:opacity-40 rounded-md transition-colors"
            >
              <Archive className="w-3.5 h-3.5 text-[#D97757]" />
              <span>Download ZIP ({selectedFramesCount})</span>
            </button>
          )}

          {onDownloadSessionJson && (
            <button
              type="button"
              onClick={onDownloadSessionJson}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-[#ECEAE4] bg-[#1A1917] hover:bg-[#2C2A26] border border-[#312F2B] rounded-md transition-colors"
            >
              <FileJson className="w-3.5 h-3.5 text-[#D97757]" />
              <span>Export Session JSON</span>
            </button>
          )}

          {onLoadSampleVideo && (
            <button
              type="button"
              onClick={onLoadSampleVideo}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-[#ECEAE4] bg-[#1A1917] hover:bg-[#2C2A26] border border-[#312F2B] rounded-md transition-colors"
            >
              <Film className="w-3.5 h-3.5 text-[#D97757]" />
              <span>Reload Sample Trailer</span>
            </button>
          )}

          {onBulkDeleteSelected && (
            <button
              type="button"
              disabled={selectedFramesCount === 0}
              onClick={onBulkDeleteSelected}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-[#ECEAE4] hover:text-rose-300 bg-[#1A1917] hover:bg-rose-950/35 border border-[#312F2B] disabled:opacity-40 rounded-md transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5 text-rose-400" />
              <span>Remove Selected ({selectedFramesCount})</span>
            </button>
          )}
        </div>
      </div>

      {/* Live Stream & Keyboard Diagnostics */}
      <div className="p-3.5 rounded-md bg-[#1A1917] border border-[#312F2B] space-y-2.5 text-xs font-mono">
        <div className="flex items-center justify-between text-[#A6A29A] border-b border-[#2A2824] pb-1.5">
          <span className="inline-flex items-center gap-1.5 text-[#ECEAE4]">
            <Cpu className="w-3.5 h-3.5 text-[#D97757]" />
            <span>STREAM &amp; WORKSPACE TELEMETRY</span>
          </span>
          <span>{totalFramesCount} frames</span>
        </div>
        <div className="space-y-1 text-[11px] text-[#A6A29A]">
          <div className="flex items-center justify-between gap-2">
            <span>Active File:</span>
            <span className="text-[#ECEAE4] truncate max-w-[220px]">{videoFilename}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span>Payload Size:</span>
            <span className="text-[#ECEAE4]">
              {(videoSizeBytes / (1024 * 1024)).toFixed(2)} MB
            </span>
          </div>
          {loadedVideoMetadata && (
            <div className="flex items-center justify-between gap-2">
              <span>Codec / Stream:</span>
              <span className="text-[#ECEAE4]">
                {formatVideoMetadataSummary(loadedVideoMetadata)}
              </span>
            </div>
          )}
        </div>

        <div className="pt-2 border-t border-[#2A2824] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#A6A29A]">
          <span className="inline-flex items-center gap-1 text-[#ECEAE4]">
            <Keyboard className="w-3 h-3 text-[#D97757]" />
            <span>Shortcuts:</span>
          </span>
          <span>
            <kbd className="px-1 py-0.5 rounded bg-[#141311] border border-[#312F2B] text-[#ECEAE4]">
              Space
            </kbd>{' '}
            Play ·{' '}
            <kbd className="px-1 py-0.5 rounded bg-[#141311] border border-[#312F2B] text-[#ECEAE4]">
              C
            </kbd>{' '}
            Capture ·{' '}
            <kbd className="px-1 py-0.5 rounded bg-[#141311] border border-[#312F2B] text-[#ECEAE4]">
              Enter
            </kbd>{' '}
            Trace
          </span>
        </div>
      </div>
    </div>
  );
};
