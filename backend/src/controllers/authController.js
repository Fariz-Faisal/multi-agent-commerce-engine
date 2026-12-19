/**
 * HTTP layer for authentication. Controllers only translate between HTTP and
 * the service layer; business rules live in services/authService.js.
 */
const env = require('../config/env');
const authService = require('../services/authService');
const { toPublicUser } = require('../models/userModel');
const { authCookieOptions } = require('../utils/tokens');

const GENERIC_RESET_MESSAGE =
  'If an account exists for that email, a password reset link has been sent.';

function setAuthCookie(res, token) {
  res.cookie(env.AUTH_COOKIE_NAME, token, authCookieOptions());
}

async function register(req, res) {
  const { user, token } = await authService.register(req.validated.body);
  setAuthCookie(res, token);
  res.status(201).json({
    success: true,
    message: 'Account created successfully.',
    data: { user: toPublicUser(user) },
  });
}

async function login(req, res) {
  const { user, token } = await authService.login(req.validated.body);
  setAuthCookie(res, token);
  res.json({ success: true, message: 'Logged in successfully.', data: { user: toPublicUser(user) } });
}

async function logout(req, res) {
  const { maxAge, ...options } = authCookieOptions(); // eslint-disable-line no-unused-vars
  res.clearCookie(env.AUTH_COOKIE_NAME, options);
  res.json({ success: true, message: 'Logged out.' });
}

async function me(req, res) {
  res.json({ success: true, data: { user: toPublicUser(req.user) } });
}

async function forgotPassword(req, res) {
  await authService.forgotPassword(req.validated.body);
  res.json({ success: true, message: GENERIC_RESET_MESSAGE });
}

async function resetPassword(req, res) {
  await authService.resetPassword(req.validated.body);
  res.json({ success: true, message: 'Your password has been reset. You can now log in.' });
}

module.exports = { register, login, logout, me, forgotPassword, resetPassword, setAuthCookie };
