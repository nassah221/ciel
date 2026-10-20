import { useRef, useState } from 'react';
import { useTheme } from '@mui/material/styles';

const LENGTH = 6;

/**
 * Six-box segmented one-time-code input.
 *
 * Auto-advances on typing, walks back on backspace, and accepts a full code
 * pasted (or auto-filled by the OS) into any box.
 */
const OtpCodeInput = ({ value = '', onChange, autoFocus = true }) => {
  const theme = useTheme();
  const tok = theme.tokens;
  const refs = useRef([]);
  const [focused, setFocused] = useState(-1);

  const digits = Array.from({ length: LENGTH }, (_, index) => value[index] || '');

  const apply = (index, text) => {
    const numeric = text.replace(/\D/g, '');
    if (!numeric) return;
    const next = digits.slice();
    numeric
      .slice(0, LENGTH - index)
      .split('')
      .forEach((digit, offset) => {
        next[index + offset] = digit;
      });
    onChange(next.join(''));
    refs.current[Math.min(index + numeric.length, LENGTH - 1)]?.focus();
  };

  const handleKeyDown = (index, event) => {
    if (event.key === 'Backspace') {
      event.preventDefault();
      const next = digits.slice();
      if (next[index]) {
        next[index] = '';
        onChange(next.join(''));
      } else if (index > 0) {
        next[index - 1] = '';
        onChange(next.join(''));
        refs.current[index - 1]?.focus();
      }
    } else if (event.key === 'ArrowLeft' && index > 0) {
      refs.current[index - 1]?.focus();
    } else if (event.key === 'ArrowRight' && index < LENGTH - 1) {
      refs.current[index + 1]?.focus();
    }
  };

  const handlePaste = (index, event) => {
    const pasted = event.clipboardData?.getData('text');
    if (!pasted) return;
    event.preventDefault();
    apply(index, pasted);
  };

  return (
    <div
      style={{
        display: 'flex',
        gap: 8,
        width: '100%',
        direction: 'ltr',
      }}
    >
      {digits.map((digit, index) => (
        <input
          key={index}
          ref={(element) => {
            refs.current[index] = element;
          }}
          value={digit}
          aria-label={`Digit ${index + 1}`}
          autoFocus={autoFocus && index === 0}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={LENGTH}
          onChange={(event) => {
            if (event.target.value) {
              apply(index, event.target.value);
            } else {
              const next = digits.slice();
              next[index] = '';
              onChange(next.join(''));
            }
          }}
          onKeyDown={(event) => handleKeyDown(index, event)}
          onPaste={(event) => handlePaste(index, event)}
          onFocus={(event) => {
            setFocused(index);
            event.target.select();
          }}
          onBlur={() => setFocused(-1)}
          style={{
            width: '100%',
            minWidth: 0,
            height: 48,
            textAlign: 'center',
            fontVariantNumeric: 'tabular-nums',
            fontSize: '1.25rem',
            fontWeight: 800,
            color: tok.text.primary,
            backgroundColor: tok.surface.well,
            borderRadius: '12px',
            outline: 'none',
            caretColor: tok.accent.text,
            transition: 'border-color 150ms ease, background-color 150ms ease',
            border: `1px solid ${
              focused === index || digit ? tok.accent.border : tok.hairline
            }`,
            ...(focused === index ? { backgroundColor: tok.surface.raised } : {}),
          }}
        />
      ))}
    </div>
  );
};

export default OtpCodeInput;
