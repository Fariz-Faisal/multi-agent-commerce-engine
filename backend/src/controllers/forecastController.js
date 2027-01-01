/**
 * Sales Forecasting (Module 9) - sellers (own products) and administrators (all).
 */
const forecastService = require('../services/forecastService');

async function forecast(req, res) {
  res.json({ success: true, data: await forecastService.forecast(req.user, req.validated.query) });
}

module.exports = { forecast };
