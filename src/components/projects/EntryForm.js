import React, { useEffect, useState } from 'react';
import { CommentBox, RichComment } from '../common/RichText';
import Modal from '../common/Modal';
import RefundEntry from '../common/RefundEntry';
import { api } from '../../services/dataAPI';
import { useLedger } from '../../hooks/LedgerContext';
import { errorMessage, findParty, todayISO } from '../common/format';
import PartyInput from '../common/PartyInput';
import ConfirmDialog from '../common/ConfirmDialog';
import QuantityPriceFields from '../common/QuantityPriceFields';
import { Field, Check, Toggle, SideSwitch, inputCls, btnPrimary, btnSecondary } from '../settings/ui';
import { amountMinorFromQuantityAndUnitPrice, parseQuantityInput, parseUnitPriceInput, quantityPriceFromEntry, validateQuantityPriceInputs } from '../../utils/entryQuantityPrice.mjs';
import Select from '../common/Select';
import RecordView from '../common/RecordView';
import Amount from '../common/Amount';
import IconButton from '../common/IconButton';
import { EntryDocumentsView } from '../ledger/EntryPanel';

// Add (entry == null) or edit/delete one project entry. Errors (423 year closed, ...) show inline.
export default function EntryForm({ bookId, project, metaKeys, labelOf, categories, entry, copyOf, canEdit, onClose, onSaved, onDuplicate }) {
  const editing = !!entry;
  // A duplicate (copyOf) pre-fills everything from another entry, dated today; Save creates a new entry.
  const src = entry || copyOf;
  const { isClosedDate, funds, book, parties, can } = useLedger();
  const [editMode, setEditMode] = useState(!entry); // an existing entry opens as a read-only view first, like Ledger entries
  const cur = funds.find(x => x.id === project.fundId)?.currency || book.baseCurrency;
  const entryClosed = editing && isClosedDate(entry.date);
  const entryQP = quantityPriceFromEntry(src || {});

  const [f, setF] = useState(() => ({
    date: entry?.date || todayISO(),
    categoryId: src?.categoryId || '',
    comment: src?.comment || '',
    quantity: entryQP.quantityText,
    unitPrice: entryQP.unitPriceText,
    direction: src?.direction || 'dr',
    meta: { ...(src?.meta || {}) },
    status: src?.status || 'pending',
    paidDate: entry?.paidDate || '',
    exclude: !!src?.exclude,
  }));
  const [party, setParty] = useState(src?.partyName || '');
  // Duplicating can send the copy to another open project (it then uses that project's fund).
  const [targets, setTargets] = useState([]);
  const [targetId, setTargetId] = useState(project.id);
  useEffect(() => {
    if (!copyOf) return undefined;
    let off = false;
    api.get(`/books/${bookId}/projects`).then(r => { if (off) return; const open = (Array.isArray(r.data) ? r.data : []).filter(p => p.status !== 'closed' && p.fundId); setTargets(open); setTargetId(id => (open.some(p => p.id === id) ? id : open[0]?.id || id)); }).catch(() => {});
    return () => { off = true; };
  }, [bookId, copyOf]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [refunding, setRefunding] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const dateClosed = isClosedDate(f.date);
  const set = (k, v) => setF(s => ({ ...s, [k]: v }));
  // Picking a category switches the direction to that category's default (the user can still flip it afterwards).
  const pickCategory = id => setF(s => ({ ...s, categoryId: id, direction: categories.find(c => c.id === id)?.defaultDirection || s.direction }));
  const quantityPreview = parseQuantityInput(f.quantity);
  const unitPricePreview = parseUnitPriceInput(f.unitPrice);
  const totalPreview = quantityPreview && unitPricePreview
    ? amountMinorFromQuantityAndUnitPrice(quantityPreview.thousandths, unitPricePreview)
    : null;

  const submit = async e => {
    e.preventDefault();
    if (dateClosed || entryClosed) return;
    const qp = validateQuantityPriceInputs(f.quantity, f.unitPrice);
    if (qp.error) return setErr(qp.error);
    if (!f.date) return setErr('Date is required.');
    const meta = {};
    metaKeys.forEach(k => { if ((f.meta[k] || '').trim()) meta[k] = f.meta[k].trim(); });
    const common = {
      date: f.date, categoryId: f.categoryId || null, comment: f.comment.trim() || null,
      quantity: qp.quantity, unitPrice: qp.unitPrice, amount: qp.amount,
      direction: f.direction, meta, exclude: f.exclude,
      ...(project.trackPaid ? { status: f.status, paidDate: f.status === 'paid' ? (f.paidDate || f.date) : null } : {}),
    };
    // Party: unchanged -> nothing sent; cleared -> null; a listed name -> its id; a new name -> created on save.
    const partyName = party.trim();
    const partyChanged = partyName !== (entry?.partyName || '');
    if (partyChanged || (!editing && partyName)) {
      if (!partyName) common.partyId = null;
      else { const p = findParty(parties, partyName); if (p) common.partyId = p.id; else common.partyName = partyName; }
    }
    setBusy(true); setErr('');
    try {
      if (editing) {
        const body = {};
        Object.keys(common).forEach(k => {
          if (k === 'partyId' || k === 'partyName') { body[k] = common[k]; return; }
          const a = JSON.stringify(common[k]);
          const b = JSON.stringify(
            k === 'meta' ? (entry.meta || {})
              : k === 'exclude' ? !!entry.exclude
                : k === 'quantity' ? entryQP.quantity
                  : k === 'unitPrice' ? entryQP.unitPrice
                    : k === 'amount' ? entryQP.amount
                      : (entry[k] ?? null)
          );
          if (a !== b) body[k] = common[k];
        });
        if (Object.keys(body).length) await api.put(`/books/${bookId}/entries/${entry.id}`, body);
      } else {
        const dest = copyOf ? (targets.find(p => p.id === targetId) || targets[0] || project) : project;
        await api.post(`/books/${bookId}/entries`, { ...common, fundId: dest.fundId, projectId: dest.id });
      }
      onSaved();
    } catch (ex) { setErr(errorMessage(ex)); setBusy(false); }
  };

  const remove = async () => {
    setBusy(true); setErr('');
    try { await api.delete(`/books/${bookId}/entries/${entry.id}`); onSaved(); }
    catch (ex) { setErr(errorMessage(ex)); setBusy(false); }
  };

  const projectClosed = editing && project.status === 'closed'; // a closed project's entries are read-only; they can still be duplicated
  const ro = !canEdit || entryClosed || projectClosed;
  if (refunding) return <RefundEntry entry={entry} onClose={() => setRefunding(false)} onSaved={onSaved} />;

  if (editing && (ro || !editMode)) {
    const catName = categories.find(c => c.id === entry.categoryId)?.name;
    const rows = [
      { label: 'Date', value: entry.date },
      { label: 'Category', value: catName },
      ...metaKeys.map(k => ({ label: labelOf(k), value: (entry.meta || {})[k] })),
      { label: 'Party', value: entry.partyName },
      ...(project.trackPaid ? [{ label: 'Status', value: entry.status }, { label: 'Paid date', value: entry.status === 'paid' ? entry.paidDate : '' }] : []),
      { label: 'Comment', value: entry.comment ? <RichComment text={entry.comment} /> : null, wide: true },
    ];
    return (
      <RecordView title="Entry" onClose={onClose}
        headline={<Amount currency={entry.currency || cur} minor={entry.amount} tone={entry.direction} />}
        chips={[entry.direction === 'cr' ? 'Credit' : 'Debit', entry.exclude && 'Excluded from totals', projectClosed && 'Project closed', entryClosed && `\u{1F512} Closed year ${entry.date.slice(0, 4)}`]}
        rows={rows}
        headerActions={ro ? (canEdit && projectClosed && !entryClosed && !entry.linkId && onDuplicate && (
          <IconButton icon="copy" label="Duplicate" placement="below" onClick={() => onDuplicate(entry)} />
        )) : (
          <>
            <IconButton icon="edit" label="Edit" placement="below" onClick={() => setEditMode(true)} />
            {!entry.linkId && <IconButton icon="refund" label="Refund / Balance" placement="below" onClick={() => setRefunding(true)} disabled={busy} />}
            {!entry.linkId && onDuplicate && <IconButton icon="copy" label="Duplicate" placement="below" onClick={() => onDuplicate(entry)} disabled={busy} />}
            <IconButton icon="delete" label="Delete" tone="danger" placement="below" onClick={() => setConfirmingDelete(true)} disabled={busy} />
          </>
        )}>
        {err && <div className="alert alert-error" role="alert">{err}</div>}
        {can('documents') && <EntryDocumentsView bookId={book.id} entryId={entry.id} />}
        {confirmingDelete && (
          <ConfirmDialog title="Delete entry?" message="Delete this entry?" confirmLabel="Delete" tone="danger" busy={busy}
            onConfirm={async () => { await remove(); setConfirmingDelete(false); }} onCancel={() => setConfirmingDelete(false)} />
        )}
      </RecordView>
    );
  }

  return (
    <>
    <Modal title={editing ? 'Edit entry' : copyOf ? 'Duplicate entry' : 'Add entry'} onClose={editing ? () => { setEditMode(false); setErr(''); } : onClose}>
      <form onSubmit={submit} className="space-y-5">
        <fieldset disabled={ro || busy} className="m-0 min-w-0 space-y-4 border-0 p-0">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Date"><input type="date" min="1900-01-01" max="9999-12-31" className={inputCls} value={f.date} onChange={e => set('date', e.target.value)} /></Field>
            <Field label="Category">
              <Select className={inputCls} value={f.categoryId} onChange={e => pickCategory(e.target.value)}>
                <option value="">(none)</option>
                {categories.filter(c => !c.archived || c.id === entry?.categoryId).map(c => <option key={c.id} value={c.id}>{c.name}{c.archived ? ' (archived)' : ''}</option>)}
              </Select>
            </Field>
          </div>
          {copyOf && targets.length > 0 && (
            <Field label="Project">
              <Select className={inputCls} value={targetId} onChange={e => setTargetId(e.target.value)}>
                {targets.slice().sort((a, b) => a.name.localeCompare(b.name)).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </Select>
            </Field>
          )}
          <QuantityPriceFields
            idPrefix="project-entry"
            quantity={f.quantity}
            unitPrice={f.unitPrice}
            onQuantityChange={v => set('quantity', v)}
            onUnitPriceChange={v => set('unitPrice', v)}
            currency={cur}
            totalMinor={totalPreview}
            inputClassName={inputCls}
            layoutClassName="grid grid-cols-3 gap-3"
            renderField={({ label, children }) => <Field label={label}>{children}</Field>}
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="block text-sm font-medium text-foreground"><label htmlFor="project-entry-party" className="block">Party</label>
            <div className="mt-1"><PartyInput id="project-entry-party" value={party} onChange={setParty} parties={parties} disabled={ro || busy} /></div></div>
          {metaKeys.map(k => (
            <Field key={k} label={labelOf(k)}>
              <input className={inputCls} value={f.meta[k] || ''} onChange={e => setF(s => ({ ...s, meta: { ...s.meta, [k]: e.target.value } }))} />
            </Field>
          ))}
            {project.trackPaid && <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-md border border-border bg-muted/30 px-3 py-2 sm:col-span-2">
              <div className="min-w-0">
                <Toggle compact label="Paid" checked={f.status === 'paid'} onChange={v => set('status', v ? 'paid' : 'pending')} disabled={ro || busy} />
                <span className="block text-xs text-muted-foreground">{f.status === 'paid' ? 'Marked as paid.' : 'Still pending. Switch on once paid.'}</span>
              </div>
              {f.status === 'paid' && (
                <label className="flex items-center gap-2 text-sm text-muted-foreground">Paid on
                  <input type="date" min="1900-01-01" max="9999-12-31" className="rounded-md border border-border bg-background px-2 py-1 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-accent" value={f.paidDate} onChange={e => set('paidDate', e.target.value)} disabled={ro || busy} />
                </label>
              )}
            </div>}
          </div>
          <Field label="Comment"><CommentBox rows={Math.min(8, Math.max(2, f.comment.split('\n').length + 1))} value={f.comment} onChange={e => set('comment', e.target.value)} disabled={ro || busy} /></Field>
          <div className="space-y-3">
          <SideSwitch label="Credit (refund)" hint="On: credit, money coming back such as a refund. Off: debit, money spent on this project." offValue="dr" onValue="cr" value={f.direction} onChange={v => set('direction', v)} disabled={ro || busy} />
          <Toggle label="Count in ledger totals" hint="Off keeps the entry as a record, dimmed, but leaves it out of the fund balance and all totals." checked={!f.exclude} onChange={v => set('exclude', !v)} />
          </div>
        </fieldset>
        {(dateClosed || entryClosed) && <p role="alert" className="text-sm text-negative">{(entryClosed ? entry.date : f.date).slice(0, 4)} is closed. {entryClosed ? 'Reopen it in Settings \u203a Years to make changes.' : 'Pick a date in an open year, or reopen it in Settings \u203a Years.'}</p>}
        {err && <p role="alert" className="text-sm text-negative">{err}</p>}
        {!ro && (
          <div className="flex items-center justify-between gap-2 border-t border-border pt-4">
            <span />
            <div className="flex gap-2">
              <button type="button" className={btnSecondary} onClick={editing ? () => { setEditMode(false); setErr(''); } : onClose}>Cancel</button>
              <button type="submit" className={btnPrimary} disabled={busy || dateClosed}>{editing ? 'Save' : 'Add'}</button>
            </div>
          </div>
        )}
      </form>
    </Modal>
    </>
  );
}
