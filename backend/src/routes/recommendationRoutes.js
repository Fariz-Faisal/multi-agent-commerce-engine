/**
 * /api/recommendations  (Module 5: Smart Recommendations)
 * Similar products of one product: GET /api/products/:id/similar
 */
const { Router } = require('express');
const controller = require('../controllers/recommendationController');
const { validate } = require('../middleware/validate');
const { authenticateUser, optionalAuthentication } = require('../middleware/authenticate');
const { recommendationLimiter } = require('../middleware/rateLimit');
const schemas = require('../validators/recommendationSchemas');

const router = Router();

router.get('/', recommendationLimiter, optionalAuthentication(), validate(schemas.recommendationQuerySchema, 'query'), controller.personal);
router.get('/preferences', authenticateUser(), controller.getPreferences);
router.put('/preferences', authenticateUser(), validate(schemas.preferencesSchema), controller.savePreferences);
router.delete('/history', authenticateUser(), controller.clearHistory);

module.exports = router;
