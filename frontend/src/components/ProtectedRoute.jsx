/**
 * Route guards (frontend side of role-based access control).
 * The backend enforces the same rules; this only decides what to render.
 *   <ProtectedRoute />                    any logged-in user
 *   <ProtectedRoute roles={['admin']} />  administrators only
 */
import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from '../context/AuthContext';
import { Spinner } from './ui';

export function ProtectedRoute({ roles }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex justify-center py-24 text-muted" role="status" aria-label="Loading">
        <Spinner />
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }
  if (roles && !roles.includes(user.role)) {
    return <Navigate to="/forbidden" replace />;
  }
  return <Outlet />;
}

/** Where a user goes after logging in: the page they came from, or their home page. */
export function homePathFor(user, from) {
  if (from) return from;
  return user.role === 'admin' ? '/admin/agents' : '/dashboard';
}

/**
 * Login/register pages: send logged-in users on. This guard also performs the
 * redirect right after a successful login (the user state changes first), so
 * it must use the same destination rule as the login page.
 */
export function GuestOnlyRoute() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return null;
  if (user) return <Navigate to={homePathFor(user, location.state?.from)} replace />;
  return <Outlet />;
}
