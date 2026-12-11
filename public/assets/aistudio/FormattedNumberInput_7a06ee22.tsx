import React, { useRef } from 'react';

interface FormattedNumberInputProps {
  value: string | number;
  onValueChange: (rawNumeric: string) => void;
  allowDecimal?: boolean;
  min?: number;
  max?: number;
  required?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  placeholder?: string;
  className?: string;
  id?: string;
}

export function formatWithCommas(raw: string | number, allowDecimal = false): string {
  const s = String(raw ?? '').replace(/,/g, '').trim();
  if (!s) return '';
  if (s === '.' && allowDecimal) return '0.';
  const parts = s.split('.');
  const intDigits = parts[0].replace(/\D/g, '');
  const formattedInt = intDigits ? intDigits.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : parts.length > 1 ? '0' : '';
  if (!allowDecimal || parts.length === 1) return formattedInt;
  const decDigits = parts.slice(1).join('').replace(/\D/g, '');
  return `${formattedInt}.${decDigits}`;
}

export function cleanNumericInput(raw: string, allowDecimal = false): string {
  const stripped = raw.replace(/,/g, '');
  if (!stripped) return '';
  if (!allowDecimal) {
    const digits = stripped.replace(/\D/g, '');
    return digits.replace(/^0+(?=\d)/, '');
  }
  let out = '';
  let seenDot = false;
  for (const ch of stripped) {
    if (ch >= '0' && ch <= '9') {
      out += ch;
    } else if (ch === '.' && !seenDot) {
      seenDot = true;
      out += out === '' ? '0.' : '.';
    }
  }
  if (out.length > 1 && out[0] === '0' && out[1] !== '.') {
    out = out.replace(/^0+(?=\d)/, '');
  }
  return out;
}

export function FormattedNumberInput({
  value,
  onValueChange,
  allowDecimal = false,
  min,
  max,
  required,
  disabled,
  readOnly,
  placeholder,
  className = '',
  id,
}: FormattedNumberInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const displayValue = formatWithCommas(value, allowDecimal);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const el = e.target;
    const rawVal = el.value;
    const cursor = el.selectionStart ?? rawVal.length;

    // Count how many numeric characters (and optional '.') exist strictly before the cursor
    let significantBeforeCursor = 0;
    for (let i = 0; i < cursor; i++) {
      const ch = rawVal[i];
      if ((ch >= '0' && ch <= '9') || (allowDecimal && ch === '.')) {
        significantBeforeCursor++;
      }
    }

    let cleaned = cleanNumericInput(rawVal, allowDecimal);
    if (cleaned !== '' && max !== undefined && Number(cleaned) > max) {
      cleaned = String(max);
    }

    onValueChange(cleaned);

    const nextFormatted = formatWithCommas(cleaned, allowDecimal);
    requestAnimationFrame(() => {
      const node = inputRef.current;
      if (!node || document.activeElement !== node) return;
      let count = 0;
      let nextPos = nextFormatted.length;
      for (let i = 0; i < nextFormatted.length; i++) {
        const ch = nextFormatted[i];
        if ((ch >= '0' && ch <= '9') || (allowDecimal && ch === '.')) {
          count++;
        }
        if (count >= significantBeforeCursor) {
          nextPos = i + 1;
          break;
        }
      }
      if (significantBeforeCursor === 0) nextPos = 0;
      node.setSelectionRange(nextPos, nextPos);
    });
  };

  const handleBlur = () => {
    const raw = cleanNumericInput(String(value ?? ''), allowDecimal);
    if (raw === '') return;
    let num = Number(raw);
    if (!Number.isFinite(num)) return;
    if (min !== undefined && num < min) num = min;
    if (max !== undefined && num > max) num = max;
    const normalized = allowDecimal ? String(num) : String(Math.round(num));
    if (normalized !== String(value)) {
      onValueChange(normalized);
    }
  };

  return (
    <input
      ref={inputRef}
      id={id}
      type="text"
      inputMode={allowDecimal ? 'decimal' : 'numeric'}
      required={required}
      disabled={disabled}
      readOnly={readOnly}
      placeholder={placeholder}
      value={displayValue}
      onChange={handleChange}
      onBlur={handleBlur}
      className={className}
    />
  );
}
