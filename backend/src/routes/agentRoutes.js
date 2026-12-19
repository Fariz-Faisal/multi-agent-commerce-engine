/**
 * /api/agents  (Module 2: AI Agent Coordination) - administrators only.
 * Customers and sellers never see agent internals.
 */
const { Router } = require('express');
const controller = require('../controllers/agentController');
const { validate } = require('../middleware/validate');
const { authenticateUser } = require('../middleware/authenticate');
const { requireRole } = require('../middleware/requireRole');
const schemas = require('../validators/searchSchemas');

const router = Router();

router.use(authenticateUser(), requireRole('admin'));

router.get('/status', controller.status);
router.post('/tasks', validate(schemas.createTaskSchema), controller.createTask);
router.get('/tasks', validate(schemas.listTasksQuerySchema, 'query'), controller.listTasks);
router.get('/tasks/:id', validate(schemas.taskIdParamSchema, 'params'), controller.getTask);
router.get('/tasks/:id/steps', validate(schemas.taskIdParamSchema, 'params'), controller.getTaskSteps);

module.exports = router;
