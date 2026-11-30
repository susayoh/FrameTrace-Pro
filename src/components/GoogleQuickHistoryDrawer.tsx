/**
 * src/components/GoogleQuickHistoryDrawer.tsx
 * Persistent Search & Viewed History Drawer for Google Quick Tab.
 * Stores up to 50 searches and 50 viewed items in localStorage.
 */
import React, { useEffect, useState } from 'react';
import {
  X,
  History,
  Search,
  Trash2,
  Video,
  BookOpen,
  Image as ImageIcon,
  Clock,
} from 'lucide-react';

export const GOOGLE_QUICK_HISTORY_STORAGE_KEY = 'frametrace_google_quick_history_v2';
const MAX_HISTORY_ITEMS = 50;

export type QuickHistoryTab = 'all' | 'images' | 'videos' | 'news';

export interface QuickHistorySearchEntry {
  id: string;
  query: string;
  tab: QuickHistoryTab;
  timestamp: number;
  resultCount: number;
}

export interface QuickHistoryViewedEntry {
  id: string;
  title: string;
  url: string;
  domain: string;
  type: 'video' | 'article' | 'image';
  thumbnail?: string;
  timestamp: number;
}

export interface GoogleQuickHistoryStore {
  searches: QuickHistorySearchEntry[];
  viewedItems: QuickHistoryViewedEntry[];
}

export function loadGoogleQuickHistory(): GoogleQuickHistoryStore {
  try {
    const raw = localStorage.getItem(GOOGLE_QUICK_HISTORY_STORAGE_KEY);
    if (!raw) return { searches: [], viewedItems: [] };
    const parsed = JSON.parse(raw) as Partial<GoogleQuickHistoryStore>;
    return {
      searches: Array.isArray(parsed.searches) ? parsed.searches.slice(0, MAX_HISTORY_ITEMS) : [],
      viewedItems: Array.isArray(parsed.viewedItems) ? parsed.viewedItems.slice(0, MAX_HISTORY_ITEMS) : [],
    };
  } catch {
    return { searches: [], viewedItems: [] };
  }
}

export function saveGoogleQuickHistory(store: GoogleQuickHistoryStore): void {
  try {
    localStorage.setItem(
      GOOGLE_QUICK_HISTORY_STORAGE_KEY,
      JSON.stringify({
        searches: store.searches.slice(0, MAX_HISTORY_ITEMS),
        viewedItems: store.viewedItems.slice(0, MAX_HISTORY_ITEMS),
      })
    );
  } catch {
    // ignore storage quota errors
  }
}

export function recordQuickSearchHistory(
  store: GoogleQuickHistoryStore,
  entry: { query: string; tab: QuickHistoryTab; resultCount: number }
): GoogleQuickHistoryStore {
  const cleanQuery = entry.query.trim();
  if (!cleanQuery) return store;
  const now = Date.now();
  const filtered = store.searches.filter(
    (s) => !(s.query.toLowerCase() === cleanQuery.toLowerCase() && s.tab === entry.tab)
  );
  const nextItem: QuickHistorySearchEntry = {
    id: `qs_${now}_${Math.random().toString(36).slice(2, 7)}`,
    query: cleanQuery,
    tab: entry.tab,
    timestamp: now,
    resultCount: entry.resultCount,
  };
  const next: GoogleQuickHistoryStore = {
    ...store,
    searches: [nextItem, ...filtered].slice(0, MAX_HISTORY_ITEMS),
  };
  saveGoogleQuickHistory(next);
  return next;
}

export function recordQuickViewedHistory(
  store: GoogleQuickHistoryStore,
  entry: {
    title: string;
    url: string;
    domain: string;
    type: 'video' | 'article' | 'image';
    thumbnail?: string;
  }
): GoogleQuickHistoryStore {
  if (!entry.url) return store;
  const now = Date.now();
  const filtered = store.viewedItems.filter((v) => v.url !== entry.url);
  const nextItem: QuickHistoryViewedEntry = {
    id: `qv_${now}_${Math.random().toString(36).slice(2, 7)}`,
    title: entry.title || entry.domain || entry.url,
    url: entry.url,
    domain: entry.domain,
    type: entry.type,
    thumbnail: entry.thumbnail,
    timestamp: now,
  };
  const next: GoogleQuickHistoryStore = {
    ...store,
    viewedItems: [nextItem, ...filtered].slice(0, MAX_HISTORY_ITEMS),
  };
  saveGoogleQuickHistory(next);
  return next;
}

function formatRelativeTime(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 30) return `${diffDays}d ago`;
  return new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export interface GoogleQuickHistoryDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  history: GoogleQuickHistoryStore;
  onSelectSearch: (query: string, tab: QuickHistoryTab) => void;
  onSelectViewed: (item: QuickHistoryViewedEntry) => void;
  onRemoveSearch: (id: string) => void;
  onRemoveViewed: (id: string) => void;
  onClearAll: () => void;
}

export const GoogleQuickHistoryDrawer: React.FC<GoogleQuickHistoryDrawerProps> = ({
  isOpen,
  onClose,
  history,
  onSelectSearch,
  onSelectViewed,
  onRemoveSearch,
  onRemoveViewed,
  onClearAll,
}) => {
  const [drawerTab, setDrawerTab] = useState<'searches' | 'viewed'>('searches');
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setConfirmClear(false);
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const totalCount = history.searches.length + history.viewedItems.length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Google Quick Search History"
      className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative flex flex-col w-full max-w-md h-full bg-[#0B0C0E] border-l border-[#2A2824] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3.5 bg-[#121316] border-b border-[#2A2824] shrink-0">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[#D4A853]" />
            <h2 className="text-sm font-semibold text-[#ECEAE4]">
              Quick Search History
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close history drawer"
            className="p-1.5 rounded text-[#A6A29A] hover:text-[#ECEAE4] hover:bg-[#1A1B1E] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sub-tabs */}
        <div className="flex items-center gap-1 px-4 py-2.5 bg-[#0F1013] border-b border-[#2A2824] shrink-0">
          <button
            type="button"
            onClick={() => setDrawerTab('searches')}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-mono rounded-md transition-colors ${
              drawerTab === 'searches'
                ? 'bg-[#D4A853]/20 text-[#D4A853] border border-[#D4A853]/40 font-semibold'
                : 'text-[#A6A29A] hover:text-[#ECEAE4] hover:bg-[#1A1B1E]'
            }`}
          >
            <Search className="w-3.5 h-3.5" />
            Searches ({history.searches.length})
          </button>
          <button
            type="button"
            onClick={() => setDrawerTab('viewed')}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-mono rounded-md transition-colors ${
              drawerTab === 'viewed'
                ? 'bg-[#D4A853]/20 text-[#D4A853] border border-[#D4A853]/40 font-semibold'
                : 'text-[#A6A29A] hover:text-[#ECEAE4] hover:bg-[#1A1B1E]'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            Viewed ({history.viewedItems.length})
          </button>
        </div>

        {/* List Body */}
        <div className="flex-1 overflow-y-auto px-3 py-3 space-y-1.5">
          {drawerTab === 'searches' && (
            <>
              {history.searches.length === 0 ? (
                <div className="py-16 text-center text-xs font-mono text-[#6B6965]">
                  No saved searches yet.
                </div>
              ) : (
                history.searches.map((entry) => (
                  <div
                    key={entry.id}
                    onClick={() => {
                      onSelectSearch(entry.query, entry.tab);
                      onClose();
                    }}
                    className="group flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[#121316] hover:bg-[#1A1B1F] border border-[#22242A] hover:border-[#D4A853]/40 cursor-pointer transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-[#ECEAE4] group-hover:text-[#D4A853] truncate transition-colors">
                        {entry.query}
                      </p>
                      <div className="flex items-center gap-2 mt-1 text-[11px] font-mono text-[#6B6965]">
                        <span className="px-1.5 py-0.5 rounded bg-[#1C1D22] text-[#D4A853] uppercase text-[10px]">
                          {entry.tab}
                        </span>
                        <span>{formatRelativeTime(entry.timestamp)}</span>
                        <span>·</span>
                        <span>{entry.resultCount} results</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveSearch(entry.id);
                      }}
                      title="Remove search"
                      aria-label="Remove search"
                      className="p-1.5 rounded text-[#6B6965] hover:text-red-400 hover:bg-red-500/10 opacity-70 group-hover:opacity-100 transition-colors shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </>
          )}

          {drawerTab === 'viewed' && (
            <>
              {history.viewedItems.length === 0 ? (
                <div className="py-16 text-center text-xs font-mono text-[#6B6965]">
                  No viewed videos or articles yet.
                </div>
              ) : (
                history.viewedItems.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => {
                      onSelectViewed(item);
                      onClose();
                    }}
                    className="group flex items-center gap-2.5 p-2.5 rounded-lg bg-[#121316] hover:bg-[#1A1B1F] border border-[#22242A] hover:border-[#D4A853]/40 cursor-pointer transition-colors"
                  >
                    {/* Thumbnail or type icon */}
                    <div className="w-12 h-9 rounded overflow-hidden bg-[#1A1B1F] border border-[#2A2824] shrink-0 flex items-center justify-center">
                      {item.thumbnail ? (
                        <img
                          src={item.thumbnail}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).style.display = 'none';
                          }}
                        />
                      ) : item.type === 'video' ? (
                        <Video className="w-4 h-4 text-[#D4A853]" />
                      ) : item.type === 'image' ? (
                        <ImageIcon className="w-4 h-4 text-[#D4A853]" />
                      ) : (
                        <BookOpen className="w-4 h-4 text-[#D4A853]" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-[#ECEAE4] group-hover:text-[#D4A853] line-clamp-1 transition-colors">
                        {item.title}
                      </p>
                      <div className="flex items-center gap-1.5 mt-1 text-[10px] font-mono text-[#6B6965]">
                        <span className="px-1 py-0.5 rounded bg-[#1C1D22] text-[#D4A853] uppercase">
                          {item.type}
                        </span>
                        <span className="truncate">{item.domain}</span>
                        <span>·</span>
                        <span className="shrink-0">{formatRelativeTime(item.timestamp)}</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveViewed(item.id);
                      }}
                      title="Remove item"
                      aria-label="Remove item"
                      className="p-1.5 rounded text-[#6B6965] hover:text-red-400 hover:bg-red-500/10 opacity-70 group-hover:opacity-100 transition-colors shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </>
          )}
        </div>

        {/* Footer */}
        {totalCount > 0 && (
          <div className="px-4 py-3 bg-[#121316] border-t border-[#2A2824] shrink-0">
            {confirmClear ? (
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-mono text-red-400">
                  Clear all {totalCount} items?
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="px-2.5 py-1 text-xs font-mono rounded bg-[#1A1B1F] text-[#A6A29A] hover:text-[#ECEAE4] border border-[#2A2824]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClearAll();
                      setConfirmClear(false);
                    }}
                    className="px-2.5 py-1 text-xs font-mono rounded bg-red-500/20 text-red-400 hover:bg-red-500/30 border border-red-500/40"
                  >
                    Confirm Clear
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-mono rounded-lg bg-[#1A1B1F] hover:bg-red-500/10 text-[#A6A29A] hover:text-red-400 border border-[#2A2824] hover:border-red-500/30 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear All History
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
