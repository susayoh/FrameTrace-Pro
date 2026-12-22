import React from 'react';
import { HelpCircle } from 'lucide-react';
import { BrandLogoMark } from '../StartupSplashScreen';
import type { LoadedVideoMetadata } from '../../utils/frameMath';

interface StudioFooterProps {
  studioWorkstationMode: string;
  hasVideo: boolean;
  loadedVideoMetadata: LoadedVideoMetadata;
  totalFramesCount: number;
  selectedFramesCount: number;
  onOpenShortcuts: () => void;
}

export const StudioFooter: React.FC<StudioFooterProps> = ({
  studioWorkstationMode,
  hasVideo,
  loadedVideoMetadata,
  totalFramesCount,
  selectedFramesCount,
  onOpenShortcuts,
}) => {
  return (
    <footer
      data-testid="studio-footer"
      className="safe-area-px safe-area-pb sm:px-6 py-2 sm:py-2.5 bg-[#141311] border-t border-[#2A2824] flex flex-wrap items-center justify-between gap-2 sm:gap-3 text-xs text-[#A6A29A] shrink-0"
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[#ECEAE4]">
          <BrandLogoMark size={13} />
          <span>FrameTrace Forensic Studio</span>
        </span>
        <span aria-hidden="true" className="text-[#3E3B36]">
          ·
        </span>
        {studioWorkstationMode === 'describe' ? (
          <span className="font-mono text-[11px]">
            Search Engine · Natural-Language Identification
          </span>
        ) : studioWorkstationMode === 'image' ? (
          <span className="font-mono text-[11px]">
            Reverse Image Search · Isolated Still-Image Workspace
          </span>
        ) : hasVideo ? (
          <>
            <span className="font-mono text-[11px]">
              {loadedVideoMetadata.width}×{loadedVideoMetadata.height} px ·{' '}
              {loadedVideoMetadata.frameRate} fps · {loadedVideoMetadata.mimeType}
            </span>
            <span aria-hidden="true" className="hidden sm:inline text-[#3E3B36]">
              ·
            </span>
            <span className="hidden sm:inline font-mono text-[11px]">
              {totalFramesCount} Keyframes ({selectedFramesCount} Selected)
            </span>
          </>
        ) : (
          <span className="font-mono text-[11px]">
            Ready · Drop a video or image to begin
          </span>
        )}
      </div>

      <div className="flex items-center gap-2.5">
        <span className="hidden md:inline text-[11px] font-mono text-[#A6A29A]">
          Press{' '}
          <kbd className="px-1.5 py-0.5 rounded bg-[#1A1917] border border-[#312F2B] text-[#ECEAE4]">
            ?
          </kbd>{' '}
          for hotkeys
        </span>
        <button
          type="button"
          data-testid="footer-shortcuts-help-btn"
          onClick={onOpenShortcuts}
          aria-label="Open Studio Keyboard Shortcuts Help (?)"
          title="Keyboard Shortcuts Reference (?)"
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#22211E] hover:bg-[#2C2A26] border border-[#D97757]/60 text-[#ECEAE4] hover:text-white text-xs font-mono transition-colors cursor-pointer shadow-sm"
        >
          <span className="w-4 h-4 rounded-full bg-[#D97757] text-[#141311] font-bold text-[11px] inline-flex items-center justify-center">
            ?
          </span>
          <HelpCircle className="w-3.5 h-3.5 text-[#D97757] hidden sm:inline" />
          <span>Keyboard Shortcuts</span>
        </button>
      </div>
    </footer>
  );
};
