-- =====================================================================
-- Migration 002: Intelligent Product Search (Module 3)
-- Minimal product structure needed for search. The full Product
-- Management module (Module 4) will extend these tables later.
-- =====================================================================

-- ---------------------------------------------------------------------
-- categories (self-referencing parent_id allows sub-categories later)
-- ---------------------------------------------------------------------
CREATE TABLE categories (
  id           SERIAL PRIMARY KEY,
  name         VARCHAR(80) NOT NULL UNIQUE,
  slug         VARCHAR(80) NOT NULL UNIQUE,
  description  TEXT,
  parent_id    INTEGER REFERENCES categories(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------
-- products
--   seller_id      : nullable now; Product Management (Module 4) will make
--                    sellers own their listings.
--   features       : lowercase tags used for feature filtering
--                    e.g. {wireless, noise cancelling, fast charging}
--   specifications : normalized, machine-comparable attributes
--                    e.g. {"ram_gb": 16, "color": "black", "battery_hours": 30}
--   search_vector  : weighted full-text vector maintained by a trigger
--                    (name/brand = A, features = B, description = C)
-- ---------------------------------------------------------------------
CREATE TABLE products (
  id              SERIAL PRIMARY KEY,
  seller_id       UUID REFERENCES users(id) ON DELETE SET NULL,
  category_id     INTEGER NOT NULL REFERENCES categories(id),
  name            VARCHAR(200) NOT NULL,
  slug            VARCHAR(220) NOT NULL UNIQUE,
  description     TEXT NOT NULL DEFAULT '',
  brand           VARCHAR(80),
  price           NUMERIC(12, 2) NOT NULL,
  currency        CHAR(3) NOT NULL DEFAULT 'PKR',
  features        TEXT[] NOT NULL DEFAULT '{}',
  specifications  JSONB NOT NULL DEFAULT '{}'::jsonb,
  stock_quantity  INTEGER NOT NULL DEFAULT 0,
  is_available    BOOLEAN NOT NULL DEFAULT TRUE,
  image_url       VARCHAR(500),
  search_vector   TSVECTOR,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT products_price_positive   CHECK (price > 0),
  CONSTRAINT products_stock_nonneg     CHECK (stock_quantity >= 0),
  CONSTRAINT products_specs_is_object  CHECK (jsonb_typeof(specifications) = 'object')
);

-- Full-text vector trigger (a trigger is used instead of a generated column
-- because array_to_string() is not IMMUTABLE in PostgreSQL).
CREATE OR REPLACE FUNCTION products_search_vector_update()
RETURNS TRIGGER AS $$
BEGIN
  NEW.search_vector :=
      setweight(to_tsvector('english', COALESCE(NEW.name, '')),  'A')
   || setweight(to_tsvector('english', COALESCE(NEW.brand, '')), 'A')
   || setweight(to_tsvector('english', array_to_string(NEW.features, ' ')), 'B')
   || setweight(to_tsvector('english', COALESCE(NEW.description, '')), 'C');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_products_search_vector
  BEFORE INSERT OR UPDATE OF name, brand, features, description ON products
  FOR EACH ROW EXECUTE FUNCTION products_search_vector_update();

CREATE TRIGGER trg_products_updated_at
  BEFORE UPDATE ON products
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX idx_products_search_vector ON products USING GIN (search_vector);
CREATE INDEX idx_products_specs         ON products USING GIN (specifications);
CREATE INDEX idx_products_features      ON products USING GIN (features);
CREATE INDEX idx_products_name_trgm     ON products USING GIN (name gin_trgm_ops);
CREATE INDEX idx_products_category_id   ON products(category_id);
CREATE INDEX idx_products_price         ON products(price);
CREATE INDEX idx_products_seller_id     ON products(seller_id);

-- ---------------------------------------------------------------------
-- search_synonyms: alternative/related search terms (rule-based)
--   term           : what a user might type   e.g. "mobile"
--   canonical_term : the normalized concept   e.g. "smartphone"
--   term_type      : category | feature | attribute | general
--   category_slug  : set when the term implies a category
-- New rows can be added at any time to extend vocabulary - no code change.
-- ---------------------------------------------------------------------
CREATE TABLE search_synonyms (
  id              SERIAL PRIMARY KEY,
  term            VARCHAR(80) NOT NULL UNIQUE,
  canonical_term  VARCHAR(80) NOT NULL,
  term_type       VARCHAR(20) NOT NULL DEFAULT 'general',
  category_slug   VARCHAR(80) REFERENCES categories(slug) ON UPDATE CASCADE ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT search_synonyms_type_check CHECK (term_type IN ('category', 'feature', 'attribute', 'general')),
  CONSTRAINT search_synonyms_lowercase  CHECK (term = LOWER(term) AND canonical_term = LOWER(canonical_term))
);

CREATE INDEX idx_search_synonyms_canonical ON search_synonyms(canonical_term);
