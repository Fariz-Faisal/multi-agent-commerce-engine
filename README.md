# Multi-Agent Intelligent Commerce Engine

Final Year Project — SZABIST University, Islamabad Campus (Fall 2026)
Ali Afzal (2312193) · Fariz Faisal (2312198) · Mahtab Ul Hassan (2312206)
Supervisor: Mr. Fakhar ul Islam

An e-commerce search platform in which specialized agents cooperate to understand a
shopper's request, search the catalogue and explain why each product matched. For example,
*"Show me gaming laptops under 200,000 with 16GB RAM"* becomes a category, a budget, a
specification and a feature, and the results are ranked against them.

No LLM is used: query and chat understanding are rule-based, ranking uses TF-IDF, and every product
shown comes from the database.

## Features

- **User Management:** registration, login with an httpOnly JWT cookie, password reset,
  profiles, and customer / seller / admin roles.
- **AI Agent Coordination:** a LangGraph workflow routes each task between agents. Every step
  is logged with its timing and shown to administrators in the Agent Monitor.
- **Intelligent Product Search:** keyword and natural-language search, related terms, typo
  tolerance, filters, and automatic widening when too few products match.
- **Product Management:** sellers add, edit and remove listings with images, specifications, price
  and stock. A listing stays a draft until its details are complete. Administrators manage categories.
- **Smart Recommendations:** suggestions from browsing history, searches and saved preferences,
  plus similar and related products, each with the reason it was chosen.
- **AI Shopping Assistant:** a chat that collects requirements step by step, answers questions from
  catalogue data, explains technical terms and compares products.
- **Fallback:** if the AI service is down, search, recommendations and the assistant return basic
  database results.

## Architecture

```
React (5173) ──> Express API (5000) ──> Python AI service (8000)
                       │                        │ reads only
                       └────── PostgreSQL ──────┘
```

| Agent | Responsibility |
|---|---|
| Orchestrator | Classifies the query, routes work and reviews the results |
| Query Understanding | Extracts category, budget, specifications, brand and colour |
| Product Search | Retrieves and ranks matching products |
| Query Relaxation | Widens the search when too few products match |
| Result Aggregator | Combines all agent outputs into one response |
| Preference Analysis | Builds a customer profile from views, searches and saved preferences |
| Recommendation | Ranks personal, similar and related products |
| Dialogue Understanding | Works out what a chat message asks for, using the conversation so far |
| Product Knowledge | Answers product questions, compares products and explains terms |
| Shopping Assistant | Writes the chat reply and suggests the next step |

| Layer | Technology |
|---|---|
| Frontend | React 19, React Router, Tailwind CSS 4, Vite |
| Backend | Node.js, Express 5, Zod, JWT, bcrypt |
| AI service | Python, FastAPI, LangGraph, scikit-learn, Pandas |
| Database | PostgreSQL (full-text and trigram search) |

## Getting started

Requires Node.js 20.19+, Python 3.10+ and PostgreSQL 13+. First create the databases as
described in [docs/setup.md](docs/setup.md), then:

```bash
# Backend
cd backend
npm install
cp .env.example .env          # set DATABASE_URL, TEST_DATABASE_URL, JWT_SECRET, AI_SERVICE_KEY
npm run db:setup              # migrations and 120 sample products
npm run seed:demo-users       # local demo accounts
npm run seed:demo-orders      # 24 months of sample orders and fraud cases (AI service running)

# AI service
cd ../ai-service
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env          # set DATABASE_URL and the same AI_SERVICE_KEY

# Frontend
cd ../frontend
npm install

# Start all three (macOS / Linux), from the project root
cd ..
bash start.sh
```

Open http://localhost:5173. Windows instructions, demo accounts and troubleshooting are in
[docs/setup.md](docs/setup.md).

## Tests

```bash
cd backend && npm test                # uses the mice_test database, wiped on every run
cd frontend && npm test
cd ai-service && python -m pytest     # virtual environment active, database seeded
```

## Documentation

- [Setup and running guide](docs/setup.md)
- [API reference](docs/api.md)
- [AI service and agents](docs/ai-service.md)
- [Database](docs/database.md)

## Current phase (P1)

| # | Module | Status |
|---|---|---|
| 1 | User Management | implemented |
| 2 | AI Agent Coordination | implemented |
| 3 | Intelligent Product Search | implemented |
| 4 | Product Management | implemented |
| 5 | Smart Recommendations | implemented (purchases from Module 7 count three times a view) |
| 6 | AI Shopping Assistant | implemented |

## Current phase (P2)

| # | Module | Status |
|---|---|---|
| 7 | Order Management (cart, checkout, simulated payments, order tracking) | implemented |
| 8 | Fraud Detection (risk score with explained checks, review queue, thresholds) | implemented |
| 9 | Sales Forecasting (seasonal index × trend, backtested accuracy) | implemented |

Modules 10–12 (Analytics, Inventory, Pricing) have interface designs with sample data only.

## Repository layout

```
database/     PostgreSQL migrations and seed data
backend/      Node.js + Express API (primary backend)
ai-service/   Python service: LangGraph orchestration and agents
frontend/     React + Tailwind interface
docs/         Architecture, database, API and setup documentation
postman/      Postman collection for API testing
```

## Progress

- [x] Step 1 — Database schema and seed data → see [docs/database.md](docs/database.md)
- [x] Step 2 — Express backend and User Management → see [docs/api.md](docs/api.md), [docs/setup.md](docs/setup.md)
- [x] Step 3 — Python AI service (LangGraph agents, search) → see [docs/ai-service.md](docs/ai-service.md)
- [x] Step 4 — Agent task lifecycle, search API and fallback → see [docs/api.md](docs/api.md)
- [x] Step 5 — React + Tailwind frontend → see [docs/setup.md](docs/setup.md) (Section 9: demonstration script)
- [x] Product Management, Smart Recommendations and AI Shopping Assistant (Modules 4–6)
- [x] Order Management, Fraud Detection and Sales Forecasting (Modules 7–9)
- [ ] Step 6 — Tests and Postman collection
- [ ] Step 7 — Full documentation and run guide
