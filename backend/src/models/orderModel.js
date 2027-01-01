/**
 * Data access for Order Management (Module 7): cart, orders, order items,
 * status history and simulated payments.
 * Functions that take `client` run inside the caller's transaction.
 */
const db = require('../config/db');

const q = (client) => client || db;

// ------------------------------------------------------------------ cart
async function cartItems(userId, client) {
  const { rows } = await q(client).query(
    `SELECT ci.product_id, ci.quantity, p.name, p.price, p.image_url, p.stock_quantity, p.status, p.is_available,
            p.seller_id, c.slug AS category_slug
       FROM cart_items ci JOIN products p ON p.id = ci.product_id JOIN categories c ON c.id = p.category_id
      WHERE ci.user_id = $1 ORDER BY ci.added_at, ci.id`,
    [userId]
  );
  return rows.map((r) => ({
    productId: r.product_id,
    name: r.name,
    price: r.price,
    imageUrl: r.image_url,
    category: r.category_slug,
    quantity: r.quantity,
    stockQuantity: r.stock_quantity,
    sellerId: r.seller_id,
    available: r.status === 'published' && r.is_available && r.stock_quantity > 0,
  }));
}

async function addToCart(userId, productId, quantity) {
  await db.query(
    `INSERT INTO cart_items (user_id, product_id, quantity) VALUES ($1, $2, $3)
     ON CONFLICT (user_id, product_id) DO UPDATE SET quantity = LEAST(cart_items.quantity + EXCLUDED.quantity, 10)`,
    [userId, productId, quantity]
  );
}

async function setCartQuantity(userId, productId, quantity) {
  const { rowCount } = await db.query('UPDATE cart_items SET quantity = $3 WHERE user_id = $1 AND product_id = $2', [userId, productId, quantity]);
  return rowCount > 0;
}

async function removeFromCart(userId, productId) {
  await db.query('DELETE FROM cart_items WHERE user_id = $1 AND product_id = $2', [userId, productId]);
}

async function clearCart(userId, client) {
  await q(client).query('DELETE FROM cart_items WHERE user_id = $1', [userId]);
}

// ------------------------------------------------------------------ orders
/** Locks the products of an order so two checkouts cannot sell the same last unit. */
async function lockProducts(client, ids) {
  const { rows } = await client.query(
    `SELECT id, name, price, stock_quantity, status, is_available, seller_id FROM products WHERE id = ANY($1::int[]) ORDER BY id FOR UPDATE`,
    [ids]
  );
  return rows;
}

async function createOrder(client, o) {
  const { rows } = await client.query(
    `INSERT INTO orders (customer_id, status, payment_method, subtotal, delivery_fee, total,
                         recipient_name, phone, street, city, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, COALESCE($11, NOW()))
     RETURNING id, order_number, created_at`,
    [o.customerId, o.status || 'placed', o.paymentMethod, o.subtotal, o.deliveryFee, o.total,
      o.address.name, o.address.phone, o.address.street, o.address.city, o.createdAt || null]
  );
  return rows[0];
}

async function addItems(client, orderId, items) {
  for (const i of items) {
    await client.query(
      `INSERT INTO order_items (order_id, product_id, seller_id, product_name, unit_price, quantity, line_total)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [orderId, i.productId, i.sellerId, i.name, i.unitPrice, i.quantity, Math.round(i.unitPrice * i.quantity * 100) / 100]
    );
  }
}

async function changeStock(client, items, direction) {
  for (const i of items) {
    await client.query('UPDATE products SET stock_quantity = stock_quantity + $2 WHERE id = $1', [i.productId, direction * i.quantity]);
  }
}

async function addHistory(client, orderId, status, note, changedBy = null, at = null) {
  await q(client).query(
    'INSERT INTO order_status_history (order_id, status, note, changed_by, created_at) VALUES ($1, $2, $3, $4, COALESCE($5, NOW()))',
    [orderId, status, note, changedBy, at]
  );
}

async function setStatus(client, orderId, status, { cancelReason } = {}) {
  await q(client).query(
    'UPDATE orders SET status = $2, cancel_reason = COALESCE($3, cancel_reason) WHERE id = $1',
    [orderId, status, cancelReason || null]
  );
}

async function recordPurchases(client, userId, items, at = null) {
  for (const i of items) {
    await client.query(
      "INSERT INTO user_interactions (user_id, product_id, interaction_type, created_at) VALUES ($1, $2, 'purchase', COALESCE($3, NOW()))",
      [userId, i.productId, at]
    );
  }
}

// ------------------------------------------------------------------ payments
async function recordPayment(client, p) {
  const { rows } = await q(client).query(
    `INSERT INTO payments (order_id, customer_id, method, status, amount, card_last4, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, COALESCE($7, NOW())) RETURNING reference`,
    [p.orderId || null, p.customerId, p.method, p.status, p.amount, p.cardLast4 || null, p.createdAt || null]
  );
  return rows[0].reference;
}

/** Changes the payment of an order, e.g. paid -> refunded. */
async function updatePayment(client, orderId, from, to) {
  await q(client).query('UPDATE payments SET status = $3 WHERE order_id = $1 AND status = ANY($2::text[])', [orderId, from, to]);
}

async function listPayments({ page, pageSize }) {
  const { rows } = await db.query(
    `SELECT pm.reference, pm.method, pm.status, pm.amount, pm.card_last4, pm.created_at,
            o.order_number, COALESCE(o.recipient_name, u.full_name) AS customer, COUNT(*) OVER()::int AS total_count
       FROM payments pm LEFT JOIN orders o ON o.id = pm.order_id LEFT JOIN users u ON u.id = pm.customer_id
      ORDER BY pm.created_at DESC, pm.id DESC LIMIT $1 OFFSET $2`,
    [pageSize, (page - 1) * pageSize]
  );
  const { rows: [sums] } = await db.query(
    `SELECT COALESCE(SUM(amount) FILTER (WHERE status = 'paid'), 0) AS paid,
            COALESCE(SUM(amount) FILTER (WHERE status = 'pending'), 0) AS pending,
            COALESCE(SUM(amount) FILTER (WHERE status = 'refunded'), 0) AS refunded,
            COUNT(*) FILTER (WHERE status = 'failed')::int AS failed
       FROM payments`
  );
  return {
    total: rows[0]?.total_count || 0,
    summary: sums,
    payments: rows.map((r) => ({
      reference: r.reference, orderNumber: r.order_number, customer: r.customer, method: r.method,
      status: r.status, amount: r.amount, cardLast4: r.card_last4, createdAt: r.created_at,
    })),
  };
}

// ------------------------------------------------------------------ reading orders
const ORDER_SELECT = `
  SELECT o.*, u.full_name AS customer_name, u.email AS customer_email,
         (SELECT pm.status FROM payments pm WHERE pm.order_id = o.id ORDER BY pm.id DESC LIMIT 1) AS payment_status,
         fa.score AS fraud_score, fa.risk_level AS fraud_level, fa.review_status AS fraud_review,
         COUNT(*) OVER()::int AS total_count
    FROM orders o
    LEFT JOIN users u ON u.id = o.customer_id
    LEFT JOIN fraud_assessments fa ON fa.order_id = o.id`;

async function itemsFor(orderIds, client) {
  if (!orderIds.length) return {};
  const { rows } = await q(client).query(
    `SELECT oi.*, p.image_url, c.slug AS category_slug
       FROM order_items oi JOIN products p ON p.id = oi.product_id JOIN categories c ON c.id = p.category_id
      WHERE oi.order_id = ANY($1::bigint[]) ORDER BY oi.id`,
    [orderIds]
  );
  const byOrder = {};
  for (const r of rows) {
    (byOrder[r.order_id] ||= []).push({
      productId: r.product_id, name: r.product_name, imageUrl: r.image_url, category: r.category_slug,
      unitPrice: r.unit_price, quantity: r.quantity, lineTotal: r.line_total, sellerId: r.seller_id,
    });
  }
  return byOrder;
}

function toOrder(r, items = []) {
  return {
    id: r.id,
    number: r.order_number,
    status: r.status,
    placedAt: r.created_at,
    updatedAt: r.updated_at,
    paymentMethod: r.payment_method,
    paymentStatus: r.payment_status,
    subtotal: r.subtotal,
    deliveryFee: r.delivery_fee,
    total: r.total,
    cancelReason: r.cancel_reason,
    customer: { id: r.customer_id, name: r.customer_name, email: r.customer_email },
    address: { name: r.recipient_name, phone: r.phone, street: r.street, city: r.city },
    fraud: r.fraud_review ? { score: r.fraud_score, level: r.fraud_level, reviewStatus: r.fraud_review } : null,
    items,
  };
}

async function findByNumber(number, client) {
  const { rows } = await q(client).query(`${ORDER_SELECT} WHERE o.order_number = $1`, [number]);
  if (!rows.length) return null;
  const items = (await itemsFor([rows[0].id], client))[rows[0].id] || [];
  const { rows: history } = await q(client).query(
    `SELECT h.status, h.note, h.created_at, u.full_name AS changed_by
       FROM order_status_history h LEFT JOIN users u ON u.id = h.changed_by
      WHERE h.order_id = $1 ORDER BY h.created_at, h.id`,
    [rows[0].id]
  );
  return {
    ...toOrder(rows[0], items),
    history: history.map((h) => ({ status: h.status, note: h.note, at: h.created_at, by: h.changed_by })),
  };
}

/**
 * Orders of one customer (customerId), or orders containing a seller's
 * products (sellerId), or every order (neither: administrators).
 */
async function list({ customerId, sellerId, status, page, pageSize }) {
  const where = [];
  const params = [];
  if (customerId) { params.push(customerId); where.push(`o.customer_id = $${params.length}`); }
  if (sellerId) { params.push(sellerId); where.push(`EXISTS (SELECT 1 FROM order_items x WHERE x.order_id = o.id AND x.seller_id = $${params.length})`); }
  if (status) { params.push(status); where.push(`o.status = $${params.length}`); }
  params.push(pageSize, (page - 1) * pageSize);
  const { rows } = await db.query(
    `${ORDER_SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
     ORDER BY o.created_at DESC, o.id DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );
  const items = await itemsFor(rows.map((r) => r.id));
  return { total: rows[0]?.total_count || 0, orders: rows.map((r) => toOrder(r, items[r.id])) };
}

/** Counts per status for the seller's figures (sellerId null: all orders). */
async function statusCounts(sellerId) {
  const { rows } = await db.query(
    `SELECT o.status, COUNT(*)::int AS n,
            COUNT(*) FILTER (WHERE o.updated_at > NOW() - INTERVAL '7 days')::int AS recent
       FROM orders o
      WHERE $1::uuid IS NULL OR EXISTS (SELECT 1 FROM order_items x WHERE x.order_id = o.id AND x.seller_id = $1)
      GROUP BY o.status`,
    [sellerId]
  );
  return Object.fromEntries(rows.map((r) => [r.status, { total: r.n, lastWeek: r.recent }]));
}

module.exports = {
  cartItems, addToCart, setCartQuantity, removeFromCart, clearCart,
  lockProducts, createOrder, addItems, changeStock, addHistory, setStatus, recordPurchases,
  recordPayment, updatePayment, listPayments,
  findByNumber, list, statusCounts,
};
