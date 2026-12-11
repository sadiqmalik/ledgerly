import React, { forwardRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '../../auth/AuthContext';
import useCalculatorEnabled from '../../hooks/useCalculator';
import IconButton from './IconButton';
import CalculatorDialog from '../ledger/CalculatorDialog';
import { formatMoney, parseMoney } from '../../utils/money';

// Amount box: shows 1,500.50 when you leave it and plain 1500.50 while you type. The value stays text, so every
// caller keeps using parseMoney (it accepts thousands commas). Text that is not a valid amount is never rewritten.
const MoneyInput = forwardRef(function MoneyInput({ value, onChange, onFocus, onBlur, ...rest }, ref) {
  const text = value == null ? '' : String(value);
  const handleFocus = e => {
    if (parseMoney(text) != null && text.includes(',')) onChange(text.replace(/,/g, ''));
    if (onFocus) onFocus(e);
  };
  const handleBlur = e => {
    const minor = parseMoney(text);
    if (minor != null) {
      const pretty = formatMoney(minor);
      if (pretty !== text) onChange(pretty);
    }
    if (onBlur) onBlur(e);
  };
  const auth = useAuth();
  const [calcOn] = useCalculatorEnabled(auth?.account?.id);
  const [open, setOpen] = useState(false);
  const input = <input inputMode="decimal" {...rest} ref={ref} value={text} onChange={e => onChange(e.target.value)} onFocus={handleFocus} onBlur={handleBlur} />;
  if (!calcOn || rest.disabled || rest.readOnly) return input;
  // With the Calculator switched on (Settings > Calculator) every amount box gets a calculator button inside it.
  const start = parseMoney(text) != null ? text.replace(/,/g, '') : '';
  return (
    <span className="relative block min-w-0 w-full">
      {React.cloneElement(input, { style: { width: '100%', minWidth: 0, boxSizing: 'border-box', ...rest.style, paddingRight: '2.25rem' } })}
      <span className="absolute right-1 top-1/2 -translate-y-1/2">
        <IconButton icon="calc" label="Calculator" hint="Work out the amount, for example 5000 / 5, then use the result." placement="below"
          className="!text-accent hover:!bg-accent/10" onClick={() => setOpen(true)} />
      </span>
      {open && createPortal(<CalculatorDialog initial={start} onClose={() => setOpen(false)} onUse={v => onChange(String(Math.round(Number(v) * 100) / 100))} />, document.body)}
    </span>
  );
});

export default MoneyInput;
