-- =====================================================================
-- Migration 004: Product Management (Module 4)
-- Sellers own listings, prepare them as drafts and publish them after
-- validation. Only PUBLISHED products are visible to customers and agents.
-- =====================================================================

-- ---------------------------------------------------------------------
-- products.status
--   draft     : being prepared, visible only to its seller and admins
--   published : visible in search, recommendations and the assistant
--   archived  : removed by the seller. The row is kept because later
--               modules (orders, forecasting) must still reference it.
-- Existing catalogue rows become 'published'.
-- ---------------------------------------------------------------------
ALTER TABLE products
  ADD COLUMN status VARCHAR(20) NOT NULL DEFAULT 'published',
  ADD CONSTRAINT products_status_check CHECK (status IN ('draft', 'published', 'archived'));

CREATE INDEX idx_products_status ON products(status);

-- ---------------------------------------------------------------------
-- product_images: uploaded pictures. The image with the lowest position is
-- the main one; products.image_url always holds a copy of its address.
-- ---------------------------------------------------------------------
CREATE TABLE product_images (
  id          SERIAL PRIMARY KEY,
  product_id  INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  file_name   VARCHAR(120) NOT NULL UNIQUE,
  position    INTEGER NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_product_images_product ON product_images(product_id, position);
