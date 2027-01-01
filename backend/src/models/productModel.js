/**
 * Product data needed by Intelligent Product Search:
 *   - categories and filter facets for the search UI
 *   - a PostgreSQL full-text FALLBACK search used only when the AI service
 *     is unavailable (plain database search, clearly reported as degraded)
 *   - the public product page
 * Only PUBLISHED products are visible here. Creating and editing listings
 * (Module 4) is in listingModel.js.
 */
const db = require('../config/db');

function toProduct(r) {
  return {
    id: r.id,
    name: r.name,
    slug: r.slug,
    brand: r.brand,
    description: r.description,
    category: { slug: r.category_slug, name: r.category_name },
    price: r.price,
    currency: r.currency,
    features: r.features,
    specifications: r.specifications,
    stockQuantity: r.stock_quantity,
    isAvailable: r.is_available,
    imageUrl: r.image_url,
  };
}

async function categoriesWithCounts() {
  const { rows } = await db.query(`
    SELECT c.id, c.name, c.slug, c.description,
           COUNT(p.id)::int AS product_count,
           MIN(p.price) AS min_price, MAX(p.price) AS max_price
      FROM categories c LEFT JOIN products p ON p.category_id = c.id AND p.status = 'published'
     GROUP BY c.id ORDER BY c.name`);
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    slug: r.slug,
    description: r.description,
    productCount: r.product_count,
    minPrice: r.min_price,
    maxPrice: r.max_price,
  }));
}

async function categoryExists(slug) {
  const { rowCount } = await db.query('SELECT 1 FROM categories WHERE slug = $1', [slug]);
  return rowCount > 0;
}

/** Brands, common features and price range (optionally within one category). */
async function facets(categorySlug) {
  const params = [];
  let where = "WHERE p.status = 'published'";
  if (categorySlug) {
    params.push(categorySlug);
    where += ' AND c.slug = $1';
  }
  const joins = 'FROM products p JOIN categories c ON c.id = p.category_id';
  const base = `${joins} ${where}`;
  const [brands, features, range] = await Promise.all([
    db.query(`SELECT p.brand, COUNT(*)::int AS count ${base} GROUP BY p.brand ORDER BY count DESC, p.brand`, params),
    db.query(
      `SELECT f AS feature, COUNT(*)::int AS count
         ${joins} CROSS JOIN LATERAL unnest(p.features) AS f
         ${where}
        GROUP BY f ORDER BY count DESC, f LIMIT 20`,
      params
    ),
    db.query(`SELECT MIN(p.price) AS min, MAX(p.price) AS max ${base}`, params),
  ]);
  return {
    brands: brands.rows.map((r) => ({ name: r.brand, count: r.count })),
    features: features.rows.map((r) => ({ name: r.feature, count: r.count })),
    priceRange: { min: range.rows[0].min, max: range.rows[0].max },
  };
}

/**
 * Fallback search with PostgreSQL full-text search (websearch syntax) and
 * trigram similarity. Used only when the AI service cannot be reached.
 */
async function fallbackSearch({ query, filters = {}, sort = 'relevance', limit = 24, offset = 0 }) {
  const params = [];
  const conditions = ["p.status = 'published'"];
  const add = (value) => {
    params.push(value);
    return `$${params.length}`;
  };

  let rankExpr = '0';
  if (query && query.trim()) {
    const q = add(query.trim());
    conditions.push(`(p.search_vector @@ websearch_to_tsquery('english', ${q}) OR similarity(LOWER(p.name), LOWER(${q})) >= 0.3)`);
    rankExpr = `ts_rank(p.search_vector, websearch_to_tsquery('english', ${q})) + similarity(LOWER(p.name), LOWER(${q}))`;
  }
  if (filters.category) conditions.push(`c.slug = ${add(filters.category)}`);
  if (filters.min_price !== undefined && filters.min_price !== null) conditions.push(`p.price >= ${add(filters.min_price)}`);
  if (filters.max_price !== undefined && filters.max_price !== null) conditions.push(`p.price <= ${add(filters.max_price)}`);
  if (filters.brands?.length) conditions.push(`LOWER(p.brand) = ANY(${add(filters.brands.map((b) => b.toLowerCase()))})`);
  if (filters.features?.length) conditions.push(`p.features @> ${add(filters.features)}`);
  if (filters.in_stock_only) conditions.push('p.is_available');

  const where = `WHERE ${conditions.join(' AND ')}`;
  const order = {
    price_asc: 'p.price ASC',
    price_desc: 'p.price DESC',
    name: 'p.name ASC',
    newest: 'p.created_at DESC',
  }[sort] || 'rank DESC, p.is_available DESC, p.price ASC';

  const from = `FROM products p JOIN categories c ON c.id = p.category_id ${where}`;
  const { rows: countRows } = await db.query(`SELECT COUNT(*)::int AS total ${from}`, params);
  const limitParam = add(limit);
  const offsetParam = add(offset);
  const { rows } = await db.query(
    `SELECT p.*, c.slug AS category_slug, c.name AS category_name, ${rankExpr} AS rank
       ${from} ORDER BY ${order} LIMIT ${limitParam} OFFSET ${offsetParam}`,
    params
  );

  const maxRank = Math.max(0, ...rows.map((r) => Number(r.rank)));
  return {
    total: countRows[0].total,
    results: rows.map((r) => ({
      ...toProduct(r),
      relevance: {
        score: maxRank > 0 ? Math.round((Number(r.rank) / maxRank) * 1000) / 10 : null,
        textSimilarity: null,
        requirementMatch: null,
        matched: [],
        unmatched: [],
      },
    })),
  };
}

/** One published product for its public page, or null. */
async function findPublished(id) {
  const { rows } = await db.query(
    `SELECT p.*, c.slug AS category_slug, c.name AS category_name, u.full_name AS seller_name
       FROM products p JOIN categories c ON c.id = p.category_id LEFT JOIN users u ON u.id = p.seller_id
      WHERE p.id = $1 AND p.status = 'published'`,
    [id]
  );
  return rows.length ? { ...toProduct(rows[0]), sellerName: rows[0].seller_name } : null;
}

/**
 * Basic recommendations in plain SQL, used only when the AI service cannot be
 * reached: same category at the closest price, or the most viewed products.
 */
async function fallbackRecommendations({ productId, limit }) {
  const columns = 'p.*, c.slug AS category_slug, c.name AS category_name';
  const { rows } = productId
    ? await db.query(
        `SELECT ${columns} FROM products base
           JOIN products p ON p.category_id = base.category_id AND p.id <> base.id
           JOIN categories c ON c.id = p.category_id
          WHERE base.id = $1 AND p.status = 'published' AND p.is_available
          ORDER BY ABS(p.price - base.price), p.id LIMIT $2`,
        [productId, limit]
      )
    : await db.query(
        `SELECT ${columns} FROM products p JOIN categories c ON c.id = p.category_id
           LEFT JOIN (SELECT product_id, COUNT(DISTINCT user_id) AS n FROM user_interactions GROUP BY product_id) v
             ON v.product_id = p.id
          WHERE p.status = 'published' AND p.is_available
          ORDER BY COALESCE(v.n, 0) DESC, p.id DESC LIMIT $1`,
        [limit]
      );
  return rows.map((r) => ({ ...toProduct(r), relevance: { score: null, matched: [], unmatched: [] } }));
}

/** Brands and features already in the catalogue, offered while a seller types. */
async function listingSuggestions() {
  const [brands, features] = await Promise.all([
    db.query("SELECT DISTINCT brand FROM products WHERE brand <> '' AND status = 'published' ORDER BY brand"),
    db.query("SELECT DISTINCT f AS feature FROM products p, unnest(p.features) AS f WHERE p.status = 'published' ORDER BY f"),
  ]);
  return { brands: brands.rows.map((r) => r.brand), features: features.rows.map((r) => r.feature) };
}

module.exports = { categoriesWithCounts, categoryExists, facets, fallbackSearch, findPublished, fallbackRecommendations, listingSuggestions, toProduct };
