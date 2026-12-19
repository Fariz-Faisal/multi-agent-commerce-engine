/**
 * Client-side checks that mirror the backend rules, so users see problems
 * before submitting. The backend validates again; its messages are shown too.
 */
export function validateEmail(email) {
  if (!email.trim()) return 'Enter your email address.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return 'Enter a valid email address.';
  return null;
}

export function validatePassword(password) {
  if (!password) return 'Enter a password.';
  if (password.length < 8) return 'Use at least 8 characters.';
  if (password.length > 72) return 'Use at most 72 characters.';
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) return 'Use at least one letter and one number.';
  return null;
}

export function validateName(name) {
  if (name.trim().length < 2) return 'Enter your full name (at least 2 characters).';
  if (name.trim().length > 120) return 'Name is too long.';
  return null;
}

export function validatePhone(phone) {
  if (!phone) return null;
  if (!/^\+?[0-9\s-]{7,20}$/.test(phone.trim())) return 'Enter a valid phone number, e.g. +92 300 1234567.';
  return null;
}

/** Remove null entries: { a: null, b: 'x' } -> { b: 'x' } */
export function compact(errors) {
  return Object.fromEntries(Object.entries(errors).filter(([, v]) => v));
}
