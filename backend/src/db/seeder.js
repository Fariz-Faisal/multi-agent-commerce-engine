/**
 * Seed loader used by `npm run db:seed` and by the test setup.
 *   1. SQL seed files in database/seeds (roles, categories, agents, synonyms)
 *   2. Demo product catalog from database/seeds/products.json
 * Idempotent: everything is upserted, so it can be re-run safely.
 *
 * Demo catalog prices are illustrative sample values (PKR) created only
 * to demonstrate Intelligent Product Search.
 */
const fs = require('fs');
const path = require('path');

const SEEDS_DIR = path.resolve(__dirname, '../../../database/seeds');

function slugify(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

async function runSqlSeeds(client, log) {
  const files = fs
    .readdirSync(SEEDS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  for (const file of files) {
    await client.query(fs.readFileSync(path.join(SEEDS_DIR, file), 'utf8'));
    log(`Seeded ${file}`);
  }
}

const PRODUCT_IMAGES_DIR = path.resolve(__dirname, '../../../frontend/public/images/products');

/** Illustrated picture from frontend/public/images/products when it exists, else the category icon. */
function productImage(p) {
  const file = `${slugify(p.name)}.svg`;
  return fs.existsSync(path.join(PRODUCT_IMAGES_DIR, file)) ? `/images/products/${file}` : `/images/categories/${p.category}.svg`;
}

async function seedProducts(client, log) {
  const products = JSON.parse(fs.readFileSync(path.join(SEEDS_DIR, 'products.json'), 'utf8'));

  const { rows: categories } = await client.query('SELECT id, slug FROM categories');
  const categoryIdBySlug = Object.fromEntries(categories.map((c) => [c.slug, c.id]));

  for (const p of products) {
    const categoryId = categoryIdBySlug[p.category];
    if (!categoryId) throw new Error(`Unknown category "${p.category}" for product "${p.name}"`);

    await client.query(
      `INSERT INTO products
         (category_id, name, slug, description, brand, price, features,
          specifications, stock_quantity, is_available, image_url)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       ON CONFLICT (slug) DO UPDATE SET
         category_id    = EXCLUDED.category_id,
         name           = EXCLUDED.name,
         description    = EXCLUDED.description,
         brand          = EXCLUDED.brand,
         price          = EXCLUDED.price,
         features       = EXCLUDED.features,
         specifications = EXCLUDED.specifications,
         stock_quantity = EXCLUDED.stock_quantity,
         is_available   = EXCLUDED.is_available,
         image_url      = EXCLUDED.image_url`,
      [
        categoryId,
        p.name,
        slugify(p.name),
        p.description,
        p.brand,
        p.price,
        p.features.map((f) => f.toLowerCase()),
        JSON.stringify(p.specs),
        p.stock,
        p.stock > 0,
        productImage(p),
      ]
    );
  }
  log(`Seeded ${products.length} products`);
}

async function runSeeds(pool, { log = console.log } = {}) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await runSqlSeeds(client, log);
    await seedProducts(client, log);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { runSeeds, slugify };
