// Books (one ledger per person or company) and their members.
const { visibleBookIds, roleFor } = require('../../server/auth/roles');
const { AppError, ForbiddenError, NotFoundError } = require('../../server/errors');
const { z, parse, need } = require('./validate');
const { defaultCurrency } = require('../../server/domain/locale');

const currency = z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, 'must be a 3-letter currency code');
const name = z.string().trim().min(1).max(120);
const slugId = z.string().regex(/^[a-z0-9-]{1,40}$/, 'must be 1-40 characters: a-z, 0-9 and dashes');
const createSchema = z.object({ name, baseCurrency: currency.default(() => defaultCurrency()), id: slugId.optional() }).strict();
const updateSchema = z.object({ name: name.optional(), baseCurrency: currency.optional() }).strict();

const activeSchema = z.object({ active: z.boolean() }).strict();

const slugify = text => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');

const registerBookRoutes = (app, { repo, accountAdmin }) => {
  // Activity history for ledger changes (never breaks the request).
  const audit = (c, action, book, detail = {}) => repo.authStore.log.record(c.get('account'), action, `book:${book.id}`, { name: book.name, ...detail });
  const view = (b, account) => ({
    id: b.id, name: b.name, baseCurrency: b.base_currency, createdAt: b.created_at, updatedAt: b.updated_at ?? null, active: b.active !== 0, role: roleFor(account, b.id)
  });

  const requireSuperAdmin = c => { if (!c.get('account').isSuperAdmin) throw new ForbiddenError('Only a super administrator can do this'); };
  const loadBook = async c => {
    const book = await repo.books.get(c.req.param('b'));
    if (!book) throw new NotFoundError('Book not found');
    return book;
  };

  app.get('/api/books', async c => {
    const account = c.get('account');
    const all = await repo.listBooks();
    const visible = visibleBookIds(account);
    const books = visible === null ? all : all.filter(b => b.active !== 0 && visible.includes(b.id));
    return c.json(books.map(b => view(b, account)));
  });

  app.post('/api/books', async c => {
    requireSuperAdmin(c);
    const data = parse(createSchema, c.get('body'));
    const id = data.id || slugify(data.name);
    if (!id) parse(slugId, id);
    if (await repo.books.get(id)) throw new AppError('A book with this id already exists', 409);
    await repo.currencies.assertUsable(data.baseCurrency);
    const createdAt = new Date().toISOString();
    try {
      await repo.books.create({ id, name: data.name, baseCurrency: data.baseCurrency, createdAt });
    } catch (error) {
      if (/UNIQUE/i.test(String(error && error.message))) throw new AppError('A book with this id already exists', 409);
      throw error;
    }
    await audit(c, 'create-book', { id, name: data.name }, { baseCurrency: data.baseCurrency });
    return c.json(view(await repo.books.get(id), c.get('account')), 201);
  });

  app.put('/api/books/:b', async c => {
    need(c, 'admin');
    const book = await loadBook(c);
    const data = parse(updateSchema, c.get('body'));
    if (data.baseCurrency !== undefined && data.baseCurrency !== book.base_currency && (await repo.books.counts(book.id)).entries > 0) {
      throw new AppError('Cannot change the base currency of a book that has entries', 409);
    }
    if (data.baseCurrency !== undefined && data.baseCurrency !== book.base_currency) await repo.currencies.assertUsable(data.baseCurrency);
    await repo.books.update(book.id, data);
    const changes = {};
    if (data.name !== undefined && data.name !== book.name) changes.newName = data.name;
    if (data.baseCurrency !== undefined && data.baseCurrency !== book.base_currency) changes.baseCurrency = data.baseCurrency;
    if (Object.keys(changes).length) await audit(c, changes.newName ? 'rename-book' : 'update-book', book, changes);
    return c.json(view(await repo.books.get(book.id), c.get('account')));
  });

  app.put('/api/books/:b/active', async c => {
    const data = parse(activeSchema, c.get('body'));
    if (data.active) requireSuperAdmin(c); else need(c, 'admin');
    const book = await loadBook(c);
    await repo.books.setActive(book.id, data.active);
    if (data.active !== (book.active !== 0)) await audit(c, data.active ? 'activate-book' : 'deactivate-book', book);
    return c.json(view(await repo.books.get(book.id), c.get('account')));
  });

  // Super admin only. Deletes the ledger with everything in it (entries, documents and their files, projects, funds...).
  // The caller must repeat the ledger name in ?confirm= so a stray request cannot wipe a ledger.
  app.delete('/api/books/:b', async c => {
    requireSuperAdmin(c);
    const book = await loadBook(c);
    if ((c.req.query('confirm') || '') !== book.name) throw new AppError('Type the ledger name to confirm the delete.', 400);
    const bucket = (c.env && c.env.DOCS) || null;
    if (bucket) {
      const prefix = `docs/${book.id}/`;
      let cursor;
      do {
        const page = await bucket.list({ prefix, cursor });
        if (page.objects.length) await bucket.delete(page.objects.map(o => o.key));
        cursor = page.truncated ? page.cursor : undefined;
      } while (cursor);
    }
    await repo.books.remove(book.id);
    await audit(c, 'delete-book', book);
    return c.json({ success: true });
  });

  app.get('/api/books/:b/members', async c => {
    need(c, 'admin');
    const book = await loadBook(c);
    return c.json(await accountAdmin.bookMembers(book.id));
  });

  app.post('/api/books/:b/members', async c => {
    need(c, 'admin');
    const book = await loadBook(c);
    return c.json(await accountAdmin.addBookMember(c.get('account'), book.id, c.get('body')), 201);
  });

  app.put('/api/books/:b/members/:accountId', async c => {
    need(c, 'admin');
    const book = await loadBook(c);
    const result = await accountAdmin.setBookRole(c.get('account'), c.req.param('accountId'), book.id, c.get('body'));
    return c.json(result || { success: true });
  });
};

module.exports = { registerBookRoutes };
