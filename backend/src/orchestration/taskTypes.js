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
};

function getTaskType(taskType) {
  return TASK_TYPES[taskType] || null;
}

function listTaskTypes() {
  return Object.entries(TASK_TYPES).map(([key, def]) => ({ taskType: key, label: def.label, module: def.module }));
}

module.exports = { getTaskType, listTaskTypes };
