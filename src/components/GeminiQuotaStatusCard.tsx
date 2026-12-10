import React from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Layers,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import {
  ExponentialBackoffRetryState,
  GeminiQuotaTelemetryState,
  HybridSearchMode,
  SearchTaskQueueItem,
  StreamingPipelineTelemetry,
} from '../types/frametrace';

interface GeminiQuotaStatusCardProps {
  quota: GeminiQuotaTelemetryState;
  taskQueue: SearchTaskQueueItem[];
  retryState: ExponentialBackoffRetryState;
  isSearching: boolean;
  activeTaskLabel?: string;
  onRemoveQueuedTask: (taskId: string) => void;
  onClearQueue: () => void;
  onEnqueueCurrentSelection?: () => void;
  onResetQuotaCounters?: () => void;
  canEnqueueSelection?: boolean;
  streamingTelemetry?: StreamingPipelineTelemetry | null;
  hybridSearchMode?: HybridSearchMode;
}

export const GeminiQuotaStatusCard: React.FC<GeminiQuotaStatusCardProps> = ({
  quota,
  taskQueue,
  retryState,
  isSearching,
  activeTaskLabel,
  onRemoveQueuedTask,
  onClearQueue,
  onEnqueueCurrentSelection,
  onResetQuotaCounters,
  canEnqueueSelection = true,
  streamingTelemetry = null,
  hybridSearchMode = 'auto',
}) => {
  const dailyBarColorClass =
    quota.dailyUsagePercent >= 90
      ? 'bg-rose-500'
      : quota.dailyUsagePercent >= 70
        ? 'bg-amber-500'
        : 'bg-emerald-500';

  const rpmBarColorClass =
    quota.rateLimitRemaining <= 1
      ? 'bg-rose-500'
      : quota.rateLimitRemaining <= 4
        ? 'bg-amber-500'
        : 'bg-[#D97757]';

  const healthTextColorClass =
    quota.healthLevel === 'critical'
      ? 'text-rose-300'
      : quota.healthLevel === 'warning'
        ? 'text-amber-300'
        : 'text-emerald-300';

  return (
    <section
      aria-label="Real-Time Gemini API Quota Status and Search Task Queue"
      data-testid="gemini-quota-status-card"
      className="bg-[#22211E] border border-[#312F2B] rounded-lg overflow-hidden"
    >
      {/* Header Bar */}
      <div className="px-3.5 sm:px-5 py-3 sm:py-3.5 bg-[#1A1917] border-b border-[#312F2B] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <Activity className="w-4 h-4 text-[#D97757] shrink-0" />
          <h3 className="text-sm font-serif-editorial font-semibold text-[#ECEAE4] tracking-tight">
            Gemini API Quota Status &amp; Search Task Queue
          </h3>
          <span aria-hidden="true" className="text-[#3E3B36]">
            ·
          </span>
          <span
            data-testid="quota-health-label"
            className={`inline-flex items-center gap-1.5 text-xs font-mono ${healthTextColorClass}`}
          >
            {quota.healthLevel === 'nominal' ? (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{quota.healthLabel}</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs font-mono text-[#A6A29A]">
          <span
            data-testid="quota-card-hybrid-mode-badge"
            className="px-2 py-0.5 rounded bg-[#141311] border border-[#D97757]/40 text-[#D97757] font-semibold"
          >
            Mode: {hybridSearchMode.toUpperCase()}
          </span>
          {streamingTelemetry && (
            <span
              data-testid="quota-card-api-calls-consumed"
              className="px-2 py-0.5 rounded bg-[#141311] border border-emerald-500/40 text-emerald-300 font-semibold"
            >
              Last Trace: {streamingTelemetry.apiCallsConsumed} API call
              {streamingTelemetry.apiCallsConsumed === 1 ? '' : 's'} ·{' '}
              {(streamingTelemetry.elapsedMs / 1000).toFixed(1)}s
            </span>
          )}
          <span>
            Model: <strong className="text-[#ECEAE4]">{quota.activeModel}</strong>
          </span>
          <span aria-hidden="true" className="text-[#3E3B36]">
            ·
          </span>
          <span>
            Backoff Policy: <strong className="text-[#ECEAE4]">Max 3 Retries (429)</strong>
          </span>
          {onResetQuotaCounters && (
            <button
              type="button"
              onClick={onResetQuotaCounters}
              data-testid="reset-quota-counters-btn"
              title="Reset local session quota telemetry counters"
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#22211E] hover:bg-[#2C2A26] border border-[#312F2B] text-[11px] font-mono text-[#A6A29A] hover:text-[#ECEAE4] transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3 h-3 text-[#D97757]" />
              <span>Reset Telemetry</span>
            </button>
          )}
        </div>
      </div>

      {/* Main 2-Column Quota Telemetry Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#312F2B]">
        {/* Column 1 (7 cols): Rate Limit Remaining Indicator & Daily Usage Visual Progress Bar */}
        <div className="lg:col-span-7 p-3.5 sm:p-5 space-y-4 sm:space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5">
            {/* Metric 1: Rate Limit Remaining Indicator (RPM Window) */}
            <div className="space-y-2">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs font-medium text-[#A6A29A]">
                  Rate Limit Remaining (RPM)
                </span>
                <span
                  data-testid="quota-window-reset-timer"
                  className="text-[11px] font-mono tabular-nums text-[#A6A29A]"
                >
                  Window resets in {quota.windowResetInSeconds}s
                </span>
              </div>

              <div className="flex items-baseline justify-between gap-2">
                <div
                  data-testid="quota-rate-limit-remaining"
                  className="text-xl font-mono font-semibold tabular-nums text-[#ECEAE4]"
                >
                  {quota.rateLimitRemaining}{' '}
                  <span className="text-xs font-normal text-[#A6A29A]">
                    / {quota.rpmLimit} req/min remaining
                  </span>
                </div>
                <span className="text-xs font-mono tabular-nums text-[#D97757] font-semibold">
                  {quota.rateLimitRemainingPercent}% free
                </span>
              </div>

              {/* Rate Limit Remaining Visual Bar */}
              <div
                role="progressbar"
                aria-label="Rate limit remaining per minute"
                aria-valuenow={quota.rateLimitRemaining}
                aria-valuemin={0}
                aria-valuemax={quota.rpmLimit}
                data-testid="quota-rpm-progress-bar"
                className="w-full h-2 rounded-xs bg-[#141311] border border-[#312F2B] overflow-hidden"
              >
                <div
                  style={{
                    width: `${Math.max(4, quota.rateLimitRemainingPercent)}%`,
                    transition: 'width 520ms cubic-bezier(0.22, 1, 0.36, 1), background-color 350ms ease',
                  }}
                  className={`h-full ${rpmBarColorClass}`}
                />
              </div>

              <p className="text-[11px] font-mono tabular-nums text-[#A6A29A]">
                {quota.rpmUsed} requests sent in rolling 60s window ·{' '}
                {quota.rateLimitHits429} HTTP 429 events ({quota.totalRetriesExecuted} auto-retries)
              </p>
            </div>

            {/* Metric 2: Daily Usage Visual Progress Bar (RPD Quota) */}
            <div className="space-y-2">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs font-medium text-[#A6A29A]">
                  Daily Usage Quota (RPD)
                </span>
                <span
                  data-testid="quota-daily-remaining"
                  className="text-[11px] font-mono tabular-nums text-[#A6A29A]"
                >
                  {quota.dailyRemaining} remaining today
                </span>
              </div>

              <div className="flex items-baseline justify-between gap-2">
                <div
                  data-testid="quota-daily-usage-text"
                  className="text-xl font-mono font-semibold tabular-nums text-[#ECEAE4]"
                >
                  {quota.dailyUsed}{' '}
                  <span className="text-xs font-normal text-[#A6A29A]">
                    / {quota.dailyLimit} daily requests
                  </span>
                </div>
                <span className="text-xs font-mono tabular-nums text-[#ECEAE4] font-semibold">
                  {quota.dailyUsagePercent}% used
                </span>
              </div>

              {/* Daily Usage Visual Progress Bar */}
              <div
                role="progressbar"
                aria-label="Daily Gemini API usage progress"
                aria-valuenow={quota.dailyUsed}
                aria-valuemin={0}
                aria-valuemax={quota.dailyLimit}
                data-testid="quota-daily-progress-bar"
                className="w-full h-2 rounded-xs bg-[#141311] border border-[#312F2B] overflow-hidden"
              >
                <div
                  data-testid="quota-daily-progress-fill"
                  style={{
                    width: `${Math.max(2, Math.min(100, quota.dailyUsagePercent))}%`,
                    transition: 'width 520ms cubic-bezier(0.22, 1, 0.36, 1), background-color 350ms ease',
                  }}
                  className={`h-full ${dailyBarColorClass}`}
                />
              </div>

              <p className="text-[11px] font-mono tabular-nums text-[#A6A29A]">
                Free-tier daily threshold monitor · Auto-queues concurrent traces to avoid 429 bursts
              </p>
            </div>
          </div>

          {/* Live Hybrid Pipeline Stage Telemetry Summary */}
          {streamingTelemetry && (
            <div
              data-testid="quota-card-pipeline-stages"
              className="p-3 rounded-md bg-[#141311] border border-[#312F2B] space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                <span className="text-[#ECEAE4] font-semibold">
                  HYBRID PIPELINE EXECUTION BREAKDOWN
                </span>
                <span className="text-[#A6A29A]">
                  {streamingTelemetry.earlyExitTriggered
                    ? `Early-Exit Gate Triggered (${streamingTelemetry.earlyExitReason || 'Confidence >= 80%'})`
                    : `Mode: ${streamingTelemetry.mode.toUpperCase()}`}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {streamingTelemetry.stages.map((st) => (
                  <div
                    key={st.id}
                    className="px-2.5 py-1.5 rounded bg-[#1A1917] border border-[#2A2824] text-[10px] font-mono space-y-0.5"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[#ECEAE4] font-semibold truncate">{st.label}</span>
                      <span className="text-[#D97757] shrink-0">{st.apiCallsUsed} call{st.apiCallsUsed === 1 ? '' : 's'}</span>
                    </div>
                    <p className="text-[#A6A29A] truncate">
                      {st.status.toUpperCase()} · {st.elapsedMs}ms
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Live Exponential Backoff Retry Status Banner (shown when retrying a 429 status code) */}
          {retryState.isRetrying && (
            <div
              role="status"
              aria-live="polite"
              data-testid="exponential-backoff-retry-banner"
              className="p-3.5 rounded-md bg-amber-950/35 border border-amber-500/40 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2.5 text-xs">
                <RefreshCw className="w-4 h-4 text-amber-400 animate-spin shrink-0" />
                <div>
                  <p className="font-semibold text-amber-200">
                    HTTP 429 Rate Limit Detected · Exponential Backoff Retry {retryState.attempt} of{' '}
                    {retryState.maxRetries}
                  </p>
                  <p className="text-amber-300/90 font-mono text-[11px] tabular-nums">
                    Waiting {(retryState.delayMs / 1000).toFixed(1)}s before automatic retry
                    {retryState.reason ? ` · ${retryState.reason}` : ''}
                  </p>
                </div>
              </div>
              <span className="text-xs font-mono tabular-nums text-amber-300 font-semibold whitespace-nowrap">
                BACKOFF {(retryState.delayMs / 1000).toFixed(1)}s
              </span>
            </div>
          )}
        </div>

        {/* Column 2 (5 cols): Pending Search Task Queue System */}
        <div
          data-testid="search-task-queue-panel"
          className="lg:col-span-5 p-3.5 sm:p-5 flex flex-col justify-between space-y-3 bg-[#1A1917]/45"
        >
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers className="w-3.5 h-3.5 text-[#D97757] shrink-0" />
                <span className="text-xs font-semibold text-[#ECEAE4]">
                  Search Request Task Queue
                </span>
                <span
                  data-testid="search-queue-count"
                  className="text-xs font-mono tabular-nums text-[#D97757] font-semibold"
                >
                  ({taskQueue.length} pending)
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                {onEnqueueCurrentSelection && (
                  <button
                    type="button"
                    disabled={!canEnqueueSelection}
                    onClick={onEnqueueCurrentSelection}
                    data-testid="enqueue-trace-btn"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#22211E] hover:bg-[#2C2A26] border border-[#312F2B] hover:border-[#D97757]/50 disabled:opacity-40 text-xs font-medium text-[#ECEAE4] transition-colors whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3 h-3 text-[#D97757]" />
                    <span>{isSearching ? 'Queue Trace' : 'Run / Queue Trace'}</span>
                  </button>
                )}
                {taskQueue.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearQueue}
                    data-testid="clear-search-queue-btn"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#22211E] hover:bg-rose-950/40 border border-[#312F2B] text-xs font-medium text-[#A6A29A] hover:text-rose-300 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Clear</span>
                  </button>
                )}
              </div>
            </div>

            {/* Active Running Request Indicator */}
            {isSearching && (
              <div
                data-testid="active-running-task-item"
                className="px-3 py-2 rounded bg-[#141311] border border-[#D97757]/50 flex items-center justify-between gap-2 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <RefreshCw className="w-3.5 h-3.5 text-[#D97757] animate-spin shrink-0" />
                  <span className="font-mono text-[#ECEAE4] truncate">
                    {activeTaskLabel || 'Executing active trace request...'}
                  </span>
                </div>
                <span className="text-[11px] font-mono text-[#D97757] whitespace-nowrap shrink-0">
                  {retryState.isRetrying
                    ? `RETRY ${retryState.attempt}/${retryState.maxRetries}`
                    : 'IN PROGRESS'}
                </span>
              </div>
            )}

            {/* Pending FIFO Queue List */}
            {taskQueue.length > 0 ? (
              <ul
                data-testid="pending-search-queue-list"
                className="divide-y divide-[#312F2B] border border-[#312F2B] rounded bg-[#141311] max-h-36 overflow-y-auto"
              >
                {taskQueue.map((task, idx) => (
                  <li
                    key={task.id}
                    data-testid={`queued-search-task-${idx}`}
                    className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5 font-mono text-[#ECEAE4]">
                        <span className="text-[#D97757] font-semibold">#{idx + 1}</span>
                        <span className="truncate">{task.videoFilename}</span>
                        <span aria-hidden="true" className="text-[#3E3B36]">
                          ·
                        </span>
                        <span className="text-[#A6A29A] whitespace-nowrap">
                          {task.selectedFramesCount} frames
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 text-[10px] font-mono text-[#A6A29A]">
                        {task.searchMode === 'deepsearch' ? (
                          <span className="inline-flex items-center gap-0.5 text-[#D97757]">
                            <Zap className="w-2.5 h-2.5" />
                            <span>DeepSearch</span>
                          </span>
                        ) : (
                          <span>Standard</span>
                        )}
                        <span aria-hidden="true">·</span>
                        <Clock className="w-2.5 h-2.5" />
                        <span>Queued</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onRemoveQueuedTask(task.id)}
                      data-testid={`remove-queued-task-btn-${idx}`}
                      aria-label={`Remove queued trace #${idx + 1}`}
                      className="p-1 text-[#A6A29A] hover:text-rose-400 rounded transition-colors shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <div
                data-testid="empty-search-queue-state"
                className="px-3.5 py-3 rounded bg-[#141311] border border-[#2A2824] text-xs text-[#A6A29A] leading-relaxed"
              >
                {isSearching
                  ? 'Active search in progress. Clicking "Trace" again will add your next request to this pending queue instead of failing.'
                  : 'Queue is idle. Clicking "Trace" while a search is running automatically queues subsequent requests in FIFO order.'}
              </div>
            )}
          </div>

          <div className="pt-2 border-t border-[#2A2824] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[#A6A29A]">
            <span>FIFO Dispatcher: Active</span>
            <span>429 Backoff: 1.5s → 3.0s → 6.0s</span>
          </div>
        </div>
      </div>
    </section>
  );
};
