// Account administration: super administrators only.
const { canManageCodes } = require('../../server/auth/accessCodes');

const SIGN_IN_EVENTS = ['sign-in', 'sign-in-failed', 'sign-in-locked', 'sign-out'];


// Paging for the history lists: limit 1-500 (default 100), offset (default 0), before (an ISO time, optional).
const paging = q => ({
  limit: Math.min(500, Math.max(1, Math.floor(Number(q.limit)) || 100)),
  offset: Math.max(0, Math.floor(Number(q.offset)) || 0),
  before: q.before && !Number.isNaN(Date.parse(q.before)) ? q.before : undefined
});

// The activity entries as the API returns them: actor names and the target's name filled in from current accounts.
const changeViews = (rows, people) => {
  const byId = new Map(people.map(a => [String(a.id), a]));
  const byLogin = new Map(people.flatMap(a => [a.email, a.username].filter(Boolean).map(k => [String(k).toLowerCase(), a])));
  return rows.map(row => {
    const who = row.actor || {};
    const now = who.id ? byId.get(String(who.id)) : null;
    const detail = row.detail || {};
    const target = String(row.target || '');
    const named = target.includes(':') ? null : byLogin.get(target.toLowerCase());
    return {
      id: row.id,
      at: row.at,
      action: row.action,
      actor: { id: who.id ?? null, name: (now && now.name) || who.name || null, username: (now && now.username) || who.username || who.email || null },
      target,
      targetName: detail.accountName || detail.name || (named && named.name) || target,
      detail
    };
  });
};

const registerAdminRoutes = (app, { accountAdmin, auth }) => {
  const account = c => c.get('account');
  // Access codes: super administrators (all) and ledger Admins (only the codes they own, for their own ledgers).
  const requireCodeManager = async (c, next) => (canManageCodes(account(c))
    ? next()
    : c.json({ success: false, error: 'Only a super administrator or a ledger Admin can manage access codes' }, 403));
  const requireSuperAdmin = async (c, next) => (account(c) && account(c).isSuperAdmin
    ? next()
    : c.json({ success: false, error: 'Only a super administrator can manage accounts' }, 403));

  app.get('/api/admin/accounts', requireSuperAdmin, async c => c.json({ success: true, accounts: await accountAdmin.list() }));

  // Access codes: create/reset (the code is returned once), list (never the code), revoke.
  app.get('/api/admin/access-codes', requireCodeManager, async c => c.json({ success: true, accessCodes: await auth.accessCodes.list(account(c)) }));

  app.get('/api/admin/access-codes/:id/reveal', requireSuperAdmin, async c => c.json({
    success: true, code: await auth.accessCodes.reveal(account(c), c.req.param('id'))
  }));

  app.post('/api/admin/access-codes', requireCodeManager, async c => c.json(
    { success: true, accessCode: await auth.accessCodes.create(account(c), c.get('body')) }, 201
  ));

  app.put('/api/admin/access-codes/:id/resources', requireCodeManager, async c => c.json({
    success: true, accessCode: await auth.accessCodes.setResources(account(c), c.req.param('id'), c.get('body'))
  }));

  app.post('/api/admin/access-codes/:id/reset', requireCodeManager, async c => c.json({
    success: true, accessCode: await auth.accessCodes.reset(account(c), c.req.param('id'), c.get('body'))
  }));

  app.post('/api/admin/access-codes/:id/revoke', requireCodeManager, async c => c.json({
    success: true, accessCode: await auth.accessCodes.revoke(account(c), c.req.param('id'))
  }));

  app.post('/api/admin/access-codes/:id/restore', requireCodeManager, async c => c.json({
    success: true, accessCode: await auth.accessCodes.restore(account(c), c.req.param('id'))
  }));

  app.delete('/api/admin/access-codes/:id', requireCodeManager, async c => c.json({
    success: true, deleted: await auth.accessCodes.remove(account(c), c.req.param('id'))
  }));

  app.post('/api/admin/accounts', requireSuperAdmin, async c => c.json(
    { success: true, account: await accountAdmin.create(account(c), c.get('body')) }, 201
  ));

  app.put('/api/admin/accounts/:id/memberships', requireSuperAdmin, async c => c.json({
    success: true, account: await accountAdmin.setMemberships(account(c), c.req.param('id'), c.get('body'))
  }));

  app.put('/api/admin/accounts/:id/loan-memberships', requireSuperAdmin, async c => c.json({
    success: true, account: await accountAdmin.setLoanMemberships(account(c), c.req.param('id'), c.get('body'))
  }));

  app.put('/api/admin/accounts/:id/resources', requireSuperAdmin, async c => c.json({
    success: true, account: await accountAdmin.setResources(account(c), c.req.param('id'), c.get('body'))
  }));

  app.put('/api/admin/accounts/:id/profile', requireSuperAdmin, async c => c.json({
    success: true, account: await accountAdmin.setProfile(account(c), c.req.param('id'), c.get('body'))
  }));

  app.put('/api/admin/accounts/:id/type', requireSuperAdmin, async c => c.json({
    success: true, account: await accountAdmin.setType(account(c), c.req.param('id'), c.get('body'))
  }));

  app.put('/api/admin/accounts/:id/status', requireSuperAdmin, async c => c.json({
    success: true, account: await accountAdmin.setDisabled(account(c), c.req.param('id'), c.get('body'))
  }));

  app.post('/api/admin/accounts/:id/password', requireSuperAdmin, async c => {
    await accountAdmin.resetPassword(account(c), c.req.param('id'), c.get('body'));
    return c.json({ success: true, message: 'Password reset. Their sessions were signed out.' });
  });

  // Sign-in history, newest first. Filters: account, code, event (comma list); paging: offset, limit, before (ISO time).
  // Returns { entries, total, nextBefore }.
  app.get('/api/admin/sign-ins', requireSuperAdmin, async c => {
    const q = c.req.query();
    const events = String(q.event || '').split(',').map(e => e.trim()).filter(e => SIGN_IN_EVENTS.includes(e));
    if (q.event && events.length === 0) return c.json({ success: true, entries: [], total: 0, nextBefore: null });
    const { limit, offset, before } = paging(q);
    const filters = { accountId: q.account || undefined, accessCodeId: q.code || undefined, events, before };
    const [entries, total] = await Promise.all([auth.store.signIns.list({ ...filters, offset, limit }), auth.store.signIns.count(filters)]);
    return c.json({ success: true, entries, total, nextBefore: entries.length === limit ? entries[entries.length - 1].at : null });
  });

  // Activity history (changes), newest first. Filter: account (the actor); paging: offset, limit, before (ISO time).
  app.get('/api/admin/activity', requireSuperAdmin, async c => {
    const q = c.req.query();
    const { limit, offset, before } = paging(q);
    // Every account_log row is listed (older and smaller kinds too): history is kept until a super admin clears it.
    const filters = { actorId: q.account || undefined, before };
    const [rows, total] = await Promise.all([auth.store.log.page({ ...filters, offset, limit }), auth.store.log.count(filters)]);
    const entries = changeViews(rows, await auth.store.accounts.list());
    return c.json({ success: true, entries, total, nextBefore: rows.length === limit ? rows[rows.length - 1].at : null });
  });

  // All activities: sign-ins and changes together, newest first. Filter: account (sign-ins of it and changes by it);
  // paging: offset, limit. Returns { entries: [{ kind: 'sign-in' | 'change', ...entry }], total }.
  app.get('/api/admin/history', requireSuperAdmin, async c => {
    const q = c.req.query();
    const { limit, offset } = paging(q);
    const accountId = q.account || undefined;
    const [found, signIns, changes, people] = await Promise.all([
      auth.store.history.page({ accountId, offset, limit }),
      auth.store.signIns.count({ accountId }),
      auth.store.log.count({ actorId: accountId }),
      auth.store.accounts.list()
    ]);
    const entries = found.map(({ kind, row }) => (kind === 'change' ? { kind, ...changeViews([row], people)[0] } : { kind, ...row }));
    return c.json({ success: true, entries, total: signIns + changes });
  });

  // Clears sign-in and activity history older than olderThanDays (0 or missing: everything). One 'clear-history'
  // entry is written afterwards so a trace remains.
  app.delete('/api/admin/history', requireSuperAdmin, async c => {
    const raw = (c.get('body') || {}).olderThanDays;
    const days = raw === undefined || raw === null ? 0 : Number(raw);
    if (!Number.isInteger(days) || days < 0 || days > 36500) {
      return c.json({ success: false, error: 'olderThanDays must be a whole number of days from 0 to 36500' }, 400);
    }
    const cutoff = days > 0 ? new Date(Date.now() - days * 86400000).toISOString() : null;
    const deleted = { signIns: await auth.store.signIns.clear(cutoff), activity: await auth.store.log.clear(cutoff) };
    await auth.store.log.record(account(c), 'clear-history', 'history', { olderThanDays: days, deleted });
    return c.json({ success: true, deleted });
  });

  app.delete('/api/admin/accounts/:id', requireSuperAdmin, async c => {
    await accountAdmin.remove(account(c), c.req.param('id'));
    return c.json({ success: true, message: 'Account deleted. Their sessions were signed out.' });
  });
};

module.exports = { registerAdminRoutes };
