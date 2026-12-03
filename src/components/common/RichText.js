import React, { useRef } from 'react';
import { btnSm } from '../settings/ui';

// Basic comment formatting: **bold**, *italic*, ~~strike-through~~ and new lines. Rendered as React nodes (never as HTML), so nothing typed can inject markup.
const TOKEN = /(~~[^~\n]+~~|\*\*[^*\n]+\*\*|\*[^*\s][^*\n]*\*)/g;

export const stripFormat = text => (text || '').replace(/~~([^~\n]+)~~/g, '$1').replace(/\*\*([^*\n]+)\*\*/g, '$1').replace(/\*([^*\s][^*\n]*)\*/g, '$1');

export function Inline({ text }) {
  return (text || '').split(TOKEN).map((part, i) => {
    if (part.length > 4 && part.startsWith('~~') && part.endsWith('~~')) return <s key={i}>{part.slice(2, -2)}</s>;
    if (part.length > 4 && part.startsWith('**') && part.endsWith('**')) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.length > 2 && part.startsWith('*') && part.endsWith('*') && !part.startsWith('**')) return <em key={i}>{part.slice(1, -1)}</em>;
    return part;
  });
}

// A whole comment: lines kept as typed, bold and italic applied.
export function RichComment({ text, className = '' }) {
  return <div className={`whitespace-pre-wrap break-words ${className}`}><Inline text={text} /></div>;
}

// A comment box with a small B / I bar. Ctrl/Cmd+B and +I work too; Enter starts a new line.
export function CommentBox({ id, value, onChange, disabled, rows = 2, maxLength, placeholder }) {
  const ref = useRef(null);
  const wrap = mark => {
    const el = ref.current;
    if (!el || disabled) return;
    const { selectionStart: a, selectionEnd: b } = el;
    const next = `${value.slice(0, a)}${mark}${value.slice(a, b)}${mark}${value.slice(b)}`;
    onChange({ target: { value: next } });
    setTimeout(() => { el.focus(); el.setSelectionRange(a + mark.length, b + mark.length); }, 0);
  };
  const key = e => {
    if (!(e.ctrlKey || e.metaKey)) return;
    const k = e.key.toLowerCase();
    if (k === 'x' && e.shiftKey) { e.preventDefault(); wrap('~~'); return; }
    if (k === 'b' || k === 'i') { e.preventDefault(); wrap(k === 'b' ? '**' : '*'); }
  };
  return (
    <div className="w-full">
      <div className="mb-1 flex gap-1" role="toolbar" aria-label="Comment formatting">
        <button type="button" className={`${btnSm} !px-2 font-bold`} disabled={disabled} title="Bold (select text first)" aria-label="Bold" onClick={() => wrap('**')}>B</button>
        <button type="button" className={`${btnSm} !px-2 italic`} disabled={disabled} title="Italic (select text first)" aria-label="Italic" onClick={() => wrap('*')}>I</button>
        <button type="button" className={`${btnSm} !px-2 line-through`} disabled={disabled} title="Strike-through (select text first, Ctrl/Cmd+Shift+X)" aria-label="Strike-through" onClick={() => wrap('~~')}>S</button>
      </div>
      <textarea id={id} ref={ref} rows={rows} value={value} maxLength={maxLength} disabled={disabled} placeholder={placeholder} onChange={onChange} onKeyDown={key} className="block w-full" style={{ width: '100%', resize: 'vertical' }} />
    </div>
  );
}
