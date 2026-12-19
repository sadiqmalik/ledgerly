import React, { useState } from 'react';
import { useLedger } from '../../hooks/LedgerContext';
import Amount from '../common/Amount';
import ColumnChart from './charts/ColumnChart';
import { Card, Tiles, TableWrap, td, tdL, pivotChart, useSort, ctl } from './shared';

// Pivot table + stacked chart for a {columns, rows, totals, grandTotal} response.
export default function PivotView({ pivot, title, excluded = '0', direction = 'dr' }) {
  const { book } = useLedger();
  const cur = book.baseCurrency;
  const [q, setQ] = useState('');
  const rows = [...pivot.rows].sort((a, b) => b.total - a.total);
  const getters = React.useMemo(() => ({
    name: r => r.name || '', total: r => r.total,
    ...Object.fromEntries(pivot.columns.map(c => [`c${c}`, r => (r.values && r.values[c]) || 0]))
  }), [pivot.columns]);
  const { sorted, SortTh } = useSort(rows, getters, { key: 'total', dir: 'desc' });
  const shown = q.trim() ? sorted.filter(r => (r.name || '').toLowerCase().includes(q.trim().toLowerCase())) : sorted;
  const { series, data } = pivotChart(rows, pivot.columns);
  const lo = pivot.leftOut || { dr: 0, cr: 0 };
  const dirLabel = direction === 'dr' ? 'Spent' : direction === 'cr' ? 'Received' : 'Net';
  const hasLo = excluded === '0' && (lo.dr > 0 || lo.cr > 0);
  const tiles = (
    <Tiles items={[
      { label: excluded === 'only' ? `${dirLabel}, excluded` : excluded === '1' ? `${dirLabel}, all` : `${dirLabel}, counted`, value: <Amount minor={pivot.grandTotal} currency={cur} /> },
      { label: 'Rows', value: rows.length },
      hasLo && { label: 'Left out', tone: 'muted', hint: 'Excluded entries and entries of excluded projects, same period', lines: [{ label: 'Spent', value: <Amount minor={lo.dr} currency={cur} /> }, { label: 'Received', value: <Amount minor={lo.cr} currency={cur} /> }] }
    ]} />
  );
  if (!rows.length) return <div className="space-y-3">{tiles}<div className="p-4 text-sm text-muted-foreground">No data for this selection.</div></div>;
  return (
    <div className="space-y-4">
      {tiles}
      <Card title={`${title} (${cur})`}>
        <ColumnChart data={data} series={series} stacked currency={cur} ariaLabel={`${title}, ${cur}`} />
      </Card>
      <Card>
        <div className="mb-2">
          <input type="search" aria-label="Search rows" placeholder="Search rows..." value={q} onChange={e => setQ(e.target.value)} style={{ ...ctl, width: '100%', maxWidth: 260 }} />
        </div>
        <TableWrap>
          <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 13 }}>
            <thead>
              <tr>
                <SortTh k="name" left>Name</SortTh>
                {pivot.columns.map(c => <SortTh key={c} k={`c${c}`}>{c}</SortTh>)}
                <SortTh k="total">Total</SortTh>
              </tr>
            </thead>
            <tbody>
              {shown.map(r => (
                <tr key={String(r.id) + r.name}>
                  <td style={tdL}>{r.name}</td>
                  {pivot.columns.map(c => <td key={c} style={td}>{r.values && r.values[c] ? <Amount minor={r.values[c]} currency={cur} /> : '–'}</td>)}
                  <td style={{ ...td, fontWeight: 600 }}><Amount minor={r.total} currency={cur} /></td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr style={{ fontWeight: 600 }}>
                <td style={tdL}>Total</td>
                {pivot.columns.map(c => <td key={c} style={td}><Amount minor={pivot.totals[c] || 0} currency={cur} /></td>)}
                <td style={td}><Amount minor={pivot.grandTotal} currency={cur} /></td>
              </tr>
            </tfoot>
          </table>
        </TableWrap>
        {!shown.length && <p className="p-2 text-sm text-muted-foreground">No rows match.</p>}
      </Card>
    </div>
  );
}
