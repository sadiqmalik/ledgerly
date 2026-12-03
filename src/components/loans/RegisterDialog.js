import React, { useEffect, useState } from 'react';
import { CommentBox, RichComment } from '../common/RichText';
import { api } from '../../services/dataAPI';
import Modal from '../common/Modal';
import CurrencySelect from '../common/CurrencySelect';
import { errorMessage } from '../common/format';
import { inputCls, btnPrimary, btnSecondary, Field, Toggle } from '../settings/ui';
import NamesInput from '../common/NamesInput';
import { useCurrencies } from '../../hooks/CurrencyContext';
import { notifyLoansChanged, useLoanNames } from './useLoanRegisters';
import { canAdmin } from './shared';
import Select from '../common/Select';
import MultiSelect from '../common/MultiSelect';
import RecordView from '../common/RecordView';
import { useBooks } from '../../hooks/BooksContext';

// Create (register null) or edit a register. The currency is locked once entries exist.
// A loan admin of an existing register also chooses which access codes may view it (view-only).
export default function RegisterDialog({ register, copyOf, onClose, onSaved, readOnly = false }) {
  const locked = Boolean(register && register.totals?.count > 0);
  const { books, book: openBook } = useBooks();
  const names = useLoanNames();
  const { active } = useCurrencies();
  // A duplicate (copyOf) pre-fills the people, description and currency; it starts with no entries or sharing.
  const src = register || copyOf;
  const [f, setF] = useState({
    name: register ? register.name : copyOf ? `${copyOf.name} (copy)` : '', borrower: src?.borrower || '', lender: src?.lender || '',
    description: src?.description || '', currency: src?.currency || active[0]?.code || 'USD',
    // A new loan starts linked to the ledger that is open; a loan with no ledger shows under every ledger.
    bookId: register ? (register.bookId || '') : (copyOf ? (copyOf.bookId || '') : (openBook?.id || '')),
    extra: (register || copyOf)?.ledgerIds?.filter(id => id !== (register || copyOf).bookId) || []
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = k => e => setF(s => ({ ...s, [k]: e.target.value }));
  // Sharing with access codes: `codes` is null until loaded (or when this account cannot manage it).
  const canShare = Boolean(register && canAdmin(register.role));
  const [codes, setCodes] = useState(null);
  const [shared, setShared] = useState([]);
  const [sharedAtLoad, setSharedAtLoad] = useState([]);
  const [codesError, setCodesError] = useState('');
  useEffect(() => {
    if (!canShare) return undefined;
    let live = true;
    api.get(`/loans/${register.id}/access-codes`).then(res => {
      if (!live) return;
      setCodes(res.data.codes); setShared(res.data.shared); setSharedAtLoad(res.data.shared); setCodesError('');
    }).catch(err => { if (live) { setCodes(null); setCodesError(errorMessage(err)); } });
    return () => { live = false; };
  }, [canShare, register?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggleCode = id => setShared(s => (s.includes(id) ? s.filter(x => x !== id) : [...s, id]));
  const sharingChanged = shared.length !== sharedAtLoad.length || shared.some(id => !sharedAtLoad.includes(id));

  const submit = async e => {
    e.preventDefault();
    const body = { name: f.name.trim(), borrower: f.borrower.trim(), lender: f.lender.trim(), description: f.description.trim() || null, bookId: f.bookId || null, extraLedgerIds: f.bookId ? f.extra.filter(id => id !== f.bookId) : [] };
    if (!body.name || !body.borrower || !body.lender) { setError('Enter a name, a borrower and a lender.'); return; }
    if (body.borrower.length > 120 || body.lender.length > 120) { setError('Too many names: borrower and lender can each be up to 120 characters in total.'); return; }
    const currency = f.currency.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(currency)) { setError('Choose a currency.'); return; }
    setBusy(true);
    try {
      let saved;
      if (register) {
        if (!locked) body.currency = currency;
        saved = (await api.put(`/loans/${register.id}`, body)).data;
        if (codes && sharingChanged) await api.put(`/loans/${register.id}/access-codes`, { codeIds: shared });
      } else {
        saved = (await api.post('/loans', { ...body, currency })).data;
      }
      notifyLoansChanged();
      onSaved(saved);
    } catch (err) { setError(errorMessage(err)); setBusy(false); }
  };

  if (readOnly && register) {
    return (
      <RecordView title="Loan" headline={register.name} chips={[register.settled ? 'Settled' : 'Open']} onClose={onClose}
        rows={[
          { label: 'Lender', value: register.lender },
          { label: 'Borrower', value: register.borrower },
          { label: 'Currency', value: register.currency },
          { label: 'Ledger', value: (register.ledgerNames || []).join(', ') || books.find(b => b.id === register.bookId)?.name },
          { label: 'Description', value: register.description ? <RichComment text={register.description} /> : null, wide: true }
        ]} />
    );
  }

  return (
    <Modal title={register ? 'Edit loan' : copyOf ? 'Duplicate loan' : 'New loan'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        {error && <p role="alert" className="text-sm text-negative">{error}</p>}
        <Field label="Name"><input className={inputCls} value={f.name} onChange={set('name')} required maxLength={120} /></Field>
        <Field label="Borrower (who took the loan)"><NamesInput value={f.borrower} onChange={v => setF(s => ({ ...s, borrower: v }))} items={names} inputClassName={inputCls} placeholder="Pick or type a name" /></Field>
        <Field label="Lender (who gave it)"><NamesInput value={f.lender} onChange={v => setF(s => ({ ...s, lender: v }))} items={names} inputClassName={inputCls} placeholder="Pick or type a name" /></Field>
        <Field label="Description"><CommentBox rows={3} value={f.description} onChange={set('description')} maxLength={500} /></Field>
        <Field label="Main ledger">
          <Select className={inputCls} value={f.bookId} onChange={e => setF(s => ({ ...s, bookId: e.target.value }))} aria-label="Main ledger">
            <option value="">No ledger (shown under every ledger)</option>
            {books.filter(b => b.active !== false).map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
          </Select>
        </Field>
        <p className="-mt-1 text-xs text-muted-foreground">Change it to move this loan to another ledger. It then shows in the new ledger (and in the ones chosen below).</p>
        {f.bookId && (
          <Field label="Also show in">
            <MultiSelect label="Also show in" allLabel="No other ledger" options={books.filter(b => b.active !== false && b.id !== f.bookId).map(b => ({ value: b.id, label: b.name }))}
              value={f.extra.filter(id => id !== f.bookId)} onChange={extra => setF(s => ({ ...s, extra }))} />
          </Field>
        )}
        <Field label="Currency">
          <CurrencySelect className={inputCls} value={f.currency} onChange={currency => setF(s => ({ ...s, currency }))} disabled={locked} aria-label="Currency" />
        </Field>
        {locked && <p id="loan-cur-hint" className="text-xs text-muted-foreground">The currency cannot change once the loan has entries.</p>}
        {canShare && !codes && codesError && (
          <p role="alert" className="text-sm text-negative">Could not load the access codes for this loan: {codesError}</p>
        )}
        {canShare && codes && (
          <div role="group" aria-label="Shared with access codes" className="space-y-2">
            <p className="text-sm font-medium text-foreground">Shared with access codes (view only)</p>
            {codes.length === 0 ? (
              <p className="text-xs text-muted-foreground">No access codes yet. A super administrator creates them in Admin &rsaquo; Access codes.</p>
            ) : (
              <>
                {codes.map(code => (
                  <Toggle key={code.id} label={code.name} checked={shared.includes(code.id)} onChange={() => toggleCode(code.id)} disabled={busy}
                    hint="On: this code can read the loan and its entries, but cannot change anything. Off: this code cannot see the loan." />
                ))}
                <p className="text-xs text-muted-foreground">The code also needs the Loans page turned on in Admin &rsaquo; Access codes.</p>
              </>
            )}
          </div>
        )}
        <div className="flex gap-2">
          <button type="submit" className={btnPrimary} disabled={busy}>{busy ? 'Saving...' : 'Save'}</button>
          <button type="button" className={btnSecondary} onClick={onClose} disabled={busy}>Cancel</button>
        </div>
      </form>
    </Modal>
  );
}
