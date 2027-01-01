/**
 * Validation for Product Management (Module 4).
 * A draft needs only a name, category and price. publishIssues() holds the
 * stricter rules a listing must meet before customers can see it.
 */
const { z } = require('zod');

const name = z.string({ error: 'Product name is required.' }).trim()
  .min(3, 'Product name must be at least 3 characters.').max(200, 'Product name is too long.');
const price = z.number({ error: 'Enter a price.' }).min(1, 'Price must be at least Rs 1.').max(100000000, 'Price is too high.')
  .transform((v) => Math.round(v * 100) / 100);
const stock = z.number({ error: 'Enter the stock quantity.' }).int('Stock must be a whole number.')
  .min(0, 'Stock cannot be negative.').max(1000000, 'Stock is too high.');
const categorySlug = z.string({ error: 'Choose a category.' }).trim().toLowerCase().regex(/^[a-z0-9-]{1,80}$/, 'Choose a category.');

const listingSchema = z.object({
  name,
  category: categorySlug,
  price,
  brand: z.string().trim().max(80, 'Brand is too long.').default(''),
  description: z.string().trim().max(5000, 'Description is too long.').default(''),
  features: z.array(z.string().trim().toLowerCase().min(1).max(60)).max(15, 'Add at most 15 features.').default([])
    .transform((list) => [...new Set(list)]),
  specifications: z.record(z.string(), z.unknown()).default({}),
  stockQuantity: stock.default(0),
  isAvailable: z.boolean().default(true),
}).strict();

const inventorySchema = z.object({
  price: price.optional(),
  stockQuantity: stock.optional(),
  isAvailable: z.boolean().optional(),
}).strict().refine((d) => Object.keys(d).length > 0, { message: 'Provide a price, stock quantity or availability.' });

const listListingsQuerySchema = z.object({
  status: z.enum(['draft', 'published']).optional(),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

const dbId = z.coerce.number().int().positive('Invalid id.').max(2147483647, 'Invalid id.');
const productIdParamSchema = z.object({ id: dbId });
const imageParamSchema = z.object({ id: dbId, imageId: dbId });

const categorySchema = z.object({
  name: z.string({ error: 'Category name is required.' }).trim().min(2, 'Use at least 2 characters.').max(80)
    .regex(/[A-Za-z0-9]/, 'Use at least one letter or number.'),
  description: z.string().trim().max(500).default(''),
}).strict();

const MIN_DESCRIPTION = 20;
const MIN_SPECIFICATIONS = 2;

/** Everything that still prevents a listing from being published. */
function publishIssues(listing) {
  const issues = [];
  if (!listing.brand) issues.push({ field: 'brand', message: 'Add the brand.' });
  if ((listing.description || '').length < MIN_DESCRIPTION) {
    issues.push({ field: 'description', message: `Write a description of at least ${MIN_DESCRIPTION} characters.` });
  }
  if (Object.keys(listing.specifications || {}).length < MIN_SPECIFICATIONS) {
    issues.push({ field: 'specifications', message: `Fill in at least ${MIN_SPECIFICATIONS} specifications.` });
  }
  return issues;
}

module.exports = {
  listingSchema, inventorySchema, listListingsQuerySchema, productIdParamSchema, imageParamSchema, categorySchema, publishIssues,
};
