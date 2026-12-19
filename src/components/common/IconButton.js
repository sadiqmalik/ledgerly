import React, { createContext, useContext } from 'react';

// Dialog headers (RecordView, EditHeader) set this so every icon inside them is the large size.
export const IconSizeContext = createContext('md');

// Small icon-only buttons for card and row actions (edit, delete, duplicate, reset...). Always give `label`: it is the
// hover text and the accessible name. tone="danger" turns red on hover. Edit dialogs put Save, Lock, Duplicate, Disable and
// Delete here too (see EditHeader); keep text buttons for the primary action of a page (Add ...).
const PATHS = {
  edit: <><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" /></>,
  delete: <><path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="M6 6l1 14h10l1-14" /><path d="M10 11v6M14 11v6" /></>,
  copy: <><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 0 1 2-2h9" /></>,
  reset: <><path d="M20 12a8 8 0 1 1-2.3-5.7" /><path d="M20 4v5h-5" /></>,
  ban: <><circle cx="12" cy="12" r="9" /><path d="m5.6 5.6 12.8 12.8" /></>,
  check: <><circle cx="12" cy="12" r="9" /><path d="m8 12.5 3 3 5-6" /></>,
  key: <><circle cx="8" cy="15" r="4" /><path d="m11 12 9-9" /><path d="m16 7 3 3" /></>,
  undo: <><path d="M9 14 4 9l5-5" /><path d="M4 9h10a6 6 0 0 1 0 12h-3" /></>,
  close: <><path d="M6 6l12 12M18 6 6 18" /></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>,
  book: <><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z" /><path d="M4 21V5" /><path d="M9 8h6M9 12h6" /></>,
  download: <><path d="M12 4v11" /><path d="m7 11 5 5 5-5" /><path d="M5 20h14" /></>,
  print: <><path d="M7 9V3h10v6" /><rect x="4" y="9" width="16" height="8" rx="2" /><path d="M7 14h10v7H7z" /></>,
  save: <><path d="M5 3h11l3 3v15H5z" /><path d="M8 3v6h8V3" /><rect x="8" y="14" width="8" height="7" /></>,
  lock: <><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>,
  unlock: <><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 7.5-2" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
  layers: <><path d="m12 3 9 5-9 5-9-5 9-5z" /><path d="m3 13 9 5 9-5" /><path d="m3 17.5 9 5 9-5" /></>,
  eye: <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>,
  plus: <><path d="M12 5v14M5 12h14" /></>,
  calc: <><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M8 7h8M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01" /></>,
  refund: <><path d="M7 7h11l-3-3" /><path d="M17 17H6l3 3" /></>,
  wallet: <><path d="M3 7a2 2 0 0 1 2-2h13v4" /><path d="M3 7v11a2 2 0 0 0 2 2h15V9H5a2 2 0 0 1-2-2z" /><circle cx="16" cy="14.5" r="1" /></>,
};

const base = 'inline-flex items-center justify-center rounded-md border-0 bg-transparent p-1.5 max-sm:p-2 text-muted-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

// What each action does, in one line, for the hover card (a `hint` prop replaces it).
const HINTS = {
  edit: 'Open it to change its details.',
  save: 'Save your changes.',
  print: 'Print it or save it as a PDF.',
  download: 'Download it as a PDF file.',
  book: 'Open it in the Ledger.',
  calendar: 'Choose a date range.',
  close: 'Close this window.',
  lock: 'Lock it so it cannot be changed.',
  delete: 'Delete it. You are asked to confirm first.',
  copy: 'Make a copy. Nothing is saved until you save it.',
  reset: 'Create a new code. The old one stops working at once.',
  key: 'Set a new password. Their sessions are signed out.',
  ban: 'Switch it off. Active sessions end at once.',
  check: 'Switch it back on.',
  unlock: 'Unlock it so it can be changed again.',
  refund: 'Record a refund, or a balance that settles it.',
  eye: 'Show the code again. Written to the activity history.',
};

export default function IconButton({ icon, label, hint, onClick, type = 'button', tone = 'default', disabled = false, className = '', placement = 'above', size: sizeProp }) {
  const ctxSize = useContext(IconSizeContext);
  const size = sizeProp || ctxSize;
  // Hovering the icon, or reaching it with the keyboard, opens a small card (it closes when the mouse leaves, even
  // after a click, so two cards never overlap) with the action name and a line of detail (like the ledger's
  // shared badge); the label is also the accessible name.
  const detail = hint === undefined ? HINTS[icon] : hint;
  return (
    <span className="group relative inline-flex">
      <button type={type} onClick={onClick} disabled={disabled} aria-label={detail ? `${label}. ${detail}` : label}
        className={`peer ${base} ${size === 'lg' ? '!p-2' : ''} ${tone === 'danger' ? 'hover:text-negative' : 'hover:text-foreground'} ${className}`}>
        <svg width={size === 'lg' ? 24 : 17} height={size === 'lg' ? 24 : 17} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{PATHS[icon]}</svg>
      </button>
      <span role="tooltip" className={`pointer-events-none invisible absolute ${placement === 'below' ? 'top-full mt-1.5' : 'bottom-full mb-1.5'} right-0 z-50 w-60 rounded-lg border border-border bg-card p-3 text-left text-xs font-normal normal-case text-foreground opacity-0 shadow-lg transition-opacity peer-hover:visible peer-hover:opacity-100 peer-focus-visible:visible peer-focus-visible:opacity-100`}>
        <span className={`block text-sm font-semibold ${tone === 'danger' ? 'text-negative' : ''}`}>{label}</span>
        {detail && <span className="mt-1 block text-muted-foreground">{detail}</span>}
      </span>
    </span>
  );
}
