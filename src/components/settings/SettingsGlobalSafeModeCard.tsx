import React, { useState } from 'react';

interface SettingsGlobalSafeModeCardProps {
  globalSafeMode: boolean;
  onApplySafeModeChange: (nextSafeMode: boolean) => void;
}

export const SettingsGlobalSafeModeCard: React.FC<SettingsGlobalSafeModeCardProps> = ({
  globalSafeMode,
  onApplySafeModeChange,
}) => {
  const [isPromptOpen, setIsPromptOpen] = useState(false);
  const [passwordInput, setPasswordInput] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const handleToggle = () => {
    if (globalSafeMode) {
      setIsPromptOpen(true);
      setPasswordError(null);
      return;
    }
    setIsPromptOpen(false);
    setPasswordInput('');
    setPasswordError(null);
    onApplySafeModeChange(true);
  };

  const handleSubmitPassword = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (passwordInput.trim() === 'Near') {
      setIsPromptOpen(false);
      setPasswordInput('');
      setPasswordError(null);
      onApplySafeModeChange(false);
    } else {
      setPasswordError('Incorrect password. Global Safe Mode remains ON.');
    }
  };

  return (
    <div
      data-testid="settings-global-safe-mode-card"
      className={`p-4 rounded-md border space-y-3 transition-colors ${
        globalSafeMode
          ? 'bg-emerald-950/20 border-emerald-500/35'
          : 'bg-amber-950/20 border-amber-500/40'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-[#ECEAE4]">
              Global Safe Mode
            </span>
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold ${
                globalSafeMode
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                  : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
              }`}
            >
              {globalSafeMode ? 'ON (Password Protected)' : 'OFF'}
            </span>
          </div>
          <p className="text-[11px] text-[#A6A29A] leading-relaxed">
            Automatically filters explicit/adult content across Reverse Video Search, Reverse Image Search, Search Engine, and FrameTrace Search. Turning off requires password authorization.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={globalSafeMode}
          data-testid="settings-drawer-global-safe-mode-toggle"
          onClick={handleToggle}
          className={`px-3 py-1.5 rounded-md text-xs font-mono font-semibold border transition-colors cursor-pointer shrink-0 ${
            globalSafeMode
              ? 'bg-emerald-500 border-emerald-400 text-[#141311]'
              : 'bg-[#D97757] border-[#F2A88D] text-[#141311]'
          }`}
        >
          {globalSafeMode ? 'Safe Mode: ON' : 'Safe Mode: OFF'}
        </button>
      </div>

      {globalSafeMode && isPromptOpen && (
        <div
          data-testid="safe-mode-password-prompt"
          className="pt-2.5 border-t border-emerald-500/25 space-y-2"
        >
          <label
            htmlFor="safe-mode-password-input"
            className="block text-[11px] font-mono text-[#ECEAE4]"
          >
            Enter password to turn off Global Safe Mode:
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <input
              id="safe-mode-password-input"
              data-testid="safe-mode-password-input"
              type="password"
              autoFocus
              value={passwordInput}
              onChange={(e) => {
                setPasswordInput(e.target.value);
                if (passwordError) setPasswordError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleSubmitPassword();
                } else if (e.key === 'Escape') {
                  setIsPromptOpen(false);
                  setPasswordInput('');
                  setPasswordError(null);
                }
              }}
              placeholder="Enter password..."
              className="flex-1 min-w-[160px] px-2.5 py-1.5 rounded bg-[#141311] border border-[#312F2B] focus:border-[#D97757] focus:outline-none text-xs font-mono text-[#ECEAE4] placeholder:text-[#6E6A63]"
            />
            <button
              type="button"
              data-testid="safe-mode-password-submit-btn"
              onClick={() => handleSubmitPassword()}
              className="px-3 py-1.5 rounded bg-[#D97757] hover:bg-[#E28769] text-[#141311] text-xs font-mono font-semibold transition-colors cursor-pointer"
            >
              Disable Safe Mode
            </button>
            <button
              type="button"
              data-testid="safe-mode-password-cancel-btn"
              onClick={() => {
                setIsPromptOpen(false);
                setPasswordInput('');
                setPasswordError(null);
              }}
              className="px-2.5 py-1.5 rounded bg-[#141311] hover:bg-[#2C2A26] border border-[#312F2B] text-[#A6A29A] hover:text-[#ECEAE4] text-xs font-mono transition-colors cursor-pointer"
            >
              Cancel
            </button>
          </div>
          {passwordError && (
            <p
              data-testid="safe-mode-password-error"
              className="text-[11px] font-mono text-rose-400"
            >
              {passwordError}
            </p>
          )}
        </div>
      )}
    </div>
  );
};
