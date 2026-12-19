/**
 * API route registry. Each module mounts its own router here.
 *
 * Phase 1 (current):  auth, users, admin  (Module 1: User Management)
 *                     agents              (Module 2: AI Agent Coordination)
 *                     products            (Module 3: Intelligent Product Search)
 * Future modules add one line each, e.g. router.use('/orders', orderRoutes).
 */
const { Router } = require('express');
const db = require('../config/db');
const authRoutes = require('./authRoutes');
const userRoutes = require('./userRoutes');
const adminRoutes = require('./adminRoutes');
const productRoutes = require('./productRoutes');
const agentRoutes = require('./agentRoutes');

const router = Router();

router.get('/health', async (req, res) => {
  let database = 'up';
  try {
    await db.query('SELECT 1');
  } catch {
    database = 'down';
  }
  res.status(database === 'up' ? 200 : 503).json({
    success: database === 'up',
    data: { service: 'mice-backend', database, time: new Date().toISOString() },
  });
});

router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/admin', adminRoutes);
router.use('/products', productRoutes);
router.use('/agents', agentRoutes);

module.exports = router;
