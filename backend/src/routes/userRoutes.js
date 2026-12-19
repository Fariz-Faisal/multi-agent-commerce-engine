/**
 * /api/users  (any authenticated role)
 */
const { Router } = require('express');
const controller = require('../controllers/userController');
const { validate } = require('../middleware/validate');
const { authenticateUser } = require('../middleware/authenticate');
const schemas = require('../validators/userSchemas');

const router = Router();

router.use(authenticateUser());

router.get('/dashboard', controller.dashboard);
router.get('/profile', controller.getProfile);
router.put('/profile', validate(schemas.updateProfileSchema), controller.updateProfile);
router.put('/change-password', validate(schemas.changePasswordSchema), controller.changePassword);

module.exports = router;
