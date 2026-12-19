/**
 * Module 1 - User Management: registration, login, authentication,
 * logout and password recovery.
 */
const { app, request, db, uniqueEmail, registerAgent } = require('./helpers');
const { testOutbox } = require('../src/services/emailService');

afterAll(() => db.pool.end());

describe('POST /api/auth/register', () => {
  test('creates a customer, sets an httpOnly cookie and never returns the password hash', async () => {
    const email = uniqueEmail('reg');
    const res = await request(app)
      .post('/api/auth/register')
      .send({ fullName: 'Ali Afzal', email, password: 'Password123' });

    expect(res.status).toBe(201);
    expect(res.body.data.user).toMatchObject({ email, role: 'customer', fullName: 'Ali Afzal' });
    expect(res.body.data.user.passwordHash).toBeUndefined();
    expect(res.body.data.user.tokenVersion).toBeUndefined();

    const cookie = res.headers['set-cookie'].join(';');
    expect(cookie).toMatch(/mice_token=/);
    expect(cookie).toMatch(/HttpOnly/i);
  });

  test('stores a bcrypt hash, not the plain password', async () => {
    const email = uniqueEmail('hash');
    await request(app).post('/api/auth/register').send({ fullName: 'Hash Test', email, password: 'Password123' });
    const { rows } = await db.query('SELECT password_hash FROM users WHERE email = $1', [email]);
    expect(rows[0].password_hash).not.toBe('Password123');
    expect(rows[0].password_hash).toMatch(/^\$2[aby]\$/);
  });

  test('allows seller registration', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ fullName: 'Shop Owner', email: uniqueEmail('seller'), password: 'Password123', role: 'seller' });
    expect(res.status).toBe(201);
    expect(res.body.data.user.role).toBe('seller');
  });

  test('rejects self-registration as admin', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ fullName: 'Sneaky', email: uniqueEmail('x'), password: 'Password123', role: 'admin' });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('rejects a duplicate email (case-insensitive)', async () => {
    const email = uniqueEmail('dup');
    await request(app).post('/api/auth/register').send({ fullName: 'First', email, password: 'Password123' });
    const res = await request(app)
      .post('/api/auth/register')
      .send({ fullName: 'Second', email: email.toUpperCase(), password: 'Password123' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_TAKEN');
  });

  test('validates fields and reports each problem', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ fullName: 'A', email: 'not-an-email', password: 'short' });
    expect(res.status).toBe(422);
    const fields = res.body.error.details.map((d) => d.field);
    expect(fields).toEqual(expect.arrayContaining(['fullName', 'email', 'password']));
  });

  test('requires a password with letters and numbers', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ fullName: 'Weak Pass', email: uniqueEmail('w'), password: 'onlyletters' });
    expect(res.status).toBe(422);
  });

  test('returns 400 for malformed JSON', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .set('Content-Type', 'application/json')
      .send('{"fullName": ');
    expect(res.status).toBe(400);
  });
});

describe('POST /api/auth/login', () => {
  test('logs in with correct credentials and updates last_login_at', async () => {
    const { email, password } = await registerAgent();
    const res = await request(app).post('/api/auth/login').send({ email, password });
    expect(res.status).toBe(200);
    expect(res.body.data.user.email).toBe(email);
    expect(res.body.data.user.lastLoginAt).toBeTruthy();
    expect(res.headers['set-cookie'].join(';')).toMatch(/mice_token=/);
  });

  test('email is case-insensitive at login', async () => {
    const { email, password } = await registerAgent();
    const res = await request(app).post('/api/auth/login').send({ email: email.toUpperCase(), password });
    expect(res.status).toBe(200);
  });

  test('rejects a wrong password with a generic message', async () => {
    const { email } = await registerAgent();
    const res = await request(app).post('/api/auth/login').send({ email, password: 'WrongPass999' });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  test('gives the same error for an unknown email (no account enumeration)', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: uniqueEmail('ghost'), password: 'Whatever123' });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
  });
});

describe('Authentication (GET /api/auth/me)', () => {
  test('returns the current user when the cookie is present', async () => {
    const { agent, email } = await registerAgent();
    const res = await agent.get('/api/auth/me');
    expect(res.status).toBe(200);
    expect(res.body.data.user.email).toBe(email);
  });

  test('accepts an Authorization: Bearer token (API clients / Postman)', async () => {
    const { email, password } = await registerAgent();
    const login = await request(app).post('/api/auth/login').send({ email, password });
    const token = login.headers['set-cookie'][0].match(/mice_token=([^;]+)/)[1];
    const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
  });

  test('returns 401 without a token', async () => {
    const res = await request(app).get('/api/auth/me');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  test('returns 401 for a tampered token', async () => {
    const res = await request(app).get('/api/auth/me').set('Authorization', 'Bearer abc.def.ghi');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_TOKEN');
  });

  test('logout clears the cookie', async () => {
    const { agent } = await registerAgent();
    const res = await agent.post('/api/auth/logout');
    expect(res.status).toBe(200);
    expect((await agent.get('/api/auth/me')).status).toBe(401);
  });
});

describe('Password recovery', () => {
  const latestTokenFor = (email) => {
    const mail = [...testOutbox].reverse().find((m) => m.to === email);
    return mail && mail.text.match(/token=([a-f0-9]{64})/)[1];
  };

  test('forgot-password returns the same message for known and unknown emails', async () => {
    const { email } = await registerAgent();
    const known = await request(app).post('/api/auth/forgot-password').send({ email });
    const unknown = await request(app).post('/api/auth/forgot-password').send({ email: uniqueEmail('nobody') });
    expect(known.status).toBe(200);
    expect(unknown.status).toBe(200);
    expect(known.body.message).toBe(unknown.body.message);
    // The token is delivered by email only, never in the API response.
    expect(JSON.stringify(known.body)).not.toMatch(/[a-f0-9]{64}/);
  });

  test('stores only a hash of the reset token', async () => {
    const { email } = await registerAgent();
    await request(app).post('/api/auth/forgot-password').send({ email });
    const raw = latestTokenFor(email);
    const { rows } = await db.query(
      `SELECT t.token_hash FROM password_reset_tokens t JOIN users u ON u.id = t.user_id
        WHERE u.email = $1 ORDER BY t.id DESC LIMIT 1`,
      [email]
    );
    expect(rows[0].token_hash).not.toBe(raw);
    expect(rows[0].token_hash).toHaveLength(64);
  });

  test('full reset flow: new password works, old one fails, old sessions are invalidated, token is single-use', async () => {
    const { agent, email } = await registerAgent({ password: 'OldPassword1' });
    await request(app).post('/api/auth/forgot-password').send({ email });
    const token = latestTokenFor(email);

    const reset = await request(app)
      .post('/api/auth/reset-password')
      .send({ token, newPassword: 'NewPassword2' });
    expect(reset.status).toBe(200);

    expect((await request(app).post('/api/auth/login').send({ email, password: 'OldPassword1' })).status).toBe(401);
    expect((await request(app).post('/api/auth/login').send({ email, password: 'NewPassword2' })).status).toBe(200);

    // The session that existed before the reset no longer works.
    expect((await agent.get('/api/auth/me')).status).toBe(401);

    const reuse = await request(app).post('/api/auth/reset-password').send({ token, newPassword: 'Another333' });
    expect(reuse.status).toBe(400);
  });

  test('requesting a new link invalidates the previous one', async () => {
    const { email } = await registerAgent();
    await request(app).post('/api/auth/forgot-password').send({ email });
    const first = latestTokenFor(email);
    await request(app).post('/api/auth/forgot-password').send({ email });
    const res = await request(app).post('/api/auth/reset-password').send({ token: first, newPassword: 'Changed123' });
    expect(res.status).toBe(400);
  });

  test('rejects an expired token', async () => {
    const { email } = await registerAgent();
    await request(app).post('/api/auth/forgot-password').send({ email });
    const token = latestTokenFor(email);
    await db.query(
      `UPDATE password_reset_tokens SET expires_at = NOW() - INTERVAL '1 minute'
        WHERE user_id = (SELECT id FROM users WHERE email = $1)`,
      [email]
    );
    const res = await request(app).post('/api/auth/reset-password').send({ token, newPassword: 'Changed123' });
    expect(res.status).toBe(400);
  });

  test('rejects a malformed token', async () => {
    const res = await request(app).post('/api/auth/reset-password').send({ token: 'abc', newPassword: 'Changed123' });
    expect(res.status).toBe(422);
  });
});
