/**
 * Order Management (Module 7), Fraud Detection (Module 8) and Sales
 * Forecasting (Module 9). The AI service is MOCKED so every path is exact.
 */
jest.mock('../src/orchestration/aiClient', () => {
  const actual = jest.requireActual('../src/orchestration/aiClient');
  return { ...actual, runWorkflow: jest.fn(), getAgents: jest.fn(), getHealth: jest.fn() };
});

const aiClient = require('../src/orchestration/aiClient');
const { request, app, db, registerAgent, adminAgent } = require('./helpers');

afterAll(() => db.pool.end());
beforeEach(() => jest.resetAllMocks());

const ADDRESS = { name: 'Test Customer', phone: '+92 300 1234567', street: 'House 1, Street 2, G-9', city: 'Islamabad' };

function fraudResult(score, decision) {
  return {
    status: 'COMPLETED', task_type: 'fraud_check', primary_agent: 'fraud_detection',
    agents_involved: ['orchestrator', 'fraud_detection', 'result_aggregator'], duration_ms: 3, trace: [],
    output: {
      score, level: decision === 'accept' ? 'low' : decision === 'review' ? 'medium' : 'high', decision,
      thresholds: { review: 40, alert: 70 },
      checks: [{ key: 'new_account', label: 'New account', points: score, detail: 'The account was created 1 hour before the order.' }],
      strongest: 'The account was created 1 hour before the order.', message: `Risk score ${score}.`, total: 1,
    },
  };
}

let seller;
let productId;
let price;

beforeAll(async () => {
  seller = await registerAgent({ role: 'seller' });
  const { rows } = await db.query("SELECT id, price FROM products WHERE status = 'published' ORDER BY id LIMIT 1");
  productId = rows[0].id;
  price = rows[0].price;
  await db.query('UPDATE products SET seller_id = $1, stock_quantity = 50 WHERE id = $2', [seller.user.id, productId]);
});

async function customerWithCart(quantity = 1) {
  const c = await registerAgent({ role: 'customer' });
  const res = await c.agent.post('/api/cart/items').send({ productId, quantity });
  expect(res.status).toBe(201);
  return c;
}

async function placeOrder(c, decision = 'accept', score = 5, body = {}) {
  aiClient.runWorkflow.mockResolvedValue(fraudResult(score, decision));
  return c.agent.post('/api/orders').send({ address: ADDRESS, payment: 'card', testCard: '4242', ...body });
}

const stock = async () => (await db.query('SELECT stock_quantity FROM products WHERE id = $1', [productId])).rows[0].stock_quantity;

describe('cart', () => {
  test('guests and sellers have no cart', async () => {
    expect((await request(app).get('/api/cart')).status).toBe(401);
    expect((await seller.agent.get('/api/cart')).status).toBe(403);
  });

  test('add, change and remove; totals come from the database', async () => {
    const c = await customerWithCart(2);
    let res = await c.agent.get('/api/cart');
    expect(res.body.data.items).toHaveLength(1);
    expect(res.body.data.subtotal).toBe(price * 2);
    expect(res.body.data.total).toBe(price * 2 + 250);

    res = await c.agent.post('/api/cart/items').send({ productId, quantity: 20 });
    expect(res.status).toBe(422);
    res = await c.agent.patch(`/api/cart/items/${productId}`).send({ quantity: 3 });
    expect(res.body.data.items[0].quantity).toBe(3);
    res = await c.agent.delete(`/api/cart/items/${productId}`);
    expect(res.body.data.items).toHaveLength(0);
    expect(res.body.data.total).toBe(0);
  });
});

describe('checkout', () => {
  test('places an order, reduces stock, records payment and purchase, empties the cart', async () => {
    const c = await customerWithCart(2);
    const before = await stock();
    const res = await placeOrder(c);
    expect(res.status).toBe(201);
    const { order } = res.body.data;
    expect(order.number).toMatch(/^MICE-\d+$/);
    expect(order.status).toBe('placed');
    expect(order.paymentStatus).toBe('paid');
    expect(order.total).toBe(price * 2 + 250);
    expect(order.fraud).toBeUndefined(); // customers never see the score
    expect(order.history.map((h) => h.status)).toEqual(['placed']);
    expect(await stock()).toBe(before - 2);
    expect((await c.agent.get('/api/cart')).body.data.items).toHaveLength(0);

    const { rows } = await db.query("SELECT COUNT(*)::int AS n FROM user_interactions WHERE user_id = $1 AND interaction_type = 'purchase'", [c.user.id]);
    expect(rows[0].n).toBe(1);

    const [, taskType, input] = aiClient.runWorkflow.mock.calls[0];
    expect(taskType).toBe('fraud_check');
    expect(input.order.total).toBe(price * 2 + 250);
    expect(input.order.max_quantity).toBe(2);
    expect(input.customer.previous_orders).toBe(0);
    expect(input.thresholds).toEqual({ review: 40, alert: 70 });
  });

  test('validates the address and payment', async () => {
    const c = await customerWithCart();
    const res = await c.agent.post('/api/orders').send({ address: { ...ADDRESS, city: 'Atlantis', phone: '12' }, payment: 'card' });
    expect(res.status).toBe(422);
    const fields = res.body.error.details.map((d) => d.field);
    expect(fields).toEqual(expect.arrayContaining(['address.city', 'address.phone']));
    const noCard = await c.agent.post('/api/orders').send({ address: ADDRESS, payment: 'card' });
    expect(noCard.body.error.details.map((d) => d.field)).toEqual(['testCard']);
  });

  test('a declined test card creates no order but is recorded for fraud detection', async () => {
    const c = await customerWithCart();
    const res = await c.agent.post('/api/orders').send({ address: ADDRESS, payment: 'card', testCard: '0002' });
    expect(res.status).toBe(402);
    expect(res.body.error.code).toBe('PAYMENT_DECLINED');
    expect((await c.agent.get('/api/orders')).body.data.orders).toHaveLength(0);

    const ok = await placeOrder(c);
    expect(ok.status).toBe(201);
    expect(aiClient.runWorkflow.mock.calls[0][2].customer.failed_payments_last_hour).toBe(1);
  });

  test('cannot buy more than the stock', async () => {
    const c = await customerWithCart(5);
    await db.query('UPDATE products SET stock_quantity = 2 WHERE id = $1', [productId]);
    const res = await placeOrder(c);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('OUT_OF_STOCK');
    await db.query('UPDATE products SET stock_quantity = 50 WHERE id = $1', [productId]);
  });

  test('an empty cart cannot be checked out', async () => {
    const c = await registerAgent({ role: 'customer' });
    expect((await placeOrder(c)).status).toBe(400);
  });
});

describe('customer orders', () => {
  test('only the owner sees an order; cancelling returns stock and refunds', async () => {
    const c = await customerWithCart(1);
    const { number } = (await placeOrder(c)).body.data.order;
    const other = await registerAgent({ role: 'customer' });
    expect((await other.agent.get(`/api/orders/${number}`)).status).toBe(404);

    const before = await stock();
    const res = await c.agent.post(`/api/orders/${number}/cancel`).send({ reason: 'Found a better price' });
    expect(res.status).toBe(200);
    expect(res.body.data.order.status).toBe('cancelled');
    expect(res.body.data.order.paymentStatus).toBe('refunded');
    expect(await stock()).toBe(before + 1);
    expect((await c.agent.post(`/api/orders/${number}/cancel`).send({})).status).toBe(409);
  });
});

describe('seller orders', () => {
  test('the seller moves an order step by step; cash is paid on delivery', async () => {
    const c = await customerWithCart(1);
    const { number } = (await placeOrder(c, 'accept', 0, { payment: 'cod', testCard: undefined })).body.data.order;

    const list = await seller.agent.get('/api/seller/orders');
    expect(list.body.data.orders.some((o) => o.number === number)).toBe(true);

    expect((await seller.agent.post(`/api/seller/orders/${number}/status`).send({ status: 'shipped' })).status).toBe(409);
    for (const status of ['confirmed', 'shipped', 'delivered']) {
      const res = await seller.agent.post(`/api/seller/orders/${number}/status`).send({ status });
      expect(res.status).toBe(200);
    }
    const order = (await c.agent.get(`/api/orders/${number}`)).body.data.order;
    expect(order.status).toBe('delivered');
    expect(order.paymentStatus).toBe('paid');
    expect(order.history.map((h) => h.status)).toEqual(['placed', 'confirmed', 'shipped', 'delivered']);
    expect((await c.agent.post(`/api/orders/${number}/cancel`).send({})).status).toBe(409);
  });

  test('another seller cannot change the order', async () => {
    const c = await customerWithCart(1);
    const { number } = (await placeOrder(c)).body.data.order;
    const stranger = await registerAgent({ role: 'seller' });
    expect((await stranger.agent.post(`/api/seller/orders/${number}/status`).send({ status: 'confirmed' })).status).toBe(404);
  });
});

describe('fraud detection', () => {
  let admin;
  beforeAll(async () => { admin = await adminAgent(); });

  test('a risky order is held; the seller cannot ship it; the admin approves it', async () => {
    const c = await customerWithCart(1);
    const res = await placeOrder(c, 'review', 55);
    expect(res.body.message).toMatch(/being checked/);
    const { number, status, underReview } = res.body.data.order;
    expect(status).toBe('on_hold');
    expect(underReview).toBe(true);
    expect((await seller.agent.post(`/api/seller/orders/${number}/status`).send({ status: 'confirmed' })).body.error.code).toBe('ORDER_ON_HOLD');

    const queue = await admin.agent.get('/api/admin/fraud/cases');
    const item = queue.body.data.cases.find((x) => x.orderNumber === number);
    expect(item.score).toBe(55);
    expect(item.checks[0].detail).toMatch(/account was created/);
    expect(queue.body.data.stats.open).toBeGreaterThanOrEqual(1);

    const decided = await admin.agent.post(`/api/admin/fraud/cases/${number}/decision`).send({ decision: 'approve', note: 'Called the customer.' });
    expect(decided.status).toBe(200);
    expect(decided.body.data.case.reviewStatus).toBe('approved');
    expect(decided.body.data.case.order.status).toBe('placed');
    expect((await admin.agent.post(`/api/admin/fraud/cases/${number}/decision`).send({ decision: 'reject' })).status).toBe(409);
  });

  test('rejecting cancels, refunds and returns the stock', async () => {
    const c = await customerWithCart(2);
    const { number } = (await placeOrder(c, 'alert', 85)).body.data.order;
    const before = await stock();
    await admin.agent.post(`/api/admin/fraud/cases/${number}/decision`).send({ decision: 'reject', note: 'Stolen card.' });
    const order = (await c.agent.get(`/api/orders/${number}`)).body.data.order;
    expect(order.status).toBe('cancelled');
    expect(order.paymentStatus).toBe('refunded');
    expect(await stock()).toBe(before + 2);
  });

  test('when the AI service is down the order is held for a manual review', async () => {
    const c = await customerWithCart(1);
    aiClient.runWorkflow.mockRejectedValue(new aiClient.AiServiceUnavailableError('down'));
    const res = await c.agent.post('/api/orders').send({ address: ADDRESS, payment: 'cod' });
    expect(res.status).toBe(201);
    expect(res.body.data.order.status).toBe('on_hold');
    const item = (await admin.agent.get(`/api/admin/fraud/cases/${res.body.data.order.number}`)).body.data.case;
    expect(item.score).toBeNull();
    expect(item.level).toBe('unknown');
  });

  test('thresholds are validated and saved', async () => {
    expect((await admin.agent.put('/api/admin/fraud/settings').send({ review: 80, alert: 60 })).status).toBe(422);
    const res = await admin.agent.put('/api/admin/fraud/settings').send({ review: 35, alert: 75 });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ review: 35, alert: 75 });
    expect(Array.isArray(res.body.data.scores)).toBe(true);
    await admin.agent.put('/api/admin/fraud/settings').send({ review: 40, alert: 70 });
  });

  test('only administrators reach fraud and payments', async () => {
    expect((await seller.agent.get('/api/admin/fraud/cases')).status).toBe(403);
    const payments = await admin.agent.get('/api/admin/payments');
    expect(payments.status).toBe(200);
    expect(payments.body.data.payments.some((p) => p.status === 'failed')).toBe(true);
  });
});

describe('sales forecasting', () => {
  test('needs 12 months of sales', async () => {
    const res = await seller.agent.get('/api/seller/forecast');
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('NOT_ENOUGH_HISTORY');
  });

  test('sends 24 months of units to the agent', async () => {
    const c = await registerAgent({ role: 'customer' });
    // One delivered order in each of the last 14 months.
    for (let m = 1; m <= 14; m += 1) {
      const { rows } = await db.query(
        `INSERT INTO orders (customer_id, status, payment_method, subtotal, delivery_fee, total, recipient_name, phone, street, city, created_at)
         VALUES ($1, 'delivered', 'cod', $2::numeric, 250, $2::numeric + 250, 'A', '+92 300 0000000', 'Street 1', 'Lahore',
                 date_trunc('month', NOW()) - ($3 || ' months')::interval + INTERVAL '10 days') RETURNING id`,
        [c.user.id, price * m, m]
      );
      await db.query('INSERT INTO order_items (order_id, product_id, seller_id, product_name, unit_price, quantity, line_total) VALUES ($1, $2, $3, $4, $5::numeric, $6::int, $5::numeric * $6::int)',
        [rows[0].id, productId, seller.user.id, 'P', price, m]);
    }
    aiClient.runWorkflow.mockResolvedValue({
      status: 'COMPLETED', task_type: 'sales_forecast', primary_agent: 'sales_forecasting',
      agents_involved: ['orchestrator', 'sales_forecasting', 'result_aggregator'], duration_ms: 4, trace: [],
      output: { products: [{ id: productId, name: 'P', forecast: [3, 4], lastMonth: 1, trendPerYear: 0.1, accuracy: 90 }], summary: { expected: 7 }, message: 'ok', total: 1 },
    });
    const res = await seller.agent.get('/api/seller/forecast').query({ months: 2 });
    expect(res.status).toBe(200);
    const input = aiClient.runWorkflow.mock.calls[0][2];
    expect(input.months).toHaveLength(24);
    expect(input.horizon).toBe(2);
    const units = input.products.find((p) => p.id === productId).units;
    expect(units.at(-1)).toBeGreaterThanOrEqual(1);
    expect(res.body.data.products[0].imageUrl).toBeTruthy();
  });

  test('without the AI service it falls back to a three-month average', async () => {
    aiClient.runWorkflow.mockRejectedValue(new aiClient.AiServiceUnavailableError('down'));
    const res = await seller.agent.get('/api/seller/forecast');
    expect(res.status).toBe(200);
    expect(res.body.data.degraded).toBe(true);
    expect(res.body.data.summary.accuracy).toBeNull();
  });
});
