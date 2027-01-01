/**
 * DEVELOPMENT ONLY: order history for demonstrating Modules 7, 8 and 9.
 *
 *   npm run seed:demo-orders      (after db:setup and seed:demo-users; start the AI service first)
 *
 * What it creates (running it again replaces everything it created before):
 *   - ten catalogue products are given to seller@mice.local
 *   - 40 sample customers (…@customers.mice.local, no usable password)
 *   - about 24 months of orders for those products, with a seasonal pattern
 *     and a yearly trend per product, so Sales Forecasting has real history
 *   - four orders for customer@mice.local
 *   - recent orders scored by the real Fraud Detection Agent, plus five
 *     suspicious orders (new accounts, declined cards, a shared address ...);
 *     two of them already decided by the administrator
 *
 * All names, addresses and amounts are invented sample data.
 */
const crypto = require('crypto');
const { pool } = require('../src/config/db');
const db = require('../src/config/db');
const authService = require('../src/services/authService');
const orderModel = require('../src/models/orderModel');
const fraudService = require('../src/services/fraudService');
const aiClient = require('../src/orchestration/aiClient');

const DAY = 24 * 3600 * 1000;
const NOW = Date.now();
const CUSTOMER_DOMAIN = 'customers.mice.local';

// name, units in an average month, yearly growth, stock
const PRODUCTS = [
  ['Acer Nitro V 15', 14, 0.22, 18],
  ['Oppo Reno 13 F', 31, 0.18, 40],
  ['Samsung Galaxy Tab A9+', 22, 0.1, 30],
  ['Haier 32 inch HD LED Android TV', 18, 0.04, 40],
  ['Canon EOS 2000D', 4, -0.25, 12],
  ['Fujifilm Instax Mini 12', 19, 0.3, 9],
  ['JBL Tune 520BT', 58, 0.15, 50],
  ['Logitech G502 HERO Gaming Mouse', 26, 0.08, 35],
  ['Xiaomi Redmi Watch 5 Active', 44, 0.12, 70],
  ['Audionic Airbud 625', 21, -0.2, 120],
];
/** Seasonal index per calendar month, January first (Eid and 11.11 sales lift November). */
const SEASON = [0.88, 0.86, 1.12, 0.95, 0.92, 1.05, 0.9, 1.0, 0.94, 0.98, 1.3, 1.1];

const FIRST = ['Ali', 'Sana', 'Hamza', 'Ayesha', 'Usman', 'Maria', 'Bilal', 'Fatima', 'Ahmed', 'Hira', 'Saad', 'Zara', 'Omer', 'Iqra', 'Talha', 'Mahnoor', 'Hassan', 'Noor', 'Danish', 'Amna'];
const LAST = ['Khan', 'Ahmed', 'Raza', 'Malik', 'Tariq', 'Sheikh', 'Butt', 'Qureshi', 'Javed', 'Iqbal'];
const CITIES = ['Islamabad', 'Rawalpindi', 'Lahore', 'Karachi', 'Faisalabad', 'Multan', 'Peshawar', 'Hyderabad'];
const CANCEL = ['Ordered by mistake', 'Found a better price', 'Delivery takes too long'];

// Deterministic random numbers, so every run creates the same history.
let seed = 20261219;
function random() {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pick = (list) => list[Math.floor(random() * list.length)];
const phone = () => `+92 3${Math.floor(random() * 50 + 10)} ${Math.floor(random() * 9000000 + 1000000)}`;

async function unusablePassword() {
  return authService.hashPassword(crypto.randomBytes(24).toString('hex'));
}

async function createCustomer(fullName, email, createdAt, roleId, hash) {
  const { rows } = await db.query(
    `INSERT INTO users (full_name, email, password_hash, role_id, created_at) VALUES ($1, $2, $3, $4, $5) RETURNING id, email, full_name`,
    [fullName, email, hash, roleId, new Date(createdAt)]
  );
  return { ...rows[0], role: 'customer', fullName };
}

async function cleanUp(demoCustomerId) {
  const { rows } = await db.query(`SELECT id FROM users WHERE email LIKE $1`, [`%@${CUSTOMER_DOMAIN}`]);
  const ids = [...rows.map((r) => r.id), demoCustomerId];
  await db.query('DELETE FROM orders WHERE customer_id = ANY($1::uuid[])', [ids]);
  await db.query('DELETE FROM payments WHERE customer_id = ANY($1::uuid[])', [ids]);
  await db.query("DELETE FROM user_interactions WHERE user_id = ANY($1::uuid[]) AND interaction_type = 'purchase'", [ids]);
  await db.query("DELETE FROM agent_tasks WHERE task_type = 'fraud_check' AND (user_id = ANY($1::uuid[]) OR user_id IS NULL)", [ids]);
  await db.query('DELETE FROM users WHERE id = ANY($1::uuid[]) AND email LIKE $2', [ids, `%@${CUSTOMER_DOMAIN}`]);
}

/** Status of a generated order from its age. */
function lifecycle(placed) {
  const age = (NOW - placed) / DAY;
  if (random() < 0.04 && age > 2) return ['placed', 'cancelled'];
  if (age < 1) return ['placed'];
  if (age < 3) return ['placed', 'confirmed'];
  if (age < 6) return ['placed', 'confirmed', 'shipped'];
  return ['placed', 'confirmed', 'shipped', 'delivered'];
}

const NOTES = {
  placed: 'Order placed by the customer.', confirmed: 'Confirmed by the seller.', shipped: 'Handed to the courier.',
  delivered: 'Delivered to the customer.',
};

/** Builds the rows of the generated history (not yet written). */
function planHistory(products, customers) {
  const start = new Date(new Date(NOW).getFullYear() - 2, new Date(NOW).getMonth(), 1); // 24 full months back
  const orders = [];
  for (let m = 0; ; m += 1) {
    const monthStart = new Date(start.getFullYear(), start.getMonth() + m, 1).getTime();
    if (monthStart > NOW) break;
    const monthEnd = Math.min(new Date(start.getFullYear(), start.getMonth() + m + 1, 1).getTime(), NOW - 3600 * 1000);
    const calendar = new Date(monthStart).getMonth();
    const share = (monthEnd - monthStart) / (new Date(start.getFullYear(), start.getMonth() + m + 1, 1).getTime() - monthStart);
    for (const p of products) {
      const trend = 1 + p.growth * ((m - 11.5) / 12);
      const noise = 1 + 0.08 * (random() * 2 - 1) + 0.05 * Math.sin(m * 1.9 + p.id);
      let units = Math.max(1, Math.round(p.base * trend * SEASON[calendar] * noise * share));
      while (units > 0) {
        const quantity = units > 1 && p.price < 20000 && random() < 0.2 ? 2 : 1;
        units -= quantity;
        const day = monthStart + random() * (monthEnd - monthStart);
        const placed = new Date(day).setHours(9 + Math.floor(random() * 14), Math.floor(random() * 60), Math.floor(random() * 60));
        if (placed > NOW - 3600 * 1000) continue;
        orders.push({ product: p, quantity, customer: pick(customers), placed, payment: random() < 0.6 ? 'card' : 'cod' });
      }
    }
  }
  return orders.sort((a, b) => a.placed - b.placed);
}

async function writeHistory(orders) {
  for (let i = 0; i < orders.length; i += 400) {
    const batch = orders.slice(i, i + 400).map((o, k) => {
      const subtotal = o.product.price * o.quantity;
      const steps = lifecycle(o.placed);
      return { ...o, key: i + k, subtotal, total: subtotal + 250, steps, status: steps.at(-1) };
    });
    const { rows } = await db.query(
      `INSERT INTO orders (customer_id, status, payment_method, subtotal, delivery_fee, total, recipient_name, phone, street, city, cancel_reason, created_at)
       SELECT * FROM unnest($1::uuid[], $2::text[], $3::text[], $4::numeric[], $5::numeric[], $6::numeric[], $7::text[], $8::text[], $9::text[], $10::text[], $11::text[], $12::timestamptz[])
       RETURNING id`,
      [batch.map((b) => b.customer.id), batch.map((b) => b.status), batch.map((b) => b.payment), batch.map((b) => b.subtotal),
        batch.map(() => 250), batch.map((b) => b.total), batch.map((b) => b.customer.fullName), batch.map((b) => b.customer.phone),
        batch.map((b) => b.customer.street), batch.map((b) => b.customer.city), batch.map((b) => (b.status === 'cancelled' ? pick(CANCEL) : null)),
        batch.map((b) => new Date(b.placed))]
    );
    batch.forEach((b, k) => { b.id = rows[k].id; orders[i + k].id = rows[k].id; });

    await db.query(
      `INSERT INTO order_items (order_id, product_id, seller_id, product_name, unit_price, quantity, line_total)
       SELECT * FROM unnest($1::bigint[], $2::int[], $3::uuid[], $4::text[], $5::numeric[], $6::int[], $7::numeric[])`,
      [batch.map((b) => b.id), batch.map((b) => b.product.id), batch.map((b) => b.product.sellerId), batch.map((b) => b.product.name),
        batch.map((b) => b.product.price), batch.map((b) => b.quantity), batch.map((b) => b.subtotal)]
    );

    const history = batch.flatMap((b) => b.steps.map((s, n) => ({
      id: b.id, status: s,
      note: s === 'cancelled' ? 'Cancelled by the customer.' : NOTES[s],
      at: new Date(b.placed + n * (n === 1 ? 0.2 : 1.3) * DAY),
    })));
    await db.query(
      `INSERT INTO order_status_history (order_id, status, note, created_at)
       SELECT * FROM unnest($1::bigint[], $2::text[], $3::text[], $4::timestamptz[])`,
      [history.map((h) => h.id), history.map((h) => h.status), history.map((h) => h.note), history.map((h) => h.at)]
    );

    const payStatus = (b) => (b.status === 'cancelled' ? (b.payment === 'card' ? 'refunded' : 'not_charged')
      : b.payment === 'card' || b.status === 'delivered' ? 'paid' : 'pending');
    await db.query(
      `INSERT INTO payments (order_id, customer_id, method, status, amount, card_last4, created_at)
       SELECT * FROM unnest($1::bigint[], $2::uuid[], $3::text[], $4::text[], $5::numeric[], $6::text[], $7::timestamptz[])`,
      [batch.map((b) => b.id), batch.map((b) => b.customer.id), batch.map((b) => b.payment), batch.map(payStatus),
        batch.map((b) => b.total), batch.map((b) => (b.payment === 'card' ? '4242' : null)), batch.map((b) => new Date(b.placed))]
    );

    const bought = batch.filter((b) => b.status !== 'cancelled');
    await db.query(
      `INSERT INTO user_interactions (user_id, product_id, interaction_type, created_at)
       SELECT u, p, 'purchase', t FROM unnest($1::uuid[], $2::int[], $3::timestamptz[]) AS x(u, p, t)`,
      [bought.map((b) => b.customer.id), bought.map((b) => b.product.id), bought.map((b) => new Date(b.placed))]
    );
  }
}

/** One order written the same way as a real checkout (used for the demo customer and the fraud cases). */
async function placeOrder(customer, lines, { at, payment = 'card', status = 'placed', address }) {
  return db.withTransaction(async (client) => {
    const items = lines.map(([p, quantity]) => ({ productId: p.id, sellerId: p.sellerId, name: p.name, unitPrice: p.price, quantity }));
    const subtotal = items.reduce((t, i) => t + i.unitPrice * i.quantity, 0);
    const created = await orderModel.createOrder(client, {
      customerId: customer.id, status, paymentMethod: payment, subtotal, deliveryFee: 250, total: subtotal + 250,
      address: address || { name: customer.fullName, phone: customer.phone, street: customer.street, city: customer.city }, createdAt: new Date(at),
    });
    await orderModel.addItems(client, created.id, items);
    await orderModel.recordPayment(client, {
      orderId: created.id, customerId: customer.id, method: payment, status: payment === 'card' ? 'paid' : 'pending',
      amount: subtotal + 250, cardLast4: payment === 'card' ? '4242' : null, createdAt: new Date(at),
    });
    await orderModel.addHistory(client, created.id, 'placed', 'Order placed by the customer.', customer.id, new Date(at));
    if (status !== 'cancelled') await orderModel.recordPurchases(client, customer.id, items, new Date(at));
    return { id: created.id, number: created.order_number };
  });
}

async function advanceTo(order, steps, at) {
  for (const [n, s] of steps.entries()) {
    await orderModel.setStatus(null, order.id, s, s === 'cancelled' ? { cancelReason: 'Found a better price' } : {});
    await orderModel.addHistory(null, order.id, s, s === 'cancelled' ? 'Cancelled by the customer: Found a better price.' : NOTES[s], null, new Date(at + (n + 1) * 0.8 * DAY));
  }
  if (steps.includes('delivered')) await orderModel.updatePayment(null, order.id, ['pending'], 'paid');
  if (steps.includes('cancelled')) {
    await orderModel.updatePayment(null, order.id, ['paid'], 'refunded');
    await orderModel.updatePayment(null, order.id, ['pending'], 'not_charged');
  }
}

async function failedPayments(customer, count, lastAt, minutes, amount) {
  for (let n = 0; n < count; n += 1) {
    const at = lastAt - (minutes * 60 * 1000 * (count - 1 - n)) / Math.max(1, count - 1) - 60 * 1000;
    await orderModel.recordPayment(null, { customerId: customer.id, method: 'card', status: 'failed', amount, cardLast4: '0002', createdAt: new Date(at) });
  }
}

/** Karachi clock time `hh:mm` on the day `daysAgo` days back, as a timestamp. */
function karachiTime(daysAgo, hh, mm) {
  const d = new Date(NOW - daysAgo * DAY);
  const utc = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), hh - 5, mm);
  return Math.min(utc, NOW - 20 * 60 * 1000);
}

async function main() {
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing to create demo orders when NODE_ENV=production.');

  const { rows: demo } = await db.query(
    "SELECT u.id, u.email, u.full_name, r.name AS role FROM users u JOIN roles r ON r.id = u.role_id WHERE u.email IN ('customer@mice.local', 'seller@mice.local', 'admin@mice.local')"
  );
  const who = Object.fromEntries(demo.map((u) => [u.role, { ...u, fullName: u.full_name }]));
  if (!who.customer || !who.seller || !who.admin) throw new Error('Run `npm run seed:demo-users` first.');

  let aiUp = true;
  try { await aiClient.getHealth(); } catch { aiUp = false; }
  if (!aiUp) console.warn('WARNING: the AI service is not running. Fraud checks will fall back to "manual review". Start it and run this again for real risk scores.\n');

  console.log('Removing earlier demo orders ...');
  await cleanUp(who.customer.id);

  const { rows: found } = await db.query('SELECT id, name, price FROM products WHERE name = ANY($1::text[])', [PRODUCTS.map((p) => p[0])]);
  const products = PRODUCTS.map(([name, base, growth, stock]) => {
    const row = found.find((f) => f.name === name);
    if (!row) throw new Error(`Product "${name}" is missing. Run npm run db:setup first.`);
    return { id: row.id, name, price: row.price, base, growth, stock, sellerId: who.seller.id };
  });
  for (const p of products) {
    await db.query("UPDATE products SET seller_id = $1, stock_quantity = $2, is_available = TRUE, status = 'published' WHERE id = $3", [who.seller.id, p.stock, p.id]);
  }
  console.log(`Gave ${products.length} products to seller@mice.local`);
  const byName = (name) => products.find((p) => p.name === name);

  const { rows: [{ id: roleId }] } = await db.query("SELECT id FROM roles WHERE name = 'customer'");
  const hash = await unusablePassword();
  const customers = [];
  for (let i = 0; i < 40; i += 1) {
    const first = FIRST[i % FIRST.length];
    const last = LAST[(i * 7) % LAST.length];
    const c = await createCustomer(`${first} ${last}`, `${first}.${last}.${i}@${CUSTOMER_DOMAIN}`.toLowerCase(), NOW - (760 + random() * 300) * DAY, roleId, hash);
    customers.push({ ...c, city: CITIES[i % CITIES.length], street: `House ${10 + i}, Street ${1 + (i % 12)}, Block ${String.fromCharCode(65 + (i % 6))}`, phone: phone() });
  }
  console.log(`Created ${customers.length} sample customers`);

  const plan = planHistory(products, customers);
  await writeHistory(plan);
  console.log(`Created ${plan.length} orders over ${new Set(plan.map((o) => new Date(o.placed).toISOString().slice(0, 7))).size} months`);

  // Demo customer: four orders, as on the design screens.
  const me = { ...who.customer, phone: '+92 300 1234567', street: 'House 12, Street 4, F-8/3', city: 'Islamabad' };
  const mine = [
    [[[byName('JBL Tune 520BT'), 1], [byName('Logitech G502 HERO Gaming Mouse'), 1]], 2, 'card', ['confirmed', 'shipped']],
    [[[byName('Samsung Galaxy Tab A9+'), 1]], 8, 'cod', ['confirmed', 'shipped', 'delivered']],
    [[[byName('Xiaomi Redmi Watch 5 Active'), 2], [byName('Audionic Airbud 625'), 1]], 23, 'card', ['confirmed', 'shipped', 'delivered']],
    [[[byName('Haier 32 inch HD LED Android TV'), 1]], 31, 'card', ['cancelled']],
  ];
  for (const [lines, daysAgo, payment, steps] of mine) {
    const at = NOW - daysAgo * DAY;
    const order = await placeOrder(me, lines, { at, payment, status: 'placed' });
    await fraudService.assessOrder(order, me, { at: new Date(at) });
    await advanceTo(order, steps, at);
  }
  console.log('Created 4 orders for customer@mice.local');

  // Every generated order of the last 30 days gets a real risk score.
  const recent = plan.filter((o) => o.placed > NOW - 30 * DAY && o.id);
  for (const o of recent) {
    await fraudService.assessOrder({ id: o.id }, o.customer, { at: new Date(o.placed) });
  }
  console.log(`Fraud Detection Agent scored ${recent.length} recent orders`);

  // Suspicious orders for the fraud demonstration.
  const make = async (name, city, street, accountAgeHours, at) => {
    const c = await createCustomer(name, `${name.replace(' ', '.').toLowerCase()}.case@${CUSTOMER_DOMAIN}`, at - accountAgeHours * 3600 * 1000, roleId, hash);
    return { ...c, city, street, phone: phone() };
  };
  const cases = [];

  // 1. Brand-new account, four declined cards in six minutes, three expensive phones.
  let at = NOW - 2 * 3600 * 1000;
  let c = await make('Bilal Ahmed', 'Karachi', 'Flat 4, Block 13-D, Gulshan-e-Iqbal', 2, at);
  await failedPayments(c, 4, at, 6, byName('Oppo Reno 13 F').price * 3 + 250);
  cases.push([c, await placeOrder(c, [[byName('Oppo Reno 13 F'), 3]], { at }), at]);

  // 2. One-day-old account; three other accounts used the same address this week.
  at = NOW - 20 * 3600 * 1000;
  const shared = 'House 7, Street 9, Gulgasht Colony';
  for (let k = 0; k < 3; k += 1) {
    const other = await make(['Faisal Nawaz', 'Rizwan Akhtar', 'Shahid Mehmood'][k], 'Multan', shared, 30 + k * 10, at - (k + 1) * DAY);
    const o = await placeOrder(other, [[byName('Audionic Airbud 625'), 1]], { at: at - (k + 1) * DAY, payment: 'cod' });
    await fraudService.assessOrder(o, other, { at: new Date(at - (k + 1) * DAY) });
  }
  c = await make('Imran Shah', 'Multan', shared, 26, at);
  cases.push([c, await placeOrder(c, [[byName('Acer Nitro V 15'), 2]], { at }), at]);

  // 3. Older account, but 2:44 at night, three declined cards, an expensive camera.
  at = karachiTime(1, 2, 44);
  c = await make('Adeel Iqbal', 'Quetta', 'House 21, Jinnah Town', 24 * 150, at);
  for (let k = 0; k < 3; k += 1) {
    const o = await placeOrder(c, [[byName('Audionic Airbud 625'), 1]], { at: at - (20 + k * 30) * DAY + 5 * 3600 * 1000, payment: 'cod' });
    await advanceTo(o, ['confirmed', 'shipped', 'delivered'], at - (20 + k * 30) * DAY);
  }
  await failedPayments(c, 3, at, 9, byName('Canon EOS 2000D').price + 250);
  cases.push([c, await placeOrder(c, [[byName('Canon EOS 2000D'), 1]], { at }), at]);

  // 4. Regular customer ordering to a new city after two declined cards: approved by the admin.
  at = NOW - 3 * DAY;
  c = await make('Zainab Malik', 'Islamabad', 'House 3, Street 11, G-11/2', 24 * 240, at);
  for (let k = 0; k < 3; k += 1) {
    const o = await placeOrder(c, [[byName('JBL Tune 520BT'), 1]], { at: at - (15 + k * 25) * DAY, payment: 'card' });
    await advanceTo(o, ['confirmed', 'shipped', 'delivered'], at - (15 + k * 25) * DAY);
  }
  await failedPayments(c, 2, at, 4, byName('Oppo Reno 13 F').price + 250);
  cases.push([{ ...c, city: 'Lahore', street: 'House 45, Street 2, DHA Phase 5' }, await placeOrder({ ...c, city: 'Lahore', street: 'House 45, Street 2, DHA Phase 5' }, [[byName('Oppo Reno 13 F'), 1]], { at }), at, 'approve', 'Called the customer: she is visiting family in Lahore.']);

  // 5. Three-hour-old account, five declined cards, four tablets: rejected by the admin.
  at = NOW - 4 * DAY;
  c = await make('Kamran Butt', 'Sialkot', 'Shop 12, Cantt Road', 3, at);
  await failedPayments(c, 5, at, 7, byName('Samsung Galaxy Tab A9+').price * 4 + 250);
  cases.push([c, await placeOrder(c, [[byName('Samsung Galaxy Tab A9+'), 4]], { at }), at, 'reject', 'Five declined cards and a new account. The customer did not answer the phone.']);

  for (const [customer, order, when, decision, note] of cases) {
    await db.query('UPDATE products SET stock_quantity = stock_quantity - q.quantity FROM (SELECT product_id, quantity FROM order_items WHERE order_id = $1) q WHERE products.id = q.product_id', [order.id]);
    const result = await fraudService.assessOrder(order, customer, { at: new Date(when) });
    console.log(`  ${order.number}  ${customer.full_name.padEnd(14)} score ${result.score ?? '—'}  ${result.decision}`);
    if (decision && result.held) {
      await fraudService.decide(order.number, who.admin, { decision, note });
      await db.query("UPDATE fraud_assessments SET reviewed_at = $2 WHERE order_id = $1", [order.id, new Date(when + 5 * 3600 * 1000)]);
    }
  }
  console.log('\nDone. Log in as seller@mice.local (Orders, Sales forecast) or admin@mice.local (Fraud, Payments).');
}

main()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
