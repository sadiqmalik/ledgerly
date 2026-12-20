import React, { useEffect, useMemo, useState } from 'react';
import IconButton from '../common/IconButton';
import { api } from '../../services/dataAPI';
import { useLedger } from '../../hooks/LedgerContext';
import { useAuth } from '../../auth/AuthContext';
import { hasResource, forBook } from '../../auth/resources.mjs';
import { errorMessage } from '../common/format';
import Amount from '../common/Amount';
import FundDot from '../common/FundDot';
import Modal from '../common/Modal';
import CurrencySelect from '../common/CurrencySelect';
import { StampFooter } from '../common/Stamp';
import { Field, inputCls, btnSm, btnSmPrimary } from '../settings/ui';

const DEFAULT_COLOR = '#2f5d50';

// Memo funds: money you only track. One small card per fund with what came in and went out, and a link to its entries.
export default function Memo() {
  const { book, funds, version, notifyChanged, role } = useLedger();
  const { account } = useAuth();
  const isAdmin = role === 'admin' || !!account?.isSuperAdmin;
  const canOpenEntries = hasResource(forBook(account, book.id), 'ledger'); // the entries list is on the Ledger page
  const memo = useMemo(() => funds.filter(f => f.kind === 'memo' && !f.archived), [funds]);
  const [totals, setTotals] = useState({ dr: {}, cr: {} });
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    let off = false;
    const get = direction => api.get(`/books/${book.id}/reports/pivot`, { params: { rows: 'fund', direction, memo: 'only' } })
      .then(r => Object.fromEntries((r.data.rows || []).map(x => [x.id, x.total])));
    Promise.all([get('dr'), get('cr')]).then(([dr, cr]) => { if (!off) setTotals({ dr, cr }); }).catch(() => {});
    return () => { off = true; };
  }, [book.id, version]);

  return (
    <section aria-label="Memo" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">Money you only track. Never part of Total or Usable.</p>
        <div className="flex items-center gap-2">
          {isAdmin && <button type="button" className={btnSmPrimary} onClick={() => setAdding(true)}>New memo fund</button>}
        </div>
      </div>
      {!memo.length ? (
        <p className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">
          No memo funds yet.{isAdmin ? ' Press New memo fund, for example "Household", then add expenses to it.' : ' An administrator can add one.'}
        </p>
      ) : (
        <div className="grid items-stretch gap-3 grid-cols-[repeat(auto-fill,minmax(min(100%,16rem),1fr))]">
          {memo.map(f => (
            <a key={f.id} {...(canOpenEntries ? { href: `#/ledger?fund=${f.id}&year=all` } : {})}
              className={`flex flex-col rounded-xl border border-border bg-card p-4 text-foreground no-underline ${canOpenEntries ? 'hover:bg-muted/40' : ''}`}>
              <h2 className="flex min-w-0 items-center gap-1.5 truncate text-lg font-semibold" title={f.name}><FundDot color={f.color} /><span className="truncate">{f.name}</span></h2>
              <dl className="mt-3 space-y-1 text-sm">
                <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Out (debit)</dt><dd><Amount currency={f.currency} minor={totals.dr[f.id] || 0} /></dd></div>
                <div className="flex justify-between gap-2"><dt className="text-muted-foreground">In (credit)</dt><dd><Amount currency={f.currency} minor={totals.cr[f.id] || 0} /></dd></div>
                <div className="flex justify-between gap-2 border-t border-border pt-1 font-semibold"><dt>Balance</dt><dd><Amount currency={f.currency} minor={f.balance} /></dd></div>
              </dl>
              <StampFooter createdAt={f.createdAt} updatedAt={f.updatedAt} />
            </a>
          ))}
        </div>
      )}
      {adding && <NewMemoFund book={book} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); notifyChanged(); }} />}
    </section>
  );
}

function NewMemoFund({ book, onClose, onSaved }) {
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState(book.baseCurrency);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async e => {
    e.preventDefault();
    if (!name.trim()) { setError('Enter a name.'); return; }
    setBusy(true);
    try {
      await api.post(`/books/${book.id}/funds`, { name: name.trim(), kind: 'memo', isReserved: false, currency, holderId: null, color: DEFAULT_COLOR });
      onSaved();
    } catch (err) { setError(errorMessage(err)); setBusy(false); }
  };
  return (
    <Modal title="New memo fund" onClose={onClose} bare>
      <div className="mb-4 flex items-start justify-between gap-3 rounded-xl border border-border bg-muted/30 px-4 py-3">
        <h3 className="min-w-0 break-words text-xl font-semibold text-foreground" style={{ margin: 0 }}>New memo fund</h3>
        <IconButton icon="close" label="Close" placement="below" onClick={onClose} />
      </div>
      <form onSubmit={save}>
        {error && <div className="alert alert-error" role="alert">{error}</div>}
        <div className="grid grid-cols-2 gap-x-3">
          <Field label="Name"><input className={inputCls} value={name} onChange={e => setName(e.target.value)} placeholder="Household" autoFocus /></Field>
          <Field label="Currency"><CurrencySelect className={inputCls} value={currency} onChange={setCurrency} /></Field>
        </div>
        <div className="mt-3 flex gap-2">
          <button type="submit" className={btnSmPrimary} disabled={busy}>Save</button>
          <button type="button" className={btnSm} onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Modal>
  );
}
