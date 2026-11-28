import React, { useState } from 'react';
import { KeyRound, X, Check, Trash2, ExternalLink, Shield } from 'lucide-react';
import { HistoryRetentionPolicy } from '../types/frametrace';

interface SettingsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  serpApiKey: string;
  onSaveSerpApiKey: (key: string) => void;
  hasServerSerpApiKey: boolean;
  hasGeminiKey: boolean;
  retentionPolicy: HistoryRetentionPolicy;
  onChangeRetentionPolicy: (policy: HistoryRetentionPolicy) => void;
}

const RETENTION_OPTIONS: Array<{
  value: HistoryRetentionPolicy;
  label: string;
  description: string;
}> = [
  {
    value: 'keep_all',
    label: 'Keep All',
    description: 'Retains all investigation records in browser localStorage across sessions.',
  },
  {
    value: 'keep_last_10',
    label: 'Keep Last 10',
    description: 'Automatically prunes older history items, keeping only the 10 most recent traces.',
  },
  {
    value: 'clear_on_close',
    label: 'Clear on Close',
    description: 'Ephemeral session mode — purges localStorage history automatically when the tab closes.',
  },
];

export const SettingsDrawer: React.FC<SettingsDrawerProps> = ({
  isOpen,
  onClose,
  serpApiKey,
  onSaveSerpApiKey,
  hasServerSerpApiKey,
  hasGeminiKey,
  retentionPolicy,
  onChangeRetentionPolicy,
}) => {
  const [draftKey, setDraftKey] = useState(serpApiKey);
  const [savedNotice, setSavedNotice] = useState(false);

  if (!isOpen) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveSerpApiKey(draftKey.trim());
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  const handleClear = () => {
    setDraftKey('');
    onSaveSerpApiKey('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-drawer-title"
    >
      <div className="w-full max-w-md bg-[#22211E] border-l border-[#312F2B] h-full flex flex-col justify-between p-6 shadow-2xl overflow-y-auto">
        <div className="space-y-6">
          <div className="flex items-center justify-between pb-4 border-b border-[#312F2B]">
            <div className="flex items-center gap-2.5">
              <KeyRound className="w-4 h-4 text-[#D97757]" />
              <h2
                id="settings-drawer-title"
                className="text-base font-serif-editorial font-semibold text-[#ECEAE4]"
              >
                Pipeline &amp; Data Hygiene Settings
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close settings drawer"
              className="p-1.5 text-[#A6A29A] hover:text-[#ECEAE4] rounded hover:bg-[#2C2A26] transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-xs font-mono text-[#A6A29A]">ENGINE STATUS</h3>
            <div className="rounded-md bg-[#1A1917] border border-[#312F2B] divide-y divide-[#312F2B] text-xs">
              <div className="p-3 flex items-center justify-between">
                <span className="text-[#ECEAE4]">Engine A · Gemini Multimodal</span>
                <span className="font-mono text-emerald-400">
                  {hasGeminiKey ? 'Server Key Active' : 'Configured'}
                </span>
              </div>
              <div className="p-3 flex items-center justify-between">
                <span className="text-[#ECEAE4]">Engine B · Google Lens (SerpApi)</span>
                <span
                  className={`font-mono ${
                    hasServerSerpApiKey || serpApiKey.trim()
                      ? 'text-emerald-400'
                      : 'text-[#D97757]'
                  }`}
                >
                  {hasServerSerpApiKey
                    ? 'Server Secret Ready'
                    : serpApiKey.trim()
                    ? 'Local Key Saved'
                    : 'Key Optional'}
                </span>
              </div>
            </div>
          </div>

          {/* SerpApi Key Form */}
          <form onSubmit={handleSave} className="space-y-4">
            <div>
              <label
                htmlFor="serpapi-key-input"
                className="block text-xs font-semibold text-[#ECEAE4] mb-1.5"
              >
                SerpApi Key (Google Lens Exact Visual Match)
              </label>
              <p className="text-xs text-[#A6A29A] leading-relaxed mb-3">
                Stored locally in browser <code className="font-mono text-[#ECEAE4]">localStorage</code>{' '}
                and passed per request to the backend proxy for sequential frame matching.
              </p>
              <input
                id="serpapi-key-input"
                type="password"
                value={draftKey}
                onChange={(e) => setDraftKey(e.target.value)}
                placeholder={
                  hasServerSerpApiKey
                    ? 'Using server SERPAPI_KEY (override optional)...'
                    : 'Enter SerpApi key...'
                }
                className="w-full px-3 py-2 text-xs font-mono bg-[#141311] border border-[#312F2B] rounded-md text-[#ECEAE4] placeholder:text-[#6E6A63] focus:outline-none focus:border-[#D97757]"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#141311] bg-[#D97757] hover:bg-[#E28769] rounded-md transition-colors whitespace-nowrap"
              >
                <Check className="w-3.5 h-3.5" />
                {savedNotice ? 'Saved to Browser' : 'Save Key'}
              </button>

              {draftKey && (
                <button
                  type="button"
                  onClick={handleClear}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#ECEAE4] hover:text-rose-300 bg-[#1A1917] hover:bg-[#2C2A26] border border-[#312F2B] rounded-md transition-colors whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear
                </button>
              )}
            </div>
          </form>

          {/* Auto-Clear History Setting */}
          <div className="pt-5 border-t border-[#312F2B] space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-[#D97757]" />
                <h3 className="text-xs font-semibold text-[#ECEAE4]">
                  Auto-Clear History (Data Hygiene)
                </h3>
              </div>
              <span className="text-xs font-mono text-[#A6A29A]">localStorage</span>
            </div>

            <p className="text-xs text-[#A6A29A] leading-relaxed">
              Control how FrameTrace retains or purges your local investigation history across
              browser sessions.
            </p>

            {/* Segmented Toggle Buttons */}
            <div
              role="radiogroup"
              aria-label="Auto-Clear History retention policy"
              className="grid grid-cols-3 gap-1.5 p-1 bg-[#141311] border border-[#312F2B] rounded-md"
            >
              {RETENTION_OPTIONS.map((opt) => {
                const isSelected = retentionPolicy === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => onChangeRetentionPolicy(opt.value)}
                    className={`py-2 px-2 rounded-xs text-xs font-medium transition-colors whitespace-nowrap ${
                      isSelected
                        ? 'bg-[#D97757] text-[#141311] font-semibold'
                        : 'text-[#A6A29A] hover:text-[#ECEAE4]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {/* Active Policy Explanation */}
            <div className="p-3 rounded-md bg-[#1A1917] border border-[#312F2B] text-xs text-[#ECEAE4] leading-relaxed">
              {RETENTION_OPTIONS.find((o) => o.value === retentionPolicy)?.description}
            </div>
          </div>

          <div className="pt-4 border-t border-[#312F2B] space-y-2 text-xs text-[#A6A29A]">
            <p className="leading-relaxed">
              Engine A works without a SerpApi key by combining multimodal visual/audio inspection
              with Google Search Grounding.
            </p>
            <a
              href="https://serpapi.com/google-lens-api"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[#D97757] hover:text-[#E28769] font-medium"
            >
              <span>SerpApi Google Lens Docs</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>

        <div className="pt-4 border-t border-[#312F2B] flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-medium text-[#ECEAE4] hover:text-white bg-[#1A1917] hover:bg-[#2C2A26] border border-[#312F2B] rounded-md transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
