-- Sign-in history for super administrators: sign-ins, failed or locked attempts and sign-outs of every admin and
-- access code. Never a password or a code. Rows older than 365 days are removed by the daily purge.
CREATE TABLE IF NOT EXISTS sign_in_log (
  id TEXT PRIMARY KEY,
  at TEXT NOT NULL,
  event TEXT NOT NULL CHECK (event IN ('sign-in','sign-in-failed','sign-in-locked','sign-out')),
  method TEXT NOT NULL CHECK (method IN ('password','access-code')),
  account_id TEXT,
  login TEXT,
  name TEXT,
  access_code_id TEXT,
  ip TEXT,
  country TEXT,
  user_agent TEXT
);
CREATE INDEX IF NOT EXISTS sign_in_log_at ON sign_in_log (at DESC);
CREATE INDEX IF NOT EXISTS sign_in_log_account ON sign_in_log (account_id, at DESC);

-- Activity history reuses account_log (0001): it is now listed newest first, paged by time and can be cleared.
CREATE INDEX IF NOT EXISTS account_log_at ON account_log (at DESC);
