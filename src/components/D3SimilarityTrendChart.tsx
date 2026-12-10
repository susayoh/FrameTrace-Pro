import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Crosshair,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import {
  AggregatedLensMatch,
  AiSimilarityTimelinePoint,
  ExtractedFrame,
  GeminiDetectiveReport,
} from '../types/frametrace';
import { computeAiSimilarityTimelineTrend, formatTimestamp } from '../utils/frameMath';

interface D3SimilarityTrendChartProps {
  frames: ExtractedFrame[];
  videoDuration: number;
  geminiReport: GeminiDetectiveReport | null;
  lensMatches: AggregatedLensMatch[];
  confidenceThreshold?: number;
  currentPlayerTime?: number;
  onSeekToTimestamp?: (timestamp: number) => void;
}

export const D3SimilarityTrendChart: React.FC<D3SimilarityTrendChartProps> = ({
  frames,
  videoDuration,
  geminiReport,
  lensMatches,
  confidenceThreshold = 58,
  currentPlayerTime = 0,
  onSeekToTimestamp,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [selectedReferenceFrameId, setSelectedReferenceFrameId] = useState<string | null>(null);
  const [hoveredPoint, setHoveredPoint] = useState<AiSimilarityTimelinePoint | null>(null);
  const [showSimilarityLine, setShowSimilarityLine] = useState(true);
  const [showAuthenticityTrendLine, setShowAuthenticityTrendLine] = useState(true);
  const onSeekToTimestampRef = useRef(onSeekToTimestamp);
  onSeekToTimestampRef.current = onSeekToTimestamp;

  const sortedFrames = useMemo(
    () => [...frames].sort((a, b) => a.timestamp - b.timestamp),
    [frames]
  );

  const activeReferenceFrameId = useMemo(() => {
    if (
      selectedReferenceFrameId &&
      sortedFrames.some((f) => f.id === selectedReferenceFrameId)
    ) {
      return selectedReferenceFrameId;
    }
    return sortedFrames[0]?.id || null;
  }, [selectedReferenceFrameId, sortedFrames]);

  const trendSeries = useMemo(
    () =>
      computeAiSimilarityTimelineTrend({
        frames: sortedFrames,
        videoDuration,
        referenceFrameId: activeReferenceFrameId,
        geminiReport,
        lensMatches,
        confidenceThreshold,
        sampleSteps: 32,
      }),
    [
      sortedFrames,
      videoDuration,
      activeReferenceFrameId,
      geminiReport,
      lensMatches,
      confidenceThreshold,
    ]
  );

  useEffect(() => {
    if (!svgRef.current || trendSeries.points.length === 0) return;

    const svg = d3.select(svgRef.current);
    svg.selectAll('*').remove();

    const width = 820;
    const height = 240;
    const margin = { top: 22, right: 28, bottom: 38, left: 46 };
    const innerWidth = width - margin.left - margin.right;
    const innerHeight = height - margin.top - margin.bottom;

    const g = svg
      .attr('viewBox', `0 0 ${width} ${height}`)
      .append('g')
      .attr('transform', `translate(${margin.left},${margin.top})`);

    const xScale = d3
      .scaleLinear()
      .domain([0, Math.max(1, trendSeries.totalDurationSeconds)])
      .range([0, innerWidth]);

    const yScale = d3.scaleLinear().domain([0, 100]).range([innerHeight, 0]);

    // Horizontal grid lines (25%, 50%, 75%, 100%)
    const yTicks = [25, 50, 75, 100];
    g.selectAll('.grid-line')
      .data(yTicks)
      .enter()
      .append('line')
      .attr('class', 'grid-line')
      .attr('x1', 0)
      .attr('x2', innerWidth)
      .attr('y1', (d) => yScale(d))
      .attr('y2', (d) => yScale(d))
      .attr('stroke', '#2A2824')
      .attr('stroke-dasharray', '3,3');

    g.selectAll('.grid-label')
      .data(yTicks)
      .enter()
      .append('text')
      .attr('class', 'grid-label')
      .attr('x', -8)
      .attr('y', (d) => yScale(d) + 3)
      .attr('text-anchor', 'end')
      .attr('fill', '#7A766E')
      .attr('font-size', '10px')
      .attr('font-family', 'IBM Plex Mono, monospace')
      .text((d) => `${d}%`);

    // Authenticity confidence warning threshold band
    const authThresholdY = yScale(Math.max(20, 100 - confidenceThreshold * 0.65));
    g.append('line')
      .attr('x1', 0)
      .attr('x2', innerWidth)
      .attr('y1', authThresholdY)
      .attr('y2', authThresholdY)
      .attr('stroke', 'rgba(244, 63, 94, 0.45)')
      .attr('stroke-width', 1)
      .attr('stroke-dasharray', '4,4');

    // Gradient definitions
    const defs = svg.append('defs');
    const simAreaGrad = defs
      .append('linearGradient')
      .attr('id', 'ai-similarity-area-grad')
      .attr('x1', '0%')
      .attr('y1', '0%')
      .attr('x2', '0%')
      .attr('y2', '100%');
    simAreaGrad
      .append('stop')
      .attr('offset', '0%')
      .attr('stop-color', '#38BDF8')
      .attr('stop-opacity', 0.28);
    simAreaGrad
      .append('stop')
      .attr('offset', '100%')
      .attr('stop-color', '#38BDF8')
      .attr('stop-opacity', 0.02);

    const authAreaGrad = defs
      .append('linearGradient')
      .attr('id', 'ai-authenticity-area-grad')
      .attr('x1', '0%')
      .attr('y1', '0%')
      .attr('x2', '0%')
      .attr('y2', '100%');
    authAreaGrad
      .append('stop')
      .attr('offset', '0%')
      .attr('stop-color', '#10B981')
      .attr('stop-opacity', 0.22);
    authAreaGrad
      .append('stop')
      .attr('offset', '100%')
      .attr('stop-color', '#10B981')
      .attr('stop-opacity', 0.01);

    // Highlight flagged anomaly dip regions on the timeline background
    trendSeries.points
      .filter((pt) => pt.isFlaggedAnomaly)
      .forEach((flaggedPt) => {
        const cx = xScale(flaggedPt.timestamp);
        const bandWidth = Math.max(18, innerWidth * 0.045);
        g.append('rect')
          .attr('x', Math.max(0, cx - bandWidth / 2))
          .attr('y', 0)
          .attr('width', Math.min(bandWidth, innerWidth - Math.max(0, cx - bandWidth / 2)))
          .attr('height', innerHeight)
          .attr('fill', 'rgba(244, 63, 94, 0.11)')
          .attr('rx', 3);
      });

    // 1. AI Similarity Score Area & Line (Cyan / Sky)
    if (showSimilarityLine) {
      const simArea = d3
        .area<AiSimilarityTimelinePoint>()
        .x((d) => xScale(d.timestamp))
        .y0(innerHeight)
        .y1((d) => yScale(d.aiSimilarityScore))
        .curve(d3.curveMonotoneX);

      g.append('path')
        .datum(trendSeries.points)
        .attr('fill', 'url(#ai-similarity-area-grad)')
        .attr('d', simArea);

      const simLine = d3
        .line<AiSimilarityTimelinePoint>()
        .x((d) => xScale(d.timestamp))
        .y((d) => yScale(d.aiSimilarityScore))
        .curve(d3.curveMonotoneX);

      g.append('path')
        .datum(trendSeries.points)
        .attr('data-testid', 'd3-ai-similarity-score-line')
        .attr('fill', 'none')
        .attr('stroke', '#38BDF8')
        .attr('stroke-width', 2.5)
        .attr('d', simLine);
    }

    // 2. AI Authenticity Confidence Trend Line across segments (Emerald / Amber trend curve)
    if (showAuthenticityTrendLine && trendSeries.trendCurve.length > 0) {
      const authArea = d3
        .area<(typeof trendSeries.trendCurve)[number]>()
        .x((d) => xScale(d.timestamp))
        .y0(innerHeight)
        .y1((d) => yScale(d.authenticityTrendConfidence))
        .curve(d3.curveBasis);

      g.append('path')
        .datum(trendSeries.trendCurve)
        .attr('fill', 'url(#ai-authenticity-area-grad)')
        .attr('d', authArea);

      const authTrendLine = d3
        .line<(typeof trendSeries.trendCurve)[number]>()
        .x((d) => xScale(d.timestamp))
        .y((d) => yScale(d.authenticityTrendConfidence))
        .curve(d3.curveBasis);

      g.append('path')
        .datum(trendSeries.trendCurve)
        .attr('data-testid', 'd3-ai-authenticity-trend-line')
        .attr('fill', 'none')
        .attr('stroke', '#10B981')
        .attr('stroke-width', 2.25)
        .attr('stroke-dasharray', '6,3')
        .attr('d', authTrendLine);
    }

    // Live Video Playhead Indicator Line
    if (
      Number.isFinite(currentPlayerTime) &&
      currentPlayerTime >= 0 &&
      currentPlayerTime <= trendSeries.totalDurationSeconds
    ) {
      const playheadX = xScale(currentPlayerTime);
      g.append('line')
        .attr('x1', playheadX)
        .attr('x2', playheadX)
        .attr('y1', -4)
        .attr('y2', innerHeight)
        .attr('stroke', '#D97757')
        .attr('stroke-width', 1.5);

      g.append('circle')
        .attr('cx', playheadX)
        .attr('cy', -4)
        .attr('r', 3.5)
        .attr('fill', '#D97757');
    }

    // Keyframe Data Nodes for AI Similarity Score
    if (showSimilarityLine) {
      g.selectAll('.sim-node')
        .data(trendSeries.points)
        .enter()
        .append('circle')
        .attr('class', 'sim-node')
        .attr('cx', (d) => xScale(d.timestamp))
        .attr('cy', (d) => yScale(d.aiSimilarityScore))
        .attr('r', (d) => (d.isReferenceFrame ? 6 : 4.5))
        .attr('fill', (d) => (d.isReferenceFrame ? '#F59E0B' : '#38BDF8'))
        .attr('stroke', '#141311')
        .attr('stroke-width', 1.8)
        .style('cursor', 'pointer')
        .on('mouseenter', (_, d) =>
          setHoveredPoint((prev) => (prev?.frameId === d.frameId ? prev : d))
        )
        .on('Click', (_, d) => {
          setHoveredPoint((prev) => (prev?.frameId === d.frameId ? prev : d));
          if (onSeekToTimestampRef.current) onSeekToTimestampRef.current(d.timestamp);
        })
        .on('click', (_, d) => {
          setHoveredPoint((prev) => (prev?.frameId === d.frameId ? prev : d));
          if (onSeekToTimestampRef.current) onSeekToTimestampRef.current(d.timestamp);
        });
    }

    // Keyframe Data Nodes for AI Authenticity Confidence (with crimson alert rings on flagged frames)
    if (showAuthenticityTrendLine) {
      g.selectAll('.auth-node')
        .data(trendSeries.points)
        .enter()
        .append('circle')
        .attr('class', 'auth-node')
        .attr('cx', (d) => xScale(d.timestamp))
        .attr('cy', (d) => yScale(d.aiAuthenticityConfidence))
        .attr('r', (d) => (d.isFlaggedAnomaly ? 5.5 : 4))
        .attr('fill', (d) => (d.isFlaggedAnomaly ? '#F43F5E' : '#10B981'))
        .attr('stroke', (d) => (d.isFlaggedAnomaly ? '#FFE4E6' : '#141311'))
        .attr('stroke-width', 1.6)
        .style('cursor', 'pointer')
        .on('mouseenter', (_, d) =>
          setHoveredPoint((prev) => (prev?.frameId === d.frameId ? prev : d))
        )
        .on('click', (_, d) => {
          setHoveredPoint((prev) => (prev?.frameId === d.frameId ? prev : d));
          if (onSeekToTimestampRef.current) onSeekToTimestampRef.current(d.timestamp);
        });
    }

    // X-axis timeline ticks (0%, 25%, 50%, 75%, 100% of video duration)
    const timeTicks = [
      0,
      trendSeries.totalDurationSeconds * 0.25,
      trendSeries.totalDurationSeconds * 0.5,
      trendSeries.totalDurationSeconds * 0.75,
      trendSeries.totalDurationSeconds,
    ];

    g.append('line')
      .attr('x1', 0)
      .attr('x2', innerWidth)
      .attr('y1', innerHeight)
      .attr('y2', innerHeight)
      .attr('stroke', '#3E3B36');

    g.selectAll('.x-tick-label')
      .data(timeTicks)
      .enter()
      .append('text')
      .attr('class', 'x-tick-label')
      .attr('x', (d) => xScale(d))
      .attr('y', innerHeight + 20)
      .attr('text-anchor', (_, i) =>
        i === 0 ? 'start' : i === timeTicks.length - 1 ? 'end' : 'middle'
      )
      .attr('fill', '#A6A29A')
      .attr('font-size', '10px')
      .attr('font-family', 'IBM Plex Mono, monospace')
      .text((d) => formatTimestamp(d));
  }, [
    trendSeries,
    showSimilarityLine,
    showAuthenticityTrendLine,
    currentPlayerTime,
    confidenceThreshold,
  ]);

  const activePoint =
    hoveredPoint ||
    trendSeries.minAuthenticityPoint ||
    trendSeries.points[0] ||
    null;

  return (
    <section
      data-testid="results-ai-similarity-trend-chart"
      className="bg-[#22211E] border border-[#312F2B] rounded-lg p-3.5 sm:p-5 space-y-3.5 sm:space-y-4"
    >
      {/* Header & Controls */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="p-2 rounded-md bg-sky-500/15 border border-sky-500/40 text-sky-400 shrink-0">
            <TrendingUp className="w-4 h-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-serif-editorial font-semibold text-[#ECEAE4]">
                AI Similarity Score &amp; AI Authenticity Confidence Trend Over Video Timeline
              </h3>
              <span
                data-testid="similarity-trend-status-badge"
                className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${
                  trendSeries.trendStatusLabel === 'Stable Authenticity'
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                    : 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                }`}
              >
                {trendSeries.trendStatusLabel.toUpperCase()} · AVG SIMILARITY{' '}
                {trendSeries.averageSimilarityScore}% · AUTHENTICITY{' '}
                {trendSeries.averageAuthenticityConfidence}%
              </span>
            </div>
            <p className="text-xs text-[#A6A29A] mt-0.5">
              Plots per-keyframe <strong className="text-sky-300">AI Similarity Score</strong>{' '}
              (pixel-difference consistency against Reference Frame #
              {String(trendSeries.referenceFrameNumber).padStart(2, '0')} @{' '}
              {trendSeries.referenceFormattedTime}) alongside a continuous{' '}
              <strong className="text-emerald-300">AI Authenticity Confidence trend line</strong>{' '}
              across the entire{' '}
              <span className="font-mono text-[#ECEAE4]">
                00:00.0 – {trendSeries.formattedDuration}
              </span>{' '}
              timeline.
            </p>
          </div>
        </div>

        {/* Reference Frame Picker & Series Toggles */}
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[#A6A29A] bg-[#141311] border border-[#312F2B] rounded px-2.5 py-1">
            <Crosshair className="w-3 h-3 text-amber-400 shrink-0" />
            <span>Ref Source:</span>
            <select
              data-testid="similarity-trend-reference-select"
              value={trendSeries.referenceFrameId}
              onChange={(e) => setSelectedReferenceFrameId(e.target.value)}
              className="bg-transparent text-[#ECEAE4] font-semibold focus:outline-none cursor-pointer"
            >
              {sortedFrames.map((f, idx) => (
                <option key={f.id} value={f.id} className="bg-[#1A1917] text-[#ECEAE4]">
                  Frame #{String(idx + 1).padStart(2, '0')} ({f.formattedTime})
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            data-testid="toggle-similarity-line-btn"
            aria-pressed={showSimilarityLine}
            onClick={() => setShowSimilarityLine((v) => !v)}
            className={`px-2.5 py-1 rounded text-[11px] font-mono border transition-colors cursor-pointer ${
              showSimilarityLine
                ? 'bg-sky-500/20 border-sky-400/60 text-sky-200 font-semibold'
                : 'bg-[#141311] border-[#312F2B] text-[#7A766E]'
            }`}
          >
            AI Similarity Score ({trendSeries.averageSimilarityScore}%)
          </button>

          <button
            type="button"
            data-testid="toggle-authenticity-trend-line-btn"
            aria-pressed={showAuthenticityTrendLine}
            onClick={() => setShowAuthenticityTrendLine((v) => !v)}
            className={`px-2.5 py-1 rounded text-[11px] font-mono border transition-colors cursor-pointer ${
              showAuthenticityTrendLine
                ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200 font-semibold'
                : 'bg-[#141311] border-[#312F2B] text-[#7A766E]'
            }`}
          >
            AI Authenticity Trend ({trendSeries.averageAuthenticityConfidence}%)
          </button>
        </div>
      </div>

      {/* D3 Line Chart Canvas */}
      <div className="p-3.5 rounded-md bg-[#161513] border border-[#312F2B] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[#A6A29A]">
          <span>
            TIMELINE SIMILARITY &amp; AUTHENTICITY CURVE (00:00.0 → {trendSeries.formattedDuration})
          </span>
          <div className="flex flex-wrap items-center gap-3.5">
            <span className="inline-flex items-center gap-1.5 text-sky-300">
              <span className="w-3 h-0.5 bg-sky-400 inline-block" />
              <span>AI Similarity Score (Pixel-Diff vs Ref)</span>
            </span>
            <span className="inline-flex items-center gap-1.5 text-emerald-300">
              <span className="w-3 h-0.5 border-b-2 border-dashed border-emerald-400 inline-block" />
              <span>AI Authenticity Confidence Trend</span>
            </span>
            <span className="inline-flex items-center gap-1.5 text-amber-300">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400 inline-block" />
              <span>Reference Source Frame</span>
            </span>
            <span className="inline-flex items-center gap-1.5 text-rose-300">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block" />
              <span>Anomaly Confidence Dip</span>
            </span>
          </div>
        </div>

        <div className="w-full overflow-x-auto">
          <svg
            ref={svgRef}
            data-testid="d3-similarity-trend-svg"
            className="w-full h-56 select-none"
          />
        </div>

        {/* Interactive Segment & Keyframe Node Buttons for Direct Scrubbing */}
        <div
          data-testid="similarity-trend-keyframe-pills"
          className="flex flex-wrap items-center gap-1.5 pt-1"
        >
          {trendSeries.points.map((pt) => {
            const isSelected = activePoint?.frameId === pt.frameId;
            return (
              <button
                key={pt.frameId}
                type="button"
                data-testid={`similarity-trend-node-btn-${pt.frameIndex}`}
                onMouseEnter={() => setHoveredPoint(pt)}
                onClick={() => {
                  setHoveredPoint(pt);
                  if (onSeekToTimestamp) onSeekToTimestamp(pt.timestamp);
                }}
                className={`px-2.5 py-1 rounded text-[11px] font-mono border transition-all flex items-center gap-1.5 cursor-pointer ${
                  pt.isReferenceFrame
                    ? 'bg-amber-500/20 border-amber-400/70 text-amber-200 font-semibold'
                    : pt.isFlaggedAnomaly
                      ? 'bg-rose-500/20 border-rose-400/70 text-rose-200'
                      : isSelected
                        ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                        : 'bg-[#1A1917] hover:bg-[#2C2A26] border-[#312F2B] text-[#ECEAE4]'
                }`}
              >
                {pt.isFlaggedAnomaly ? (
                  <AlertTriangle className="w-3 h-3 text-rose-400 shrink-0" />
                ) : pt.isReferenceFrame ? (
                  <Crosshair className="w-3 h-3 text-amber-400 shrink-0" />
                ) : (
                  <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
                )}
                <span>
                  #{String(pt.frameNumber).padStart(2, '0')} {pt.formattedTime}
                </span>
                <span className="text-sky-300 font-bold">{pt.aiSimilarityScore}% sim</span>
                <span className="text-[#6E6A63]">·</span>
                <span
                  className={
                    pt.isFlaggedAnomaly ? 'text-rose-300 font-bold' : 'text-emerald-300 font-bold'
                  }
                >
                  {pt.aiAuthenticityConfidence}% auth
                </span>
              </button>
            );
          })}
        </div>

        {/* Active Node Telemetry Bar */}
        {activePoint && (
          <div
            data-testid="similarity-trend-active-readout"
            className="px-3.5 py-2.5 rounded bg-[#1A1917] border border-[#312F2B] flex flex-wrap items-center justify-between gap-2 text-xs font-mono"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-sky-500/20 border border-sky-400/50 text-sky-200 text-[10px] font-bold">
                FRAME #{String(activePoint.frameNumber).padStart(2, '0')} @ TC{' '}
                {activePoint.formattedTime}
              </span>
              <span className="text-[#ECEAE4] font-semibold">{activePoint.frameLabel}</span>
              <span className="text-[#6E6A63]">·</span>
              <span className="text-[#A6A29A]">{activePoint.modificationStatus}</span>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[11px]">
              <span className="text-sky-300">
                AI Similarity: <strong>{activePoint.aiSimilarityScore}%</strong> (Δ{' '}
                {activePoint.pixelDiffPercentage}% px)
              </span>
              <span className="text-emerald-300">
                AI Authenticity Confidence: <strong>{activePoint.aiAuthenticityConfidence}%</strong>
              </span>
              <span
                className={
                  activePoint.isFlaggedAnomaly ? 'text-rose-300 font-bold' : 'text-[#A6A29A]'
                }
              >
                Anomaly Risk: <strong>{activePoint.anomalyRiskScore}%</strong>
              </span>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
