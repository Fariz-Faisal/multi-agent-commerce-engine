# AI Service — Agent Coordination, Search, Recommendations and Assistant

Python service implementing **Module 2 (AI Agent Coordination)** and the intelligence behind
**Module 3 (Intelligent Product Search)**.

Stack (from the proposal): Python, FastAPI, LangGraph, scikit-learn, Pandas. PostgreSQL is
read through psycopg 3.

## 1. Where it sits

```
React  ──>  Express (primary backend)  ──HTTP + X-Internal-Key──>  AI service (127.0.0.1:8000)
                │  owns users, auth, task lifecycle                  │  LangGraph agents
                │  writes agent_tasks / agent_task_steps             │  reads products, synonyms
                └──────────────────────── PostgreSQL ────────────────┘
```

* The browser never talks to the AI service directly.
* The AI service only **reads** the database (read-only transactions).
* Express creates each task, calls `POST /workflows/run`, then stores the returned trace.

## 2. What is AI, what is rule-based, what is normal logic

| Part | Technique | Honest label |
|---|---|---|
| Orchestrator routing | Rules evaluated inside a LangGraph state machine | **Agent orchestration (rule-based decisions)** |
| Query Understanding Agent | Regular expressions + synonym vocabulary | **Rule-based NLP** |
| Related terms | `search_synonyms` table lookup | **Rule-based** |
| Candidate retrieval | SQL filters, PostgreSQL full-text search, trigram similarity | **Database search** |
| Text relevance | scikit-learn TF-IDF vectors + cosine similarity (word and character n-grams) | **Statistical information retrieval (classical ML technique)** |
| Requirement matching | Weighted checks of specs/features/colour against product attributes | **Rule-based scoring** |
| Result Aggregator | Combining outputs, pagination | **Deterministic logic** |
| Preference Analysis Agent | Interest weights with time decay | **Rule-based scoring** |
| Recommendation Agent | Content-based filtering: TF-IDF similarity + preference weights | **Classical recommender technique** |
| Dialogue Understanding Agent | Intent rules + the search parser + conversation memory | **Rule-based NLP** |
| Product Knowledge Agent | Catalogue lookup and a fixed glossary | **Deterministic logic** |
| Shopping Assistant Agent | Reply templates filled with catalogue facts | **Template-based, not generative** |

No LLM is used, so nothing is generated or invented. Every product shown comes from the database.

## 3. Agents

| Key | Name | Responsibility | Reads from state | Writes to state |
|---|---|---|---|---|
| `orchestrator` | Orchestrator | Validates the task, classifies the query (keyword or natural language), and reviews results after each search to decide the next step | `input`, `total` | `query_type`, `routing_reason`, `next` |
| `query_understanding` | Query Understanding Agent | Extracts category, budget, specifications, features, brand and colour | `input.query` | `requirements` |
| `product_search` | Product Search Agent | Expands related terms, applies hard filters in SQL, ranks with TF-IDF and requirement matching | `requirements`, `input.filters`, `relaxations` | `plan`, `expanded_terms`, `results`, `total` |
| `query_relaxation` | Query Relaxation Agent | When too few products match, relaxes one constraint and sends control back to search | `requirements`, `relaxations` | `relaxations`, `relaxation_round` |
| `result_aggregator` | Result Aggregator | Combines every agent's output into one response | everything | `output` |

| `preference_analysis` | Preference Analysis Agent | Builds the customer profile | `input.signals` | profile |
| `recommendation` | Recommendation Agent | Ranks personal, similar and related products with reasons | profile or product | `results`, `related` |
| `dialogue_understanding` | Dialogue Understanding Agent | Finds the intent, products and requirements of a chat message | `input.message`, `input.context` | `dialogue`, `requirements` |
| `product_knowledge` | Product Knowledge Agent | Answers questions, compares products, explains terms | `dialogue` | answer facts |
| `shopping_assistant` | Shopping Assistant Agent | Writes the reply, quick replies and next context | everything | `output` |

The shared LangGraph state (`app/orchestration/state.py`) is how agents **share information**.
For example, the requirements produced by the Query Understanding Agent are used by the Product
Search Agent, whose result count is used by the Orchestrator to decide whether relaxation is needed.

## 4. Workflow (LangGraph)

```
            START
              │
       ┌──────▼───────┐
       │ orchestrator │ classify query
       └──┬────────┬──┘
  natural │        │ keyword
 ┌────────▼──────┐ │
 │query_understan│ │
 │ding           │ │
 └────────┬──────┘ │
          ▼        ▼
       ┌──────────────┐ ◄──────────────────────┐
       │product_search│                        │
       └──────┬───────┘                        │
       ┌──────▼─────────┐                      │
       │evaluate_results│ (orchestrator review)│
       └──┬──────────┬──┘                      │
     done │          │ relax (< 3 results,     │
          │          │        max 2 rounds)    │
 ┌────────▼────────┐ ┌▼───────────────┐        │
 │result_aggregator│ │query_relaxation├────────┘
 └────────┬────────┘ └────────────────┘
          ▼
         END
```

LangGraph provides the **routing** (conditional edges), **state coordination** (shared
`SearchState`), **conditional execution** (Query Understanding only for natural-language
queries; relaxation only when needed), the **multi-step loop**, and the **combination of
results**. These are the capabilities listed in proposal Section 13. `GET /agents` also returns
the graph as a Mermaid diagram generated by LangGraph itself.

### Recommendation workflow (`recommendations`)

`orchestrator → preference_analysis → recommendation → result_aggregator`. For products similar to
one product the Preference Analysis Agent is skipped.

### Assistant workflow (`shopping_assistant`)

```
dialogue_understanding → orchestrator ─┬─ product need ──→ product_search ⇄ query_relaxation ─┐
                                       ├─ question, comparison, term ──→ product_knowledge ───┤
                                       ├─ similar products ──→ recommendation ────────────────┤→ shopping_assistant
                                       ├─ "for me" ──→ preference_analysis → recommendation ──┤
                                       └─ greeting, help, unclear ────────────────────────────┘
```

The service keeps no conversation in memory. Express stores the returned `context` (requirements,
products shown, product in focus) and sends it with the next message. When the catalogue does not
contain a detail, the assistant says so instead of guessing. It understands English only.

## 5. Execution trace

Every task returns a step-by-step trace. Example for
*"Show me gaming laptops under 200,000 with 16GB RAM"*:

| # | Agent | Event | Message |
|---|---|---|---|
| 1 | orchestrator | AGENT_COMPLETED | Task validated; query classified as natural. |
| 2 | orchestrator | ROUTED | NATURAL query → routed to query_understanding. Detected cue 'show'. |
| 3 | query_understanding | AGENT_COMPLETED | Extracted 4 requirement(s) from the query. |
| 4 | product_search | AGENT_COMPLETED | Retrieved and ranked 7 product(s). |
| 5 | orchestrator | ROUTED | Result review: 7 result(s) found; enough to finish → result_aggregator. |
| 6 | result_aggregator | RESULT_COMBINED | Combined all agent outputs into one response. |

Each step also carries its input summary, output summary, start/end time and duration.
Express adds `TASK_RECEIVED` before and `TASK_COMPLETED` / `TASK_FAILED` after these steps.

## 6. Intelligent Product Search in detail

### 6.1 Query understanding (natural-language queries)
1. **Number normalization:** `200,000` → 200000, `15k` → 15000, `1.5 lakh` → 150000 (`4k` stays a resolution).
2. **Price:** under/below/less than, above/over, between X and Y, X-Y, around X (±15%), `rs 45000`.
3. **Specifications** (units make these unambiguous): GB RAM, GB/TB storage, mAh, hours or days of battery, inches, MP, Hz.
4. **Vocabulary terms**, longest phrase first: brands, colours, categories, features, budget/premium.
5. Remaining meaningful words become keywords.
6. Every extracted value is listed in `interpretations`, which is shown to the user.

### 6.2 Hard and soft constraints

| Source | Hard (SQL filter) | Soft (affects ranking only) |
|---|---|---|
| Filters chosen in the UI | category, price, brand, features, in stock | — |
| Natural-language query | category, brand, budget | specs, features, colour, budget/premium preference |
| Keyword query | — | recognized category, brand, features |

When both a UI price filter and a query budget exist, the ranges are intersected.

### 6.3 Related and alternative terms
Each recognized term is expanded to all terms sharing its canonical concept, e.g.
`mobile → cell phone, cellphone, handset, iphone, mobile phone, phone, smartphone…`.
Expansion is reported in `expandedTerms`. Misspellings are handled by PostgreSQL trigram
similarity and character n-gram TF-IDF (`samsng galxy` → Samsung Galaxy products).

### 6.4 Ranking

```
relevance = 0.40 × text similarity  +  0.50 × requirement match  +  0.10 × availability
(no soft requirements: 0.85 × text similarity + 0.15 × availability)
```

* **Text similarity:** cosine similarity between TF-IDF vectors of the query and the product
  (name, brand, category, features, description, specifications), using
  0.7 × word n-grams + 0.3 × character n-grams, normalized to the best candidate.
* **Requirement match:** weighted share of satisfied soft requirements.
  Weights: spec 2, category 2, brand 2, feature 1.5, colour 1, price preference 1.
  Features can also be satisfied by specifications. For example, "long battery" is
  satisfied by at least 30 hours, at least 5000 mAh, or at least 7 days.
* Each result reports `score`, `textSimilarity`, `requirementMatch`, `matched` and `unmatched`.
  This is the "why this matched" information shown on product cards.

### 6.5 Relaxation ladder
Applied one step per round (at most 2 rounds), only when fewer than 3 products match:

| Natural-language query | Keyword query |
|---|---|
| 1. drop brand from query | 1. fuzzy (typo-tolerant) matching |
| 2. widen budget by 25% | |
| 3. treat category as soft | |
| 4. fuzzy matching | |

Filters chosen in the UI are **never** relaxed. Every relaxation is reported to the user.

## 7. HTTP API

All endpoints except `/health` require the header `X-Internal-Key: <AI_SERVICE_KEY>`.

### `GET /health`
```json
{ "service": "mice-ai-service", "status": "ok", "database": "up", "agents": 5,
  "workflows": ["product_search"], "tfidf_vocabulary_size": 2539 }
```

### `GET /agents`
Registered agents (key, name, description, module, technique) and workflows, including a
`mermaid` diagram of each LangGraph graph.

### `POST /workflows/run`
```json
{
  "task_id": 1024,
  "task_type": "product_search",
  "input": {
    "query": "gaming laptop under 200000 with 16gb ram",
    "mode": "auto",                       // auto | keyword | natural
    "filters": { "category": null, "min_price": null, "max_price": null,
                 "brands": [], "features": [], "in_stock_only": false },
    "sort": "relevance",                  // relevance | price_asc | price_desc | name | newest
    "limit": 24, "offset": 0
  }
}
```
Response (`200` for both COMPLETED and FAILED workflows):
```json
{
  "status": "COMPLETED",
  "task_type": "product_search",
  "primary_agent": "product_search",
  "agents_involved": ["orchestrator", "query_understanding", "product_search", "result_aggregator"],
  "duration_ms": 12.1,
  "output": {
    "query": "...", "queryType": "natural", "routingReason": "...",
    "understood": { "interpretations": ["Category: Laptops", "Price: up to PKR 200,000", "..."],
                    "requirements": { "...": "..." } },
    "expandedTerms": [ { "term": "laptop", "canonical": "laptop", "related": ["computer", "laptop", "..."] } ],
    "appliedFilters": { "category": "laptops", "max_price": 200000, "soft_requirements": ["16GB RAM", "gaming"] },
    "relaxations": [],
    "message": "7 product(s) found.", "suggestions": [],
    "total": 7, "limit": 24, "offset": 0,
    "results": [ { "id": 21, "name": "Acer Nitro V 15", "price": 189999, "category": { "...": "..." },
                   "relevance": { "score": 100.0, "textSimilarity": 0.31, "requirementMatch": 100.0,
                                  "matched": ["16GB RAM", "gaming"], "unmatched": [] } } ]
  },
  "trace": [ { "agent_key": "orchestrator", "event_type": "AGENT_COMPLETED", "status": "COMPLETED",
               "message": "...", "input": {}, "output": {}, "started_at": "...", "completed_at": "...",
               "duration_ms": 0.4 } ],
  "error": null
}
```
A FAILED response has `output: null`, the trace up to the failing agent (last step `AGENT_FAILED`)
and `error: { "agent", "type", "message" }`.

Errors: `401` missing/wrong key, `404` unknown task type, `422` invalid input.

## 8. Fraud Detection and Sales Forecasting (Modules 8 and 9)

Both workflows are `START → orchestrator → <agent> → result_aggregator → END`.

**Fraud Detection Agent** (`fraud_check`, `app/agents/fraud_detection.py`). Express sends facts about the
order as they were when it was placed; the agent adds the points of seven checks (capped at 100):

| Check | Most points | Rule |
|---|---|---|
| Order value | 25 | z-score of ln(total) against the last 90 days: ≥ 2.5 → 25, ≥ 1.5 → 15; or 20 when ≥ 4 × the customer's own average |
| New account | 20 | younger than 24 hours → 20, younger than 7 days → 10 |
| Payment attempts | 25 | declined cards in the hour before: 1 → 8, 2 → 15, 3–4 → 22, 5+ → 25 |
| Quantity | 15 | ≥ 3 units of one product of Rs 20,000+ → 15 (2 → 5); 5+ units of anything → 10 |
| Delivery address | 30 | used by other accounts in 30 days: 1 → 15, 2+ → 30 |
| Time of order | 8 | 00:00–04:59 Pakistan time, unlike earlier orders |
| Delivery city | 10 | a city the customer never ordered to (after 2+ orders) |

The Result Aggregator turns the score into `accept`, `review` (score ≥ review threshold) or `alert` (≥ alert threshold).

**Sales Forecasting Agent** (`sales_forecast`, `app/agents/sales_forecasting.py`). Classical multiplicative
decomposition: a seasonal index per calendar month from the pooled totals of all products (ratio to a
least-squares trend line), a straight trend line per product on deseasonalised sales, forecast = trend × season,
80% band = forecast × (1 ± 1.28 × relative error × √months ahead). Accuracy is a backtest: each of the last
12 months is predicted from the months before it only, and accuracy = 100% − mean absolute percentage error.

## 9. Adding a future agent (e.g. Module 11, Inventory Optimization)

1. Create `app/agents/inventory.py` with `class InventoryAgent(BaseAgent)` and implement `execute()`.
2. Build its LangGraph in `app/orchestration/graph.py` (it can reuse existing agents as nodes).
3. Register both in `build_default_registry()` (`app/orchestration/runner.py`).
4. Add an input schema in `app/schemas.py` and a row in the `agents` table seed.
5. Add the task type to `backend/src/orchestration/taskTypes.js` and its label to `frontend/src/lib/format.js`.

Nothing in the existing workflows changes.

## 10. Files

```
ai-service/
├── app/
│   ├── main.py                  FastAPI endpoints
│   ├── __main__.py              python -m app
│   ├── config.py, db.py, schemas.py
│   ├── orchestration/           LangGraph graph, shared state, registry, runner, trace
│   ├── agents/                  base + 10 agents
│   ├── assistant/               product mentions, answers, comparison, glossary
│   └── search/                  vocabulary, parser, retrieval, ranker
├── tests/                       pytest tests
├── requirements.txt
└── .env.example
```
