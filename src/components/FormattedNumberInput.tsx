import React, { useEffect, useRef, useState } from 'react';

interface Props {
  value: number;
  onChange: (val: number) => void;
  placeholder?: string;
  className?: string;
  min?: number;
  max?: number;
  allowDecimal?: boolean;
  disabled?: boolean;
  required?: boolean;
  title?: string;
  ariaLabel?: string;
}

function formatWithCommas(numStr: string, allowDecimal: boolean): string {
  if (!numStr) return '';
  const clean = numStr.replace(allowDecimal ? /[^0-9.]/g : /[^0-9]/g, '');
  if (!clean) return '';

  if (allowDecimal) {
    const firstDot = clean.indexOf('.');
    if (firstDot !== -1) {
      const intRaw = clean.slice(0, firstDot);
      const decRaw = clean.slice(firstDot + 1).replace(/\./g, '');
      const intNorm = intRaw === '' ? '0' : intRaw.replace(/^0+(?=\d)/, '');
      const intFormatted = intNorm.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
      return `${intFormatted}.${decRaw}`;
    }
  }

  const intNorm = clean.replace(/^0+(?=\d)/, '');
  return intNorm.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function formatNumberDisplay(val: number, allowDecimal: boolean): string {
  if (!Number.isFinite(val)) return '0';
  return val.toLocaleString('en-US', {
    maximumFractionDigits: allowDecimal ? 6 : 0,
  });
}

export const FormattedNumberInput: React.FC<Props> = ({
  value,
  onChange,
  placeholder = '0',
  className = '',
  min = 0,
  max,
  allowDecimal = true,
  disabled = false,
  required = false,
  title,
  ariaLabel,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [focused, setFocused] = useState(false);
  const [raw, setRaw] = useState(() => formatNumberDisplay(value, allowDecimal));

  useEffect(() => {
    if (!focused) {
      setRaw(formatNumberDisplay(value, allowDecimal));
    }
  }, [value, focused, allowDecimal]);

  const handleFocus = () => {
    setFocused(true);
    setRaw(value === 0 ? '' : formatNumberDisplay(value, allowDecimal));
  };

  const handleBlur = () => {
    setFocused(false);
    const stripped = raw.replace(/,/g, '').trim();
    const parsed = stripped === '' ? 0 : Number(stripped);
    let next = Number.isFinite(parsed) ? parsed : 0;
    if (!allowDecimal) next = Math.round(next);
    if (min !== undefined && next < min) next = min;
    if (max !== undefined && next > max) next = max;
    onChange(next);
    setRaw(formatNumberDisplay(next, allowDecimal));
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const prevText = input.value;
    const caret = input.selectionStart ?? prevText.length;

    // Count significant numeric chars (digits and first decimal point) before the caret
    const beforeCaret = prevText.slice(0, caret);
    const sigBefore = beforeCaret.replace(allowDecimal ? /[^0-9.]/g : /[^0-9]/g, '').length;

    const formatted = formatWithCommas(prevText, allowDecimal);
    setRaw(formatted);

    // Restore caret after commas are inserted/removed
    requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el || document.activeElement !== el) return;
      if (sigBefore === 0) {
        el.setSelectionRange(0, 0);
        return;
      }
      let seen = 0;
      let nextPos = formatted.length;
      for (let i = 0; i < formatted.length; i++) {
        const ch = formatted[i];
        if ((ch >= '0' && ch <= '9') || (allowDecimal && ch === '.')) {
          seen++;
          if (seen === sigBefore) {
            nextPos = i + 1;
            break;
          }
        }
      }
      el.setSelectionRange(nextPos, nextPos);
    });

    const stripped = formatted.replace(/,/g, '');
    if (stripped === '' || stripped === '.') {
      onChange(min !== undefined && min > 0 ? min : 0);
      return;
    }
    const parsed = Number(stripped);
    if (Number.isFinite(parsed)) {
      let next = allowDecimal ? parsed : Math.round(parsed);
      if (max !== undefined && next > max) next = max;
      if (min !== undefined && next < min && !stripped.endsWith('.')) {
        // Don't forcibly jump while typing e.g. '0.' -> '0.5'
        onChange(parsed);
      } else {
        onChange(next);
      }
    }
  };

  return (
    <input
      ref={inputRef}
      type="text"
      inputMode={allowDecimal ? 'decimal' : 'numeric'}
      value={raw}
      disabled={disabled}
      required={required}
      title={title}
      aria-label={ariaLabel}
      placeholder={placeholder}
      onFocus={handleFocus}
      onBlur={handleBlur}
      onChange={handleChange}
      className={`font-mono-num ${className}`}
    />
  );
};
