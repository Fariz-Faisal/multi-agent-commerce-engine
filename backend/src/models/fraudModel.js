/**
 * Data access for Fraud Detection (Module 8).
 */
const db = require('../config/db');

const q = (client) => client || db;

async function getSettings(client) {
  const { rows } = await q(client).query(
    `SELECT s.review_threshold, s.alert_threshold, s.updated_at, u.full_name AS updated_by
       FROM fraud_settings s LEFT JOIN users u ON u.id = s.updated_by WHERE s.id = 1`
  );
  const r = rows[0];
  return { review: r.review_threshold, alert: r.alert_threshold, updatedAt: r.updated_at, updatedBy: r.updated_by };
}

async function saveSettings({ review, alert }, userId) {
  await db.query('UPDATE fraud_settings SET review_threshold = $1, alert_threshold = $2, updated_by = $3, updated_at = NOW() WHERE id = 1', [review, alert, userId]);
}

/**
 * Everything the Fraud Detection Agent needs about one order, as it was
 * WHEN THE ORDER WAS PLACED (so old orders can be scored fairly too).
 */
async function features(orderId, client) {
  const { rows: [o] } = await q(client).query(
    `SELECT o.id, o.order_number, o.customer_id, o.total, o.payment_method, o.city, o.street, o.created_at,
            EXTRACT(HOUR FROM o.created_at AT TIME ZONE 'Asia/Karachi')::int AS hour,
            to_char(o.created_at AT TIME ZONE 'Asia/Karachi', 'HH24:MI') AS clock,
            EXTRACT(EPOCH FROM (o.created_at - u.created_at)) / 3600 AS account_age_hours,
            (SELECT COUNT(*)::int FROM order_items i WHERE i.order_id = o.id) AS item_count,
            (SELECT i.quantity FROM order_items i WHERE i.order_id = o.id ORDER BY i.quantity DESC, i.unit_price DESC LIMIT 1) AS max_quantity,
            (SELECT i.unit_price FROM order_items i WHERE i.order_id = o.id ORDER BY i.quantity DESC, i.unit_price DESC LIMIT 1) AS max_quantity_price
       FROM orders o LEFT JOIN users u ON u.id = o.customer_id WHERE o.id = $1`,
    [orderId]
  );

  const { rows: [history] } = await q(client).query(
    `SELECT COUNT(*)::int AS n, AVG(total) AS average,
            COUNT(*) FILTER (WHERE EXTRACT(HOUR FROM created_at AT TIME ZONE 'Asia/Karachi') < 5)::int AS night,
            ARRAY(SELECT DISTINCT p.city FROM orders p WHERE p.customer_id = $1 AND p.created_at < $2 AND p.id <> $3) AS cities
       FROM orders WHERE customer_id = $1 AND created_at < $2 AND id <> $3 AND status <> 'cancelled'`,
    [o.customer_id, o.created_at, o.id]
  );

  const { rows: [failed] } = await q(client).query(
    `SELECT COUNT(*)::int AS n, EXTRACT(EPOCH FROM (MAX(created_at) - MIN(created_at))) / 60 AS minutes
       FROM payments WHERE customer_id = $1 AND status = 'failed'
        AND created_at BETWEEN $2::timestamptz - INTERVAL '1 hour' AND $2::timestamptz`,
    [o.customer_id, o.created_at]
  );

  const { rows: [address] } = await q(client).query(
    `SELECT COUNT(DISTINCT customer_id)::int AS n FROM orders
      WHERE LOWER(REGEXP_REPLACE(street, '\\s+', ' ', 'g')) = LOWER(REGEXP_REPLACE($1, '\\s+', ' ', 'g')) AND city = $2
        AND customer_id IS DISTINCT FROM $3 AND created_at BETWEEN $4::timestamptz - INTERVAL '30 days' AND $4::timestamptz`,
    [o.street, o.city, o.customer_id, o.created_at]
  );

  const { rows: [platform] } = await q(client).query(
    `SELECT COUNT(*)::int AS n, AVG(LN(total)) AS log_mean, STDDEV_POP(LN(total)) AS log_std
       FROM orders WHERE created_at BETWEEN $1::timestamptz - INTERVAL '90 days' AND $1::timestamptz AND id <> $2`,
    [o.created_at, o.id]
  );

  return {
    order_number: o.order_number,
    order: {
      total: o.total,
      item_count: o.item_count,
      max_quantity: o.max_quantity,
      max_quantity_unit_price: o.max_quantity_price,
      payment_method: o.payment_method,
      hour: o.hour,
      time: o.clock,
      city: o.city,
    },
    customer: {
      account_age_hours: Math.max(0, Number(o.account_age_hours) || 0),
      previous_orders: history.n,
      previous_average: history.average === null ? null : Number(history.average),
      previous_cities: history.cities.slice(0, 20),
      night_orders_before: history.night,
      failed_payments_last_hour: failed.n,
      failed_payments_minutes: failed.minutes === null ? null : Number(failed.minutes),
    },
    address: { other_accounts: address.n },
    platform: {
      order_count: platform.n,
      log_mean: platform.log_mean === null ? null : Number(platform.log_mean),
      log_std: platform.log_std === null ? null : Number(platform.log_std),
    },
  };
}

async function createAssessment(client, a) {
  await q(client).query(
    `INSERT INTO fraud_assessments (order_id, task_id, score, risk_level, checks, review_status, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, COALESCE($7, NOW()))
     ON CONFLICT (order_id) DO UPDATE SET task_id = EXCLUDED.task_id, score = EXCLUDED.score,
       risk_level = EXCLUDED.risk_level, checks = EXCLUDED.checks, review_status = EXCLUDED.review_status`,
    [a.orderId, a.taskId, a.score, a.level, JSON.stringify(a.checks), a.reviewStatus, a.createdAt || null]
  );
}

async function decide(client, orderId, { status, note, userId, at = null }) {
  await q(client).query(
    `UPDATE fraud_assessments SET review_status = $2, review_note = NULLIF($3, ''), reviewed_by = $4, reviewed_at = COALESCE($5, NOW())
      WHERE order_id = $1`,
    [orderId, status, note, userId, at]
  );
}

const CASE_SELECT = `
  SELECT fa.*, o.order_number, o.total, o.status AS order_status, o.created_at AS placed_at, o.city,
         o.recipient_name, o.payment_method, u.full_name AS customer_name, u.created_at AS account_created,
         r.full_name AS reviewer, COUNT(*) OVER()::int AS total_count
    FROM fraud_assessments fa
    JOIN orders o ON o.id = fa.order_id
    LEFT JOIN users u ON u.id = o.customer_id
    LEFT JOIN users r ON r.id = fa.reviewed_by`;

function toCase(r) {
  return {
    orderId: r.order_id,
    orderNumber: r.order_number,
    orderStatus: r.order_status,
    placedAt: r.placed_at,
    total: r.total,
    city: r.city,
    customer: r.customer_name || r.recipient_name,
    accountCreated: r.account_created,
    paymentMethod: r.payment_method,
    score: r.score,
    level: r.risk_level,
    checks: r.checks,
    reviewStatus: r.review_status,
    reviewNote: r.review_note,
    reviewer: r.reviewer,
    reviewedAt: r.reviewed_at,
    taskId: r.task_id,
  };
}

/** open: orders on hold waiting for a decision; history: every held or decided case. */
async function listCases({ view, page, pageSize }) {
  const where = view === 'open'
    ? "fa.review_status = 'open' AND o.status = 'on_hold'"
    : "fa.review_status <> 'not_required'";
  const order = view === 'open' ? 'fa.score DESC NULLS FIRST, o.created_at' : 'o.created_at DESC';
  const { rows } = await db.query(`${CASE_SELECT} WHERE ${where} ORDER BY ${order} LIMIT $1 OFFSET $2`, [pageSize, (page - 1) * pageSize]);
  return { total: rows[0]?.total_count || 0, cases: rows.map(toCase) };
}

async function findCase(orderNumber) {
  const { rows } = await db.query(`${CASE_SELECT} WHERE o.order_number = $1`, [orderNumber]);
  return rows[0] ? toCase(rows[0]) : null;
}

async function stats() {
  const { rows: [s] } = await db.query(
    `SELECT COUNT(*) FILTER (WHERE fa.review_status = 'open' AND o.status = 'on_hold')::int AS open,
            COALESCE(SUM(o.total) FILTER (WHERE fa.review_status = 'open' AND o.status = 'on_hold'), 0) AS value_on_hold,
            COUNT(*) FILTER (WHERE fa.reviewed_at > NOW() - INTERVAL '7 days')::int AS reviewed_week,
            COUNT(*)::int AS scored,
            COUNT(*) FILTER (WHERE fa.review_status = 'not_required')::int AS accepted,
            ROUND(AVG(fa.score), 1) AS average_score
       FROM fraud_assessments fa JOIN orders o ON o.id = fa.order_id`
  );
  return s;
}

/** Every known score, to show how many cases other thresholds would catch. */
async function scores() {
  const { rows } = await db.query('SELECT score FROM fraud_assessments WHERE score IS NOT NULL');
  return rows.map((r) => r.score);
}

module.exports = { getSettings, saveSettings, features, createAssessment, decide, listCases, findCase, stats, scores };
