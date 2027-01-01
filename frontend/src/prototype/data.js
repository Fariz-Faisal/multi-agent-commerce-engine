/**
 * SAMPLE DATA for the screens of Modules 7 to 12 (interface design only).
 * There is no backend for these modules yet. Every figure on those screens is
 * calculated from the small data set below, so totals agree between screens.
 */
export const TODAY = new Date('2026-12-19T15:30:00');

const list = [
  // id, name, brand, category, price, unit cost, units in an average month, stock, yearly growth, competitor prices
  [21, 'Acer Nitro V 15', 'Acer', 'laptops', 189999, 168000, 14, 18, 0.22, [184500, 192000, 187900]],
  [13, 'Oppo Reno 13 F', 'Oppo', 'smartphones', 89999, 78500, 31, 12, 0.18, [91500, 93999, 92000]],
  [65, 'Samsung Galaxy Tab A9+', 'Samsung', 'tablets', 54999, 47200, 22, 30, 0.1, [53999, 55500, 54500]],
  [101, 'Haier 32 inch HD LED Android TV', 'Haier', 'televisions', 44999, 38900, 18, 40, 0.04, [43500, 44900, 42999]],
  [77, 'Canon EOS 2000D', 'Canon', 'cameras', 149999, 131000, 4, 12, -0.25, [142000, 145500, 139999]],
  [85, 'Fujifilm Instax Mini 12', 'Fujifilm', 'cameras', 24999, 20300, 19, 9, 0.3, [26500, 25999, 27000]],
  [37, 'JBL Tune 520BT', 'JBL', 'headphones', 12999, 10100, 58, 50, 0.15, [13200, 12800, 13500]],
  [117, 'Logitech G502 HERO Gaming Mouse', 'Logitech', 'gaming', 12999, 10400, 26, 35, 0.08, [12500, 13400, 12999]],
  [53, 'Xiaomi Redmi Watch 5 Active', 'Xiaomi', 'smartwatches', 8999, 7100, 44, 70, 0.12, [8799, 9200, 8999]],
  [41, 'Audionic Airbud 625', 'Audionic', 'headphones', 3999, 2900, 21, 120, -0.2, [3500, 3699, 3450]],
];
export const STORES = ['Store A', 'Store B', 'Store C'];
export const MONTHS = ['Dec 2025', 'Jan 2026', 'Feb 2026', 'Mar 2026', 'Apr 2026', 'May 2026', 'Jun 2026', 'Jul 2026', 'Aug 2026', 'Sep 2026', 'Oct 2026', 'Nov 2026'];
export const NEXT_MONTHS = ['Dec 2026', 'Jan 2027', 'Feb 2027', 'Mar 2027', 'Apr 2027', 'May 2027'];
/** Seasonal index per calendar month, January first (average about 1). */
export const SEASON = [0.88, 0.86, 1.12, 0.95, 0.92, 1.05, 0.9, 1.0, 0.94, 0.98, 1.3, 1.1];
const calendar = (i) => (11 + i) % 12; // index 0 is December
const wobble = (id, i) => 1 + 0.07 * Math.sin(i * 1.9 + 0.6) + 0.06 * Math.sin(id * 1.7 + i * 2.3);

export const PRODUCTS = list.map(([id, name, brand, category, price, cost, base, stock, growth, competitors]) => {
  const trend = (i) => 1 + growth * ((i - 5.5) / 12);
  const expected = (i) => base * trend(i) * SEASON[calendar(i)];
  return {
    id, name, brand, category, price, cost, stock, growth, competitors, imageUrl: `/images/products/${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")}.svg`,
    sales: MONTHS.map((_, i) => Math.max(1, Math.round(expected(i) * wobble(id, i)))),
    predicted: MONTHS.map((_, i) => Math.max(1, Math.round(expected(i)))),
    forecast: NEXT_MONTHS.map((_, i) => Math.max(1, Math.round(expected(12 + i)))),
  };
});
export const productById = (id) => PRODUCTS.find((p) => p.id === Number(id));
export const sum = (values) => values.reduce((a, b) => a + b, 0);

/** Monthly totals over the chosen products. */
export const unitsByMonth = (products, key = 'sales') => products[0][key].map((_, i) => sum(products.map((p) => p[key][i])));
export const revenueByMonth = (products) => MONTHS.map((_, i) => sum(products.map((p) => p.sales[i] * p.price)));

// ---------------------------------------------------------------- inventory (Module 11)
export const LEAD_DAYS = 10;
export const SAFETY_DAYS = 7;
export const COVER_DAYS = 30;
export function stockPlan(p) {
  const daily = p.forecast[0] / 31;
  const cover = Math.floor(p.stock / daily);
  const reorderPoint = Math.ceil(daily * (LEAD_DAYS + SAFETY_DAYS));
  const reorder = p.stock <= reorderPoint ? Math.ceil(daily * (LEAD_DAYS + SAFETY_DAYS + COVER_DAYS)) - p.stock : 0;
  const status = p.stock <= daily * LEAD_DAYS ? 'critical' : p.stock <= reorderPoint ? 'low' : cover > 90 ? 'excess' : 'healthy';
  return { daily, cover, reorderPoint, reorder, status };
}

// ---------------------------------------------------------------- pricing (Module 12)
const round = (v) => Math.round(v / 50) * 50;
export function pricePlan(p) {
  const average = sum(p.competitors) / p.competitors.length;
  const { cover, status } = stockPlan(p);
  const factors = [{ label: 'Competitor prices', detail: `The average of ${p.competitors.length} stores is Rs ${Math.round(average).toLocaleString('en-PK')}.`, effect: round((average - p.price) * 0.7) }];
  const demand = p.growth >= 0.15 ? 0.01 : p.growth < 0 ? -0.015 : 0;
  factors.push({ label: 'Demand', detail: `Demand is ${p.growth >= 0 ? 'growing' : 'falling'} by ${Math.abs(p.growth * 100).toFixed(0)}% a year.`, effect: round(p.price * demand) });
  const stock = status === 'excess' ? -0.02 : status === 'critical' ? 0.005 : 0;
  factors.push({ label: 'Stock level', detail: `The stock lasts about ${cover} days.`, effect: round(p.price * stock) });
  const floor = Math.ceil(p.cost * 1.05);
  const wanted = p.price + sum(factors.map((f) => f.effect));
  const recommended = Math.max(wanted, floor);
  if (recommended !== wanted) factors.push({ label: 'Minimum margin', detail: 'The price stays at least 5% above your cost.', effect: recommended - wanted });
  return { average, factors, floor, recommended, change: (recommended - p.price) / p.price };
}

// ---------------------------------------------------------------- orders (Module 7)
export const ORDER_STEPS = ['Placed', 'Confirmed', 'Shipped', 'Delivered'];
export const PAYMENT = { card: 'Test card', cod: 'Cash on delivery' };
export const DELIVERY_FEE = 250;
const address = { name: 'Demo Customer', phone: '+92 300 1234567', street: 'House 12, Street 4, F-8/3', city: 'Islamabad' };
const order = (number, placedAt, status, payment, items, customer = 'Demo Customer', city = 'Islamabad') => ({
  number, placedAt, status, payment, customer, address: { ...address, name: customer, city },
  items: items.map(([id, quantity]) => ({ product: productById(id), quantity })),
});
export const ORDERS = [
  order('MICE-10482', '2026-12-18T11:20:00', 'Shipped', 'card', [[37, 1], [117, 1]]),
  order('MICE-10455', '2026-12-12T18:05:00', 'Delivered', 'cod', [[65, 1]]),
  order('MICE-10397', '2026-11-27T09:40:00', 'Delivered', 'card', [[53, 2], [41, 1]]),
  order('MICE-10361', '2026-11-19T20:15:00', 'Cancelled', 'card', [[101, 1]]),
];
export const SELLER_ORDERS = [
  order('MICE-10491', '2026-12-19T14:02:00', 'Placed', 'card', [[13, 3]], 'Bilal Ahmed', 'Karachi'),
  order('MICE-10490', '2026-12-19T12:47:00', 'Placed', 'cod', [[37, 2]], 'Sana Tariq', 'Lahore'),
  order('MICE-10488', '2026-12-19T10:31:00', 'Confirmed', 'card', [[21, 1], [117, 1]], 'Hamza Ali', 'Rawalpindi'),
  order('MICE-10486', '2026-12-18T19:55:00', 'Confirmed', 'cod', [[85, 1]], 'Ayesha Noor', 'Islamabad'),
  ORDERS[0],
  order('MICE-10479', '2026-12-17T16:12:00', 'Shipped', 'card', [[65, 1]], 'Usman Raza', 'Faisalabad'),
  order('MICE-10471', '2026-12-16T13:08:00', 'Delivered', 'cod', [[53, 1]], 'Maria Khan', 'Peshawar'),
];
export const orderTotals = (items) => {
  const subtotal = sum(items.map((i) => i.product.price * i.quantity));
  return { subtotal, delivery: items.length ? DELIVERY_FEE : 0, total: subtotal + (items.length ? DELIVERY_FEE : 0) };
};

// ---------------------------------------------------------------- fraud (Module 8)
export const THRESHOLDS = { review: 40, alert: 70 };
const check = (label, points, detail) => ({ label, points, detail });
export const CASES = [
  { order: SELLER_ORDERS[0], status: 'open', accountAge: '2 hours', checks: [
    check('Order value', 25, 'Rs 270,247 is far above the usual order value.'), check('New account', 20, 'The account was created 2 hours before the order.'),
    check('Several payment attempts', 22, '4 failed attempts in 6 minutes before this one.'), check('Quantity', 15, '3 units of the same phone in one order.'),
    check('Delivery address', 0, 'The address has not been used by other accounts.')] },
  { order: order('MICE-10484', '2026-12-18T15:26:00', 'Placed', 'card', [[21, 2]], 'Imran Shah', 'Multan'), status: 'open', accountAge: '1 day', checks: [
    check('Order value', 25, 'Rs 380,248 is far above the usual order value.'), check('New account', 18, 'The account was created 1 day before the order.'),
    check('Delivery address', 30, 'The same address was used by 3 other accounts this week.'), check('Quantity', 5, '2 units of the same laptop.'),
    check('Several payment attempts', 0, 'Paid on the first attempt.')] },
  { order: order('MICE-10476', '2026-12-17T02:44:00', 'Placed', 'card', [[77, 1]], 'Adeel Iqbal', 'Quetta'), status: 'open', accountAge: '5 months', checks: [
    check('Order value', 18, 'Rs 150,249 is above the usual order value.'), check('Time of order', 8, 'Placed at 2:44 at night, unlike earlier orders.'),
    check('Several payment attempts', 22, '3 failed attempts before this one.'), check('New account', 0, 'The account is 5 months old.')] },
  { order: order('MICE-10468', '2026-12-16T21:10:00', 'Confirmed', 'card', [[13, 1]], 'Zainab Malik', 'Lahore'), status: 'approved', accountAge: '8 months', checks: [
    check('Delivery address', 25, 'The delivery city differs from earlier orders.'), check('Order value', 18, 'Rs 90,249 is above the usual order value.')] },
  { order: order('MICE-10460', '2026-12-15T17:38:00', 'Cancelled', 'card', [[65, 4]], 'Kamran Butt', 'Sialkot'), status: 'rejected', accountAge: '3 hours', checks: [
    check('Order value', 25, 'Rs 220,246 is far above the usual order value.'), check('New account', 20, 'The account was created 3 hours before the order.'),
    check('Quantity', 15, '4 units of the same tablet.'), check('Several payment attempts', 25, '5 failed attempts before this one.')] },
].map((c) => ({ ...c, score: sum(c.checks.map((k) => k.points)) }));
export const riskLevel = (score, t = THRESHOLDS) => (score >= t.alert ? 'high' : score >= t.review ? 'medium' : 'low');
