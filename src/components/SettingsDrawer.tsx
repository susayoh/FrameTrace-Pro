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

  // SERPER_API_KEY (Serper.dev Google Web, Videos & Lens) saved in localStorage
  const [serperApiKey, setSerperApiKey] = useState<string>(() => {
    try {
      return localStorage.getItem('frametrace_serper_key_v1') || '';
    } catch {
      return '';
    }
  });
  const [hasServerSerperApiKey, setHasServerSerperApiKey] = useState<boolean>(false);

  // Search Provider routing mode: 'auto' | 'serper' | 'serpapi' (default 'auto')
  const [searchProvider, setSearchProvider] = useState<'auto' | 'serper' | 'serpapi'>(() => {
    try {
      const saved = (localStorage.getItem('frametrace_search_provider_v1') || 'auto')
        .trim()
        .toLowerCase();
      if (saved === 'serper' || saved === 'serpapi' || saved === 'auto') {
        return saved;
      }
      return 'auto';
    } catch {
      return 'auto';
    }
  });

  // Enable Yandex Visual Search (default false so users don't burn 2x SerpApi credits when they only want Google Lens)
  const [enableYandex, setEnableYandex] = useState<boolean>(() => {
    try {
      return localStorage.getItem('frametrace_enable_yandex_v1') === 'true';
    } catch {
      return false;
    }
  });

  // Unfiltered / SafeSearch Off (safe=off) toggle
  const [safeSearchOff, setSafeSearchOff] = useState<boolean>(() => {
    try {
      return localStorage.getItem('frametrace_safesearch_off_v1') === 'true';
    } catch {
      return false;
    }
  });

  // Optional IMGBB_API_KEY for 10-minute auto-expiring public image hosting for Yandex & Serper Lens
  const [imgbbApiKey, setImgbbApiKey] = useState<string>(() => {
    try {
      return localStorage.getItem('frametrace_imgbb_key_v1') || '';
    } catch {
      return '';
    }
  });
  const [hasServerImgbbKey, setHasServerImgbbKey] = useState<boolean>(false);

  const syncVisualSearchConfigToBackend = React.useCallback(
    async (opts: {
      serpKey: string;
      serperKey: string;
      provider: 'auto' | 'serper' | 'serpapi';
      yandexEnabled: boolean;
      safeOff: boolean;
      imgbbKey: string;
    }) => {
      try {
        localStorage.setItem('frametrace_serper_key_v1', opts.serperKey.trim());
        localStorage.setItem('frametrace_search_provider_v1', opts.provider);
        localStorage.setItem('frametrace_enable_yandex_v1', opts.yandexEnabled ? 'true' : 'false');
        localStorage.setItem('frametrace_safesearch_off_v1', opts.safeOff ? 'true' : 'false');
        localStorage.setItem('frametrace_imgbb_key_v1', opts.imgbbKey.trim());
        window.dispatchEvent(new Event('frametrace-serp-config-updated'));
      } catch {
        // Ignore storage errors
      }
      try {
        const res = await fetch('/api/config/serpapi', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            clientSerpApiKey: opts.serpKey.trim(),
            clientSerperApiKey: opts.serperKey.trim(),
            searchProvider: opts.provider,
            enableYandex: opts.yandexEnabled,
            safeSearchOff: opts.safeOff,
            imgbbApiKey: opts.imgbbKey.trim(),
          }),
        });
        if (res.ok) {
          const data = await res.json();
          if (typeof data.hasServerImgbbKey === 'boolean') {
            setHasServerImgbbKey(data.hasServerImgbbKey);
          }
          if (typeof data.hasServerSerperApiKey === 'boolean') {
            setHasServerSerperApiKey(data.hasServerSerperApiKey);
          }
        }
      } catch {
        // Ignore transient network errors
      }
    },
    []
  );

  React.useEffect(() => {
    setDraftKey(serpApiKey);
  }, [serpApiKey]);

  // Sync saved localStorage Serper key & provider preferences to the backend on initial mount
  React.useEffect(() => {
    syncVisualSearchConfigToBackend({
      serpKey: serpApiKey,
      serperKey: serperApiKey,
      provider: searchProvider,
      yandexEnabled: enableYandex,
      safeOff: safeSearchOff,
      imgbbKey: imgbbApiKey,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  React.useEffect(() => {
    if (!isOpen) return;
    try {
      setSerperApiKey(localStorage.getItem('frametrace_serper_key_v1') || '');
      const savedProv = (localStorage.getItem('frametrace_search_provider_v1') || 'auto')
        .trim()
        .toLowerCase();
      if (savedProv === 'serper' || savedProv === 'serpapi' || savedProv === 'auto') {
        setSearchProvider(savedProv);
      }
      setEnableYandex(localStorage.getItem('frametrace_enable_yandex_v1') === 'true');
      setSafeSearchOff(localStorage.getItem('frametrace_safesearch_off_v1') === 'true');
      setImgbbApiKey(localStorage.getItem('frametrace_imgbb_key_v1') || '');
    } catch {
      // ignore
    }
    fetch('/api/config/serpapi')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) {
          setHasServerImgbbKey(Boolean(data.hasServerImgbbKey));
          setHasServerSerperApiKey(Boolean(data.hasServerSerperApiKey));
        }
      })
      .catch(() => {});
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedKey = draftKey.trim();
    const trimmedSerperKey = serperApiKey.trim();
    onSaveSerpApiKey(trimmedKey);
    syncVisualSearchConfigToBackend({
      serpKey: trimmedKey,
      serperKey: trimmedSerperKey,
      provider: searchProvider,
      yandexEnabled: enableYandex,
      safeOff: safeSearchOff,
      imgbbKey: imgbbApiKey,
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  const handleClear = () => {
    setDraftKey('');
    setSerperApiKey('');
    onSaveSerpApiKey('');
    syncVisualSearchConfigToBackend({
      serpKey: '',
      serperKey: '',
      provider: searchProvider,
      yandexEnabled: enableYandex,
      safeOff: safeSearchOff,
      imgbbKey: imgbbApiKey,
    });
  };

  const handleSelectSearchProvider = (nextProvider: 'auto' | 'serper' | 'serpapi') => {
    setSearchProvider(nextProvider);
    syncVisualSearchConfigToBackend({
      serpKey: draftKey,
      serperKey: serperApiKey,
      provider: nextProvider,
      yandexEnabled: enableYandex,
      safeOff: safeSearchOff,
      imgbbKey: imgbbApiKey,
    });
  };

  const handleToggleEnableYandex = () => {
    const next = !enableYandex;
    setEnableYandex(next);
    syncVisualSearchConfigToBackend({
      serpKey: draftKey,
      serperKey: serperApiKey,
      provider: searchProvider,
      yandexEnabled: next,
      safeOff: safeSearchOff,
      imgbbKey: imgbbApiKey,
    });
  };

  const handleToggleSafeSearchOff = () => {
    const next = !safeSearchOff;
    setSafeSearchOff(next);
    syncVisualSearchConfigToBackend({
      serpKey: draftKey,
      serperKey: serperApiKey,
      provider: searchProvider,
      yandexEnabled: enableYandex,
      safeOff: next,
      imgbbKey: imgbbApiKey,
    });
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
                    <span className="text-[#ECEAE4]">Provider 1 · Serper.dev (Web/Video/Lens)</span>
                    <span
                      className={`font-mono ${
                        hasServerSerperApiKey || serperApiKey.trim()
                          ? 'text-emerald-400'
                          : 'text-[#D97757]'
                      }`}
                    >
                      {hasServerSerperApiKey
                        ? 'Server Secret Ready'
                        : serperApiKey.trim()
                          ? 'Local Key Saved'
                          : 'Key Optional'}
                    </span>
                  </div>
                  <div className="p-3 flex items-center justify-between">
                    <span className="text-[#ECEAE4]">Provider 2 · SerpApi (Lens &amp; Yandex)</span>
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
                  <div className="p-3 flex items-center justify-between">
                    <span className="text-[#ECEAE4]">Engine C · Yandex Visual Search</span>
                    <span
                      className={`font-mono ${
                        enableYandex ? 'text-sky-400' : 'text-[#A6A29A]'
                      }`}
                    >
                      {enableYandex
                        ? hasServerImgbbKey || imgbbApiKey.trim()
                          ? 'Enabled (ImgBB 10m Host)'
                          : 'Enabled (Litterbox 1h Host)'
                        : 'Disabled (Saves 2× Credits)'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Search Provider Routing & API Keys Form */}
              <form onSubmit={handleSave} className="space-y-4">
                {/* Search Provider: Auto | Serper.dev | SerpApi Segmented Selector */}
                <div
                  data-testid="settings-search-provider-box"
                  className="p-3.5 rounded-md bg-[#1A1917] border border-[#312F2B] space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#ECEAE4]">
                      Search Provider Routing
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-[#141311] border border-[#312F2B] text-[10px] font-mono text-[#D97757]">
                      {searchProvider === 'auto'
                        ? 'Auto Quota Saver + Failover'
                        : searchProvider === 'serper'
                          ? 'Force Serper.dev'
                          : 'Force SerpApi'}
                    </span>
                  </div>

                  <div
                    role="radiogroup"
                    aria-label="Search Provider"
                    data-testid="settings-search-provider-selector"
                    className="grid grid-cols-3 gap-1.5 p-1 bg-[#141311] border border-[#312F2B] rounded-md"
                  >
                    {(
                      [
                        { value: 'auto', label: 'Auto' },
                        { value: 'serper', label: 'Serper.dev' },
                        { value: 'serpapi', label: 'SerpApi' },
                      ] as const
                    ).map((opt) => {
                      const isSelected = searchProvider === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          role="radio"
                          aria-checked={isSelected}
                          data-testid={`settings-provider-option-${opt.value}`}
                          onClick={() => handleSelectSearchProvider(opt.value)}
                          className={`py-1.5 px-2 rounded-xs text-xs font-mono font-medium transition-colors cursor-pointer ${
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

                  <p className="text-[11px] text-[#A6A29A] leading-relaxed">
                    <strong className="text-[#ECEAE4]">Auto (Default):</strong> Saves SerpApi&apos;s
                    250/mo quota by routing Google Web &amp; Video description searches through{' '}
                    <strong className="text-[#ECEAE4]">Serper.dev</strong> first, automatically fails
                    over between Serper.dev and SerpApi for Google Lens if one key is missing or hits
                    a <code className="font-mono text-[#ECEAE4]">429</code> quota error, and uses
                    SerpApi whenever Yandex is enabled.
                  </p>
                </div>

                {/* SERPER_API_KEY & SERPAPI_KEY Side-by-Side / Stacked Inputs */}
                <div className="grid grid-cols-1 gap-3.5 p-3.5 rounded-md bg-[#1A1917] border border-[#312F2B]">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label
                        htmlFor="serper-key-input"
                        className="block text-xs font-semibold text-[#ECEAE4]"
                      >
                        SERPER_API_KEY (Serper.dev — Web, Videos &amp; Google Lens)
                      </label>
                      <span className="text-[10px] font-mono text-emerald-400">2,500 Free Queries</span>
                    </div>
                    <p className="text-[11px] text-[#A6A29A] leading-relaxed mb-2">
                      High-quota provider for <code className="font-mono text-[#ECEAE4]">/search</code>,{' '}
                      <code className="font-mono text-[#ECEAE4]">/videos</code>, and{' '}
                      <code className="font-mono text-[#ECEAE4]">/lens</code>. Saved locally in{' '}
                      <code className="font-mono text-[#ECEAE4]">localStorage</code> and forwarded securely per request.
                    </p>
                    <input
                      id="serper-key-input"
                      data-testid="settings-serper-key-input"
                      type="password"
                      value={serperApiKey}
                      onChange={(e) => setSerperApiKey(e.target.value)}
                      placeholder={
                        hasServerSerperApiKey
                          ? 'Using server SERPER_API_KEY (override optional)...'
                          : 'Enter Serper.dev API key (SERPER_API_KEY)...'
                      }
                      className="w-full px-3 py-2 text-xs font-mono bg-[#141311] border border-[#312F2B] rounded-md text-[#ECEAE4] placeholder:text-[#6E6A63] focus:outline-none focus:border-[#D97757]"
                    />
                  </div>

                  <div className="pt-3 border-t border-[#2A2824]">
                    <div className="flex items-center justify-between mb-1">
                      <label
                        htmlFor="serpapi-key-input"
                        className="block text-xs font-semibold text-[#ECEAE4]"
                      >
                        SERPAPI_KEY (SerpApi — Google Lens &amp; Yandex Images)
                      </label>
                      <span className="text-[10px] font-mono text-[#D97757]">250 / mo Free Tier</span>
                    </div>
                    <p className="text-[11px] text-[#A6A29A] leading-relaxed mb-2">
                      Used for direct multipart Google Lens uploads, automatic failover, and Yandex visual/web search.
                    </p>
                    <input
                      id="serpapi-key-input"
                      data-testid="settings-serpapi-key-input"
                      type="password"
                      value={draftKey}
                      onChange={(e) => setDraftKey(e.target.value)}
                      placeholder={
                        hasServerSerpApiKey
                          ? 'Using server SERPAPI_KEY (override optional)...'
                          : 'Enter SerpApi key (SERPAPI_KEY)...'
                      }
                      className="w-full px-3 py-2 text-xs font-mono bg-[#141311] border border-[#312F2B] rounded-md text-[#ECEAE4] placeholder:text-[#6E6A63] focus:outline-none focus:border-[#D97757]"
                    />
                  </div>
                </div>

                {/* Enable Yandex Visual Search Toggle (Default: OFF to prevent 2x credit burn) */}
                <div
                  data-testid="settings-yandex-visual-search-box"
                  className="p-3.5 rounded-md bg-[#1A1917] border border-[#312F2B] space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-semibold text-[#ECEAE4]">
                          Enable Yandex Visual Search
                        </span>
                        <span className="px-1.5 py-0.2 rounded bg-[#141311] border border-[#312F2B] text-[10px] font-mono text-[#D97757]">
                          {enableYandex ? '2× Credits / Frame' : 'Default OFF · 1× Credit'}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#A6A29A] leading-relaxed">
                        Default is <strong className="text-[#ECEAE4]">OFF</strong> so you don&apos;t burn 2× SerpApi credits when you only need Google Lens. When enabled, each frame is uploaded to a publicly reachable, auto-expiring URL (ImgBB 10m or Litterbox 1h) and verified via a <code className="font-mono text-[#ECEAE4]">HEAD image/*</code> check before calling <code className="font-mono text-[#ECEAE4]">engine=yandex_images</code>.
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={enableYandex}
                      data-testid="settings-enable-yandex-toggle"
                      onClick={handleToggleEnableYandex}
                      className={`px-3 py-1.5 rounded-md text-xs font-mono font-semibold border transition-colors cursor-pointer shrink-0 ${
                        enableYandex
                          ? 'bg-sky-500 border-sky-300 text-[#141311]'
                          : 'bg-[#141311] hover:bg-[#2C2A26] border-[#312F2B] text-[#A6A29A] hover:text-[#ECEAE4]'
                      }`}
                    >
                      {enableYandex ? 'Yandex: ON' : 'Yandex: OFF'}
                    </button>
                  </div>

                  {/* Optional IMGBB_API_KEY input for 10-minute auto-expiring public hosting */}
                  <div className="pt-2.5 border-t border-[#2A2824] space-y-1.5">
                    <label
                      htmlFor="imgbb-key-input"
                      className="block text-[11px] font-mono text-[#ECEAE4]"
                    >
                      Optional IMGBB_API_KEY (10-Min Auto-Expiring Host for Serper Lens &amp; Yandex)
                    </label>
                    <input
                      id="imgbb-key-input"
                      data-testid="settings-imgbb-key-input"
                      type="password"
                      value={imgbbApiKey}
                      onChange={(e) => setImgbbApiKey(e.target.value)}
                      placeholder={
                        hasServerImgbbKey
                          ? 'Using server IMGBB_API_KEY (override optional)...'
                          : 'Optional — leave blank to use Litterbox 1h auto-expiring host'
                      }
                      className="w-full px-2.5 py-1.5 text-xs font-mono bg-[#141311] border border-[#312F2B] rounded text-[#ECEAE4] placeholder:text-[#6E6A63] focus:outline-none focus:border-[#D97757]"
                    />
                    <p className="text-[10px] font-mono text-[#A6A29A]">
                      {hasServerImgbbKey || imgbbApiKey.trim()
                        ? 'Active Host: api.imgbb.com/1/upload?expiration=600 (auto-deletes in 10m)'
                        : 'Fallback Host: litterbox.catbox.moe (time=1h auto-expiring upload, no key required)'}
                    </p>
                  </div>
                </div>

                {/* Unfiltered / SafeSearch Off (safe=off) Toggle */}
                <div className="p-3.5 rounded-md bg-[#1A1917] border border-[#312F2B] flex items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <span className="text-xs font-semibold text-[#ECEAE4] block">
                      Unfiltered / SafeSearch Off (<code className="font-mono text-[#D97757]">safe=off</code>)
                    </span>
                    <p className="text-[11px] text-[#A6A29A] leading-relaxed">
                      Passes <code className="font-mono text-[#ECEAE4]">type=all&amp;safe=off</code> to Google Lens visual queries.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={safeSearchOff}
                    data-testid="settings-drawer-safesearch-off-toggle"
                    onClick={handleToggleSafeSearchOff}
                    className={`px-3 py-1.5 rounded-md text-xs font-mono font-semibold border transition-colors cursor-pointer shrink-0 ${
                      safeSearchOff
                        ? 'bg-[#D97757] border-[#F2A88D] text-[#141311]'
                        : 'bg-[#141311] hover:bg-[#2C2A26] border-[#312F2B] text-[#A6A29A] hover:text-[#ECEAE4]'
                    }`}
                  >
                    {safeSearchOff ? 'safe=off: ON' : 'safe=off: OFF'}
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    data-testid="settings-save-keys-btn"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#141311] bg-[#D97757] hover:bg-[#E28769] rounded-md transition-colors whitespace-nowrap"
                  >
                    <Check className="w-3.5 h-3.5" />
                    {savedNotice ? 'Saved to Browser' : 'Save Keys & Settings'}
                  </button>

                  {(draftKey || serperApiKey) && (
                    <button
                      type="button"
                      onClick={handleClear}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#ECEAE4] hover:text-rose-300 bg-[#1A1917] hover:bg-[#2C2A26] border border-[#312F2B] rounded-md transition-colors whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Clear Keys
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
