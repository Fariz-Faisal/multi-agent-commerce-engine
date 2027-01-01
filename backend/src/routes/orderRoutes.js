/**
 * Order Management (Module 7), Fraud Detection (Module 8), Sales Forecasting (Module 9)
 *
 *   /api/cart              customers: the cart
 *   /api/orders            customers: checkout, own orders, cancel
 *   /api/seller/orders     sellers: orders for their products; administrators: all
 *   /api/seller/forecast   sellers and administrators: demand forecast
 *   /api/admin/payments    administrators: simulated payment records
 *   /api/admin/fraud       administrators: review queue, decisions, thresholds
 */
const { Router } = require('express');
const orders = require('../controllers/orderController');
const fraud = require('../controllers/fraudController');
const forecast = require('../controllers/forecastController');
const { validate } = require('../middleware/validate');
const { authenticateUser } = require('../middleware/authenticate');
const { requireRole } = require('../middleware/requireRole');
const { checkoutLimiter } = require('../middleware/rateLimit');
const s = require('../validators/orderSchemas');

const productId = validate(s.productIdParamSchema, 'params');
const orderNumber = validate(s.orderNumberParamSchema, 'params');
const listQuery = validate(s.listOrdersQuerySchema, 'query');

const cart = Router();
cart.use(authenticateUser(), requireRole('customer'));
cart.get('/', orders.getCart);
cart.post('/items', validate(s.addToCartSchema), orders.addToCart);
cart.patch('/items/:productId', productId, validate(s.cartQuantitySchema), orders.setQuantity);
cart.delete('/items/:productId', productId, orders.removeFromCart);

const customer = Router();
customer.use(authenticateUser(), requireRole('customer'));
customer.post('/', checkoutLimiter, validate(s.checkoutSchema), orders.checkout);
customer.get('/', listQuery, orders.myOrders);
customer.get('/:number', orderNumber, orders.myOrder);
customer.post('/:number/cancel', orderNumber, validate(s.cancelSchema), orders.cancel);

const seller = Router();
seller.use(authenticateUser(), requireRole('seller', 'admin'));
seller.get('/orders', listQuery, orders.sellerOrders);
seller.post('/orders/:number/status', orderNumber, validate(s.sellerStatusSchema), orders.advance);
seller.get('/forecast', validate(s.forecastQuerySchema, 'query'), forecast.forecast);

const admin = Router();
admin.use(authenticateUser(), requireRole('admin'));
admin.get('/payments', listQuery, orders.payments);
admin.get('/fraud/cases', validate(s.fraudCasesQuerySchema, 'query'), fraud.cases);
admin.get('/fraud/cases/:number', orderNumber, fraud.getCase);
admin.post('/fraud/cases/:number/decision', orderNumber, validate(s.fraudDecisionSchema), fraud.decide);
admin.get('/fraud/settings', fraud.getSettings);
admin.put('/fraud/settings', validate(s.fraudSettingsSchema), fraud.saveSettings);

module.exports = { cart, customer, seller, admin };
