/**
 * Fraud Detection (Module 8) - administrators only.
 */
const fraudModel = require('../models/fraudModel');
const fraudService = require('../services/fraudService');

async function cases(req, res) {
  const query = req.validated.query;
  const [list, stats] = await Promise.all([fraudService.listCases(query), fraudModel.stats()]);
  res.json({ success: true, data: { ...list, stats, page: query.page, pageSize: query.pageSize } });
}

async function getCase(req, res) {
  res.json({ success: true, data: { case: await fraudService.getCase(req.validated.params.number) } });
}

async function decide(req, res) {
  const status = await fraudService.decide(req.validated.params.number, req.user, req.validated.body);
  res.json({
    success: true,
    message: status === 'approved' ? 'The order was approved and sent to the seller.' : 'The order was rejected, cancelled and refunded.',
    data: { case: await fraudService.getCase(req.validated.params.number) },
  });
}

async function getSettings(req, res) {
  res.json({ success: true, data: await fraudService.settingsWithPreview() });
}

async function saveSettings(req, res) {
  await fraudModel.saveSettings(req.validated.body, req.user.id);
  res.json({ success: true, message: 'The thresholds are saved. New orders use them at once.', data: await fraudService.settingsWithPreview() });
}

module.exports = { cases, getCase, decide, getSettings, saveSettings };
