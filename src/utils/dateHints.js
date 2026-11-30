// An empty date box shows its pattern (yyyy-mm-dd, --:--) in the same strong colour as real text. This marks every
// date, time and month box as data-empty="true" while it has no value, so the stylesheet can show the pattern lightly.
// It follows typing at once and catches values set by the app (for example a filter being cleared) within a moment.
const SELECTOR = 'input[type="date"], input[type="datetime-local"], input[type="time"], input[type="month"]';

const sync = el => {
  const empty = String(!el.value);
  if (el.getAttribute('data-empty') !== empty) el.setAttribute('data-empty', empty);
};

export function startDateHints() {
  if (typeof document === 'undefined') return;
  const all = () => document.querySelectorAll(SELECTOR).forEach(sync);
  const onEvent = e => { if (e.target && e.target.matches && e.target.matches(SELECTOR)) sync(e.target); };
  document.addEventListener('input', onEvent, true);
  document.addEventListener('change', onEvent, true);
  all();
  setInterval(all, 400);
}
