import React, { useState, useEffect, useCallback } from 'react';
import { Lock, ShieldCheck, Delete, RotateCcw, AlertCircle } from 'lucide-react';

const PIN_LENGTH = 6;
const PIN_SALT = 'khamko_pin_v1:';
const EXPECTED_PIN_HASH =
  '723e6be49ce5986585cd5f76976a314867b53967f9274f2c98f812e68e04421e';

export const PIN_STORAGE_KEY = 'khamko_pin_unlocked_v1';

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

interface PinLockScreenProps {
  onUnlock: () => void;
}

export const PinLockScreen: React.FC<PinLockScreenProps> = ({ onUnlock }) => {
  const [pin, setPin] = useState<string>('');
  const [error, setError] = useState<string>('');
  const [isChecking, setIsChecking] = useState<boolean>(false);
  const [shake, setShake] = useState<boolean>(false);

  const verifyPin = useCallback(
    async (candidate: string) => {
      if (candidate.length !== PIN_LENGTH || isChecking) return;
      setIsChecking(true);
      try {
        const digest = await sha256Hex(`${PIN_SALT}${candidate}`);
        if (digest === EXPECTED_PIN_HASH) {
          try {
            localStorage.setItem(PIN_STORAGE_KEY, EXPECTED_PIN_HASH);
          } catch {
            // Ignore storage errors in private browsing
          }
          setError('');
          onUnlock();
        } else {
          setError('ລະຫັດ PIN ບໍ່ຖືກຕ້ອງ! ກະລຸນາລອງໃໝ່ອີກຄັ້ງ');
          setShake(true);
          setTimeout(() => {
            setShake(false);
            setPin('');
          }, 480);
        }
      } catch {
        setError('ບໍ່ສາມາດກວດສອບລະຫັດ PIN ໄດ້');
        setPin('');
      } finally {
        setIsChecking(false);
      }
    },
    [isChecking, onUnlock]
  );

  const appendDigit = useCallback(
    (digit: string) => {
      if (isChecking || pin.length >= PIN_LENGTH) return;
      setError('');
      const next = pin + digit;
      setPin(next);
      if (next.length === PIN_LENGTH) {
        void verifyPin(next);
      }
    },
    [isChecking, pin, verifyPin]
  );

  const handleBackspace = useCallback(() => {
    if (isChecking) return;
    setError('');
    setPin((prev) => prev.slice(0, -1));
  }, [isChecking]);

  const handleClear = useCallback(() => {
    if (isChecking) return;
    setError('');
    setPin('');
  }, [isChecking]);

  // Keyboard support (digits 0-9, Backspace, Escape)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        appendDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        handleClear();
      }
    };

    const onPaste = (e: ClipboardEvent) => {
      const pasted = e.clipboardData?.getData('text') || '';
      const digits = pasted.replace(/\D/g, '').slice(0, PIN_LENGTH);
      if (digits.length > 0) {
        e.preventDefault();
        setError('');
        setPin(digits);
        if (digits.length === PIN_LENGTH) {
          void verifyPin(digits);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('paste', onPaste);
    };
  }, [appendDigit, handleBackspace, handleClear, verifyPin]);

  const keypadRows = [
    ['1', '2', '3'],
    ['4', '5', '6'],
    ['7', '8', '9'],
  ];

  return (
    <div className="min-h-screen bg-[#070b14] text-slate-100 flex items-center justify-center p-4 relative overflow-hidden select-none">
      {/* Subtle ambient background glow */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_20%,rgba(37,99,235,0.16),transparent_55%)]" />

      <div
        className={`relative w-full max-w-sm bg-slate-900/90 backdrop-blur-xl border border-slate-800 rounded-3xl p-7 shadow-2xl shadow-black/60 space-y-6 transition-transform duration-150 ${
          shake ? 'translate-x-2 border-red-500/60' : ''
        }`}
      >
        {/* Header */}
        <div className="text-center space-y-2.5">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-cyan-500 flex items-center justify-center shadow-lg shadow-blue-600/30 ring-1 ring-white/20">
            <Lock className="w-6 h-6 text-white" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-white tracking-tight font-lao">
              Khamko Production Studio
            </h1>
            <p className="text-xs text-slate-400 font-lao mt-1">
              ກະລຸນາປ້ອນລະຫັດ PIN 6 ຫຼັກ ເພື່ອເຂົ້າໃຊ້ງານ
            </p>
          </div>
        </div>

        {/* 6 PIN Indicator Boxes */}
        <div className="flex items-center justify-center gap-2.5">
          {Array.from({ length: PIN_LENGTH }).map((_, i) => {
            const isFilled = i < pin.length;
            const isActive = i === pin.length;
            return (
              <div
                key={i}
                className={`w-11 h-12 rounded-xl border flex items-center justify-center transition-all duration-150 ${
                  error
                    ? 'bg-red-500/10 border-red-500/60'
                    : isFilled
                    ? 'bg-blue-600/20 border-blue-500 shadow-sm shadow-blue-500/20'
                    : isActive
                    ? 'bg-slate-950 border-blue-400/60 ring-2 ring-blue-500/20'
                    : 'bg-slate-950/70 border-slate-800'
                }`}
              >
                <span
                  className={`w-3 h-3 rounded-full transition-all duration-150 ${
                    isFilled
                      ? error
                        ? 'bg-red-400 scale-100'
                        : 'bg-white scale-100'
                      : 'bg-slate-700 scale-0'
                  }`}
                />
              </div>
            );
          })}
        </div>

        {/* Error Message */}
        <div className="min-h-[20px] flex items-center justify-center">
          {error ? (
            <div className="flex items-center gap-1.5 text-xs text-red-400 font-lao animate-in fade-in">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 font-lao">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500/80" />
              <span>ສາມາດພິມຈາກຄີບອດ ຫຼື ກົດຕົວເລກດ້ານລຸ່ມ</span>
            </div>
          )}
        </div>

        {/* On-Screen Numeric Keypad */}
        <div className="grid grid-cols-3 gap-2.5">
          {keypadRows.flat().map((digit) => (
            <button
              key={digit}
              type="button"
              disabled={isChecking}
              onClick={() => appendDigit(digit)}
              className="h-13 py-3 rounded-2xl bg-slate-950/80 hover:bg-slate-800 active:scale-95 border border-slate-800 hover:border-slate-700 text-lg font-bold text-white font-mono transition-all cursor-pointer disabled:opacity-50"
            >
              {digit}
            </button>
          ))}

          {/* Clear */}
          <button
            type="button"
            disabled={isChecking || pin.length === 0}
            onClick={handleClear}
            className="h-13 py-3 rounded-2xl bg-slate-950/50 hover:bg-slate-800 active:scale-95 border border-slate-800/80 text-xs font-semibold text-slate-400 hover:text-white flex items-center justify-center gap-1 transition-all cursor-pointer disabled:opacity-30 font-lao"
            title="ລ້າງທັງໝົດ"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          {/* 0 */}
          <button
            type="button"
            disabled={isChecking}
            onClick={() => appendDigit('0')}
            className="h-13 py-3 rounded-2xl bg-slate-950/80 hover:bg-slate-800 active:scale-95 border border-slate-800 hover:border-slate-700 text-lg font-bold text-white font-mono transition-all cursor-pointer disabled:opacity-50"
          >
            0
          </button>

          {/* Backspace */}
          <button
            type="button"
            disabled={isChecking || pin.length === 0}
            onClick={handleBackspace}
            className="h-13 py-3 rounded-2xl bg-slate-950/50 hover:bg-slate-800 active:scale-95 border border-slate-800/80 text-slate-300 hover:text-white flex items-center justify-center transition-all cursor-pointer disabled:opacity-30"
            title="ລຶບ 1 ຕົວເລກ"
          >
            <Delete className="w-5 h-5" />
          </button>
        </div>
      </div>
    </div>
  );
};

export function isPinUnlocked(): boolean {
  try {
    return localStorage.getItem(PIN_STORAGE_KEY) === EXPECTED_PIN_HASH;
  } catch {
    return false;
  }
}

export function lockPinSession(): void {
  try {
    localStorage.removeItem(PIN_STORAGE_KEY);
  } catch {
    // Ignore
  }
}
