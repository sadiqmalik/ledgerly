// Sign-in, sign-out, current account, change password.
const { publicAccount } = require('../../server/auth/service');
const { ForbiddenError, RateLimitedError } = require('../../server/errors');

// Where a request came from, for the sign-in history.
const requestOrigin = c => {
  const forwarded = (c.req.header('x-forwarded-for') || '').split(',')[0].trim();
  const ip = c.req.header('cf-connecting-ip') || forwarded || c.req.header('x-real-ip') || null;
  const agent = c.req.header('user-agent');
  return { ip, country: c.req.header('cf-ipcountry') || null, userAgent: agent ? agent.slice(0, 300) : null };
};

const failedEvent = error => (error instanceof RateLimitedError || (error && error.status === 429) ? 'sign-in-locked' : 'sign-in-failed');

const registerAuthRoutes = (app, { auth }) => {
  const account = c => c.get('account');
  const signIns = auth.store.signIns;

  // Recording never breaks sign-in: errors are logged and swallowed.
  const record = async (c, entry) => {
    try {
      await signIns.insert({ at: new Date().toISOString(), ...requestOrigin(c), ...entry });
    } catch (error) {
      console.error('sign-in history could not be recorded', error);
    }
  };

  // The account a typed login names, if any (never the password).
  const accountFor = async typed => {
    try { return typed ? await auth.accounts.findByLogin(typed) : null; } catch { return null; }
  };

  app.post('/api/auth/login', async c => {
    const body = c.get('body');
    const typed = body.login ?? body.email;
    let result;
    try {
      result = await auth.login(typed, body.password);
    } catch (error) {
      if (error && (error.status === 401 || error.status === 429)) {
        const login = String(typed ?? '').trim().toLowerCase().slice(0, 200) || null;
        const found = await accountFor(login);
        await record(c, { event: failedEvent(error), method: 'password', login, accountId: found ? found.id : null, name: found ? found.name : null });
      }
      throw error;
    }
    const { sid, account: signed } = result;
    await record(c, { event: 'sign-in', method: 'password', accountId: signed.id, name: signed.name, login: signed.username || signed.email || null });
    c.header('Set-Cookie', auth.setCookie(sid, auth.idleSeconds));
    return c.json({ success: true, account: publicAccount(signed) });
  });

  // Access code sign-in: viewer access to the books the code names. Guesses are throttled per client.
  app.post('/api/auth/access-code', async c => {
    const clientId = c.req.header('cf-connecting-ip') || 'unknown';
    let result;
    try {
      result = await auth.loginWithCode(c.get('body').code, clientId);
    } catch (error) {
      if (error && (error.status === 401 || error.status === 429)) await record(c, { event: failedEvent(error), method: 'access-code' });
      throw error;
    }
    const { sid, account: signed } = result;
    const codeId = String(signed.id).replace(/^code:/, '');
    await record(c, { event: 'sign-in', method: 'access-code', accessCodeId: codeId, name: signed.name });
    c.header('Set-Cookie', auth.setCookie(sid, auth.idleSeconds));
    return c.json({ success: true, account: publicAccount(signed) });
  });

  app.post('/api/auth/logout', async c => {
    const sid = auth.readCookie(c.req.header('cookie'));
    try {
      const session = await auth.sessionFor(sid);
      if (session) {
        if (session.accessCodeId) {
          const code = await auth.store.accessCodes.findById(session.accessCodeId);
          await record(c, { event: 'sign-out', method: 'access-code', accessCodeId: session.accessCodeId, name: code ? code.name : null });
        } else {
          const found = await auth.store.accounts.findById(session.accountId);
          await record(c, { event: 'sign-out', method: 'password', accountId: session.accountId, name: found ? found.name : null, login: found ? (found.username || found.email || null) : null });
        }
      }
    } catch (error) {
      console.error('sign-out could not be recorded', error);
    }
    await auth.logout(sid);
    c.header('Set-Cookie', auth.clearCookie());
    return c.json({ success: true });
  });

  app.get('/api/auth/me', async c => c.json({ success: true, account: publicAccount(account(c)) }));

  app.post('/api/auth/password', async c => {
    if (account(c).accessCode) throw new ForbiddenError('Access codes have no password to change');
    const { current, new: next } = c.get('body') || {};
    // Checks the current password (rate limited), changes it, and signs out every session.
    const signed = await auth.accounts.authenticate(account(c).username, current);
    await auth.accounts.resetPassword(account(c).username, next);
    await auth.store.log.record(account(c), 'password-change', account(c).email || account(c).username, { accountName: account(c).name });
    const sid = await auth.createSession(signed.id);
    c.header('Set-Cookie', auth.setCookie(sid, auth.idleSeconds));
    return c.json({ success: true, message: 'Password changed. Other sessions were signed out.' });
  });
};

module.exports = { registerAuthRoutes };
