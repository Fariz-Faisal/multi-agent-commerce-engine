# Database Design (PostgreSQL)

Multi-Agent Intelligent Commerce Engine — Phase 1 (Modules 1–6)

## 1. Overview

The database contains only the structures needed for the modules built so far.
Future modules add their own tables and reference these ones; no existing table needs
to be redesigned.

| Migration | Module | Tables |
|---|---|---|
| `001_users_roles_auth.sql` | User Management | `roles`, `users`, `password_reset_tokens` |
| `002_products_search.sql` | Intelligent Product Search | `categories`, `products`, `search_synonyms` |
| `003_agent_coordination.sql` | AI Agent Coordination | `agents`, `agent_tasks`, `agent_task_steps` |
| `004_product_management.sql` | Product Management | `product_images`, new column `products.status` |
| `005_recommendations.sql` | Smart Recommendations | `user_interactions`, `user_preferences` |
| `006_shopping_assistant.sql` | AI Shopping Assistant | `chat_conversations`, `chat_messages` |
| `007_primary_key_references.sql` | Schema correction | foreign keys refer to primary keys: `agent_tasks.primary_agent_id`, `agent_task_steps.agent_id`, `search_synonyms.category_id` |

A `schema_migrations` table is created automatically by `npm run db:migrate` to record which
migration files have been applied.

## 2. Entity-Relationship Diagram

```
 roles 1───* users 1───* password_reset_tokens
               │ 1
               │
               ├───────────* agent_tasks 1───* agent_task_steps
               │                 │ *                 │ *
               │                 └──────1 agents 1───┘
               │ 0..1
               └───────────* products *───1 categories 1───* search_synonyms
                          (seller_id, nullable                (category_id,
                           seed products)                      optional)
```

## 3. Tables

### Module 1 — User Management

**roles** — `customer`, `seller`, `admin`.

**users**
| Column | Type | Notes |
|---|---|---|
| id | UUID PK | `gen_random_uuid()` |
| full_name | VARCHAR(120) | at least 2 characters |
| email | CITEXT UNIQUE | case-insensitive: `Ali@x.com` and `ali@x.com` are the same account |
| password_hash | VARCHAR(255) | bcrypt hash; plain text is never stored |
| role_id | SMALLINT FK → roles | |
| phone | VARCHAR(20) | optional |
| account_status | VARCHAR(20) | `active` or `suspended` |
| token_version | INTEGER | incremented on password change/reset to invalidate existing JWTs |
| last_login_at | TIMESTAMPTZ | |
| created_at / updated_at | TIMESTAMPTZ | `updated_at` maintained by trigger |

**password_reset_tokens** — stores only the SHA-256 hash of a reset token, with `expires_at`
and `used_at` (single use).

### Module 3 — Intelligent Product Search

**categories** — 8 demo categories; `parent_id` allows sub-categories later.

**products**
| Column | Type | Notes |
|---|---|---|
| id | SERIAL PK | |
| seller_id | UUID FK → users, nullable | filled by Product Management (Module 4) |
| category_id | INTEGER FK → categories | |
| name, slug, description, brand | text | `slug` unique |
| price | NUMERIC(12,2) | must be > 0, PKR |
| features | TEXT[] | lowercase tags, e.g. `{wireless, noise cancelling}` |
| specifications | JSONB | normalized attributes, e.g. `{"ram_gb": 16, "color": "black"}` |
| stock_quantity, is_available | | availability information |
| image_url | VARCHAR | category illustration served by the frontend |
| search_vector | TSVECTOR | weighted full-text vector (name/brand A, features B, description C), maintained by trigger |

Indexes: GIN on `search_vector`, `specifications`, `features`; trigram GIN on `name` (typo
tolerance); B-tree on `price`, `category_id`, `seller_id`.

**Normalized specification keys** (what the Query Understanding Agent extracts into):

| Category | Keys |
|---|---|
| smartphones | `ram_gb`, `storage_gb`, `battery_mah`, `camera_mp`, `screen_inches`, `color`, `network` |
| laptops | `ram_gb`, `storage_gb`, `storage_type`, `processor`, `gpu`, `screen_inches`, `refresh_rate_hz`, `weight_kg`, `battery_hours`, `color` |
| headphones | `type`, `connectivity`, `battery_hours`, `noise_cancelling`, `color` |
| smartwatches | `battery_days`, `screen_inches`, `gps`, `color` |
| tablets | `ram_gb`, `storage_gb`, `screen_inches`, `connectivity`, `color` |
| cameras | `camera_type`, `camera_mp`, `video_resolution`, `color` |
| televisions | `screen_inches`, `resolution`, `panel`, `smart` |
| gaming | `device_type`, `storage_gb`, `platform`, `connectivity`, `resolution`, `color` |

**search_synonyms** — rule-based vocabulary for alternative and related terms
(`mobile → smartphone`, `buds → earbuds`, `bluetooth → wireless`, `anc → noise cancelling`).
`term_type` is `category`, `feature`, `attribute` or `general`. New terms are added by inserting
rows; no code change is needed.

### Module 2 — AI Agent Coordination

**agents** — registry of implemented agents. Phase 1 registers five:
`orchestrator`, `query_understanding`, `product_search`, `query_relaxation`, `result_aggregator`.

**agent_tasks** — one row per orchestrated request.
| Column | Notes |
|---|---|
| id BIGSERIAL | short readable IDs (#1024) for demonstration |
| user_id | who submitted the task |
| task_type | e.g. `product_search` |
| request_text, input, output | request and final unified result (JSONB) |
| status | `PENDING` → `RUNNING` → `COMPLETED` / `FAILED` |
| primary_agent_id (FK → agents.id), agents_involved | which agents took part |
| error_message, error_details | populated on failure |
| started_at, completed_at, duration_ms | execution timing |

Constraint: a task cannot be `COMPLETED` or `FAILED` without a `completed_at` time.

**agent_task_steps** — the execution log. Each step has an `event_type`
(`TASK_RECEIVED`, `ROUTED`, `AGENT_STARTED`, `AGENT_COMPLETED`, `AGENT_FAILED`,
`RESULT_COMBINED`, `TASK_COMPLETED`, `TASK_FAILED`), the agent (`agent_id`, FK → agents.id; empty for
system steps), its input/output and its timing.
`(task_id, step_order)` is unique, so the timeline order is guaranteed.

### Module 4 — Product Management

**products.status** — `draft`, `published` or `archived`. Only published products are visible to
customers and agents. **product_images** — uploaded pictures of a product in display order; the files
are stored in `backend/uploads/`.

### Module 5 — Smart Recommendations

**user_interactions** — products a customer viewed (and, from Module 7, purchased).
**user_preferences** — chosen categories, brands and highest price. `history_since` is the moment
the customer last cleared their history; older searches are ignored.

### Module 6 — AI Shopping Assistant

**chat_conversations** — `user_id` is NULL for guests, whose conversation is found by its random id
only. `context` holds the conversation memory (requirements, products shown).
**chat_messages** — messages with `role` `user` or `assistant`; `payload` holds the products,
comparison and quick replies, and `task_id` the agent task that produced the answer.

### Module 7 — Order Management

**cart_items** — one row per customer and product (quantity 1–10).
**orders** — `order_number` (MICE-10001 …), `status` `on_hold | placed | confirmed | shipped | delivered | cancelled`,
`payment_method` `card | cod`, amounts copied at checkout (`total = subtotal + delivery_fee`) and the delivery address.
**order_items** — product, seller at the time of the order, name and unit price copied, quantity, line total.
**order_status_history** — every status change with a note and who made it (NULL = the system).
**payments** — simulated payments: `paid | pending | failed | refunded | not_charged`. A declined test card is a
`failed` row without an order, which Fraud Detection counts. Checkout also writes `purchase` rows to `user_interactions`.

### Module 8 — Fraud Detection

**fraud_settings** — one row (`id = 1`) with `review_threshold` and `alert_threshold`.
**fraud_assessments** — one per order: `score` 0–100 (NULL if the AI service was down), `risk_level`,
`checks` (JSON: key, label, points, detail), `review_status` `not_required | open | approved | rejected`,
`reviewed_by`, `review_note`, `reviewed_at`, and `task_id` of the agent task.

### Module 9 — Sales Forecasting

No table of its own: it reads units per month from `order_items` and `orders`.

**Foreign keys.** Every foreign key refers to the primary key `id` of its table. Migration 007
replaced three columns that referred to natural keys (`agents.agent_key`, `categories.slug`);
queries join on `id` and read the key or slug from the joined table.

## 4. Future integration

| Future module | How it connects |
|---|---|
| 10–12. Analytics, Inventory, Pricing | read `orders` and `order_items`; each new agent registered in `agents` and logged through `agent_tasks` |

## 5. Setup

### Install PostgreSQL
- **Windows:** install PostgreSQL 16 from the EnterpriseDB installer (postgresql.org/download/windows). Keep the default port 5432 and remember the `postgres` password. Add `C:\Program Files\PostgreSQL\16\bin` to your PATH so `psql` works in a terminal.
- **macOS:** `brew install postgresql@16 && brew services start postgresql@16`

### Create the database user and database

Open a terminal and connect as the administrator:

```bash
# Windows (enter the password you chose during installation)
psql -U postgres
# macOS (Homebrew uses your macOS username as the superuser)
psql postgres
```

Then run (choose your own password):

```sql
CREATE ROLE mice_user LOGIN PASSWORD 'your_password';
CREATE DATABASE mice_db OWNER mice_user;
\q
```

`mice_user` is a normal (non-superuser) account. That is enough: the `citext` and `pg_trgm`
extensions are "trusted" in PostgreSQL 13+, so the database owner can enable them.

### Configure and load

```bash
cd backend
cp .env.example .env            # Windows (cmd): copy .env.example .env
# edit .env -> DATABASE_URL=postgresql://mice_user:your_password@localhost:5432/mice_db
npm install
npm run db:setup                # applies migrations, then seeds
```

Expected output:

```
Applying 001_users_roles_auth.sql ... done
Applying 002_products_search.sql ... done
Applying 003_agent_coordination.sql ... done
3 migration(s) applied.
Seeded 01_reference_data.sql
Seeded 02_search_synonyms.sql
Seeded 120 products
```

Other commands:
- `npm run db:migrate` — apply only new migrations
- `npm run db:seed` — reload seed data (safe to re-run)
- `npm run db:reset` — development only: drop everything, then migrate and seed

### Verify

```bash
psql -U mice_user -d mice_db -c "SELECT c.name, COUNT(*) FROM products p JOIN categories c ON c.id = p.category_id GROUP BY c.name;"
```

Each of the 8 categories should show 15 products.

> Demo catalog note: product names use real brands, but prices and stock levels are
> illustrative sample values created for demonstrating search, not live market data.
