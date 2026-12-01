const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { makeContext, withCookie, BOOK, TESTER } = require('./helpers');
const { createAccountStore } = require('../../server/auth/accounts');

const ADMIN = { username: 'normaladmin', name: 'Normal Admin', password: 'normal admin passphrase' };
const WRONG = 'this is not the right password';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';

describe('sign-in history', () => {
  let ctx;
  beforeEach(async () => { ctx = await makeContext(); });
  afterEach(async () => { await ctx.close(); });

  const rows = async () => (await ctx.d1.prepare('SELECT * FROM sign_in_log ORDER BY at, rowid').all()).results;
  const login = (who, password, headers = {}) => {
    const req = request(ctx.app).post('/api/auth/login');
    for (const [k, v] of Object.entries(headers)) req.set(k, v);
    return req.send({ login: who, password });
  };
  const cookieOf = res => withCookie(ctx.app, res.headers['set-cookie'][0].split(';')[0]);
  const createCode = async (name = 'Board') => {
    const res = await ctx.api.post('/api/admin/access-codes').send({ name, bookIds: [BOOK] });
    assert.equal(res.status, 201);
    return res.body.accessCode;
  };
  const codeSignIn = (code, ip) => request(ctx.app).post('/api/auth/access-code').set('cf-connecting-ip', ip).send({ code });
  const testerId = async () => (await ctx.repo.authStore.accounts.findByEmail(TESTER.email)).id;

  it('records a successful password sign-in with ip, country and user agent', async () => {
    const res = await login(TESTER.email, TESTER.password, { 'cf-connecting-ip': '203.0.113.5', 'cf-ipcountry': 'SE', 'user-agent': UA });
    assert.equal(res.status, 200);
    const [row] = await rows();
    assert.equal(row.event, 'sign-in');
    assert.equal(row.method, 'password');
    assert.equal(row.account_id, await testerId());
    assert.equal(row.name, TESTER.name);
    assert.equal(row.ip, '203.0.113.5');
    assert.equal(row.country, 'SE');
    assert.equal(row.user_agent, UA);
  });

  it('falls back to x-forwarded-for and truncates a long user agent', async () => {
    await login(TESTER.email, TESTER.password, { 'x-forwarded-for': '198.51.100.7, 10.0.0.1', 'user-agent': 'x'.repeat(500) });
    const [row] = await rows();
    assert.equal(row.ip, '198.51.100.7');
    assert.equal(row.user_agent.length, 300);
  });

  it('records a wrong password with the typed login and the account, never the password', async () => {
    const res = await login(`  ${TESTER.email.toUpperCase()} `, WRONG);
    assert.equal(res.status, 401);
    const all = await rows();
    assert.equal(all.length, 1);
    assert.equal(all[0].event, 'sign-in-failed');
    assert.equal(all[0].login, TESTER.email);
    assert.equal(all[0].account_id, await testerId());
    assert.equal(all[0].name, TESTER.name);
    assert.ok(!JSON.stringify(all[0]).includes(WRONG));
  });

  it('records an unknown login without an account', async () => {
    assert.equal((await login('nobody@example.com', WRONG)).status, 401);
    const [row] = await rows();
    assert.equal(row.event, 'sign-in-failed');
    assert.equal(row.login, 'nobody@example.com');
    assert.equal(row.account_id, null);
    assert.equal(row.name, null);
  });

  it('records a lockout as sign-in-locked', async () => {
    for (let i = 0; i < 5; i++) await login(TESTER.email, WRONG);
    assert.equal((await login(TESTER.email, TESTER.password)).status, 429);
    const events = (await rows()).map(r => r.event);
    assert.deepEqual(events.slice(0, 4), ['sign-in-failed', 'sign-in-failed', 'sign-in-failed', 'sign-in-failed']);
    assert.equal(events.at(-1), 'sign-in-locked');
    assert.ok(events.filter(e => e === 'sign-in-locked').length >= 1);
    assert.ok(!events.includes('sign-in'));
  });

  it('records access-code sign-ins and failures without the code', async () => {
    const code = await createCode('Board');
    assert.equal((await codeSignIn(code.code, '10.1.1.1')).status, 200);
    assert.equal((await codeSignIn('WRONG-CODE-1234', '10.1.1.2')).status, 401);
    const [ok, bad] = await rows();
    assert.equal(ok.event, 'sign-in');
    assert.equal(ok.method, 'access-code');
    assert.equal(ok.access_code_id, code.id);
    assert.equal(ok.name, 'Board');
    assert.equal(ok.ip, '10.1.1.1');
    assert.equal(bad.event, 'sign-in-failed');
    assert.equal(bad.method, 'access-code');
    assert.equal(bad.login, null);
    assert.equal(bad.access_code_id, null);
    for (const row of [ok, bad]) {
      assert.ok(!JSON.stringify(row).includes(code.code));
      assert.ok(!JSON.stringify(row).includes('WRONG-CODE-1234'));
    }
  });

  it('records a sign-out for a password session and for an access-code session', async () => {
    const api = cookieOf(await login(TESTER.email, TESTER.password));
    await api.post('/api/auth/logout').expect(200);
    const code = await createCode('Board');
    const codeApi = cookieOf(await codeSignIn(code.code, '10.2.2.2'));
    await codeApi.post('/api/auth/logout').expect(200);
    const outs = (await rows()).filter(r => r.event === 'sign-out');
    assert.equal(outs.length, 2);
    assert.equal(outs[0].account_id, await testerId());
    assert.equal(outs[0].method, 'password');
    assert.equal(outs[1].access_code_id, code.id);
    assert.equal(outs[1].method, 'access-code');
    // A logout without a session records nothing.
    await request(ctx.app).post('/api/auth/logout').expect(200);
    assert.equal((await rows()).filter(r => r.event === 'sign-out').length, 2);
  });

  it('only super administrators can read the history', async () => {
    await createAccountStore(ctx.repo.authStore).create({ ...ADMIN, memberships: [{ bookId: BOOK, role: 'admin' }] });
    const admin = cookieOf(await login(ADMIN.username, ADMIN.password));
    assert.equal((await admin.get('/api/admin/sign-ins')).status, 403);
    const code = await createCode('Board');
    const codeApi = cookieOf(await codeSignIn(code.code, '10.3.3.3'));
    assert.equal((await codeApi.get('/api/admin/sign-ins')).status, 403);
    assert.equal((await ctx.anonymous.get('/api/admin/sign-ins')).status, 401);
    const res = await ctx.api.get('/api/admin/sign-ins');
    assert.equal(res.status, 200);
    assert.equal(res.body.entries.length, 2);
    assert.equal(res.body.nextBefore, null);
    assert.equal(res.body.entries[0].method, 'access-code'); // newest first
    assert.equal(res.body.entries[0].accessCodeId, code.id);
  });

  it('filters by account and event and pages with before', async () => {
    const store = ctx.repo.authStore.signIns;
    const id = await testerId();
    const base = Date.parse('2026-06-01T00:00:00.000Z');
    for (let i = 0; i < 5; i++) {
      await store.insert({ at: new Date(base + i * 60000).toISOString(), event: i % 2 ? 'sign-out' : 'sign-in', method: 'password', accountId: id, name: TESTER.name });
    }
    await store.insert({ at: new Date(base + 10 * 60000).toISOString(), event: 'sign-in-failed', method: 'password', login: 'someone' });

    const mine = await ctx.api.get(`/api/admin/sign-ins?account=${id}`);
    assert.equal(mine.body.entries.length, 5);
    assert.ok(mine.body.entries.every(e => e.accountId === id));

    const failed = await ctx.api.get('/api/admin/sign-ins?event=sign-in-failed,sign-in-locked');
    assert.deepEqual(failed.body.entries.map(e => e.login), ['someone']);

    const page1 = await ctx.api.get(`/api/admin/sign-ins?account=${id}&limit=2`);
    assert.equal(page1.body.entries.length, 2);
    assert.equal(page1.body.nextBefore, page1.body.entries[1].at);
    const page2 = await ctx.api.get(`/api/admin/sign-ins?account=${id}&limit=2&before=${encodeURIComponent(page1.body.nextBefore)}`);
    const page3 = await ctx.api.get(`/api/admin/sign-ins?account=${id}&limit=2&before=${encodeURIComponent(page2.body.nextBefore)}`);
    assert.equal(page3.body.entries.length, 1);
    assert.equal(page3.body.nextBefore, null);
    const seen = [...page1.body.entries, ...page2.body.entries, ...page3.body.entries].map(e => e.at);
    assert.equal(new Set(seen).size, 5);
    assert.deepEqual(seen, [...seen].sort().reverse());
  });

  it('purgeExpiredSessions removes rows older than 365 days', async () => {
    const store = ctx.repo.authStore.signIns;
    const now = new Date('2026-11-30T12:00:00.000Z');
    await store.insert({ at: new Date(now.getTime() - 366 * 86400000).toISOString(), event: 'sign-in', method: 'password', name: 'old' });
    await store.insert({ at: new Date(now.getTime() - 300 * 86400000).toISOString(), event: 'sign-in', method: 'password', name: 'recent' });
    await ctx.repo.authStore.purgeExpiredSessions(now);
    assert.deepEqual((await rows()).map(r => r.name), ['recent']);
  });
});
