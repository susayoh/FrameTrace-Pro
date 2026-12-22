import React from 'react';
import { Lock, Unlock, X } from 'lucide-react';

interface SecretAccessModalProps {
  isOpen: boolean;
  passwordInput: string;
  passwordError: string | null;
  rememberUnlock: boolean;
  onChangePassword: (value: string) => void;
  onChangeRememberUnlock: (checked: boolean) => void;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
}

export const SecretAccessModal: React.FC<SecretAccessModalProps> = ({
  isOpen,
  passwordInput,
  passwordError,
  rememberUnlock,
  onChangePassword,
  onChangeRememberUnlock,
  onSubmit,
  onClose,
}) => {
  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="devtools-password-modal-title"
      data-testid="devtools-password-modal"
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md rounded-lg bg-[#22211E] border border-[#D4A853]/60 shadow-2xl overflow-hidden">
        <div className="px-4 sm:px-5 py-3 sm:py-4 bg-[#1A1917] border-b border-[#312F2B] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-[#D4A853]" />
            <h2
              id="devtools-password-modal-title"
              className="text-sm font-serif-editorial font-semibold text-[#ECEAE4]"
            >
              Enter Access Passcode
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close access passcode prompt"
            className="p-1 text-[#A6A29A] hover:text-[#ECEAE4] rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={onSubmit} className="p-4 sm:p-5 space-y-4">
          <p className="text-xs text-[#A6A29A] leading-relaxed">
            Enter your access passcode to unlock studio diagnostics or hidden audio workspace features.
          </p>

          <div className="space-y-1.5">
            <label
              htmlFor="devtools-password-input"
              className="block text-xs font-mono text-[#ECEAE4]"
            >
              ACCESS PASSCODE
            </label>
            <input
              id="devtools-password-input"
              data-testid="devtools-password-input"
              type="password"
              autoFocus
              value={passwordInput}
              onChange={(e) => onChangePassword(e.target.value)}
              placeholder="Enter passcode..."
              className="w-full px-3 py-2 rounded-md bg-[#141311] border border-[#312F2B] focus:border-[#D4A853] text-xs font-mono text-[#ECEAE4] focus:outline-none"
            />
            {passwordError && (
              <p
                data-testid="devtools-password-error"
                className="text-xs text-rose-400 font-medium"
              >
                {passwordError}
              </p>
            )}
          </div>

          <label className="flex items-center gap-2 text-xs text-[#ECEAE4] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={rememberUnlock}
              onChange={(e) => onChangeRememberUnlock(e.target.checked)}
              data-testid="devtools-remember-me-checkbox"
              className="rounded border-[#312F2B] bg-[#141311] accent-[#D4A853] cursor-pointer"
            />
            <span>Remember access on this device</span>
          </label>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-md bg-[#141311] hover:bg-[#2C2A26] border border-[#312F2B] text-xs font-medium text-[#A6A29A] hover:text-[#ECEAE4] transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              data-testid="devtools-password-submit-btn"
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-[#D4A853] hover:bg-[#E0B765] text-xs font-semibold text-[#0B0C0E] transition-colors cursor-pointer"
            >
              <Unlock className="w-3.5 h-3.5" />
              <span>Unlock</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
