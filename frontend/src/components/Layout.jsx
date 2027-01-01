import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { useAuth } from '../context/AuthContext';
import { Logo } from './Logo';
import { ButtonLink, RoleBadge } from './ui';

function navClass({ isActive }) {
  return `whitespace-nowrap rounded-md px-2 py-2 text-sm font-semibold transition-colors ${
    isActive ? 'bg-teal-tint text-teal-dark' : 'text-ink-soft hover:bg-ink/5 hover:text-ink'
  }`;
}

export function Header() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);

  useEffect(() => setOpen(false), [location.pathname]);

  const links = [
    { to: '/search', label: 'Search', show: true },
    { to: '/assistant', label: 'Assistant', show: true },
    { to: '/dashboard', label: 'Dashboard', show: Boolean(user) },
    { to: '/seller/products', label: user?.role === 'admin' ? 'Products' : 'My products', show: user?.role === 'seller' || user?.role === 'admin' },
    { to: '/orders', label: 'Orders', show: user?.role === 'customer' },
    { to: '/cart', label: 'Cart', show: user?.role === 'customer' },
    { to: '/seller/analytics', label: 'Seller centre', show: user?.role === 'seller' },
    { to: '/admin/categories', label: 'Categories', show: user?.role === 'admin' },
    { to: '/admin/agents', label: 'Agent Monitor', show: user?.role === 'admin' },
    { to: '/admin/users', label: 'Users', show: user?.role === 'admin' },
    { to: '/admin/payments', label: 'Payments', show: user?.role === 'admin' },
    { to: '/admin/fraud', label: 'Fraud', show: user?.role === 'admin' },
  ].filter((l) => l.show);

  async function handleLogout() {
    await logout();
    navigate('/');
  }

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-paper/90 backdrop-blur">
      <div className="brand-rule" aria-hidden="true" />
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 sm:px-6">
        <Link to="/" className="shrink-0" aria-label="MICE home">
          <Logo />
        </Link>

        <nav className="ml-4 hidden items-center gap-0.5 whitespace-nowrap lg:flex" aria-label="Main">
          {links.map((l) => (
            <NavLink key={l.to} to={l.to} className={navClass}>
              {l.label}
            </NavLink>
          ))}
        </nav>

        <div className="ml-auto hidden items-center gap-3 lg:flex">
          {user ? (
            <>
              <Link to="/profile" className="flex items-center gap-2 rounded-md px-2 py-1 hover:bg-ink/5">
                <span className="whitespace-nowrap text-sm font-semibold">{user.fullName}</span>
                <RoleBadge role={user.role} />
              </Link>
              <button onClick={handleLogout} className="whitespace-nowrap rounded-md px-2 py-2 text-sm font-semibold text-ink-soft hover:text-ink">
                Log out
              </button>
            </>
          ) : (
            <>
              <NavLink to="/login" className={navClass}>Log in</NavLink>
              <ButtonLink to="/register" size="sm">Create account</ButtonLink>
            </>
          )}
        </div>

        <button
          className="ml-auto rounded-md p-2 lg:hidden"
          aria-expanded={open}
          aria-controls="mobile-menu"
          aria-label={open ? 'Close menu' : 'Open menu'}
          onClick={() => setOpen((o) => !o)}
        >
          <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            {open ? <path d="M6 6l12 12M18 6 6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
          </svg>
        </button>
      </div>

      {open && (
        <div id="mobile-menu" className="border-t border-line bg-paper px-4 pb-4 lg:hidden">
          <nav className="flex flex-col gap-1 pt-3" aria-label="Mobile">
            {links.map((l) => (
              <NavLink key={l.to} to={l.to} className={navClass}>{l.label}</NavLink>
            ))}
            {user ? (
              <>
                <NavLink to="/profile" className={navClass}>Profile</NavLink>
                <button onClick={handleLogout} className="rounded-md px-3 py-2 text-left text-sm font-semibold text-ink-soft">
                  Log out
                </button>
              </>
            ) : (
              <>
                <NavLink to="/login" className={navClass}>Log in</NavLink>
                <NavLink to="/register" className={navClass}>Create account</NavLink>
              </>
            )}
          </nav>
        </div>
      )}
    </header>
  );
}

export function Footer() {
  return (
    <footer className="mt-24 border-t border-line">
      <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-8 text-sm text-muted sm:flex-row sm:justify-between sm:px-6">
        <p>Multi-Agent Intelligent Commerce Engine, Final Year Project, SZABIST Islamabad, Fall 2026.</p>
        <p>Ali Afzal, Fariz Faisal and Mahtab Ul Hassan. Supervised by Mr. Fakhar ul Islam.</p>
      </div>
    </footer>
  );
}

export function Layout() {
  const { pathname } = useLocation();
  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-surface focus:px-3 focus:py-2">
        Skip to content
      </a>
      <Header />
      <main id="main" className="flex-1">
        <div key={pathname} className="page-enter">
          <Outlet />
        </div>
      </main>
      <Footer />
    </div>
  );
}
