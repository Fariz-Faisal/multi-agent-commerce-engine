/**
 * Order Management (Module 7).
 *
 * Checkout, in this order:
 *   1. read the cart; prices always come from the database, never the browser
 *   2. a declined test card is recorded as a failed payment and no order is made
 *   3. one transaction: lock the products, check stock, create the order and
 *      its items, reduce stock, record the payment and the first status,
 *      record 'purchase' interactions (used by Smart Recommendations), empty the cart
 *   4. Fraud Detection scores the order and may put it on hold
 *
 * Status lifecycle: placed -> confirmed -> shipped -> delivered (seller)
 *                   placed / confirmed / on_hold -> cancelled (customer)
 */
const db = require('../config/db');
const AppError = require('../utils/AppError');
const orderModel = require('../models/orderModel');
const fraudService = require('./fraudService');
const { TEST_CARDS } = require('../validators/orderSchemas');

const DELIVERY_FEE = 250;
const NEXT_STATUS = { placed: 'confirmed', confirmed: 'shipped', shipped: 'delivered' };
const STATUS_NOTE = {
  confirmed: 'Confirmed by the seller.',
  shipped: 'Handed to the courier.',
  delivered: 'Delivered to the customer.',
};

function totals(lines) {
  const subtotal = Math.round(lines.reduce((t, l) => t + l.price * l.quantity, 0) * 100) / 100;
  const deliveryFee = lines.length ? DELIVERY_FEE : 0;
  return { subtotal, deliveryFee, total: subtotal + deliveryFee };
}

async function getCart(userId) {
  const items = await orderModel.cartItems(userId);
  return { items, ...totals(items.filter((i) => i.available)), deliveryFeeRule: `Rs ${DELIVERY_FEE} per order` };
}

async function checkout(user, { address, payment, testCard }) {
  const cart = await orderModel.cartItems(user.id);
  if (!cart.length) throw AppError.badRequest('Your cart is empty.');
  const unavailable = cart.filter((i) => !i.available || i.quantity > i.stockQuantity);
  if (unavailable.length) {
    throw new AppError(409, 'OUT_OF_STOCK', 'Some products are no longer available in this quantity.',
      unavailable.map((i) => ({ field: `product.${i.productId}`, message: `${i.name}: ${i.available ? `only ${i.stockQuantity} left` : 'not available'}.` })));
  }

  if (payment === 'card' && TEST_CARDS[testCard] === 'declined') {
    await orderModel.recordPayment(null, { customerId: user.id, method: 'card', status: 'failed', amount: totals(cart).total, cardLast4: testCard });
    throw new AppError(402, 'PAYMENT_DECLINED', 'The test card was declined. No order was created and nothing was charged.');
  }

  const order = await db.withTransaction(async (client) => {
    const locked = await orderModel.lockProducts(client, cart.map((i) => i.productId));
    const byId = Object.fromEntries(locked.map((p) => [p.id, p]));
    const lines = cart.map((i) => ({ ...i, product: byId[i.productId] }));
    const short = lines.filter((l) => !l.product || l.product.status !== 'published' || l.product.stock_quantity < l.quantity);
    if (short.length) throw new AppError(409, 'OUT_OF_STOCK', 'Another customer just bought the last units. Please check your cart.');

    const items = lines.map((l) => ({ productId: l.productId, sellerId: l.product.seller_id, name: l.product.name, unitPrice: l.product.price, quantity: l.quantity }));
    const sums = totals(items.map((i) => ({ price: i.unitPrice, quantity: i.quantity })));
    const created = await orderModel.createOrder(client, { customerId: user.id, paymentMethod: payment, address, ...sums });
    await orderModel.addItems(client, created.id, items);
    await orderModel.changeStock(client, items, -1);
    await orderModel.recordPayment(client, {
      orderId: created.id, customerId: user.id, method: payment,
      status: payment === 'card' ? 'paid' : 'pending', amount: sums.total, cardLast4: payment === 'card' ? testCard : null,
    });
    await orderModel.addHistory(client, created.id, 'placed', 'Order placed by the customer.', user.id);
    await orderModel.recordPurchases(client, user.id, items);
    await orderModel.clearCart(user.id, client);
    return created;
  });

  const fraud = await fraudService.assessOrder(order, user);
  return { number: order.order_number, held: fraud.held };
}

/** A customer sees only their own orders; administrators see every order. */
async function getForCustomer(user, number) {
  const order = await orderModel.findByNumber(number);
  if (!order || (user.role !== 'admin' && order.customer.id !== user.id)) throw AppError.notFound('Order not found.');
  return hideFraudDetails(order);
}

/** Customers are told an order is being checked, never its score. */
function hideFraudDetails(order) {
  return { ...order, fraud: undefined, underReview: order.status === 'on_hold' };
}

async function cancel(user, number, { reason }) {
  return db.withTransaction(async (client) => {
    const order = await orderModel.findByNumber(number, client);
    if (!order || order.customer.id !== user.id) throw AppError.notFound('Order not found.');
    if (!['placed', 'confirmed', 'on_hold'].includes(order.status)) {
      throw AppError.conflict(`An order that is ${order.status} can no longer be cancelled.`, 'CANNOT_CANCEL');
    }
    await orderModel.setStatus(client, order.id, 'cancelled', { cancelReason: reason });
    await orderModel.changeStock(client, order.items, +1);
    await orderModel.updatePayment(client, order.id, ['paid'], 'refunded');
    await orderModel.updatePayment(client, order.id, ['pending'], 'not_charged');
    await orderModel.addHistory(client, order.id, 'cancelled', `Cancelled by the customer: ${reason}.`, user.id);
  });
}

/** Sellers move their orders one step forward; administrators may move any order. */
async function advance(user, number, { status }) {
  return db.withTransaction(async (client) => {
    const order = await orderModel.findByNumber(number, client);
    const ownsItem = order && (user.role === 'admin' || order.items.some((i) => i.sellerId === user.id));
    if (!ownsItem) throw AppError.notFound('Order not found.');
    if (order.status === 'on_hold') throw AppError.conflict('This order is held for a fraud review.', 'ORDER_ON_HOLD');
    if (NEXT_STATUS[order.status] !== status) {
      throw AppError.conflict(`An order that is ${order.status} cannot be marked as ${status}.`, 'INVALID_STATUS_CHANGE');
    }
    await orderModel.setStatus(client, order.id, status);
    if (status === 'delivered') await orderModel.updatePayment(client, order.id, ['pending'], 'paid');
    await orderModel.addHistory(client, order.id, status, STATUS_NOTE[status], user.id);
    return status;
  });
}

module.exports = { DELIVERY_FEE, getCart, checkout, getForCustomer, hideFraudDetails, cancel, advance };
