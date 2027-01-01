/**
 * /api/admin  (administrator role only)
 */
const { Router } = require('express');
const controller = require('../controllers/adminController');
const { validate } = require('../middleware/validate');
const { authenticateUser } = require('../middleware/authenticate');
const { requireRole } = require('../middleware/requireRole');
const schemas = require('../validators/userSchemas');
const listingController = require('../controllers/listingController');
const listingSchemas = require('../validators/listingSchemas');

const router = Router();

router.use(authenticateUser(), requireRole('admin'));

router.get('/users', validate(schemas.listUsersQuerySchema, 'query'), controller.listUsers);
router.get('/users/stats', controller.userStats);
router.patch(
  '/users/:id/status',
  validate(schemas.userIdParamSchema, 'params'),
  validate(schemas.updateStatusSchema),
  controller.updateUserStatus
);
router.patch(
  '/users/:id/role',
  validate(schemas.userIdParamSchema, 'params'),
  validate(schemas.updateRoleSchema),
  controller.updateUserRole
);

// Product categories (Module 4)
router.post('/categories', validate(listingSchemas.categorySchema), listingController.createCategory);
router.put(
  '/categories/:id',
  validate(listingSchemas.productIdParamSchema, 'params'),
  validate(listingSchemas.categorySchema),
  listingController.updateCategory
);
router.delete('/categories/:id', validate(listingSchemas.productIdParamSchema, 'params'), listingController.deleteCategory);

module.exports = router;
