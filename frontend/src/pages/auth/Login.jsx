import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useAuth } from '../../context/AuthContext';
import { homePathFor } from '../../components/ProtectedRoute';
import { Alert, Button, Field, TextInput } from '../../components/ui';
import { AuthShell } from './AuthShell';

const DEMO_ACCOUNTS = [
  ['customer@mice.local', 'Customer'],
  ['seller@mice.local', 'Seller'],
  ['admin@mice.local', 'Administrator'],
];

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(e) {
    e.preventDefault();
    const next = {};
    if (!form.email.trim()) next.email = 'Enter your email address.';
    if (!form.password) next.password = 'Enter your password.';
    setErrors(next);
    setFormError('');
    if (Object.keys(next).length) return;

    setLoading(true);
    try {
      const user = await login(form.email.trim(), form.password);
      navigate(homePathFor(user, location.state?.from), { replace: true });
    } catch (err) {
      setFormError(err.message);
      setErrors(err.fieldErrors?.() || {});
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell
      title="Log in"
      description="Use the email and password you registered with."
      footer={
        <>
          New here? <Link to="/register" className="font-semibold text-teal hover:underline">Create an account</Link>
        </>
      }
    >
      <form onSubmit={submit} noValidate className="space-y-5">
        {formError && <Alert tone="error">{formError}</Alert>}
        <Field label="Email" error={errors.email}>
          {(p) => (
            <TextInput {...p} type="email" autoComplete="email" value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })} />
          )}
        </Field>
        <Field label="Password" error={errors.password}>
          {(p) => (
            <TextInput {...p} type="password" autoComplete="current-password" value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })} />
          )}
        </Field>
        <div className="flex items-center justify-between gap-4">
          <Button type="submit" loading={loading} className="min-w-32">Log in</Button>
          <Link to="/forgot-password" className="text-sm font-semibold text-teal hover:underline">Forgot your password?</Link>
        </div>
      </form>

      {import.meta.env.DEV && (
        <div data-demo-accounts className="mt-10 rounded-lg border border-dashed border-line-strong p-4 text-sm">
          <p className="font-semibold">Demo accounts (development only)</p>
          <p className="mt-1 text-muted">Created by <code className="font-mono text-xs">npm run seed:demo-users</code>. Password: Demo12345</p>
          <ul className="mt-3 flex flex-wrap gap-2">
            {DEMO_ACCOUNTS.map(([email, role]) => (
              <li key={email}>
                <button
                  type="button"
                  className="rounded border border-line-strong bg-surface px-2.5 py-1 text-ink-soft hover:border-ink hover:text-ink"
                  onClick={() => setForm({ email, password: 'Demo12345' })}
                >
                  Fill in {role}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </AuthShell>
  );
}
