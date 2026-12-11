import React, { useEffect, useState } from 'react';
import { Delete, KeyRound, Lock, ShieldAlert, X } from 'lucide-react';
import { verifyManagerPin } from '../utils/pinHash';
import { LanguageCode } from '../types/cafe';
import { tr } from '../constants/i18n';

interface ManagerPinModalProps {
  open: boolean;
  language: LanguageCode;
  expectedHash?: string;
  actionLabel?: string;
  onSuccess: () => void;
  onClose: () => void;
}

export const ManagerPinModal: React.FC<ManagerPinModalProps> = ({
  open,
  language,
  expectedHash,
  actionLabel,
  onSuccess,
  onClose,
}) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    if (open) {
      setPin('');
      setError(null);
      setChecking(false);
    }
  }, [open]);

  if (!open) return null;

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!pin.trim()) {
      setError(tr(language, 'ກະລຸນາໃສ່ລະຫັດ PIN ຜູ້ຈັດການ', 'Please enter manager PIN'));
      return;
    }
    setChecking(true);
    setError(null);
    try {
      const ok = await verifyManagerPin(pin, expectedHash);
      if (ok) {
        setPin('');
        onSuccess();
      } else {
        setError(tr(language, 'ລະຫັດ PIN ບໍ່ຖືກຕ້ອງ — ກະລຸນາລອງໃໝ່', 'Incorrect PIN — please try again'));
        setPin('');
      }
    } finally {
      setChecking(false);
    }
  };

  const appendDigit = (digit: string) => {
    if (pin.length >= 8) return;
    setError(null);
    setPin((prev) => prev + digit);
  };

  const handleBackspace = () => {
    setError(null);
    setPin((prev) => prev.slice(0, -1));
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-4">
      <div className="w-full max-w-xs rounded-2xl bg-white border border-[#E5DFD3] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 bg-[#14532D] text-white">
          <div className="flex items-center gap-2 min-w-0">
            <Lock className="w-4 h-4 shrink-0" />
            <span className="font-bold text-sm truncate">
              {tr(language, 'ຢືນຢັນ PIN ຜູ້ຈັດການ', 'Manager PIN Required')}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-white/15 transition cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-3.5">
          {actionLabel && (
            <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-900 flex items-center gap-2">
              <KeyRound className="w-3.5 h-3.5 shrink-0 text-amber-700" />
              <span className="truncate">{actionLabel}</span>
            </div>
          )}

          <div>
            <input
              type="password"
              inputMode="numeric"
              autoFocus
              maxLength={8}
              value={pin}
              onChange={(e) => {
                setError(null);
                setPin(e.target.value.replace(/\D/g, '').slice(0, 8));
              }}
              placeholder="••••"
              className="w-full px-3 py-2.5 text-center text-2xl font-mono-num font-bold tracking-[0.5em] rounded-xl border border-[#D8D0C0] bg-[#FAF7F2] focus:outline-none focus:border-[#14532D]"
            />
            {error && (
              <div className="mt-1.5 flex items-center justify-center gap-1 text-[11px] font-semibold text-red-600">
                <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => appendDigit(d)}
                className="py-2.5 rounded-xl bg-[#FAF7F2] border border-[#E5DFD3] text-base font-mono-num font-bold text-[#1A241E] hover:bg-[#EFE9DD] active:scale-95 transition cursor-pointer"
              >
                {d}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setPin('');
                setError(null);
              }}
              className="py-2.5 rounded-xl bg-white border border-[#E5DFD3] text-xs font-bold text-[#6B756D] hover:bg-[#FAF7F2] cursor-pointer"
            >
              {tr(language, 'ລ້າງ', 'Clear')}
            </button>
            <button
              type="button"
              onClick={() => appendDigit('0')}
              className="py-2.5 rounded-xl bg-[#FAF7F2] border border-[#E5DFD3] text-base font-mono-num font-bold text-[#1A241E] hover:bg-[#EFE9DD] active:scale-95 transition cursor-pointer"
            >
              0
            </button>
            <button
              type="button"
              onClick={handleBackspace}
              className="py-2.5 rounded-xl bg-white border border-[#E5DFD3] flex items-center justify-center text-[#3E4740] hover:bg-[#FAF7F2] cursor-pointer"
              aria-label="Backspace"
            >
              <Delete className="w-4 h-4" />
            </button>
          </div>

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-xl border border-[#E5DFD3] text-xs font-bold text-[#5C665E] hover:bg-[#FAF7F2] cursor-pointer"
            >
              {tr(language, 'ຍົກເລີກ', 'Cancel')}
            </button>
            <button
              type="submit"
              disabled={checking || pin.length < 4}
              className="flex-1 py-2.5 rounded-xl bg-[#14532D] text-white text-xs font-bold hover:bg-[#166534] disabled:opacity-50 cursor-pointer"
            >
              {checking
                ? tr(language, 'ກຳລັງກວດ...', 'Checking...')
                : tr(language, 'ຢືນຢັນ PIN', 'Verify PIN')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
