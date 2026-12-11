import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ChipShell, { PopRow } from '../common/ChipShell';
import SearchInput from '../common/SearchInput';
import { CommentBox, RichComment } from '../common/RichText';
import itemAPI from '../../services/itemAPI';
import { useLedger } from '../../hooks/LedgerContext';
import Modal from '../common/Modal';
import ConfirmDialog from '../common/ConfirmDialog';
import { errorMessage } from '../common/format';
import { inputCls, btnPrimary, btnSecondary, btnDanger, Field } from '../settings/ui';
import Select from '../common/Select';
import SharedBadge from '../common/SharedBadge';
import Stamp, { StampFooter } from '../common/Stamp';
import MultiSelect from '../common/MultiSelect';
import { useBooks } from '../../hooks/BooksContext';
import { useAuth } from '../../auth/AuthContext';
import { canAccess } from '../../auth/roles';
import { hasResource, forBook } from '../../auth/resources.mjs';
import IconButton from '../common/IconButton';
import ComboInput from '../common/ComboInput';
import RecordView from '../common/RecordView';


function ItemForm({ bookId, item, copyOf, locations, linkable, movable = [], onClose, onSaved }) {
  // A duplicate pre-fills every field from copyOf; Save creates a new item.
  const src = item || copyOf;
  // Location and ledgers belong to the item's main ledger; in another ledger they are shown, not edited.
  const isMain = !item || item.mainLedgerId === bookId;
  const fromOther = Boolean(copyOf && copyOf.mainLedgerId !== bookId);
  const [f, setF] = useState({
    name: src?.name || '', comment: src?.comment || '', owner: src?.owner || ''
  });
  // Location and place are plain text: an existing location is picked, a new name is created on save (with its place).
  const startLoc = fromOther ? null : locations.find(l => l.id === src?.locationId) || null;
  const [locText, setLocText] = useState(startLoc?.name || '');
  const [placeText, setPlaceText] = useState(startLoc?.place || '');
  const matched = locations.find(l => l.name.toLowerCase() === locText.trim().toLowerCase()) || null;
  const [extras, setExtras] = useState(() => (fromOther ? [] : (src?.ledgerIds || []).filter(x => x !== bookId && linkable.some(o => o.value === x))));
  const [moveTo, setMoveTo] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = k => e => setF(s => ({ ...s, [k]: e.target.value }));

  const submit = async e => {
    e.preventDefault();
    if (!f.name.trim()) { setError('Enter an item name.'); return; }
    const body = { name: f.name.trim(), comment: f.comment.trim() || null, owner: f.owner.trim() || null };
    if (isMain) body.extraLedgerIds = extras;
    setBusy(true);
    try {
      if (isMain && !(item && moveTo)) {
        // A known name picks that location; a new name creates it first (with its place).
        if (!locText.trim()) body.locationId = null;
        else if (matched) body.locationId = matched.id;
        else body.locationId = (await itemAPI.createLocation(bookId, { name: locText.trim(), place: placeText.trim() || null })).id;
      }
      if (item && isMain && moveTo) { body.moveToLedgerId = moveTo; body.locationId = null; body.extraLedgerIds = extras.filter(x => x !== moveTo); }
      if (item) await itemAPI.updateItem(bookId, item.id, body); else await itemAPI.createItem(bookId, body);
      onSaved();
    } catch (err) { setError(errorMessage(err)); setBusy(false); }
  };

  return (
    <Modal title={item ? 'Edit item' : copyOf ? 'Duplicate item' : 'Add item'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        {error && <p role="alert" className="text-sm text-negative">{error}</p>}
        <Field label="Item"><input className={inputCls} value={f.name} onChange={set('name')} required maxLength={200} /></Field>
        {isMain ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Location">
              <ComboInput value={locText} onChange={setLocText} items={locations.map(l => ({ id: l.id, name: l.name }))} inputClassName={inputCls}
                onPick={name => { const l = locations.find(x => x.name === name); if (l) setPlaceText(l.place || ''); }} placeholder="Pick or type a new one" noun="location" />
            </Field>
            <Field label="Country or place">
              <ComboInput value={matched ? (matched.place || "") : placeText} onChange={setPlaceText} disabled={Boolean(matched)} inputClassName={inputCls}
                items={[...new Set(locations.map(l => l.place).filter(Boolean))].map(n => ({ id: n, name: n }))} placeholder={matched ? '' : 'Pick or type'} noun="place" />
            </Field>
          </div>
        ) : (
          <Field label="Location">
            <p className="text-sm">{item.locationName ? `${item.locationName}${item.place ? ` \u00B7 ${item.place}` : ''}` : '(none)'}
              <span className="block text-xs text-muted-foreground">Change it in {item.sharedFrom}, the item's main ledger.</span></p>
          </Field>
        )}
        {isMain && linkable.length > 0 && (
          <Field label="Also show in ledgers">
            <MultiSelect label="Also show in ledgers" options={linkable} value={extras} onChange={setExtras} allLabel="No other ledger" />
          </Field>
        )}
        {item && isMain && movable.length > 0 && (
          <Field label="Move to ledger">
            <Select className={inputCls} value={moveTo} onChange={e => setMoveTo(e.target.value)}>
              <option value="">Keep in this ledger</option>
              {movable.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </Select>
            {moveTo && <span className="mt-1 block text-xs text-muted-foreground">The location is cleared: choose one in the new ledger afterwards.</span>}
          </Field>
        )}
        <Field label="Owner">
          <input className={inputCls} value={f.owner} onChange={set('owner')} maxLength={200} placeholder="Who it belongs to" />
        </Field>
        <Field label="Comment"><CommentBox rows={3} value={f.comment} onChange={set('comment')} maxLength={4000} /></Field>
        <div className="flex gap-2">
          <button type="submit" className={btnPrimary} disabled={busy}>{busy ? 'Saving...' : 'Save'}</button>
          <button type="button" className={btnSecondary} onClick={onClose} disabled={busy}>Cancel</button>
        </div>
      </form>
    </Modal>
  );
}

function LocationsModal({ bookId, locations, canEdit, onClose, onChanged }) {
  const [name, setName] = useState('');
  const [place, setPlace] = useState('');
  const [editId, setEditId] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [pendingLoc, setPendingLoc] = useState(null); // location awaiting delete confirmation, else null
  const [deleting, setDeleting] = useState(false);

  const reset =() => { setName(''); setPlace(''); setEditId(null); };
  const save = async e => {
    e.preventDefault();
    if (!name.trim()) { setError('Enter a location name.'); return; }
    const body = { name: name.trim(), place: place.trim() || null };
    setBusy(true);
    try {
      if (editId) await itemAPI.updateLocation(bookId, editId, body); else await itemAPI.createLocation(bookId, body);
      reset(); setError(''); onChanged();
    } catch (err) { setError(errorMessage(err)); }
    setBusy(false);
  };
  const remove = async l => {
    setDeleting(true);
    try { await itemAPI.deleteLocation(bookId, l.id); setError(''); onChanged(); } catch (err) { setError(errorMessage(err)); }
    setDeleting(false);
  };

  return (
    <>
    <Modal title="Locations" onClose={onClose}>
      <div className="space-y-3">
        {error && <p role="alert" className="text-sm text-negative">{error}</p>}
        {canEdit && (
          <form onSubmit={save} className="space-y-2 rounded-xl border border-border bg-card p-3">
            <h3 className="text-sm font-medium">{editId ? 'Edit location' : 'New location'}</h3>
            <div className="grid gap-2 sm:grid-cols-2">
              <Field label="Location name"><input className={inputCls} value={name} onChange={e => setName(e.target.value)} maxLength={120} /></Field>
              <Field label="Country or place"><input className={inputCls} value={place} onChange={e => setPlace(e.target.value)} maxLength={120} /></Field>
            </div>
            <div className="flex gap-2">
              <button type="submit" className={btnPrimary} disabled={busy}>{editId ? 'Save' : 'Add location'}</button>
              {editId && <button type="button" className={btnSecondary} onClick={reset}>Cancel</button>}
            </div>
          </form>
        )}
        {!locations.length && <p className="text-sm text-muted-foreground">No locations yet.</p>}
        <ul className="space-y-2" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {locations.map(l => (
            <li key={l.id} className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card px-3 py-2 text-sm ${editId === l.id ? 'border-accent' : 'border-border'}`}>
              <span className="min-w-0">
                <span className="font-medium">{l.name}</span>
                {l.place && <span className="text-muted-foreground"> · {l.place}</span>}
                <span className="ml-2 text-xs text-muted-foreground">{l.itemCount} {l.itemCount === 1 ? 'item' : 'items'}</span>
                <Stamp createdAt={l.createdAt} updatedAt={l.updatedAt} className="block text-xs text-muted-foreground" />
              </span>
              {canEdit && (
                <span className="flex shrink-0 gap-2">
                  <button type="button" className={`${btnSecondary} !px-2 !py-1 text-xs`} onClick={() => { setEditId(l.id); setName(l.name); setPlace(l.place || ''); setError(''); }}>Edit</button>
                  <button type="button" className={`${btnDanger} !px-2 !py-1 text-xs`} disabled={l.itemCount > 0} title={l.itemCount > 0 ? 'In use: move or delete its items first' : 'Delete this location'} onClick={() => setPendingLoc(l)}>Delete</button>
                </span>
              )}
            </li>
          ))}
        </ul>
      </div>
    </Modal>
    {pendingLoc && (
      <ConfirmDialog
        title="Delete location?"
        message={`Delete location "${pendingLoc.name}"?`}
        confirmLabel="Delete"
        tone="danger"
        busy={deleting}
        onConfirm={async () => { await remove(pendingLoc); setPendingLoc(null); }}
        onCancel={() => setPendingLoc(null)}
      />
    )}
    </>
  );
}

export default function ItemTracker() {
  const { book, canEdit } = useLedger();
  const { books } = useBooks();
  const { account } = useAuth();
  // Ledgers an item of this one may also be shown in: Editor there and the Item Vault page there.
  const linkable = useMemo(() => books.filter(b => b.id !== book.id && canAccess(account, b.id, 'editor') && hasResource(forBook(account, b.id), 'items'))
    .map(b => ({ value: b.id, label: b.name })), [books, book.id, account]);
  // Moving an item needs the Admin role in both ledgers and the Item Vault page in the new one (a super admin: any ledger).
  const movable = useMemo(() => books.filter(b => b.id !== book.id && (account?.isSuperAdmin || (canAccess(account, book.id, 'admin') && canAccess(account, b.id, 'admin') && hasResource(forBook(account, b.id), 'items'))))
    .map(b => ({ value: b.id, label: b.name })), [books, book.id, account]);
  const [items, setItems] = useState(null);
  const [locations, setLocations] = useState([]);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState(null); // null | {} (new) | item
  const [viewing, setViewing] = useState(null); // item shown read-only; its pencil opens the form
  const [showLocations, setShowLocations] = useState(false);
  const [pendingItem, setPendingItem] = useState(null); // item awaiting delete confirmation, else null
  const [deleting, setDeleting] = useState(false);
  const [n, setN] = useState(0);
  const reload = useCallback(() => setN(x => x + 1), []);
  const bookRef = useRef(book.id);
  bookRef.current = book.id;

  // A different book starts clean: no old rows, search text or open dialogs.
  useEffect(() => {
    setItems(null); setLocations([]); setError(''); setQ(''); setEditing(null); setViewing(null); setShowLocations(false); setPendingItem(null);
  }, [book.id]);

  useEffect(() => {
    let off = false;
    Promise.all([itemAPI.getItems(book.id), itemAPI.getLocations(book.id)])
      .then(([i, l]) => { if (!off) { setItems(i); setLocations(l); setError(''); } })
      .catch(e => { if (!off) setError(errorMessage(e)); });
    return () => { off = true; };
  }, [book.id, n]);

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return items || [];
    return (items || []).filter(i => [i.name, i.comment, i.locationName, i.place, i.owner].some(v => (v || '').toLowerCase().includes(term)));
  }, [items, q]);

  const remove = async i => {
    const id = book.id;
    setDeleting(true);
    try { await itemAPI.deleteItem(id, i.id); if (bookRef.current === id) reload(); } catch (e) { if (bookRef.current === id) setError(errorMessage(e)); }
    setDeleting(false);
  };

  return (
    <section className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <SearchInput className="w-40 sm:w-48" value={q} onChange={setQ} placeholder="Search items" />
        <div className="flex gap-2">
          <button type="button" className={btnSecondary} onClick={() => setShowLocations(true)}>Locations</button>
          {canEdit && <button type="button" className={btnPrimary} onClick={() => setEditing({})}>Add item</button>}
        </div>
      </div>
      {error && <p role="alert" className="text-sm text-negative">{error}</p>}
      {items && !shown.length && <p className="text-sm text-muted-foreground">No items.</p>}

      {shown.length > 0 && (
        <div className="grid items-stretch gap-2 grid-cols-[repeat(auto-fill,minmax(min(100%,12rem),1fr))]">
          {shown.map(i => (
            <div key={i.id} onClick={() => setViewing(i)}
              className="flex h-full min-w-0 cursor-pointer flex-col justify-center rounded-lg border border-border bg-card px-2.5 py-1.5 text-foreground hover:bg-muted/40">
              <div className="flex min-w-0 items-center gap-1.5">
                <svg aria-hidden="true" viewBox="0 0 24 24" className="size-3.5 shrink-0 text-accent" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 8 12 3 3 8v8l9 5 9-5V8z" /><path d="m3 8 9 5 9-5M12 13v8" /></svg>
                <ChipShell label={`Item: ${i.name}`} width={300} className="min-w-0 flex-1 text-sm font-medium text-foreground no-underline hover:no-underline"
                  onActivate={() => setViewing(i)}
                  popover={() => (
                    <div>
                      <div className="break-words text-sm font-semibold">{i.name}</div>
                      <div className="mt-1.5">
                        <PopRow k="Location">{i.locationName || '\u2014'}</PopRow>
                        {i.place && <PopRow k="Place">{i.place}</PopRow>}
                        {i.owner && <PopRow k="Owner">{i.owner}</PopRow>}
                        {i.sharedFrom && <PopRow k="Shared from">{i.sharedFrom}</PopRow>}
                      </div>
                      {i.comment && <RichComment text={i.comment} className="mt-1.5 line-clamp-4 text-xs text-muted-foreground" />}
                      <Stamp createdAt={i.createdAt} updatedAt={i.updatedAt} className="mt-2 border-t border-border pt-1.5 text-[11px] text-muted-foreground" />
                    </div>
                  )}>
                  <span className="truncate">{i.name}</span>
                </ChipShell>
                <SharedBadge kind="item" ledgerNames={i.ledgerNames} />
              </div>
              {(i.locationName || i.owner) && (
                <div className="mt-1 flex min-w-0 flex-wrap gap-1 border-t border-border pt-1">
                  {i.locationName && <span title="Location" className="inline-flex max-w-full items-center gap-0.5 rounded-full bg-muted px-1.5 text-[11px] leading-4 text-muted-foreground"><svg aria-hidden="true" viewBox="0 0 24 24" className="size-2.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" /><circle cx="12" cy="10" r="2.5" /></svg><span className="min-w-0 truncate">{i.locationName}{i.place ? ` \u00B7 ${i.place}` : ''}</span></span>}
                  {i.owner && <span title="Owner" className="inline-flex max-w-full items-center gap-0.5 rounded-full bg-accent/10 px-1.5 text-[11px] leading-4 text-muted-foreground"><svg aria-hidden="true" viewBox="0 0 24 24" className="size-2.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg><span className="min-w-0 truncate">{i.owner}</span></span>}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {viewing && (
        <RecordView title={viewing.name} onClose={() => setViewing(null)}
          tags={[viewing.sharedFrom && `Shared from ${viewing.sharedFrom}`]}
          rows={[
            { label: 'Location', value: viewing.locationName ? `${viewing.locationName}${viewing.place ? ` \u00B7 ${viewing.place}` : ''}` : '' },
            { label: 'Owner', value: viewing.owner },
            { label: 'Comment', value: viewing.comment ? <RichComment text={viewing.comment} /> : null, wide: true },
          ]}
          headerActions={canEdit && (
            <>
              {!viewing.sharedFrom && <IconButton icon="edit" label="Edit" placement="below" onClick={() => { setEditing(viewing); setViewing(null); }} />}
              <IconButton icon="copy" label="Duplicate" placement="below" onClick={() => { setEditing({ copy: viewing }); setViewing(null); }} />
              {!viewing.sharedFrom && <IconButton icon="delete" label="Delete" tone="danger" placement="below" onClick={() => { setPendingItem(viewing); setViewing(null); }} />}
            </>
          )}>
          <StampFooter createdAt={viewing.createdAt} updatedAt={viewing.updatedAt} />
        </RecordView>
      )}
      {editing && (
        <ItemForm bookId={book.id} item={editing.id ? editing : null} copyOf={editing.copy} locations={locations} linkable={linkable} movable={movable}
          onClose={() => setEditing(null)} onSaved={() => { reload(); setEditing(null); }} />
      )}
      {showLocations && (
        <LocationsModal bookId={book.id} locations={locations} canEdit={canEdit} onClose={() => setShowLocations(false)} onChanged={reload} />
      )}
      {pendingItem && (
        <ConfirmDialog
          title="Delete item?"
          message={`Delete "${pendingItem.name}"?`}
          confirmLabel="Delete"
          tone="danger"
          busy={deleting}
          onConfirm={async () => { await remove(pendingItem); setPendingItem(null); }}
          onCancel={() => setPendingItem(null)}
        />
      )}
    </section>
  );
}
