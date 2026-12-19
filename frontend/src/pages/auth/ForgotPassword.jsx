import { useState } from 'react';
import { Link } from 'react-router';
import { authApi } from '../../api/endpoints';
import { Alert, Button, Field, TextInput } from '../../components/ui';
import { validateEmail } from '../../lib/validation';
import { AuthShell } from './AuthShell';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [sent, setSent] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(e) {
    e.preventDefault();
    const problem = validateEmail(email);
    setError(problem || '');
    if (problem) return;
    setLoading(true);
    try {
      const res = await authApi.forgotPassword(email.trim());
      setSent(res.message);
    } catch (err) {
      setError(err.status === 429 ? err.message : err.fieldErrors().email || err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell
      title="Reset your password"
      description="Enter your account email. We will send a link to choose a new password. The link works once and expires in 15 minutes."
      footer={<Link to="/login" className="font-semibold text-teal hover:underline">Back to log in</Link>}
    >
      {sent ? (
        <div className="space-y-4">
          <Alert tone="success" title="Check your email">{sent}</Alert>
          {import.meta.env.DEV && (
            <p className="text-sm text-muted">
              Development mode: if email (SMTP) is not configured, the reset link is printed in the backend terminal.
            </p>
          )}
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="space-y-5">
          <Field label="Email" error={error}>
            {(p) => <TextInput {...p} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />}
          </Field>
          <Button type="submit" loading={loading}>Send reset link</Button>
        </form>
      )}
    </AuthShell>
  );
}
