-- A project can be left out of the ledger as a whole: its entries then stay visible (dimmed) but never count in fund
-- balances, ledger totals or reports, while the project's own figures and the dashboard still show them.
ALTER TABLE projects ADD COLUMN exclude_from_ledger INTEGER NOT NULL DEFAULT 0;
