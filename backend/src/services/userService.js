/**
 * Profile and account management for the logged-in user, plus admin
 * user administration (Module 1: User Management).
 */
const AppError = require('../utils/AppError');
const { signAccessToken } = require('../utils/tokens');
const userModel = require('../models/userModel');
const authService = require('./authService');

async function getProfile(userId) {
  const user = await userModel.findById(userId);
  if (!user) throw AppError.notFound('User not found.');
  return user;
}

async function updateProfile(userId, changes) {
  return userModel.updateProfile(userId, changes);
}

/**
 * Requires the current password. Changing the password logs out every other
 * session (token_version is incremented); the caller receives a new token so
 * the current session continues.
 */
async function changePassword(userId, { currentPassword, newPassword }) {
  const user = await userModel.findByIdWithHash(userId);
  if (!user) throw AppError.notFound('User not found.');

  const ok = await authService.verifyPassword(currentPassword, user.passwordHash);
  if (!ok) {
    throw AppError.badRequest('Your current password is incorrect.');
  }
  if (await authService.verifyPassword(newPassword, user.passwordHash)) {
    throw AppError.badRequest('The new password must be different from the current password.');
  }

  const updated = await userModel.updatePassword(userId, await authService.hashPassword(newPassword));
  return { user: updated, token: signAccessToken(updated) };
}

// ----------------------------- Admin ---------------------------------

async function listUsers({ search, role, status, page, pageSize }) {
  const { total, users } = await userModel.list({
    search,
    role,
    status,
    limit: pageSize,
    offset: (page - 1) * pageSize,
  });
  return {
    users,
    pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
  };
}

async function setUserStatus(adminId, targetId, status) {
  if (adminId === targetId) {
    throw AppError.badRequest('You cannot change the status of your own account.');
  }
  const target = await userModel.findById(targetId);
  if (!target) throw AppError.notFound('User not found.');
  return userModel.updateStatus(targetId, status);
}

async function setUserRole(adminId, targetId, role) {
  if (adminId === targetId) {
    throw AppError.badRequest('You cannot change your own role.');
  }
  const target = await userModel.findById(targetId);
  if (!target) throw AppError.notFound('User not found.');
  return userModel.updateRole(targetId, role);
}

async function userStats() {
  return userModel.countByRole();
}

module.exports = {
  getProfile,
  updateProfile,
  changePassword,
  listUsers,
  setUserStatus,
  setUserRole,
  userStats,
};
