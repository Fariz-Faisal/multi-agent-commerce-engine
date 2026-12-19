/**
 * Data access for Smart Recommendations (Module 5): viewed products and
 * saved preferences.
 */
const db = require('../config/db');

/** Record a product view. Opening the same page again within 30 minutes refreshes the earlier view. */
async function recordView(userId, productId) {
  const { rowCount } = await db.query(
    `UPDATE user_interactions SET created_at = NOW()
      WHERE user_id = $1 AND product_id = $2 AND interaction_type = 'view' AND created_at > NOW() - INTERVAL '30 minutes'`,
    [userId, productId]
  );
  if (!rowCount) {
    await db.query("INSERT INTO user_interactions (user_id, product_id, interaction_type) VALUES ($1, $2, 'view')", [userId, productId]);
  }
}

async function getPreferences(userId) {
  const { rows } = await db.query('SELECT categories, brands, max_price, history_since FROM user_preferences WHERE user_id = $1', [userId]);
  const r = rows[0];
  return { categories: r?.categories ?? [], brands: r?.brands ?? [], maxPrice: r?.max_price ?? null, historySince: r?.history_since ?? null };
}

async function savePreferences(userId, { categories, brands, maxPrice }) {
  await db.query(
    `INSERT INTO user_preferences (user_id, categories, brands, max_price) VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_id) DO UPDATE SET categories = EXCLUDED.categories, brands = EXCLUDED.brands, max_price = EXCLUDED.max_price`,
    [userId, categories, brands, maxPrice]
  );
}

/** Forget viewed products and stop using earlier searches. Purchases and saved preferences stay. */
async function clearHistory(userId) {
  await db.withTransaction(async (client) => {
    await client.query("DELETE FROM user_interactions WHERE user_id = $1 AND interaction_type = 'view'", [userId]);
    await client.query(
      `INSERT INTO user_preferences (user_id, history_since) VALUES ($1, NOW())
       ON CONFLICT (user_id) DO UPDATE SET history_since = NOW()`,
      [userId]
    );
  });
}

/** Everything the recommendation agents may use about this customer. */
async function signals(userId) {
  const preferences = await getPreferences(userId);
  const [interactions, searches] = await Promise.all([
    db.query(
      `SELECT product_id, interaction_type, EXTRACT(EPOCH FROM (NOW() - created_at)) / 86400 AS age_days
         FROM user_interactions WHERE user_id = $1 ORDER BY created_at DESC LIMIT 60`,
      [userId]
    ),
    db.query(
      `SELECT query FROM (
         SELECT input->>'query' AS query, MAX(id) AS last_id
           FROM agent_tasks
          WHERE user_id = $1 AND task_type = 'product_search' AND input->>'query' <> ''
            AND ($2::timestamptz IS NULL OR created_at > $2)
          GROUP BY 1) s
        ORDER BY last_id DESC LIMIT 10`,
      [userId, preferences.historySince]
    ),
  ]);
  return {
    interactions: interactions.rows.map((r) => ({
      product_id: r.product_id, type: r.interaction_type, age_days: Math.min(3650, Math.max(0, Number(r.age_days))),
    })),
    searches: searches.rows.map((r) => r.query),
    preferences: { categories: preferences.categories, brands: preferences.brands, max_price: preferences.maxPrice },
  };
}

async function recentlyViewed(userId, limit) {
  const { rows } = await db.query(
    `SELECT p.*, c.slug AS category_slug, c.name AS category_name
       FROM (SELECT product_id, MAX(created_at) AS viewed_at FROM user_interactions
              WHERE user_id = $1 AND interaction_type = 'view' GROUP BY product_id) v
       JOIN products p ON p.id = v.product_id AND p.status = 'published'
       JOIN categories c ON c.id = p.category_id
      ORDER BY v.viewed_at DESC LIMIT $2`,
    [userId, limit]
  );
  return rows;
}

module.exports = { recordView, getPreferences, savePreferences, clearHistory, signals, recentlyViewed };
