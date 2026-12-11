import { useEffect, useRef, useState } from 'react';
import Modal from '../common/Modal';
import { calculate } from '../../utils/calc.mjs';

const KEYS = [
  ['C', '(', ')', '÷'],
  ['7', '8', '9', '×'],
  ['4', '5', '6', '−'],
  ['1', '2', '3', '+'],
  ['%', '0', '.', '=']
];
const OPS = '÷×−+';

const keyCls = k => `rounded-lg border border-border py-1.5 text-base font-medium tabular-nums focus-visible:outline-2 focus-visible:outline-accent ${
  k === '=' ? 'bg-accent text-white' : OPS.includes(k) || k === '%' ? 'bg-muted text-foreground hover:bg-border' : 'bg-background hover:bg-muted'}`;

// Basic calculator for the Ledger page: + - x / % and brackets. Keyboard works too (Enter or = calculates, Esc closes).
export default function CalculatorDialog({ onClose, initial = '', onUse }) {
  const [expr, setExpr] = useState(initial);
  const [done, setDone] = useState(false); // the box shows a result; typing a digit starts over, an operator continues
  let live = '';
  let bad = false;
  if (expr) { try { live = String(calculate(expr)); } catch { bad = true; } }

  const press = k => {
    if (k === 'C') { setExpr(''); setDone(false); return; }
    if (k === '=') {
      if (!expr || bad) return;
      setExpr(live); setDone(true); return;
    }
    const isOp = OPS.includes(k) || k === '%';
    setExpr(prev => (done && !isOp ? k : prev + k));
    setDone(false);
  };
  const onKey = e => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    const map = { '*': '×', '/': '÷', '-': '−' };
    if (/^[0-9().+%]$/.test(e.key) || map[e.key]) { e.preventDefault(); press(map[e.key] || e.key); }
    else if (e.key === 'Enter' || e.key === '=') { e.preventDefault(); press('='); }
    else if (e.key === 'Backspace') { e.preventDefault(); setExpr(p => p.slice(0, -1)); setDone(false); }
    else if (e.key === 'Delete') { e.preventDefault(); press('C'); }
  };

  // The dialog itself holds focus (it has no text field), so keys are read on the document.
  const keyRef = useRef(onKey);
  keyRef.current = onKey;
  useEffect(() => {
    const h = e => keyRef.current(e);
    document.addEventListener('keydown', h);
    return () => document.removeEventListener('keydown', h);
  }, []);

  const use = () => { if (expr && !bad) { onUse(live); onClose(); } };

  return (
    <Modal title="Calculator" onClose={onClose} tiny>
      <div className="space-y-2">
        <div className="rounded-lg border border-border bg-muted/30 px-2.5 py-1.5 text-right" aria-live="polite">
          <div className="min-h-5 break-all text-xs text-muted-foreground tabular-nums">{expr || ' '}</div>
          <div className={`min-h-7 break-all text-xl font-semibold tabular-nums ${bad ? 'text-muted-foreground' : ''}`}>{done ? '' : (bad ? '...' : live || '0')}</div>
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          {KEYS.flat().map(k => (
            <button key={k} type="button" className={keyCls(k)} onClick={() => press(k)} aria-label={k === '÷' ? 'divide' : k === '×' ? 'multiply' : k === '−' ? 'minus' : k === '+' ? 'plus' : k === '%' ? 'percent' : k === 'C' ? 'clear' : k === '=' ? 'equals' : k}>{k}</button>
          ))}
        </div>
        {onUse && <button type="button" className="btn w-full" onClick={use} disabled={!expr || bad}>Use result{expr && !bad ? `: ${live}` : ''}</button>}
        <p className="text-xs text-muted-foreground">% works like a phone calculator: 200 + 10% = 220, 200 × 10% = 20.</p>
      </div>
    </Modal>
  );
}
