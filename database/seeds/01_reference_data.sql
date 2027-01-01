-- =====================================================================
-- Seed 01: reference data (idempotent - safe to run more than once)
-- Roles, categories, AI agents registry.
-- =====================================================================

-- Roles (proposal: customers, sellers, administrators)
INSERT INTO roles (name, description) VALUES
  ('customer', 'Shops on the platform: searches and browses products.'),
  ('seller',   'Sells on the platform: lists and manages products.'),
  ('admin',    'Administers the platform, users and AI agent monitoring.')
ON CONFLICT (name) DO UPDATE SET description = EXCLUDED.description;

-- Product categories used by the demo catalog
INSERT INTO categories (name, slug, description) VALUES
  ('Smartphones',            'smartphones',  'Mobile phones and smartphones'),
  ('Laptops',                'laptops',      'Gaming, business and student laptops'),
  ('Headphones & Earbuds',   'headphones',   'Over-ear headphones, earbuds and headsets'),
  ('Smartwatches',           'smartwatches', 'Smartwatches and fitness bands'),
  ('Tablets',                'tablets',      'Tablets and iPads'),
  ('Cameras',                'cameras',      'Mirrorless, DSLR, action and instant cameras'),
  ('Televisions',            'televisions',  'Smart TVs and LED/OLED televisions'),
  ('Gaming',                 'gaming',       'Consoles, handhelds, controllers and gaming peripherals')
ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description;

-- Agents that are IMPLEMENTED (Modules 2, 3, 5, 6, 8 and 9).
-- Future agents are registered here when their modules are built.
INSERT INTO agents (agent_key, name, description, module, version) VALUES
  ('orchestrator',
   'Orchestrator',
   'Receives every task, classifies it, routes it to the right specialized agents through the LangGraph workflow and decides conditional next steps.',
   'AI Agent Coordination', '1.0.0'),
  ('query_understanding',
   'Query Understanding Agent',
   'Rule-based natural-language parser. Extracts structured requirements (category, budget, specifications, features, brand, purpose) from a customer query.',
   'Intelligent Product Search', '1.0.0'),
  ('product_search',
   'Product Search Agent',
   'Expands related terms, retrieves candidate products from PostgreSQL and ranks them with TF-IDF similarity plus requirement matching.',
   'Intelligent Product Search', '1.0.0'),
  ('query_relaxation',
   'Query Relaxation Agent',
   'Triggered when too few products match. Relaxes soft requirements and widens related terms, then hands back to the Product Search Agent.',
   'Intelligent Product Search', '1.0.0'),
  ('result_aggregator',
   'Result Aggregator',
   'Combines outputs from all agents into one unified response with match explanations.',
   'AI Agent Coordination', '1.0.0'),
  ('preference_analysis',
   'Preference Analysis Agent',
   'Builds a preference profile from viewed products, recent searches and saved preferences. Recent behaviour counts more.',
   'Smart Recommendations', '1.0.0'),
  ('recommendation',
   'Recommendation Agent',
   'Ranks products for a customer, and finds similar and related products, with the reason for every suggestion.',
   'Smart Recommendations', '1.0.0'),
  ('dialogue_understanding',
   'Dialogue Understanding Agent',
   'Works out what a chat message asks for, using the requirements and products mentioned earlier in the conversation.',
   'AI Shopping Assistant', '1.0.0'),
  ('product_knowledge',
   'Product Knowledge Agent',
   'Answers questions about products from catalogue data, compares products and explains technical terms.',
   'AI Shopping Assistant', '1.0.0'),
  ('shopping_assistant',
   'Shopping Assistant Agent',
   'Writes the chat reply from the other agents'' results and guides the customer to the next step.',
   'AI Shopping Assistant', '1.0.0'),
  ('fraud_detection',
   'Fraud Detection Agent',
   'Gives every new order a risk score from 0 to 100 from weighted checks and a statistical outlier test, and explains each point.',
   'Fraud Detection', '1.0.0'),
  ('sales_forecasting',
   'Sales Forecasting Agent',
   'Forecasts monthly demand per product from past orders with a seasonal index and a linear trend, and measures its own accuracy.',
   'Sales Forecasting', '1.0.0')
ON CONFLICT (agent_key) DO UPDATE SET
  name = EXCLUDED.name, description = EXCLUDED.description,
  module = EXCLUDED.module, version = EXCLUDED.version;
