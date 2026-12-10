import React, { useState, useRef } from 'react';
import { Crop, RotateCcw, Check, X } from 'lucide-react';
import { CropRect, ExtractedFrame } from '../types/frametrace';
import { cropFrameDataUrl } from '../utils/videoExtractor';

interface CropModalProps {
  frame: ExtractedFrame;
  onClose: () => void;
  onApplyCrop: (
    frameId: string,
    cropped: { dataUrl: string; width: number; height: number; sizeBytes: number }
  ) => void;
  onResetOriginal: (frameId: string) => void;
}

export const CropModal: React.FC<CropModalProps> = ({
  frame,
  onClose,
  onApplyCrop,
  onResetOriginal,
}) => {
  const [cropRect, setCropRect] = useState<CropRect>({
    x: 0.08,
    y: 0.08,
    width: 0.84,
    height: 0.78,
  });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const getNormalizedCoords = (clientX: number, clientY: number) => {
    const el = containerRef.current;
    if (!el) return { x: 0, y: 0 };
    const bounds = el.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (clientX - bounds.left) / bounds.width));
    const y = Math.max(0, Math.min(1, (clientY - bounds.top) / bounds.height));
    return { x, y };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const coords = getNormalizedCoords(e.clientX, e.clientY);
    setIsDragging(true);
    setDragStart(coords);
    setCropRect({
      x: coords.x,
      y: coords.y,
      width: 0.02,
      height: 0.02,
    });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || !dragStart) return;
    const current = getNormalizedCoords(e.clientX, e.clientY);
    const minX = Math.min(dragStart.x, current.x);
    const minY = Math.min(dragStart.y, current.y);
    const maxX = Math.max(dragStart.x, current.x);
    const maxY = Math.max(dragStart.y, current.y);

    setCropRect({
      x: minX,
      y: minY,
      width: Math.max(0.05, maxX - minX),
      height: Math.max(0.05, maxY - minY),
    });
  };

  const handlePointerUp = () => {
    setIsDragging(false);
    setDragStart(null);
  };

  const applyPreset = (preset: 'center' | 'trim-social' | 'trim-captions' | 'full') => {
    if (preset === 'trim-social') {
      setCropRect({ x: 0.04, y: 0.12, width: 0.82, height: 0.72 });
    } else if (preset === 'trim-captions') {
      setCropRect({ x: 0.02, y: 0.14, width: 0.96, height: 0.72 });
    } else if (preset === 'center') {
      setCropRect({ x: 0.15, y: 0.15, width: 0.7, height: 0.7 });
    } else {
      setCropRect({ x: 0, y: 0, width: 1, height: 1 });
    }
  };

  const handleConfirmCrop = async () => {
    setIsProcessing(true);
    try {
      const result = await cropFrameDataUrl(frame.originalDataUrl, cropRect);
      onApplyCrop(frame.id, result);
      onClose();
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-xs p-2.5 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="crop-modal-title"
    >
      <div className="w-full max-w-3xl bg-[#22211E] border border-[#312F2B] rounded-lg overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-3.5 sm:px-6 py-3 sm:py-4 border-b border-[#312F2B]">
          <div className="flex items-center gap-3">
            <Crop className="w-4 h-4 text-[#D97757]" />
            <div>
              <h2
                id="crop-modal-title"
                className="text-base font-serif-editorial font-semibold text-[#ECEAE4]"
              >
                Crop Keyframe ({frame.formattedTime})
              </h2>
              <p className="text-xs text-[#A6A29A]">
                Drag a region over the frame to remove watermarks, social overlays, or captions.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close crop modal"
            className="p-1.5 text-[#A6A29A] hover:text-[#ECEAE4] rounded hover:bg-[#2C2A26] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 sm:px-6 py-2 sm:py-2.5 bg-[#1A1917] border-b border-[#312F2B]">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-mono text-[#A6A29A] mr-1">PRESETS:</span>
            <button
              type="button"
              onClick={() => applyPreset('trim-social')}
              className="px-2.5 py-1 text-xs font-medium text-[#ECEAE4] bg-[#22211E] hover:bg-[#2C2A26] border border-[#312F2B] rounded transition-colors whitespace-nowrap"
            >
              Remove Social UI
            </button>
            <button
              type="button"
              onClick={() => applyPreset('trim-captions')}
              className="px-2.5 py-1 text-xs font-medium text-[#ECEAE4] bg-[#22211E] hover:bg-[#2C2A26] border border-[#312F2B] rounded transition-colors whitespace-nowrap"
            >
              Trim Captions
            </button>
            <button
              type="button"
              onClick={() => applyPreset('center')}
              className="px-2.5 py-1 text-xs font-medium text-[#ECEAE4] bg-[#22211E] hover:bg-[#2C2A26] border border-[#312F2B] rounded transition-colors whitespace-nowrap"
            >
              Center 70%
            </button>
          </div>
          <span className="text-xs font-mono text-[#A6A29A]">
            Region: {Math.round(cropRect.width * 100)}% × {Math.round(cropRect.height * 100)}%
          </span>
        </div>

        <div className="p-3.5 sm:p-6 flex items-center justify-center bg-[#141311]">
          <div
            ref={containerRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={handlePointerUp}
            data-testid="crop-interactive-surface"
            className="relative inline-block max-h-[55vh] select-none cursor-crosshair overflow-hidden rounded-xs border border-[#312F2B]"
          >
            <img
              src={frame.originalDataUrl}
              alt={`Original keyframe at ${frame.formattedTime}`}
              referrerPolicy="no-referrer"
              draggable={false}
              className="block max-h-[55vh] w-auto object-contain pointer-events-none"
            />

            <div className="absolute inset-0 bg-black/60 pointer-events-none" />

            <div
              style={{
                left: `${cropRect.x * 100}%`,
                top: `${cropRect.y * 100}%`,
                width: `${cropRect.width * 100}%`,
                height: `${cropRect.height * 100}%`,
              }}
              className="absolute border border-[#D97757] shadow-[0_0_0_9999px_rgba(20,19,17,0.72)] pointer-events-none"
            >
              <div className="absolute inset-0 grid grid-cols-3 grid-rows-3 pointer-events-none">
                <div className="border-r border-b border-[#D97757]/25" />
                <div className="border-r border-b border-[#D97757]/25" />
                <div className="border-b border-[#D97757]/25" />
                <div className="border-r border-b border-[#D97757]/25" />
                <div className="border-r border-b border-[#D97757]/25" />
                <div className="border-b border-[#D97757]/25" />
              </div>
              <div className="absolute -top-1 -left-1 w-2.5 h-2.5 bg-[#D97757]" />
              <div className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-[#D97757]" />
              <div className="absolute -bottom-1 -left-1 w-2.5 h-2.5 bg-[#D97757]" />
              <div className="absolute -bottom-1 -right-1 w-2.5 h-2.5 bg-[#D97757]" />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 sm:px-6 py-3 sm:py-4 bg-[#22211E] border-t border-[#312F2B]">
          <button
            type="button"
            onClick={() => {
              onResetOriginal(frame.id);
              onClose();
            }}
            className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-[#ECEAE4] hover:text-white bg-[#1A1917] hover:bg-[#2C2A26] border border-[#312F2B] rounded-md transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Restore Full Frame
          </button>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 text-xs font-medium text-[#ECEAE4] hover:text-white bg-[#1A1917] hover:bg-[#2C2A26] border border-[#312F2B] rounded-md transition-colors whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isProcessing}
              onClick={handleConfirmCrop}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-[#141311] bg-[#D97757] hover:bg-[#E28769] disabled:opacity-50 rounded-md transition-colors whitespace-nowrap"
            >
              <Check className="w-3.5 h-3.5" />
              {isProcessing ? 'Compressing...' : 'Apply Crop (< 450 KB)'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
