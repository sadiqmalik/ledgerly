-- Memo became its own page permission (it used to ride on Ledger). Anyone who has the Ledger page keeps Memo, so nothing
-- disappears; it can then be switched off per account, access code or ledger. Additive: only adds "memo" next to "ledger".
UPDATE accounts SET resources = REPLACE(resources, '"ledger"', '"ledger","memo"')
  WHERE resources LIKE '%"ledger"%' AND resources NOT LIKE '%"memo"%';
UPDATE accounts SET memberships = REPLACE(memberships, '"ledger"', '"ledger","memo"')
  WHERE memberships LIKE '%"ledger"%' AND memberships NOT LIKE '%"memo"%';
UPDATE access_codes SET resources = REPLACE(resources, '"ledger"', '"ledger","memo"')
  WHERE resources LIKE '%"ledger"%' AND resources NOT LIKE '%"memo"%';
UPDATE access_codes SET book_resources = REPLACE(book_resources, '"ledger"', '"ledger","memo"')
  WHERE book_resources LIKE '%"ledger"%' AND book_resources NOT LIKE '%"memo"%';
