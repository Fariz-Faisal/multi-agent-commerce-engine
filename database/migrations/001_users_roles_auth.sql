-- =====================================================================
-- Migration 001: User Management (Module 1)
-- Roles, users, password reset tokens.
-- =====================================================================

-- Extensions (citext and pg_trgm are "trusted" extensions in PostgreSQL 13+,
-- so the database owner can create them without superuser rights).
CREATE EXTENSION IF NOT EXISTS citext;   -- case-insensitive email column
CREATE EXTENSION IF NOT EXISTS pg_trgm;  -- trigram similarity for fuzzy product search
-- gen_random_uuid() is built into PostgreSQL 13+.

-- ---------------------------------------------------------------------
-- Shared trigger function: keeps updated_at current on every UPDATE.
-- Reused by every table that has an updated_at column.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ---------------------------------------------------------------------
-- roles: customer, seller, admin (proposal Section 11, User Management)
-- ---------------------------------------------------------------------
CREATE TABLE roles (
  id           SMALLSERIAL PRIMARY KEY,
  name         VARCHAR(30) NOT NULL UNIQUE,
  description  TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT roles_name_lowercase CHECK (name = LOWER(name))
);

-- ---------------------------------------------------------------------
-- users
--   password_hash : bcrypt hash only - plain-text passwords are never stored.
--   token_version : incremented on password change/reset; JWTs carry this
--                   value, so older tokens stop working immediately.
-- ---------------------------------------------------------------------
CREATE TABLE users (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name       VARCHAR(120) NOT NULL,
  email           CITEXT NOT NULL UNIQUE,
  password_hash   VARCHAR(255) NOT NULL,
  role_id         SMALLINT NOT NULL REFERENCES roles(id),
  phone           VARCHAR(20),
  account_status  VARCHAR(20) NOT NULL DEFAULT 'active',
  token_version   INTEGER NOT NULL DEFAULT 0,
  last_login_at   TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT users_account_status_check CHECK (account_status IN ('active', 'suspended')),
  CONSTRAINT users_full_name_not_blank  CHECK (LENGTH(TRIM(full_name)) >= 2)
);

CREATE INDEX idx_users_role_id ON users(role_id);

CREATE TRIGGER trg_users_updated_at
  BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------
-- password_reset_tokens
--   Only a SHA-256 hash of the token is stored; the raw token exists only
--   in the reset link. Tokens are single-use (used_at) and expire.
-- ---------------------------------------------------------------------
CREATE TABLE password_reset_tokens (
  id          BIGSERIAL PRIMARY KEY,
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  CHAR(64) NOT NULL UNIQUE,
  expires_at  TIMESTAMPTZ NOT NULL,
  used_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_password_reset_tokens_user_id ON password_reset_tokens(user_id);
