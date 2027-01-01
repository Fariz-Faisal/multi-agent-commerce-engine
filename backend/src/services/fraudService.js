/**
 * Fraud Detection (Module 8).
 *
 * Every new order is sent to the Fraud Detection Agent (task type
 * "fraud_check"). The result decides what happens to the order:
 *   accept          -> the order stays 'placed' and the seller can confirm it
 *   review / alert  -> the order is put 'on_hold' until an administrator
 *                      approves (back to 'placed') or rejects it (cancelled,
 *                      stock returned, payment refunded)
 * If the AI service is down the order is held for a manual review, so no
 * order escapes the check.
 */
const db = require('../config/db');
const AppError = require('../utils/AppError');
const fraudModel = require('../models/fraudModel');
const orderModel = require('../models/orderModel');
const taskService = require('../orchestration/taskService');

/** Score one order and apply the decision. Returns the assessment summary. */
async function assessOrder(order, user, { at } = {}) {
  const [input, thresholds] = await Promise.all([fraudModel.features(order.id), fraudModel.getSettings()]);
  const { task, output, degraded } = await taskService.runTask({
    user,
    taskType: 'fraud_check',
    input: { ...input, thresholds: { review: thresholds.review, alert: thresholds.alert } },
  });
  const held = output.decision !== 'accept';

  await db.withTransaction(async (client) => {
    await fraudModel.createAssessment(client, {
      orderId: order.id,
      taskId: task.id,
      score: output.score,
      level: output.level,
      checks: output.checks,
      reviewStatus: held ? 'open' : 'not_required',
      createdAt: at,
    });
    if (held) {
      await orderModel.setStatus(client, order.id, 'on_hold');
      await orderModel.addHistory(
        client, order.id, 'on_hold',
        degraded ? 'Held for a manual fraud review (the AI service was unavailable).' : `Held for a fraud review: risk score ${output.score}.`,
        null, at
      );
    }
  });
  return { held, score: output.score, level: output.level, decision: output.decision, degraded, taskId: task.id };
}

async function listCases(query) {
  const [{ total, cases }, settings] = await Promise.all([fraudModel.listCases(query), fraudModel.getSettings()]);
  return { total, cases, thresholds: settings };
}

async function getCase(orderNumber) {
  const item = await fraudModel.findCase(orderNumber);
  if (!item) throw AppError.notFound('Case not found.');
  const [order, thresholds] = await Promise.all([orderModel.findByNumber(orderNumber), fraudModel.getSettings()]);
  return { ...item, order, thresholds };
}

/** Approve: release the order to the seller. Reject: cancel it, return stock, refund. */
async function decide(orderNumber, admin, { decision, note }) {
  return db.withTransaction(async (client) => {
    const order = await orderModel.findByNumber(orderNumber, client);
    if (!order?.fraud) throw AppError.notFound('Case not found.');
    if (order.fraud.reviewStatus !== 'open' || order.status !== 'on_hold') {
      throw AppError.conflict('This case has already been decided.', 'ALREADY_DECIDED');
    }
    await client.query('SELECT id FROM orders WHERE id = $1 FOR UPDATE', [order.id]);
    if (decision === 'approve') {
      await fraudModel.decide(client, order.id, { status: 'approved', note, userId: admin.id });
      await orderModel.setStatus(client, order.id, 'placed');
      await orderModel.addHistory(client, order.id, 'placed', `Approved after the fraud review${note ? `: ${note}` : '.'}`, admin.id);
    } else {
      await fraudModel.decide(client, order.id, { status: 'rejected', note, userId: admin.id });
      await orderModel.setStatus(client, order.id, 'cancelled', { cancelReason: 'Rejected by the fraud review' });
      await orderModel.changeStock(client, order.items, +1);
      await orderModel.updatePayment(client, order.id, ['paid'], 'refunded');
      await orderModel.updatePayment(client, order.id, ['pending'], 'not_charged');
      await orderModel.addHistory(client, order.id, 'cancelled', `Rejected by the fraud review${note ? `: ${note}` : '.'}`, admin.id);
    }
    return decision === 'approve' ? 'approved' : 'rejected';
  });
}

async function settingsWithPreview() {
  const [settings, scores] = await Promise.all([fraudModel.getSettings(), fraudModel.scores()]);
  return { ...settings, scores };
}

module.exports = { assessOrder, listCases, getCase, decide, settingsWithPreview };
