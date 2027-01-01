/**
 * Validation for Order Management (Module 7), Fraud Detection (Module 8)
 * and Sales Forecasting (Module 9).
 */
const { z } = require('zod');

const CITIES = ['Islamabad', 'Rawalpindi', 'Lahore', 'Karachi', 'Faisalabad', 'Multan', 'Peshawar', 'Quetta', 'Sialkot', 'Hyderabad'];
const CANCEL_REASONS = ['Ordered by mistake', 'Found a better price', 'Delivery takes too long', 'Other reason'];
/** Simulated test cards: no real card number is ever entered or stored. */
const TEST_CARDS = { 4242: 'approved', '0002': 'declined' };

const productIdParamSchema = z.object({ productId: z.coerce.number().int().positive() });
const orderNumberParamSchema = z.object({
  number: z.string().trim().toUpperCase().regex(/^MICE-\d{4,10}$/, 'Invalid order number.'),
});

const quantity = z.number({ error: 'Enter a quantity.' }).int('Quantity must be a whole number.')
  .min(1, 'Quantity must be at least 1.').max(10, 'At most 10 of one product per order.');

const addToCartSchema = z.object({
  productId: z.number({ error: 'Choose a product.' }).int().positive(),
  quantity: quantity.default(1),
}).strict();

const cartQuantitySchema = z.object({ quantity }).strict();

const text = (label, min, max) => z.string({ error: `${label} is required.` }).trim()
  .min(min, min === 1 ? `${label} is required.` : `${label} must be at least ${min} characters.`).max(max, `${label} is too long.`);

const checkoutSchema = z.object({
  address: z.object({
    name: text('Full name', 2, 120),
    phone: text('Phone', 1, 20).regex(/^\+?[0-9 ()-]{10,20}$/, 'Enter a valid phone number, e.g. +92 300 1234567.'),
    street: text('Street address', 5, 200),
    city: z.enum(CITIES, { error: 'Choose a city from the list.' }),
  }).strict(),
  payment: z.enum(['card', 'cod'], { error: 'Choose a payment method.' }),
  testCard: z.enum(Object.keys(TEST_CARDS), { error: 'Choose a test card.' }).optional(),
}).strict().refine((d) => d.payment !== 'card' || d.testCard, { path: ['testCard'], message: 'Choose a test card.' });

const cancelSchema = z.object({
  reason: z.enum(CANCEL_REASONS, { error: 'Choose a reason.' }).default('Other reason'),
}).strict();

const STATUS_FILTER = ['on_hold', 'placed', 'confirmed', 'shipped', 'delivered', 'cancelled'];
const listOrdersQuerySchema = z.object({
  status: z.enum(STATUS_FILTER).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

const sellerStatusSchema = z.object({
  status: z.enum(['confirmed', 'shipped', 'delivered'], { error: 'Choose the next status.' }),
}).strict();

// ------------------------------------------------------------------ Module 8
const fraudCasesQuerySchema = z.object({
  view: z.enum(['open', 'history']).default('open'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

const fraudDecisionSchema = z.object({
  decision: z.enum(['approve', 'reject'], { error: 'Choose approve or reject.' }),
  note: z.string().trim().max(500, 'The note is too long.').default(''),
}).strict();

const threshold = (label) => z.number({ error: `Enter the ${label} score.` }).int('Use a whole number.').min(1, 'Use a number from 1 to 100.').max(100, 'Use a number from 1 to 100.');
const fraudSettingsSchema = z.object({
  review: threshold('review'),
  alert: threshold('alert'),
}).strict().refine((d) => d.review < d.alert, { path: ['review'], message: 'The review score must be lower than the alert score.' });

/** Input of the fraud_check task type (what the AI service receives). */
const fraudTaskInputSchema = z.object({
  order: z.object({
    total: z.number().positive(),
    item_count: z.number().int().min(1),
    max_quantity: z.number().int().min(1),
    max_quantity_unit_price: z.number().min(0),
    payment_method: z.enum(['card', 'cod']),
    hour: z.number().int().min(0).max(23),
    time: z.string().max(5).optional(),
    city: z.string().min(1).max(60),
  }).strict(),
  customer: z.object({
    account_age_hours: z.number().min(0),
    previous_orders: z.number().int().min(0),
    previous_average: z.number().min(0).nullable(),
    previous_cities: z.array(z.string()).max(20),
    night_orders_before: z.number().int().min(0),
    failed_payments_last_hour: z.number().int().min(0),
    failed_payments_minutes: z.number().min(0).nullable(),
  }).strict(),
  address: z.object({ other_accounts: z.number().int().min(0) }).strict(),
  platform: z.object({ order_count: z.number().int().min(0), log_mean: z.number().nullable(), log_std: z.number().min(0).nullable() }).strict(),
  thresholds: z.object({ review: z.number().int(), alert: z.number().int() }).strict(),
  order_number: z.string().max(20).optional(),
}).strict();

// ------------------------------------------------------------------ Module 9
const forecastQuerySchema = z.object({
  productId: z.coerce.number().int().positive().optional(),
  months: z.coerce.number().int().min(1).max(6).default(3),
});

const forecastTaskInputSchema = z.object({
  months: z.array(z.string().regex(/^\d{4}-\d{2}$/)).min(12).max(60),
  products: z.array(z.object({ id: z.number().int().positive(), name: z.string().min(1).max(200), units: z.array(z.number().min(0)) }).strict()).min(1).max(500),
  horizon: z.number().int().min(1).max(6),
  product_id: z.number().int().positive().optional(),
}).strict();

module.exports = {
  CITIES, CANCEL_REASONS, TEST_CARDS,
  productIdParamSchema, orderNumberParamSchema, addToCartSchema, cartQuantitySchema, checkoutSchema, cancelSchema,
  listOrdersQuerySchema, sellerStatusSchema,
  fraudCasesQuerySchema, fraudDecisionSchema, fraudSettingsSchema, fraudTaskInputSchema,
  forecastQuerySchema, forecastTaskInputSchema,
};
