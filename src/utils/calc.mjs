// Safe arithmetic for the calculator dialog (no eval). Supports + - * / ( ) and % with phone-calculator meaning:
// "200 + 10%" = 220 (10% of 200 added), "200 x 10%" = 20, "50%" = 0.5.
// calculate('2 + 3 * 4') -> 14. Throws Error on bad input or division by zero.
export function calculate(input) {
  const src = String(input).replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/,/g, '').replace(/\s+/g, '');
  if (!src) throw new Error('Empty');
  let i = 0;
  const peek = () => src[i];
  const factor = () => {
    let sign = 1;
    while (peek() === '+' || peek() === '-') { if (src[i++] === '-') sign = -sign; }
    let v;
    if (peek() === '(') {
      i++;
      v = expr().v;
      if (peek() !== ')') throw new Error('Missing )');
      i++;
    } else {
      const m = /^(\d+\.?\d*|\.\d+)/.exec(src.slice(i));
      if (!m) throw new Error('Unexpected input');
      v = Number(m[1]); i += m[1].length;
    }
    let pct = false;
    while (peek() === '%') { i++; v /= 100; pct = true; }
    return { v: sign * v, pct };
  };
  const term = () => {
    let { v, pct } = factor();
    while (peek() === '*' || peek() === '/') {
      const op = src[i++];
      const r = factor();
      if (op === '*') v *= r.v;
      else { if (r.v === 0) throw new Error('Cannot divide by zero'); v /= r.v; }
      pct = false;
    }
    return { v, pct };
  };
  function expr() {
    let { v } = term();
    while (peek() === '+' || peek() === '-') {
      const op = src[i++];
      const r = term();
      const delta = r.pct ? v * r.v : r.v;
      v = op === '+' ? v + delta : v - delta;
    }
    return { v };
  }
  const out = expr().v;
  if (i < src.length) throw new Error('Unexpected input');
  if (!Number.isFinite(out)) throw new Error('Not a number');
  return Math.round(out * 1e10) / 1e10;
}
