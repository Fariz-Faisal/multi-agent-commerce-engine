/**
 * Intelligent Product Search endpoints (Module 3).
 * Every search is executed as an agent task through the AI Agent
 * Coordination layer (Module 2), so it is tracked in agent_tasks.
 */
const AppError = require('../utils/AppError');
const productModel = require('../models/productModel');
const listingModel = require('../models/listingModel');
const taskService = require('../orchestration/taskService');

function buildSearchResponse({ task, output, degraded }, page, limit) {
  if (!output) {
    throw new AppError(502, 'SEARCH_FAILED', 'The search could not be completed. Please try again.');
  }
  return {
    taskId: task.id,
    degraded,
    query: output.query,
    queryType: output.queryType,
    routingReason: output.routingReason,
    understood: output.understood,
    expandedTerms: output.expandedTerms,
    relaxations: output.relaxations,
    message: output.message,
    suggestions: output.suggestions,
    total: output.total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(output.total / limit)),
    results: output.results,
    execution: {
      taskId: task.id,
      status: task.status,
      durationMs: task.durationMs,
      agentsInvolved: task.agentsInvolved,
    },
  };
}

async function ensureCategory(slug) {
  if (slug && !(await productModel.categoryExists(slug))) {
    throw AppError.validation([{ field: 'category', message: `Unknown category '${slug}'.` }]);
  }
}

/** GET /api/products/search  - keyword search with filters */
async function keywordSearch(req, res) {
  const q = req.validated.query;
  await ensureCategory(q.category);
  const result = await taskService.runTask({
    user: req.user,
    taskType: 'product_search',
    input: {
      query: q.q,
      mode: 'keyword',
      filters: {
        category: q.category ?? null,
        min_price: q.minPrice ?? null,
        max_price: q.maxPrice ?? null,
        brands: q.brands ?? [],
        features: q.features ?? [],
        in_stock_only: q.inStock ?? false,
      },
      sort: q.sort,
      limit: q.limit,
      offset: (q.page - 1) * q.limit,
    },
  });
  res.json({ success: true, data: buildSearchResponse(result, q.page, q.limit) });
}

/** POST /api/products/search/natural  - natural-language search */
async function naturalSearch(req, res) {
  const b = req.validated.body;
  await ensureCategory(b.filters.category);
  const result = await taskService.runTask({
    user: req.user,
    taskType: 'product_search',
    input: {
      query: b.query,
      mode: b.mode,
      filters: {
        category: b.filters.category ?? null,
        min_price: b.filters.minPrice ?? null,
        max_price: b.filters.maxPrice ?? null,
        brands: b.filters.brands,
        features: b.filters.features,
        in_stock_only: b.filters.inStock,
      },
      sort: b.sort,
      limit: b.limit,
      offset: (b.page - 1) * b.limit,
    },
  });
  res.json({ success: true, data: buildSearchResponse(result, b.page, b.limit) });
}

/** GET /api/products/categories */
async function categories(req, res) {
  res.json({ success: true, data: { categories: await productModel.categoriesWithCounts() } });
}

/** GET /api/products/facets?category=laptops  - values for the filter panel */
async function facets(req, res) {
  const { category } = req.validated.query;
  await ensureCategory(category);
  res.json({ success: true, data: await productModel.facets(category) });
}

/** GET /api/products/:id  - public product page */
async function detail(req, res) {
  const { id } = req.validated.params;
  const product = await productModel.findPublished(id);
  if (!product) throw AppError.notFound('This product does not exist or is no longer sold.');
  const images = await listingModel.images(id);
  res.json({ success: true, data: { product: { ...product, images: images.map((i) => i.url) } } });
}

module.exports = { keywordSearch, naturalSearch, categories, facets, detail };
