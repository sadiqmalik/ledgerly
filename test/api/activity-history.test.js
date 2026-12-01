const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { makeContext, withCookie, BOOK, TESTER, APP_ORIGIN } = require('./helpers');
const { createAccountStore } = require('../../server/auth/accounts');

const ADMIN = { username: 'normaladmin', name: 'Normal Admin', password: 'normal admin passphrase' };
const NEW_PASSWORD = 'a brand new reset passphrase';

describe('activity history', () => {
  let ctx;
  beforeEach(async () => { ctx = await makeContext(); });
  afterEach(async () => { await ctx.close(); });

  const activity = async (query = '') => {
    const res = await ctx.api.get(`/api/admin/activity${query}`);
    assert.equal(res.status, 200);
    return res.body;
  };
  const makeAdmin = async () => {
    const made = await createAccountStore(ctx.repo.authStore).create({ ...ADMIN, memberships: [{ bookId: BOOK, role: 'admin' }] });
    const res = await request(ctx.app).post('/api/auth/login').send({ login: ADMIN.username, password: ADMIN.password });
    return { id: made.id, api: withCookie(ctx.app, res.headers['set-cookie'][0].split(';')[0]) };
  };
  const signInRows = async () => (await ctx.d1.prepare('SELECT * FROM sign_in_log').all()).results;
  const logRows = async () => (await ctx.d1.prepare('SELECT * FROM account_log').all()).results;

  it('records an admin password reset and an own password change, never the password', async () => {
    const { id } = await makeAdmin();
    assert.equal((await ctx.api.post(`/api/admin/accounts/${id}/password`).send({ password: NEW_PASSWORD })).status, 200);
    const own = await ctx.api.post('/api/auth/password').send({ current: TESTER.password, new: 'my own new passphrase here' });
    assert.equal(own.status, 200);
    ctx.api = withCookie(ctx.app, own.headers['set-cookie'][0].split(';')[0]); // the change signs out the old session

    const { entries } = await activity();
    assert.deepEqual(entries.map(e => e.action).slice(0, 2), ['password-change', 'password-reset']); // newest first
    const reset = entries.find(e => e.action === 'password-reset');
    assert.equal(reset.targetName, ADMIN.name);
    assert.equal(reset.actor.name, TESTER.name);
    const change = entries.find(e => e.action === 'password-change');
    assert.equal(change.targetName, TESTER.name);
    const raw = JSON.stringify(await logRows());
    assert.ok(!raw.includes(NEW_PASSWORD));
    assert.ok(!raw.includes('my own new passphrase here'));
    assert.ok(!raw.includes(TESTER.password));
  });

  it('records page changes, ledger creation and access codes', async () => {
    const { id } = await makeAdmin();
    assert.equal((await ctx.api.put(`/api/admin/accounts/${id}/resources`).send({ resources: ['ledger'] })).status, 200);
    assert.equal((await ctx.api.post('/api/books').send({ name: 'Household' })).status, 201);
    const code = await ctx.api.post('/api/admin/access-codes').send({ name: 'Family', bookIds: [BOOK] });
    assert.equal(code.status, 201);

    const { entries } = await activity();
    const pages = entries.find(e => e.action === 'resources');
    assert.equal(pages.targetName, ADMIN.name);
    assert.deepEqual(pages.detail.resources, ['ledger']);
    assert.equal(entries.find(e => e.action === 'create-book').targetName, 'Household');
    assert.equal(entries.find(e => e.action === 'create-access-code').targetName, 'Family');
    assert.ok(!JSON.stringify(await logRows()).includes(code.body.accessCode.code));
  });

  it('does not record ordinary entries', async () => {
    const before = (await logRows()).length;
    const fund = await ctx.api.post(`/api/books/${BOOK}/funds`).send({ name: 'Cash box' });
    assert.equal(fund.status, 201);
    assert.equal((await logRows()).length, before + 1); // the fund itself is a management change
    assert.equal((await ctx.api.post(`/api/books/${BOOK}/entries`).send({ date: '2026-01-02', amount: 100, direction: 'cr', fundId: fund.body.id })).status, 201);
    assert.equal((await logRows()).length, before + 1);
    // Small settings and fund colour edits are not recorded either.
    assert.equal((await ctx.api.put(`/api/books/${BOOK}/appearance`).send({ palette: (await ctx.api.get(`/api/books/${BOOK}/appearance`)).body.palette })).status, 200);
    assert.equal((await ctx.api.put(`/api/books/${BOOK}/funds/${fund.body.id}`).send({ color: '#123456' })).status, 200);
    assert.equal((await logRows()).length, before + 1);
  });

  it('lists every recorded action and records exports', async () => {
    await ctx.repo.authStore.log.insert({ actor: { id: 'x' }, action: 'appearance', target: `book:${BOOK}`, detail: {}, at: new Date().toISOString() });
    const csv = await ctx.api.get(`/api/books/${BOOK}/export?format=csv`);
    assert.equal(csv.status, 200);
    const { entries } = await activity();
    assert.ok(entries.some(e => e.action === 'appearance')); // existing history is kept and shown
    const exp = entries.find(e => e.action === 'export');
    assert.equal(exp.detail.format, 'csv');
    assert.equal(exp.targetName, 'Family');
  });

  it('only super administrators can read or clear the history', async () => {
    const { api } = await makeAdmin();
    assert.equal((await api.get('/api/admin/activity')).status, 403);
    assert.equal((await api.delete('/api/admin/history').set('Content-Type', 'application/json').send({ olderThanDays: 0 })).status, 403);
    assert.equal((await ctx.anonymous.get('/api/admin/activity')).status, 401);
    assert.equal((await ctx.api.delete('/api/admin/history').set('Origin', 'https://evil.example').send({})).status, 403);
  });

  it('clears only rows older than the cutoff from both tables and leaves a clear-history entry', async () => {
    const now = Date.now();
    const old = new Date(now - 100 * 86400000).toISOString();
    const recent = new Date(now - 5 * 86400000).toISOString();
    const signIns = ctx.repo.authStore.signIns;
    await signIns.insert({ at: old, event: 'sign-in', method: 'password', name: 'old' });
    await signIns.insert({ at: recent, event: 'sign-in', method: 'password', name: 'recent' });
    const log = ctx.repo.authStore.log;
    await log.insert({ actor: { id: 'x' }, action: 'enable', target: 'old@example.com', detail: {}, at: old });
    await log.insert({ actor: { id: 'x' }, action: 'disable', target: 'recent@example.com', detail: {}, at: recent });

    const res = await ctx.api.delete('/api/admin/history').set('Origin', APP_ORIGIN).send({ olderThanDays: 90 });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.deleted, { signIns: 1, activity: 1 });
    assert.deepEqual((await signInRows()).map(r => r.name), ['recent']);
    const actions = (await logRows()).map(r => r.action).sort();
    assert.deepEqual(actions, ['clear-history', 'disable']);
    const trace = (await activity()).entries[0];
    assert.equal(trace.action, 'clear-history');
    assert.equal(trace.detail.olderThanDays, 90);

    const all = await ctx.api.delete('/api/admin/history').send({});
    assert.deepEqual(all.body.deleted, { signIns: 1, activity: 2 });
    assert.deepEqual((await logRows()).map(r => r.action), ['clear-history']);
    assert.equal((await ctx.api.delete('/api/admin/history').send({ olderThanDays: -1 })).status, 400);
  });

  it('pages back with before and filters by actor', async () => {
    const log = ctx.repo.authStore.log;
    const base = Date.parse('2026-06-01T00:00:00.000Z');
    for (let i = 0; i < 5; i++) await log.insert({ actor: { id: 'me' }, action: 'enable', target: `t${i}`, detail: {}, at: new Date(base + i * 60000).toISOString() });
    await log.insert({ actor: { id: 'other' }, action: 'disable', target: 'x', detail: {}, at: new Date(base + 10 * 60000).toISOString() });

    const page1 = await activity('?account=me&limit=2');
    assert.equal(page1.entries.length, 2);
    assert.equal(page1.nextBefore, page1.entries[1].at);
    const page2 = await activity(`?account=me&limit=2&before=${encodeURIComponent(page1.nextBefore)}`);
    const page3 = await activity(`?account=me&limit=2&before=${encodeURIComponent(page2.nextBefore)}`);
    assert.equal(page3.entries.length, 1);
    assert.equal(page3.nextBefore, null);
    const seen = [...page1.entries, ...page2.entries, ...page3.entries].map(e => e.target);
    assert.deepEqual(seen, ['t4', 't3', 't2', 't1', 't0']);
    assert.equal((await activity('?account=other')).entries.length, 1);
  });

  it('pages with offset and returns the total for both lists', async () => {
    const log = ctx.repo.authStore.log;
    const signIns = ctx.repo.authStore.signIns;
    const base = Date.parse('2026-06-01T00:00:00.000Z');
    for (let i = 0; i < 12; i++) {
      const at = new Date(base + i * 60000).toISOString();
      await log.insert({ actor: { id: 'me' }, action: 'enable', target: `t${i}`, detail: {}, at });
      await signIns.insert({ at, event: i % 3 ? 'sign-in' : 'sign-out', method: 'password', name: `n${i}` });
    }
    const p1 = await activity('?account=me&limit=10&offset=0');
    assert.equal(p1.total, 12);
    assert.equal(p1.entries.length, 10);
    assert.equal(p1.entries[0].target, 't11');
    const p2 = await activity('?account=me&limit=10&offset=10');
    assert.deepEqual(p2.entries.map(e => e.target), ['t1', 't0']);
    assert.equal(p2.total, 12);

    const s1 = (await ctx.api.get('/api/admin/sign-ins?limit=10&offset=10')).body;
    assert.equal(s1.total, 12);
    assert.deepEqual(s1.entries.map(e => e.name), ['n1', 'n0']);
    const outs = (await ctx.api.get('/api/admin/sign-ins?event=sign-out&limit=2&offset=2')).body;
    assert.equal(outs.total, 4);
    assert.deepEqual(outs.entries.map(e => e.name), ['n3', 'n0']);
  });

  it('lists sign-ins and changes together newest first with total, offset and the account filter', async () => {
    const { api } = await makeAdmin();
    assert.equal((await api.get('/api/admin/history')).status, 403);
    assert.equal((await ctx.anonymous.get('/api/admin/history')).status, 401);
    await ctx.d1.prepare('DELETE FROM account_log').run();
    await ctx.d1.prepare('DELETE FROM sign_in_log').run();

    const log = ctx.repo.authStore.log;
    const signIns = ctx.repo.authStore.signIns;
    const base = Date.parse('2026-06-01T00:00:00.000Z');
    const at = i => new Date(base + i * 60000).toISOString();
    // Interleaved: even minutes are sign-ins, odd minutes are changes; 'me' owns every row but the last two.
    for (let i = 0; i < 12; i++) {
      const who = i < 10 ? 'me' : 'other';
      if (i % 2 === 0) await signIns.insert({ at: at(i), event: 'sign-in', method: 'password', accountId: who, name: `s${i}` });
      else await log.insert({ actor: { id: who }, action: 'enable', target: `c${i}`, detail: {}, at: at(i) });
    }

    const p1 = (await ctx.api.get('/api/admin/history?limit=10&offset=0')).body;
    assert.equal(p1.total, 12);
    assert.equal(p1.entries.length, 10);
    assert.deepEqual(p1.entries.slice(0, 3).map(e => [e.kind, e.name || e.target]), [['change', 'c11'], ['sign-in', 's10'], ['change', 'c9']]);
    const ats = p1.entries.map(e => e.at);
    assert.deepEqual(ats, [...ats].sort().reverse());
    assert.equal(p1.entries.find(e => e.kind === 'sign-in').method, 'password');
    assert.ok(p1.entries.find(e => e.kind === 'change').actor);

    const p2 = (await ctx.api.get('/api/admin/history?limit=10&offset=10')).body;
    assert.deepEqual(p2.entries.map(e => e.name || e.target), ['c1', 's0']);

    const mine = (await ctx.api.get('/api/admin/history?account=me&limit=3')).body;
    assert.equal(mine.total, 10);
    assert.deepEqual(mine.entries.map(e => e.name || e.target), ['c9', 's8', 'c7']);
  });
});
