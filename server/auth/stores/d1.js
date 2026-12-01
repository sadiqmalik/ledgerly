const crypto = require('crypto');
const { ValidationError } = require('../../errors');
const { RESOURCES } = require('../resources');

// Cloudflare D1 storage for accounts, sessions, books and the account log.
// Plain-object shapes for accounts, sessions and books. Dates are ISO text in D1 and Date objects here.
const DUPLICATE_EMAIL = 'An account with this username or email already exists';

const isDuplicate = error => /UNIQUE constraint failed/i.test(String((error && error.message) || ''));
// D1 rejects undefined as a bind value.
const bindable = value => (value === undefined ? null : value);
const newId = () => crypto.randomBytes(12).toString('hex');
const toDate = text => (text === null || text === undefined ? null : new Date(text));
const iso = value => (value instanceof Date ? value.toISOString() : value);

// Account fields that may be updated, mapped to their columns. memberships is stored as JSON.
const ACCOUNT_COLUMNS = {
  username: 'username',
  email: 'email',
  name: 'name',
  passwordHash: 'password_hash',
  isSuperAdmin: 'is_super_admin',
  memberships: 'memberships',
  loanMemberships: 'loan_memberships',
  resources: 'resources',
  disabled: 'disabled',
  failedLogins: 'failed_logins',
  lockedUntil: 'locked_until',
  lastLoginAt: 'last_login_at',
  createdAt: 'created_at',
  updatedAt: 'updated_at'
};

// Stored resources must be a JSON array of known keys. NULL is allowed only where the caller says so (an
// account with no list yet); anything malformed throws instead of widening access.
const parseResources = (text, { nullable }) => {
  if (text === null || text === undefined) {
    if (nullable) return null;
    throw new Error('Stored resources are missing');
  }
  let value;
  try { value = JSON.parse(text); } catch { throw new Error('Stored resources are not valid JSON'); }
  if (!Array.isArray(value) || value.some(key => !RESOURCES.includes(key))) throw new Error('Stored resources are invalid');
  return value;
};

const toAccount = row => ({
  id: row.id,
  username: row.username,
  email: row.email ?? null,
  name: row.name,
  passwordHash: row.password_hash,
  isSuperAdmin: row.is_super_admin === 1,
  memberships: JSON.parse(row.memberships || '[]'),
  loanMemberships: JSON.parse(row.loan_memberships || '[]'),
  resources: parseResources(row.resources, { nullable: true }),
  disabled: row.disabled === 1,
  failedLogins: row.failed_logins || 0,
  lockedUntil: row.locked_until ?? null,
  lastLoginAt: row.last_login_at ?? null,
  createdAt: row.created_at ?? null,
  updatedAt: row.updated_at ?? null
});

const toSession = row => ({
  id: row.id,
  accountId: row.account_id,
  createdAt: toDate(row.created_at),
  lastSeenAt: toDate(row.last_seen_at),
  expiresAt: toDate(row.expires_at),
  absoluteExpiresAt: toDate(row.absolute_expires_at),
  accessCodeId: row.access_code_id ?? null
});

const parseBookResources = text => {
  if (!text) return {};
  try {
    const v = JSON.parse(text);
    if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
    return Object.fromEntries(Object.entries(v).filter(([, list]) => Array.isArray(list) && list.every(key => RESOURCES.includes(key))));
  } catch { return {}; }
};

const parseNotebookRules = text => {
  if (!text) return {};
  try { const v = JSON.parse(text); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; }
};

const toAccessCode = row => ({
  id: row.id,
  name: row.name,
  codeHash: row.code_hash,
  bookIds: JSON.parse(row.book_ids || '[]'),
  resources: parseResources(row.resources, { nullable: false }),
  bookResources: parseBookResources(row.book_resources),
  accountId: row.account_id ?? null,
  codeSecret: row.code_secret ?? null,
  notebookRules: parseNotebookRules(row.notebook_rules),
  createdBy: row.created_by,
  createdAt: row.created_at,
  revokedAt: row.revoked_at ?? null,
  lastUsedAt: row.last_used_at ?? null
});

const parseJson = (text, fallback) => { try { return JSON.parse(text); } catch { return fallback; } };
const signInRow = row => ({
  id: row.id,
  at: row.at,
  event: row.event,
  method: row.method,
  accountId: row.account_id ?? null,
  login: row.login ?? null,
  name: row.name ?? null,
  accessCodeId: row.access_code_id ?? null,
  ip: row.ip ?? null,
  country: row.country ?? null,
  userAgent: row.user_agent ?? null
});
const logRow = row => ({
  id: row.id,
  actor: parseJson(row.actor, {}),
  action: row.action,
  target: row.target,
  detail: parseJson(row.detail, {}),
  at: row.at
});

const whereOf = (where, args) => ({ where: where.length ? `WHERE ${where.join(' AND ')}` : '', args });
const signInFilter = ({ accountId, accessCodeId, events, before } = {}) => {
  const where = [];
  const args = [];
  if (accountId) { where.push('account_id = ?'); args.push(String(accountId)); }
  if (accessCodeId) { where.push('access_code_id = ?'); args.push(String(accessCodeId)); }
  if (Array.isArray(events) && events.length > 0) { where.push(`event IN (${events.map(() => '?').join(', ')})`); args.push(...events); }
  if (before) { where.push('at < ?'); args.push(String(before)); }
  return whereOf(where, args);
};
const logFilter = ({ actorId, actions, before } = {}) => {
  const where = [];
  const args = [];
  if (Array.isArray(actions) && actions.length > 0) { where.push(`action IN (${actions.map(() => '?').join(', ')})`); args.push(...actions); }
  if (actorId) { where.push("CAST(json_extract(actor, '$.id') AS TEXT) = ?"); args.push(String(actorId)); }
  if (before) { where.push('at < ?'); args.push(String(before)); }
  return whereOf(where, args);
};

const createD1AuthStore = db => {
  const prep = (sql, ...args) => db.prepare(sql).bind(...args.map(bindable));
  const rows = async (sql, ...args) => (await prep(sql, ...args).all()).results || [];
  const one = (sql, ...args) => prep(sql, ...args).first();

  return {
    driver: 'd1',

    // Removes sessions past their idle or absolute expiry. Returns how many were removed.
    async purgeExpiredSessions(now) {
      const at = iso(now);
      const result = await prep('DELETE FROM sessions WHERE expires_at < ? OR absolute_expires_at < ?', at, at).run();
      const old = new Date(new Date(at).getTime() - 24 * 60 * 60 * 1000).toISOString();
      await prep('DELETE FROM access_code_attempts WHERE window_started < ? AND (locked_until IS NULL OR locked_until < ?)', old, old).run();
      // Sign-in history is kept for a year.
      const yearAgo = new Date(new Date(at).getTime() - 365 * 24 * 60 * 60 * 1000).toISOString();
      await prep('DELETE FROM sign_in_log WHERE at < ?', yearAgo).run();
      return (result.meta && result.meta.changes) || 0;
    },

    accounts: {
      async insert(account) {
        const id = newId();
        try {
          await prep(
            `INSERT INTO accounts (id, username, email, name, password_hash, is_super_admin, memberships, resources, disabled,
              failed_logins, locked_until, last_login_at, created_at, updated_at, loan_memberships)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            id, account.username, account.email ?? null, account.name, account.passwordHash, account.isSuperAdmin ? 1 : 0,
            JSON.stringify(account.memberships || []), Array.isArray(account.resources) ? JSON.stringify(account.resources) : null,
            account.disabled ? 1 : 0, account.failedLogins || 0,
            account.lockedUntil ?? null, account.lastLoginAt ?? null, account.createdAt, account.updatedAt ?? null,
            JSON.stringify(account.loanMemberships || [])
          ).run();
        } catch (error) {
          if (isDuplicate(error)) throw new ValidationError(DUPLICATE_EMAIL);
          throw error;
        }
        return { ...account, id };
      },

      async findById(id) {
        const row = await one('SELECT * FROM accounts WHERE id = ?', String(id));
        return row ? toAccount(row) : null;
      },

      async findByEmail(email) {
        const row = await one('SELECT * FROM accounts WHERE email = ?', email);
        return row ? toAccount(row) : null;
      },

      async findByUsername(username) {
        const row = await one('SELECT * FROM accounts WHERE username = ?', username);
        return row ? toAccount(row) : null;
      },

      async update(id, fields) {
        const keys = Object.keys(fields);
        if (keys.length === 0) return;
        const assignments = keys.map(key => {
          if (!ACCOUNT_COLUMNS[key]) throw new Error(`Unknown account field: ${key}`);
          return `${ACCOUNT_COLUMNS[key]} = ?`;
        });
        const values = keys.map(key => {
          if (key === 'memberships' || key === 'loanMemberships') return JSON.stringify(fields[key]);
          if (key === 'resources') return Array.isArray(fields[key]) ? JSON.stringify(fields[key]) : null;
          if (key === 'isSuperAdmin' || key === 'disabled') return fields[key] ? 1 : 0;
          return fields[key];
        });
        await prep(`UPDATE accounts SET ${assignments.join(', ')} WHERE id = ?`, ...values, String(id)).run();
      },

      // Atomic failed-login increment: parallel bad logins cannot lose a count. Returns { failedLogins, lockedUntil }.
      async recordFailedLogin(id, lockAfter, lockUntil, now) {
        const row = await one(
          `UPDATE accounts SET failed_logins = failed_logins + 1, updated_at = ?,
             locked_until = CASE WHEN failed_logins + 1 >= ? THEN ? ELSE locked_until END
           WHERE id = ? RETURNING failed_logins, locked_until`, now, lockAfter, lockUntil, String(id));
        return row ? { failedLogins: row.failed_logins, lockedUntil: row.locked_until ?? null } : null;
      },

      async delete(id) {
        await prep('DELETE FROM accounts WHERE id = ?', String(id)).run();
      },

      async list() {
        return (await rows('SELECT * FROM accounts ORDER BY email')).map(toAccount);
      },

      async count() {
        const row = await one('SELECT COUNT(*) AS n FROM accounts');
        return row ? row.n : 0;
      }
    },

    sessions: {
      async insert({ id, accountId, createdAt, lastSeenAt, expiresAt, absoluteExpiresAt, accessCodeId }) {
        await prep(
          'INSERT INTO sessions (id, account_id, created_at, last_seen_at, expires_at, absolute_expires_at, access_code_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
          id, String(accountId), iso(createdAt), iso(lastSeenAt), iso(expiresAt), iso(absoluteExpiresAt), accessCodeId ?? null
        ).run();
      },

      async find(id) {
        const row = await one('SELECT * FROM sessions WHERE id = ?', id);
        return row ? toSession(row) : null;
      },

      async update(id, { lastSeenAt, expiresAt }) {
        await prep(
          'UPDATE sessions SET last_seen_at = ?, expires_at = ? WHERE id = ?',
          iso(lastSeenAt), iso(expiresAt), id
        ).run();
      },

      async delete(id) {
        await prep('DELETE FROM sessions WHERE id = ?', id).run();
      },

      async deleteByAccount(accountId) {
        await prep('DELETE FROM sessions WHERE account_id = ?', String(accountId)).run();
      },

      async deleteByAccessCode(accessCodeId) {
        await prep('DELETE FROM sessions WHERE access_code_id = ?', String(accessCodeId)).run();
      }
    },

    accessCodes: {
      async insert({ name, codeHash, bookIds, resources, bookResources = {}, accountId = null, codeSecret = null, notebookRules = {}, createdBy, createdAt }) {
        const id = newId();
        await prep(
          'INSERT INTO access_codes (id, name, code_hash, book_ids, resources, book_resources, account_id, code_secret, notebook_rules, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          id, name, codeHash, JSON.stringify(bookIds), JSON.stringify(resources), JSON.stringify(bookResources), accountId, codeSecret, JSON.stringify(notebookRules), createdBy, createdAt
        ).run();
        return { id, name, codeHash, bookIds, resources, bookResources, accountId, codeSecret, notebookRules, createdBy, createdAt, revokedAt: null, lastUsedAt: null };
      },

      async findById(id) {
        const row = await one('SELECT * FROM access_codes WHERE id = ?', String(id));
        return row ? toAccessCode(row) : null;
      },

      async findByHash(codeHash) {
        const row = await one('SELECT * FROM access_codes WHERE code_hash = ?', codeHash);
        return row ? toAccessCode(row) : null;
      },

      async list() {
        return (await rows('SELECT * FROM access_codes ORDER BY created_at DESC, id')).map(toAccessCode);
      },

      async revoke(id, at) {
        await db.batch([
          prep('UPDATE access_codes SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL', at, String(id)),
          prep('DELETE FROM access_code_loans WHERE code_id = ?', String(id))
        ]);
      },

      // Brings a revoked code back (its secret is unchanged). Loans shared with it before the revoke stay unshared.
      async restore(id) {
        await prep('UPDATE access_codes SET revoked_at = NULL WHERE id = ?', String(id)).run();
      },

      // Loan registers shared with a code (view-only), and the codes a register is shared with.
      async loanIds(codeId) {
        return (await rows('SELECT register_id FROM access_code_loans WHERE code_id = ? ORDER BY register_id', String(codeId))).map(r => r.register_id);
      },
      async codeIdsForLoan(registerId) {
        return (await rows('SELECT code_id FROM access_code_loans WHERE register_id = ? ORDER BY code_id', String(registerId))).map(r => r.code_id);
      },
      // Replaces the set of codes a register is shared with, in one batch.
      async setLoanCodes(registerId, codeIds, at) {
        await db.batch([
          prep('DELETE FROM access_code_loans WHERE register_id = ?', String(registerId)),
          ...codeIds.map(codeId => prep('INSERT INTO access_code_loans (code_id, register_id, created_at) VALUES (?, ?, ?)', String(codeId), String(registerId), at))
        ]);
      },

      // Only an active code can change its secret. The sessions started with the old secret end in the same
      // batch. Returns how many code rows changed.
      async replaceHash(id, codeHash, codeSecret = null) {
        const [result] = await db.batch([
          prep('UPDATE access_codes SET code_hash = ?, code_secret = ? WHERE id = ? AND revoked_at IS NULL', codeHash, codeSecret, String(id)),
          prep('DELETE FROM sessions WHERE access_code_id = ?', String(id))
        ]);
        return (result.meta && result.meta.changes) || 0;
      },

      // Permanently removes a code and the sessions started with it in one batch. Returns how many code rows went.
      async remove(id) {
        const [, , result] = await db.batch([
          prep('DELETE FROM sessions WHERE access_code_id = ?', String(id)),
          prep('DELETE FROM access_code_loans WHERE code_id = ?', String(id)),
          prep('DELETE FROM access_codes WHERE id = ?', String(id))
        ]);
        return (result.meta && result.meta.changes) || 0;
      },

      async setResources(id, resources, bookResources = {}, bookIds, notebookRules) {
        const sets = ['resources = ?', 'book_resources = ?'];
        const values = [JSON.stringify(resources), JSON.stringify(bookResources)];
        if (bookIds) { sets.push('book_ids = ?'); values.push(JSON.stringify(bookIds)); }
        if (notebookRules !== undefined) { sets.push('notebook_rules = ?'); values.push(JSON.stringify(notebookRules)); }
        await prep(`UPDATE access_codes SET ${sets.join(', ')} WHERE id = ?`, ...values, String(id)).run();
      },

      async allRegisterIds() {
        return (await rows('SELECT id FROM loan_registers ORDER BY id')).map(r => r.id);
      },

      async setOwner(id, accountId) {
        await prep('UPDATE access_codes SET account_id = ? WHERE id = ?', accountId, String(id)).run();
      },

      // Deletes every code owned by an account, with its sessions and loan shares. Returns how many codes were removed.
      async deleteByAccount(accountId) {
        const ids = (await rows('SELECT id FROM access_codes WHERE account_id = ?', String(accountId))).map(r => r.id);
        for (const id of ids) {
          await prep('DELETE FROM sessions WHERE access_code_id = ?', id).run();
          await prep('DELETE FROM access_code_loans WHERE code_id = ?', id).run();
          await prep('DELETE FROM access_codes WHERE id = ?', id).run();
        }
        return ids.length;
      },

      async touch(id, at) {
        await prep('UPDATE access_codes SET last_used_at = ? WHERE id = ?', at, String(id)).run();
      }
    },

    // Failed access-code guesses, per throttle key.
    attempts: {
      async get(key) {
        const row = await one('SELECT * FROM access_code_attempts WHERE key = ?', key);
        return row ? { failures: row.failures, windowStarted: row.window_started, lockedUntil: row.locked_until ?? null } : null;
      },

      // One atomic upsert: counts the failure, restarts an expired window or lock, and sets the lock at max.
      // An active lock is left untouched, so guesses already in flight cannot shorten or extend it.
      async recordFailure(key, { max, windowMs, lockMs, now }) {
        const at = iso(now);
        const cutoff = new Date(now.getTime() - windowMs).toISOString();
        const lockUntil = new Date(now.getTime() + lockMs).toISOString();
        const locked = 'locked_until IS NOT NULL AND locked_until > ?1';
        const stale = '(locked_until IS NOT NULL AND locked_until <= ?1) OR window_started < ?2';
        const next = `(CASE WHEN ${stale} THEN 1 ELSE failures + 1 END)`;
        await prep(
          `INSERT INTO access_code_attempts (key, failures, window_started, locked_until)
             VALUES (?5, 1, ?1, CASE WHEN 1 >= ?3 THEN ?4 ELSE NULL END)
           ON CONFLICT(key) DO UPDATE SET
             failures = CASE WHEN ${locked} THEN failures ELSE ${next} END,
             window_started = CASE WHEN ${locked} THEN window_started WHEN ${stale} THEN ?1 ELSE window_started END,
             locked_until = CASE WHEN ${locked} THEN locked_until WHEN ${next} >= ?3 THEN ?4 ELSE NULL END`,
          at, cutoff, max, lockUntil, key
        ).run();
      },

      async clear(key) {
        await prep('DELETE FROM access_code_attempts WHERE key = ?', key).run();
      }
    },

    books: {
      async list() {
        return rows('SELECT id, name, base_currency, created_at, updated_at, active FROM books ORDER BY name');
      },

      async existingIds(ids) {
        if (ids.length === 0) return [];
        const found = [];
        for (let i = 0; i < ids.length; i += 50) {
          const chunk = ids.slice(i, i + 50);
          const marks = chunk.map(() => '?').join(', ');
          found.push(...(await rows(`SELECT id FROM books WHERE id IN (${marks})`, ...chunk)).map(r => r.id));
        }
        return found;
      }
    },

    loanRegisters: {
      async existingIds(ids) {
        if (ids.length === 0) return [];
        const found = [];
        for (let i = 0; i < ids.length; i += 50) {
          const chunk = ids.slice(i, i + 50);
          const marks = chunk.map(() => '?').join(', ');
          found.push(...(await rows(`SELECT id FROM loan_registers WHERE id IN (${marks})`, ...chunk)).map(r => r.id));
        }
        return found;
      }
    },

    // Sign-in history: sign-ins, failed or locked attempts and sign-outs. Never a password or a code.
    signIns: {
      async insert({ at, event, method, accountId = null, login = null, name = null, accessCodeId = null, ip = null, country = null, userAgent = null }) {
        const id = newId();
        await prep(
          `INSERT INTO sign_in_log (id, at, event, method, account_id, login, name, access_code_id, ip, country, user_agent)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          id, iso(at || new Date()), event, method, accountId === null ? null : String(accountId), login, name,
          accessCodeId === null ? null : String(accessCodeId), ip, country, userAgent
        ).run();
        return id;
      },

      // Newest first. events: a list of event names; before: an ISO time (exclusive); offset: rows to skip;
      // limit: 1-500, default 100.
      async list({ accountId, accessCodeId, events, before, offset, limit } = {}) {
        const { where, args } = signInFilter({ accountId, accessCodeId, events, before });
        const n = Math.min(500, Math.max(1, Math.floor(Number(limit)) || 100));
        const skip = Math.max(0, Math.floor(Number(offset)) || 0);
        const found = await rows(`SELECT * FROM sign_in_log ${where} ORDER BY at DESC, id DESC LIMIT ? OFFSET ?`, ...args, n, skip);
        return found.map(signInRow);
      },

      // How many rows match the same filters as list (without paging).
      async count(filters = {}) {
        const { where, args } = signInFilter(filters);
        const row = await one(`SELECT COUNT(*) AS n FROM sign_in_log ${where}`, ...args);
        return Number((row && row.n) || 0);
      },

      // Removes entries older than cutoff (an ISO time), or every entry when cutoff is null. Returns how many.
      async clear(cutoff = null) {
        const result = cutoff ? await prep('DELETE FROM sign_in_log WHERE at < ?', iso(cutoff)).run() : await prep('DELETE FROM sign_in_log').run();
        return (result.meta && result.meta.changes) || 0;
      }
    },

    // Sign-ins and changes together, newest first (the "All activities" list). accountId: sign-ins of that account and
    // changes made by it. Returns [{ kind: 'sign-in' | 'change', row }] with the same row shapes as signIns.list / log.page.
    history: {
      async page({ accountId, offset, limit } = {}) {
        const s = signInFilter({ accountId });
        const l = logFilter({ actorId: accountId });
        const n = Math.min(500, Math.max(1, Math.floor(Number(limit)) || 100));
        const skip = Math.max(0, Math.floor(Number(offset)) || 0);
        const keys = await rows(
          `SELECT 'sign-in' AS kind, id, at FROM sign_in_log ${s.where}
           UNION ALL
           SELECT 'change' AS kind, id, at FROM account_log ${l.where}
           ORDER BY at DESC, id DESC LIMIT ? OFFSET ?`, ...s.args, ...l.args, n, skip
        );
        const fetch = async (table, ids) => {
          if (!ids.length) return new Map();
          const found = await rows(`SELECT * FROM ${table} WHERE id IN (${ids.map(() => '?').join(', ')})`, ...ids);
          return new Map(found.map(r => [r.id, r]));
        };
        const signIns = await fetch('sign_in_log', keys.filter(k => k.kind === 'sign-in').map(k => k.id));
        const changes = await fetch('account_log', keys.filter(k => k.kind === 'change').map(k => k.id));
        return keys.map(k => (k.kind === 'sign-in'
          ? { kind: 'sign-in', row: signInRow(signIns.get(k.id)) }
          : { kind: 'change', row: logRow(changes.get(k.id)) }));
      }
    },

    // Activity history (account_log): admin and management changes. Never a password or a code. Writing an entry
    // never breaks the action that caused it: a failure is logged and swallowed.
    log: {
      async insert({ actor, action, target, detail, at }) {
        const who = actor || {};
        const saved = { id: who.id === undefined || who.id === null ? null : String(who.id) };
        for (const key of ['email', 'username', 'name']) if (who[key]) saved[key] = String(who[key]);
        try {
          await prep(
            'INSERT INTO account_log (id, actor, action, target, detail, at) VALUES (?, ?, ?, ?, ?, ?)',
            newId(), JSON.stringify(saved), action, String(target ?? ''), JSON.stringify(detail || {}), iso(at || new Date())
          ).run();
        } catch (error) {
          console.error('activity could not be recorded', action, error);
        }
      },

      // Shorthand used by routes: record(actor, action, target, detail).
      record(actor, action, target, detail = {}) {
        return this.insert({ actor, action, target, detail, at: new Date().toISOString() });
      },

      async list({ target } = {}) {
        const found = target === undefined
          ? await rows('SELECT * FROM account_log ORDER BY at')
          : await rows('SELECT * FROM account_log WHERE target = ? ORDER BY at', target);
        return found.map(logRow);
      },

      // Newest first. actorId: only entries by this account; actions: only these actions; before: an ISO time
      // (exclusive); offset: rows to skip; limit: 1-500, default 100.
      async page({ actorId, actions, before, offset, limit } = {}) {
        const { where, args } = logFilter({ actorId, actions, before });
        const n = Math.min(500, Math.max(1, Math.floor(Number(limit)) || 100));
        const skip = Math.max(0, Math.floor(Number(offset)) || 0);
        const found = await rows(`SELECT * FROM account_log ${where} ORDER BY at DESC, id DESC LIMIT ? OFFSET ?`, ...args, n, skip);
        return found.map(logRow);
      },

      // How many rows match the same filters as page (without paging).
      async count(filters = {}) {
        const { where, args } = logFilter(filters);
        const row = await one(`SELECT COUNT(*) AS n FROM account_log ${where}`, ...args);
        return Number((row && row.n) || 0);
      },

      // Removes entries older than cutoff (an ISO time), or every entry when cutoff is null. Returns how many.
      async clear(cutoff = null) {
        const result = cutoff ? await prep('DELETE FROM account_log WHERE at < ?', iso(cutoff)).run() : await prep('DELETE FROM account_log').run();
        return (result.meta && result.meta.changes) || 0;
      }
    }
  };
};

module.exports = { createD1AuthStore };
