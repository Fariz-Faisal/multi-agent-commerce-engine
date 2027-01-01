# API Documentation

Base URL (development): `http://localhost:5000/api`

## Conventions

**Success response**
```json
{ "success": true, "message": "optional text", "data": { ... } }
```

**Error response**
```json
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "Some fields are invalid.",
  "details": [ { "field": "email", "message": "Enter a valid email address." } ] } }
```

| HTTP | `error.code` | Meaning |
|---|---|---|
| 400 | `BAD_REQUEST` | Request understood but not allowed (e.g. wrong current password, expired reset link) |
| 401 | `UNAUTHORIZED`, `INVALID_TOKEN`, `TOKEN_EXPIRED`, `INVALID_CREDENTIALS` | Not logged in, bad/expired token, or wrong email/password |
| 403 | `FORBIDDEN`, `ACCOUNT_SUSPENDED` | Logged in but the role is not allowed, or the account is suspended |
| 404 | `NOT_FOUND` | Unknown route or record |
| 409 | `EMAIL_TAKEN` | Email already registered |
| 413 | `PAYLOAD_TOO_LARGE` | Body larger than 100 KB |
| 422 | `VALIDATION_ERROR` | One or more fields are invalid (`details` lists them) |
| 429 | `TOO_MANY_REQUESTS` | Rate limit reached |
| 500 | `INTERNAL_ERROR` | Unexpected server error (details are logged, never returned) |

**Authentication.** Login and registration set an `httpOnly` cookie named `mice_token`
containing a JWT. Browsers send it automatically; JavaScript cannot read it (protects against
token theft through XSS). API clients may instead send `Authorization: Bearer <token>`.
Tokens are invalidated when the password is changed or reset, the account is suspended, or
the role is changed.

**User object** (returned by most endpoints; never contains the password hash)
```json
{
  "id": "c8c27489-3211-45da-bfa1-380241a23f08",
  "fullName": "Demo Customer",
  "email": "customer@mice.local",
  "role": "customer",
  "phone": null,
  "accountStatus": "active",
  "lastLoginAt": "2026-10-31T18:49:05.900Z",
  "createdAt": "2026-10-31T18:45:00.000Z",
  "updatedAt": "2026-10-31T18:49:05.900Z"
}
```

---

## Module 1 — User Management

### `GET /health`
Public. Reports API and database status. `200` when the database is reachable, otherwise `503`.

### `POST /auth/register`
Public. Rate limited (20 / 15 min / IP).

| Field | Rules |
|---|---|
| `fullName` | required, 2–120 characters |
| `email` | required, valid email, stored lowercase, must be unique |
| `password` | required, 8–72 characters, at least one letter and one number |
| `role` | optional, `customer` (default) or `seller`. `admin` is rejected |
| `phone` | optional, 7–20 digits, may start with `+` |

`201` → `{ user }` and sets the auth cookie. Errors: `409 EMAIL_TAKEN`, `422`.

### `POST /auth/login`
Public. Rate limited. Body: `{ "email", "password" }`.
`200` → `{ user }` and sets the auth cookie.
Errors: `401 INVALID_CREDENTIALS` (same message whether the email exists or not),
`403 ACCOUNT_SUSPENDED`.

### `POST /auth/logout`
Clears the auth cookie. `200`.

### `GET /auth/me`
Authenticated (any role). `200` → `{ user }`. Used by the frontend on page load.

### `POST /auth/forgot-password`
Public. Rate limited (5 / 15 min / IP). Body: `{ "email" }`.
Always returns `200` with the same message, whether or not the email exists.
If the account exists, a single-use reset link valid for 15 minutes is created:
- SMTP configured → link is emailed.
- Development without SMTP → link is printed in the backend console.
The token is **never** included in the API response. Requesting a new link invalidates earlier ones.

### `POST /auth/reset-password`
Public. Rate limited. Body: `{ "token": "<64 hex chars>", "newPassword" }`.
`200` on success. Every existing session for that user is logged out.
Errors: `400` invalid/expired/used token, `422` malformed token or weak password.

### `GET /users/profile`
Authenticated. `200` → `{ user }`.

### `PUT /users/profile`
Authenticated. Body: any of `{ "fullName", "phone" }` (send `"phone": ""` to clear it).
Other fields (e.g. `role`, `email`) are rejected with `422`. `200` → `{ user }`.

### `PUT /users/change-password`
Authenticated. Body: `{ "currentPassword", "newPassword" }`.
`200` → `{ user }`, issues a fresh cookie for this session and logs out all other sessions.
Errors: `400` wrong current password or same as current, `422` weak new password.

### `GET /admin/users`  *(admin)*
Query: `search` (name/email), `role`, `status` (`active`/`suspended`), `page` (default 1),
`pageSize` (default 20, max 100).
`200` → `{ users: [user], pagination: { page, pageSize, total, totalPages } }`.

### `GET /admin/users/stats`  *(admin)*
`200` → `{ usersByRole: { admin: 2, customer: 10, seller: 3 } }`.

### `PATCH /admin/users/:id/status`  *(admin)*
Body: `{ "status": "active" | "suspended" }`. Suspending logs the user out immediately.
Admins cannot change their own status (`400`). `404` unknown user, `422` invalid id/value.

### `PATCH /admin/users/:id/role`  *(admin)*
Body: `{ "role": "customer" | "seller" | "admin" }`. The user must log in again to use the new role.
Admins cannot change their own role (`400`).

---

### `GET /users/dashboard`
Authenticated. The user's account summary and their **own** last 8 searches
(query, mode, status, number of results). The internal agent trace is never included.
```json
{ "user": { ... },
  "activity": { "totalSearches": 12, "searchesThisWeek": 4, "lastLoginAt": "...", "memberSince": "..." },
  "recentSearches": [ { "taskId": 42, "query": "gaming laptop under 200000", "mode": "natural",
                        "status": "COMPLETED", "totalResults": 7, "durationMs": 31, "createdAt": "..." } ] }
```

---

## Module 3 — Intelligent Product Search

Every search runs as an **agent task** through Module 2, so it appears in the Agent Monitor.
Guests may search. A logged-in user's searches are linked to their account. Set
`SEARCH_REQUIRES_LOGIN=true` in `backend/.env` to allow only logged-in users.
Rate limit: 60 searches per minute per IP.

### `GET /products/search`  — keyword search
| Query parameter | Notes |
|---|---|
| `q` | search text (max 300 characters) |
| `category` | category slug, e.g. `laptops` (must exist) |
| `minPrice`, `maxPrice` | PKR, `minPrice` ≤ `maxPrice` |
| `brands` | comma-separated, e.g. `Sony,JBL` |
| `features` | comma-separated, e.g. `wireless,noise cancelling` (product must have all of them) |
| `inStock` | `true` to hide unavailable products |
| `sort` | `relevance` (default), `price_asc`, `price_desc`, `name`, `newest` |
| `page`, `limit` | default 1 and 24, `limit` max 60 |

At least `q` or one filter is required (`422` otherwise). Runs the workflow in **keyword** mode.

### `POST /products/search/natural`  — natural-language search
```json
{
  "query": "I need black wireless headphones under 15000 with good battery life",
  "mode": "natural",
  "filters": { "category": null, "minPrice": null, "maxPrice": null,
               "brands": [], "features": [], "inStock": false },
  "sort": "relevance",
  "page": 1,
  "limit": 24
}
```
`mode`: `natural` (default), `auto` (the Orchestrator decides) or `keyword`. Only `query` is
required, unless a filter is given. Unknown fields are rejected (`422`).

### Search response (both endpoints)
```json
{
  "success": true,
  "data": {
    "taskId": 42,
    "degraded": false,
    "query": "Show me gaming laptops under 200,000 with 16GB RAM",
    "queryType": "natural",
    "routingReason": "Detected natural-language cue 'show'.",
    "understood": {
      "interpretations": ["Category: Laptops", "Price: up to PKR 200,000", "Specification: 16GB RAM", "Features: gaming"],
      "requirements": { "category": "laptops", "max_price": 200000, "specs": [ ... ], "features": ["gaming"], ... }
    },
    "expandedTerms": [ { "term": "laptops", "canonical": "laptop", "related": ["computer", "laptop", "macbook", "notebook", "..."] } ],
    "relaxations": [],
    "message": "7 product(s) found.",
    "suggestions": [],
    "total": 7, "page": 1, "limit": 24, "totalPages": 1,
    "results": [
      {
        "id": 21, "name": "Acer Nitro V 15", "brand": "Acer", "price": 189999, "currency": "PKR",
        "category": { "slug": "laptops", "name": "Laptops" },
        "features": ["gaming", "dedicated graphics", "high refresh rate", "backlit keyboard"],
        "specifications": { "ram_gb": 16, "gpu": "NVIDIA RTX 4050", "...": "..." },
        "stockQuantity": 18, "isAvailable": true, "imageUrl": "/images/categories/laptops.svg",
        "relevance": { "score": 100.0, "textSimilarity": 0.31, "requirementMatch": 100.0,
                       "matched": ["16GB RAM", "gaming"], "unmatched": [] }
      }
    ],
    "execution": { "taskId": 42, "status": "COMPLETED", "durationMs": 31,
                   "agentsInvolved": ["orchestrator", "query_understanding", "product_search", "result_aggregator"] }
  }
}
```
* `relaxations` lists each step taken when too few products matched, e.g.
  `{ "action": "widen_price", "description": "Budget widened by 25% (up to PKR 125,000)." }`.
* `degraded: true` means the AI service was unavailable and a basic PostgreSQL full-text search
  answered instead. In that case `understood` and `expandedTerms` are empty, `relevance` holds only
  a basic score, and the task is recorded as `FAILED` with the reason.

### `GET /products/categories`
Public. `{ categories: [ { id, name, slug, description, productCount, minPrice, maxPrice } ] }`.

### `GET /products/facets?category=headphones`
Public. Values for the filter panel (optional `category`):
`{ brands: [{ name, count }], features: [{ name, count }], priceRange: { min, max } }`.

---

## Module 2 — AI Agent Coordination  *(admin only)*

Customers and sellers receive `403`, guests `401`.

### Task lifecycle

```
POST search / task ─► PENDING ─► RUNNING ─► AI service (LangGraph agents) ─► COMPLETED
     step: TASK_RECEIVED                                                  └► FAILED
                                     steps: AGENT_COMPLETED, ROUTED, AGENT_FAILED, RESULT_COMBINED
                                     final step: TASK_COMPLETED or TASK_FAILED
```

Failure cases, all recorded as `FAILED` with `errorMessage` and `errorDetails.reason`:

| `reason` | When | Search endpoints | `POST /agents/tasks` |
|---|---|---|---|
| `AI_SERVICE_UNAVAILABLE` | AI service unreachable, timed out or HTTP 5xx | fallback search (`degraded: true`) | `503` |
| `AGENT_FAILED` | an agent raised an error inside the workflow | fallback search | `201` with the FAILED task |
| `AI_SERVICE_REJECTED` | AI service returned 4xx | `422` / `502` | `422` / `502` |

Tasks still `PENDING`/`RUNNING` after a server restart are marked `FAILED` at startup.

### `GET /agents/status`
Agent registry, live AI service state, the LangGraph workflow diagram and task statistics.
```json
{
  "aiService": { "status": "ok", "database": "up", "tfidfVocabularySize": 2539 },
  "agents": [
    { "key": "query_understanding", "name": "Query Understanding Agent", "module": "Intelligent Product Search",
      "description": "...", "version": "1.0.0", "enabled": true, "online": true,
      "technique": "Rule-based natural-language parsing (regular expressions + synonym vocabulary)",
      "stats": { "executions": 40, "failures": 0, "avgDurationMs": 1 } }
  ],
  "workflows": [ { "taskType": "product_search", "name": "Intelligent Product Search", "agents": [ ... ],
                   "primaryAgent": "product_search", "mermaid": "graph TD; ..." } ],
  "taskTypes": [ { "taskType": "product_search", "label": "Intelligent Product Search", "module": "Intelligent Product Search" } ],
  "taskStats": { "total": 57, "byStatus": { "PENDING": 0, "RUNNING": 0, "COMPLETED": 54, "FAILED": 3 },
                 "avgCompletedDurationMs": 28 }
}
```
If the AI service is down: `aiService.status = "down"` with an `error`, and every agent has `online: false`.

### `POST /agents/tasks`
Submit a task directly (used by the Agent Monitor demo).
```json
{ "taskType": "product_search", "input": { "query": "cheap earbuds with anc", "limit": 5 } }
```
`input` uses the task type's own format. For `product_search`:
`query`, `mode` (`auto`/`keyword`/`natural`), `filters` (`category`, `min_price`, `max_price`, `brands`,
`features`, `in_stock_only`), `sort`, `limit`, `offset`.

`201` → `{ task }` (same shape as the detail endpoint, including `steps`).
Errors: `400` unknown task type, `422` invalid input, `503` AI service unavailable (no fallback here).

### `GET /agents/tasks`
Query: `status`, `taskType`, `search` (request text or task id), `page`, `pageSize` (max 100).
Returns tasks without their full output, plus `resultSummary: { total, message }`, and `pagination`.

### `GET /agents/tasks/:id`
```json
{
  "task": {
    "id": 1024, "taskType": "product_search", "requestText": "cheap earbuds with anc",
    "status": "COMPLETED", "primaryAgent": "product_search",
    "agentsInvolved": ["orchestrator", "query_understanding", "product_search", "result_aggregator"],
    "userId": "...", "userName": "Demo Admin", "userEmail": "admin@mice.local",
    "input": { ... }, "output": { ...full search output... },
    "errorMessage": null, "errorDetails": null,
    "createdAt": "...", "startedAt": "...", "completedAt": "...", "durationMs": 31,
    "steps": [
      { "stepOrder": 1, "agentKey": null, "agentName": null, "eventType": "TASK_RECEIVED", "status": "COMPLETED",
        "message": "Task received by the Express API from admin admin@mice.local; sending to the agent orchestrator.",
        "input": { ... }, "output": null, "startedAt": "...", "completedAt": "...", "durationMs": 0 },
      { "stepOrder": 2, "agentKey": "orchestrator", "agentName": "Orchestrator", "eventType": "AGENT_COMPLETED",
        "message": "Task validated; query classified as natural.", "durationMs": 0 },
      { "stepOrder": 3, "agentKey": "orchestrator", "eventType": "ROUTED",
        "message": "NATURAL query -> routed to query_understanding. Detected natural-language cue 'cheap'." },
      { "stepOrder": 4, "agentKey": "query_understanding", "eventType": "AGENT_COMPLETED",
        "message": "Extracted 4 requirement(s) from the query." },
      { "stepOrder": 5, "agentKey": "product_search", "eventType": "AGENT_COMPLETED",
        "message": "Retrieved and ranked 15 product(s)." },
      { "stepOrder": 6, "agentKey": "orchestrator", "eventType": "ROUTED",
        "message": "Result review: 15 result(s) found; enough to finish. -> routed to result_aggregator." },
      { "stepOrder": 7, "agentKey": "result_aggregator", "eventType": "RESULT_COMBINED",
        "message": "Combined all agent outputs into one response: 15 product(s) found." },
      { "stepOrder": 8, "agentKey": null, "eventType": "TASK_COMPLETED",
        "message": "Task completed in 31 ms by 4 agent(s): 15 product(s) found." }
    ]
  }
}
```
`404` unknown task, `422` non-numeric id.

### `GET /agents/tasks/:id/steps`
`{ taskId, status, steps: [...] }` — only the execution log.

---

## Module 4 — Product Management  *(seller: own products, admin: all)*

| Endpoint | Purpose |
|---|---|
| `GET /seller/products/form-options` | categories with their specification fields |
| `GET /seller/products?status=&search=&page=&pageSize=` | list; `status` is `draft` or `published` |
| `POST /seller/products` | create a draft → `201` |
| `GET /seller/products/:id` · `PUT /seller/products/:id` | read / replace the details |
| `PATCH /seller/products/:id/inventory` | any of `price`, `stockQuantity`, `isAvailable` |
| `POST /seller/products/:id/publish` · `/unpublish` | publishing returns `422` with the missing details |
| `DELETE /seller/products/:id` | remove the listing |
| `POST /seller/products/:id/images` | body is the image itself (`Content-Type: image/png`, `image/jpeg` or `image/webp`), 4 MB, up to 6 |
| `POST /seller/products/:id/images/:imageId/main` · `DELETE /seller/products/:id/images/:imageId` | choose the main image / delete one |
| `POST /admin/categories` · `PUT` / `DELETE /admin/categories/:id` | *(admin)* body `{ name, description }` |
| `GET /products/:id` | public product page; `404` for drafts and removed products |

```json
{ "name": "Nimbus Book 14", "category": "laptops", "brand": "Nimbus", "price": 185000,
  "description": "A light laptop with a fast screen.", "features": ["gaming"],
  "specifications": { "ram_gb": 16, "storage_gb": 512 }, "stockQuantity": 5, "isAvailable": true }
```

Publishing needs a brand, a description of at least 20 characters and at least two specifications.

## Module 5 — Smart Recommendations

| Endpoint | Purpose |
|---|---|
| `GET /recommendations?limit=8` | personal for logged-in customers, a general selection for guests |
| `GET /products/:id/similar?limit=8` | `results` (similar) and `related` (goes well with it) |
| `POST /products/:id/view` | *(logged in)* record a product view |
| `GET /recommendations/preferences` · `PUT` | *(logged in)* `{ categories, brands, maxPrice }` |
| `DELETE /recommendations/history` | *(logged in)* forget views and earlier searches |

Each product carries its reasons in `relevance.matched`. `degraded: true` means the AI service was not available.

## Module 6 — AI Shopping Assistant

### `POST /assistant/messages`
Guests may chat. Limit: 30 messages per minute. Leave out `conversationId` to start a conversation;
`productId` is the product page from which the chat was opened.
```json
{ "message": "compare iphone 16 and galaxy s25", "conversationId": "0b6f…", "productId": 21 }
```
`201`:
```json
{ "success": true, "data": { "conversationId": "0b6f…", "message": {
  "id": 12, "role": "assistant", "content": "What speaks for each of them: …", "intent": "compare",
  "products": [], "comparison": { "products": [], "rows": [{ "label": "RAM", "values": ["8 GB", "12 GB"], "different": true }] },
  "quickReplies": ["Tell me about the first one"], "degraded": false } } }
```
Errors: `404` unknown conversation or one of another account, `422` invalid message, `502` the assistant failed.

| Endpoint | Purpose |
|---|---|
| `GET /assistant/conversations` | *(logged in)* the latest 20 conversations |
| `GET /assistant/conversations/:id` | the conversation with its messages |
| `DELETE /assistant/conversations/:id` | *(logged in)* delete it |

## Module 7 — Order Management

Customers buy; sellers see and advance the orders for their own products; administrators see everything.
Prices and stock are always read from the database at checkout.

| Endpoint | Who | Purpose |
|---|---|---|
| `GET /cart` | customer | cart lines, subtotal, delivery fee (Rs 250), total, list of cities |
| `POST /cart/items` | customer | `{ "productId": 37, "quantity": 1 }` (1–10 per product) |
| `PATCH /cart/items/:productId` | customer | `{ "quantity": 2 }` |
| `DELETE /cart/items/:productId` | customer | remove a line |
| `POST /orders` | customer | checkout (below). Limit: 10 per 10 minutes |
| `GET /orders?status=&page=` | customer | own orders, newest first |
| `GET /orders/:number` | customer | one order with items, payment and status history |
| `POST /orders/:number/cancel` | customer | `{ "reason": "Found a better price" }` — only `placed`, `confirmed` or `on_hold`; stock returns, card payment refunded |
| `GET /seller/orders?status=&page=` | seller, admin | orders containing the seller's products, plus counts per status |
| `POST /seller/orders/:number/status` | seller, admin | `{ "status": "confirmed" }` — one step at a time: placed → confirmed → shipped → delivered |
| `GET /admin/payments?page=` | admin | all simulated payments, including declined attempts |

### `POST /orders`
```json
{ "address": { "name": "Demo Customer", "phone": "+92 300 1234567", "street": "House 12, Street 4, F-8/3", "city": "Islamabad" },
  "payment": "card", "testCard": "4242" }
```
`testCard` is `4242` (always approved) or `0002` (always declined); it is required for `card` and
ignored for `cod`. No real card number is ever sent.
`201` returns the order. Its `status` is `placed`, or `on_hold` when Fraud Detection held it
(`underReview: true`; the customer never sees the score).
Errors: `400` empty cart, `402 PAYMENT_DECLINED` (recorded as a failed payment, no order),
`409 OUT_OF_STOCK`, `422` invalid address.

## Module 8 — Fraud Detection  *(admin only)*

Every new order is scored by the Fraud Detection Agent (task type `fraud_check`, visible in the Agent Monitor).

| Endpoint | Purpose |
|---|---|
| `GET /admin/fraud/cases?view=open` | orders on hold, highest score first, with `stats` (open, value on hold, scored, average score) |
| `GET /admin/fraud/cases?view=history` | every held case with its decision |
| `GET /admin/fraud/cases/:number` | one case: score, the seven checks with points and reasons, the order and its history |
| `POST /admin/fraud/cases/:number/decision` | `{ "decision": "approve" \| "reject", "note": "…" }` — approve releases the order to the seller; reject cancels it, returns stock and refunds. `409` if already decided |
| `GET /admin/fraud/settings` | thresholds `{ review, alert }` and all known scores (for the preview) |
| `PUT /admin/fraud/settings` | `{ "review": 40, "alert": 70 }` — review must be lower than alert, both 1–100 |

If the AI service is down, the order is held for a manual review with `score: null` and `level: "unknown"`.

## Module 9 — Sales Forecasting  *(seller: own products, admin: all)*

### `GET /seller/forecast?productId=&months=3`
Express collects the units sold per product for the last 24 complete months (cancelled and held
orders do not count) and runs the `sales_forecast` task. `months` is 1–6.
`200`: `summary` (expected units, change, strongest month, backtest accuracy), `series` (actual,
backtest, forecast, low, high), `seasonalIndex` (12 values, January first), `insights`, `products`
(forecast per product with yearly trend and accuracy), `choices` and `taskId`.
`409 NOT_ENOUGH_HISTORY` when fewer than 12 of the 24 months have sales. Without the AI service the
answer is a three-month average marked `degraded: true`.
