/**
 * Data access for users and roles.
 * All SQL uses parameterized queries ($1, $2, ...) to prevent SQL injection.
 * password_hash is only returned by findByEmailWithHash / findByIdWithHash.
 */
const db = require('../config/db');

const PUBLIC_COLUMNS = `
  u.id, u.full_name, u.email, r.name AS role, u.phone, u.account_status,
  u.token_version, u.last_login_at, u.created_at, u.updated_at
`;

function toUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    role: row.role,
    phone: row.phone,
    accountStatus: row.account_status,
    tokenVersion: row.token_version,
    lastLoginAt: row.last_login_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    ...(row.password_hash !== undefined ? { passwordHash: row.password_hash } : {}),
  };
}

/** Strip internal fields before sending a user to the client. */
function toPublicUser(user) {
  if (!user) return null;
  // eslint-disable-next-line no-unused-vars
  const { passwordHash, tokenVersion, ...publicUser } = user;
  return publicUser;
}

async function findById(id, client = db) {
  const { rows } = await client.query(
    `SELECT ${PUBLIC_COLUMNS} FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = $1`,
    [id]
  );
  return toUser(rows[0]);
}

async function findByIdWithHash(id, client = db) {
  const { rows } = await client.query(
    `SELECT ${PUBLIC_COLUMNS}, u.password_hash
       FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = $1`,
    [id]
  );
  return toUser(rows[0]);
}

async function findByEmailWithHash(email, client = db) {
  const { rows } = await client.query(
    `SELECT ${PUBLIC_COLUMNS}, u.password_hash
       FROM users u JOIN roles r ON r.id = u.role_id WHERE u.email = $1`,
    [email]
  );
  return toUser(rows[0]);
}

async function emailExists(email, client = db) {
  const { rowCount } = await client.query('SELECT 1 FROM users WHERE email = $1', [email]);
  return rowCount > 0;
}

async function create({ fullName, email, passwordHash, role, phone }, client = db) {
  const { rows } = await client.query(
    `INSERT INTO users (full_name, email, password_hash, role_id, phone)
     VALUES ($1, $2, $3, (SELECT id FROM roles WHERE name = $4), $5)
     RETURNING id`,
    [fullName, email, passwordHash, role, phone || null]
  );
  return findById(rows[0].id, client);
}

async function updateProfile(id, { fullName, phone }, client = db) {
  // Only the fields that were provided are changed.
  await client.query(
    `UPDATE users
        SET full_name = COALESCE($2, full_name),
            phone     = CASE WHEN $3::boolean THEN $4 ELSE phone END
      WHERE id = $1`,
    [id, fullName ?? null, phone !== undefined, phone === '' ? null : phone ?? null]
  );
  return findById(id, client);
}

/**
 * Store a new password hash and bump token_version, which invalidates every
 * JWT issued before this moment (all other sessions are logged out).
 */
async function updatePassword(id, passwordHash, client = db) {
  await client.query(
    `UPDATE users SET password_hash = $2, token_version = token_version + 1 WHERE id = $1`,
    [id, passwordHash]
  );
  return findById(id, client);
}

async function touchLastLogin(id, client = db) {
  await client.query('UPDATE users SET last_login_at = NOW() WHERE id = $1', [id]);
}

async function list({ search, role, status, limit, offset }, client = db) {
  const conditions = [];
  const params = [];
  if (search) {
    params.push(`%${search}%`);
    conditions.push(`(u.full_name ILIKE $${params.length} OR u.email ILIKE $${params.length})`);
  }
  if (role) {
    params.push(role);
    conditions.push(`r.name = $${params.length}`);
  }
  if (status) {
    params.push(status);
    conditions.push(`u.account_status = $${params.length}`);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const { rows: countRows } = await client.query(
    `SELECT COUNT(*)::int AS total FROM users u JOIN roles r ON r.id = u.role_id ${where}`,
    params
  );
  params.push(limit, offset);
  const { rows } = await client.query(
    `SELECT ${PUBLIC_COLUMNS} FROM users u JOIN roles r ON r.id = u.role_id
     ${where}
     ORDER BY u.created_at DESC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );
  return { total: countRows[0].total, users: rows.map(toUser) };
}

async function updateStatus(id, status, client = db) {
  // Suspending also bumps token_version so the user is logged out at once.
  await client.query(
    `UPDATE users
        SET account_status = $2::varchar,
            token_version  = CASE WHEN $2::varchar = 'suspended' THEN token_version + 1 ELSE token_version END
      WHERE id = $1`,
    [id, status]
  );
  return findById(id, client);
}

async function updateRole(id, role, client = db) {
  await client.query(
    `UPDATE users
        SET role_id = (SELECT id FROM roles WHERE name = $2),
            token_version = token_version + 1
      WHERE id = $1`,
    [id, role]
  );
  return findById(id, client);
}

async function countByRole(client = db) {
  const { rows } = await client.query(
    `SELECT r.name AS role, COUNT(u.id)::int AS count
       FROM roles r LEFT JOIN users u ON u.role_id = r.id
      GROUP BY r.name ORDER BY r.name`
  );
  return Object.fromEntries(rows.map((r) => [r.role, r.count]));
}

module.exports = {
  findById,
  findByIdWithHash,
  findByEmailWithHash,
  emailExists,
  create,
  updateProfile,
  updatePassword,
  touchLastLogin,
  list,
  updateStatus,
  updateRole,
  countByRole,
  toPublicUser,
};
