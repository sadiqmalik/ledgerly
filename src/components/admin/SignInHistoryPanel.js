import React, { useEffect, useState } from 'react';
import { api } from '../../services/dataAPI';
import { errorText, btnSm, btnSmDanger } from '../settings/ui';
import Select from '../common/Select';
import Modal from '../common/Modal';
import { deviceSummary, relativeTime } from '../../utils/userAgent';

// Activity history: super administrators only. Sign-ins and main changes, newest first, one entry-style list, 10 per
// page with the ledger pager (each page asks the server for just those 10 plus the total).
const RESULT = {
  'sign-in': { label: 'Signed in', cls: 'bg-muted text-positive' },
  'sign-in-failed': { label: 'Failed', cls: 'bg-muted text-negative' },
  'sign-in-locked': { label: 'Locked out', cls: 'bg-[var(--chip-3-bg)] text-[var(--chip-3-fg)]' },
  'sign-out': { label: 'Signed out', cls: 'bg-muted text-muted-foreground' },
};
const METHOD = { password: 'Password', 'access-code': 'Access code' };
const PAGE = 10;
const pill = 'inline-block whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-medium';

// What the "Show" drop-down offers. events: the sign-in events asked for (null = all); 'changes' lists the activity log.
const SHOW = [
  ['everything', 'All activities'],
  ['all', 'All sign-in activity', null],
  ['ok', 'Successful sign-ins', ['sign-in']],
  ['failed', 'Failed attempts', ['sign-in-failed', 'sign-in-locked']],
  ['out', 'Sign-outs', ['sign-out']],
  ['changes', 'Changes'],
];

const CLEAR_CHOICES = [['7', 'Older than 7 days'], ['30', 'Older than 1 month'], ['90', 'Older than 3 months'], ['0', 'Everything']];

const localTime = at => {
  const d = new Date(at);
  return Number.isNaN(d.getTime()) ? at : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
};

// The request for one page of the current choice.
const urlFor = (show, who, page) => {
  const q = new URLSearchParams({ limit: String(PAGE), offset: String((page - 1) * PAGE) });
  if (who.startsWith('a:')) q.set('account', who.slice(2));
  if (show === 'everything') return `/admin/history?${q}`;
  if (show === 'changes') return `/admin/activity?${q}`;
  if (who.startsWith('c:')) q.set('code', who.slice(2));
  const events = (SHOW.find(s => s[0] === show) || SHOW[0])[2];
  if (events) q.set('event', events.join(','));
  return `/admin/sign-ins?${q}`;
};

export default function SignInHistoryPanel() {
  const [accounts, setAccounts] = useState([]);
  const [codes, setCodes] = useState([]);
  const [show, setShow] = useState('everything');
  const [who, setWho] = useState('');
  const [page, setPage] = useState(1);
  const [entries, setEntries] = useState(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [clearing, setClearing] = useState(false);
  const [clearDays, setClearDays] = useState('90');
  const [clearBusy, setClearBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const changes = show === 'changes';
  const signInsOnly = show !== 'changes' && show !== 'everything'; // only sign-in lists can show an access code
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const first = total ? (page - 1) * PAGE + 1 : 0;
  const last = Math.min(total, page * PAGE);

  useEffect(() => {
    api.get('/admin/accounts').then(res => setAccounts(res.data.accounts || [])).catch(() => {});
    api.get('/admin/access-codes').then(res => setCodes(res.data.accessCodes || [])).catch(() => {});
  }, []);

  useEffect(() => {
    let live = true;
    setEntries(null);
    setError('');
    api.get(urlFor(show, who, page))
      .then(res => {
        if (!live) return;
        const count = Number(res.data.total) || 0;
        const lastPage = Math.max(1, Math.ceil(count / PAGE));
        if (page > lastPage) { setPage(lastPage); return; } // the history shrank: show its last page
        setEntries(res.data.entries || []);
        setTotal(count);
      })
      .catch(err => { if (live) { setError(errorText(err)); setEntries([]); setTotal(0); } });
    return () => { live = false; };
  }, [show, who, page, reload]);

  // Any change of choice starts again at page 1.
  const choose = (nextShow, nextWho) => {
    setShow(nextShow);
    setWho(nextShow !== 'changes' && nextShow !== 'everything' ? nextWho : nextWho.startsWith('c:') ? '' : nextWho); // codes only sign in
    setPage(1);
  };

  const clearHistory = async () => {
    setClearBusy(true);
    try {
      const res = await api.delete('/admin/history', { data: { olderThanDays: Number(clearDays) } });
      const d = res.data.deleted || {};
      setNotice(`Removed ${d.signIns || 0} sign-in ${d.signIns === 1 ? 'entry' : 'entries'} and ${d.activity || 0} ${d.activity === 1 ? 'change' : 'changes'}.`);
      setClearing(false);
      setPage(1);
      setReload(n => n + 1);
    } catch (err) {
      setError(errorText(err));
      setClearing(false);
    } finally {
      setClearBusy(false);
    }
  };

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <p className="text-sm text-muted-foreground">
        Sign-ins, failed attempts, sign-outs and main changes (accounts, passwords, access, pages, access codes, ledgers, funds, loans, currencies, exports). Sign-ins are kept for a year. Passwords and codes are never stored.
      </p>

      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
        <div className="w-full min-w-0 sm:w-56">
          <Select value={show} onChange={e => choose(e.target.value, who)} aria-label="Show">
            {SHOW.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </Select>
        </div>
        <div className="w-full min-w-0 sm:w-64">
          <Select value={who} onChange={e => choose(show, e.target.value)} aria-label="Whose activity">
            <option value="">Everyone</option>
            {accounts.length > 0 && (
              <optgroup label="Admins">
                {accounts.map(a => <option key={a.id} value={`a:${a.id}`}>{a.name || a.username || a.email}</option>)}
              </optgroup>
            )}
            {signInsOnly && codes.length > 0 && (
              <optgroup label="Access codes">
                {codes.map(c => <option key={c.id} value={`c:${c.id}`}>{c.name}</option>)}
              </optgroup>
            )}
          </Select>
        </div>
        <button type="button" className={`${btnSmDanger} sm:ml-auto`} onClick={() => { setNotice(''); setClearDays('90'); setClearing(true); }}>Clear history</button>
      </div>

      {notice && <p role="status" className="text-sm text-muted-foreground">{notice}</p>}
      {error && <p role="alert" className="text-sm text-negative">{error}</p>}

      {entries === null ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : entries.length === 0 ? (
        <p className="rounded-xl border border-border bg-card px-3 py-4 text-sm text-muted-foreground">{changes ? 'No changes recorded yet for this choice.' : signInsOnly ? 'No sign-ins recorded yet for this choice.' : 'No activity recorded yet for this choice.'}</p>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {entries.map(e => ((e.kind ? e.kind === 'change' : changes) ? <ChangeRow key={`c${e.id}`} entry={e} /> : <SignInRow key={`s${e.id}`} entry={e} />))}
        </ul>
      )}

      {entries !== null && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="muted">{total ? `${first}-${last} of ${total}` : '0 entries'}</span>
          <div className="flex items-center gap-2">
            <button type="button" className="btn" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>Previous</button>
            <span>Page {page} / {pages}</span>
            <button type="button" className="btn" disabled={page >= pages} onClick={() => setPage(p => p + 1)}>Next</button>
          </div>
        </div>
      )}

      {clearing && (
        <Modal small title="Clear history" onClose={() => { if (!clearBusy) setClearing(false); }}>
          <div className="flex flex-col gap-3 text-sm">
            <p>Removes old sign-ins and changes to free up space. Cannot be undone.</p>
            <Select value={clearDays} onChange={e => setClearDays(e.target.value)} aria-label="What to remove">
              {CLEAR_CHOICES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </Select>
            <div className="flex justify-end gap-2">
              <button type="button" className={btnSm} onClick={() => setClearing(false)} disabled={clearBusy}>Cancel</button>
              <button type="button" className={btnSmDanger} onClick={clearHistory} disabled={clearBusy}>{clearBusy ? 'Clearing…' : 'Clear'}</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function TimeCell({ at }) {
  return (
    <div className="w-full shrink-0 text-xs text-muted-foreground sm:w-40">
      <span className="block text-foreground">{localTime(at)}</span>
      <span className="block text-xs text-muted-foreground">{relativeTime(at)}</span>
    </div>
  );
}

function SignInRow({ entry: e }) {
  const result = RESULT[e.event] || RESULT['sign-out'];
  const unknown = !e.accountId && !e.accessCodeId;
  const name = e.name || (unknown ? 'Unknown' : e.method === 'access-code' ? 'Access code' : 'Unknown');
  const sub = e.method === 'access-code' ? (e.accessCodeId ? 'access code' : '') : e.login || '';
  const device = deviceSummary(e.userAgent);
  const place = [e.ip, e.country].filter(Boolean).join(' · ');
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5 text-sm sm:flex-nowrap">
      <TimeCell at={e.at} />
      <div className="min-w-0 flex-1">
        <div className="break-words font-medium">
          {name}
          {sub && <span className="ml-1.5 break-all text-xs font-normal text-muted-foreground">{sub}</span>}
        </div>
        {(place || device) && (
          <div className="break-words text-xs text-muted-foreground">
            {[place, device].filter(Boolean).join(' · ')}
          </div>
        )}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-1">
        <span className={`${pill} bg-muted text-muted-foreground`}>{METHOD[e.method] || e.method}</span>
        <span className={`${pill} ${result.cls}`}>{result.label}</span>
      </div>
    </li>
  );
}

// One plain sentence per change. t: the target's name.
const SENTENCES = {
  'password-change': () => 'Changed own password',
  'password-reset': t => `Reset password of ${t}`,
  create: t => `Created account ${t}`,
  delete: t => `Deleted account ${t}`,
  disable: t => `Disabled account ${t}`,
  enable: t => `Enabled account ${t}`,
  profile: t => `Changed profile of ${t}`,
  'admin-type': (t, d) => (d.isSuperAdmin ? `Made ${t} a super administrator` : `Made ${t} a normal admin`),
  memberships: t => `Changed ledger access of ${t}`,
  'loan-memberships': t => `Changed loan access of ${t}`,
  resources: t => `Changed pages of ${t}`,
  'book-role': (t, d) => (d.role ? `Set ${t} as ${d.role} of a ledger` : `Removed ${t} from a ledger`),
  'create-access-code': t => `Created access code ${t}`,
  'reset-access-code': t => `Reset access code ${t}`,
  'reveal-access-code': t => `Showed access code ${t}`,
  'revoke-access-code': t => `Revoked access code ${t}`,
  'restore-access-code': t => `Restored access code ${t}`,
  'delete-access-code': t => `Deleted access code ${t}`,
  'code-resources': t => `Changed pages of access code ${t}`,
  'loan-codes': t => `Changed access codes of loan ${t}`,
  'create-book': t => `Created ledger ${t}`,
  'rename-book': (t, d) => `Renamed ledger ${t} to ${d.newName}`,
  'update-book': (t, d) => (d.baseCurrency ? `Changed base currency of ledger ${t} to ${d.baseCurrency}` : `Changed ledger ${t}`),
  'activate-book': t => `Reactivated ledger ${t}`,
  'deactivate-book': t => `Deactivated ledger ${t}`,
  'delete-book': t => `Deleted ledger ${t}`,
  'close-year': (t, d) => `Closed year ${d.year} of ledger ${t}`,
  'reopen-year': (t, d) => `Reopened year ${d.year} of ledger ${t}`,
  'create-fund': t => `Created fund ${t}`,
  'rename-fund': (t, d) => `Renamed fund ${t} to ${d.newName}`,
  'archive-fund': t => `Archived fund ${t}`,
  'unarchive-fund': t => `Brought back fund ${t}`,
  'delete-fund': t => `Deleted fund ${t}`,
  'create-loan': t => `Created loan ${t}`,
  'rename-loan': (t, d) => `Renamed loan ${t} to ${d.newName}`,
  'delete-loan': t => `Deleted loan ${t}`,
  'create-currency': t => `Added currency ${t}`,
  'update-currency': t => `Changed currency ${t}`,
  'delete-currency': t => `Deleted currency ${t}`,
  export: (t, d) => `Exported ${d.format === 'json' ? 'all data' : d.year ? `${d.year} entries` : 'entries'} of ledger ${t}${d.format ? ` (${String(d.format).toUpperCase()})` : ''}`,
  import: t => `Imported data into ${t}`,
  restore: t => `Restored ${t}`,
  appearance: t => `Changed appearance of ledger ${t}`,
  'time-zone': (t, d) => `Set time zone of ledger ${t} to ${d.timeZone || 'default'}`,
  'update-fund': t => `Changed fund ${t}`,
  'update-loan': t => `Changed loan ${t}`,
  'clear-history': (t, d) => (d.olderThanDays ? `Cleared history older than ${d.olderThanDays} days` : 'Cleared all history'),
};

function ChangeRow({ entry: e }) {
  const d = e.detail || {};
  const fallback = t => { const words = String(e.action || 'change').replace(/[-_]+/g, ' '); return `${words.charAt(0).toUpperCase()}${words.slice(1)} ${t}`.trim(); };
  const sentence = (SENTENCES[e.action] || fallback)(e.targetName || e.target || '', d);
  const actor = e.actor || {};
  const by = actor.name || actor.username || 'Unknown';
  const sub = actor.name && actor.username && actor.username !== actor.name ? actor.username : '';
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5 text-sm sm:flex-nowrap">
      <TimeCell at={e.at} />
      <div className="min-w-0 flex-1">
        <div className="break-words font-medium">{sentence}</div>
        <div className="break-words text-xs text-muted-foreground">
          by {by}{sub && <span className="ml-1.5 break-all">{sub}</span>}
        </div>
      </div>
    </li>
  );
}
