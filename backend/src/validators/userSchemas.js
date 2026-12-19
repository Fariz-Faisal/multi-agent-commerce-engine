/**
 * Request validation schemas (Zod) for User Management endpoints.
 */
const { z } = require('zod');

const email = z
  .string({ error: 'Email is required.' })
  .trim()
  .toLowerCase()
  .max(254, 'Email is too long.')
  .pipe(z.email('Enter a valid email address.'));

// bcrypt only uses the first 72 bytes, so longer passwords are rejected.
const password = z
  .string({ error: 'Password is required.' })
  .min(8, 'Password must be at least 8 characters.')
  .max(72, 'Password must be at most 72 characters.')
  .regex(/[A-Za-z]/, 'Password must contain at least one letter.')
  .regex(/[0-9]/, 'Password must contain at least one number.');

const fullName = z
  .string({ error: 'Full name is required.' })
  .trim()
  .min(2, 'Full name must be at least 2 characters.')
  .max(120, 'Full name must be at most 120 characters.');

const phone = z
  .string()
  .trim()
  .regex(/^\+?[0-9\s-]{7,20}$/, 'Enter a valid phone number, e.g. +92 300 1234567.');

const registerSchema = z.object({
  fullName,
  email,
  password,
  // Admin accounts cannot be self-registered.
  role: z.enum(['customer', 'seller'], { error: 'Role must be customer or seller.' }).default('customer'),
  phone: phone.optional().or(z.literal('').transform(() => undefined)),
});

const loginSchema = z.object({
  email,
  password: z.string({ error: 'Password is required.' }).min(1, 'Password is required.').max(200),
});

const forgotPasswordSchema = z.object({ email });

const resetPasswordSchema = z.object({
  token: z
    .string({ error: 'Reset token is required.' })
    .regex(/^[a-f0-9]{64}$/, 'Reset token is invalid.'),
  newPassword: password,
});

const updateProfileSchema = z
  .object({
    fullName: fullName.optional(),
    phone: phone.or(z.literal('')).optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, { message: 'Provide at least one field to update.' });

const changePasswordSchema = z.object({
  currentPassword: z.string({ error: 'Current password is required.' }).min(1, 'Current password is required.'),
  newPassword: password,
});

const listUsersQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  role: z.enum(['customer', 'seller', 'admin']).optional(),
  status: z.enum(['active', 'suspended']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

const userIdParamSchema = z.object({ id: z.uuid('Invalid user id.') });

const updateStatusSchema = z.object({ status: z.enum(['active', 'suspended']) });
const updateRoleSchema = z.object({ role: z.enum(['customer', 'seller', 'admin']) });

module.exports = {
  registerSchema,
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  updateProfileSchema,
  changePasswordSchema,
  listUsersQuerySchema,
  userIdParamSchema,
  updateStatusSchema,
  updateRoleSchema,
};
