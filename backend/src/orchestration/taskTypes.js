/**
 * Registry of task types the backend can send to the AI Agent Coordination
 * layer. Each entry defines how its input is validated and what happens if
 * the AI service is unavailable.
 *
 * Future modules add one entry each and a matching workflow in the Python service.
 */
const productModel = require('../models/productModel');
const { assistantTaskInputSchema } = require('../validators/assistantSchemas');
const { recommendationTaskInputSchema } = require('../validators/recommendationSchemas');
const { productSearchTaskInputSchema } = require('../validators/searchSchemas');
const { fraudTaskInputSchema, forecastTaskInputSchema } = require('../validators/orderSchemas');

/** Basic PostgreSQL search used when the AI service cannot be reached. */
async function productSearchFallback(input) {
  const { total, results } = await productModel.fallbackSearch({
    query: input.query,
    filters: input.filters,
    sort: input.sort,
    limit: input.limit,
    offset: input.offset,
  });
  return {
    query: input.query,
    queryType: 'keyword',
    routingReason: 'AI service unavailable: basic database search used instead of the agent workflow.',
    understood: { interpretations: [], requirements: null },
    expandedTerms: [],
    appliedFilters: input.filters,
    relaxations: [],
    message:
      total > 0
        ? `${total} product(s) found with basic search (intelligent search is temporarily unavailable).`
        : 'No products matched your search (intelligent search is temporarily unavailable).',
    suggestions: total > 0 ? [] : ['Try again in a moment, or use simpler keywords.'],
    total,
    limit: input.limit,
    offset: input.offset,
    results,
  };
}

async function recommendationFallback(input) {
  const results = await productModel.fallbackRecommendations({ productId: input.product_id, limit: input.limit });
  const similar = input.mode === 'similar';
  return {
    strategy: similar ? 'similar' : 'popular',
    title: similar ? 'Similar products' : 'Popular products',
    message: `${results.length} product(s) found with a basic database query.`,
    total: results.length,
    basedOn: null,
    results,
    related: [],
  };
}

/** Without the agents the assistant can only run a plain text search. */
async function assistantFallback(input) {
  const { results } = await productModel.fallbackSearch({ query: input.message, filters: { in_stock_only: true }, limit: 4 });
  return {
    intent: 'basic',
    reply: results.length
      ? 'I am working in basic mode right now and cannot follow a conversation. These products match your words:'
      : 'I am working in basic mode right now and found no product for these words. Please try again in a moment, or use the search page.',
    products: results,
    comparison: null,
    quickReplies: [],
    message: `Basic search found ${results.length} product(s).`,
    total: results.length,
  };
}

/** Without the agent no order may pass unchecked: it is held for a manual review. */
async function fraudFallback(input) {
  return {
    score: null,
    level: 'unknown',
    decision: 'review',
    thresholds: input.thresholds,
    checks: [],
    strongest: null,
    message: 'AI service unavailable: the order is held for a manual review.',
    total: 0,
  };
}

/** Without the agent: the average of the last three months, with no season and no accuracy figure. */
async function forecastFallback(input) {
  const n = input.months.length;
  const chosen = input.product_id ? input.products.filter((p) => p.id === input.product_id) : input.products;
  const future = Array.from({ length: input.horizon }, (_, h) => {
    const [y, m] = input.months[n - 1].split('-').map(Number);
    const idx = m - 1 + h + 1;
    return `${y + Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}`;
  });
  const avg = (u) => (u[n - 1] + u[n - 2] + u[n - 3]) / 3;
  const actual = input.months.map((_, i) => chosen.reduce((t, p) => t + p.units[i], 0));
  const level = chosen.reduce((t, p) => t + avg(p.units), 0);
  const forecast = future.map(() => Math.round(level * 10) / 10);
  const previous = actual.slice(-input.horizon).reduce((a, b) => a + b, 0);
  const expected = Math.round(level * input.horizon);
  return {
    months: input.months,
    forecastMonths: future,
    seasonalIndex: Array(12).fill(1),
    productId: input.product_id || null,
    series: { actual, backtest: actual.map(() => null), forecast, low: forecast, high: forecast, accuracy: null },
    summary: {
      expected, previous, change: previous ? (expected - previous) / previous : null,
      peakMonth: future[0], peakLabel: future[0], peakUnits: Math.round(level), accuracy: null, backtestMonths: 0,
    },
    insights: ['The AI service is unavailable, so this is only the average of the last three months (no season, no trend).'],
    products: chosen.map((p) => ({ id: p.id, name: p.name, lastMonth: p.units[n - 1], forecast: future.map(() => Math.round(avg(p.units) * 10) / 10), trendPerYear: 0, accuracy: null })),
    method: 'Average of the last three months (basic mode).',
    message: `Basic forecast for ${chosen.length} product(s).`,
    total: chosen.length,
  };
}

const TASK_TYPES = {
  product_search: {
    label: 'Intelligent Product Search',
    module: 'Intelligent Product Search',
    inputSchema: productSearchTaskInputSchema,
    describe: (input) => input.query || '(filters only)',
    fallback: productSearchFallback,
  },
  recommendations: {
    label: 'Smart Recommendations',
    module: 'Smart Recommendations',
    inputSchema: recommendationTaskInputSchema,
    describe: (input) => (input.mode === 'similar' ? `Products similar to #${input.product_id}` : 'Personal recommendations'),
    fallback: recommendationFallback,
  },
  shopping_assistant: {
    label: 'AI Shopping Assistant',
    module: 'AI Shopping Assistant',
    inputSchema: assistantTaskInputSchema,
    describe: (input) => input.message,
    fallback: assistantFallback,
  },
  fraud_check: {
    label: 'Fraud Detection',
    module: 'Fraud Detection',
    inputSchema: fraudTaskInputSchema,
    describe: (input) => `Risk check of order ${input.order_number || ''} (Rs ${Math.round(input.order.total).toLocaleString('en-PK')})`.replace('  ', ' '),
    fallback: fraudFallback,
  },
  sales_forecast: {
    label: 'Sales Forecasting',
    module: 'Sales Forecasting',
    inputSchema: forecastTaskInputSchema,
    describe: (input) => `Forecast of ${input.product_id ? `product #${input.product_id}` : `${input.products.length} product(s)`}, next ${input.horizon} month(s)`,
    fallback: forecastFallback,
  },
};

function getTaskType(taskType) {
  return TASK_TYPES[taskType] || null;
}

function listTaskTypes() {
  return Object.entries(TASK_TYPES).map(([key, def]) => ({ taskType: key, label: def.label, module: def.module }));
}

module.exports = { getTaskType, listTaskTypes };
