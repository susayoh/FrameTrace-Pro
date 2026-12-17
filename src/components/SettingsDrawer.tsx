import React, { useState } from 'react';
import * as d3 from 'd3';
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
  ChevronDown,
  ChevronUp,
  Database,
  Download,
  Upload,
  RefreshCw,
  Lock,
  Unlock,
} from 'lucide-react';
import { HistoryRetentionPolicy } from '../types/frametrace';
import { CacheImportMode, CacheStatusResponse } from '../types/cache';
import { LoadedVideoMetadata, formatVideoMetadataSummary } from '../utils/frameMath';
import { useGlobalSafeMode } from '../utils/safeModeStore';
import { computeLiveCodebaseTelemetry } from './CodebaseDetailsView';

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
  isDevUnlocked?: boolean;
  initialTab?: 'general' | 'cache' | 'devtools';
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
  isDevUnlocked = false,
  initialTab = 'general',
  isHighContrast = false,
  onToggleHighContrast,
  showDevTelemetry = false,
  onToggleDevTelemetry,
  isCompareMode = false,
  onToggleCompareMode,
  loadedVideoMetadata,
  videoFilename = '',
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
  const [activeTab, setActiveTab] = useState<'general' | 'cache' | 'devtools'>(
    initialTab === 'devtools' && !isDevUnlocked ? 'general' : initialTab
  );

  React.useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab === 'devtools' && !isDevUnlocked ? 'general' : initialTab);
    }
  }, [isOpen, initialTab, isDevUnlocked]);

  // SERPER_API_KEY (Serper.dev Google Web, Videos & Lens) saved in localStorage
  const [serperApiKey, setSerperApiKey] = useState<string>(() => {
    try {
      return localStorage.getItem('frametrace_serper_key_v1') || '';
    } catch {
      return '';
    }
  });
  const [hasServerSerperApiKey, setHasServerSerperApiKey] = useState<boolean>(false);

  // SEARXNG_URL (Zero-Credit Primary Description Search Engine) saved in localStorage
  const DEFAULT_SEARXNG_INSTANCE_URL = 'https://my-searxng-w0oz.onrender.com';
  const [searxngUrl, setSearxngUrl] = useState<string>(() => {
    try {
      return (
        localStorage.getItem('frametrace_searxng_url_v1') || DEFAULT_SEARXNG_INSTANCE_URL
      ).replace(/\/+$/, '');
    } catch {
      return DEFAULT_SEARXNG_INSTANCE_URL;
    }
  });
  const [hasServerSearxngUrl, setHasServerSearxngUrl] = useState<boolean>(false);
  const [isTestingSearxng, setIsTestingSearxng] = useState<boolean>(false);
  const [searxngTestStatus, setSearxngTestStatus] = useState<{
    ok: boolean;
    message: string;
    engines?: string[];
    resultCount?: number;
    latencyMs?: number;
  } | null>(null);

  // Search Provider routing mode: 'auto' | 'searxng' | 'serper' | 'serpapi' (default 'auto')
  const [searchProvider, setSearchProvider] = useState<'auto' | 'searxng' | 'serper' | 'serpapi'>(() => {
    try {
      const saved = (localStorage.getItem('frametrace_search_provider_v1') || 'auto')
        .trim()
        .toLowerCase();
      if (
        saved === 'searxng' ||
        saved === 'serper' ||
        saved === 'serpapi' ||
        saved === 'auto'
      ) {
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

  // Single Global Safe Mode (default ON, governs all 4 search tabs, requires password 'Near' to disable)
  const [globalSafeMode, setGlobalSafeMode] = useGlobalSafeMode();
  const safeSearchOff = !globalSafeMode;
  const [isSafeModePasswordPromptOpen, setIsSafeModePasswordPromptOpen] = useState<boolean>(false);
  const [safeModePasswordInput, setSafeModePasswordInput] = useState<string>('');
  const [safeModePasswordError, setSafeModePasswordError] = useState<string | null>(null);

  // Optional IMGBB_API_KEY for 10-minute auto-expiring public image hosting for Yandex & Serper Lens
  const [imgbbApiKey, setImgbbApiKey] = useState<string>(() => {
    try {
      return localStorage.getItem('frametrace_imgbb_key_v1') || '';
    } catch {
      return '';
    }
  });
  const [hasServerImgbbKey, setHasServerImgbbKey] = useState<boolean>(false);

  // Optional YOUTUBE_API_KEY for YouTube Data API v3 video searches
  const [youtubeApiKey, setYoutubeApiKey] = useState<string>(() => {
    try {
      return localStorage.getItem('frametrace_youtube_api_key_v1') || '';
    } catch {
      return '';
    }
  });

  // Public Advanced / Developer Engine Overrides Accordion (open by default so users can configure keys and overrides directly)
  const [showAdvancedOverrides, setShowAdvancedOverrides] = useState<boolean>(true);

  // Lightweight system core telemetry summary (fetched gracefully when Settings drawer opens)
  const [systemCoreSummary, setSystemCoreSummary] = useState<{
    totalLines: number;
    totalModules: number;
  }>(() => {
    const initialSnap = computeLiveCodebaseTelemetry();
    return {
      totalLines: initialSnap.totalLines,
      totalModules: initialSnap.totalFiles,
    };
  });

  // Portable Build-Versioned dHash & DeepSearch Cache Manager State
  const clientBuildVersion =
    (typeof import.meta !== 'undefined' &&
      (import.meta as unknown as { env?: { VITE_APP_VERSION?: string } }).env?.VITE_APP_VERSION) ||
    '1.0.2';
  const [cacheStatus, setCacheStatus] = useState<CacheStatusResponse | null>(null);
  const [cacheImportMode, setCacheImportMode] = useState<CacheImportMode>('merge');
  const [cacheActionNotice, setCacheActionNotice] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [isCacheBusy, setIsCacheBusy] = useState<boolean>(false);
  const cacheFileInputRef = React.useRef<HTMLInputElement | null>(null);

  // Executive Code Dossier export & password protection state (password: 'Near')
  const [isDossierUnlocked, setIsDossierUnlocked] = useState<boolean>(false);
  const [dossierPasswordInput, setDossierPasswordInput] = useState<string>('');
  const [dossierPasswordError, setDossierPasswordError] = useState<string | null>(null);
  const [unlockedDossierPassword, setUnlockedDossierPassword] = useState<string>('');
  const [dossierDetailMode, setDossierDetailMode] = useState<'full' | 'compact'>('full');
  const [isDossierLoading, setIsDossierLoading] = useState<boolean>(false);
  const [dossierCopied, setDossierCopied] = useState<boolean>(false);
  const [dossierMeta, setDossierMeta] = useState<{
    detail: 'full' | 'compact';
    lineCount: number;
    charCount: number;
    sizeBytes: number;
    filename: string;
    generatedAt: string;
  } | null>(null);
  const [dossierError, setDossierError] = useState<string | null>(null);

  const handleUnlockExecutiveDossier = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const entered = dossierPasswordInput.trim();
    if (entered === 'Near') {
      setIsDossierUnlocked(true);
      setUnlockedDossierPassword(entered);
      setDossierPasswordInput('');
      setDossierPasswordError(null);
      setDossierError(null);
    } else {
      setDossierPasswordError('Incorrect password. Executive Code Dossier remains locked.');
    }
  };

  const handleLockExecutiveDossier = () => {
    setIsDossierUnlocked(false);
    setUnlockedDossierPassword('');
    setDossierPasswordInput('');
    setDossierPasswordError(null);
    setDossierError(null);
    setDossierCopied(false);
  };

  const fetchExecutiveDossier = React.useCallback(
    async (modeOverride?: 'full' | 'compact') => {
      if (!isDossierUnlocked || !unlockedDossierPassword) {
        throw new Error('Password required to access Executive Code Dossier.');
      }
      const targetMode = modeOverride || dossierDetailMode;
      const resp = await fetch(`/api/codebase/dossier?detail=${targetMode}`, {
        headers: {
          'x-dossier-password': unlockedDossierPassword,
        },
      });
      if (resp.status === 401) {
        setIsDossierUnlocked(false);
        setUnlockedDossierPassword('');
        throw new Error('Password required to access Executive Code Dossier.');
      }
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status}`);
      }
      const data = (await resp.json()) as {
        ok?: boolean;
        detail?: 'full' | 'compact';
        generatedAt?: string;
        filename?: string;
        lineCount?: number;
        charCount?: number;
        sizeBytes?: number;
        markdown?: string;
        error?: string;
      };
      if (!data?.ok || typeof data.markdown !== 'string') {
        throw new Error(data?.error || 'Invalid dossier payload');
      }
      const dateStr = new Date().toISOString().slice(0, 10);
      const resolvedFilename =
        data.filename ||
        (targetMode === 'compact'
          ? `frametrace-executive-code-dossier-compact-${dateStr}.md`
          : `frametrace-executive-code-dossier-${dateStr}.md`);
      const resolvedLines =
        typeof data.lineCount === 'number'
          ? data.lineCount
          : data.markdown.split(/\r?\n/).length;
      const resolvedChars =
        typeof data.charCount === 'number' ? data.charCount : data.markdown.length;
      const resolvedBytes =
        typeof data.sizeBytes === 'number'
          ? data.sizeBytes
          : new Blob([data.markdown]).size;
      const meta = {
        detail: data.detail === 'compact' ? ('compact' as const) : ('full' as const),
        lineCount: resolvedLines,
        charCount: resolvedChars,
        sizeBytes: resolvedBytes,
        filename: resolvedFilename,
        generatedAt: data.generatedAt || new Date().toISOString(),
      };
      setDossierMeta(meta);
      return {
        markdown: data.markdown,
        ...meta,
      };
    },
    [dossierDetailMode, isDossierUnlocked, unlockedDossierPassword]
  );

  const handleCopyExecutiveDossier = async () => {
    if (isDossierLoading || !isDossierUnlocked) return;
    setIsDossierLoading(true);
    setDossierError(null);
    try {
      const payload = await fetchExecutiveDossier(dossierDetailMode);
      let copiedOk = false;
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(payload.markdown);
          copiedOk = true;
        } catch {
          copiedOk = false;
        }
      }
      if (!copiedOk && typeof document !== 'undefined') {
        const ta = document.createElement('textarea');
        ta.value = payload.markdown;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setDossierCopied(true);
      setTimeout(() => setDossierCopied(false), 2600);
    } catch (err: unknown) {
      setDossierError(
        err instanceof Error ? err.message : 'Failed to copy Executive Code Dossier'
      );
    } finally {
      setIsDossierLoading(false);
    }
  };

  const handleDownloadExecutiveDossier = async () => {
    if (isDossierLoading || !isDossierUnlocked) return;
    setIsDossierLoading(true);
    setDossierError(null);
    try {
      const payload = await fetchExecutiveDossier(dossierDetailMode);
      const blob = new Blob([payload.markdown], {
        type: 'text/markdown;charset=utf-8',
      });
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = payload.filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(objectUrl);
    } catch (err: unknown) {
      setDossierError(
        err instanceof Error ? err.message : 'Failed to download Executive Code Dossier'
      );
    } finally {
      setIsDossierLoading(false);
    }
  };

  const refreshCacheStatus = React.useCallback(async () => {
    try {
      const resp = await fetch('/api/cache/status');
      if (resp.ok) {
        const data = (await resp.json()) as CacheStatusResponse;
        setCacheStatus(data);
      }
    } catch {
      // Ignore transient network errors
    }
  }, []);

  const handleExportCacheBundle = async () => {
    const ver = cacheStatus?.currentBuildVersion || clientBuildVersion;
    const dateStr = new Date().toISOString().slice(0, 10);
    const filename = `frametrace-cache-v${ver}-${dateStr}.json`;
    try {
      const resp = await fetch('/api/cache/export');
      if (resp.ok) {
        const rawText = await resp.text();
        const blob = new Blob([rawText], { type: 'application/json' });
        const objectUrl = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = objectUrl;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(objectUrl);
        setCacheActionNotice({
          ok: true,
          message: `Exported cache bundle (v${ver})`,
        });
        return;
      }
    } catch {
      // Fallback to direct download link if blob creation fails
    }
    const link = document.createElement('a');
    link.href = '/api/cache/export';
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setCacheActionNotice({
      ok: true,
      message: `Exported cache bundle (v${ver})`,
    });
  };

  const handleImportCacheFileSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsCacheBusy(true);
    setCacheActionNotice(null);
    try {
      const rawText = await file.text();
      const parsedBundle = JSON.parse(rawText);
      const resp = await fetch('/api/cache/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: cacheImportMode,
          bundle: parsedBundle,
        }),
      });
      const data = await resp.json().catch(() => null);
      if (!resp.ok || !data?.ok) {
        setCacheActionNotice({
          ok: false,
          message: data?.error || `Cache import failed (HTTP ${resp.status}).`,
        });
      } else {
        setCacheActionNotice({
          ok: true,
          message: `Imported ${data.importedCount} entries (${data.mode.toUpperCase()} mode · ${data.totalEntries} total, ${data.legacyEntriesCount} legacy).`,
        });
        await refreshCacheStatus();
      }
    } catch (err: unknown) {
      setCacheActionNotice({
        ok: false,
        message:
          err instanceof Error
            ? `Invalid cache JSON file: ${err.message}`
            : 'Invalid cache JSON file.',
      });
    } finally {
      setIsCacheBusy(false);
    }
  };

  const handlePurgeLegacyCacheEntries = async () => {
    setIsCacheBusy(true);
    setCacheActionNotice(null);
    try {
      const resp = await fetch('/api/cache/legacy', {
        method: 'DELETE',
      });
      const data = await resp.json().catch(() => null);
      if (resp.ok && data?.ok) {
        setCacheActionNotice({
          ok: true,
          message: `Purged ${data.purgedCount} older-build cache ${
            data.purgedCount === 1 ? 'entry' : 'entries'
          } (${data.remainingEntries} current v${data.currentBuildVersion} remaining).`,
        });
        await refreshCacheStatus();
      } else {
        setCacheActionNotice({
          ok: false,
          message: 'Failed to purge legacy cache entries.',
        });
      }
    } catch {
      setCacheActionNotice({
        ok: false,
        message: 'Network error while purging legacy cache entries.',
      });
    } finally {
      setIsCacheBusy(false);
    }
  };

  // Custom Domain Preferences (per-category Boosted Domains + permanent Blocked Domains) saved in localStorage
  const [customBoostDomainsByCat, setCustomBoostDomainsByCat] = useState<Record<string, string>>(
    () => {
      try {
        const raw = localStorage.getItem('frametrace_custom_boost_domains_v1');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') {
            return parsed as Record<string, string>;
          }
        }
      } catch {
        // ignore parse error
      }
      return {
        anime: '',
        unfiltered: '',
        movies_tv: '',
        gaming: '',
        music: '',
        social: '',
        general: '',
      };
    }
  );
  const [activeDomainCategoryTab, setActiveDomainCategoryTab] = useState<string>('anime');
  const [customBlockedDomains, setCustomBlockedDomains] = useState<string>(() => {
    try {
      return localStorage.getItem('frametrace_custom_blocked_domains_v1') || '';
    } catch {
      return '';
    }
  });

  const handleUpdateCustomBoostDomain = (categoryKey: string, value: string) => {
    setCustomBoostDomainsByCat((prev) => {
      const next = { ...prev, [categoryKey]: value };
      try {
        localStorage.setItem('frametrace_custom_boost_domains_v1', JSON.stringify(next));
        window.dispatchEvent(new Event('frametrace-serp-config-updated'));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const handleUpdateCustomBlockedDomains = (value: string) => {
    setCustomBlockedDomains(value);
    try {
      localStorage.setItem('frametrace_custom_blocked_domains_v1', value);
      window.dispatchEvent(new Event('frametrace-serp-config-updated'));
    } catch {
      // ignore storage errors
    }
  };

  const syncVisualSearchConfigToBackend = React.useCallback(
    async (opts: {
      serpKey: string;
      serperKey: string;
      searxngInstanceUrl: string;
      provider: 'auto' | 'searxng' | 'serper' | 'serpapi';
      yandexEnabled: boolean;
      safeOff: boolean;
      imgbbKey: string;
      youtubeKey?: string;
    }) => {
      const cleanSearxng = opts.searxngInstanceUrl.trim().replace(/\/+$/, '');
      try {
        localStorage.setItem('frametrace_serper_key_v1', opts.serperKey.trim());
        localStorage.setItem('frametrace_searxng_url_v1', cleanSearxng);
        localStorage.setItem('frametrace_search_provider_v1', opts.provider);
        localStorage.setItem('frametrace_enable_yandex_v1', opts.yandexEnabled ? 'true' : 'false');
        localStorage.setItem('frametrace_imgbb_key_v1', opts.imgbbKey.trim());
        if (typeof opts.youtubeKey === 'string') {
          localStorage.setItem('frametrace_youtube_api_key_v1', opts.youtubeKey.trim());
        }
        window.dispatchEvent(new Event('frametrace-serp-config-updated'));
      } catch {
        // Ignore storage errors
      }
      try {
        const visualProvider = opts.provider === 'searxng' ? 'auto' : opts.provider;
        const [res, sxRes] = await Promise.all([
          fetch('/api/config/serpapi', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              clientSerpApiKey: opts.serpKey.trim(),
              clientSerperApiKey: opts.serperKey.trim(),
              clientSearxngUrl: cleanSearxng,
              searchProvider: visualProvider,
              descriptionProvider: opts.provider,
              enableYandex: opts.yandexEnabled,
              safeSearchOff: opts.safeOff,
              imgbbApiKey: opts.imgbbKey.trim(),
            }),
          }),
          fetch('/api/config/searxng', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              clientSearxngUrl: cleanSearxng,
              descriptionProvider: opts.provider,
            }),
          }),
        ]);
        if (res.ok) {
          const data = await res.json();
          if (typeof data.hasServerImgbbKey === 'boolean') {
            setHasServerImgbbKey(data.hasServerImgbbKey);
          }
          if (typeof data.hasServerSerperApiKey === 'boolean') {
            setHasServerSerperApiKey(data.hasServerSerperApiKey);
          }
        }
        if (sxRes.ok) {
          const sxData = await sxRes.json();
          if (typeof sxData.hasServerSearxngUrl === 'boolean') {
            setHasServerSearxngUrl(sxData.hasServerSearxngUrl);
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

  // Sync saved localStorage Serper key, SearXNG URL & provider preferences to the backend on initial mount
  React.useEffect(() => {
    syncVisualSearchConfigToBackend({
      serpKey: serpApiKey,
      serperKey: serperApiKey,
      searxngInstanceUrl: searxngUrl,
      provider: searchProvider,
      yandexEnabled: enableYandex,
      safeOff: safeSearchOff,
      imgbbKey: imgbbApiKey,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  React.useEffect(() => {
    if (!isOpen) {
      setIsDossierUnlocked(false);
      setUnlockedDossierPassword('');
      setDossierPasswordInput('');
      setDossierPasswordError(null);
      setDossierError(null);
      setDossierCopied(false);
      return;
    }
    try {
      setSerperApiKey(localStorage.getItem('frametrace_serper_key_v1') || '');
      setSearxngUrl(
        (
          localStorage.getItem('frametrace_searxng_url_v1') || DEFAULT_SEARXNG_INSTANCE_URL
        ).replace(/\/+$/, '')
      );
      const savedProv = (localStorage.getItem('frametrace_search_provider_v1') || 'auto')
        .trim()
        .toLowerCase();
      if (
        savedProv === 'searxng' ||
        savedProv === 'serper' ||
        savedProv === 'serpapi' ||
        savedProv === 'auto'
      ) {
        setSearchProvider(savedProv);
      }
      setEnableYandex(localStorage.getItem('frametrace_enable_yandex_v1') === 'true');
      setImgbbApiKey(localStorage.getItem('frametrace_imgbb_key_v1') || '');
      setYoutubeApiKey(localStorage.getItem('frametrace_youtube_api_key_v1') || '');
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
    fetch('/api/config/searxng')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) {
          setHasServerSearxngUrl(Boolean(data.hasServerSearxngUrl));
        }
      })
      .catch(() => {});
    fetch('/api/codebase/telemetry?mode=VITE_RAW_GLOB')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        const snap = computeLiveCodebaseTelemetry();
        if (data && typeof data.totalLines === 'number' && typeof data.totalFiles === 'number') {
          setSystemCoreSummary({
            totalLines: Math.max(snap.totalLines, data.totalLines),
            totalModules: Math.max(snap.totalFiles, data.totalFiles),
          });
        } else {
          setSystemCoreSummary({
            totalLines: snap.totalLines,
            totalModules: snap.totalFiles,
          });
        }
      })
      .catch(() => {
        const snap = computeLiveCodebaseTelemetry();
        setSystemCoreSummary({
          totalLines: snap.totalLines,
          totalModules: snap.totalFiles,
        });
      });
    void refreshCacheStatus();
  }, [isOpen, refreshCacheStatus]);

  if (!isOpen) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedKey = draftKey.trim();
    const trimmedSerperKey = serperApiKey.trim();
    const trimmedSearxng = searxngUrl.trim().replace(/\/+$/, '');
    const trimmedYoutubeKey = youtubeApiKey.trim();
    setSearxngUrl(trimmedSearxng);
    onSaveSerpApiKey(trimmedKey);
    syncVisualSearchConfigToBackend({
      serpKey: trimmedKey,
      serperKey: trimmedSerperKey,
      searxngInstanceUrl: trimmedSearxng,
      provider: searchProvider,
      yandexEnabled: enableYandex,
      safeOff: safeSearchOff,
      imgbbKey: imgbbApiKey,
      youtubeKey: trimmedYoutubeKey,
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  const handleClear = () => {
    setDraftKey('');
    setSerperApiKey('');
    setSearxngUrl('');
    setYoutubeApiKey('');
    setSearxngTestStatus(null);
    onSaveSerpApiKey('');
    syncVisualSearchConfigToBackend({
      serpKey: '',
      serperKey: '',
      searxngInstanceUrl: '',
      provider: searchProvider,
      yandexEnabled: enableYandex,
      safeOff: safeSearchOff,
      imgbbKey: imgbbApiKey,
      youtubeKey: '',
    });
  };

  const handleSelectSearchProvider = (
    nextProvider: 'auto' | 'searxng' | 'serper' | 'serpapi'
  ) => {
    setSearchProvider(nextProvider);
    syncVisualSearchConfigToBackend({
      serpKey: draftKey,
      serperKey: serperApiKey,
      searxngInstanceUrl: searxngUrl,
      provider: nextProvider,
      yandexEnabled: enableYandex,
      safeOff: safeSearchOff,
      imgbbKey: imgbbApiKey,
    });
  };

  const handleTestSearxngConnection = async () => {
    const cleanTarget = searxngUrl.trim().replace(/\/+$/, '');
    setSearxngUrl(cleanTarget);
    setIsTestingSearxng(true);
    setSearxngTestStatus(null);

    // Save the draft URL immediately so subsequent searches use it
    await syncVisualSearchConfigToBackend({
      serpKey: draftKey,
      serperKey: serperApiKey,
      searxngInstanceUrl: cleanTarget,
      provider: searchProvider,
      yandexEnabled: enableYandex,
      safeOff: safeSearchOff,
      imgbbKey: imgbbApiKey,
    });

    try {
      const resp = await fetch('/api/searxng/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ searxngUrl: cleanTarget }),
      });
      const data = await resp.json().catch(() => null);
      if (data && typeof data.ok === 'boolean') {
        setSearxngTestStatus({
          ok: data.ok,
          message:
            data.message ||
            (data.ok
              ? `Connected to ${data.url || cleanTarget} (0 credits)`
              : `Connection failed: ${data.error || 'Unreachable'}`),
          engines: Array.isArray(data.engines) ? data.engines : [],
          resultCount: typeof data.resultCount === 'number' ? data.resultCount : 0,
          latencyMs: typeof data.latencyMs === 'number' ? data.latencyMs : undefined,
        });
      } else {
        setSearxngTestStatus({
          ok: false,
          message: `SearXNG connection check failed (HTTP ${resp.status}).`,
        });
      }
    } catch (err: unknown) {
      setSearxngTestStatus({
        ok: false,
        message:
          err instanceof Error
            ? `Failed to test SearXNG connection: ${err.message}`
            : 'Failed to test SearXNG connection.',
      });
    } finally {
      setIsTestingSearxng(false);
    }
  };

  const handleToggleEnableYandex = () => {
    const next = !enableYandex;
    setEnableYandex(next);
    syncVisualSearchConfigToBackend({
      serpKey: draftKey,
      serperKey: serperApiKey,
      searxngInstanceUrl: searxngUrl,
      provider: searchProvider,
      yandexEnabled: next,
      safeOff: safeSearchOff,
      imgbbKey: imgbbApiKey,
    });
  };

  const applyGlobalSafeModeChange = (nextSafeMode: boolean) => {
    setGlobalSafeMode(nextSafeMode);
    if (nextSafeMode && activeDomainCategoryTab === 'unfiltered') {
      setActiveDomainCategoryTab('anime');
    }
    syncVisualSearchConfigToBackend({
      serpKey: draftKey,
      serperKey: serperApiKey,
      searxngInstanceUrl: searxngUrl,
      provider: searchProvider,
      yandexEnabled: enableYandex,
      safeOff: !nextSafeMode,
      imgbbKey: imgbbApiKey,
    });
  };

  const handleToggleGlobalSafeMode = () => {
    if (globalSafeMode) {
      // Turning Global Safe Mode OFF requires password 'Near'
      setIsSafeModePasswordPromptOpen(true);
      setSafeModePasswordError(null);
      return;
    }
    // Turning Global Safe Mode back ON is immediate
    setIsSafeModePasswordPromptOpen(false);
    setSafeModePasswordInput('');
    setSafeModePasswordError(null);
    applyGlobalSafeModeChange(true);
  };

  const handleSubmitSafeModePassword = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (safeModePasswordInput.trim() === 'Near') {
      setIsSafeModePasswordPromptOpen(false);
      setSafeModePasswordInput('');
      setSafeModePasswordError(null);
      applyGlobalSafeModeChange(false);
    } else {
      setSafeModePasswordError('Incorrect password. Global Safe Mode remains ON.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-drawer-title"
    >
      <div className="w-full max-w-lg bg-[#22211E] border-l border-[#312F2B] h-full flex flex-col justify-between p-4 sm:p-6 shadow-2xl overflow-y-auto">
        <div className="space-y-4 sm:space-y-5">
          {/* Header */}
          <div className="flex items-center justify-between pb-3.5 border-b border-[#312F2B]">
            <div className="flex items-center gap-2.5">
              <KeyRound className="w-4 h-4 text-[#D97757]" />
              <h2
                id="settings-drawer-title"
                className="text-base font-serif-editorial font-semibold text-[#ECEAE4]"
              >
                {isDevUnlocked ? 'Studio Settings & DevTools' : 'Studio Settings'}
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

          {/* Navigation Tabs: API Keys & Privacy, Cache & Build Provenance, and DevTools */}
          <div
            role="tablist"
            aria-label="Settings sections"
            className={`grid ${
              isDevUnlocked ? 'grid-cols-3' : 'grid-cols-2'
            } gap-1.5 p-1 bg-[#141311] border border-[#312F2B] rounded-md`}
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'general'}
              data-testid="settings-tab-general"
              onClick={() => setActiveTab('general')}
              className={`inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xs text-xs font-medium transition-colors cursor-pointer ${
                activeTab === 'general'
                  ? 'bg-[#2C2A26] text-[#ECEAE4] font-semibold'
                  : 'text-[#A6A29A] hover:text-[#ECEAE4]'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5 text-[#D97757] shrink-0" />
              <span className="truncate">API Keys &amp; Privacy</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'cache'}
              data-testid="settings-tab-cache"
              onClick={() => {
                setActiveTab('cache');
                void refreshCacheStatus();
              }}
              className={`inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xs text-xs font-medium transition-colors cursor-pointer ${
                activeTab === 'cache'
                  ? 'bg-[#D4A853] text-[#141311] font-semibold'
                  : 'text-[#A6A29A] hover:text-[#ECEAE4]'
              }`}
            >
              <Database className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Cache &amp; Build Provenance</span>
            </button>
            {isDevUnlocked && (
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'devtools'}
                data-testid="settings-tab-devtools"
                onClick={() => setActiveTab('devtools')}
                className={`inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xs text-xs font-medium transition-colors cursor-pointer ${
                  activeTab === 'devtools'
                    ? 'bg-[#D97757] text-[#141311] font-semibold'
                    : 'text-[#A6A29A] hover:text-[#ECEAE4]'
                }`}
              >
                <Wrench className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">DevTools</span>
              </button>
            )}
          </div>

          {(activeTab === 'general' || activeTab === 'cache') && (
            <div className="space-y-4 sm:space-y-6">
              {activeTab === 'general' && (
                <>
              {/* Clean FrameTrace Engine Status Summary */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-mono text-[#A6A29A]">FRAMETRACE ENGINE STATUS</h3>
                <div className="rounded-md bg-[#1A1917] border border-[#312F2B] divide-y divide-[#312F2B] text-xs">
                  <div className="p-3 flex items-center justify-between gap-2">
                    <span className="text-[#ECEAE4]">FrameTrace Multimodal &amp; Grounding Engine</span>
                    <span className="font-mono text-emerald-400 text-right whitespace-nowrap shrink-0">
                      {hasGeminiKey ? 'Active' : 'Ready'}
                    </span>
                  </div>
                  <div className="p-3 flex items-center justify-between gap-2">
                    <span className="text-[#ECEAE4]">FrameTrace Video &amp; Web Fusion Engine</span>
                    <span className="font-mono text-emerald-400 text-right whitespace-nowrap shrink-0">
                      Active · Zero-Config Ready
                    </span>
                  </div>
                  <div className="p-3 flex items-center justify-between gap-2">
                    <span className="text-[#ECEAE4]">FrameTrace Visual Match Engine</span>
                    <span className="text-[11px] font-mono text-emerald-400 text-right whitespace-nowrap shrink-0">
                      Active · Multi-Frame Keyframe Lookup
                    </span>
                  </div>
                </div>
              </div>

              {/* 🛡️ Global Safe Mode Master Toggle (Default ON, Password-Protected to Disable) */}
              <div
                data-testid="settings-global-safe-mode-card"
                className={`p-4 rounded-md border space-y-3 transition-colors ${
                  globalSafeMode
                    ? 'bg-emerald-950/20 border-emerald-500/35'
                    : 'bg-amber-950/20 border-amber-500/40'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-[#ECEAE4]">
                        🛡️ Global Safe Mode
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold ${
                          globalSafeMode
                            ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                            : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                        }`}
                      >
                        {globalSafeMode ? 'ON (Password Protected)' : 'OFF'}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#A6A29A] leading-relaxed">
                      Automatically filters explicit/adult content across Reverse Video Search, Reverse Image Search, Search Engine, and FrameTrace Search. Turning off requires password authorization.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={globalSafeMode}
                    data-testid="settings-drawer-global-safe-mode-toggle"
                    onClick={handleToggleGlobalSafeMode}
                    className={`px-3 py-1.5 rounded-md text-xs font-mono font-semibold border transition-colors cursor-pointer shrink-0 ${
                      globalSafeMode
                        ? 'bg-emerald-500 border-emerald-400 text-[#141311]'
                        : 'bg-[#D97757] border-[#F2A88D] text-[#141311]'
                    }`}
                  >
                    {globalSafeMode ? 'Safe Mode: ON' : 'Safe Mode: OFF'}
                  </button>
                </div>

                {globalSafeMode && isSafeModePasswordPromptOpen && (
                  <div
                    data-testid="safe-mode-password-prompt"
                    className="pt-2.5 border-t border-emerald-500/25 space-y-2"
                  >
                    <label
                      htmlFor="safe-mode-password-input"
                      className="block text-[11px] font-mono text-[#ECEAE4]"
                    >
                      Enter password to turn off Global Safe Mode:
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        id="safe-mode-password-input"
                        data-testid="safe-mode-password-input"
                        type="password"
                        autoFocus
                        value={safeModePasswordInput}
                        onChange={(e) => {
                          setSafeModePasswordInput(e.target.value);
                          if (safeModePasswordError) setSafeModePasswordError(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleSubmitSafeModePassword();
                          } else if (e.key === 'Escape') {
                            setIsSafeModePasswordPromptOpen(false);
                            setSafeModePasswordInput('');
                            setSafeModePasswordError(null);
                          }
                        }}
                        placeholder="Enter password..."
                        className="flex-1 min-w-[160px] px-2.5 py-1.5 rounded bg-[#141311] border border-[#312F2B] focus:border-[#D97757] focus:outline-none text-xs font-mono text-[#ECEAE4] placeholder:text-[#6E6A63]"
                      />
                      <button
                        type="button"
                        data-testid="safe-mode-password-submit-btn"
                        onClick={() => handleSubmitSafeModePassword()}
                        className="px-3 py-1.5 rounded bg-[#D97757] hover:bg-[#E28769] text-[#141311] text-xs font-mono font-semibold transition-colors cursor-pointer"
                      >
                        Disable Safe Mode
                      </button>
                      <button
                        type="button"
                        data-testid="safe-mode-password-cancel-btn"
                        onClick={() => {
                          setIsSafeModePasswordPromptOpen(false);
                          setSafeModePasswordInput('');
                          setSafeModePasswordError(null);
                        }}
                        className="px-2.5 py-1.5 rounded bg-[#141311] hover:bg-[#2C2A26] border border-[#312F2B] text-[#A6A29A] hover:text-[#ECEAE4] text-xs font-mono transition-colors cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                    {safeModePasswordError && (
                      <p
                        data-testid="safe-mode-password-error"
                        className="text-[11px] font-mono text-rose-400"
                      >
                        {safeModePasswordError}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Custom Domain Preferences (Boosted Domains per Category + Blocked Domains) */}
              <div
                data-testid="settings-custom-domain-preferences-section"
                className="pt-5 border-t border-[#312F2B] space-y-3"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Shield className="w-4 h-4 text-[#6B9E78]" />
                    <h3 className="text-xs font-semibold text-[#ECEAE4]">
                      Custom Domain Preferences (Intent Category Ranking)
                    </h3>
                  </div>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#6B9E78]/15 border border-[#6B9E78]/35 text-[#6B9E78]">
                    +25 Boost / Hard Block
                  </span>
                </div>

                <p className="text-xs text-[#A6A29A] leading-relaxed">
                  Personalize FrameTrace Search ranking permanently. Enter comma-separated{' '}
                  <strong className="text-[#ECEAE4]">Boosted Domains</strong> (+25 relevance pts) per category and{' '}
                  <strong className="text-[#ECEAE4]">Blocked Domains</strong> (hard-filtered from results).
                </p>

                {/* Per-Category Boosted Domains Selector & Input */}
                <div className="p-3 rounded-md bg-[#1A1917] border border-[#312F2B] space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-mono font-semibold text-[#ECEAE4]">
                      Boosted Domains by Category (+25 Relevance Points)
                    </span>
                    <span className="text-[10px] font-mono text-[#A6A29A]">localStorage</span>
                  </div>

                  {/* Category Tabs */}
                  <div className="flex flex-wrap gap-1">
                    {[
                      {
                        id: 'anime',
                        label: 'Anime',
                        placeholder: 'e.g., sakugabooru.com, myanimelist.net, anilist.co, crunchyroll.com',
                      },
                      ...(!globalSafeMode
                        ? [
                            {
                              id: 'unfiltered',
                              label: 'Unfiltered (18+)',
                              placeholder: 'e.g., iafd.com, freeones.com, boobpedia.com, babepedia.com',
                            },
                          ]
                        : []),
                      {
                        id: 'movies_tv',
                        label: 'Movies/TV',
                        placeholder: 'e.g., letterboxd.com, rottentomatoes.com, vimeo.com, youtube.com',
                      },
                      {
                        id: 'gaming',
                        label: 'Gaming',
                        placeholder: 'e.g., twitch.tv, kick.com, speedrun.com, youtube.com',
                      },
                      {
                        id: 'music',
                        label: 'Music',
                        placeholder: 'e.g., soundcloud.com, genius.com, bandcamp.com, youtube.com',
                      },
                      {
                        id: 'social',
                        label: 'Social',
                        placeholder: 'e.g., tiktok.com, instagram.com, x.com, reddit.com',
                      },
                      {
                        id: 'general',
                        label: 'General',
                        placeholder: 'e.g., youtube.com, vimeo.com, reddit.com, archive.org',
                      },
                    ].map((cat) => {
                      const isActive = activeDomainCategoryTab === cat.id;
                      const hasCustomValue = Boolean((customBoostDomainsByCat[cat.id] || '').trim());
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          data-testid={`settings-domain-cat-tab-${cat.id}`}
                          onClick={() => setActiveDomainCategoryTab(cat.id)}
                          className={`px-2 py-1 rounded text-[11px] font-mono border transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-[#D97757] border-[#D97757] text-[#141311] font-semibold'
                              : hasCustomValue
                                ? 'bg-[#6B9E78]/15 border-[#6B9E78]/40 text-[#CBE3D0] hover:text-[#ECEAE4]'
                                : 'bg-[#141311] border-[#312F2B] text-[#A6A29A] hover:text-[#ECEAE4]'
                          }`}
                        >
                          {cat.label}
                          {hasCustomValue ? ' •' : ''}
                        </button>
                      );
                    })}
                  </div>

                  {/* Active Category Boosted Domains Input */}
                  <div>
                    <label
                      htmlFor="settings-custom-boost-domains-input"
                      className="block text-[10px] font-mono uppercase tracking-wider text-[#A6A29A] mb-1"
                    >
                      Boosted Domains for{' '}
                      <span className="text-[#D97757] font-semibold">
                        {activeDomainCategoryTab.toUpperCase()}
                      </span>{' '}
                      (Comma-Separated)
                    </label>
                    <input
                      id="settings-custom-boost-domains-input"
                      data-testid="settings-custom-boost-domains-input"
                      type="text"
                      value={customBoostDomainsByCat[activeDomainCategoryTab] || ''}
                      onChange={(e) =>
                        handleUpdateCustomBoostDomain(activeDomainCategoryTab, e.target.value)
                      }
                      placeholder={
                        activeDomainCategoryTab === 'anime'
                          ? 'e.g., sakugabooru.com, myanimelist.net, anilist.co, crunchyroll.com'
                          : activeDomainCategoryTab === 'unfiltered'
                            ? 'e.g., iafd.com, freeones.com, boobpedia.com, babepedia.com'
                            : activeDomainCategoryTab === 'movies_tv'
                              ? 'e.g., letterboxd.com, rottentomatoes.com, vimeo.com, youtube.com'
                              : activeDomainCategoryTab === 'gaming'
                                ? 'e.g., twitch.tv, kick.com, speedrun.com, youtube.com'
                                : activeDomainCategoryTab === 'music'
                                  ? 'e.g., soundcloud.com, genius.com, bandcamp.com, youtube.com'
                                  : activeDomainCategoryTab === 'social'
                                    ? 'e.g., tiktok.com, instagram.com, x.com, reddit.com'
                                    : 'e.g., youtube.com, vimeo.com, reddit.com, archive.org'
                      }
                      className="w-full px-2.5 py-1.5 text-xs font-mono bg-[#141311] border border-[#312F2B] rounded text-[#ECEAE4] placeholder:text-[#6E6A63] focus:outline-none focus:border-[#D97757]"
                    />
                  </div>
                </div>

                {/* Blocked Domains (Hard Filter across all searches) */}
                <div className="p-3 rounded-md bg-[#1A1917] border border-[#312F2B] space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="settings-custom-blocked-domains-input"
                      className="block text-[11px] font-mono font-semibold text-[#ECEAE4]"
                    >
                      Blocked Domains (Permanent Hard-Filter)
                    </label>
                    <span className="text-[10px] font-mono text-rose-300">Excluded from Results</span>
                  </div>
                  <input
                    id="settings-custom-blocked-domains-input"
                    data-testid="settings-custom-blocked-domains-input"
                    type="text"
                    value={customBlockedDomains}
                    onChange={(e) => handleUpdateCustomBlockedDomains(e.target.value)}
                    placeholder="e.g., pinterest.com, amazon.com, ebay.com, etsy.com"
                    className="w-full px-2.5 py-1.5 text-xs font-mono bg-[#141311] border border-[#312F2B] rounded text-[#ECEAE4] placeholder:text-[#6E6A63] focus:outline-none focus:border-[#D97757]"
                  />
                  <p className="text-[10px] font-mono text-[#A6A29A]">
                    Shopping/merch domains (amazon.com, ebay.com, etsy.com, pinterest.com, walmart.com) are already demoted -30 pts automatically; add domains here to block them completely.
                  </p>
                </div>
              </div>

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
                </>
              )}

              {/* Cache & Build Provenance Panel (Dedicated Tab Only) */}
              {activeTab === 'cache' && (
              <div
                role="tabpanel"
                aria-label="Cache & Build Provenance"
                data-testid="settings-cache-manager-section"
                className="space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Database className="w-4 h-4 text-[#D4A853]" />
                    <h3 className="text-xs font-semibold text-[#ECEAE4]">
                      Cache &amp; Build Provenance
                    </h3>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span
                      data-testid="cache-status-build-version-badge"
                      className="px-2 py-0.5 rounded bg-[#141311] border border-[#D4A853]/45 text-[10px] font-mono font-semibold text-[#D4A853]"
                    >
                      Build v{cacheStatus?.currentBuildVersion || clientBuildVersion}
                    </span>
                    <span
                      data-testid="cache-status-environment-badge"
                      className="px-2 py-0.5 rounded bg-[#141311] border border-[#312F2B] text-[10px] font-mono uppercase text-[#A6A29A]"
                    >
                      {cacheStatus?.environment || 'local'}
                    </span>
                  </div>
                </div>

                <p className="text-xs text-[#A6A29A] leading-relaxed">
                  Portable 64-bit <code className="font-mono text-[#ECEAE4]">dHash</code> (Hamming{' '}
                  <code className="font-mono text-[#ECEAE4]">&le; 3</code> bits) &amp; DeepSearch
                  cache shared across Git seed bundle, Electron{' '}
                  <code className="font-mono text-[#ECEAE4]">userData</code>, and Render LRU memory.
                </p>

                {/* Primary Telemetry Grid: Build Version, Total Cache Entries, Legacy Entry Counts */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-3 rounded-md bg-[#1A1917] border border-[#312F2B] text-center font-mono">
                  <div className="space-y-0.5">
                    <span className="block text-[10px] text-[#A6A29A] uppercase">
                      Build Version
                    </span>
                    <span
                      data-testid="cache-status-current-build-version"
                      className="text-sm font-semibold text-[#D4A853]"
                    >
                      v{cacheStatus?.currentBuildVersion || clientBuildVersion}
                    </span>
                  </div>
                  <div className="space-y-0.5 sm:border-l border-[#2A2824]">
                    <span className="block text-[10px] text-[#A6A29A] uppercase">
                      Total Entries
                    </span>
                    <span
                      data-testid="cache-status-total-entries"
                      className="text-sm font-semibold text-[#ECEAE4]"
                    >
                      {cacheStatus?.totalEntries ?? 0}
                    </span>
                  </div>
                  <div className="space-y-0.5 sm:border-l border-[#2A2824]">
                    <span className="block text-[10px] text-[#A6A29A] uppercase">
                      Current Build
                    </span>
                    <span
                      data-testid="cache-status-current-entries"
                      className="text-sm font-semibold text-emerald-400"
                    >
                      {Math.max(
                        0,
                        (cacheStatus?.totalEntries ?? 0) -
                          (cacheStatus?.legacyEntriesCount ?? 0)
                      )}
                    </span>
                  </div>
                  <div className="space-y-0.5 sm:border-l border-[#2A2824]">
                    <span className="block text-[10px] text-[#A6A29A] uppercase">
                      Legacy Entries
                    </span>
                    <span
                      data-testid="cache-status-legacy-entries"
                      className={`text-sm font-semibold ${
                        (cacheStatus?.legacyEntriesCount ?? 0) > 0
                          ? 'text-amber-400'
                          : 'text-[#A6A29A]'
                      }`}
                    >
                      {cacheStatus?.legacyEntriesCount ?? 0}
                    </span>
                  </div>
                </div>

                {/* Memory / Disk Status Telemetry Card + D3.js Radial Progress Chart */}
                {(() => {
                  const maxLimit = cacheStatus?.maxEntries || 500;
                  const totalCount = cacheStatus?.totalEntries ?? 0;
                  const legacyCount = cacheStatus?.legacyEntriesCount ?? 0;
                  const expiredCount =
                    cacheStatus?.ageBuckets?.expiredCount ?? cacheStatus?.expiredEntriesCount ?? 0;
                  const freshCount =
                    cacheStatus?.ageBuckets?.freshUnder6hCount ??
                    Math.max(0, totalCount - legacyCount - expiredCount);
                  const warmCount = cacheStatus?.ageBuckets?.warm6hTo24hCount ?? 0;
                  const agingCount =
                    cacheStatus?.ageBuckets?.agingOver24hCount ?? legacyCount;
                  const avgAgeHours =
                    cacheStatus?.ageBuckets?.averageAgeMs !== undefined
                      ? cacheStatus.ageBuckets.averageAgeMs / (1000 * 60 * 60)
                      : legacyCount > 0
                        ? 30
                        : 1;

                  const rawRatio = Math.min(1, Math.max(0, totalCount / maxLimit));
                  // Ensure non-zero cache counts render a visible radial arc while scaling up to 2π at 500 entries
                  const visualProgressRatio =
                    totalCount === 0 ? 0 : Math.min(1, Math.max(0.12, rawRatio));
                  const fullCircle = 2 * Math.PI;
                  const totalSweepAngle = visualProgressRatio * fullCircle;

                  const trackArcGen = d3
                    .arc<d3.DefaultArcObject>()
                    .innerRadius(33)
                    .outerRadius(43)
                    .startAngle(0)
                    .endAngle(fullCircle);

                  const segmentArcGen = d3
                    .arc<d3.DefaultArcObject>()
                    .innerRadius(33)
                    .outerRadius(43)
                    .cornerRadius(3);

                  const bucketDefs = [
                    {
                      id: 'fresh',
                      label: 'Fresh (< 6h)',
                      count: freshCount,
                      color: '#10B981', // Emerald
                    },
                    {
                      id: 'warm',
                      label: 'Warm (6–24h)',
                      count: warmCount,
                      color: '#38BDF8', // Sky Cyan
                    },
                    {
                      id: 'aging',
                      label: 'Aging (> 24h / Legacy)',
                      count: agingCount,
                      color: '#F59E0B', // Amber
                    },
                    {
                      id: 'expired',
                      label: 'Expired (> TTL)',
                      count: expiredCount,
                      color: '#F43F5E', // Rose
                    },
                  ];

                  const bucketSum = Math.max(
                    1,
                    bucketDefs.reduce((acc, b) => acc + b.count, 0)
                  );
                  let cursorAngle = 0;
                  const d3Segments =
                    totalCount > 0
                      ? bucketDefs
                          .filter((b) => b.count > 0)
                          .map((b) => {
                            const sweep = (b.count / bucketSum) * totalSweepAngle;
                            const startAngle = cursorAngle;
                            const endAngle = cursorAngle + sweep;
                            cursorAngle = endAngle;
                            const pathData =
                              segmentArcGen({
                                innerRadius: 33,
                                outerRadius: 43,
                                startAngle,
                                endAngle,
                              }) || '';
                            return {
                              ...b,
                              startAngle,
                              endAngle,
                              pathData,
                            };
                          })
                      : [];

                  const dominantAgeColor =
                    totalCount === 0
                      ? '#6E6A63'
                      : expiredCount > totalCount * 0.5
                        ? '#F43F5E'
                        : agingCount >= freshCount + warmCount || avgAgeHours >= 24
                          ? '#F59E0B'
                          : warmCount > freshCount || avgAgeHours >= 6
                            ? '#38BDF8'
                            : '#10B981';

                  const trackPathData =
                    trackArcGen({
                      innerRadius: 33,
                      outerRadius: 43,
                      startAngle: 0,
                      endAngle: fullCircle,
                    }) || '';

                  return (
                    <div
                      data-testid="cache-memory-disk-status-card"
                      className="p-3 rounded-md bg-[#1A1917] border border-[#312F2B] space-y-2.5 text-[11px] font-mono"
                    >
                      <div className="flex items-center justify-between text-[#ECEAE4] border-b border-[#2A2824] pb-1.5">
                        <span className="font-semibold uppercase tracking-wider text-[10px] text-[#A6A29A]">
                          Memory / Disk Status &amp; Entry Age Gauge
                        </span>
                        <span
                          data-testid="cache-storage-mode-label"
                          className="px-1.5 py-0.5 rounded bg-[#141311] border border-[#312F2B] text-[10px] text-emerald-400"
                        >
                          {cacheStatus?.storageMode === 'electron_userdata'
                            ? 'Electron userData Disk'
                            : cacheStatus?.storageMode === 'render_in_memory_lru'
                              ? 'Render In-Memory LRU'
                              : 'Local Disk + Memory'}
                        </span>
                      </div>

                      {/* D3.js Radial Progress Chart + Age-Color-Coded Breakdown */}
                      <div className="flex flex-col sm:flex-row items-center gap-3.5 py-1.5 border-b border-[#2A2824]">
                        <div className="relative shrink-0 flex items-center justify-center">
                          <svg
                            data-testid="cache-memory-d3-radial-chart"
                            role="img"
                            aria-label={`Cache memory usage radial progress chart: ${totalCount} of ${maxLimit} entries`}
                            width={104}
                            height={104}
                            viewBox="0 0 104 104"
                            className="overflow-visible"
                          >
                            <g transform="translate(52, 52)">
                              {/* D3 Background 500-Entry Capacity Track */}
                              <path
                                data-testid="cache-radial-track-path"
                                d={trackPathData}
                                fill="#262420"
                              />
                              {/* D3 Age-Color-Coded Radial Progress Arcs */}
                              {d3Segments.map((seg) => (
                                <path
                                  key={seg.id}
                                  data-testid={`cache-radial-segment-${seg.id}`}
                                  d={seg.pathData}
                                  fill={seg.color}
                                >
                                  <title>{`${seg.label}: ${seg.count} entries`}</title>
                                </path>
                              ))}
                              {/* Center Telemetry Readout */}
                              <text
                                x={0}
                                y={-4}
                                textAnchor="middle"
                                fill={dominantAgeColor}
                                className="text-[12px] font-bold font-mono"
                              >
                                {totalCount}/{maxLimit}
                              </text>
                              <text
                                x={0}
                                y={11}
                                textAnchor="middle"
                                fill="#A6A29A"
                                className="text-[9px] font-mono"
                              >
                                {((rawRatio * 100) < 1 && totalCount > 0
                                  ? (rawRatio * 100).toFixed(1)
                                  : Math.round(rawRatio * 100))}% cap
                              </text>
                            </g>
                          </svg>
                        </div>

                        <div className="flex-1 w-full space-y-1.5">
                          <div className="flex items-center justify-between text-[10px] text-[#A6A29A]">
                            <span>500-Entry LRU Limit (By Age):</span>
                            <span
                              data-testid="cache-radial-age-summary"
                              style={{ color: dominantAgeColor }}
                              className="font-semibold"
                            >
                              {totalCount === 0
                                ? 'Empty'
                                : avgAgeHours < 6
                                  ? 'Fresh (< 6h)'
                                  : avgAgeHours < 24
                                    ? 'Warm (6–24h)'
                                    : 'Aging (> 24h / Legacy)'}
                            </span>
                          </div>
                          <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                            {bucketDefs.map((b) => (
                              <div
                                key={b.id}
                                data-testid={`cache-age-bucket-${b.id}`}
                                className="flex items-center justify-between px-2 py-1 rounded bg-[#141311] border border-[#2A2824]"
                              >
                                <span className="inline-flex items-center gap-1.5 text-[#A6A29A] truncate">
                                  <span
                                    className="w-2 h-2 rounded-full shrink-0"
                                    style={{ backgroundColor: b.color }}
                                  />
                                  <span className="truncate">{b.label}</span>
                                </span>
                                <span className="font-semibold text-[#ECEAE4] ml-1">
                                  {b.count}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-[#A6A29A]">
                        <span>Memory Footprint / Capacity:</span>
                        <span data-testid="cache-memory-usage-value" className="text-[#ECEAE4]">
                          {((cacheStatus?.memoryUsageBytesEstimate ?? 0) / 1024).toFixed(1)} KB ·{' '}
                          {cacheStatus?.totalEntries ?? 0}/{cacheStatus?.maxEntries ?? 500} slots
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[#A6A29A]">
                        <span>Runtime Disk Store:</span>
                        <span
                          data-testid="cache-runtime-disk-path"
                          className="text-[#ECEAE4] truncate max-w-[240px]"
                          title={cacheStatus?.runtimeCachePath || 'In-Memory LRU (ephemeral filesystem)'}
                        >
                          {cacheStatus?.runtimeCachePath || 'In-Memory LRU (ephemeral)'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[#A6A29A]">
                        <span>Git Seed Bundle:</span>
                        <span
                          data-testid="cache-seed-disk-path"
                          className="text-[#ECEAE4] truncate max-w-[240px]"
                          title={cacheStatus?.seedCachePath || 'data/seed-cache.json'}
                        >
                          {cacheStatus?.seedCachePath || 'data/seed-cache.json'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[#A6A29A]">
                        <span>Legacy Builds Detected:</span>
                        <span data-testid="cache-legacy-versions-found" className="text-amber-300">
                          {cacheStatus?.legacyVersionsFound && cacheStatus.legacyVersionsFound.length > 0
                            ? cacheStatus.legacyVersionsFound.map((v) => `v${v}`).join(', ')
                            : 'None'}
                        </span>
                      </div>
                    </div>
                  );
                })()}

                {/* Export Cache / Import Cache / Purge Legacy Entries Controls */}
                <div className="p-3 rounded-md bg-[#1A1917] border border-[#312F2B] space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1 p-0.5 rounded bg-[#141311] border border-[#312F2B] text-[11px] font-mono">
                      <button
                        type="button"
                        data-testid="cache-import-mode-merge-btn"
                        onClick={() => setCacheImportMode('merge')}
                        className={`px-2 py-0.5 rounded-xs transition-colors cursor-pointer ${
                          cacheImportMode === 'merge'
                            ? 'bg-[#D97757] text-[#141311] font-semibold'
                            : 'text-[#A6A29A] hover:text-[#ECEAE4]'
                        }`}
                      >
                        Mode: Merge
                      </button>
                      <button
                        type="button"
                        data-testid="cache-import-mode-replace-btn"
                        onClick={() => setCacheImportMode('replace')}
                        className={`px-2 py-0.5 rounded-xs transition-colors cursor-pointer ${
                          cacheImportMode === 'replace'
                            ? 'bg-[#D97757] text-[#141311] font-semibold'
                            : 'text-[#A6A29A] hover:text-[#ECEAE4]'
                        }`}
                      >
                        Mode: Replace
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => void refreshCacheStatus()}
                      data-testid="cache-refresh-status-btn"
                      title="Refresh cache telemetry"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#141311] hover:bg-[#2C2A26] border border-[#312F2B] text-[11px] font-mono text-[#A6A29A] hover:text-[#ECEAE4] transition-colors cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Sync Status</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => void handleExportCacheBundle()}
                      data-testid="cache-export-json-btn"
                      className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded bg-[#22211E] hover:bg-[#2C2A26] border border-[#D4A853]/40 text-xs font-mono font-medium text-[#D4A853] transition-colors cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 shrink-0" />
                      <span>Export Cache</span>
                    </button>

                    <button
                      type="button"
                      disabled={isCacheBusy}
                      onClick={() => cacheFileInputRef.current?.click()}
                      data-testid="cache-import-json-btn"
                      className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded bg-[#22211E] hover:bg-[#2C2A26] border border-[#312F2B] text-xs font-mono font-medium text-[#ECEAE4] transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Upload className="w-3.5 h-3.5 text-[#D97757] shrink-0" />
                      <span>Import Cache</span>
                    </button>

                    <button
                      type="button"
                      disabled={isCacheBusy}
                      onClick={() => void handlePurgeLegacyCacheEntries()}
                      data-testid="cache-purge-legacy-btn"
                      className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded bg-[#22211E] hover:bg-amber-950/40 border border-amber-500/40 text-xs font-mono font-medium text-amber-300 transition-colors cursor-pointer disabled:opacity-40"
                    >
                      <Trash2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Purge Legacy Entries</span>
                    </button>
                  </div>

                  <div className="pt-1 border-t border-[#2A2824] flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="cache-import-file-input"
                      className="text-[11px] font-mono text-[#A6A29A]"
                    >
                      Import Cache JSON Bundle ({cacheImportMode.toUpperCase()}):
                    </label>
                    <input
                      id="cache-import-file-input"
                      ref={cacheFileInputRef}
                      type="file"
                      accept="application/json,.json"
                      aria-label="Import Cache"
                      onChange={handleImportCacheFileSelected}
                      data-testid="cache-import-file-input"
                      className="text-[11px] font-mono text-[#A6A29A] file:mr-2 file:py-1 file:px-2.5 file:rounded file:border file:border-[#312F2B] file:bg-[#141311] file:text-[11px] file:font-mono file:text-[#ECEAE4] hover:file:bg-[#2C2A26] file:cursor-pointer"
                    />
                  </div>

                  {cacheActionNotice && (
                    <div
                      data-testid="cache-action-notice"
                      className={`px-2.5 py-1.5 rounded text-[11px] font-mono border ${
                        cacheActionNotice.ok
                          ? 'bg-emerald-950/30 border-emerald-500/40 text-emerald-300'
                          : 'bg-rose-950/30 border-rose-500/40 text-rose-300'
                      }`}
                    >
                      {cacheActionNotice.message}
                    </div>
                  )}
                </div>
              </div>
              )}

              {activeTab === 'general' && (
              /* Collapsed-by-default Advanced / Developer Engine Overrides Accordion */
              <div
                data-testid="settings-advanced-engine-overrides-accordion"
                className="pt-5 border-t border-[#312F2B] space-y-3"
              >
                <button
                  type="button"
                  data-testid="settings-advanced-overrides-toggle-btn"
                  aria-expanded={showAdvancedOverrides}
                  onClick={() => setShowAdvancedOverrides((prev) => !prev)}
                  className="w-full p-3.5 rounded-md bg-[#1A1917] hover:bg-[#22211E] border border-[#312F2B] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <KeyRound className="w-3.5 h-3.5 text-[#D97757]" />
                      <span className="text-xs font-semibold text-[#ECEAE4]">
                        Advanced / Developer Engine Overrides
                      </span>
                      <span className="px-1.5 py-0.2 rounded bg-[#141311] border border-[#312F2B] text-[10px] font-mono text-[#A6A29A]">
                        Optional
                      </span>
                    </div>
                    <p className="text-[11px] text-[#A6A29A]">
                      FrameTrace Engine works out-of-the-box with zero configuration. Expand to configure custom API keys or backend URLs.
                    </p>
                  </div>
                  {showAdvancedOverrides ? (
                    <ChevronUp className="w-4 h-4 text-[#A6A29A] shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-[#A6A29A] shrink-0" />
                  )}
                </button>

                {showAdvancedOverrides && (
                  <form
                    onSubmit={handleSave}
                    data-testid="settings-advanced-overrides-panel"
                    className="space-y-4 pt-1"
                  >
                    {/* Provider Routing Override */}
                    <div
                      data-testid="settings-search-provider-box"
                      className="p-3.5 rounded-md bg-[#1A1917] border border-[#312F2B] space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#ECEAE4]">
                          Provider Routing Mode Override
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-[#141311] border border-[#312F2B] text-[10px] font-mono text-[#D97757]">
                          {searchProvider.toUpperCase()}
                        </span>
                      </div>

                      <div
                        role="radiogroup"
                        aria-label="Search Provider"
                        data-testid="settings-search-provider-selector"
                        className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 bg-[#141311] border border-[#312F2B] rounded-md"
                      >
                        {(
                          [
                            { value: 'auto', label: 'Auto (Default)' },
                            { value: 'searxng', label: 'SearXNG' },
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
                    </div>

                    {/* Optional API Keys & Instance URLs */}
                    <div className="grid grid-cols-1 gap-3.5 p-3.5 rounded-md bg-[#1A1917] border border-[#312F2B]">
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label
                            htmlFor="searxng-url-input"
                            className="block text-xs font-semibold text-[#ECEAE4]"
                          >
                            SEARXNG_URL (Custom Instance Override)
                          </label>
                          <span className="text-[10px] font-mono text-emerald-400">
                            {hasServerSearxngUrl ? 'Server Active' : 'Optional'}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <input
                            id="searxng-url-input"
                            data-testid="settings-searxng-url-input"
                            type="url"
                            value={searxngUrl}
                            onChange={(e) => {
                              setSearxngUrl(e.target.value);
                              if (searxngTestStatus) setSearxngTestStatus(null);
                            }}
                            placeholder="https://..."
                            className="flex-1 min-w-0 px-3 py-2 text-xs font-mono bg-[#141311] border border-[#312F2B] rounded-md text-[#ECEAE4] placeholder:text-[#6E6A63] focus:outline-none focus:border-[#D97757]"
                          />
                          <button
                            type="button"
                            data-testid="settings-searxng-test-btn"
                            disabled={isTestingSearxng}
                            onClick={() => void handleTestSearxngConnection()}
                            className="px-3 py-2 rounded-md text-xs font-mono font-semibold bg-[#22211E] hover:bg-[#2C2A26] border border-[#312F2B] hover:border-[#D97757]/60 text-[#ECEAE4] disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer shrink-0"
                          >
                            {isTestingSearxng ? 'Testing...' : 'Test Connection'}
                          </button>
                        </div>

                        {searxngTestStatus && (
                          <div
                            data-testid="settings-searxng-test-status"
                            className={`mt-2 px-3 py-2 rounded-md border text-[11px] font-mono flex items-start gap-2 ${
                              searxngTestStatus.ok
                                ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300'
                                : 'bg-rose-950/40 border-rose-500/40 text-rose-300'
                            }`}
                          >
                            <span
                              className={`w-2 h-2 rounded-full mt-1 shrink-0 ${
                                searxngTestStatus.ok ? 'bg-emerald-400' : 'bg-rose-400'
                              }`}
                            />
                            <span className="leading-relaxed break-all">
                              {searxngTestStatus.message}
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="pt-3 border-t border-[#2A2824]">
                        <div className="flex items-center justify-between mb-1">
                          <label
                            htmlFor="youtube-key-input"
                            className="block text-xs font-semibold text-[#ECEAE4]"
                          >
                            YOUTUBE_API_KEY (YouTube Data API v3 Override)
                          </label>
                          <span className="text-[10px] font-mono text-[#A6A29A]">Optional</span>
                        </div>
                        <input
                          id="youtube-key-input"
                          data-testid="settings-youtube-key-input"
                          type="password"
                          value={youtubeApiKey}
                          onChange={(e) => setYoutubeApiKey(e.target.value)}
                          placeholder="Optional YouTube Data API v3 key (YOUTUBE_API_KEY)..."
                          className="w-full px-3 py-2 text-xs font-mono bg-[#141311] border border-[#312F2B] rounded-md text-[#ECEAE4] placeholder:text-[#6E6A63] focus:outline-none focus:border-[#D97757]"
                        />
                      </div>

                      <div className="pt-3 border-t border-[#2A2824]">
                        <div className="flex items-center justify-between mb-1">
                          <label
                            htmlFor="serper-key-input"
                            className="block text-xs font-semibold text-[#ECEAE4]"
                          >
                            SERPER_API_KEY (Serper.dev Override)
                          </label>
                          <span className="text-[10px] font-mono text-emerald-400">
                            {hasServerSerperApiKey ? 'Server Active' : 'Optional'}
                          </span>
                        </div>
                        <input
                          id="serper-key-input"
                          data-testid="settings-serper-key-input"
                          type="password"
                          value={serperApiKey}
                          onChange={(e) => setSerperApiKey(e.target.value)}
                          placeholder={
                            hasServerSerperApiKey
                              ? 'Using server SERPER_API_KEY (override optional)...'
                              : 'Optional Serper.dev API key (SERPER_API_KEY)...'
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
                            SERPAPI_KEY (SerpApi Override)
                          </label>
                          <span className="text-[10px] font-mono text-[#D97757]">
                            {hasServerSerpApiKey ? 'Server Active' : 'Optional'}
                          </span>
                        </div>
                        <input
                          id="serpapi-key-input"
                          data-testid="settings-serpapi-key-input"
                          type="password"
                          value={draftKey}
                          onChange={(e) => setDraftKey(e.target.value)}
                          placeholder={
                            hasServerSerpApiKey
                              ? 'Using server SERPAPI_KEY (override optional)...'
                              : 'Optional SerpApi key (SERPAPI_KEY)...'
                          }
                          className="w-full px-3 py-2 text-xs font-mono bg-[#141311] border border-[#312F2B] rounded-md text-[#ECEAE4] placeholder:text-[#6E6A63] focus:outline-none focus:border-[#D97757]"
                        />
                      </div>
                    </div>

                    {/* Global Visual Index & Ephemeral Host Override */}
                    <div
                      data-testid="settings-yandex-visual-search-box"
                      className="p-3.5 rounded-md bg-[#1A1917] border border-[#312F2B] space-y-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1">
                          <span className="text-xs font-semibold text-[#ECEAE4] block">
                            Enable Secondary Global Visual Index (Yandex Images)
                          </span>
                          <p className="text-[11px] text-[#A6A29A] leading-relaxed">
                            Uploads keyframes to an auto-expiring public URL for secondary visual index matching.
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
                          {enableYandex ? 'Enabled' : 'Disabled'}
                        </button>
                      </div>

                      <div className="pt-2.5 border-t border-[#2A2824] space-y-1.5">
                        <label
                          htmlFor="imgbb-key-input"
                          className="block text-[11px] font-mono text-[#ECEAE4]"
                        >
                          Optional IMGBB_API_KEY (10-Min Auto-Expiring Image Host Override)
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
                              : 'Optional — leave blank to use default 1h auto-expiring host'
                          }
                          className="w-full px-2.5 py-1.5 text-xs font-mono bg-[#141311] border border-[#312F2B] rounded text-[#ECEAE4] placeholder:text-[#6E6A63] focus:outline-none focus:border-[#D97757]"
                        />
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        data-testid="settings-save-keys-btn"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#141311] bg-[#D97757] hover:bg-[#E28769] rounded-md transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        {savedNotice ? 'Saved Overrides' : 'Save Developer Overrides'}
                      </button>

                      {(draftKey || serperApiKey || searxngUrl || youtubeApiKey) && (
                        <button
                          type="button"
                          onClick={handleClear}
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#ECEAE4] hover:text-rose-300 bg-[#1A1917] hover:bg-[#2C2A26] border border-[#312F2B] rounded-md transition-colors whitespace-nowrap cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Clear Overrides
                        </button>
                      )}
                    </div>
                  </form>
                )}
              </div>
              )}
            </div>
          )}

          {/* DevTools Section (Only revealed when isDevUnlocked is true and not viewing dedicated Cache tab) */}
          {isDevUnlocked && activeTab !== 'cache' && (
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
          )}
        </div>

        <div className="pt-4 mt-6 border-t border-[#312F2B] space-y-3">
          {/* Executive Code Dossier Export Section (Password Protected) */}
          <div
            data-testid="settings-executive-dossier-section"
            className="p-3.5 rounded-md bg-[#13161A] border border-[#312F2B] space-y-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {isDossierUnlocked ? (
                  <Unlock className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                ) : (
                  <Lock className="w-3.5 h-3.5 text-[#D4A853] shrink-0" />
                )}
                <span className="text-xs font-semibold text-[#ECEAE4] font-mono">
                  Executive Code Dossier
                </span>
                <span
                  data-testid="settings-dossier-line-badge"
                  className="px-1.5 py-0.5 rounded bg-[#0B0C0E] border border-[#D97757]/40 text-[10px] font-mono text-[#D4A853]"
                >
                  {dossierMeta
                    ? `${dossierMeta.lineCount} lines · ${(dossierMeta.sizeBytes / 1024).toFixed(1)} KB`
                    : `${systemCoreSummary.totalLines.toLocaleString()} codebase lines`}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {isDossierUnlocked ? (
                  <>
                    <div
                      role="group"
                      aria-label="Dossier detail mode"
                      data-testid="settings-dossier-detail-toggle"
                      className="inline-flex items-center rounded bg-[#0B0C0E] border border-[#312F2B] p-0.5 text-[10px] font-mono"
                    >
                      <button
                        type="button"
                        data-testid="settings-dossier-mode-full"
                        onClick={() => setDossierDetailMode('full')}
                        className={`px-2 py-0.5 rounded transition-colors cursor-pointer ${
                          dossierDetailMode === 'full'
                            ? 'bg-[#D97757]/25 text-[#D97757] font-semibold border border-[#D97757]/50'
                            : 'text-[#A6A29A] hover:text-[#ECEAE4]'
                        }`}
                      >
                        Full
                      </button>
                      <button
                        type="button"
                        data-testid="settings-dossier-mode-compact"
                        onClick={() => setDossierDetailMode('compact')}
                        className={`px-2 py-0.5 rounded transition-colors cursor-pointer ${
                          dossierDetailMode === 'compact'
                            ? 'bg-[#D4A853]/20 text-[#D4A853] font-semibold border border-[#D4A853]/50'
                            : 'text-[#A6A29A] hover:text-[#ECEAE4]'
                        }`}
                      >
                        Summary
                      </button>
                    </div>
                    <span className="text-[10px] font-mono text-emerald-400">Key-Safe</span>
                    <button
                      type="button"
                      data-testid="settings-dossier-lock-btn"
                      onClick={handleLockExecutiveDossier}
                      className="px-2 py-0.5 rounded bg-[#0B0C0E] hover:bg-[#1A1917] border border-[#312F2B] text-[10px] font-mono text-[#A6A29A] hover:text-[#ECEAE4] transition-colors cursor-pointer"
                    >
                      Lock
                    </button>
                  </>
                ) : (
                  <span
                    data-testid="settings-dossier-locked-badge"
                    className="px-1.5 py-0.5 rounded bg-amber-500/10 border border-amber-500/35 text-[10px] font-mono font-semibold text-amber-300"
                  >
                    Password Protected
                  </span>
                )}
              </div>
            </div>

            <p className="text-[11px] text-[#A6A29A] leading-relaxed">
              Exports a live, key-safe architecture &amp; pipeline snapshot (module &amp; export map, Express routes, Electron IPC, tab matrix, search/classifier pipeline &amp; boolean env flags) scanned directly from disk.
            </p>

            {!isDossierUnlocked ? (
              <div
                data-testid="settings-dossier-password-gate"
                className="pt-1 space-y-2"
              >
                <label
                  htmlFor="executive-code-dossier-password-input"
                  className="block text-[11px] font-mono text-[#ECEAE4]"
                >
                  Enter password to unlock Executive Code Dossier:
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    id="executive-code-dossier-password-input"
                    data-testid="settings-dossier-password-input"
                    type="password"
                    value={dossierPasswordInput}
                    onChange={(e) => {
                      setDossierPasswordInput(e.target.value);
                      if (dossierPasswordError) setDossierPasswordError(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleUnlockExecutiveDossier();
                      } else if (e.key === 'Escape') {
                        setDossierPasswordInput('');
                        setDossierPasswordError(null);
                      }
                    }}
                    placeholder="Enter password..."
                    className="flex-1 min-w-[160px] px-2.5 py-1.5 rounded bg-[#0B0C0E] border border-[#312F2B] focus:border-[#D97757] focus:outline-none text-xs font-mono text-[#ECEAE4] placeholder:text-[#6E6A63]"
                  />
                  <button
                    type="button"
                    data-testid="settings-dossier-unlock-btn"
                    onClick={() => handleUnlockExecutiveDossier()}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded bg-[#D97757] hover:bg-[#E28769] text-[#141311] text-xs font-mono font-semibold transition-colors cursor-pointer"
                  >
                    <Unlock className="w-3.5 h-3.5 shrink-0" />
                    <span>Unlock Dossier</span>
                  </button>
                </div>
                {dossierPasswordError && (
                  <p
                    data-testid="settings-dossier-password-error"
                    className="text-[11px] font-mono text-rose-400"
                  >
                    {dossierPasswordError}
                  </p>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2 pt-0.5">
                <button
                  type="button"
                  disabled={isDossierLoading}
                  onClick={() => void handleCopyExecutiveDossier()}
                  data-testid="settings-copy-dossier-btn"
                  className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded text-xs font-mono font-semibold border transition-colors cursor-pointer disabled:opacity-50 ${
                    dossierCopied
                      ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-300'
                      : 'bg-[#0B0C0E] hover:bg-[#1A1917] border-[#D97757]/60 text-[#D97757] hover:text-[#E28769]'
                  }`}
                >
                  {dossierCopied ? (
                    <>
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        Copied!
                        {dossierMeta
                          ? ` (${dossierMeta.lineCount}L · ${(dossierMeta.sizeBytes / 1024).toFixed(1)}KB)`
                          : ''}
                      </span>
                    </>
                  ) : (
                    <span>Copy Dossier ({dossierDetailMode === 'full' ? 'Full' : 'Summary'})</span>
                  )}
                </button>

                <button
                  type="button"
                  disabled={isDossierLoading}
                  onClick={() => void handleDownloadExecutiveDossier()}
                  data-testid="settings-download-dossier-btn"
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded bg-[#0B0C0E] hover:bg-[#1A1917] border border-[#D4A853]/45 text-xs font-mono font-semibold text-[#D4A853] hover:text-[#E5C97A] transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" />
                  <span>Download .md</span>
                </button>
              </div>
            )}

            {dossierError && (
              <div
                data-testid="settings-dossier-error"
                className="px-2.5 py-1.5 rounded bg-rose-950/35 border border-rose-500/40 text-[11px] font-mono text-rose-300"
              >
                {dossierError}
              </div>
            )}
          </div>

          <p
            data-testid="settings-system-core-telemetry-footer"
            className="text-[11px] font-mono text-[#7E7A72] text-center select-none pointer-events-none"
          >
            FrameTrace Engine v{cacheStatus?.currentBuildVersion || clientBuildVersion} — System Core:{' '}
            {systemCoreSummary.totalLines.toLocaleString()} Lines,{' '}
            {systemCoreSummary.totalModules.toLocaleString()} Modules.
          </p>
          <div className="flex justify-end">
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
    </div>
  );
};
