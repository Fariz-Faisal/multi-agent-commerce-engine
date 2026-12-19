/**
 * Validation for Intelligent Product Search and agent task endpoints.
 * These mirror the AI service's own Pydantic schemas (defence in depth).
 */
const { z } = require('zod');

const SORTS = ['relevance', 'price_asc', 'price_desc', 'name', 'newest'];

const slug = z.string().trim().toLowerCase().regex(/^[a-z0-9-]{1,80}$/, 'Invalid category.');
const price = z.coerce.number().min(0, 'Price cannot be negative.').max(100000000);
const textList = z.array(z.string().trim().min(1).max(60)).max(10);

/** Comma-separated query string value -> array ("Sony,JBL" -> ["Sony", "JBL"]). */
const csv = z
  .union([z.string(), z.array(z.string())])
  .transform((v) => (Array.isArray(v) ? v : v.split(',')).map((s) => s.trim()).filter(Boolean))
  .pipe(textList);

const booleanString = z
  .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
  .transform((v) => v === true || v === 'true' || v === '1');

function checkPriceOrder(data, ctx) {
  const f = data.filters || data;
  const min = f.min_price ?? f.minPrice;
  const max = f.max_price ?? f.maxPrice;
  if (min !== undefined && max !== undefined && min !== null && max !== null && min > max) {
    ctx.addIssue({ code: 'custom', path: ['minPrice'], message: 'Minimum price cannot be greater than maximum price.' });
  }
}

/** GET /api/products/search  (keyword search, query-string parameters) */
const keywordSearchQuerySchema = z
  .object({
    q: z.string().trim().max(300, 'Search text is too long.').default(''),
    category: slug.optional(),
    minPrice: price.optional(),
    maxPrice: price.optional(),
    brands: csv.optional(),
    features: csv.optional(),
    inStock: booleanString.optional(),
    sort: z.enum(SORTS).default('relevance'),
    page: z.coerce.number().int().min(1).max(500).default(1),
    limit: z.coerce.number().int().min(1).max(60).default(24),
  })
  .superRefine(checkPriceOrder)
  .refine(
    (d) => d.q || d.category || d.minPrice !== undefined || d.maxPrice !== undefined || d.brands?.length || d.features?.length,
    { message: 'Enter search text or choose at least one filter.', path: ['q'] }
  );

const filtersSchema = z
  .object({
    category: slug.nullish(),
    minPrice: price.nullish(),
    maxPrice: price.nullish(),
    brands: textList.default([]),
    features: textList.default([]),
    inStock: z.boolean().default(false),
  })
  .strict()
  .default({ brands: [], features: [], inStock: false });

/** POST /api/products/search/natural */
const naturalSearchBodySchema = z
  .object({
    query: z.string().trim().max(300, 'Search text is too long.').default(''),
    mode: z.enum(['natural', 'auto', 'keyword']).default('natural'),
    filters: filtersSchema,
    sort: z.enum(SORTS).default('relevance'),
    page: z.coerce.number().int().min(1).max(500).default(1),
    limit: z.coerce.number().int().min(1).max(60).default(24),
  })
  .strict()
  .superRefine((d, ctx) => checkPriceOrder({ filters: d.filters }, ctx))
  .refine(
    (d) =>
      d.query ||
      d.filters.category ||
      d.filters.minPrice != null ||
      d.filters.maxPrice != null ||
      d.filters.brands.length ||
      d.filters.features.length,
    { message: 'Enter a search request or choose at least one filter.', path: ['query'] }
  );

/** Input format of the product_search task type (what the AI service receives). */
const productSearchTaskInputSchema = z
  .object({
    query: z.string().trim().max(300).default(''),
    mode: z.enum(['auto', 'keyword', 'natural']).default('auto'),
    filters: z
      .object({
        category: slug.nullish(),
        min_price: price.nullish(),
        max_price: price.nullish(),
        brands: textList.default([]),
        features: textList.default([]),
        in_stock_only: z.boolean().default(false),
      })
      .strict()
      .default({ brands: [], features: [], in_stock_only: false }),
    sort: z.enum(SORTS).default('relevance'),
    limit: z.number().int().min(1).max(60).default(24),
    offset: z.number().int().min(0).max(10000).default(0),
  })
  .strict();

const createTaskSchema = z.object({
  taskType: z.string().trim().regex(/^[a-z][a-z0-9_]*$/, 'Invalid task type.'),
  input: z.record(z.string(), z.unknown()).default({}),
});

const listTasksQuerySchema = z.object({
  status: z.enum(['PENDING', 'RUNNING', 'COMPLETED', 'FAILED']).optional(),
  taskType: z.string().trim().regex(/^[a-z][a-z0-9_]*$/).optional(),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

const taskIdParamSchema = z.object({ id: z.coerce.number().int().positive('Invalid task id.') });

const facetsQuerySchema = z.object({ category: slug.optional() });

module.exports = {
  keywordSearchQuerySchema,
  naturalSearchBodySchema,
  productSearchTaskInputSchema,
  createTaskSchema,
  listTasksQuerySchema,
  taskIdParamSchema,
  facetsQuerySchema,
};
