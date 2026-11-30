// Browsers and password managers (1Password, LastPass, Bitwarden) like to offer saved logins in ordinary text boxes,
// such as an amount or a comment. This marks every text box in the app as "not a login" as soon as it appears. Boxes
// that really are part of signing in keep their own autocomplete value (username, current-password, new-password,
// email, one-time-code) and are left alone (and keep working with password managers), as are password fields, checkboxes and other non-text inputs.
const KEEP = new Set(['username', 'current-password', 'new-password', 'email', 'one-time-code']);
const NOT_TEXT = new Set(['password', 'hidden', 'checkbox', 'radio', 'file', 'range', 'color', 'submit', 'button', 'reset', 'image']);

function mark(el) {
  if (el.hasAttribute('data-form-type')) return;
  if (KEEP.has((el.getAttribute('autocomplete') || '').toLowerCase())) return;
  if (el.tagName === 'INPUT' && NOT_TEXT.has((el.getAttribute('type') || 'text').toLowerCase())) return;
  el.setAttribute('autocomplete', 'off');
  // iCloud Passwords (Safari and its Chrome extension) ignores autocomplete="off" and guesses from the id and name; it
  // never fills a field whose name says "search".
  if (!el.getAttribute('name')) el.setAttribute('name', `${el.id || 'field'}-search`);
  el.setAttribute('data-1p-ignore', '');
  el.setAttribute('data-lpignore', 'true');
  el.setAttribute('data-bwignore', '');
  el.setAttribute('data-form-type', 'other');
}

function scan(node) {
  if (!node || node.nodeType !== 1) return;
  if (node.matches('input, textarea')) mark(node);
  node.querySelectorAll('input, textarea').forEach(mark);
}

export function startNoAutofill() {
  if (typeof document === 'undefined' || !document.body) return;
  scan(document.body);
  new MutationObserver(records => records.forEach(r => r.addedNodes.forEach(scan)))
    .observe(document.body, { childList: true, subtree: true });
}
