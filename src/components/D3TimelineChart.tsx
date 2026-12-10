import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import {
  AggregatedLensMatch,
  ExtractedFrame,
  FullVideoAnomalyTimelineHeatmap,
} from '../types/frametrace';
import { formatTimestamp, parseFormattedTimestampToSeconds } from '../utils/frameMath';

interface D3TimelineChartProps {
  matches: AggregatedLensMatch[];
  frames: ExtractedFrame[];
  videoDuration: number;
  onSeekToTimestamp?: (seconds: number) => void;
  anomalyHeatmap?: FullVideoAnomalyTimelineHeatmap;
}

export const D3TimelineChart: React.FC<D3TimelineChartProps> = ({
  matches,
  frames,
  videoDuration,
  onSeekToTimestamp,
  anomalyHeatmap,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hoveredHitInfo, setHoveredHitInfo] = useState<string | null>(null);
  const onSeekToTimestampRef = useRef(onSeekToTimestamp);
  onSeekToTimestampRef.current = onSeekToTimestamp;

  const displayedMatches = useMemo(() => matches.slice(0, 6), [matches]);

  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl || displayedMatches.length === 0) return;

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();

    const width = 820;
    const rowHeight = 32;
    const margin = { top: 36, right: 32, bottom: 32, left: 210 };
    const height = margin.top + displayedMatches.length * rowHeight + margin.bottom;

    svg.attr('viewBox', `0 0 ${width} ${height}`);

    // Compute maximum timestamp across video duration, extracted frames, and matched timestamps
    const allMatchSeconds = displayedMatches.flatMap((m) =>
      m.matchedTimestamps.map((ts) => parseFormattedTimestampToSeconds(ts))
    );
    const allFrameSeconds = frames.map((f) => f.timestamp);
    const maxSec = Math.max(
      videoDuration || 10,
      anomalyHeatmap?.totalDurationSeconds || 10,
      ...allMatchSeconds,
      ...allFrameSeconds,
      5
    );

    const xScale = d3
      .scaleLinear()
      .domain([0, maxSec])
      .range([margin.left, width - margin.right]);

    const yScale = d3
      .scaleBand<string>()
      .domain(displayedMatches.map((m) => m.normalizedUrl))
      .range([margin.top, height - margin.bottom])
      .padding(0.32);

    // Overlay AI Anomaly synthetic manipulation hotspot bands on the full timeline background
    if (anomalyHeatmap && anomalyHeatmap.bins.length > 0) {
      const hotspotBins = anomalyHeatmap.bins.filter((b) => b.isHotspot);
      const anomalyLayer = svg.append('g').attr('class', 'anomaly-hotspot-bands');
      anomalyLayer
        .selectAll('rect.anomaly-band')
        .data(hotspotBins)
        .join('rect')
        .attr('class', 'anomaly-band')
        .attr('x', (d) => xScale(d.startTime))
        .attr('y', margin.top - 4)
        .attr('width', (d) => Math.max(4, xScale(d.endTime) - xScale(d.startTime)))
        .attr('height', height - margin.top - margin.bottom + 8)
        .attr('rx', 2)
        .attr('fill', (d) =>
          d.severity === 'critical_hotspot'
            ? 'rgba(244, 63, 94, 0.20)'
            : 'rgba(245, 158, 11, 0.14)'
        )
        .attr('stroke', (d) =>
          d.severity === 'critical_hotspot'
            ? 'rgba(244, 63, 94, 0.45)'
            : 'rgba(245, 158, 11, 0.35)'
        )
        .attr('stroke-width', 0.75);
    }

    // Draw background horizontal track lines for each URL match
    svg
      .append('g')
      .selectAll('line.track-line')
      .data(displayedMatches)
      .join('line')
      .attr('class', 'track-line')
      .attr('x1', margin.left)
      .attr('x2', width - margin.right)
      .attr('y1', (d) => (yScale(d.normalizedUrl) || 0) + yScale.bandwidth() / 2)
      .attr('y2', (d) => (yScale(d.normalizedUrl) || 0) + yScale.bandwidth() / 2)
      .attr('stroke', '#312F2B')
      .attr('stroke-width', 1.5);

    // Draw vertical dashed guide lines for all extracted keyframe timestamps
    const sortedFrames = [...frames].sort((a, b) => a.timestamp - b.timestamp);
    const frameTimePoints: Array<{ seconds: number; label: string; staggerRow: number }> = [];
    for (let i = 0; i < sortedFrames.length; i++) {
      const f = sortedFrames[i];
      const prev = frameTimePoints[i - 1];
      const isCloseToPrev =
        prev && Math.abs(xScale(f.timestamp) - xScale(prev.seconds)) < 48;
      const staggerRow = isCloseToPrev && prev.staggerRow === 0 ? 1 : 0;
      frameTimePoints.push({
        seconds: f.timestamp,
        label: f.formattedTime,
        staggerRow,
      });
    }

    const frameGuides = svg.append('g').attr('class', 'keyframe-guides');

    frameGuides
      .selectAll('line.keyframe-tick')
      .data(frameTimePoints)
      .join('line')
      .attr('class', 'keyframe-tick')
      .attr('x1', (d) => xScale(d.seconds))
      .attr('x2', (d) => xScale(d.seconds))
      .attr('y1', (d) => (d.staggerRow === 1 ? margin.top - 18 : margin.top - 8))
      .attr('y2', height - margin.bottom)
      .attr('stroke', '#44413B')
      .attr('stroke-dasharray', '3,3')
      .attr('stroke-width', 1);

    frameGuides
      .selectAll('text.keyframe-top-label')
      .data(frameTimePoints)
      .join('text')
      .attr('class', 'keyframe-top-label')
      .attr('x', (d) => xScale(d.seconds))
      .attr('y', (d) => (d.staggerRow === 1 ? margin.top - 22 : margin.top - 11))
      .attr('text-anchor', 'middle')
      .attr('fill', '#A6A29A')
      .attr('font-family', 'IBM Plex Mono, monospace')
      .attr('font-size', '9.5px')
      .text((d) => d.label);

    // Left Y-axis URL labels (Domain + hit ratio)
    const yLabels = svg.append('g').attr('class', 'y-axis-labels');

    yLabels
      .selectAll('text.match-label')
      .data(displayedMatches)
      .join('text')
      .attr('class', 'match-label')
      .attr('x', margin.left - 12)
      .attr('y', (d) => (yScale(d.normalizedUrl) || 0) + yScale.bandwidth() / 2 + 3.5)
      .attr('text-anchor', 'end')
      .attr('fill', '#ECEAE4')
      .attr('font-family', 'IBM Plex Mono, monospace')
      .attr('font-size', '10.5px')
      .text((d) => {
        const cleanDomain = d.domain.length > 18 ? `${d.domain.slice(0, 17)}…` : d.domain;
        return `${cleanDomain} (${d.hits}/${d.totalFrames})`;
      });

    // Plot connecting span bars and hit circles for each URL match across the timeline
    displayedMatches.forEach((match) => {
      const centerY = (yScale(match.normalizedUrl) || 0) + yScale.bandwidth() / 2;
      const pts = match.matchedTimestamps
        .map((ts) => ({
          formatted: ts,
          seconds: parseFormattedTimestampToSeconds(ts),
        }))
        .sort((a, b) => a.seconds - b.seconds);

      if (pts.length > 1) {
        svg
          .append('line')
          .attr('class', 'match-span-bar')
          .attr('x1', xScale(pts[0].seconds))
          .attr('x2', xScale(pts[pts.length - 1].seconds))
          .attr('y1', centerY)
          .attr('y2', centerY)
          .attr('stroke', '#D97757')
          .attr('stroke-width', 3)
          .attr('stroke-opacity', 0.45);
      }

      const nodes = svg
        .append('g')
        .selectAll('circle.match-hit-node')
        .data(pts)
        .join('circle')
        .attr('class', 'match-hit-node')
        .attr('cx', (d) => xScale(d.seconds))
        .attr('cy', centerY)
        .attr('r', 5.5)
        .attr('fill', '#D97757')
        .attr('stroke', '#1A1917')
        .attr('stroke-width', 1.75)
        .style('cursor', onSeekToTimestampRef.current ? 'pointer' : 'default')
        .on('mouseenter', function (_event, d) {
          d3.select(this).attr('r', 7.5).attr('stroke', '#ECEAE4');
          const nextInfo = `${match.domain} (${match.hits}/${match.totalFrames} frames) · Matched at TC ${d.formatted}`;
          setHoveredHitInfo((prev) => (prev === nextInfo ? prev : nextInfo));
        })
        .on('mouseleave', function () {
          d3.select(this).attr('r', 5.5).attr('stroke', '#1A1917');
          setHoveredHitInfo((prev) => (prev === null ? prev : null));
        })
        .on('click', (_event, d) => {
          if (onSeekToTimestampRef.current) {
            onSeekToTimestampRef.current(d.seconds);
          }
        });

      nodes
        .append('title')
        .text(
          (d) =>
            `${match.title} (${match.domain}) — Matched keyframe at ${d.formatted}`
        );
    });

    // Bottom X-axis timeline ticks in MM:SS.t
    const xAxis = d3
      .axisBottom(xScale)
      .ticks(6)
      .tickSize(4)
      .tickFormat((val) => formatTimestamp(Number(val)));

    const xAxisGroup = svg
      .append('g')
      .attr('transform', `translate(0, ${height - margin.bottom})`)
      .call(xAxis);

    xAxisGroup.select('.domain').attr('stroke', '#312F2B');
    xAxisGroup.selectAll('.tick line').attr('stroke', '#44413B');
    xAxisGroup
      .selectAll('.tick text')
      .attr('fill', '#A6A29A')
      .attr('font-family', 'IBM Plex Mono, monospace')
      .attr('font-size', '9.5px');
  }, [displayedMatches, frames, videoDuration, anomalyHeatmap]);

  if (displayedMatches.length === 0) {
    return null;
  }

  return (
    <div
      data-testid="d3-timeline-distribution-chart"
      className="px-3.5 sm:px-6 py-3 sm:py-4 border-b border-[#312F2B] bg-[#1A1917]/60"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-2 text-xs font-mono text-[#A6A29A]">
          <span className="text-[#ECEAE4] font-medium">
            TIMELINE MATCH DISTRIBUTION (D3.JS)
          </span>
          <span aria-hidden="true">·</span>
          <span className={hoveredHitInfo ? 'text-[#D97757]' : ''}>
            {hoveredHitInfo || 'Temporal keyframe hit density per URL match (click node to scrub)'}
          </span>
        </div>
        <div className="flex items-center gap-3 text-[11px] font-mono text-[#A6A29A]">
          {anomalyHeatmap && anomalyHeatmap.hotspotBinsCount > 0 && (
            <>
              <span className="inline-flex items-center gap-1.5 text-rose-300">
                <span className="w-2.5 h-2.5 rounded-xs bg-rose-500/45 border border-rose-400 inline-block" />
                <span>AI Anomaly Hotspot Zone</span>
              </span>
              <span aria-hidden="true">·</span>
            </>
          )}
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#D97757] inline-block" />
            <span>Matched Keyframe Timestamp</span>
          </span>
          <span aria-hidden="true">·</span>
          <span>Dashed ticks = Extracted frames</span>
        </div>
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          ref={svgRef}
          role="img"
          aria-label="D3 timeline chart showing frame match distribution across video duration for each URL match"
          className="w-full h-auto min-w-[560px] max-h-[250px]"
        />
      </div>
    </div>
  );
};

