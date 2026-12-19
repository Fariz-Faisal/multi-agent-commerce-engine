/**
 * /api/products  (Module 3: Intelligent Product Search)
 * Guests may search unless SEARCH_REQUIRES_LOGIN=true; a logged-in user's
 * searches are linked to their account (dashboard "recent activity").
 */
const { Router } = require('express');
const env = require('../config/env');
const controller = require('../controllers/productController');
const { validate } = require('../middleware/validate');
const { authenticateUser, optionalAuthentication } = require('../middleware/authenticate');
const { searchLimiter, recommendationLimiter } = require('../middleware/rateLimit');
const schemas = require('../validators/searchSchemas');
const { productIdParamSchema } = require('../validators/listingSchemas');
const { recommendationQuerySchema } = require('../validators/recommendationSchemas');
const recommendations = require('../controllers/recommendationController');

const router = Router();
const searchAuth = env.SEARCH_REQUIRES_LOGIN ? authenticateUser() : optionalAuthentication();

router.get('/categories', controller.categories);
router.get('/facets', validate(schemas.facetsQuerySchema, 'query'), controller.facets);
router.get(
  '/search',
  searchLimiter,
  searchAuth,
  validate(schemas.keywordSearchQuerySchema, 'query'),
  controller.keywordSearch
);
router.post(
  '/search/natural',
  searchLimiter,
  searchAuth,
  validate(schemas.naturalSearchBodySchema),
  controller.naturalSearch
);
// Keep below the fixed paths: matches any single path segment.
router.get('/:id', validate(productIdParamSchema, 'params'), controller.detail);

// Module 5: Smart Recommendations
router.get(
  '/:id/similar',
  recommendationLimiter,
  optionalAuthentication(),
  validate(productIdParamSchema, 'params'),
  validate(recommendationQuerySchema, 'query'),
  recommendations.similar
);
router.post('/:id/view', recommendationLimiter, optionalAuthentication(), validate(productIdParamSchema, 'params'), recommendations.recordView);

module.exports = router;
