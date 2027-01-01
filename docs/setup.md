# Setup and Running Guide

This guide grows with each step. Current coverage: **the complete Phase 1 system: database, backend, AI service and frontend (Steps 1–5).**

## Prerequisites

| Tool | Version | Check |
|---|---|---|
| Node.js | 20.19 or newer (22 LTS recommended) | `node -v` |
| PostgreSQL | 13 or newer (16 recommended) | `psql --version` |
| Git | any recent | `git --version` |
| Postman | desktop app | for API testing |
| Python | 3.10+ (needed from Step 3) | `python --version` |

## 1. Database

Follow **Section 5 of [database.md](database.md)** to install PostgreSQL and create `mice_user`
and `mice_db`.

Also create the **test database** (used only by `npm test`; it is wiped on every run):

```sql
-- connect as the postgres superuser first: psql -U postgres
CREATE DATABASE mice_test OWNER mice_user;
```

## 2. Backend configuration

```bash
cd backend
npm install
cp .env.example .env          # Windows Command Prompt: copy .env.example .env
```

Generate a JWT secret and paste it into `.env` as `JWT_SECRET=`:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Edit the two database lines in `.env` with your password:

```
DATABASE_URL=postgresql://mice_user:your_password@localhost:5432/mice_db
TEST_DATABASE_URL=postgresql://mice_user:your_password@localhost:5432/mice_test
```

Leave the `SMTP_*` lines empty in development (see "Password reset" below).

## 3. Load the database and demo accounts

```bash
npm run db:setup           # migrations + seed data (120 products)
npm run seed:demo-users    # one account per role, password Demo12345
npm run seed:demo-orders   # Modules 7-9: 24 months of orders and five fraud cases (start the AI service first)
```

| Email | Role |
|---|---|
| customer@mice.local | customer |
| seller@mice.local | seller |
| admin@mice.local | admin |

Create your own administrator (admins cannot register through the website):

```bash
npm run create-admin -- --name "Fariz Faisal" --email fariz@example.com --password "YourPass123"
```

## 4. Run the backend

```bash
npm run dev      # auto-restarts on code changes
# or
npm start
```

Expected output:
```
MICE backend running on http://localhost:5000 (development)
SMTP not configured: password reset links will be printed in this console.
```

Check it: open http://localhost:5000/api/health in a browser.

## 5. Run the automated tests

```bash
npm test
```

Expected: `121 passed` and `5 skipped` (the live suite, see Section 8).
The suite uses `mice_test` only. In these tests the AI service is replaced by a mock, so they
run without Python and can test every failure path precisely.

## 6. Test with Postman

1. Open Postman → **Import** → select `postman/MICE.postman_collection.json`.
2. Make sure PostgreSQL, the AI service and the backend are running, and that
   `npm run seed:demo-users` has been run (Section 8).
3. Right-click the collection → **Run collection** → **Run**.
   All automated checks should pass (65 requests, 95 checks). The request "Reset password
   with token from console" is a manual step (paste the token printed by the backend).

Postman keeps the login cookie automatically, so after "Login as admin" the following requests
run as the admin.

## 7. AI service (Python)

Requires Python 3.10 or newer.

```bash
cd ai-service
python -m venv .venv
# Windows (PowerShell):  .venv\Scripts\Activate.ps1
# Windows (cmd):         .venv\Scripts\activate.bat
# macOS / Linux:         source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env            # Windows cmd: copy .env.example .env
```

Edit `ai-service/.env`:

```
DATABASE_URL=postgresql://mice_user:your_password@localhost:5432/mice_db
AI_SERVICE_KEY=<same value as AI_SERVICE_KEY in backend/.env>
```

Generate the shared key once and paste the same value into **both** `.env` files:

```bash
python -c "import secrets; print(secrets.token_hex(32))"
```

Run it (the virtual environment must be active):

```bash
python -m app
```

Expected output:
```
INFO mice.ai: Search vocabulary and TF-IDF index ready (2539 terms).
INFO:     Uvicorn running on http://127.0.0.1:8000
```

Check: open http://127.0.0.1:8000/health. FastAPI also generates interactive API docs at
http://127.0.0.1:8000/docs. The protected endpoints need the `X-Internal-Key` header, so test
them with Postman (or let Express call them, from Step 4 onward).

Run the tests (the database must be seeded with `npm run db:setup`):

```bash
python -m pytest
```

Expected: `81 passed`.

> PowerShell blocks `Activate.ps1`? Run once:
> `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`

## 8. Running everything together

Three processes, each in its own terminal (PostgreSQL runs as a service):

| Terminal | Folder | Command | Address |
|---|---|---|---|
| 1 | `ai-service` (venv active) | `python -m app` | http://127.0.0.1:8000 |
| 2 | `backend` | `npm run dev` | http://localhost:5000 |
| 3 | `frontend` | `npm run dev` | http://localhost:5173 (open this one) |

Start the AI service first. If it is not running, searches still work through the basic
database fallback, and the Agent Monitor shows the AI service as **down**. This is useful to
demonstrate failure handling in the viva.

Quick check with the browser or curl:

```bash
curl "http://localhost:5000/api/products/search?q=mobile&limit=3"
```

### Frontend setup (first time only)

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. The development server forwards every `/api` request to the
backend on port 5000, so the browser sees one address and the login cookie works.
If your backend runs on another port, start the frontend with
`VITE_API_TARGET=http://localhost:5050 npm run dev`
(PowerShell: `$env:VITE_API_TARGET="http://localhost:5050"; npm run dev`).

Fonts are bundled with the app, so the interface looks the same without internet access.

Frontend tests:

```bash
npm test          # 25 tests (Vitest + React Testing Library)
npm run build     # production build into frontend/dist
```

### Live integration tests (Express + real AI service)

These run searches through the real Python agents. The AI service must read the **test**
database, because that is where the Jest tests write their tasks:

```bash
# Terminal 1 - start the AI service on the test database
# macOS/Linux:
cd ai-service && source .venv/bin/activate
DATABASE_URL=postgresql://mice_user:your_password@localhost:5432/mice_test python -m app
# Windows PowerShell:
#   $env:DATABASE_URL="postgresql://mice_user:your_password@localhost:5432/mice_test"; python -m app

# Terminal 2
cd backend
AI_INTEGRATION=1 npm test -- agents.live        # PowerShell: $env:AI_INTEGRATION=1; npm test -- agents.live
```

Expected: `5 passed`. Afterwards restart the AI service normally, so it uses `mice_db` again.

## 9. FYP demonstration script

Prepare: all three processes running, `npm run seed:demo-users` done.

**Module 1: User Management**
1. Open http://localhost:5173 → **Create account**. Submit the empty form to show validation, then register a customer.
2. You land on the dashboard (authenticated). Show the role badge in the header.
3. Open **Profile**: change the phone number, then change the password.
4. Log out, open http://localhost:5173/dashboard → redirected to login (protected route).
5. Log in as `customer@mice.local` and open http://localhost:5173/admin/agents → "This area is for
   administrators" (role-based access). The backend also rejects it with 403 (see Postman folder 3).
6. **Forgot password** with `customer@mice.local` → copy the link from the backend terminal → set a new password.

**Module 3: Intelligent Product Search**
1. Search `wireless headphones` with **Keyword** mode: ranked results, recognised words marked.
2. Switch to **Smart** and search `Show me gaming laptops under 200,000 with 16GB RAM`:
   the query is annotated (Laptops, up to Rs 200,000, 16GB RAM); each card shows ✓/✗ for every requirement.
3. Search `mobile`: related words (smartphone, phone, cellphone...) find smartphones.
4. Search `samsng galxy`: typo tolerance.
5. Apply filters: category Tablets, price 40,000 to 60,000, In stock only; change the sort order.
6. Search `apple laptop under 100000`: a yellow notice explains how the search was widened.
7. Search `xyzzy flurb`: no results, with suggestions.

**Module 2: AI Agent Coordination** (log in as `admin@mice.local`)
1. Open **Agent Monitor**: AI service online, 10 registered agents with their techniques.
2. **Run a task** with the default query: the workflow diagram highlights the sentence path and the
   8-step execution log appears (task received → orchestrator → routed → query understanding →
   product search → result review → results combined → task completed), each with its time.
3. Run `wireless headphones`: the diagram now takes the keyword path (Query Understanding is skipped).
4. Run `apple laptop under 100000`: the relaxation loop lights up (2×).
5. In the **Task log**, open any task: full timeline with expandable inputs and outputs.
6. Failure handling: stop the AI service (Ctrl+C in terminal 1), search as a customer → results still
   appear with a "Basic search results" notice; in the monitor the AI service shows offline and the
   task is FAILED with the reason. Restart the AI service afterwards.

**Module 4: Product Management** (log in as `seller@mice.local`)
1. **My products** → **Add a product**. Enter only a name, category and price, then **Save and publish**:
   it stays a draft and the missing details are marked.
2. Add a brand, description, two specifications, a feature and a picture, then publish. **View as customer** shows the page.
3. Back in **My products**, use **Price and stock** to change the price and availability, then unpublish it.
4. As `admin@mice.local`, open **Categories**: add, edit and delete a category. **Products** lists every seller's products.

**Module 5: Smart Recommendations** (log in as `customer@mice.local`)
1. Open a camera from the search: **Similar products** and **Goes well with it** each give a reason.
2. Open the **Dashboard**: **Recommended for you** now contains cameras.
3. **Change preferences** → Smartphones, Samsung, highest price 100,000 → the dashboard changes immediately.

**Module 6: AI Shopping Assistant** (menu **Assistant**)
1. `I need a gaming laptop` → `under 200k` → `with 16gb ram`: requirements are collected step by step.
2. `tell me about the first one`, then `how much is it?`: it remembers the product.
3. `compare iphone 16 and galaxy s25`: comparison table. `what is AMOLED?`: explains a term.
4. On a product page, choose **Ask the assistant about this product**.
5. As the admin, open the newest task in the Agent Monitor to show which agents answered.

## Password reset in development

Without SMTP, requesting a reset prints this in the backend terminal:

```
================ DEVELOPMENT EMAIL (SMTP not configured) ================
To:      customer@mice.local
Subject: Reset your Multi-Agent Intelligent Commerce Engine password
...
http://localhost:5173/reset-password?token=3f9c...(64 characters)
```

The link is only printed when `NODE_ENV=development`; it is never returned by the API.
To send real emails, fill in the `SMTP_*` values (for Gmail, create an "App password" in your
Google account security settings).

## Troubleshooting

| Problem | Fix |
|---|---|
| `Missing required environment variable JWT_SECRET` | Add a 32+ character secret to `backend/.env` |
| `password authentication failed for user "mice_user"` | Password in `DATABASE_URL` does not match the one in `CREATE ROLE` |
| `database "mice_test" does not exist` when running tests | Create it (Section 1) |
| `connect ECONNREFUSED 127.0.0.1:5432` | PostgreSQL is not running. Windows: start "postgresql-x64-16" in Services. macOS: `brew services start postgresql@16` |
| `permission denied to create extension` | You are on PostgreSQL 12 or older; upgrade, or run `CREATE EXTENSION citext; CREATE EXTENSION pg_trgm;` once as `postgres` inside `mice_db` |
| Port 5000 in use (macOS AirPlay Receiver uses it) | Set `PORT=5050` in `.env` |
| Search results say "intelligent search is temporarily unavailable" | The AI service is not running, or `AI_SERVICE_KEY` differs between `backend/.env` and `ai-service/.env` |
| AI service log shows `401` for `/workflows/run` | The two `AI_SERVICE_KEY` values do not match |
