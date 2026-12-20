// Page-level permissions. Each account or access code has a global allowlist of resources (pages). It is
// independent of book roles: a request needs the book role AND the resource. Super administrators always have
// every resource, so they cannot be locked out. src/auth/resources.mjs mirrors the lists below for the UI
// (test/auth/resources.test.js keeps them in step).
const RESOURCES = Object.freeze(['dashboard', 'ledger', 'memo', 'reports', 'items', 'projects', 'documents', 'diary', 'settings', 'loans']);
// Opt-in pages are never part of "every page" for a regular account: a super administrator has to switch them on for
// each admin (the Notebook is private to its owner, so nobody gets it by default).
const OPT_IN_RESOURCES = Object.freeze(['diary']);
const DEFAULT_ALL_RESOURCES = Object.freeze(RESOURCES.filter(key => !OPT_IN_RESOURCES.includes(key)));
// What a new access code gets when it is created without an explicit list.
const DEFAULT_CODE_RESOURCES = Object.freeze(['dashboard', 'ledger', 'memo', 'reports', 'items']);

// Master data (funds, holders, categories, parties) is shared lookup data: it is readable by every page that
// shows money or names (parties also by Documents). Writing it is Settings-only.
const LOOKUP_READERS = Object.freeze(['dashboard', 'ledger', 'memo', 'reports', 'projects', 'settings']);
const PARTY_READERS = Object.freeze([...LOOKUP_READERS, 'documents']);
// Project id/name/kind only (no financial summaries), so entries, documents and reports can label projects.
const PROJECT_NAME_READERS = Object.freeze(['dashboard', 'ledger', 'reports', 'projects', 'documents', 'diary']);

// Access codes are strictly view-only, so they can never be given the Settings page (it is where things are edited),
// whatever their saved list says.
// The Notebook is allowed (read only, and only the notebooks linked to the code's ledgers); it stays opt-in.
const CODE_RESOURCES = Object.freeze(RESOURCES.filter(key => key !== 'settings'));
const isResource = key => RESOURCES.includes(key);
// Canonical order, no duplicates, unknown keys dropped.
const normalizeResources = list => RESOURCES.filter(key => Array.isArray(list) && list.includes(key));
const normalizeCodeResources = list => CODE_RESOURCES.filter(key => Array.isArray(list) && list.includes(key));

// The pages an account may use. Unset (null/undefined) means full access for a regular account (existing
// accounts keep working) and the defaults for an access code.
const effectiveResources = account => {
  if (!account) return [];
  if (account.isSuperAdmin) return [...RESOURCES];
  if (Array.isArray(account.resources)) return account.accessCode ? normalizeCodeResources(account.resources) : normalizeResources(account.resources);
  // A present but non-array value is corrupt: grant nothing.
  if (account.resources !== undefined && account.resources !== null) return [];
  return account.accessCode ? [...DEFAULT_CODE_RESOURCES] : [...DEFAULT_ALL_RESOURCES];
};

// The same account as seen inside one book: a membership (or an access code's book entry) with its own page list uses
// that list there instead of the global one. Every check above then works unchanged on the result.
const forBook = (account, bookId) => {
  if (!account || account.isSuperAdmin) return account;
  const m = (account.memberships || []).find(x => x.bookId === bookId);
  if (!m) return account;
  return Array.isArray(m.resources) ? { ...account, resources: m.resources } : account;
};
// True when some book gives this page even though the global list may not (used before a book is known).
const hasResourceAnywhere = (account, key) => hasResource(account, key)
  || (account?.memberships || []).some(m => hasResource(forBook(account, m.bookId), key));

const hasResource = (account, key) => effectiveResources(account).includes(key);
// Loans: a register linked to a ledger needs the Loans page in that ledger; an unlinked one needs it anywhere (the global list).
// Access to a particular register is still decided by the account's loan roles.
// A register is { bookId, ledgerIds } (a plain book id or null also works): a linked one needs the page in ANY of its ledgers.
const loansPageOk = (account, register) => {
  if (!account) return false;
  if (account.isSuperAdmin) return true;
  const reg = register && typeof register === 'object' ? register : { bookId: register || null };
  const ids = [...new Set([...(reg.bookId ? [reg.bookId] : []), ...(reg.ledgerIds || [])])];
  if (ids.length === 0) return hasResource(account, 'loans');
  return ids.some(id => hasResource(forBook(account, id), 'loans'));
};
const hasAnyResource = (account, keys) => {
  const have = effectiveResources(account);
  return keys.some(key => have.includes(key));
};

// Which resources open a book API call: any one of the returned keys is enough. An empty list means no
// resource can (unknown paths fail closed). null means no resource gate (book-level guards still apply).
// rest is the path after /api/books/:b, e.g. '/entries/abc'.
const requiredResources = (method, rest, query = {}, body = null) => {
  const read = method === 'GET' || method === 'HEAD';
  const parts = rest.split('/').filter(Boolean);
  const [head, second] = parts;
  if (!head) return method === 'PUT' ? ['settings'] : null;
  switch (head) {
    case 'summary': return read ? ['dashboard'] : [];
    // The Memo page reads and writes the entries of memo funds only: the route handlers check that every fund involved is a memo fund.
    case 'entries':
      if (read) return ['ledger', ...(query.project ? ['projects'] : []), ...(query.fund ? ['memo'] : [])];
      return parts.length <= 2 && !['bulk'].includes(second) ? ['ledger', 'projects', 'memo'] : ['ledger', 'projects'];
    case 'transfers': return ['ledger'];
    case 'funds': case 'holders': case 'categories':
      if (read) return [...LOOKUP_READERS];
      // The Memo page may add a memo fund (the book role must still be Admin); every other fund change stays in Settings.
      return head === 'funds' && method === 'POST' && parts.length === 1 && body && body.kind === 'memo' ? ['settings', 'memo'] : ['settings'];
    case 'parties': return read ? [...PARTY_READERS] : ['settings'];
    case 'project-names': return read ? [...PROJECT_NAME_READERS] : [];
    case 'projects': return ['projects'];
    case 'years': return parts.length === 1 && read ? ['ledger', 'projects', 'memo', 'settings'] : ['settings'];
    case 'reports':
      if (second === 'profit') return ['dashboard', 'reports'];
      // The Memo page reads only the memo funds' totals from the Spending by report.
      return second === 'pivot' && read && query.memo === 'only' ? ['reports', 'memo'] : ['reports'];
    case 'documents': return ['documents'];
    // The Notebook lives under /api/diary (not under a book): worker/routes/diary.js checks the page and the ledger itself.
    case 'items': case 'item-locations': return ['items'];
    case 'profit':
      if (read) return ['ledger', 'settings'];
      if (second === 'preview' || second === 'fetch-rate') return ['ledger'];
      return second === 'rates' && method === 'PUT' ? ['ledger', 'settings'] : ['settings'];
    case 'appearance': case 'timezone': return read ? null : ['settings'];
    case 'entry-counts': return read ? ['settings'] : [];
    case 'export': return ['ledger', 'projects', 'documents', 'items']; // what is exported is limited to these pages in worker/routes/export.js
    case 'members': case 'active': return ['settings'];
    default: return [];
  }
};

module.exports = {
  RESOURCES, CODE_RESOURCES, OPT_IN_RESOURCES, DEFAULT_ALL_RESOURCES, DEFAULT_CODE_RESOURCES, LOOKUP_READERS, PARTY_READERS, PROJECT_NAME_READERS,
  forBook, hasResourceAnywhere, loansPageOk, isResource, normalizeResources, normalizeCodeResources, effectiveResources, hasResource, hasAnyResource, requiredResources
};
