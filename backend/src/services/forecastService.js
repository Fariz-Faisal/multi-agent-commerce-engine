/**
 * Sales Forecasting (Module 9).
 * Express collects the units sold per product and month; the Sales
 * Forecasting Agent (task type "sales_forecast") does the forecasting.
 */
const AppError = require('../utils/AppError');
const forecastModel = require('../models/forecastModel');
const taskService = require('../orchestration/taskService');

const MIN_MONTHS_WITH_SALES = 12;

async function forecast(user, { productId, months: horizon }) {
  const sellerId = user.role === 'admin' ? null : user.id;
  const months = await forecastModel.historyMonths();
  const rows = await forecastModel.monthlyUnits(sellerId, months[0]);

  const index = Object.fromEntries(months.map((m, i) => [m, i]));
  const units = {};
  for (const r of rows) {
    if (index[r.month] === undefined) continue;
    (units[r.product_id] ||= Array(months.length).fill(0))[index[r.month]] = r.units;
  }
  const monthsWithSales = months.filter((_, i) => Object.values(units).some((u) => u[i] > 0)).length;
  if (monthsWithSales < MIN_MONTHS_WITH_SALES) {
    throw new AppError(409, 'NOT_ENOUGH_HISTORY',
      `A forecast needs sales in at least ${MIN_MONTHS_WITH_SALES} of the last ${months.length} months; there are sales in ${monthsWithSales}.`);
  }

  const products = await forecastModel.productsByIds(Object.keys(units).map(Number));
  if (productId && !units[productId]) throw AppError.notFound('This product has no sales to forecast.');

  const { task, output, degraded } = await taskService.runTask({
    user,
    taskType: 'sales_forecast',
    input: {
      months,
      products: products.map((p) => ({ id: p.id, name: p.name, units: units[p.id] })),
      horizon,
      ...(productId ? { product_id: productId } : {}),
    },
  });

  const info = Object.fromEntries(products.map((p) => [p.id, {
    brand: p.brand, price: p.price, stockQuantity: p.stock_quantity, imageUrl: p.image_url, category: p.category_slug,
  }]));
  return {
    taskId: task.id,
    degraded,
    ...output,
    products: output.products.map((p) => ({ ...p, ...info[p.id] })),
    choices: products.map((p) => ({ id: p.id, name: p.name })).sort((a, b) => a.name.localeCompare(b.name)),
  };
}

module.exports = { forecast };
