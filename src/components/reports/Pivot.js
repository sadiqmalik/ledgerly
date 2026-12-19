import React, { useState } from 'react';
import { useLedger } from '../../hooks/LedgerContext';
import PivotView from './PivotView';
import { useGet, Status, Field, ctl, Segmented, Filters } from './shared';
import Select from '../common/Select';

const THIS_YEAR = new Date().getFullYear();

export function YearRange({ from, to, setFrom, setTo }) {
  const years = [];
  for (let y = THIS_YEAR; y >= THIS_YEAR - 30; y--) years.push(y);
  return (
    <>
      <Field label="From"><Select style={ctl} value={from} onChange={e => setFrom(Number(e.target.value))}>{years.map(y => <option key={y}>{y}</option>)}</Select></Field>
      <Field label="To"><Select style={ctl} value={to} onChange={e => setTo(Number(e.target.value))}>{years.map(y => <option key={y}>{y}</option>)}</Select></Field>
    </>
  );
}

export default function Pivot() {
  const { book } = useLedger();
  const [rows, setRows] = useState('category');
  const [direction, setDirection] = useState('dr');
  const [from, setFrom] = useState(THIS_YEAR - 4);
  const [to, setTo] = useState(THIS_YEAR);
  const [memo, setMemo] = useState('1');
  const [excluded, setExcluded] = useState('0');
  const state = useGet(`/books/${book.id}/reports/pivot`, { rows, direction, from, to, memo, excluded });
  return (
    <div className="space-y-5">
      <Filters>
        <Field label="Rows">
          <Segmented label="Rows" value={rows} onChange={setRows} options={[['category', 'Category'], ['party', 'Person'], ['project', 'Project'], ['fund', 'Fund']]} />
        </Field>
        <Field label="Show">
          <Segmented label="Direction" value={direction} onChange={setDirection} options={[['dr', 'Spent'], ['cr', 'Received'], ['net', 'Net']]} />
        </Field>
        <YearRange from={from} to={to} setFrom={setFrom} setTo={setTo} />
        <Field label="Memo funds">
          <Segmented label="Memo funds" value={memo} onChange={setMemo} options={[['1', 'Include'], ['0', 'Leave out'], ['only', 'Only']]} />
        </Field>
        <Field label="Excluded entries and projects">
          <Segmented label="Excluded" value={excluded} onChange={setExcluded} options={[['0', 'Leave out'], ['1', 'Include'], ['only', 'Only']]} />
        </Field>
      </Filters>
      <Status state={state}>{pivot => <PivotView pivot={pivot} title="Per year, top 6 plus Other" excluded={excluded} direction={direction} />}</Status>
    </div>
  );
}
