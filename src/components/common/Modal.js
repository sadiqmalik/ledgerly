import React, { useEffect, useRef } from 'react';
import IconButton from './IconButton';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const FIELDS = 'input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled])';

// Open modals, oldest first. Only the last one reacts to Escape.
const stack = [];

// Dialog: centred modal on desktop, full-width sheet on phones. `side` makes it a right-hand panel on desktop;
// `bare` leaves out the title bar and its close button: the content draws its own header (with a close button).
// `wide` gives a roomier dialog for long forms (admin users and access codes); `small` a narrow one for short prompts; `tiny` a pocket-sized one (the calculator).
// Focus moves to the first field on open, is trapped inside, and returns to the opener on close.
// A backdrop click asks for confirmation when anything in the form was changed.
export default function Modal({ title, onClose, side = false, wide = false, small = false, tiny = false, bare = false, children }) {
  const dialog = useRef(null);
  const dirty = useRef(false);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const opener = document.activeElement;
    const token = {};
    stack.push(token);
    const el = dialog.current;
    if (el) {
      // Start on the first form field; with none (a read-only view) on the dialog itself, so no icon button gets a focus
      // ring or opens its tooltip the moment the dialog opens. Tab still reaches every button.
      const first = el.querySelector(FIELDS);
      if (first && !el.contains(document.activeElement)) first.focus();
      else if (!first && !el.contains(document.activeElement)) { el.tabIndex = -1; el.style.outline = 'none'; el.focus(); }
    }
    const onKey = e => {
      if (stack[stack.length - 1] !== token) return;
      if (e.key === 'Escape') {
        if (e.defaultPrevented) return;
        // A popover (select, menu) inside the dialog is the topmost layer: let it close first.
        if (el && el.querySelector('[aria-expanded="true"]')) return;
        closeRef.current();
      } else if (e.key === 'Tab' && el) {
        const nodes = Array.from(el.querySelectorAll(FOCUSABLE)).filter(n => n.offsetParent !== null || n === document.activeElement);
        if (!nodes.length) { e.preventDefault(); return; }
        const firstN = nodes[0]; const lastN = nodes[nodes.length - 1];
        if (!el.contains(document.activeElement)) { e.preventDefault(); firstN.focus(); }
        else if (e.shiftKey && document.activeElement === firstN) { e.preventDefault(); lastN.focus(); }
        else if (!e.shiftKey && document.activeElement === lastN) { e.preventDefault(); firstN.focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    // The page behind stays still while a dialog is open (phones otherwise scroll it under the sheet).
    // Several dialogs can be open at once and close in any order, so the page is unlocked only when the last one
    // closes (restoring a remembered value per dialog left the page stuck at overflow:hidden).
    const body = document.body;
    if (stack.length === 1) body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      const i = stack.indexOf(token);
      if (i >= 0) stack.splice(i, 1);
      if (!stack.length) body.style.overflow = '';
      if (opener && typeof opener.focus === 'function' && document.contains(opener)) opener.focus();
    };
  }, []);

  const backdrop = e => {
    if (e.target !== e.currentTarget) return;
    if (dirty.current && !window.confirm('Discard your changes?')) return;
    onClose();
  };

  return (
    <div className={`fixed inset-0 z-50 flex bg-black/40 ${side ? 'items-end md:items-stretch md:justify-end' : 'items-end md:items-center md:justify-center'}`}
      onMouseDown={backdrop}>
      <div ref={dialog} role="dialog" aria-modal="true" aria-label={title}
        onInput={() => { dirty.current = true; }}
        className={`bg-card text-card-foreground w-full min-w-0 max-h-[92dvh] overflow-y-auto overflow-x-hidden overscroll-contain p-4 md:p-5 max-md:pb-[max(1rem,env(safe-area-inset-bottom))] rounded-t-2xl ${side ? 'md:max-w-md md:max-h-none md:rounded-none md:border-l md:border-border' : `${wide ? 'md:max-w-2xl' : tiny ? 'md:max-w-[17rem]' : small ? 'md:max-w-sm' : 'md:max-w-lg'} md:rounded-2xl`}`}>
        {!bare && (
          <div className="sticky top-0 z-20 mb-4 flex items-start justify-between gap-3 rounded-xl border border-border bg-muted px-4 py-3">
            <h2 className="min-w-0 break-words text-xl font-semibold leading-snug text-foreground" style={{ margin: 0 }}>{title}</h2>
            <IconButton icon="close" label="Close" placement="below" onClick={onClose} />
          </div>
        )}
        {children}
      </div>
    </div>
  );
}
