import { BrowserRouter, Route, Routes } from 'react-router';
import { AuthProvider } from './context/AuthContext';
import { Layout } from './components/Layout';
import { GuestOnlyRoute, ProtectedRoute } from './components/ProtectedRoute';
import Home from './pages/Home';
import Search from './pages/Search';
import Dashboard from './pages/Dashboard';
import Profile from './pages/Profile';
import Login from './pages/auth/Login';
import Register from './pages/auth/Register';
import ForgotPassword from './pages/auth/ForgotPassword';
import ResetPassword from './pages/auth/ResetPassword';
import AgentMonitor from './pages/admin/AgentMonitor';
import TaskDetail from './pages/admin/TaskDetail';
import Users from './pages/admin/Users';
import { Forbidden, NotFound } from './pages/StatusPages';

/**
 * Routes
 *   public:         /, /search, /forgot-password, /reset-password
 *   guests only:    /login, /register
 *   logged in:      /dashboard, /profile
 *   administrators: /admin/agents, /admin/agents/tasks/:id, /admin/users
 * Future modules add their pages here (e.g. /seller/products for Module 4).
 */
export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Home />} />
            <Route path="search" element={<Search />} />
            <Route path="forgot-password" element={<ForgotPassword />} />
            <Route path="reset-password" element={<ResetPassword />} />
            <Route path="forbidden" element={<Forbidden />} />

            <Route element={<GuestOnlyRoute />}>
              <Route path="login" element={<Login />} />
              <Route path="register" element={<Register />} />
            </Route>

            <Route element={<ProtectedRoute />}>
              <Route path="dashboard" element={<Dashboard />} />
              <Route path="profile" element={<Profile />} />
            </Route>

            <Route element={<ProtectedRoute roles={['admin']} />}>
              <Route path="admin/agents" element={<AgentMonitor />} />
              <Route path="admin/agents/tasks/:id" element={<TaskDetail />} />
              <Route path="admin/users" element={<Users />} />
            </Route>

            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
