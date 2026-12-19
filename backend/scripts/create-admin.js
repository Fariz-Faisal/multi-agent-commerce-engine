/**
 * Create (or promote) an administrator account. Admins cannot self-register.
 *
 *   npm run create-admin -- --name "Fariz Faisal" --email admin@mice.local --password "Admin12345"
 *
 * If the email already exists, the account is promoted to admin and its
 * password is replaced.
 */
const { pool } = require('../src/config/db');
const authService = require('../src/services/authService');
const userModel = require('../src/models/userModel');
const { registerSchema } = require('../src/validators/userSchemas');

function arg(name) {
  const index = process.argv.indexOf(`--${name}`);
  return index > -1 ? process.argv[index + 1] : undefined;
}

async function main() {
  const parsed = registerSchema.safeParse({
    fullName: arg('name'),
    email: arg('email'),
    password: arg('password'),
  });
  if (!parsed.success) {
    parsed.error.issues.forEach((i) => console.error(`- ${i.path.join('.')}: ${i.message}`));
    console.error('\nUsage: npm run create-admin -- --name "Full Name" --email you@example.com --password "Secret123"');
    process.exitCode = 1;
    return;
  }
  const { fullName, email, password } = parsed.data;
  const passwordHash = await authService.hashPassword(password);

  const existing = await userModel.findByEmailWithHash(email);
  if (existing) {
    await userModel.updateRole(existing.id, 'admin');
    await userModel.updatePassword(existing.id, passwordHash);
    console.log(`Existing account ${email} promoted to admin (password updated).`);
  } else {
    await userModel.create({ fullName, email, passwordHash, role: 'admin' });
    console.log(`Admin account created: ${email}`);
  }
}

main()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
