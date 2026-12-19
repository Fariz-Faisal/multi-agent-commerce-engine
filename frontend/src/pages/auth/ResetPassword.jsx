import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { authApi } from '../../api/endpoints';
import { Alert, Button, ButtonLink, Field, TextInput } from '../../components/ui';
import { compact, validatePassword } from '../../lib/validation';
import { AuthShell } from './AuthShell';

export default function ResetPassword() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const tokenLooksValid = /^[a-f0-9]{64}$/.test(token);
  const [form, setForm] = useState({ password: '', confirm: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);

  async function submit(e) {
    e.preventDefault();
    const next = compact({
      password: validatePassword(form.password),
      confirm: form.confirm !== form.password ? 'Passwords do not match.' : null,
    });
    setErrors(next);
    setFormError('');
    if (Object.keys(next).length) return;
    setLoading(true);
    try {
      await authApi.resetPassword(token, form.password);
      setDone(true);
    } catch (err) {
      setFormError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell title="Choose a new password" description="After saving, every device signed in to your account is logged out.">
      {!tokenLooksValid ? (
        <Alert tone="error" title="This reset link is incomplete">
          Open the full link from your email, or <Link to="/forgot-password" className="font-semibold underline">request a new one</Link>.
        </Alert>
      ) : done ? (
        <div className="space-y-5">
          <Alert tone="success" title="Password saved">You can now log in with your new password.</Alert>
          <ButtonLink to="/login">Log in</ButtonLink>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="space-y-5">
          {formError && (
            <Alert tone="error">
              {formError} <Link to="/forgot-password" className="font-semibold underline">Request a new link</Link>
            </Alert>
          )}
          <Field label="New password" error={errors.password} hint="At least 8 characters, with a letter and a number.">
            {(p) => <TextInput {...p} type="password" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />}
          </Field>
          <Field label="Confirm new password" error={errors.confirm}>
            {(p) => <TextInput {...p} type="password" autoComplete="new-password" value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} />}
          </Field>
          <Button type="submit" loading={loading}>Save new password</Button>
        </form>
      )}
    </AuthShell>
  );
}
