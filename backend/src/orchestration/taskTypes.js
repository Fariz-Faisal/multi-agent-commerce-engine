/**
 * Registry of task types the backend can send to the AI Agent Coordination
 * layer. Each entry defines how its input is validated and what happens if
 * the AI service is unavailable.
 *
 * Future modules add one entry each, e.g.
 *   recommendations: { label: 'Smart Recommendations', inputSchema, fallback: null }
 * and a matching workflow in the Python service.
 */
const productModel = require('../models/productModel');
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

const TASK_TYPES = {
  product_search: {
    label: 'Intelligent Product Search',
    module: 'Intelligent Product Search',
    inputSchema: productSearchTaskInputSchema,
    describe: (input) => input.query || '(filters only)',
    fallback: productSearchFallback,
  },
};

function getTaskType(taskType) {
  return TASK_TYPES[taskType] || null;
}

function listTaskTypes() {
  return Object.entries(TASK_TYPES).map(([key, def]) => ({ taskType: key, label: def.label, module: def.module }));
}

module.exports = { getTaskType, listTaskTypes };
