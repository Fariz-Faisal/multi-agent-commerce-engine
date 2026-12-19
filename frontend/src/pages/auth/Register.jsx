import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useAuth } from '../../context/AuthContext';
import { Alert, Button, Field, TextInput } from '../../components/ui';
import { compact, validateEmail, validateName, validatePassword, validatePhone } from '../../lib/validation';
import { AuthShell } from './AuthShell';

const ROLES = [
  { value: 'customer', title: 'Customer', text: 'I want to find and buy products.' },
  { value: 'seller', title: 'Seller', text: 'I sell products on the platform.' },
];

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ fullName: '', email: '', password: '', confirm: '', phone: '', role: 'customer' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [loading, setLoading] = useState(false);
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    const next = compact({
      fullName: validateName(form.fullName),
      email: validateEmail(form.email),
      password: validatePassword(form.password),
      confirm: form.confirm !== form.password ? 'Passwords do not match.' : null,
      phone: validatePhone(form.phone),
    });
    setErrors(next);
    setFormError('');
    if (Object.keys(next).length) return;

    setLoading(true);
    try {
      await register({
        fullName: form.fullName.trim(),
        email: form.email.trim(),
        password: form.password,
        role: form.role,
        phone: form.phone.trim() || undefined,
      });
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setFormError(err.code === 'EMAIL_TAKEN' ? 'An account with this email already exists. Log in instead.' : err.message);
      setErrors(err.fieldErrors?.() || {});
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell
      title="Create an account"
      description="It takes a minute. Your password is stored only as a secure hash."
      footer={
        <>
          Already registered? <Link to="/login" className="font-semibold text-teal hover:underline">Log in</Link>
        </>
      }
    >
      <form onSubmit={submit} noValidate className="space-y-5">
        {formError && <Alert tone="error">{formError}</Alert>}

        <fieldset>
          <legend className="mb-2 text-sm font-semibold">Account type</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {ROLES.map((r) => (
              <label
                key={r.value}
                className={`cursor-pointer rounded-md border p-3 transition-colors ${
                  form.role === r.value ? 'border-teal bg-teal-tint' : 'border-line-strong bg-surface hover:border-ink'
                }`}
              >
                <input type="radio" name="role" value={r.value} checked={form.role === r.value} onChange={set('role')} className="sr-only" />
                <span className="block font-semibold">{r.title}</span>
                <span className="block text-sm text-ink-soft">{r.text}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <Field label="Full name" error={errors.fullName}>
          {(p) => <TextInput {...p} autoComplete="name" value={form.fullName} onChange={set('fullName')} />}
        </Field>
        <Field label="Email" error={errors.email}>
          {(p) => <TextInput {...p} type="email" autoComplete="email" value={form.email} onChange={set('email')} />}
        </Field>
        <Field label="Phone (optional)" error={errors.phone}>
          {(p) => <TextInput {...p} type="tel" autoComplete="tel" placeholder="+92 300 1234567" value={form.phone} onChange={set('phone')} />}
        </Field>
        <Field label="Password" error={errors.password} hint="At least 8 characters, with a letter and a number.">
          {(p) => <TextInput {...p} type="password" autoComplete="new-password" value={form.password} onChange={set('password')} />}
        </Field>
        <Field label="Confirm password" error={errors.confirm}>
          {(p) => <TextInput {...p} type="password" autoComplete="new-password" value={form.confirm} onChange={set('confirm')} />}
        </Field>

        <Button type="submit" loading={loading} className="w-full sm:w-auto sm:min-w-40">Create account</Button>
      </form>
    </AuthShell>
  );
}
