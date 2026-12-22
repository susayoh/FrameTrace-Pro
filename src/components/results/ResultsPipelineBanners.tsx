/**
 * src/components/results/ResultsPipelineBanners.tsx
 * Tier 0 Local Cache Hit Banner, Live Streaming 4-Stage Hybrid Pipeline Stepper,
 * and SerpApi/Visual Engine Status Badge extracted from ResultsDashboard.tsx.
 */
import React from 'react';
import { AlertTriangle, Check, KeyRound, Search, ShieldCheck, Zap } from 'lucide-react';
import {
  GeminiDetectiveReport,
  HybridSearchMode,
  LocalFingerprintMatchResult,
  StreamingPipelineTelemetry,
} from '../../types/frametrace';
import { SerpApiStatusTelemetryView } from '../ResultsDashboard';

export interface ResultsPipelineBannersProps {
  visible: boolean;
  showDevToolsMode: boolean;
  activeResultsSubTab: 'overview' | 'clues' | 'devtools';
  localCacheMatch?: LocalFingerprintMatchResult | null;
  onViewCachedResults?: () => void;
  onForceFreshTrace?: () => void;
  effectivePipelineTelemetry: StreamingPipelineTelemetry;
  hybridSearchMode: HybridSearchMode;
  onChangeHybridSearchMode?: (mode: HybridSearchMode) => void;
  geminiReport: GeminiDetectiveReport | null;
  isSearching: boolean;
  onGoDeeperEscalation?: () => void;
  activeSerpApiStatus: SerpApiStatusTelemetryView;
  searchProviderPref: string;
  rawVisualMatchesCount: number;
  lensMatchesCount: number;
  enableYandex: boolean;
  onToggleEnableYandex: () => void;
  onOpenSettings: () => void;
}

export function ResultsPipelineBanners({
  visible,
  showDevToolsMode,
  activeResultsSubTab,
  localCacheMatch,
  onViewCachedResults,
  onForceFreshTrace,
  effectivePipelineTelemetry,
  hybridSearchMode,
  onChangeHybridSearchMode,
  geminiReport,
  isSearching,
  onGoDeeperEscalation,
  activeSerpApiStatus,
  searchProviderPref,
  rawVisualMatchesCount,
  lensMatchesCount,
  enableYandex,
  onToggleEnableYandex,
  onOpenSettings,
}: ResultsPipelineBannersProps) {
  if (!visible) return null;

  const showDetailedTelemetry = showDevToolsMode || activeResultsSubTab === 'devtools';

  return (
    <>
      {localCacheMatch?.hit && localCacheMatch.entry && (
        <div
          data-testid="tier0-local-cache-hit-banner"
          className="px-3.5 sm:px-5 py-3 sm:py-3.5 rounded-lg bg-[#1A231E] border border-emerald-500/60 flex flex-wrap items-center justify-between gap-3 shadow-md"
        >
          <div className="flex items-start sm:items-center gap-3 min-w-0 max-w-full">
            <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 shrink-0">
              <Zap className="w-4 h-4" />
            </span>
            <div className="space-y-0.5 min-w-0 max-w-full">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/50 text-[10px] font-mono font-bold text-emerald-200">
                  TIER 0 · PREVIOUSLY TRACED MATCH (0 QUOTA USED)
                </span>
                <span className="text-xs font-mono text-emerald-300 font-semibold">
                  {localCacheMatch.similarityPercent}% 64-Bit dHash Match (Hamming Distance:{' '}
                  {localCacheMatch.minHammingDistance ?? localCacheMatch.bestHammingDistance ?? 0} ·{' '}
                  {localCacheMatch.matchedFramesCount} Frame
                  {localCacheMatch.matchedFramesCount === 1 ? '' : 's'})
                </span>
              </div>
              <p className="text-xs text-[#ECEAE4] break-words sm:truncate">
                Matched local IndexedDB fingerprint:{' '}
                <strong className="font-semibold text-white">
                  {localCacheMatch.entry.geminiReport?.likelyTitle ||
                    localCacheMatch.entry.likelyTitle ||
                    localCacheMatch.entry.videoFilename}
                </strong>{' '}
                <span className="text-[#A6A29A] font-mono break-all">
                  ({localCacheMatch.entry.videoFilename})
                </span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 max-w-full">
            {onViewCachedResults && (
              <button
                type="button"
                data-testid="tier0-view-cached-results-btn"
                onClick={onViewCachedResults}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-500 hover:bg-emerald-400 text-[#141311] text-xs font-semibold transition-colors cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>View Cached Results (0 Quota)</span>
              </button>
            )}
            {onForceFreshTrace && (
              <button
                type="button"
                data-testid="tier0-force-fresh-trace-btn"
                onClick={onForceFreshTrace}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#141311] hover:bg-[#2C2A26] border border-[#312F2B] hover:border-[#D97757] text-[#ECEAE4] text-xs font-mono transition-colors cursor-pointer"
              >
                <Search className="w-3.5 h-3.5 text-[#D97757]" />
                <span>Force Fresh Web Trace</span>
              </button>
            )}
          </div>
        </div>
      )}

      <div
        data-testid="live-streaming-pipeline-stepper"
        className="bg-[#22211E] border border-[#312F2B] rounded-lg p-4 sm:px-5 sm:py-4 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="px-2 py-0.5 rounded bg-[#D97757]/20 border border-[#D97757]/50 text-[10px] font-mono font-bold text-[#D97757]">
              HYBRID STREAMING ENGINE
            </span>
            <h3 className="text-xs sm:text-sm font-semibold text-[#ECEAE4]">
              Fast-First, Deep-on-Demand Search Pipeline
            </h3>
            <span
              data-testid="pipeline-stepper-elapsed-badge"
              className="px-2 py-0.5 rounded bg-[#141311] border border-[#312F2B] text-[11px] font-mono text-[#ECEAE4]"
            >
              Elapsed: <strong>{(effectivePipelineTelemetry.elapsedMs / 1000).toFixed(2)}s</strong>
            </span>
            <span
              data-testid="pipeline-stepper-quota-badge"
              className="px-2 py-0.5 rounded bg-[#141311] border border-emerald-500/40 text-[11px] font-mono text-emerald-300 font-semibold"
            >
              API Calls Consumed: {effectivePipelineTelemetry.apiCallsConsumed}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onChangeHybridSearchMode && (
              <div
                role="group"
                aria-label="Hybrid search mode selector"
                data-testid="dashboard-hybrid-mode-selector"
                className="inline-flex items-center gap-0.5 p-0.5 rounded-md bg-[#141311] border border-[#312F2B]"
              >
                {(
                  [
                    {
                      id: 'auto',
                      label: 'Auto',
                      title: 'Fast Pass + Auto-Escalate if confidence < 80%',
                    },
                    { id: 'fast', label: 'Fast', title: 'Tier 1 Fast Pass only (lowest quota)' },
                    {
                      id: 'deep',
                      label: 'Deep',
                      title: 'Full multi-engine forensic escalation immediately',
                    },
                  ] as const
                ).map((m) => {
                  const active = hybridSearchMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      title={m.title}
                      data-testid={`dashboard-hybrid-mode-${m.id}-btn`}
                      onClick={() => onChangeHybridSearchMode(m.id)}
                      className={`px-2.5 py-1 rounded-xs text-[11px] font-mono transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#D97757] text-[#141311] font-bold'
                          : 'text-[#A6A29A] hover:text-[#ECEAE4]'
                      }`}
                    >
                      {m.label}
                    </button>
                  );
                })}
              </div>
            )}

            {(effectivePipelineTelemetry.earlyExitTriggered ||
              geminiReport?.earlyExitTriggered ||
              hybridSearchMode === 'fast') &&
              onGoDeeperEscalation && (
                <button
                  type="button"
                  disabled={isSearching}
                  data-testid="go-deeper-anyway-btn"
                  onClick={onGoDeeperEscalation}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-[#141311] hover:bg-[#D97757] text-[#D97757] hover:text-[#141311] border border-[#D97757] text-xs font-mono font-semibold transition-colors cursor-pointer disabled:opacity-40"
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>Go Deeper Anyway (Tier 2 Escalation)</span>
                </button>
              )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {effectivePipelineTelemetry.stages.map((stage, sIdx) => {
            const isCompleted = stage.status === 'completed';
            const isRunning = stage.status === 'active' || (stage.status as string) === 'running';
            const isSkipped = stage.status === 'skipped';
            const stageElapsed = stage.elapsedMs ?? stage.durationMs ?? 0;
            const stageApiCalls = stage.apiCallsUsed ?? 0;
            return (
              <div
                key={stage.id}
                data-testid={`pipeline-stage-card-${stage.id}`}
                className={`p-3 rounded-md border flex flex-col justify-between gap-1.5 ${
                  isRunning
                    ? 'bg-[#D97757]/15 border-[#D97757] text-[#ECEAE4]'
                    : isCompleted
                      ? 'bg-[#141311] border-emerald-500/45 text-[#ECEAE4]'
                      : isSkipped
                        ? 'bg-[#141311]/70 border-[#2A2824] text-[#A6A29A]'
                        : 'bg-[#141311] border-[#2A2824] text-[#6E6A63]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-[10px] font-mono text-[#D97757] font-bold">
                      0{sIdx + 1}
                    </span>
                    <span className="text-xs font-semibold truncate">
                      {stage.shortLabel || stage.label}
                    </span>
                  </div>
                  <span
                    className={`px-1.5 py-0.2 rounded text-[9px] font-mono font-bold uppercase shrink-0 ${
                      isRunning
                        ? 'bg-[#D97757] text-[#141311]'
                        : isCompleted
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                          : isSkipped
                            ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                            : 'bg-[#22211E] text-[#6E6A63]'
                    }`}
                  >
                    {stage.status}
                  </span>
                </div>
                <p className="text-[11px] text-[#A6A29A] leading-snug line-clamp-2">
                  {stage.detailText || stage.detail}
                </p>
                <div className="pt-1 border-t border-[#2A2824] flex items-center justify-between text-[10px] font-mono text-[#A6A29A]">
                  <span>{stageElapsed > 0 ? `${stageElapsed}ms` : '0ms'}</span>
                  <span
                    className={
                      stageApiCalls > 0 ? 'text-[#D97757] font-semibold' : 'text-emerald-400'
                    }
                  >
                    {stageApiCalls} API call{stageApiCalls === 1 ? '' : 's'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        <div
          data-testid="serpapi-status-badge"
          className={`p-3.5 rounded-md border flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${
            activeSerpApiStatus.error
              ? 'bg-rose-950/30 border-rose-500/50'
              : activeSerpApiStatus.called
                ? 'bg-emerald-950/25 border-emerald-500/45'
                : 'bg-[#141311] border-[#312F2B]'
          }`}
        >
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                data-testid="serpapi-status-state-pill"
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded text-[11px] font-mono font-bold border ${
                  activeSerpApiStatus.error
                    ? 'bg-rose-500/20 border-rose-400 text-rose-200'
                    : activeSerpApiStatus.called
                      ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                      : 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                }`}
              >
                <ShieldCheck className="w-3 h-3 shrink-0" />
                <span>
                  {activeSerpApiStatus.error
                    ? 'FrameTrace Visual Engine · Notice'
                    : activeSerpApiStatus.called
                      ? `FrameTrace Visual Engine · ${rawVisualMatchesCount || lensMatchesCount} visual matches`
                      : 'FrameTrace Visual Engine · Ready'}
                </span>
              </span>

              {showDetailedTelemetry && (
                <span
                  data-testid="serpapi-status-telemetry-metrics"
                  className="text-xs font-mono text-[#ECEAE4] flex flex-wrap items-center gap-2"
                >
                  <span className="px-2 py-0.5 rounded bg-[#1A1917] border border-[#312F2B]">
                    providerUsed:{' '}
                    <strong className="text-emerald-300">
                      {activeSerpApiStatus.providerUsed || searchProviderPref}
                    </strong>
                  </span>
                  <span className="px-2 py-0.5 rounded bg-[#1A1917] border border-[#312F2B]">
                    configured: <strong>{String(activeSerpApiStatus.configured)}</strong>
                  </span>
                  <span className="px-2 py-0.5 rounded bg-[#1A1917] border border-[#312F2B]">
                    called: <strong>{String(activeSerpApiStatus.called)}</strong>
                  </span>
                  <span className="px-2 py-0.5 rounded bg-[#1A1917] border border-[#312F2B]">
                    callsMade:{' '}
                    <strong className="text-[#D97757]">{activeSerpApiStatus.callsMade}</strong>
                  </span>
                  <span className="px-2 py-0.5 rounded bg-[#1A1917] border border-[#312F2B]">
                    lensMatchesCount:{' '}
                    <strong className="text-emerald-300">
                      {activeSerpApiStatus.lensMatchesCount}
                    </strong>
                  </span>
                  <span className="px-2 py-0.5 rounded bg-[#1A1917] border border-[#312F2B]">
                    yandexMatchesCount:{' '}
                    <strong className="text-sky-300">
                      {activeSerpApiStatus.yandexMatchesCount}
                    </strong>
                  </span>
                  <span className="px-2 py-0.5 rounded bg-[#1A1917] border border-[#312F2B]">
                    yandexEnabled:{' '}
                    <strong
                      className={activeSerpApiStatus.enableYandex ? 'text-sky-300' : 'text-[#A6A29A]'}
                    >
                      {String(Boolean(activeSerpApiStatus.enableYandex))}
                    </strong>
                  </span>
                </span>
              )}
            </div>

            {showDetailedTelemetry && activeSerpApiStatus.yandexError && (
              <div
                data-testid="serpapi-status-yandex-error"
                className="px-2.5 py-1.5 rounded bg-amber-950/40 border border-amber-500/50 text-xs font-mono text-amber-200 flex items-center gap-2"
              >
                <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>
                  <strong>Global Index Notice:</strong> {activeSerpApiStatus.yandexError}
                </span>
              </div>
            )}

            {activeSerpApiStatus.error ? (
              <p
                data-testid="serpapi-status-error-text"
                className="text-xs font-mono text-rose-300 leading-snug"
              >
                Visual Engine Notice: {activeSerpApiStatus.error}
              </p>
            ) : (
              <p className="text-[11px] font-mono text-[#A6A29A]">
                FrameTrace Visual Engine · Multi-frame exact &amp; visual keyframe matching
                {enableYandex ? ' · Deep Global Index enabled' : ''}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              role="switch"
              aria-checked={enableYandex}
              data-testid="serpapi-enable-yandex-toggle"
              onClick={onToggleEnableYandex}
              title="Enable Deep Global Visual Index matching alongside primary visual lookup"
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-mono border transition-colors cursor-pointer ${
                enableYandex
                  ? 'bg-sky-500 border-sky-300 text-[#141311] font-bold'
                  : 'bg-[#1A1917] hover:bg-[#2C2A26] border-[#312F2B] text-[#A6A29A] hover:text-[#ECEAE4]'
              }`}
            >
              <span>Global Visual Index: {enableYandex ? 'ON' : 'OFF'}</span>
            </button>

            <button
              type="button"
              data-testid="serpapi-open-settings-btn"
              onClick={onOpenSettings}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#1A1917] hover:bg-[#2C2A26] border border-[#312F2B] text-xs font-mono text-[#ECEAE4] transition-colors cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5 text-[#D97757]" />
              <span>Engine Settings</span>
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
