/**
 * Email delivery.
 *
 * - If SMTP_* variables are configured, emails are sent with Nodemailer.
 * - If SMTP is NOT configured and NODE_ENV=development, the reset link is
 *   printed to the backend console (development-safe mechanism). It is never
 *   returned in an API response.
 * - In NODE_ENV=test, messages are kept in an in-memory outbox so automated
 *   tests can read the reset link.
 * - In production without SMTP, the email is not sent and an error is logged.
 */
const nodemailer = require('nodemailer');
const env = require('../config/env');

const testOutbox = [];
let transporter = null;

function getTransporter() {
  if (!transporter && env.SMTP) {
    transporter = nodemailer.createTransport({
      host: env.SMTP.host,
      port: env.SMTP.port,
      secure: env.SMTP.secure,
      auth: env.SMTP.user ? { user: env.SMTP.user, pass: env.SMTP.pass } : undefined,
    });
  }
  return transporter;
}

async function sendMail({ to, subject, text, html }) {
  if (env.isTest) {
    testOutbox.push({ to, subject, text, html });
    return { delivered: 'test-outbox' };
  }

  const smtp = getTransporter();
  if (smtp) {
    await smtp.sendMail({ from: env.SMTP.from, to, subject, text, html });
    return { delivered: 'smtp' };
  }

  if (env.isDevelopment) {
    console.log('\n================ DEVELOPMENT EMAIL (SMTP not configured) ================');
    console.log(`To:      ${to}`);
    console.log(`Subject: ${subject}`);
    console.log(text);
    console.log('==========================================================================\n');
    return { delivered: 'console' };
  }

  console.error(`[email] SMTP is not configured; could not send "${subject}" to ${to}.`);
  return { delivered: 'none' };
}

async function sendPasswordResetEmail(user, resetUrl) {
  const minutes = env.PASSWORD_RESET_TTL_MINUTES;
  return sendMail({
    to: user.email,
    subject: 'Reset your Multi-Agent Intelligent Commerce Platform password',
    text:
      `Hello ${user.fullName},\n\n` +
      `We received a request to reset your password. Open this link to choose a new one:\n\n` +
      `${resetUrl}\n\n` +
      `The link expires in ${minutes} minutes and can be used once.\n` +
      `If you did not request this, you can ignore this email.`,
    html:
      `<p>Hello ${escapeHtml(user.fullName)},</p>` +
      `<p>We received a request to reset your password.</p>` +
      `<p><a href="${resetUrl}">Choose a new password</a></p>` +
      `<p>The link expires in ${minutes} minutes and can be used once.<br>` +
      `If you did not request this, you can ignore this email.</p>`,
  });
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

module.exports = { sendPasswordResetEmail, testOutbox };
