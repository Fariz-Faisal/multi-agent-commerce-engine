/**
 * Validation for the AI Shopping Assistant (Module 6).
 */
const { z } = require('zod');
const { signalsSchema } = require('./recommendationSchemas');

const message = z.string({ error: 'Write a message.' }).trim().min(1, 'Write a message.').max(500, 'The message is too long (500 characters at most).');

const sendMessageSchema = z.object({
  message,
  conversationId: z.uuid('Invalid conversation.').nullish(),
  productId: z.number().int().positive().max(2147483647).nullish(), // the product page the chat was opened from
}).strict();

const conversationParamSchema = z.object({ id: z.uuid('Invalid conversation.') });

/** Input format of the shopping_assistant task type (what the AI service receives). */
const assistantTaskInputSchema = z.object({
  message,
  context: z.record(z.string(), z.unknown()).default({}),
  product_id: z.number().int().positive().nullish(),
  signals: signalsSchema,
}).strict();

module.exports = { sendMessageSchema, conversationParamSchema, assistantTaskInputSchema };
