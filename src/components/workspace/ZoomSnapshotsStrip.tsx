import React from 'react';
import { Download, X, ZoomIn } from 'lucide-react';
import { ExtractedFrame } from '../../types/frametrace';

export interface ZoomSnapshotsStripProps {
  frames: ExtractedFrame[];
  onExportPdfReport: () => void;
  onJumpToFrame: (frame: ExtractedFrame) => void;
  onDeleteZoomSnapshot: (frameId: string, snapshotId: string) => void;
}

export const ZoomSnapshotsStrip: React.FC<ZoomSnapshotsStripProps> = ({
  frames,
  onExportPdfReport,
  onJumpToFrame,
  onDeleteZoomSnapshot,
}) => {
  const totalSnapshots = frames.reduce((acc, f) => acc + (f.zoomSnapshots?.length || 0), 0);
  if (totalSnapshots === 0) return null;

  return (
    <div
      data-testid="source-monitor-zoom-snapshots-strip"
      className="px-3.5 sm:px-5 py-2.5 bg-[#141311] border-t border-sky-500/35 space-y-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
        <span className="inline-flex items-center gap-1.5 text-sky-300 font-semibold">
          <ZoomIn className="w-3.5 h-3.5 text-sky-400" />
          <span>SAVED FORENSIC ZOOM SNAPSHOTS ({totalSnapshots})</span>
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[#A6A29A] text-[10px] hidden sm:inline">
            Included in multi-page PDF dossier · Click any snapshot to jump to frame
          </span>
          <button
            type="button"
            onClick={onExportPdfReport}
            data-testid="zoom-snapshots-export-forensic-report-btn"
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#D97757]/20 hover:bg-[#D97757]/30 border border-[#D97757]/60 text-[10px] font-mono font-semibold text-[#F4E3DC] transition-colors cursor-pointer"
          >
            <Download className="w-3 h-3 text-[#D97757]" />
            <span>Export Forensic Report (PDF)</span>
          </button>
        </div>
      </div>
      <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
        {frames.flatMap((f, fIdx) =>
          (f.zoomSnapshots || []).map((snap) => (
            <div
              key={snap.id}
              data-testid={`source-monitor-zoom-snapshot-card-${snap.id}`}
              className="shrink-0 w-44 rounded bg-[#1A1917] border border-[#312F2B] hover:border-sky-400/60 overflow-hidden flex items-center gap-2 p-1.5 transition-colors"
            >
              <button
                type="button"
                onClick={() => onJumpToFrame(f)}
                className="w-14 h-10 rounded bg-black border border-[#2A2824] overflow-hidden shrink-0 cursor-pointer"
              >
                <img
                  src={snap.dataUrl}
                  alt={snap.label}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </button>
              <div className="min-w-0 flex-1 space-y-0.5 text-[10px] font-mono">
                <p className="text-sky-300 font-semibold truncate">
                  Frame #{String(fIdx + 1).padStart(2, '0')} · {f.formattedTime}
                </p>
                <p className="text-[#ECEAE4] truncate">
                  {snap.zoomFactor}× @ X:{Math.round(snap.normX * 100)}% Y:
                  {Math.round(snap.normY * 100)}%
                </p>
                <p className="text-[#A6A29A] text-[9px]">
                  {snap.width}×{snap.height} px
                </p>
              </div>
              <button
                type="button"
                onClick={() => onDeleteZoomSnapshot(f.id, snap.id)}
                aria-label={`Remove saved zoom snapshot ${snap.label}`}
                className="p-1 text-[#A6A29A] hover:text-rose-400 self-start cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
