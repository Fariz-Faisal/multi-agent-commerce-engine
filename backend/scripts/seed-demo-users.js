/**
 * DEVELOPMENT ONLY: create one demo account per role for the FYP demonstration.
 *
 *   npm run seed:demo-users
 *
 * Accounts (password for all three: Demo12345):
 *   customer@mice.local   (customer)
 *   seller@mice.local     (seller)
 *   admin@mice.local      (admin)
 *
 * Refuses to run when NODE_ENV=production. Existing accounts are left unchanged.
 */
const { pool } = require('../src/config/db');
const authService = require('../src/services/authService');
const userModel = require('../src/models/userModel');

const DEMO_PASSWORD = 'Demo12345';
const DEMO_USERS = [
  { fullName: 'Demo Customer', email: 'customer@mice.local', role: 'customer' },
  { fullName: 'Demo Seller', email: 'seller@mice.local', role: 'seller' },
  { fullName: 'Demo Admin', email: 'admin@mice.local', role: 'admin' },
];

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to create demo accounts when NODE_ENV=production.');
  }
  const passwordHash = await authService.hashPassword(DEMO_PASSWORD);
  for (const demo of DEMO_USERS) {
    if (await userModel.emailExists(demo.email)) {
      console.log(`exists   ${demo.email} (${demo.role})`);
      continue;
    }
    await userModel.create({ ...demo, passwordHash });
    console.log(`created  ${demo.email} (${demo.role})`);
  }
  console.log(`\nDemo password for all accounts: ${DEMO_PASSWORD}`);
}

main()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
