/**
 * Data access for Product Management (Module 4): the seller side of products.
 * The customer side (search, facets, public detail) is in productModel.js.
 */
const db = require('../config/db');

const IMAGE_BASE = '/api/uploads/products';
const imageUrl = (fileName) => `${IMAGE_BASE}/${fileName}`;

function toListing(row) {
  if (!row) return null;
  return {
    id: row.id,
    sellerId: row.seller_id,
    sellerName: row.seller_name ?? null,
    name: row.name,
    slug: row.slug,
    description: row.description,
    brand: row.brand,
    category: { slug: row.category_slug, name: row.category_name },
    price: row.price,
    currency: row.currency,
    features: row.features,
    specifications: row.specifications,
    stockQuantity: row.stock_quantity,
    isAvailable: row.is_available,
    imageUrl: row.image_url,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const SELECT = `
  SELECT p.*, c.slug AS category_slug, c.name AS category_name, u.full_name AS seller_name
    FROM products p
    JOIN categories c ON c.id = p.category_id
    LEFT JOIN users u ON u.id = p.seller_id`;

async function findById(id, client = db) {
  const { rows } = await client.query(`${SELECT} WHERE p.id = $1 AND p.status <> 'archived'`, [id]);
  return toListing(rows[0]);
}

async function list({ sellerId, status, search, limit, offset }) {
  const params = [];
  const conditions = ["p.status <> 'archived'"];
  const add = (value) => {
    params.push(value);
    return `$${params.length}`;
  };
  if (sellerId) conditions.push(`p.seller_id = ${add(sellerId)}`);
  const ownerWhere = `WHERE ${conditions.join(' AND ')}`;
  const { rows: countRows } = await db.query(
    `SELECT COUNT(*) FILTER (WHERE p.status = 'published')::int AS published,
            COUNT(*) FILTER (WHERE p.status = 'draft')::int AS draft,
            COUNT(*) FILTER (WHERE p.status = 'published' AND NOT p.is_available)::int AS unavailable
       FROM products p ${ownerWhere}`,
    params
  );

  if (status) conditions.push(`p.status = ${add(status)}`);
  if (search) {
    const q = add(`%${search.replace(/[\\%_]/g, '\\$&')}%`);
    conditions.push(`(p.name ILIKE ${q} OR p.brand ILIKE ${q})`);
  }
  const where = `WHERE ${conditions.join(' AND ')}`;
  const { rows: totalRows } = await db.query(`SELECT COUNT(*)::int AS total FROM products p ${where}`, params);
  const { rows } = await db.query(
    `${SELECT} ${where} ORDER BY p.updated_at DESC, p.id DESC LIMIT ${add(limit)} OFFSET ${add(offset)}`,
    params
  );
  return { total: totalRows[0].total, counts: countRows[0], products: rows.map(toListing) };
}

async function create(sellerId, data) {
  const { rows } = await db.query(
    `INSERT INTO products (seller_id, category_id, name, slug, description, brand, price, features,
                           specifications, stock_quantity, is_available, image_url, status)
     SELECT $1, c.id, $3, $4, $5, $6, $7, $8, $9, $10, $11, '/images/categories/' || c.slug || '.svg', 'draft'
       FROM categories c WHERE c.slug = $2
     RETURNING id`,
    [sellerId, data.category, data.name, data.slug, data.description, data.brand, data.price, data.features,
      JSON.stringify(data.specifications), data.stockQuantity, data.isAvailable]
  );
  return findById(rows[0].id);
}

async function update(id, data) {
  await db.withTransaction(async (client) => {
    await client.query(
      `UPDATE products p
          SET category_id = c.id, name = $3, description = $4, brand = $5, price = $6, features = $7,
              specifications = $8, stock_quantity = $9, is_available = $10
         FROM categories c WHERE p.id = $1 AND c.slug = $2`,
      [id, data.category, data.name, data.description, data.brand, data.price, data.features,
        JSON.stringify(data.specifications), data.stockQuantity, data.isAvailable]
    );
    await syncMainImage(id, client);
  });
  return findById(id);
}

async function updateInventory(id, { price, stockQuantity, isAvailable }) {
  await db.query('UPDATE products SET price = $2, stock_quantity = $3, is_available = $4 WHERE id = $1', [
    id, price, stockQuantity, isAvailable,
  ]);
  return findById(id);
}

async function setStatus(id, status) {
  await db.query('UPDATE products SET status = $2 WHERE id = $1', [id, status]);
  return findById(id);
}

// ---------------------------------------------------------------- images
async function images(productId, client = db) {
  const { rows } = await client.query(
    'SELECT id, file_name FROM product_images WHERE product_id = $1 ORDER BY position, id',
    [productId]
  );
  return rows.map((r) => ({ id: r.id, url: imageUrl(r.file_name), fileName: r.file_name }));
}

/** Keep products.image_url equal to the first uploaded image (or the category illustration). */
async function syncMainImage(productId, client) {
  await client.query(
    `UPDATE products p
        SET image_url = COALESCE(
              (SELECT $2 || '/' || i.file_name FROM product_images i
                WHERE i.product_id = p.id ORDER BY i.position, i.id LIMIT 1),
              '/images/categories/' || c.slug || '.svg')
       FROM categories c WHERE c.id = p.category_id AND p.id = $1`,
    [productId, IMAGE_BASE]
  );
}

/** Adds an image unless the product already has `max`. Returns false when full. */
async function addImage(productId, fileName, max) {
  return db.withTransaction(async (client) => {
    // Lock the product so two uploads at once cannot exceed the limit.
    await client.query('SELECT 1 FROM products WHERE id = $1 FOR UPDATE', [productId]);
    const { rows } = await client.query(
      'SELECT COUNT(*)::int AS n, COALESCE(MAX(position), -1) + 1 AS next FROM product_images WHERE product_id = $1',
      [productId]
    );
    if (rows[0].n >= max) return false;
    await client.query('INSERT INTO product_images (product_id, file_name, position) VALUES ($1, $2, $3)', [
      productId, fileName, rows[0].next,
    ]);
    await syncMainImage(productId, client);
    return true;
  });
}

/** Returns the deleted file name, or null when the image is not part of this product. */
async function removeImage(productId, imageId) {
  return db.withTransaction(async (client) => {
    const { rows } = await client.query(
      'DELETE FROM product_images WHERE id = $1 AND product_id = $2 RETURNING file_name',
      [imageId, productId]
    );
    if (!rows.length) return null;
    await syncMainImage(productId, client);
    return rows[0].file_name;
  });
}

async function makeMainImage(productId, imageId) {
  return db.withTransaction(async (client) => {
    const { rowCount } = await client.query(
      `UPDATE product_images SET position =
         (SELECT MIN(position) - 1 FROM product_images WHERE product_id = $2)
        WHERE id = $1 AND product_id = $2`,
      [imageId, productId]
    );
    if (rowCount) await syncMainImage(productId, client);
    return rowCount > 0;
  });
}

// ---------------------------------------------------------------- categories (administrators)
async function createCategory({ name, slug, description }) {
  const { rows } = await db.query(
    'INSERT INTO categories (name, slug, description) VALUES ($1, $2, $3) RETURNING id, name, slug, description',
    [name, slug, description || null]
  );
  return rows[0];
}

async function updateCategory(id, { name, description }) {
  const { rows } = await db.query(
    'UPDATE categories SET name = $2, description = $3 WHERE id = $1 RETURNING id, name, slug, description',
    [id, name, description || null]
  );
  return rows[0] || null;
}

async function deleteCategory(id) {
  const { rowCount } = await db.query('DELETE FROM categories WHERE id = $1', [id]);
  return rowCount > 0;
}

module.exports = {
  findById, list, create, update, updateInventory, setStatus,
  images, addImage, removeImage, makeMainImage,
  createCategory, updateCategory, deleteCategory,
};
