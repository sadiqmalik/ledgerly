import React, { useEffect, useState } from 'react';
import dataAPI from '../../services/dataAPI';
import { useLedger } from '../../hooks/LedgerContext';
import { errorMessage, writeLocal } from '../common/format';
import Amount from '../common/Amount';
import FundDot from '../common/FundDot';
import IconButton from '../common/IconButton';
import EntryTable from '../ledger/EntryTable';
import EntryPanel from '../ledger/EntryPanel';

const PAGE_SIZE = 100;

// One memo fund's entries, for an account that has the Memo page but not the Ledger page (the server only lets it
// read and change entries of memo funds). Same list and entry panel as the Ledger.
export default function MemoFund({ fundId }) {
  const { book, funds, version, notifyChanged, canQuickAdd, openQuickAdd } = useLedger();
  const fund = funds.find(f => f.id === fundId && f.kind === 'memo');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    if (!fund) return undefined;
    let off = false;
    setError('');
    dataAPI.getEntries(book.id, { fund: fundId, page, pageSize: PAGE_SIZE })
      .then(d => { if (!off) setData(d); })
      .catch(err => { if (!off) setError(errorMessage(err, 'Could not load entries.')); });
    return () => { off = true; };
  }, [book.id, fundId, page, version, fund]);

  if (!fund) return <p className="muted">This memo fund does not exist or is not available here. <a className="text-accent underline" href="#/memo">Back to Memo</a></p>;
  const pages = data ? Math.max(1, Math.ceil(data.count / PAGE_SIZE)) : 1;
  const add = () => { writeLocal(`ledger.lastFund.${book.id}`, fundId); openQuickAdd('Other'); };

  return (
    <section aria-label={fund.name} className="space-y-3 pb-20 xl:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <a href="#/memo" className="text-sm text-accent underline">Memo</a>
          <span className="text-muted-foreground" aria-hidden="true">/</span>
          <h2 className="flex min-w-0 items-center gap-1.5 truncate text-lg font-semibold"><FundDot color={fund.color} /><span className="truncate">{fund.name}</span></h2>
          <span className="text-sm text-muted-foreground">Balance <Amount currency={fund.currency} minor={fund.balance} /></span>
        </div>
        {canQuickAdd && <IconButton size="lg" icon="plus" label="Add entry" className="!bg-accent !text-accent-foreground hover:!opacity-90" onClick={add} />}
      </div>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <div className="card p-0"><div className="p-3">
        {data ? <EntryTable rows={data.rows} onSelect={setSelected} /> : !error && <p className="muted">Loading...</p>}
      </div></div>
      {data && data.count > PAGE_SIZE && (
        <div className="flex items-center justify-between gap-2 text-sm">
          <span className="muted">{data.count} entries</span>
          <div className="flex items-center gap-2">
            <button type="button" className="btn" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>Previous</button>
            <span>Page {page} / {pages}</span>
            <button type="button" className="btn" disabled={page >= pages} onClick={() => setPage(p => p + 1)}>Next</button>
          </div>
        </div>
      )}
      {selected && (
        <EntryPanel entry={selected} onClose={() => setSelected(null)}
          onChanged={() => { setSelected(null); notifyChanged(); }} onLinksChanged={notifyChanged}
          onDuplicate={e => { setSelected(null); openQuickAdd('Other', e); }} />
      )}
    </section>
  );
}
