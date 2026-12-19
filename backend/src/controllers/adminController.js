/**
 * HTTP layer for administrator user management (admin role only).
 */
const userService = require('../services/userService');
const { toPublicUser } = require('../models/userModel');

async function listUsers(req, res) {
  const { users, pagination } = await userService.listUsers(req.validated.query);
  res.json({ success: true, data: { users: users.map(toPublicUser), pagination } });
}

async function updateUserStatus(req, res) {
  const user = await userService.setUserStatus(
    req.user.id,
    req.validated.params.id,
    req.validated.body.status
  );
  res.json({ success: true, message: `Account ${user.accountStatus}.`, data: { user: toPublicUser(user) } });
}

async function updateUserRole(req, res) {
  const user = await userService.setUserRole(req.user.id, req.validated.params.id, req.validated.body.role);
  res.json({ success: true, message: `Role changed to ${user.role}.`, data: { user: toPublicUser(user) } });
}

async function userStats(req, res) {
  res.json({ success: true, data: { usersByRole: await userService.userStats() } });
}

module.exports = { listUsers, updateUserStatus, updateUserRole, userStats };
