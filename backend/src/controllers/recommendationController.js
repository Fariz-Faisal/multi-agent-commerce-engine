/**
 * Smart Recommendations endpoints (Module 5). Every request runs as an
 * agent task, so it can be inspected in the Agent Monitor.
 */
const AppError = require('../utils/AppError');
const preferenceModel = require('../models/preferenceModel');
const productModel = require('../models/productModel');
const taskService = require('../orchestration/taskService');

function send(res, { task, output, degraded }) {
  if (!output) throw new AppError(502, 'RECOMMENDATIONS_FAILED', 'Recommendations could not be loaded. Please try again.');
  res.json({ success: true, data: { taskId: task.id, degraded, ...output } });
}

/** GET /api/recommendations - personal for logged-in users, popular products for guests */
async function personal(req, res) {
  const signals = req.user ? await preferenceModel.signals(req.user.id) : undefined;
  send(res, await taskService.runTask({
    user: req.user,
    taskType: 'recommendations',
    input: { mode: 'personal', signals, limit: req.validated.query.limit },
  }));
}

/** GET /api/products/:id/similar - similar and related products */
async function similar(req, res) {
  const { id } = req.validated.params;
  if (!(await productModel.findPublished(id))) throw AppError.notFound('Product not found.');
  send(res, await taskService.runTask({
    user: req.user,
    taskType: 'recommendations',
    input: { mode: 'similar', product_id: id, limit: req.validated.query.limit },
  }));
}

/** POST /api/products/:id/view - remember that the customer looked at this product */
async function recordView(req, res) {
  const { id } = req.validated.params;
  if (!(await productModel.findPublished(id))) throw AppError.notFound('Product not found.');
  if (req.user) await preferenceModel.recordView(req.user.id, id);
  res.status(204).end();
}

/** GET /api/recommendations/preferences */
async function getPreferences(req, res) {
  const [{ categories, brands, maxPrice }, viewed, facets] = await Promise.all([
    preferenceModel.getPreferences(req.user.id),
    preferenceModel.recentlyViewed(req.user.id, 6),
    productModel.facets(),
  ]);
  res.json({
    success: true,
    data: {
      preferences: { categories, brands, maxPrice },
      recentlyViewed: viewed.map(productModel.toProduct),
      availableBrands: facets.brands.map((b) => b.name).filter(Boolean),
    },
  });
}

/** PUT /api/recommendations/preferences */
async function savePreferences(req, res) {
  const input = req.validated.body;
  const known = new Set((await productModel.categoriesWithCounts()).map((c) => c.slug));
  if (input.categories.some((c) => !known.has(c))) {
    throw AppError.validation([{ field: 'categories', message: 'One of the categories does not exist.' }]);
  }
  await preferenceModel.savePreferences(req.user.id, input);
  res.json({ success: true, message: 'Preferences saved.', data: { preferences: input } });
}

/** DELETE /api/recommendations/history */
async function clearHistory(req, res) {
  await preferenceModel.clearHistory(req.user.id);
  res.json({ success: true, message: 'Your browsing history was cleared.' });
}

module.exports = { personal, similar, recordView, getPreferences, savePreferences, clearHistory };
