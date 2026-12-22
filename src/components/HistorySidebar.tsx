import React, { useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Trash2,
  ExternalLink,
  Clock,
  FileJson,
  Search,
  X,
  Pin,
  PinOff,
  Download,
  Upload,
} from 'lucide-react';
import { HistoryRetentionPolicy, SearchHistoryItem } from '../types/frametrace';
import {
  buildHistoryBackupJson,
  estimateHistoryItemBytes,
  formatCompactBytes,
  parseAndMergeHistoryBackup,
  removeUnpinnedHistoryItems,
  sortAndFilterHistory,
} from '../utils/historyHelpers';
import {
  clearAllHdFileScanSnapshots,
  deleteHdFileScanSnapshot,
} from '../utils/fileScanStorage';

interface HistorySidebarProps {
  history: SearchHistoryItem[];
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  onSelectHistoryItem: (item: SearchHistoryItem) => void;
  onDeleteHistoryItem?: (id: string) => void;
  onTogglePinHistoryItem?: (id: string) => void;
  onClearUnpinnedHistory?: () => void;
  onImportHistoryItems?: (mergedItems: SearchHistoryItem[]) => void;
  onClearHistory: () => void;
  onDownloadSessionJson: () => void;
  activeHistoryId: string | null;
  retentionPolicy: HistoryRetentionPolicy;
}

const POLICY_BADGE_TEXT: Record<HistoryRetentionPolicy, string> = {
  keep_all: 'Keep All',
  keep_last_10: 'Keep Last 10',
  clear_on_close: 'Clear on Close',
};

export const HistorySidebar: React.FC<HistorySidebarProps> = ({
  history,
  isCollapsed,
  onToggleCollapse,
  onSelectHistoryItem,
  onDeleteHistoryItem,
  onTogglePinHistoryItem,
  onClearUnpinnedHistory,
  onImportHistoryItems,
  onClearHistory,
  onDownloadSessionJson,
  activeHistoryId,
  retentionPolicy,
}) => {
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [pinnedOnly, setPinnedOnly] = useState<boolean>(false);
  const [backupNotice, setBackupNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const { itemSizeMap, totalBytes, pinnedCount, unpinnedCount } = useMemo(() => {
    const map = new Map<string, number>();
    let total = 0;
    let pinned = 0;
    for (const item of history) {
      const bytes = estimateHistoryItemBytes(item);
      map.set(item.id, bytes);
      total += bytes;
      if (item.pinned) pinned += 1;
    }
    return {
      itemSizeMap: map,
      totalBytes: total,
      pinnedCount: pinned,
      unpinnedCount: history.length - pinned,
    };
  }, [history]);

  const filteredHistory = useMemo(
    () => sortAndFilterHistory(history, searchQuery, pinnedOnly),
    [history, searchQuery, pinnedOnly]
  );

  return (
    <>
      {/* Mobile & Tablet Backdrop Overlay when History Sidebar is open (< 1024px) */}
      {!isCollapsed && (
        <div
          aria-hidden="true"
          onClick={onToggleCollapse}
          className="fixed inset-0 z-30 bg-black/65 backdrop-blur-xs lg:hidden"
        />
      )}
      <aside
        aria-label="Recent Video Searches"
        className={`border-r border-[#2A2824] bg-[#141311] transition-all duration-150 flex flex-col shrink-0 lg:sticky lg:top-14 lg:h-[calc(100dvh-3.5rem)] ${
          isCollapsed
            ? 'hidden lg:flex lg:w-12'
            : 'fixed inset-y-14 left-0 z-40 w-72 max-w-[85vw] shadow-2xl pb-[env(safe-area-inset-bottom)] lg:z-auto lg:w-72 lg:shadow-none lg:pb-0'
        }`}
      >
        {/* Sidebar Header */}
        <div className="h-12 px-3.5 border-b border-[#2A2824] flex items-center justify-between">
          {!isCollapsed && (
            <div className="flex items-center gap-2 text-xs font-mono">
              <span className="font-medium text-[#ECEAE4]">
                PAST TRACES ({history.length})
              </span>
              <span aria-hidden="true" className="text-[#6E6A63]">
                ·
              </span>
              <span className="text-[#A6A29A]">{POLICY_BADGE_TEXT[retentionPolicy]}</span>
            </div>
          )}
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={isCollapsed ? 'Expand history sidebar' : 'Collapse history sidebar'}
            className="p-1.5 text-[#A6A29A] hover:text-[#ECEAE4] hover:bg-[#22211E] rounded transition-colors mx-auto sm:mx-0"
          >
            {isCollapsed ? (
              <ChevronRight className="w-4 h-4" />
            ) : (
              <ChevronLeft className="w-4 h-4" />
            )}
          </button>
        </div>

        {isCollapsed ? (
          <div className="flex-1 py-4 flex flex-col items-center justify-between">
            <div className="flex flex-col items-center gap-3">
              <button
                type="button"
                onClick={onToggleCollapse}
                title={`View ${history.length} saved investigations`}
                aria-label={`View ${history.length} saved investigations`}
                className="p-2 text-[#A6A29A] hover:text-[#ECEAE4] hover:bg-[#22211E] rounded transition-colors"
              >
                <Clock className="w-4 h-4" />
              </button>
              <span className="text-xs font-mono text-[#A6A29A]">{history.length}</span>
            </div>

            <button
              type="button"
              onClick={onDownloadSessionJson}
              title="Download Session as JSON"
              aria-label="Download Session as JSON"
              className="p-2 text-[#A6A29A] hover:text-[#D97757] hover:bg-[#22211E] rounded transition-colors"
            >
              <FileJson className="w-4 h-4" />
            </button>
          </div>
        ) : (
        <>
          {/* Search Bar to Filter History by Filename or Likely Title */}
          <div className="p-3 border-b border-[#2A2824]">
            <div className="relative flex items-center">
              <Search className="w-3.5 h-3.5 text-[#6E6A63] absolute left-2.5 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter by filename or title..."
                aria-label="Filter search history by filename or title"
                className="w-full pl-8 pr-7 py-1.5 text-xs bg-[#1A1917] border border-[#312F2B] rounded-md text-[#ECEAE4] placeholder:text-[#6E6A63] focus:outline-none focus:border-[#D97757] transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear history search filter"
                  className="absolute right-2 p-0.5 text-[#A6A29A] hover:text-[#ECEAE4] rounded"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
            {(pinnedCount > 0 || pinnedOnly) && (
              <div className="mt-2 flex items-center gap-1.5" role="group" aria-label="Filter traces by pin status">
                <button
                  type="button"
                  data-testid="history-filter-all-btn"
                  aria-pressed={!pinnedOnly}
                  onClick={() => setPinnedOnly(false)}
                  className={`px-2 py-0.5 rounded text-[10px] font-mono font-medium border transition-colors cursor-pointer ${
                    !pinnedOnly
                      ? 'bg-[#D97757]/15 border-[#D97757]/50 text-[#ECEAE4]'
                      : 'bg-[#1A1917] border-[#312F2B] text-[#A6A29A] hover:text-[#ECEAE4]'
                  }`}
                >
                  All ({history.length})
                </button>
                <button
                  type="button"
                  data-testid="history-filter-pinned-btn"
                  aria-pressed={pinnedOnly}
                  onClick={() => setPinnedOnly(true)}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-medium border transition-colors cursor-pointer ${
                    pinnedOnly
                      ? 'bg-[#D4A853]/20 border-[#D4A853]/55 text-[#D4A853]'
                      : 'bg-[#1A1917] border-[#312F2B] text-[#A6A29A] hover:text-[#ECEAE4]'
                  }`}
                >
                  <Pin className="w-2.5 h-2.5" />
                  <span>Pinned ({pinnedCount})</span>
                </button>
              </div>
            )}
          </div>

          {/* Filtered History List */}
          <div className="flex-1 overflow-y-auto divide-y divide-[#2A2824]">
            {history.length === 0 ? (
              <div data-testid="history-empty-state" className="p-5 text-xs text-[#A6A29A] space-y-1">
                <p className="text-[#ECEAE4] font-medium">No Saved Traces</p>
                <p className="leading-relaxed">
                  No saved traces yet — run a search or upload a file.
                </p>
              </div>
            ) : filteredHistory.length === 0 ? (
              <div className="p-5 text-xs text-[#A6A29A] space-y-1">
                <p className="text-[#ECEAE4] font-medium">No Matching Traces</p>
                <p className="leading-relaxed">
                  {pinnedOnly && !searchQuery
                    ? 'No pinned traces yet. Click the pin icon on any trace to keep it safe.'
                    : `No past investigations match “${searchQuery}”.`}
                </p>
              </div>
            ) : (
              filteredHistory.map((item, itemIdx) => {
                const isActive = activeHistoryId === item.id;
                const formattedDate = new Date(item.searchedAt).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                });

                const handleActivateItem = () => {
                  onSelectHistoryItem(item);
                  if (typeof window !== 'undefined' && window.innerWidth < 768 && !isCollapsed) {
                    onToggleCollapse();
                  }
                };

                const isFileToolsScan =
                  item.sourceType === 'filetools' ||
                  Boolean(item.fileToolsScanSnapshot);
                const fileToolsSnap = item.fileToolsScanSnapshot;

                const traceThumbnailUrl =
                  item.previewImageUrl ||
                  fileToolsSnap?.clusterSnapshots?.[0]?.items?.[0]?.thumbnailDataUrl ||
                  fileToolsSnap?.topQualityFiles?.[0]?.thumbnailDataUrl ||
                  item.framesSnapshot?.[0]?.dataUrl ||
                  item.lensMatches?.[0]?.thumbnail ||
                  '/sample/frames/doomsday_1.jpg';
                const traceMediaType = isFileToolsScan
                  ? 'FILE SCAN'
                  : item.mediaType ||
                    (item.standaloneImageSnapshot
                      ? 'image'
                      : /\.(jpe?g|png|webp|gif|avif|bmp)$/i.test(item.videoFilename) &&
                        item.frameCount <= 1
                      ? 'image'
                      : 'video');

                const isPinned = Boolean(item.pinned);
                const itemSizeLabel = formatCompactBytes(itemSizeMap.get(item.id) ?? 0);

                return (
                  <div
                    key={item.id}
                    data-testid="history-sidebar-item"
                    data-history-id={item.id}
                    data-active={isActive ? 'true' : 'false'}
                    data-pinned={isPinned ? 'true' : 'false'}
                    onClick={handleActivateItem}
                    className={`p-3.5 transition-colors cursor-pointer group ${
                      isActive
                        ? 'bg-[#22211E] border-l-2 border-l-[#D97757]'
                        : isPinned
                          ? 'bg-[#171613] border-l-2 border-l-[#D4A853] hover:bg-[#1E1C18]'
                          : 'hover:bg-[#1A1917]'
                    }`}
                  >
                    <button
                      type="button"
                      data-testid={`history-restore-trace-btn-${itemIdx}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleActivateItem();
                      }}
                      className="w-full text-left space-y-2 cursor-pointer"
                    >
                      <div className="flex items-start gap-2.5">
                        <div className="relative w-16 h-10 rounded overflow-hidden border border-[#312F2B] bg-black shrink-0">
                          <img
                            src={traceThumbnailUrl}
                            alt={`Preview for ${item.videoFilename}`}
                            data-testid={`history-trace-thumbnail-${itemIdx}`}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                          <span
                            data-testid={`history-trace-media-type-${itemIdx}`}
                            className={`absolute bottom-0.5 right-0.5 px-1 py-0.2 rounded text-[8px] font-mono font-semibold uppercase ${
                              isFileToolsScan
                                ? 'bg-[#D4A853] text-[#0B0C0E] font-bold'
                                : 'bg-black/80 text-[#ECEAE4]'
                            }`}
                          >
                            {traceMediaType}
                          </span>
                        </div>
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center justify-between gap-1.5 text-xs font-mono text-[#A6A29A]">
                            <div className="flex items-center gap-1 min-w-0">
                              {item.id.startsWith('sample_trace_') && (
                                <span
                                  data-testid={`history-example-badge-${itemIdx}`}
                                  className="px-1 py-0.2 rounded bg-[#E5A93C]/20 border border-[#E5A93C]/45 text-[9px] font-mono font-semibold text-[#E5A93C] shrink-0"
                                >
                                  EXAMPLE
                                </span>
                              )}
                              {isFileToolsScan && (
                                <span
                                  data-testid={`history-filescan-badge-${itemIdx}`}
                                  className="px-1 py-0.2 rounded bg-[#D4A853]/20 border border-[#D4A853]/50 text-[9px] font-mono font-bold text-[#D4A853] shrink-0"
                                >
                                  FILE SCAN
                                </span>
                              )}
                              {isPinned && (
                                <span
                                  data-testid={`history-pinned-badge-${itemIdx}`}
                                  title="Pinned trace"
                                  className="inline-flex items-center text-[#D4A853] shrink-0"
                                >
                                  <Pin className="w-2.5 h-2.5" />
                                </span>
                              )}
                              <span className="truncate max-w-[115px] text-[#ECEAE4]">
                                {item.videoFilename}
                              </span>
                            </div>
                            <span className="shrink-0 text-[11px]">{formattedDate}</span>
                          </div>
                          <p className="text-xs font-semibold text-[#ECEAE4] line-clamp-1">
                            {item.likelyTitle}
                          </p>
                        </div>
                      </div>

                      <p className="text-xs text-[#A6A29A] line-clamp-2 leading-relaxed">
                        {item.summary}
                      </p>
                    </button>

                    <div className="pt-2 flex items-center justify-between gap-2">
                      <span className="text-[10px] font-mono text-[#A6A29A] truncate">
                        {isFileToolsScan && fileToolsSnap
                          ? `${fileToolsSnap.fileCount} files · ${(fileToolsSnap.totalSizeBytes / (1024 * 1024)).toFixed(1)} MB`
                          : `${item.frameCount} ${item.frameCount === 1 ? 'frame' : 'frames'}`}
                        <span className="text-[#6E6A63]"> · {itemSizeLabel}</span>
                      </span>
                      <div className="flex items-center gap-1">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold whitespace-nowrap ${
                            isActive
                              ? 'bg-[#D97757]/20 border border-[#D97757]/50 text-[#D97757]'
                              : isFileToolsScan
                                ? 'bg-[#D4A853]/15 border border-[#D4A853]/45 text-[#D4A853]'
                                : 'bg-[#1A1917] border border-[#312F2B] text-[#ECEAE4]'
                          }`}
                        >
                          {isActive
                            ? 'Active'
                            : isFileToolsScan
                              ? 'View Scan →'
                              : 'Open →'}
                        </span>
                        {onTogglePinHistoryItem && (
                          <button
                            type="button"
                            data-testid={`history-pin-trace-btn-${itemIdx}`}
                            aria-label={isPinned ? `Unpin trace ${item.videoFilename}` : `Pin trace ${item.videoFilename}`}
                            aria-pressed={isPinned}
                            title={isPinned ? 'Unpin trace' : 'Pin trace to top'}
                            onClick={(e) => {
                              e.stopPropagation();
                              onTogglePinHistoryItem(item.id);
                            }}
                            className={`p-1 rounded border transition-colors cursor-pointer ${
                              isPinned
                                ? 'bg-[#D4A853]/20 border-[#D4A853]/50 text-[#D4A853] hover:bg-[#D4A853]/30'
                                : 'bg-[#1A1917] border-[#312F2B] text-[#A6A29A] hover:text-[#D4A853] hover:border-[#D4A853]/45'
                            }`}
                          >
                            {isPinned ? <PinOff className="w-3 h-3" /> : <Pin className="w-3 h-3" />}
                          </button>
                        )}
                        {onDeleteHistoryItem && (
                          <button
                            type="button"
                            data-testid={`history-delete-trace-btn-${itemIdx}`}
                            aria-label={`Delete trace ${item.videoFilename}`}
                            title="Delete this trace from history"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (isFileToolsScan) {
                                void deleteHdFileScanSnapshot(item.id);
                              }
                              onDeleteHistoryItem(item.id);
                            }}
                            className="p-1 rounded bg-[#1A1917] hover:bg-rose-500/15 border border-[#312F2B] hover:border-rose-500/40 text-[#A6A29A] hover:text-rose-300 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>

                    {item.topLinks.length > 0 && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="mt-2.5 pt-2 border-t border-[#2A2824] space-y-1"
                      >
                        {item.topLinks.slice(0, 2).map((link, idx) => (
                          <a
                            key={idx}
                            href={link.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center justify-between gap-1.5 text-xs text-[#A6A29A] hover:text-[#D97757] truncate transition-colors"
                          >
                            <span className="truncate">{link.title}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <div className="p-3 border-t border-[#2A2824] space-y-2 bg-[#141311] shrink-0">
            {history.length > 0 && (
              <div
                data-testid="history-storage-total"
                className="flex items-center justify-between text-[10px] font-mono text-[#A6A29A] px-0.5"
              >
                <span>Local storage</span>
                <span>
                  {formatCompactBytes(totalBytes)}
                  {pinnedCount > 0 ? ` · ${pinnedCount} pinned` : ''}
                </span>
              </div>
            )}

            {backupNotice && (
              <div
                role="status"
                aria-live="polite"
                data-testid="history-backup-notice"
                className={`px-2 py-1 rounded text-[10px] font-mono border ${
                  backupNotice.tone === 'error'
                    ? 'bg-rose-500/10 border-rose-500/35 text-rose-300'
                    : 'bg-emerald-500/10 border-emerald-500/35 text-emerald-300'
                }`}
              >
                {backupNotice.text}
              </div>
            )}

            <button
              type="button"
              onClick={onDownloadSessionJson}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#ECEAE4] hover:text-white bg-[#22211E] hover:bg-[#2C2A26] border border-[#312F2B] rounded-md transition-colors whitespace-nowrap"
            >
              <FileJson className="w-3.5 h-3.5 text-[#D97757]" />
              <span>Download Session as JSON</span>
            </button>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                data-testid="history-backup-export-btn"
                disabled={history.length === 0}
                onClick={() => {
                  try {
                    const json = buildHistoryBackupJson(history);
                    const blob = new Blob([json], { type: 'application/json' });
                    const url = URL.createObjectURL(blob);
                    const link = document.createElement('a');
                    link.href = url;
                    link.download = `frametrace-traces-backup-${new Date().toISOString().slice(0, 10)}.json`;
                    document.body.appendChild(link);
                    link.click();
                    document.body.removeChild(link);
                    URL.revokeObjectURL(url);
                    setBackupNotice({
                      tone: 'ok',
                      text: `Backed up ${history.length} ${history.length === 1 ? 'trace' : 'traces'}.`,
                    });
                  } catch {
                    setBackupNotice({ tone: 'error', text: 'Backup export failed.' });
                  }
                }}
                className="inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-medium text-[#ECEAE4] bg-[#1A1917] hover:bg-[#22211E] border border-[#312F2B] rounded-md transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Download className="w-3 h-3 text-[#D4A853]" />
                <span>Backup JSON</span>
              </button>

              <input
                ref={importInputRef}
                type="file"
                accept=".json,application/json"
                data-testid="history-backup-import-input"
                aria-label="Restore Past Traces from JSON backup"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file || !onImportHistoryItems) return;
                  try {
                    const raw = await file.text();
                    const outcome = parseAndMergeHistoryBackup(raw, history);
                    if (!outcome.ok) {
                      setBackupNotice({ tone: 'error', text: outcome.error });
                      return;
                    }
                    if (outcome.addedCount > 0) {
                      onImportHistoryItems(outcome.merged);
                      setBackupNotice({
                        tone: 'ok',
                        text: `Restored ${outcome.addedCount} ${outcome.addedCount === 1 ? 'trace' : 'traces'}${
                          outcome.skippedCount > 0 ? ` (${outcome.skippedCount} skipped)` : ''
                        }.`,
                      });
                    } else {
                      setBackupNotice({
                        tone: 'ok',
                        text: 'All traces in this file are already saved.',
                      });
                    }
                  } catch {
                    setBackupNotice({ tone: 'error', text: 'Could not read backup file.' });
                  }
                }}
              />

              <button
                type="button"
                data-testid="history-backup-import-btn"
                disabled={!onImportHistoryItems}
                onClick={() => importInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-medium text-[#ECEAE4] bg-[#1A1917] hover:bg-[#22211E] border border-[#312F2B] rounded-md transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Upload className="w-3 h-3 text-[#D4A853]" />
                <span>Restore JSON</span>
              </button>
            </div>

            {onClearUnpinnedHistory && pinnedCount > 0 && unpinnedCount > 0 && (
              <button
                type="button"
                data-testid="history-clear-unpinned-btn"
                onClick={() => {
                  const { removed } = removeUnpinnedHistoryItems(history);
                  for (const item of removed) {
                    if (item.sourceType === 'filetools' || Boolean(item.fileToolsScanSnapshot)) {
                      void deleteHdFileScanSnapshot(item.id);
                    }
                  }
                  onClearUnpinnedHistory();
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#D4A853] hover:text-[#ECEAE4] bg-[#1A1917] hover:bg-[#22211E] border border-[#D4A853]/35 rounded-md transition-colors whitespace-nowrap cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear Unpinned ({unpinnedCount})</span>
              </button>
            )}

            {history.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setPinnedOnly(false);
                  void clearAllHdFileScanSnapshots();
                  onClearHistory();
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#A6A29A] hover:text-rose-300 bg-[#1A1917] hover:bg-[#22211E] border border-[#2A2824] rounded-md transition-colors whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear History</span>
              </button>
            )}
          </div>
        </>
      )}
      </aside>
    </>
  );
};
