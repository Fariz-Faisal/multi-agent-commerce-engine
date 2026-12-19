/**
 * HTTP layer for the logged-in user's own profile and account.
 */
const db = require('../config/db');
const userService = require('../services/userService');
const { toPublicUser } = require('../models/userModel');
const { setAuthCookie } = require('./authController');

async function getProfile(req, res) {
  const user = await userService.getProfile(req.user.id);
  res.json({ success: true, data: { user: toPublicUser(user) } });
}

async function updateProfile(req, res) {
  const user = await userService.updateProfile(req.user.id, req.validated.body);
  res.json({ success: true, message: 'Profile updated.', data: { user: toPublicUser(user) } });
}

async function changePassword(req, res) {
  const { user, token } = await userService.changePassword(req.user.id, req.validated.body);
  // New token keeps this session logged in; all other sessions are invalidated.
  setAuthCookie(res, token);
  res.json({
    success: true,
    message: 'Password changed. Other sessions have been logged out.',
    data: { user: toPublicUser(user) },
  });
}

/**
 * GET /api/users/dashboard
 * The user's account summary and their own recent searches. Searches are
 * agent tasks, but customers only see their request and result - never the
 * internal agent trace.
 */
async function dashboard(req, res) {
  const user = await userService.getProfile(req.user.id);
  const [recent, counts] = await Promise.all([
    db.query(
      `SELECT id, request_text, status, created_at, duration_ms,
              (output->>'total')::int AS total_results, input->>'mode' AS mode
         FROM agent_tasks
        WHERE user_id = $1 AND task_type = 'product_search'
        ORDER BY id DESC LIMIT 8`,
      [req.user.id]
    ),
    db.query(
      `SELECT COUNT(*)::int AS searches,
              COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '7 days')::int AS searches_this_week
         FROM agent_tasks WHERE user_id = $1 AND task_type = 'product_search'`,
      [req.user.id]
    ),
  ]);
  res.json({
    success: true,
    data: {
      user: toPublicUser(user),
      activity: {
        totalSearches: counts.rows[0].searches,
        searchesThisWeek: counts.rows[0].searches_this_week,
        lastLoginAt: user.lastLoginAt,
        memberSince: user.createdAt,
      },
      recentSearches: recent.rows.map((r) => ({
        taskId: r.id,
        query: r.request_text,
        mode: r.mode,
        status: r.status,
        totalResults: r.total_results,
        durationMs: r.duration_ms,
        createdAt: r.created_at,
      })),
    },
  });
}

module.exports = { getProfile, updateProfile, changePassword, dashboard };
