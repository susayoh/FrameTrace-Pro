import React, { useState } from 'react';
import {
  KeyRound,
  X,
  Check,
  Trash2,
  ExternalLink,
  Shield,
  Wrench,
  Contrast,
  Archive,
  FileJson,
  Film,
  Columns2,
  Keyboard,
  Cpu,
  AlertTriangle,
} from 'lucide-react';
import { HistoryRetentionPolicy } from '../types/frametrace';
import { LoadedVideoMetadata, formatVideoMetadataSummary } from '../utils/frameMath';

interface SettingsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  serpApiKey: string;
  onSaveSerpApiKey: (key: string) => void;
  hasServerSerpApiKey: boolean;
  hasGeminiKey: boolean;
  retentionPolicy: HistoryRetentionPolicy;
  onChangeRetentionPolicy: (policy: HistoryRetentionPolicy) => void;
  // DevTools & Extra Features Props
  initialTab?: 'general' | 'devtools';
  isHighContrast?: boolean;
  onToggleHighContrast?: () => void;
  showDevTelemetry?: boolean;
  onToggleDevTelemetry?: () => void;
  isCompareMode?: boolean;
  onToggleCompareMode?: () => void;
  loadedVideoMetadata?: LoadedVideoMetadata;
  videoFilename?: string;
  videoSizeBytes?: number;
  selectedFramesCount?: number;
  totalFramesCount?: number;
  onDownloadSelectedZip?: () => void;
  onDownloadSessionJson?: () => void;
  onBulkDeleteSelected?: () => void;
  onLoadSampleVideo?: () => void;
  isAutoSaveEnabled?: boolean;
  onToggleAutoSave?: () => void;
  lastAutoSavedAt?: string | null;
  onManualAutoSaveNow?: () => void;
  onClearAutoSavedSession?: () => void;
  isAnomalyFlaggingEnabled?: boolean;
  onToggleAnomalyFlagging?: () => void;
}

const RETENTION_OPTIONS: Array<{
  value: HistoryRetentionPolicy;
  label: string;
  description: string;
}> = [
  {
    value: 'keep_all',
    label: 'Keep All',
    description: 'Retains all investigation records in browser localStorage across sessions.',
  },
  {
    value: 'keep_last_10',
    label: 'Keep Last 10',
    description: 'Automatically prunes older history items, keeping only the 10 most recent traces.',
  },
  {
    value: 'clear_on_close',
    label: 'Clear on Close',
    description: 'Ephemeral session mode — purges localStorage history automatically when the tab closes.',
  },
];

export const SettingsDrawer: React.FC<SettingsDrawerProps> = ({
  isOpen,
  onClose,
  serpApiKey,
  onSaveSerpApiKey,
  hasServerSerpApiKey,
  hasGeminiKey,
  retentionPolicy,
  onChangeRetentionPolicy,
  initialTab = 'general',
  isHighContrast = false,
  onToggleHighContrast,
  showDevTelemetry = false,
  onToggleDevTelemetry,
  isCompareMode = false,
  onToggleCompareMode,
  loadedVideoMetadata,
  videoFilename = 'marvel_doomsday_trailer.mp4',
  videoSizeBytes = 0,
  selectedFramesCount = 0,
  totalFramesCount = 0,
  onDownloadSelectedZip,
  onDownloadSessionJson,
  onBulkDeleteSelected,
  onLoadSampleVideo,
  isAutoSaveEnabled = true,
  onToggleAutoSave,
  lastAutoSavedAt = null,
  onManualAutoSaveNow,
  onClearAutoSavedSession,
  isAnomalyFlaggingEnabled = false,
  onToggleAnomalyFlagging,
}) => {
  const [draftKey, setDraftKey] = useState(serpApiKey);
  const [savedNotice, setSavedNotice] = useState(false);
  const [activeTab, setActiveTab] = useState<'general' | 'devtools'>(initialTab);

  if (!isOpen) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveSerpApiKey(draftKey.trim());
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  const handleClear = () => {
    setDraftKey('');
    onSaveSerpApiKey('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-drawer-title"
    >
      <div className="w-full max-w-lg bg-[#22211E] border-l border-[#312F2B] h-full flex flex-col justify-between p-6 shadow-2xl overflow-y-auto">
        <div className="space-y-5">
          {/* Header */}
          <div className="flex items-center justify-between pb-3.5 border-b border-[#312F2B]">
            <div className="flex items-center gap-2.5">
              <KeyRound className="w-4 h-4 text-[#D97757]" />
              <h2
                id="settings-drawer-title"
                className="text-base font-serif-editorial font-semibold text-[#ECEAE4]"
              >
                Settings &amp; DevTools
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close settings drawer"
              className="p-1.5 text-[#A6A29A] hover:text-[#ECEAE4] rounded hover:bg-[#2C2A26] transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Navigation Tabs: General & API Keys vs DevTools */}
          <div
            role="tablist"
            aria-label="Settings sections"
            className="grid grid-cols-2 gap-1.5 p-1 bg-[#141311] border border-[#312F2B] rounded-md"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'general'}
              data-testid="settings-tab-general"
              onClick={() => setActiveTab('general')}
              className={`inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xs text-xs font-medium transition-colors ${
                activeTab === 'general'
                  ? 'bg-[#2C2A26] text-[#ECEAE4] font-semibold'
                  : 'text-[#A6A29A] hover:text-[#ECEAE4]'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5 text-[#D97757]" />
              <span>API Keys &amp; Privacy</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'devtools'}
              data-testid="settings-tab-devtools"
              onClick={() => setActiveTab('devtools')}
              className={`inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xs text-xs font-medium transition-colors ${
                activeTab === 'devtools'
                  ? 'bg-[#D97757] text-[#141311] font-semibold'
                  : 'text-[#A6A29A] hover:text-[#ECEAE4]'
              }`}
            >
              <Wrench className="w-3.5 h-3.5" />
              <span>DevTools</span>
            </button>
          </div>

          {activeTab === 'general' && (
            <div className="space-y-6">
              <div className="space-y-2.5">
                <h3 className="text-xs font-mono text-[#A6A29A]">ENGINE STATUS</h3>
                <div className="rounded-md bg-[#1A1917] border border-[#312F2B] divide-y divide-[#312F2B] text-xs">
                  <div className="p-3 flex items-center justify-between">
                    <span className="text-[#ECEAE4]">Engine A · Gemini Multimodal</span>
                    <span className="font-mono text-emerald-400">
                      {hasGeminiKey ? 'Server Key Active' : 'Configured'}
                    </span>
                  </div>
                  <div className="p-3 flex items-center justify-between">
                    <span className="text-[#ECEAE4]">Engine B · Google Lens (SerpApi)</span>
                    <span
                      className={`font-mono ${
                        hasServerSerpApiKey || serpApiKey.trim()
                          ? 'text-emerald-400'
                          : 'text-[#D97757]'
                      }`}
                    >
                      {hasServerSerpApiKey
                        ? 'Server Secret Ready'
                        : serpApiKey.trim()
                          ? 'Local Key Saved'
                          : 'Key Optional'}
                    </span>
                  </div>
                </div>
              </div>

              {/* SerpApi Key Form */}
              <form onSubmit={handleSave} className="space-y-4">
                <div>
                  <label
                    htmlFor="serpapi-key-input"
                    className="block text-xs font-semibold text-[#ECEAE4] mb-1.5"
                  >
                    SerpApi Key (Google Lens Exact Visual Match)
                  </label>
                  <p className="text-xs text-[#A6A29A] leading-relaxed mb-3">
                    Stored locally in browser{' '}
                    <code className="font-mono text-[#ECEAE4]">localStorage</code> and passed per
                    request to the backend proxy for sequential frame matching.
                  </p>
                  <input
                    id="serpapi-key-input"
                    type="password"
                    value={draftKey}
                    onChange={(e) => setDraftKey(e.target.value)}
                    placeholder={
                      hasServerSerpApiKey
                        ? 'Using server SERPAPI_KEY (override optional)...'
                        : 'Enter SerpApi key...'
                    }
                    className="w-full px-3 py-2 text-xs font-mono bg-[#141311] border border-[#312F2B] rounded-md text-[#ECEAE4] placeholder:text-[#6E6A63] focus:outline-none focus:border-[#D97757]"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#141311] bg-[#D97757] hover:bg-[#E28769] rounded-md transition-colors whitespace-nowrap"
                  >
                    <Check className="w-3.5 h-3.5" />
                    {savedNotice ? 'Saved to Browser' : 'Save Key'}
                  </button>

                  {draftKey && (
                    <button
                      type="button"
                      onClick={handleClear}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#ECEAE4] hover:text-rose-300 bg-[#1A1917] hover:bg-[#2C2A26] border border-[#312F2B] rounded-md transition-colors whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Clear
                    </button>
                  )}
                </div>
              </form>

              {/* Auto-Clear History Setting */}
              <div className="pt-5 border-t border-[#312F2B] space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Shield className="w-4 h-4 text-[#D97757]" />
                    <h3 className="text-xs font-semibold text-[#ECEAE4]">
                      Auto-Clear History (Data Hygiene)
                    </h3>
                  </div>
                  <span className="text-xs font-mono text-[#A6A29A]">localStorage</span>
                </div>

                <p className="text-xs text-[#A6A29A] leading-relaxed">
                  Control how FrameTrace retains or purges your local investigation history across
                  browser sessions.
                </p>

                {/* Segmented Toggle Buttons */}
                <div
                  role="radiogroup"
                  aria-label="Auto-Clear History retention policy"
                  className="grid grid-cols-3 gap-1.5 p-1 bg-[#141311] border border-[#312F2B] rounded-md"
                >
                  {RETENTION_OPTIONS.map((opt) => {
                    const isSelected = retentionPolicy === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        onClick={() => onChangeRetentionPolicy(opt.value)}
                        className={`py-2 px-2 rounded-xs text-xs font-medium transition-colors whitespace-nowrap ${
                          isSelected
                            ? 'bg-[#D97757] text-[#141311] font-semibold'
                            : 'text-[#A6A29A] hover:text-[#ECEAE4]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                {/* Active Policy Explanation */}
                <div className="p-3 rounded-md bg-[#1A1917] border border-[#312F2B] text-xs text-[#ECEAE4] leading-relaxed">
                  {RETENTION_OPTIONS.find((o) => o.value === retentionPolicy)?.description}
                </div>
              </div>

              {/* Periodic Session Auto-Save (Frames, Settings & Bookmarks) */}
              <div
                data-testid="settings-autosave-section"
                className="pt-5 border-t border-[#312F2B] space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Archive className="w-4 h-4 text-[#D97757]" />
                    <h3 className="text-xs font-semibold text-[#ECEAE4]">
                      Periodic Session Auto-Save (Frames, Settings &amp; Bookmarks)
                    </h3>
                  </div>
                  {onToggleAutoSave && (
                    <button
                      type="button"
                      data-testid="toggle-autosave-btn"
                      aria-pressed={isAutoSaveEnabled}
                      onClick={onToggleAutoSave}
                      className={`px-2.5 py-1 rounded text-xs font-mono border transition-colors whitespace-nowrap ${
                        isAutoSaveEnabled
                          ? 'bg-[#D97757] border-[#D97757] text-[#141311] font-semibold'
                          : 'bg-[#141311] border-[#312F2B] text-[#A6A29A] hover:text-[#ECEAE4]'
                      }`}
                    >
                      {isAutoSaveEnabled ? 'AUTO-SAVE ON (15s)' : 'AUTO-SAVE OFF'}
                    </button>
                  )}
                </div>

                <p className="text-xs text-[#A6A29A] leading-relaxed">
                  Automatically persists extracted keyframes (including crops and labels), pipeline
                  settings, and bookmarked timestamps to browser{' '}
                  <code className="font-mono text-[#ECEAE4]">localStorage</code> every 15 seconds
                  and on state changes so progress is restored after accidental refreshes.
                </p>

                <div className="p-3 rounded-md bg-[#1A1917] border border-[#312F2B] flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span
                    data-testid="settings-autosave-timestamp"
                    className="font-mono tabular-nums text-[#ECEAE4]"
                  >
                    {lastAutoSavedAt
                      ? `Last saved: ${new Date(lastAutoSavedAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}`
                      : 'Auto-save ready'}
                  </span>

                  <div className="flex items-center gap-2">
                    {onManualAutoSaveNow && (
                      <button
                        type="button"
                        onClick={onManualAutoSaveNow}
                        data-testid="manual-autosave-now-btn"
                        className="px-2.5 py-1 rounded bg-[#22211E] hover:bg-[#2C2A26] border border-[#312F2B] text-xs font-medium text-[#ECEAE4] transition-colors whitespace-nowrap"
                      >
                        Save Snapshot Now
                      </button>
                    )}
                    {onClearAutoSavedSession && (
                      <button
                        type="button"
                        onClick={onClearAutoSavedSession}
                        data-testid="clear-autosave-snapshot-btn"
                        className="px-2.5 py-1 rounded bg-[#22211E] hover:bg-rose-950/40 border border-[#312F2B] text-xs font-medium text-[#A6A29A] hover:text-rose-300 transition-colors whitespace-nowrap"
                      >
                        Clear Snapshot
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="pt-4 border-t border-[#312F2B] space-y-2 text-xs text-[#A6A29A]">
                <p className="leading-relaxed">
                  Engine A works without a SerpApi key by combining multimodal visual/audio
                  inspection with Google Search Grounding.
                </p>
                <a
                  href="https://serpapi.com/google-lens-api"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[#D97757] hover:text-[#E28769] font-medium"
                >
                  <span>SerpApi Google Lens Docs</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          )}

          {/* DevTools Section */}
          <div
            data-testid="settings-devtools-section"
            className={`space-y-5 ${activeTab === 'devtools' ? 'block' : 'pt-5 border-t border-[#312F2B]'}`}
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
        </div>

        <div className="pt-4 mt-6 border-t border-[#312F2B] flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-medium text-[#ECEAE4] hover:text-white bg-[#1A1917] hover:bg-[#2C2A26] border border-[#312F2B] rounded-md transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
