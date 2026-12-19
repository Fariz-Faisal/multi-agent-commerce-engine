/**
 * Authentication business logic (Module 1: User Management).
 *   register, login, forgot password, reset password
 */
const bcrypt = require('bcryptjs');
const env = require('../config/env');
const db = require('../config/db');
const AppError = require('../utils/AppError');
const { signAccessToken, generateResetToken, hashToken } = require('../utils/tokens');
const userModel = require('../models/userModel');
const passwordResetModel = require('../models/passwordResetModel');
const emailService = require('./emailService');

// Used so that a login for an unknown email takes the same time as a wrong
// password for a real account (prevents discovering registered emails by timing).
const DUMMY_HASH = bcrypt.hashSync('timing-equalizer-not-a-real-password', env.BCRYPT_ROUNDS);

function hashPassword(password) {
  return bcrypt.hash(password, env.BCRYPT_ROUNDS);
}

function verifyPassword(password, hash) {
  return bcrypt.compare(password, hash);
}

/**
 * Self-registration. Only "customer" and "seller" can be chosen here
 * (enforced by the validator); admin accounts are created with
 * `npm run create-admin`.
 */
async function register({ fullName, email, password, role, phone }) {
  if (await userModel.emailExists(email)) {
    throw AppError.conflict('An account with this email already exists.', 'EMAIL_TAKEN');
  }
  const passwordHash = await hashPassword(password);
  try {
    const user = await userModel.create({ fullName, email, passwordHash, role, phone });
    await userModel.touchLastLogin(user.id);
    return { user, token: signAccessToken(user) };
  } catch (error) {
    // Two simultaneous registrations with the same email
    if (error.code === '23505') {
      throw AppError.conflict('An account with this email already exists.', 'EMAIL_TAKEN');
    }
    throw error;
  }
}

async function login({ email, password }) {
  const user = await userModel.findByEmailWithHash(email);
  const passwordOk = await verifyPassword(password, user ? user.passwordHash : DUMMY_HASH);

  if (!user || !passwordOk) {
    // Same message for both cases: do not reveal whether the email exists.
    throw AppError.unauthorized('Incorrect email or password.', 'INVALID_CREDENTIALS');
  }
  if (user.accountStatus !== 'active') {
    throw new AppError(403, 'ACCOUNT_SUSPENDED', 'This account has been suspended. Contact an administrator.');
  }

  await userModel.touchLastLogin(user.id);
  const fresh = await userModel.findById(user.id);
  return { user: fresh, token: signAccessToken(fresh) };
}

/**
 * Always resolves with the same generic result, whether or not the email
 * belongs to an account (prevents account enumeration).
 */
async function forgotPassword({ email }) {
  const user = await userModel.findByEmailWithHash(email);
  if (!user || user.accountStatus !== 'active') return;

  const rawToken = generateResetToken();
  await passwordResetModel.createToken(user.id, hashToken(rawToken), env.PASSWORD_RESET_TTL_MINUTES);

  const resetUrl = `${env.FRONTEND_URL}/reset-password?token=${rawToken}`;
  await emailService.sendPasswordResetEmail(user, resetUrl);
}

async function resetPassword({ token, newPassword }) {
  const passwordHash = await hashPassword(newPassword);

  return db.withTransaction(async (client) => {
    const record = await passwordResetModel.findValidForUpdate(hashToken(token), client);
    if (!record) {
      throw AppError.badRequest('This reset link is invalid or has expired. Please request a new one.');
    }
    const user = await userModel.findById(record.userId, client);
    if (!user || user.accountStatus !== 'active') {
      throw AppError.badRequest('This reset link is invalid or has expired. Please request a new one.');
    }
    await userModel.updatePassword(record.userId, passwordHash, client);
    await passwordResetModel.markUsed(record.id, client);
  });
}

module.exports = { register, login, forgotPassword, resetPassword, hashPassword, verifyPassword };
