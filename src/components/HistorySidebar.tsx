import React, { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Trash2,
  ExternalLink,
  Clock,
  FileJson,
  Search,
  X,
} from 'lucide-react';
import { HistoryRetentionPolicy, SearchHistoryItem } from '../types/frametrace';
import { filterHistoryItems } from '../utils/frameMath';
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
  onClearHistory,
  onDownloadSessionJson,
  activeHistoryId,
  retentionPolicy,
}) => {
  const [searchQuery, setSearchQuery] = useState<string>('');
  const filteredHistory = filterHistoryItems(history, searchQuery);

  return (
    <>
      {/* Mobile Backdrop Overlay when History Sidebar is open on small screens */}
      {!isCollapsed && (
        <div
          aria-hidden="true"
          onClick={onToggleCollapse}
          className="fixed inset-0 z-30 bg-black/65 backdrop-blur-xs md:hidden"
        />
      )}
      <aside
        aria-label="Recent Video Searches"
        className={`border-r border-[#2A2824] bg-[#141311] transition-all duration-150 flex flex-col shrink-0 ${
          isCollapsed
            ? 'hidden md:flex md:w-12'
            : 'fixed inset-y-14 left-0 z-40 w-72 max-w-[85vw] shadow-2xl md:static md:inset-auto md:z-auto md:w-72 md:shadow-none'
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
                  No past investigations match &ldquo;{searchQuery}&rdquo;.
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

                return (
                  <div
                    key={item.id}
                    data-testid="history-sidebar-item"
                    data-history-id={item.id}
                    data-active={isActive ? 'true' : 'false'}
                    onClick={handleActivateItem}
                    className={`p-3.5 transition-colors cursor-pointer group ${
                      isActive
                        ? 'bg-[#22211E] border-l-2 border-l-[#D97757]'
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
                      <span className="text-[10px] font-mono text-[#A6A29A]">
                        {isFileToolsScan && fileToolsSnap
                          ? `${fileToolsSnap.fileCount} files · ${(fileToolsSnap.totalSizeBytes / (1024 * 1024)).toFixed(1)} MB`
                          : `${item.frameCount} ${item.frameCount === 1 ? 'frame' : 'frames'}`}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold ${
                            isActive
                              ? 'bg-[#D97757]/20 border border-[#D97757]/50 text-[#D97757]'
                              : isFileToolsScan
                                ? 'bg-[#D4A853]/15 border border-[#D4A853]/45 text-[#D4A853]'
                                : 'bg-[#1A1917] border border-[#312F2B] text-[#ECEAE4]'
                          }`}
                        >
                          {isActive
                            ? 'Active Result'
                            : isFileToolsScan
                              ? 'View Scan Result →'
                              : 'View Search Result →'}
                        </span>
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

          <div className="p-3 border-t border-[#2A2824] space-y-2 bg-[#141311]">
            <button
              type="button"
              onClick={onDownloadSessionJson}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#ECEAE4] hover:text-white bg-[#22211E] hover:bg-[#2C2A26] border border-[#312F2B] rounded-md transition-colors whitespace-nowrap"
            >
              <FileJson className="w-3.5 h-3.5 text-[#D97757]" />
              <span>Download Session as JSON</span>
            </button>

            {history.length > 0 && (
              <button
                type="button"
                onClick={() => {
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
