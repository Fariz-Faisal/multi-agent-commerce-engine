/**
 * Module 1 - User Management: profile, change password,
 * role-based access control and admin user administration.
 */
const { app, request, db, registerAgent, adminAgent } = require('./helpers');

afterAll(() => db.pool.end());

describe('Profile', () => {
  test('GET /api/users/profile returns the logged-in user', async () => {
    const { agent, email } = await registerAgent({ fullName: 'Fariz Faisal' });
    const res = await agent.get('/api/users/profile');
    expect(res.status).toBe(200);
    expect(res.body.data.user).toMatchObject({ email, fullName: 'Fariz Faisal', role: 'customer' });
  });

  test('PUT /api/users/profile updates name and phone', async () => {
    const { agent } = await registerAgent();
    const res = await agent.put('/api/users/profile').send({ fullName: 'Mahtab Ul Hassan', phone: '+92 300 1234567' });
    expect(res.status).toBe(200);
    expect(res.body.data.user).toMatchObject({ fullName: 'Mahtab Ul Hassan', phone: '+92 300 1234567' });
  });

  test('phone can be cleared with an empty string, name stays unchanged', async () => {
    const { agent } = await registerAgent({ fullName: 'Keep Me' });
    await agent.put('/api/users/profile').send({ phone: '03001234567' });
    const res = await agent.put('/api/users/profile').send({ phone: '' });
    expect(res.body.data.user.phone).toBeNull();
    expect(res.body.data.user.fullName).toBe('Keep Me');
  });

  test('cannot change role or email through the profile endpoint', async () => {
    const { agent } = await registerAgent();
    const res = await agent.put('/api/users/profile').send({ role: 'admin' });
    expect(res.status).toBe(422);
    const res2 = await agent.put('/api/users/profile').send({ email: 'new@x.com' });
    expect(res2.status).toBe(422);
  });

  test('rejects an empty update and an invalid phone', async () => {
    const { agent } = await registerAgent();
    expect((await agent.put('/api/users/profile').send({})).status).toBe(422);
    expect((await agent.put('/api/users/profile').send({ phone: 'abc' })).status).toBe(422);
  });

  test('profile routes require authentication', async () => {
    expect((await request(app).get('/api/users/profile')).status).toBe(401);
    expect((await request(app).put('/api/users/profile').send({ fullName: 'X Y' })).status).toBe(401);
  });
});

describe('Change password', () => {
  test('changes the password, keeps this session, logs out other sessions', async () => {
    const { agent, email } = await registerAgent({ password: 'Original123' });

    const otherSession = request.agent(app);
    await otherSession.post('/api/auth/login').send({ email, password: 'Original123' });

    const res = await agent
      .put('/api/users/change-password')
      .send({ currentPassword: 'Original123', newPassword: 'Updated456' });
    expect(res.status).toBe(200);

    expect((await agent.get('/api/auth/me')).status).toBe(200);
    expect((await otherSession.get('/api/auth/me')).status).toBe(401);

    expect((await request(app).post('/api/auth/login').send({ email, password: 'Updated456' })).status).toBe(200);
    expect((await request(app).post('/api/auth/login').send({ email, password: 'Original123' })).status).toBe(401);
  });

  test('rejects a wrong current password', async () => {
    const { agent } = await registerAgent({ password: 'Original123' });
    const res = await agent
      .put('/api/users/change-password')
      .send({ currentPassword: 'NotMine999', newPassword: 'Updated456' });
    expect(res.status).toBe(400);
  });

  test('rejects reusing the same password', async () => {
    const { agent } = await registerAgent({ password: 'Original123' });
    const res = await agent
      .put('/api/users/change-password')
      .send({ currentPassword: 'Original123', newPassword: 'Original123' });
    expect(res.status).toBe(400);
  });

  test('enforces the password policy on the new password', async () => {
    const { agent } = await registerAgent({ password: 'Original123' });
    const res = await agent.put('/api/users/change-password').send({ currentPassword: 'Original123', newPassword: '123' });
    expect(res.status).toBe(422);
  });
});

describe('Role-based access control', () => {
  test('customer is forbidden from admin routes (403)', async () => {
    const { agent } = await registerAgent({ role: 'customer' });
    const res = await agent.get('/api/admin/users');
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  test('seller is forbidden from admin routes (403)', async () => {
    const { agent } = await registerAgent({ role: 'seller' });
    expect((await agent.get('/api/admin/users')).status).toBe(403);
  });

  test('unauthenticated request to admin route is 401, not 403', async () => {
    expect((await request(app).get('/api/admin/users')).status).toBe(401);
  });

  test('admin can access admin routes', async () => {
    const { agent } = await adminAgent();
    const res = await agent.get('/api/admin/users');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data.users)).toBe(true);
    expect(res.body.data.users[0].passwordHash).toBeUndefined();
  });

  test('requireRole() throws at startup for an unknown role', () => {
    const { requireRole } = require('../src/middleware/requireRole');
    expect(() => requireRole('superuser')).toThrow();
  });
});

describe('Admin user administration', () => {
  test('lists users with role filter, search and pagination', async () => {
    const { agent } = await adminAgent();
    const { email } = await registerAgent({ role: 'seller', fullName: 'Filter Target Seller' });

    const res = await agent.get('/api/admin/users').query({ role: 'seller', search: 'Filter Target', pageSize: 5 });
    expect(res.status).toBe(200);
    expect(res.body.data.users.map((u) => u.email)).toContain(email);
    expect(res.body.data.users.every((u) => u.role === 'seller')).toBe(true);
    expect(res.body.data.pagination.pageSize).toBe(5);
  });

  test('suspending a user blocks login and kills their session; reactivating restores login', async () => {
    const { agent: admin } = await adminAgent();
    const { agent: victim, email, password, user } = await registerAgent();

    const suspend = await admin.patch(`/api/admin/users/${user.id}/status`).send({ status: 'suspended' });
    expect(suspend.status).toBe(200);
    expect(suspend.body.data.user.accountStatus).toBe('suspended');

    expect((await victim.get('/api/auth/me')).status).toBe(401);
    const login = await request(app).post('/api/auth/login').send({ email, password });
    expect(login.status).toBe(403);
    expect(login.body.error.code).toBe('ACCOUNT_SUSPENDED');

    await admin.patch(`/api/admin/users/${user.id}/status`).send({ status: 'active' });
    expect((await request(app).post('/api/auth/login').send({ email, password })).status).toBe(200);
  });

  test('admin can change a role; the user must log in again to receive it', async () => {
    const { agent: admin } = await adminAgent();
    const { agent: target, email, password, user } = await registerAgent({ role: 'customer' });

    const res = await admin.patch(`/api/admin/users/${user.id}/role`).send({ role: 'seller' });
    expect(res.body.data.user.role).toBe('seller');
    expect((await target.get('/api/auth/me')).status).toBe(401);

    const login = await request(app).post('/api/auth/login').send({ email, password });
    expect(login.body.data.user.role).toBe('seller');
  });

  test('admin cannot suspend or demote themselves', async () => {
    const { agent, user } = await adminAgent();
    expect((await agent.patch(`/api/admin/users/${user.id}/status`).send({ status: 'suspended' })).status).toBe(400);
    expect((await agent.patch(`/api/admin/users/${user.id}/role`).send({ role: 'customer' })).status).toBe(400);
  });

  test('validates ids and values', async () => {
    const { agent } = await adminAgent();
    expect((await agent.patch('/api/admin/users/not-a-uuid/status').send({ status: 'active' })).status).toBe(422);
    expect(
      (await agent.patch('/api/admin/users/00000000-0000-4000-8000-000000000000/status').send({ status: 'active' })).status
    ).toBe(404);
    const { user } = await registerAgent();
    expect((await agent.patch(`/api/admin/users/${user.id}/status`).send({ status: 'deleted' })).status).toBe(422);
  });

  test('stats returns user counts per role', async () => {
    const { agent } = await adminAgent();
    const res = await agent.get('/api/admin/users/stats');
    expect(res.status).toBe(200);
    expect(res.body.data.usersByRole).toHaveProperty('customer');
    expect(res.body.data.usersByRole.admin).toBeGreaterThanOrEqual(1);
  });
});

describe('General API behaviour', () => {
  test('health check reports the database', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.data.database).toBe('up');
  });

  test('unknown routes return a JSON 404', async () => {
    const res = await request(app).get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });
});
