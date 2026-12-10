/**
 * src/components/SearchWebReaderModal.tsx
 * In-App Web Reader Modal for FrameTrace Pro (dark obsidian + gold theme).
 * Fetches extracted article content via GET /api/reader-view?url=...
 */
import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  ArrowLeft,
  ArrowRight,
  ExternalLink,
  Loader2,
  BookOpen,
  AlertCircle,
  RotateCw,
} from 'lucide-react';

export interface WebReaderItem {
  title: string;
  url: string;
  snippet?: string;
  thumbnail?: string;
  publishedDate?: string;
  displayDomain?: string;
  engine?: string;
}

export interface SearchWebReaderModalProps {
  items: WebReaderItem[];
  currentIndex: number;
  onChangeIndex: (idx: number) => void;
  onClose: () => void;
}

interface ReaderData {
  url: string;
  domain: string;
  title: string;
  heroImage?: string;
  byline?: string;
  publishedDate?: string;
  paragraphs: string[];
}

interface ElectronWebviewElement extends HTMLElement {
  src?: string;
  goBack?: () => void;
  goForward?: () => void;
  reload?: () => void;
  canGoBack?: () => boolean;
  canGoForward?: () => boolean;
  getURL?: () => string;
}

function detectElectronDesktop(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as Window & {
    frametraceDesktop?: { isDesktop?: boolean };
  };
  return Boolean(win.frametraceDesktop?.isDesktop);
}

function formatReaderDate(raw?: string): string {
  if (!raw) return '';
  try {
    const d = new Date(raw);
    if (isNaN(d.getTime())) return raw;
    return d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return raw;
  }
}

export const SearchWebReaderModal: React.FC<SearchWebReaderModalProps> = ({
  items,
  currentIndex,
  onChangeIndex,
  onClose,
}) => {
  const item = items[currentIndex];
  const isElectronDesktop = detectElectronDesktop();
  const [viewMode, setViewMode] = useState<'live' | 'reader'>(() =>
    isElectronDesktop ? 'live' : 'reader'
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<ReaderData | null>(null);
  const [heroHidden, setHeroHidden] = useState(false);

  const webviewRef = useRef<ElectronWebviewElement | null>(null);
  const [webviewUrl, setWebviewUrl] = useState<string>(item?.url || '');
  const [canWebviewBack, setCanWebviewBack] = useState(false);
  const [canWebviewForward, setCanWebviewForward] = useState(false);

  const canPrev = currentIndex > 0;
  const canNext = currentIndex < items.length - 1;

  useEffect(() => {
    setWebviewUrl(item?.url || '');
    setCanWebviewBack(false);
    setCanWebviewForward(false);
  }, [item?.url]);

  // Attach Electron <webview> navigation state listeners when in Live Website mode
  useEffect(() => {
    if (!isElectronDesktop || viewMode !== 'live') return;
    const el = webviewRef.current;
    if (!el) return;

    const syncWebviewState = () => {
      try {
        if (typeof el.getURL === 'function') {
          const currentUrl = el.getURL();
          if (currentUrl) setWebviewUrl(currentUrl);
        }
        if (typeof el.canGoBack === 'function') {
          setCanWebviewBack(Boolean(el.canGoBack()));
        }
        if (typeof el.canGoForward === 'function') {
          setCanWebviewForward(Boolean(el.canGoForward()));
        }
      } catch {
        // Ignore if webview guest is not yet ready
      }
    };

    el.addEventListener('did-navigate', syncWebviewState);
    el.addEventListener('did-navigate-in-page', syncWebviewState);
    el.addEventListener('did-stop-loading', syncWebviewState);
    el.addEventListener('dom-ready', syncWebviewState);

    return () => {
      el.removeEventListener('did-navigate', syncWebviewState);
      el.removeEventListener('did-navigate-in-page', syncWebviewState);
      el.removeEventListener('did-stop-loading', syncWebviewState);
      el.removeEventListener('dom-ready', syncWebviewState);
    };
  }, [isElectronDesktop, viewMode, item?.url]);

  // Keyboard navigation: Escape, ArrowLeft, ArrowRight
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowLeft' && canPrev) {
        e.preventDefault();
        onChangeIndex(currentIndex - 1);
      } else if (e.key === 'ArrowRight' && canNext) {
        e.preventDefault();
        onChangeIndex(currentIndex + 1);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, onChangeIndex, currentIndex, canPrev, canNext]);

  // Fetch reader view content when item URL changes
  useEffect(() => {
    if (!item?.url) return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setData(null);
    setHeroHidden(false);

    fetch(`/api/reader-view?url=${encodeURIComponent(item.url)}`, {
      signal: controller.signal,
    })
      .then(async (resp) => {
        if (!resp.ok) {
          const body = await resp.json().catch(() => ({}));
          throw new Error(body.error || `HTTP ${resp.status}`);
        }
        return resp.json() as Promise<ReaderData>;
      })
      .then((json) => {
        setData(json);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.name === 'AbortError') return;
        setError(err instanceof Error ? err.message : 'Unable to load article');
        setLoading(false);
      });

    return () => controller.abort();
  }, [item?.url]);

  if (!item) return null;

  const domain = data?.domain || item.displayDomain || (() => {
    try {
      return new URL(item.url).hostname.replace(/^www\./, '');
    } catch {
      return '';
    }
  })();

  const faviconUrl = domain
    ? `https://www.google.com/s2/favicons?sz=32&domain=${encodeURIComponent(domain)}`
    : '';

  const displayTitle = data?.title || item.title;
  const displayDate = formatReaderDate(data?.publishedDate || item.publishedDate);
  const heroImage = !heroHidden ? data?.heroImage : undefined;

  const handleWebviewBack = () => {
    try {
      webviewRef.current?.goBack?.();
    } catch {
      // ignore
    }
  };

  const handleWebviewForward = () => {
    try {
      webviewRef.current?.goForward?.();
    } catch {
      // ignore
    }
  };

  const handleWebviewReload = () => {
    try {
      webviewRef.current?.reload?.();
    } catch {
      // ignore
    }
  };

  const isLiveMode = isElectronDesktop && viewMode === 'live';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={displayTitle}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className={`relative flex flex-col w-full ${
          isLiveMode ? 'max-w-6xl h-[90vh]' : 'max-w-3xl max-h-[90vh]'
        } bg-[#0B0C0E] border border-[#2A2824] rounded-xl shadow-2xl overflow-hidden`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-[#121316] border-b border-[#2A2824] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            {faviconUrl ? (
              <img
                src={faviconUrl}
                alt=""
                width={16}
                height={16}
                referrerPolicy="no-referrer"
                className="w-4 h-4 rounded-sm shrink-0"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).style.display = 'none';
                }}
              />
            ) : (
              <BookOpen className="w-4 h-4 text-[#D4A853] shrink-0" />
            )}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-[11px] font-mono text-[#D4A853]">
                <span className="truncate">{domain || 'Web Reader'}</span>
                <span className="text-[#4A4845]">·</span>
                <span className="text-[#6B6965] shrink-0">
                  {currentIndex + 1}/{items.length}
                </span>
              </div>
              <p className="text-xs font-medium text-[#ECEAE4] truncate">
                {displayTitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {isElectronDesktop && (
              <div
                className="inline-flex items-center rounded-md bg-[#0B0C0E] border border-[#2A2824] p-0.5 mr-1"
                role="tablist"
                aria-label="Browser view mode"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === 'live'}
                  onClick={() => setViewMode('live')}
                  className={`px-2.5 py-1 text-xs font-mono rounded transition-colors ${
                    viewMode === 'live'
                      ? 'bg-[#D4A853]/20 text-[#D4A853] border border-[#D4A853]/40'
                      : 'text-[#A6A29A] hover:text-[#ECEAE4]'
                  }`}
                >
                  🌐 Live Website
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === 'reader'}
                  onClick={() => setViewMode('reader')}
                  className={`px-2.5 py-1 text-xs font-mono rounded transition-colors ${
                    viewMode === 'reader'
                      ? 'bg-[#D4A853]/20 text-[#D4A853] border border-[#D4A853]/40'
                      : 'text-[#A6A29A] hover:text-[#ECEAE4]'
                  }`}
                >
                  📖 Reader View
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => canPrev && onChangeIndex(currentIndex - 1)}
              disabled={!canPrev}
              title="Previous (←)"
              className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-mono rounded bg-[#1A1B1E] hover:bg-[#25262B] text-[#A6A29A] hover:text-[#ECEAE4] border border-[#2A2824] disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Prev</span>
            </button>
            <button
              type="button"
              onClick={() => canNext && onChangeIndex(currentIndex + 1)}
              disabled={!canNext}
              title="Next (→)"
              className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-mono rounded bg-[#1A1B1E] hover:bg-[#25262B] text-[#A6A29A] hover:text-[#ECEAE4] border border-[#2A2824] disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            >
              <span className="hidden sm:inline">Next</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <a
              href={item.url}
              target="frametrace_browser_window"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-mono rounded bg-[#D4A853]/15 hover:bg-[#D4A853]/25 text-[#D4A853] border border-[#D4A853]/35 transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Open Original ↗</span>
            </a>
            <button
              type="button"
              onClick={onClose}
              title="Close (Esc)"
              aria-label="Close reader"
              className="p-1.5 rounded text-[#A6A29A] hover:text-[#ECEAE4] hover:bg-[#1A1B1E] transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        {isLiveMode ? (
          <div className="flex flex-col flex-1 min-h-0 bg-[#0B0C0E]">
            {/* Compact Live Browser Navigation Bar */}
            <div className="flex items-center gap-2 px-3 py-2 bg-[#16171B] border-b border-[#2A2824] shrink-0">
              <button
                type="button"
                onClick={handleWebviewBack}
                disabled={!canWebviewBack}
                title="Back"
                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-mono rounded bg-[#1E2025] hover:bg-[#282A30] text-[#ECEAE4] border border-[#2A2824] disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
              >
                Back ←
              </button>
              <button
                type="button"
                onClick={handleWebviewForward}
                disabled={!canWebviewForward}
                title="Forward"
                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-mono rounded bg-[#1E2025] hover:bg-[#282A30] text-[#ECEAE4] border border-[#2A2824] disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
              >
                Forward →
              </button>
              <button
                type="button"
                onClick={handleWebviewReload}
                title="Reload"
                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-mono rounded bg-[#1E2025] hover:bg-[#282A30] text-[#ECEAE4] border border-[#2A2824] transition-colors"
              >
                <RotateCw className="w-3 h-3" />
                <span>Reload ↻</span>
              </button>
              <div className="flex-1 min-w-0 px-2.5 py-1 rounded bg-[#0B0C0E] border border-[#2A2824] text-[11px] font-mono text-[#A6A29A] truncate">
                {webviewUrl || item.url}
              </div>
            </div>

            {/* Electron Native <webview> */}
            <div className="flex-1 min-h-0 w-full bg-white">
              {React.createElement('webview', {
                ref: webviewRef,
                src: item.url,
                className: 'w-full h-full border-0',
                style: { width: '100%', height: '100%' },
              })}
            </div>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto px-3.5 sm:px-8 py-4 sm:py-6">
            {loading && (
              <div className="flex flex-col items-center justify-center py-20 gap-3 text-[#A6A29A]">
                <Loader2 className="w-6 h-6 animate-spin text-[#D4A853]" />
                <p className="text-xs font-mono text-[#6B6965]">
                  Extracting readable article…
                </p>
              </div>
            )}

            {!loading && (
              <article className="max-w-2xl mx-auto">
                {heroImage && (
                  <div className="mb-6 rounded-lg overflow-hidden border border-[#2A2824] bg-[#121316]">
                    <img
                      src={heroImage}
                      alt={displayTitle}
                      referrerPolicy="no-referrer"
                      className="w-full max-h-80 object-cover"
                      onError={() => setHeroHidden(true)}
                    />
                  </div>
                )}

                <h2 className="text-xl sm:text-2xl font-bold text-[#ECEAE4] leading-snug tracking-tight">
                  {displayTitle}
                </h2>

                {(data?.byline || displayDate) && (
                  <div className="flex flex-wrap items-center gap-2 mt-2.5 text-xs font-mono text-[#8A867E]">
                    {data?.byline && (
                      <span className="text-[#D4A853]">{data.byline}</span>
                    )}
                    {data?.byline && displayDate && <span>·</span>}
                    {displayDate && <span>{displayDate}</span>}
                  </div>
                )}

                <div className="mt-6 space-y-4 text-[15px] leading-relaxed text-[#D0CEC8]">
                  {data && data.paragraphs.length > 0 ? (
                    data.paragraphs.map((p, idx) => (
                      <p key={idx}>{p}</p>
                    ))
                  ) : (
                    <div className="p-4 rounded-lg bg-[#121316] border border-[#2A2824] space-y-3">
                      <div className="flex items-center gap-2 text-xs font-mono text-[#D4A853]">
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        <span>
                          {error
                            ? `Reader view unavailable (${error})`
                            : 'No readable article body could be extracted from this page.'}
                        </span>
                      </div>
                      {item.snippet && (
                        <p className="text-sm text-[#A6A29A] leading-relaxed">
                          {item.snippet}
                        </p>
                      )}
                      <a
                        href={item.url}
                        target="frametrace_browser_window"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono rounded bg-[#D4A853]/15 hover:bg-[#D4A853]/25 text-[#D4A853] border border-[#D4A853]/35 transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Open Original Page ↗
                      </a>
                    </div>
                  )}
                </div>
              </article>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
