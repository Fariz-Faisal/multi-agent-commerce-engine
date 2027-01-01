-- =====================================================================
-- Migration 008: Order Management (Module 7), Fraud Detection (Module 8)
-- Sales Forecasting (Module 9) needs no table of its own: it reads the
-- order_items written here.
-- Every foreign key refers to the primary key of its table.
-- =====================================================================

-- ---------------------------------------------------------------------
-- cart_items: the customer's cart, kept on the server so it survives a
-- reload and can be checked against stock at checkout.
-- ---------------------------------------------------------------------
CREATE TABLE cart_items (
  id          BIGSERIAL PRIMARY KEY,
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id  INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  quantity    INTEGER NOT NULL,
  added_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT cart_items_one_row_per_product UNIQUE (user_id, product_id),
  CONSTRAINT cart_items_quantity_range CHECK (quantity BETWEEN 1 AND 10)
);

-- ---------------------------------------------------------------------
-- orders
--   status lifecycle:
--     on_hold   : held by Fraud Detection until an administrator decides
--     placed -> confirmed -> shipped -> delivered
--     cancelled : by the customer (before shipping) or a rejected fraud case
--   Prices are copied at checkout, so later price changes do not alter
--   an order. The delivery address is copied for the same reason.
-- ---------------------------------------------------------------------
CREATE SEQUENCE order_number_seq START 10001;

CREATE TABLE orders (
  id              BIGSERIAL PRIMARY KEY,
  order_number    VARCHAR(20) NOT NULL UNIQUE DEFAULT ('MICE-' || nextval('order_number_seq')),
  customer_id     UUID REFERENCES users(id) ON DELETE SET NULL,
  status          VARCHAR(20) NOT NULL DEFAULT 'placed',
  payment_method  VARCHAR(10) NOT NULL,
  subtotal        NUMERIC(12, 2) NOT NULL,
  delivery_fee    NUMERIC(12, 2) NOT NULL DEFAULT 0,
  total           NUMERIC(12, 2) NOT NULL,
  recipient_name  VARCHAR(120) NOT NULL,
  phone           VARCHAR(20) NOT NULL,
  street          VARCHAR(200) NOT NULL,
  city            VARCHAR(60) NOT NULL,
  cancel_reason   VARCHAR(200),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT orders_status_check
    CHECK (status IN ('on_hold', 'placed', 'confirmed', 'shipped', 'delivered', 'cancelled')),
  CONSTRAINT orders_payment_method_check CHECK (payment_method IN ('card', 'cod')),
  CONSTRAINT orders_amounts_valid CHECK (subtotal >= 0 AND delivery_fee >= 0 AND total = subtotal + delivery_fee)
);

CREATE INDEX idx_orders_customer_created ON orders(customer_id, created_at DESC);
CREATE INDEX idx_orders_status_created   ON orders(status, created_at DESC);
CREATE INDEX idx_orders_created          ON orders(created_at);

CREATE TRIGGER trg_orders_updated_at
  BEFORE UPDATE ON orders
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------
-- order_items: one row per product in an order.
--   seller_id : the product's seller when the order was placed, so each
--               seller sees the orders for their own products.
-- ---------------------------------------------------------------------
CREATE TABLE order_items (
  id            BIGSERIAL PRIMARY KEY,
  order_id      BIGINT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id    INTEGER NOT NULL REFERENCES products(id),
  seller_id     UUID REFERENCES users(id) ON DELETE SET NULL,
  product_name  VARCHAR(200) NOT NULL,
  unit_price    NUMERIC(12, 2) NOT NULL,
  quantity      INTEGER NOT NULL,
  line_total    NUMERIC(12, 2) NOT NULL,
  CONSTRAINT order_items_quantity_positive CHECK (quantity > 0),
  CONSTRAINT order_items_line_total_valid CHECK (line_total = unit_price * quantity),
  CONSTRAINT order_items_one_row_per_product UNIQUE (order_id, product_id)
);

CREATE INDEX idx_order_items_product ON order_items(product_id);
CREATE INDEX idx_order_items_seller  ON order_items(seller_id);

-- ---------------------------------------------------------------------
-- order_status_history: every status change, shown as the order timeline.
--   changed_by : NULL when the system made the change (e.g. fraud hold)
-- ---------------------------------------------------------------------
CREATE TABLE order_status_history (
  id          BIGSERIAL PRIMARY KEY,
  order_id    BIGINT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  status      VARCHAR(20) NOT NULL,
  note        VARCHAR(300),
  changed_by  UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_order_status_history_order ON order_status_history(order_id, created_at);

-- ---------------------------------------------------------------------
-- payments: simulated payments. No bank or payment service is connected.
--   A declined test card is stored as a 'failed' attempt without an order;
--   Fraud Detection counts such attempts.
--   status: paid | pending (cash on delivery) | failed | refunded | not_charged
-- ---------------------------------------------------------------------
CREATE SEQUENCE payment_reference_seq START 50001;

CREATE TABLE payments (
  id           BIGSERIAL PRIMARY KEY,
  reference    VARCHAR(20) NOT NULL UNIQUE DEFAULT ('PAY-' || nextval('payment_reference_seq')),
  order_id     BIGINT REFERENCES orders(id) ON DELETE CASCADE,
  customer_id  UUID REFERENCES users(id) ON DELETE SET NULL,
  method       VARCHAR(10) NOT NULL,
  status       VARCHAR(20) NOT NULL,
  amount       NUMERIC(12, 2) NOT NULL,
  card_last4   CHAR(4),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT payments_method_check CHECK (method IN ('card', 'cod')),
  CONSTRAINT payments_status_check CHECK (status IN ('paid', 'pending', 'failed', 'refunded', 'not_charged')),
  CONSTRAINT payments_failed_has_no_order CHECK (status <> 'failed' OR order_id IS NULL),
  CONSTRAINT payments_amount_positive CHECK (amount > 0)
);

CREATE INDEX idx_payments_order            ON payments(order_id);
CREATE INDEX idx_payments_customer_created ON payments(customer_id, created_at DESC);

CREATE TRIGGER trg_payments_updated_at
  BEFORE UPDATE ON payments
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------
-- fraud_settings: one row with the two thresholds administrators can set.
--   score >= review_threshold : the order is held for a decision
--   score >= alert_threshold  : it is also shown as an alert
-- ---------------------------------------------------------------------
CREATE TABLE fraud_settings (
  id                SMALLINT PRIMARY KEY DEFAULT 1,
  review_threshold  SMALLINT NOT NULL DEFAULT 40,
  alert_threshold   SMALLINT NOT NULL DEFAULT 70,
  updated_by        UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT fraud_settings_single_row CHECK (id = 1),
  CONSTRAINT fraud_settings_order CHECK (review_threshold BETWEEN 1 AND 99
                                         AND alert_threshold BETWEEN 2 AND 100
                                         AND review_threshold < alert_threshold)
);

INSERT INTO fraud_settings (id) VALUES (1);

-- ---------------------------------------------------------------------
-- fraud_assessments: the Fraud Detection Agent's result for one order.
--   score        : 0-100, NULL when the AI service was down (manual review)
--   checks       : [{ key, label, points, detail }] - the reasons
--   review_status: not_required | open | approved | rejected
-- ---------------------------------------------------------------------
CREATE TABLE fraud_assessments (
  id             BIGSERIAL PRIMARY KEY,
  order_id       BIGINT NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
  task_id        BIGINT REFERENCES agent_tasks(id) ON DELETE SET NULL,
  score          SMALLINT,
  risk_level     VARCHAR(10) NOT NULL,
  checks         JSONB NOT NULL DEFAULT '[]'::jsonb,
  review_status  VARCHAR(15) NOT NULL,
  reviewed_by    UUID REFERENCES users(id) ON DELETE SET NULL,
  review_note    VARCHAR(500),
  reviewed_at    TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT fraud_assessments_score_range CHECK (score IS NULL OR score BETWEEN 0 AND 100),
  CONSTRAINT fraud_assessments_level_check CHECK (risk_level IN ('low', 'medium', 'high', 'unknown')),
  CONSTRAINT fraud_assessments_review_check
    CHECK (review_status IN ('not_required', 'open', 'approved', 'rejected')),
  CONSTRAINT fraud_assessments_decision_has_reviewer
    CHECK (review_status NOT IN ('approved', 'rejected') OR reviewed_at IS NOT NULL)
);

CREATE INDEX idx_fraud_assessments_review ON fraud_assessments(review_status, created_at DESC);
