import { money } from './PrintButton';
import { stripFormat } from './RichText';

// Entry rows for a printed table: date, description, who / category, a debit and a credit column.
export const ENTRY_COLUMNS = [
  { key: 'date', label: 'Date', width: '72px' }, { key: 'what', label: 'Description' }, { key: 'meta', label: 'Person / category / fund' },
  { key: 'dr', label: 'Debit', align: 'right' }, { key: 'cr', label: 'Credit', align: 'right' }
];
export const entryRows = (rows, baseCurrency) => rows.map(e => ({
  date: e.date,
  what: `${stripFormat(e.comment || '') || '(no comment)'}${e.exclude ? '  [excluded]' : ''}`,
  meta: [e.partyName, e.categoryName, e.fundName, e.projectName].filter(Boolean).join(' / '),
  dr: e.direction === 'dr' ? money(e.amount, e.currency && e.currency !== baseCurrency ? e.currency : '') : '',
  cr: e.direction === 'cr' ? money(e.amount, e.currency && e.currency !== baseCurrency ? e.currency : '') : '',
  _muted: !!e.exclude
}));
