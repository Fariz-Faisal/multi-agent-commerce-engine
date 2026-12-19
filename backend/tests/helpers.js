/**
 * Shared helpers for API tests.
 */
const request = require('supertest');
const { createApp } = require('../src/app');
const db = require('../src/config/db');
const authService = require('../src/services/authService');
const userModel = require('../src/models/userModel');

const app = createApp();

let counter = 0;
function uniqueEmail(prefix = 'user') {
  counter += 1;
  return `${prefix}.${Date.now()}.${counter}@test.local`;
}

/** Register through the API and return a supertest agent that keeps the cookie. */
async function registerAgent({ role = 'customer', password = 'Password123', fullName = 'Test User' } = {}) {
  const agent = request.agent(app);
  const email = uniqueEmail(role);
  const res = await agent.post('/api/auth/register').send({ fullName, email, password, role });
  if (res.status !== 201) throw new Error(`register failed: ${JSON.stringify(res.body)}`);
  return { agent, email, password, user: res.body.data.user };
}

/** Create an admin directly (admins cannot self-register) and log in. */
async function adminAgent() {
  const email = uniqueEmail('admin');
  const password = 'AdminPass123';
  await userModel.create({
    fullName: 'Test Admin',
    email,
    passwordHash: await authService.hashPassword(password),
    role: 'admin',
  });
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/login').send({ email, password });
  if (res.status !== 200) throw new Error(`admin login failed: ${JSON.stringify(res.body)}`);
  return { agent, email, password, user: res.body.data.user };
}

module.exports = { app, request, db, uniqueEmail, registerAgent, adminAgent };
