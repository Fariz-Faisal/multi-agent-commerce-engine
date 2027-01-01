/**
 * Order Management (Module 7): cart, checkout, customer orders, seller
 * orders and the administrators' payment records.
 */
const AppError = require('../utils/AppError');
const orderModel = require('../models/orderModel');
const productModel = require('../models/productModel');
const orderService = require('../services/orderService');
const { CITIES, CANCEL_REASONS } = require('../validators/orderSchemas');

const page = (query, total) => ({ page: query.page, pageSize: query.pageSize, total });

// ------------------------------------------------------------------ cart
async function getCart(req, res) {
  res.json({ success: true, data: { ...(await orderService.getCart(req.user.id)), cities: CITIES } });
}

async function addToCart(req, res) {
  const { productId, quantity } = req.validated.body;
  const product = await productModel.findPublished(productId);
  if (!product) throw AppError.notFound('Product not found.');
  if (product.stockQuantity < 1) throw AppError.conflict('This product is out of stock.', 'OUT_OF_STOCK');
  await orderModel.addToCart(req.user.id, productId, quantity);
  res.status(201).json({ success: true, message: `${product.name} was added to your cart.`, data: await orderService.getCart(req.user.id) });
}

async function setQuantity(req, res) {
  if (!(await orderModel.setCartQuantity(req.user.id, req.validated.params.productId, req.validated.body.quantity))) {
    throw AppError.notFound('This product is not in your cart.');
  }
  res.json({ success: true, data: await orderService.getCart(req.user.id) });
}

async function removeFromCart(req, res) {
  await orderModel.removeFromCart(req.user.id, req.validated.params.productId);
  res.json({ success: true, data: await orderService.getCart(req.user.id) });
}

// ------------------------------------------------------------------ customer orders
async function checkout(req, res) {
  const result = await orderService.checkout(req.user, req.validated.body);
  res.status(201).json({
    success: true,
    message: result.held ? 'Your order was placed and is being checked before it is sent.' : 'Your order was placed.',
    data: { order: await orderService.getForCustomer(req.user, result.number) },
  });
}

async function myOrders(req, res) {
  const query = req.validated.query;
  const { total, orders } = await orderModel.list({ customerId: req.user.id, ...query });
  res.json({ success: true, data: { orders: orders.map(orderService.hideFraudDetails), ...page(query, total), cancelReasons: CANCEL_REASONS } });
}

async function myOrder(req, res) {
  res.json({ success: true, data: { order: await orderService.getForCustomer(req.user, req.validated.params.number), cancelReasons: CANCEL_REASONS } });
}

async function cancel(req, res) {
  await orderService.cancel(req.user, req.validated.params.number, req.validated.body);
  res.json({ success: true, message: 'The order was cancelled.', data: { order: await orderService.getForCustomer(req.user, req.validated.params.number) } });
}

// ------------------------------------------------------------------ sellers
async function sellerOrders(req, res) {
  const query = req.validated.query;
  const sellerId = req.user.role === 'admin' ? null : req.user.id;
  const [{ total, orders }, counts] = await Promise.all([orderModel.list({ sellerId, ...query }), orderModel.statusCounts(sellerId)]);
  // A seller sees only the lines of their own products.
  const own = req.user.role === 'admin' ? orders : orders.map((o) => ({ ...o, items: o.items.filter((i) => i.sellerId === req.user.id), fraud: o.fraud && { reviewStatus: o.fraud.reviewStatus } }));
  res.json({ success: true, data: { orders: own, counts, ...page(query, total) } });
}

async function advance(req, res) {
  const status = await orderService.advance(req.user, req.validated.params.number, req.validated.body);
  res.json({ success: true, message: `${req.validated.params.number} is now ${status}.`, data: { status } });
}

// ------------------------------------------------------------------ administrators
async function payments(req, res) {
  const query = req.validated.query;
  const { total, payments: rows, summary } = await orderModel.listPayments(query);
  res.json({ success: true, data: { payments: rows, summary, ...page(query, total) } });
}

module.exports = { getCart, addToCart, setQuantity, removeFromCart, checkout, myOrders, myOrder, cancel, sellerOrders, advance, payments };
