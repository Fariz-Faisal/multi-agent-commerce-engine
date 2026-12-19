import { ButtonLink } from '../components/ui';

export function NotFound() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-24 sm:px-6">
      <h1 className="display text-4xl">This page does not exist</h1>
      <p className="mt-3 text-ink-soft">The address may be mistyped, or the page has moved.</p>
      <div className="mt-8 flex gap-3">
        <ButtonLink to="/">Go to the home page</ButtonLink>
        <ButtonLink to="/search" variant="secondary">Search products</ButtonLink>
      </div>
    </div>
  );
}

export function Forbidden() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-24 sm:px-6">
      <h1 className="display text-4xl">This area is for administrators</h1>
      <p className="mt-3 text-ink-soft">
        Your account does not have permission to open it. If you need access, ask an administrator to change your role.
      </p>
      <div className="mt-8 flex gap-3">
        <ButtonLink to="/dashboard">Go to your dashboard</ButtonLink>
      </div>
    </div>
  );
}
