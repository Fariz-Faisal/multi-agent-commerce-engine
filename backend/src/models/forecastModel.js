/**
 * Data access for Sales Forecasting (Module 9): units sold per product and
 * month, read from the orders of Module 7. Cancelled orders and orders still
 * held by Fraud Detection do not count as sales.
 */
const db = require('../config/db');

const HISTORY_MONTHS = 24;

/** The last HISTORY_MONTHS complete calendar months (Pakistan time), oldest first, e.g. ['2025-01', ...]. */
async function historyMonths() {
  const { rows } = await db.query(
    `SELECT to_char(m, 'YYYY-MM') AS month
       FROM generate_series(
              date_trunc('month', NOW() AT TIME ZONE 'Asia/Karachi') - ($1 || ' months')::interval,
              date_trunc('month', NOW() AT TIME ZONE 'Asia/Karachi') - INTERVAL '1 month',
              INTERVAL '1 month') AS m`,
    [HISTORY_MONTHS]
  );
  return rows.map((r) => r.month);
}

/**
 * Units per product and month. sellerId limits it to the seller's products;
 * null (administrators) includes every product.
 */
async function monthlyUnits(sellerId, firstMonth) {
  const { rows } = await db.query(
    `SELECT oi.product_id, to_char(o.created_at AT TIME ZONE 'Asia/Karachi', 'YYYY-MM') AS month, SUM(oi.quantity)::int AS units
       FROM order_items oi JOIN orders o ON o.id = oi.order_id
      WHERE o.status NOT IN ('cancelled', 'on_hold')
        AND o.created_at >= (($2 || '-01')::timestamp AT TIME ZONE 'Asia/Karachi')
        AND o.created_at <  date_trunc('month', NOW() AT TIME ZONE 'Asia/Karachi') AT TIME ZONE 'Asia/Karachi'
        AND ($1::uuid IS NULL OR oi.seller_id = $1)
      GROUP BY 1, 2`,
    [sellerId, firstMonth]
  );
  return rows;
}

async function productsByIds(ids) {
  if (!ids.length) return [];
  const { rows } = await db.query(
    `SELECT p.id, p.name, p.brand, p.price, p.stock_quantity, p.image_url, c.slug AS category_slug
       FROM products p JOIN categories c ON c.id = p.category_id WHERE p.id = ANY($1::int[])`,
    [ids]
  );
  return rows;
}

module.exports = { HISTORY_MONTHS, historyMonths, monthlyUnits, productsByIds };
