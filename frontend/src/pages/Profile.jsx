import { useState } from 'react';
import { Link } from 'react-router';
import { userApi } from '../api/endpoints';
import { useAuth } from '../context/AuthContext';
import { Alert, Button, Field, PageHeader, RoleBadge, TextInput } from '../components/ui';
import { compact, validateName, validatePassword, validatePhone } from '../lib/validation';
import { formatDate } from '../lib/format';

function DetailsForm() {
  const { user, setUser } = useAuth();
  const [form, setForm] = useState({ fullName: user.fullName, phone: user.phone || '' });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [loading, setLoading] = useState(false);

  async function submit(e) {
    e.preventDefault();
    const next = compact({ fullName: validateName(form.fullName), phone: validatePhone(form.phone) });
    setErrors(next);
    setMessage(null);
    if (Object.keys(next).length) return;
    setLoading(true);
    try {
      const res = await userApi.updateProfile({ fullName: form.fullName.trim(), phone: form.phone.trim() });
      setUser(res.data.user);
      setMessage({ tone: 'success', text: 'Profile saved.' });
    } catch (err) {
      setErrors(err.fieldErrors());
      setMessage({ tone: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-5 rounded-lg border border-line bg-surface p-6">
      <h2 className="text-lg font-semibold">Your details</h2>
      {message && <Alert tone={message.tone}>{message.text}</Alert>}
      <Field label="Full name" error={errors.fullName}>
        {(p) => <TextInput {...p} autoComplete="name" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />}
      </Field>
      <Field label="Phone" error={errors.phone} hint="Leave empty to remove it.">
        {(p) => <TextInput {...p} type="tel" autoComplete="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />}
      </Field>
      <Field label="Email" hint="Email cannot be changed here.">
        {(p) => <TextInput {...p} value={user.email} disabled className="bg-paper text-muted" />}
      </Field>
      <Button type="submit" loading={loading}>Save details</Button>
    </form>
  );
}

function PasswordForm() {
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [loading, setLoading] = useState(false);

  async function submit(e) {
    e.preventDefault();
    const next = compact({
      currentPassword: form.currentPassword ? null : 'Enter your current password.',
      newPassword: validatePassword(form.newPassword),
      confirm: form.confirm !== form.newPassword ? 'Passwords do not match.' : null,
    });
    setErrors(next);
    setMessage(null);
    if (Object.keys(next).length) return;
    setLoading(true);
    try {
      const res = await userApi.changePassword(form.currentPassword, form.newPassword);
      setForm({ currentPassword: '', newPassword: '', confirm: '' });
      setMessage({ tone: 'success', text: res.message });
    } catch (err) {
      setErrors(err.fieldErrors());
      setMessage({ tone: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-5 rounded-lg border border-line bg-surface p-6">
      <div>
        <h2 className="text-lg font-semibold">Change password</h2>
        <p className="mt-1 text-sm text-muted">Other devices signed in to your account will be logged out.</p>
      </div>
      {message && <Alert tone={message.tone}>{message.text}</Alert>}
      <Field label="Current password" error={errors.currentPassword}>
        {(p) => <TextInput {...p} type="password" autoComplete="current-password" value={form.currentPassword} onChange={(e) => setForm({ ...form, currentPassword: e.target.value })} />}
      </Field>
      <Field label="New password" error={errors.newPassword} hint="At least 8 characters, with a letter and a number.">
        {(p) => <TextInput {...p} type="password" autoComplete="new-password" value={form.newPassword} onChange={(e) => setForm({ ...form, newPassword: e.target.value })} />}
      </Field>
      <Field label="Confirm new password" error={errors.confirm}>
        {(p) => <TextInput {...p} type="password" autoComplete="new-password" value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} />}
      </Field>
      <Button type="submit" variant="secondary" loading={loading}>Change password</Button>
    </form>
  );
}

export default function Profile() {
  const { user } = useAuth();
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <PageHeader
        title="Profile"
        description={`Account created ${formatDate(user.createdAt)}.`}
        actions={<div className="flex items-center gap-4"><Link to="/preferences" className="text-sm font-semibold text-teal hover:underline">Shopping preferences</Link><RoleBadge role={user.role} /></div>}
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <DetailsForm />
        <PasswordForm />
      </div>
    </div>
  );
}
