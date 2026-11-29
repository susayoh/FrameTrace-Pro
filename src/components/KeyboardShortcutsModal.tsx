import React, { useEffect } from 'react';
import { Keyboard, X, HelpCircle, Play, Film, Search, Sparkles } from 'lucide-react';
import { STUDIO_KEYBOARD_SHORTCUTS } from '../utils/frameMath';
import { StudioKeyboardShortcutItem } from '../types/frametrace';

interface KeyboardShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const CATEGORY_ORDER: Array<StudioKeyboardShortcutItem['category']> = [
  'Playback & Monitor',
  'Keyframe Forensics',
  'Search Pipeline',
  'Studio & Help',
];

function getCategoryIcon(category: StudioKeyboardShortcutItem['category']) {
  switch (category) {
    case 'Playback & Monitor':
      return <Play className="w-3.5 h-3.5 text-[#3B82F6]" />;
    case 'Keyframe Forensics':
      return <Film className="w-3.5 h-3.5 text-[#F59E0B]" />;
    case 'Search Pipeline':
      return <Search className="w-3.5 h-3.5 text-[#10B981]" />;
    case 'Studio & Help':
      return <Sparkles className="w-3.5 h-3.5 text-[#A855F7]" />;
  }
}

export const KeyboardShortcutsModal: React.FC<KeyboardShortcutsModalProps> = ({
  isOpen,
  onClose,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      data-testid="keyboard-shortcuts-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="keyboard-shortcuts-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl bg-[#11131A] border border-[#222634] rounded-md shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 bg-[#151821] border-b border-[#222634]">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded bg-[#3B82F6]/15 border border-[#3B82F6]/40 flex items-center justify-center text-[#3B82F6]">
              <Keyboard className="w-4 h-4" />
            </div>
            <div>
              <h2
                id="keyboard-shortcuts-modal-title"
                className="text-xs font-semibold uppercase tracking-wider text-[#F3F4F6]"
              >
                FrameTrace Studio — Keyboard Shortcuts
              </h2>
              <p className="text-[11px] text-[#9CA3AF]">
                Forensic keyframe extraction, A/B diff slider inspection &amp; search hotkeys
              </p>
            </div>
          </div>

          <button
            type="button"
            data-testid="close-keyboard-shortcuts-modal-btn"
            onClick={onClose}
            className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#1A1D27] hover:bg-[#222634] text-[#9CA3AF] hover:text-[#F3F4F6] border border-[#2A2F42] text-[11px] font-mono transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>ESC</span>
          </button>
        </div>

        {/* Shortcut Grid */}
        <div className="p-4 max-h-[75vh] overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {CATEGORY_ORDER.map((category) => {
            const items = STUDIO_KEYBOARD_SHORTCUTS.filter((s) => s.category === category);
            return (
              <div
                key={category}
                className="bg-[#0B0C10]/85 border border-[#222634] rounded p-3 flex flex-col gap-2"
              >
                <div className="flex items-center gap-1.5 pb-1.5 border-b border-[#1E2230]">
                  {getCategoryIcon(category)}
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#E5E7EB]">
                    {category}
                  </span>
                </div>

                <div className="space-y-2">
                  {items.map((item) => (
                    <div
                      key={item.id}
                      data-testid={`shortcut-row-${item.id}`}
                      className="flex items-start justify-between gap-2.5 py-1 border-b border-[#181B24] last:border-b-0"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-[#F3F4F6]">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-[#9CA3AF] leading-snug mt-0.5">
                          {item.description}
                        </div>
                      </div>
                      <kbd className="shrink-0 px-2 py-0.5 rounded bg-[#181B24] border border-[#2E3448] text-[11px] font-mono font-semibold text-[#F59E0B] shadow-inner">
                        {item.keyBadge}
                      </kbd>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 bg-[#0D0F14] border-t border-[#222634] flex items-center justify-between text-[11px] text-[#9CA3AF]">
          <div className="flex items-center gap-1.5">
            <HelpCircle className="w-3.5 h-3.5 text-[#3B82F6]" />
            <span>
              Tip: Press <kbd className="px-1.5 py-0.5 rounded bg-[#181B24] border border-[#2A2F42] font-mono text-[#F3F4F6]">?</kbd> anywhere outside text fields to toggle this reference guide.
            </span>
          </div>
          <span className="font-mono text-[10px] text-[#6B7280]">FRAMETRACE FORENSICS v2.4</span>
        </div>
      </div>
    </div>
  );
};
