// SQL for "this entry counts in the ledger": the entry itself is not excluded and its project is not excluded from
// the ledger as a whole. Project-level figures (project totals, dashboard project cards) use the entry flag only.
// `a` is the entries alias with its dot ('e.'), or '' for an unaliased entries table.
const projectOut = a => `${a}project_id IN (SELECT id FROM projects WHERE exclude_from_ledger = 1)`;
const counted = (a = '') => `(${a}exclude = 0 AND NOT COALESCE(${projectOut(a)}, 0))`;
const notCounted = (a = '') => `(${a}exclude = 1 OR COALESCE(${projectOut(a)}, 0))`;
module.exports = { counted, notCounted, projectOut };
