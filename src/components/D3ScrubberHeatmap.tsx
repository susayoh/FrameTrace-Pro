import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { AggregatedLensMatch, ExtractedFrame, HeatmapSegment } from '../types/frametrace';
import { computeVisualSimilarityHeatmap, formatTimestamp } from '../utils/frameMath';

interface D3ScrubberHeatmapProps {
  videoDuration: number;
  currentPlayerTime: number;
  lensMatches: AggregatedLensMatch[];
  frames: ExtractedFrame[];
  onSeekToTimestamp: (seconds: number) => void;
}

export const D3ScrubberHeatmap: React.FC<D3ScrubberHeatmapProps> = ({
  videoDuration,
  currentPlayerTime,
  lensMatches,
  frames,
  onSeekToTimestamp,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hoveredSegment, setHoveredSegment] = useState<HeatmapSegment | null>(null);
  const onSeekToTimestampRef = useRef(onSeekToTimestamp);
  onSeekToTimestampRef.current = onSeekToTimestamp;

  const segments = useMemo(
    () =>
      computeVisualSimilarityHeatmap({
        videoDuration,
        lensMatches,
        frames,
        binCount: 36,
      }),
    [videoDuration, lensMatches, frames]
  );

  const peakSegment = useMemo(() => {
    if (segments.length === 0) return null;
    return segments.reduce(
      (best, curr) => (curr.similarityScore > best.similarityScore ? curr : best),
      segments[0]
    );
  }, [segments]);

  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl || segments.length === 0) return;

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();

    const width = 680;
    const height = 42;
    const margin = { top: 6, right: 8, bottom: 14, left: 8 };
    const trackHeight = height - margin.top - margin.bottom;

    svg.attr('viewBox', `0 0 ${width} ${height}`);

    const maxSec = Math.max(
      videoDuration || 10,
      segments[segments.length - 1]?.endTime || 10,
      1
    );

    const xScale = d3
      .scaleLinear()
      .domain([0, maxSec])
      .range([margin.left, width - margin.right]);

    // Warm editorial forensic heatmap palette (low charcoal -> deep ember -> terracotta -> bright amber peak)
    const colorInterpolator = d3.interpolateRgbBasis([
      '#24221F',
      '#472B21',
      '#7D3E28',
      '#B85B3B',
      '#D97757',
      '#F59E0B',
    ]);
    const colorScale = (score: number) =>
      colorInterpolator(Math.max(0, Math.min(1, score / 100)));

    const cellGap = 1.5;
    const cellsGroup = svg.append('g').attr('class', 'heatmap-cells');

    cellsGroup
      .selectAll('rect.heatmap-segment')
      .data(segments)
      .join('rect')
      .attr('class', 'heatmap-segment')
      .attr('x', (d) => xScale(d.startTime) + cellGap / 2)
      .attr('y', margin.top)
      .attr('width', (d) =>
        Math.max(2, xScale(d.endTime) - xScale(d.startTime) - cellGap)
      )
      .attr('height', trackHeight)
      .attr('rx', 2)
      .attr('fill', (d) => colorScale(d.similarityScore))
      .attr('stroke', (d) =>
        d.similarityScore >= 85 ? 'rgba(245, 158, 11, 0.55)' : '#2C2A26'
      )
      .attr('stroke-width', (d) => (d.similarityScore >= 85 ? 1 : 0.6))
      .style('cursor', 'pointer')
      .on('mouseenter', function (_event, d) {
        d3.select(this)
          .attr('stroke', '#ECEAE4')
          .attr('stroke-width', 1.4);
        setHoveredSegment((prev) => (prev?.startTime === d.startTime ? prev : d));
      })
      .on('mouseleave', function (_event, d) {
        d3.select(this)
          .attr(
            'stroke',
            d.similarityScore >= 85 ? 'rgba(245, 158, 11, 0.55)' : '#2C2A26'
          )
          .attr('stroke-width', d.similarityScore >= 85 ? 1 : 0.6);
        setHoveredSegment((prev) => (prev === null ? prev : null));
      })
      .on('click', (_event, d) => {
        onSeekToTimestampRef.current(d.centerTime);
      })
      .append('title')
      .text(
        (d) =>
          `${d.formattedRange} · ${d.similarityScore}% Visual Similarity${
            d.topMatchedSources.length > 0
              ? ` · Matched on ${d.topMatchedSources.join(', ')}`
              : ''
          }`
      );

    // Subtle bottom timeline tick labels (0%, 25%, 50%, 75%, 100%)
    const tickTimes = [0, maxSec * 0.25, maxSec * 0.5, maxSec * 0.75, maxSec];
    svg
      .append('g')
      .attr('class', 'heatmap-ticks')
      .selectAll('text')
      .data(tickTimes)
      .join('text')
      .attr('x', (t, idx) =>
        idx === 0
          ? margin.left + 2
          : idx === tickTimes.length - 1
          ? width - margin.right - 2
          : xScale(t)
      )
      .attr('y', height - 2)
      .attr('text-anchor', (_t, idx) =>
        idx === 0 ? 'start' : idx === tickTimes.length - 1 ? 'end' : 'middle'
      )
      .attr('fill', '#8E8A82')
      .attr('font-family', 'IBM Plex Mono, monospace')
      .attr('font-size', '8.5px')
      .text((t) => formatTimestamp(t));

    // Extracted keyframe small diamond/dot indicators along top edge
    const selectedFrames = frames.filter((f) => f.selected);
    svg
      .append('g')
      .attr('class', 'heatmap-keyframe-markers')
      .selectAll('circle.kf-dot')
      .data(selectedFrames)
      .join('circle')
      .attr('class', 'kf-dot')
      .attr('cx', (f) => xScale(Math.min(maxSec, Math.max(0, f.timestamp))))
      .attr('cy', margin.top + 3)
      .attr('r', 2.2)
      .attr('fill', '#ECEAE4')
      .attr('stroke', '#141311')
      .attr('stroke-width', 0.8)
      .style('pointer-events', 'none');

    // Live Scrubber Playhead Indicator
    const clampedTime = Math.max(0, Math.min(maxSec, currentPlayerTime || 0));
    const playheadX = xScale(clampedTime);

    const playheadGroup = svg
      .append('g')
      .attr('class', 'heatmap-playhead')
      .style('pointer-events', 'none');

    playheadGroup
      .append('line')
      .attr('x1', playheadX)
      .attr('x2', playheadX)
      .attr('y1', margin.top - 3)
      .attr('y2', margin.top + trackHeight + 2)
      .attr('stroke', '#ECEAE4')
      .attr('stroke-width', 1.75);

    playheadGroup
      .append('circle')
      .attr('cx', playheadX)
      .attr('cy', margin.top - 2.5)
      .attr('r', 2.6)
      .attr('fill', '#D97757')
      .attr('stroke', '#ECEAE4')
      .attr('stroke-width', 1);
  }, [segments, videoDuration, currentPlayerTime, frames]);

  return (
    <div
      data-testid="d3-scrubber-heatmap"
      className="px-3.5 sm:px-5 py-2 sm:py-2.5 border-t border-[#2A2824] bg-[#161513] space-y-1.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[#D97757] font-semibold uppercase tracking-tight">
            Online Visual Similarity Heatmap (D3)
          </span>
          <span aria-hidden="true" className="text-[#3E3B36]">
            ·
          </span>
          {hoveredSegment ? (
            <span
              data-testid="scrubber-heatmap-tooltip"
              className="text-[#ECEAE4]"
            >
              TC <strong className="text-[#D97757]">{hoveredSegment.formattedRange}</strong> ·{' '}
              <strong className="text-amber-400">{hoveredSegment.similarityScore}% similarity</strong>
              {hoveredSegment.topMatchedSources.length > 0
                ? ` · Matched on ${hoveredSegment.topMatchedSources.join(', ')}`
                : ' · Baseline segment'}
            </span>
          ) : peakSegment ? (
            <span className="text-[#A6A29A]">
              Peak hotspot at{' '}
              <button
                type="button"
                onClick={() => onSeekToTimestamp(peakSegment.centerTime)}
                className="text-[#ECEAE4] hover:text-[#D97757] underline underline-offset-2"
              >
                {formatTimestamp(peakSegment.centerTime)} ({peakSegment.similarityScore}% match)
              </button>{' '}
              · Click any segment to scrub
            </span>
          ) : (
            <span className="text-[#A6A29A]">Click any segment to jump to timestamp</span>
          )}
        </div>

        {/* Compact Color Scale Legend */}
        <div className="flex items-center gap-1.5 text-[10px] text-[#A6A29A]">
          <span>Low</span>
          <span
            aria-hidden="true"
            className="w-16 h-2 rounded-xs border border-[#312F2B] inline-block"
            style={{
              background:
                'linear-gradient(90deg, #24221F 0%, #7D3E28 45%, #D97757 75%, #F59E0B 100%)',
            }}
          />
          <span className="text-amber-400 font-semibold">High Match</span>
        </div>
      </div>

      <svg
        ref={svgRef}
        role="img"
        aria-label="D3 visual similarity heatmap showing video segments with the highest online visual match density"
        className="w-full h-11 block select-none"
      />
    </div>
  );
};
