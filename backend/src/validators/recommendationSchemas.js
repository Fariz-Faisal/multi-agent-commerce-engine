/**
 * Validation for Smart Recommendations (Module 5).
 */
const { z } = require('zod');

const limit = (fallback) => z.coerce.number().int().min(1).max(24).default(fallback);
const names = (max) => z.array(z.string().trim().min(1).max(80)).max(max, `Choose at most ${max}.`).default([]).transform((v) => [...new Set(v)]);

const recommendationQuerySchema = z.object({ limit: limit(8) });

const preferencesSchema = z.object({
  categories: names(20),
  brands: names(20),
  maxPrice: z.number({ error: 'Enter a number.' }).positive('The budget must be more than 0.').max(100000000).nullable().default(null),
}).strict();

const signalsSchema = z.object({
  interactions: z.array(z.object({
    product_id: z.number().int().positive(), type: z.enum(['view', 'purchase']), age_days: z.number().min(0).max(3650),
  }).strict()).max(100).default([]),
  searches: z.array(z.string().max(300)).max(20).default([]),
  preferences: z.object({
    categories: z.array(z.string().max(80)).max(20).default([]),
    brands: z.array(z.string().max(80)).max(20).default([]),
    max_price: z.number().positive().nullable().default(null),
  }).strict().default({ categories: [], brands: [], max_price: null }),
}).strict().default({ interactions: [], searches: [], preferences: { categories: [], brands: [], max_price: null } });

/** Input format of the recommendations task type (what the AI service receives). */
const recommendationTaskInputSchema = z.object({
  mode: z.enum(['personal', 'similar']).default('personal'),
  product_id: z.number().int().positive().nullish(),
  signals: signalsSchema,
  limit: z.number().int().min(1).max(24).default(8),
}).strict().refine((d) => d.mode !== 'similar' || d.product_id, { message: 'A product is required for similar products.', path: ['product_id'] });

module.exports = { recommendationQuerySchema, preferencesSchema, signalsSchema, recommendationTaskInputSchema };
