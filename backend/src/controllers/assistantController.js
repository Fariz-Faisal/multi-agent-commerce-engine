/**
 * AI Shopping Assistant endpoints (Module 6). Each message runs as an agent
 * task; the conversation and its memory are stored here.
 */
const AppError = require('../utils/AppError');
const chatModel = require('../models/chatModel');
const preferenceModel = require('../models/preferenceModel');
const taskService = require('../orchestration/taskService');

async function getConversation(id, user) {
  const conversation = await chatModel.findConversation(id, user?.id);
  if (!conversation) throw AppError.notFound('This conversation does not exist.');
  return conversation;
}

/** POST /api/assistant/messages */
async function sendMessage(req, res) {
  const { message, conversationId, productId } = req.validated.body;
  const conversation = conversationId ? await getConversation(conversationId, req.user) : null;
  const context = conversation?.context ?? {};

  const { task, output, degraded } = await taskService.runTask({
    user: req.user,
    taskType: 'shopping_assistant',
    input: {
      message,
      context,
      product_id: productId ?? null,
      signals: req.user ? await preferenceModel.signals(req.user.id) : undefined,
    },
  });
  if (!output) throw new AppError(502, 'ASSISTANT_FAILED', 'The assistant could not answer. Please try again.');

  const saved = await chatModel.saveExchange({
    conversationId,
    userId: req.user?.id,
    message,
    reply: output.reply,
    payload: {
      intent: output.intent, products: output.products, comparison: output.comparison, quickReplies: output.quickReplies, degraded,
    },
    context: output.context ?? context, // basic mode keeps the earlier memory
    taskId: task.id,
  });
  if (!saved) throw AppError.notFound('This conversation does not exist.');
  res.status(201).json({ success: true, data: saved });
}

/** GET /api/assistant/conversations */
async function listConversations(req, res) {
  res.json({ success: true, data: { conversations: await chatModel.list(req.user.id) } });
}

/** GET /api/assistant/conversations/:id */
async function conversation(req, res) {
  const { id, title } = await getConversation(req.validated.params.id, req.user);
  res.json({ success: true, data: { conversation: { id, title, messages: await chatModel.messages(id) } } });
}

/** DELETE /api/assistant/conversations/:id */
async function removeConversation(req, res) {
  if (!(await chatModel.remove(req.validated.params.id, req.user.id))) throw AppError.notFound('This conversation does not exist.');
  res.json({ success: true, message: 'Conversation deleted.' });
}

module.exports = { sendMessage, listConversations, conversation, removeConversation };
