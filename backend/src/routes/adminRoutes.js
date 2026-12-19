/**
 * /api/admin  (administrator role only)
 */
const { Router } = require('express');
const controller = require('../controllers/adminController');
const { validate } = require('../middleware/validate');
const { authenticateUser } = require('../middleware/authenticate');
const { requireRole } = require('../middleware/requireRole');
const schemas = require('../validators/userSchemas');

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

module.exports = router;
