import React, { useState } from 'react';
import EditHeader from '../common/EditHeader';
import IconButton from '../common/IconButton';
import { CommentBox, RichComment } from '../common/RichText';
import { api } from '../../services/dataAPI';
import Modal from '../common/Modal';
import { errorMessage } from '../common/format';
import { inputCls, btnPrimary, btnSecondary, Field, Toggle } from '../settings/ui';
import { useAppZone, inheritedFrom, ZoneSelect } from './shared';

// Create (category null) or rename a diary category. The description is the category's main note.
export default function CategoryForm({ base, category, notebookZone = null, onClose, onSaved }) {
  const appZone = useAppZone();
  const inherited = inheritedFrom([[notebookZone, 'notebook']], appZone);
  const [f, setF] = useState({ name: category?.name || '', description: category?.description || '', timeZone: category?.timeZone || '', layout: category?.layout || 'rows' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async e => {
    e.preventDefault();
    if (!f.name.trim()) { setError('Enter a name.'); return; }
    const body = { name: f.name.trim(), description: f.description.trim() || null, timeZone: f.timeZone || null, layout: f.layout };
    setBusy(true);
    try {
      const r = category
        ? await api.put(`${base}/categories/${category.id}`, body)
        : await api.post(`${base}/categories`, body);
      onSaved(r.data);
    } catch (err) { setError(errorMessage(err)); setBusy(false); }
  };
  return (
    <Modal title={category ? 'Edit category' : 'New category'} onClose={onClose} bare>
      <form onSubmit={submit} className="space-y-3">
        <EditHeader title={category ? 'Edit category' : 'New category'} onClose={onClose}
          actions={<IconButton icon="save" label="Save" type="submit" placement="below" disabled={busy} />} />
        {error && <p role="alert" className="text-sm text-negative">{error}</p>}
        <Field label="Name"><input className={inputCls} value={f.name} onChange={e => setF(s => ({ ...s, name: e.target.value }))} required maxLength={80} autoFocus placeholder="A person or a topic, for example Car" /></Field>
        <Field label="Main note (optional)"><CommentBox rows={4} value={f.description} onChange={e => setF(s => ({ ...s, description: e.target.value }))} maxLength={2000} placeholder="Shown at the top of the category" /></Field>
        <Field label="Time zone"><ZoneSelect value={f.timeZone} onChange={v => setF(s => ({ ...s, timeZone: v }))} inherited={inherited} disabled={busy} /></Field>
        <Toggle label="Show entries in columns" hint="On: side by side in columns. Off: one under another in rows." checked={f.layout === 'columns'} onChange={() => setF(s => ({ ...s, layout: s.layout === 'columns' ? 'rows' : 'columns' }))} disabled={busy} />
      </form>
    </Modal>
  );
}
