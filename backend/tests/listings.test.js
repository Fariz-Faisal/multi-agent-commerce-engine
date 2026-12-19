/**
 * Module 4 (Product Management) API tests.
 */
const fs = require('fs');
const path = require('path');
const env = require('../src/config/env');
const { app, request, db, registerAgent, adminAgent } = require('./helpers');

afterAll(async () => {
  // Other test files expect only the seeded catalogue.
  await db.query('DELETE FROM products WHERE seller_id IS NOT NULL');
  await db.pool.end();
  fs.rmSync(env.UPLOAD_DIR, { recursive: true, force: true });
});

const BASE = '/api/seller/products';
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);

const complete = (overrides = {}) => ({
  name: 'Zentrix Book 14',
  category: 'laptops',
  brand: 'Zentrix',
  price: 99999,
  description: 'A light laptop for students with all-day battery life.',
  features: ['Student', 'lightweight', 'student'],
  specifications: { ram_gb: '16', storage_gb: 512, processor: 'Intel Core i5', color: 'Black' },
  stockQuantity: 5,
  ...overrides,
});

async function createListing(agent, overrides) {
  const res = await agent.post(BASE).send(complete(overrides));
  expect(res.status).toBe(201);
  return res.body.data.product;
}
const upload = (agent, id, body = PNG, type = 'image/png') =>
  agent.post(`${BASE}/${id}/images`).set('Content-Type', type).send(body);

describe('Access control', () => {
  test('guests get 401 and customers 403', async () => {
    expect((await request(app).get(BASE)).status).toBe(401);
    const { agent } = await registerAgent();
    expect((await agent.get(BASE)).status).toBe(403);
    expect((await agent.post(BASE).send(complete())).status).toBe(403);
  });

  test('a seller cannot see or change another seller\'s product, an admin can', async () => {
    const { agent: owner } = await registerAgent({ role: 'seller' });
    const { agent: other } = await registerAgent({ role: 'seller' });
    const { agent: admin } = await adminAgent();
    const { id } = await createListing(owner);

    expect((await other.get(`${BASE}/${id}`)).status).toBe(404);
    expect((await other.put(`${BASE}/${id}`).send(complete({ price: 1 }))).status).toBe(404);
    expect((await other.patch(`${BASE}/${id}/inventory`).send({ price: 1 })).status).toBe(404);
    expect((await other.post(`${BASE}/${id}/publish`)).status).toBe(404);
    expect((await other.delete(`${BASE}/${id}`)).status).toBe(404);
    expect((await upload(other, id)).status).toBe(404);
    expect((await other.get(BASE)).body.data.products).toEqual([]);

    expect((await admin.get(`${BASE}/${id}`)).status).toBe(200);
    expect((await admin.patch(`${BASE}/${id}/inventory`).send({ price: 88888 })).body.data.product.price).toBe(88888);
  });
});

describe('Creating and editing', () => {
  test('a new listing is a draft with normalised values and is hidden from customers', async () => {
    const { agent, user } = await registerAgent({ role: 'seller' });
    const product = await createListing(agent);
    expect(product).toMatchObject({
      status: 'draft', sellerId: user.id, features: ['student', 'lightweight'],
      specifications: { ram_gb: 16, storage_gb: 512, processor: 'Intel Core i5', color: 'black' },
      imageUrl: '/images/categories/laptops.svg', publishIssues: [], isAvailable: true,
    });
    expect((await request(app).get(`/api/products/${product.id}`)).status).toBe(404);
  });

  test('two sellers can use the same product name', async () => {
    const { agent } = await registerAgent({ role: 'seller' });
    const a = await createListing(agent);
    const b = await createListing(agent);
    expect(a.slug).not.toBe(b.slug);
  });

  test.each([
    ['short name', { name: 'ab' }, 'name'],
    ['zero price', { price: 0 }, 'price'],
    ['price as text', { price: 'abc' }, 'price'],
    ['negative stock', { stockQuantity: -1 }, 'stockQuantity'],
    ['fractional stock', { stockQuantity: 1.5 }, 'stockQuantity'],
    ['unknown category', { category: 'spaceships' }, 'category'],
    ['specification of another category', { specifications: { battery_mah: 5000 } }, 'specifications.battery_mah'],
    ['specification that is not a number', { specifications: { ram_gb: 'lots' } }, 'specifications.ram_gb'],
    ['unknown colour', { specifications: { color: 'octarine' } }, 'specifications.color'],
    ['prototype key', { specifications: { constructor: 'x' } }, 'specifications.constructor'],
  ])('rejects %s', async (_, overrides, field) => {
    const { agent } = await registerAgent({ role: 'seller' });
    const res = await agent.post(BASE).send(complete(overrides));
    expect(res.status).toBe(422);
    expect(res.body.error.details.map((d) => d.field)).toContain(field);
  });

  test('editing replaces the details; moving category changes the illustration', async () => {
    const { agent } = await registerAgent({ role: 'seller' });
    const { id } = await createListing(agent);
    const res = await agent.put(`${BASE}/${id}`).send(
      complete({ name: 'Zentrix Tab', category: 'tablets', price: 50000.555, specifications: { ram_gb: 8, storage_gb: 128 } })
    );
    expect(res.status).toBe(200);
    expect(res.body.data.product).toMatchObject({
      name: 'Zentrix Tab', price: 50000.56, category: { slug: 'tablets' }, specifications: { ram_gb: 8, storage_gb: 128 },
      imageUrl: '/images/categories/tablets.svg',
    });
  });
});

describe('Publishing', () => {
  test('an incomplete draft lists what is missing and cannot be published', async () => {
    const { agent } = await registerAgent({ role: 'seller' });
    const draft = await createListing(agent, { brand: '', description: 'short', specifications: {} });
    expect(draft.publishIssues.map((i) => i.field)).toEqual(['brand', 'description', 'specifications']);
    const res = await agent.post(`${BASE}/${draft.id}/publish`);
    expect(res.status).toBe(422);
    expect(res.body.error.details).toHaveLength(3);
  });

  test('publish, stay valid while published, unpublish', async () => {
    const { agent } = await registerAgent({ role: 'seller', fullName: 'Shop Owner' });
    const { id } = await createListing(agent);
    const categoryCount = async () =>
      (await request(app).get('/api/products/categories')).body.data.categories.find((c) => c.slug === 'laptops').productCount;
    const before = await categoryCount();

    expect((await agent.post(`${BASE}/${id}/publish`)).body.data.product.status).toBe('published');
    expect(await categoryCount()).toBe(before + 1);
    const page = await request(app).get(`/api/products/${id}`);
    expect(page.status).toBe(200);
    expect(page.body.data.product).toMatchObject({ name: 'Zentrix Book 14', sellerName: 'Shop Owner', images: [] });
    expect(page.body.data.product.sellerId).toBeUndefined();

    expect((await agent.put(`${BASE}/${id}`).send(complete({ description: '' }))).status).toBe(422);

    await agent.post(`${BASE}/${id}/unpublish`);
    expect((await request(app).get(`/api/products/${id}`)).status).toBe(404);
    expect(await categoryCount()).toBe(before);
    const facets = (await request(app).get('/api/products/facets?category=laptops')).body.data;
    expect(facets.brands.map((b) => b.name)).not.toContain('Zentrix');
  });

  test('removing hides the product everywhere but keeps the row', async () => {
    const { agent } = await registerAgent({ role: 'seller' });
    const { id } = await createListing(agent);
    await agent.post(`${BASE}/${id}/publish`);
    expect((await agent.delete(`${BASE}/${id}`)).status).toBe(200);
    expect((await agent.get(`${BASE}/${id}`)).status).toBe(404);
    expect((await agent.get(BASE)).body.data.products).toEqual([]);
    expect((await request(app).get(`/api/products/${id}`)).status).toBe(404);
    const { rows } = await db.query('SELECT status FROM products WHERE id = $1', [id]);
    expect(rows[0].status).toBe('archived');
  });
});

describe('Price, stock and availability', () => {
  test('zero stock is unavailable, restocking makes it available, the seller can pause it', async () => {
    const { agent } = await registerAgent({ role: 'seller' });
    const { id } = await createListing(agent);
    const patch = async (body) => agent.patch(`${BASE}/${id}/inventory`).send(body);

    expect((await patch({ stockQuantity: 0 })).body.data.product).toMatchObject({ stockQuantity: 0, isAvailable: false });
    expect((await patch({ isAvailable: true })).status).toBe(422);
    expect((await patch({ stockQuantity: 3 })).body.data.product).toMatchObject({ stockQuantity: 3, isAvailable: true });
    expect((await patch({ isAvailable: false })).body.data.product).toMatchObject({ stockQuantity: 3, isAvailable: false });
    expect((await patch({ stockQuantity: 9 })).body.data.product.isAvailable).toBe(false); // stays paused
    expect((await patch({ price: 120000 })).body.data.product.price).toBe(120000);
    expect((await patch({})).status).toBe(422);
  });

  test('list filters and counts', async () => {
    const { agent } = await registerAgent({ role: 'seller' });
    const a = await createListing(agent, { name: 'Alpha 100% book' });
    await createListing(agent, { name: 'Beta book' });
    await agent.post(`${BASE}/${a.id}/publish`);
    const list = async (query) => (await agent.get(BASE).query(query)).body.data;
    expect((await list({})).counts).toEqual({ published: 1, draft: 1, unavailable: 0 });
    expect((await list({ status: 'draft' })).products.map((p) => p.name)).toEqual(['Beta book']);
    expect((await list({ search: '100%' })).products.map((p) => p.name)).toEqual(['Alpha 100% book']);
    expect((await list({ pageSize: 1 })).pagination).toMatchObject({ total: 2, totalPages: 2 });
  });
});

describe('Images', () => {
  test('upload, serve, change the main image and delete', async () => {
    const { agent } = await registerAgent({ role: 'seller' });
    const { id } = await createListing(agent);
    const first = (await upload(agent, id)).body.data.product;
    expect(first.images).toHaveLength(1);
    expect(first.imageUrl).toBe(first.images[0].url);
    const second = (await upload(agent, id)).body.data.product;
    expect(second.imageUrl).toBe(first.imageUrl);

    const file = await request(app).get(first.imageUrl);
    expect(file.status).toBe(200);
    expect(file.headers['content-type']).toBe('image/png');

    const main = (await agent.post(`${BASE}/${id}/images/${second.images[1].id}/main`)).body.data.product;
    expect(main.imageUrl).toBe(second.images[1].url);

    const after = (await agent.delete(`${BASE}/${id}/images/${second.images[1].id}`)).body.data.product;
    expect(after.imageUrl).toBe(first.imageUrl);
    expect(fs.existsSync(path.join(env.UPLOAD_DIR, 'products', path.basename(main.imageUrl)))).toBe(false);
    const none = (await agent.delete(`${BASE}/${id}/images/${first.images[0].id}`)).body.data.product;
    expect(none.imageUrl).toBe('/images/categories/laptops.svg');
  });

  test('rejects files that are not images, are too large, or exceed the limit', async () => {
    const { agent } = await registerAgent({ role: 'seller' });
    const { id } = await createListing(agent);
    expect((await upload(agent, id, Buffer.from('<svg onload="alert(1)"></svg>'), 'image/svg+xml')).status).toBe(422);
    expect((await upload(agent, id, Buffer.from('not a picture at all'))).status).toBe(422);
    expect((await agent.post(`${BASE}/${id}/images`)).status).toBe(422);
    expect((await upload(agent, id, Buffer.concat([PNG, Buffer.alloc(4.2 * 1024 * 1024)]))).status).toBe(413);
    for (let i = 0; i < 6; i += 1) expect((await upload(agent, id)).status).toBe(201);
    expect((await upload(agent, id)).status).toBe(422);
  });

  test('an image of another product cannot be touched', async () => {
    const { agent } = await registerAgent({ role: 'seller' });
    const a = await createListing(agent);
    const b = await createListing(agent);
    const image = (await upload(agent, a.id)).body.data.product.images[0];
    expect((await agent.delete(`${BASE}/${b.id}/images/${image.id}`)).status).toBe(404);
    expect((await agent.post(`${BASE}/${b.id}/images/${image.id}/main`)).status).toBe(404);
  });
});

describe('Categories (administrators)', () => {
  test('create, rename, use and delete', async () => {
    const { agent: admin } = await adminAgent();
    const { agent: seller } = await registerAgent({ role: 'seller' });
    expect((await seller.post('/api/admin/categories').send({ name: 'Printers' })).status).toBe(403);

    const created = await admin.post('/api/admin/categories').send({ name: 'Printers' });
    expect(created.status).toBe(201);
    const { id, slug } = created.body.data.category;
    expect(slug).toBe('printers');
    expect((await admin.post('/api/admin/categories').send({ name: 'Printers' })).status).toBe(409);
    expect((await admin.put(`/api/admin/categories/${id}`).send({ name: 'Printers & Scanners' })).body.data.category.name).toBe('Printers & Scanners');

    const options = (await seller.get(`${BASE}/form-options`)).body.data;
    expect(options.categories.find((c) => c.slug === 'printers').specifications.length).toBeGreaterThan(0);
    expect(options.brands).toContain('Samsung');

    await createListing(seller, { name: 'Jet 100', category: 'printers', specifications: { color: 'white' } });
    expect((await admin.delete(`/api/admin/categories/${id}`)).status).toBe(409);
    const empty = (await admin.post('/api/admin/categories').send({ name: 'Drones' })).body.data.category;
    expect((await admin.delete(`/api/admin/categories/${empty.id}`)).status).toBe(200);
    expect((await admin.delete(`/api/admin/categories/${empty.id}`)).status).toBe(404);
  });
});
