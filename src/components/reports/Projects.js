import React, { useMemo, useState } from 'react';
import { useLedger } from '../../hooks/LedgerContext';
import Amount from '../common/Amount';
import PrintButton, { money } from '../common/PrintButton';
import { useGet, Status, Card, Tiles, Filters, Field, Segmented, TableWrap, th, td, tdL, thL, useSort } from './shared';

// Every project with its own In and Out, what is excluded inside it, and whether the whole project is left out of the
// ledger. Totals at the bottom split what counts in the ledger from what does not, so nothing is missing.
export default function Projects() {
  const { book } = useLedger();
  const cur = book.baseCurrency;
  const [status, setStatus] = useState('all');
  const state = useGet(`/books/${book.id}/projects`, { all: '1' });
  return (
    <div className="space-y-4">
      <Filters>
        <Field label="Projects">
          <Segmented label="Status" value={status} onChange={setStatus} options={[['all', 'All'], ['open', 'Open'], ['closed', 'Closed']]} />
        </Field>
        <span className="ml-auto"><PrintButton label="Open report as PDF" disabled={!state.data} build={() => printSpec(state.data, status, cur, book.name)} /></span>
      </Filters>
      <Status state={state}>{list => <Body list={list} status={status} cur={cur} />}</Status>
    </div>
  );
}

function Body({ list, status, cur }) {
  const rows = useMemo(() => list.filter(p => status === 'all' || p.status === status).map(p => {
    const t = p.totals || {};
    const out = t.out || 0, inn = t.in || 0, exOut = t.exOut || 0, exIn = t.exIn || 0;
    const whole = !!p.excludeFromLedger;
    return {
      id: p.id, name: p.name, status: p.status, whole,
      out, in: inn, net: out - inn, exOut, exIn,
      allOut: out + exOut, allIn: inn + exIn, allNet: out + exOut - inn - exIn,
      // What the ledger really counts from this project.
      ledOut: whole ? 0 : out, ledIn: whole ? 0 : inn,
      count: t.count || 0
    };
  }), [list, status]);
  const getters = useMemo(() => ({
    name: r => r.name, out: r => r.out, in: r => r.in, net: r => r.net, exOut: r => r.exOut, exIn: r => r.exIn, allNet: r => r.allNet, ledNet: r => r.ledOut - r.ledIn
  }), []);
  const { sorted, SortTh } = useSort(rows, getters, { key: 'out', dir: 'desc' });
  const sum = k => rows.reduce((a, r) => a + r[k], 0);
  const wholeRows = rows.filter(r => r.whole);
  const A = m => <Amount minor={m} currency={cur} />;
  if (!rows.length) return <div className="p-4 text-sm text-muted-foreground">No projects.</div>;
  const ledOut = sum('ledOut'), ledIn = sum('ledIn');
  const wholeOut = wholeRows.reduce((a, r) => a + r.allOut, 0), wholeIn = wholeRows.reduce((a, r) => a + r.allIn, 0);
  const entryEx = rows.filter(r => !r.whole);
  const exOnlyOut = entryEx.reduce((a, r) => a + r.exOut, 0), exOnlyIn = entryEx.reduce((a, r) => a + r.exIn, 0);
  return (
    <div className="space-y-4">
      <Tiles items={[
        { label: 'Projects', value: rows.length },
        { label: 'Counted', hint: "The projects' own figures, excluded entries left out", lines: [{ label: 'Out', value: A(sum('out')) }, { label: 'In', value: A(sum('in')) }, { label: 'Net', value: A(sum('net')), strong: true }] },
        { label: 'Excluded entries', tone: 'muted', lines: [{ label: 'Out', value: A(sum('exOut')) }, { label: 'In', value: A(sum('exIn')) }] }
      ]} />
      <Card title={`Projects (${cur})`} note="Click a heading to sort">
        <TableWrap>
          <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 13 }}>
            <thead><tr>
              <SortTh k="name" left>Project</SortTh><SortTh k="out">Out</SortTh><SortTh k="in">In</SortTh><SortTh k="net">Net</SortTh>
              <SortTh k="exOut">Excl. out</SortTh><SortTh k="exIn">Excl. in</SortTh><SortTh k="allNet">All net</SortTh><SortTh k="ledNet">In ledger (net)</SortTh>
            </tr></thead>
            <tbody>
              {sorted.map(r => (
                <tr key={r.id} style={r.whole ? { color: 'var(--muted-foreground)' } : undefined}>
                  <td style={tdL}>
                    <a href={`#/projects/${r.id}`} className="font-medium text-foreground">{r.name}</a>
                    {r.status === 'closed' && <span className="ml-1.5 rounded bg-foreground px-1.5 py-0.5 text-[10px] font-semibold uppercase text-background">closed</span>}
                    {r.whole && <span className="ml-1.5 rounded border border-accent bg-accent/10 px-1.5 py-0.5 text-[10px] font-medium text-accent" title="All its entries are left out of the ledger">excluded</span>}
                  </td>
                  <td style={td}>{A(r.out)}</td><td style={td}>{A(r.in)}</td><td style={{ ...td, fontWeight: 600 }}>{A(r.net)}</td>
                  <td style={td}>{r.exOut ? A(r.exOut) : '–'}</td><td style={td}>{r.exIn ? A(r.exIn) : '–'}</td>
                  <td style={td}>{A(r.allNet)}</td><td style={td}>{r.whole ? '–' : A(r.ledOut - r.ledIn)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr style={{ fontWeight: 600 }}>
                <td style={tdL}>Total</td><td style={td}>{A(sum('out'))}</td><td style={td}>{A(sum('in'))}</td><td style={td}>{A(sum('net'))}</td>
                <td style={td}>{A(sum('exOut'))}</td><td style={td}>{A(sum('exIn'))}</td><td style={td}>{A(sum('allNet'))}</td><td style={td}>{A(ledOut - ledIn)}</td>
              </tr>
            </tfoot>
          </table>
        </TableWrap>
      </Card>
      <Card title="How it adds up" note="Counted, excluded entries and excluded projects">
        <Tiles items={[
          { label: 'Counted in the ledger', hint: 'Projects that are not excluded, excluded entries left out', lines: [{ label: 'Out', value: A(ledOut) }, { label: 'In', value: A(ledIn) }, { label: 'Net', value: A(ledOut - ledIn), strong: true }] },
          { label: 'Excluded entries', tone: 'muted', hint: 'Inside projects that otherwise count', lines: [{ label: 'Out', value: A(exOnlyOut) }, { label: 'In', value: A(exOnlyIn) }] },
          wholeRows.length > 0 && { label: `Excluded projects (${wholeRows.length})`, tone: 'muted', hint: 'All entries of projects left out of the ledger', lines: [{ label: 'Out', value: A(wholeOut) }, { label: 'In', value: A(wholeIn) }] }
        ]} />
      </Card>
    </div>
  );
}

// The same figures as the table, as a printable sheet.
function printSpec(list, status, cur, bookName) {
  const rows = list.filter(p => status === 'all' || p.status === status).map(p => {
    const t = p.totals || {};
    const out = t.out || 0, inn = t.in || 0, exOut = t.exOut || 0, exIn = t.exIn || 0;
    return { p, out, inn, exOut, exIn, whole: !!p.excludeFromLedger };
  });
  const sum = f => rows.reduce((a, r) => a + f(r), 0);
  const led = rows.filter(r => !r.whole);
  const m = v => money(v);
  return {
    title: 'Projects report',
    subtitle: `${rows.length} ${rows.length === 1 ? 'project' : 'projects'}${status === 'all' ? '' : `, ${status} only`}`,
    meta: [`Ledger: ${bookName}`, `Amounts in ${cur}`],
    tiles: [
      { label: 'Counted', lines: [{ label: 'Out', value: m(sum(r => r.out)) }, { label: 'In', value: m(sum(r => r.inn)) }, { label: 'Net', value: m(sum(r => r.out - r.inn)), strong: true }] },
      { label: 'Excluded entries', lines: [{ label: 'Out', value: m(sum(r => r.exOut)) }, { label: 'In', value: m(sum(r => r.exIn)) }] },
      { label: 'Counted in the ledger', lines: [{ label: 'Out', value: m(led.reduce((a, r) => a + r.out, 0)) }, { label: 'In', value: m(led.reduce((a, r) => a + r.inn, 0)) }] },
      rows.some(r => r.whole) && { label: 'Excluded projects', lines: [{ label: 'Out', value: m(rows.filter(r => r.whole).reduce((a, r) => a + r.out + r.exOut, 0)) }, { label: 'In', value: m(rows.filter(r => r.whole).reduce((a, r) => a + r.inn + r.exIn, 0)) }] }
    ].filter(Boolean),
    sections: [{ title: 'Projects', columns: [
      { key: 'name', label: 'Project' }, { key: 'out', label: 'Out', align: 'right' }, { key: 'in', label: 'In', align: 'right' }, { key: 'net', label: 'Net', align: 'right' },
      { key: 'exOut', label: 'Excl. out', align: 'right' }, { key: 'exIn', label: 'Excl. in', align: 'right' }, { key: 'all', label: 'All net', align: 'right' }
    ], rows: rows.map(r => ({
      name: `${r.p.name}${r.p.status === 'closed' ? ' (closed)' : ''}${r.whole ? ' (excluded from ledger)' : ''}`,
      out: m(r.out), in: m(r.inn), net: m(r.out - r.inn), exOut: r.exOut ? m(r.exOut) : '', exIn: r.exIn ? m(r.exIn) : '', all: m(r.out + r.exOut - r.inn - r.exIn), _muted: r.whole
    })), footer: { name: 'Total', out: m(sum(r => r.out)), in: m(sum(r => r.inn)), net: m(sum(r => r.out - r.inn)), exOut: m(sum(r => r.exOut)), exIn: m(sum(r => r.exIn)), all: m(sum(r => r.out + r.exOut - r.inn - r.exIn)) } }]
  };
}
