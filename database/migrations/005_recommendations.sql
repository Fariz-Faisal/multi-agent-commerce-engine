-- =====================================================================
-- Migration 005: Smart Recommendations (Module 5)
-- =====================================================================

-- ---------------------------------------------------------------------
-- user_interactions: what a logged-in customer did with a product.
--   view     : recorded when the product page is opened (repeat views
--              within 30 minutes refresh the existing row)
--   purchase : written by Order Management (Module 7) when it is built;
--              the agents already give it more weight than a view
-- Guests are not tracked.
-- ---------------------------------------------------------------------
CREATE TABLE user_interactions (
  id                BIGSERIAL PRIMARY KEY,
  user_id           UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id        INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  interaction_type  VARCHAR(20) NOT NULL DEFAULT 'view',
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT user_interactions_type_check CHECK (interaction_type IN ('view', 'purchase'))
);

CREATE INDEX idx_user_interactions_user    ON user_interactions(user_id, created_at DESC);
CREATE INDEX idx_user_interactions_product ON user_interactions(product_id, created_at DESC);

-- ---------------------------------------------------------------------
-- user_preferences: what the customer told us directly (optional).
-- history_since: searches before this moment are ignored, so "clear
-- history" also forgets them without deleting the admin task log.
-- ---------------------------------------------------------------------
CREATE TABLE user_preferences (
  user_id        UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  categories     TEXT[] NOT NULL DEFAULT '{}',
  brands         TEXT[] NOT NULL DEFAULT '{}',
  max_price      NUMERIC(12, 2),
  history_since  TIMESTAMPTZ,
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT user_preferences_price_positive CHECK (max_price IS NULL OR max_price > 0)
);

CREATE TRIGGER trg_user_preferences_updated_at
  BEFORE UPDATE ON user_preferences
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
