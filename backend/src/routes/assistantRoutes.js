/**
 * /api/assistant  (Module 6: AI Shopping Assistant)
 * Guests may chat; saved conversations need an account.
 */
const { Router } = require('express');
const controller = require('../controllers/assistantController');
const { validate } = require('../middleware/validate');
const { authenticateUser, optionalAuthentication } = require('../middleware/authenticate');
const { assistantLimiter } = require('../middleware/rateLimit');
const schemas = require('../validators/assistantSchemas');

const router = Router();
const conversationId = validate(schemas.conversationParamSchema, 'params');

router.post('/messages', assistantLimiter, optionalAuthentication(), validate(schemas.sendMessageSchema), controller.sendMessage);
router.get('/conversations', authenticateUser(), controller.listConversations);
router.get('/conversations/:id', optionalAuthentication(), conversationId, controller.conversation);
router.delete('/conversations/:id', authenticateUser(), conversationId, controller.removeConversation);

module.exports = router;
