import { BrowserRouter, Route, Routes } from 'react-router';
import { AuthProvider } from './context/AuthContext';
import { Layout } from './components/Layout';
import { GuestOnlyRoute, ProtectedRoute } from './components/ProtectedRoute';
import Home from './pages/Home';
import Search from './pages/Search';
import Assistant from './pages/Assistant';
import Dashboard from './pages/Dashboard';
import Preferences from './pages/Preferences';
import Profile from './pages/Profile';
import Login from './pages/auth/Login';
import Register from './pages/auth/Register';
import ForgotPassword from './pages/auth/ForgotPassword';
import ResetPassword from './pages/auth/ResetPassword';
import AgentMonitor from './pages/admin/AgentMonitor';
import TaskDetail from './pages/admin/TaskDetail';
import Users from './pages/admin/Users';
import Categories from './pages/admin/Categories';
import ProductDetail from './pages/ProductDetail';
import SellerProducts from './pages/seller/Products';
import ProductForm from './pages/seller/ProductForm';
import { Cart, Checkout, OrderConfirmation, OrderDetail, Orders, Payments } from './pages/orders/CustomerOrders';
import SellerOrders from './pages/orders/SellerOrders';
import { FraudCase, FraudHistory, FraudLayout, FraudQueue, FraudSettings } from './pages/admin/Fraud';
import Forecast from './pages/insights/Forecast';
import { Analytics, CompareProducts, Report } from './pages/insights/Analytics';
import { Inventory, StockPlan } from './pages/insights/Inventory';
import { PriceDetail, Pricing } from './pages/insights/Pricing';
import { SellerCentre, WidePage } from './components/panels';
import { Forbidden, NotFound } from './pages/StatusPages';

/**
 * Routes
 *   public:         /, /search, /assistant, /products/:id, /forgot-password, /reset-password
 *   guests only:    /login, /register
 *   logged in:      /dashboard, /profile, /preferences
 *   administrators: /admin/agents, /admin/agents/tasks/:id, /admin/users, /admin/categories
 *   sellers/admins: /seller/products, /seller/products/new, /seller/products/:id
 *   Module 7  Order Management:  /cart, /checkout, /orders (customers), /seller/orders, /admin/payments
 *   Module 8  Fraud Detection:   /admin/fraud
 *   Module 9  Sales Forecasting: /seller/forecast (sellers and administrators)
 *   Modules 10-12 (interface only, sample data): /seller/analytics, /seller/inventory, /seller/pricing
 */
export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Home />} />
            <Route path="search" element={<Search />} />
            <Route path="assistant" element={<Assistant />} />
            <Route path="products/:id" element={<ProductDetail />} />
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
              <Route path="preferences" element={<Preferences />} />
              <Route element={<WidePage />}>
                <Route path="cart" element={<Cart />} />
                <Route path="checkout" element={<Checkout />} />
                <Route path="orders" element={<Orders />} />
                <Route path="orders/:number" element={<OrderDetail />} />
                <Route path="orders/:number/confirmation" element={<OrderConfirmation />} />
              </Route>
            </Route>

            <Route element={<ProtectedRoute roles={['seller', 'admin']} />}>
              <Route path="seller/products" element={<SellerProducts />} />
              <Route path="seller/products/new" element={<ProductForm key="new" />} />
              <Route path="seller/products/:id" element={<ProductForm />} />
              <Route element={<SellerCentre />}>
                <Route path="seller/analytics" element={<Analytics />} />
                <Route path="seller/analytics/compare" element={<CompareProducts />} />
                <Route path="seller/analytics/report" element={<Report />} />
                <Route path="seller/orders" element={<SellerOrders />} />
                <Route path="seller/forecast" element={<Forecast />} />
                <Route path="seller/inventory" element={<Inventory />} />
                <Route path="seller/inventory/:id" element={<StockPlan />} />
                <Route path="seller/pricing" element={<Pricing />} />
                <Route path="seller/pricing/:id" element={<PriceDetail />} />
              </Route>
            </Route>

            <Route element={<ProtectedRoute roles={['admin']} />}>
              <Route element={<WidePage />}>
                <Route path="admin/payments" element={<Payments />} />
                <Route path="admin/fraud" element={<FraudLayout />}>
                  <Route index element={<FraudQueue />} />
                  <Route path="cases/:number" element={<FraudCase />} />
                  <Route path="history" element={<FraudHistory />} />
                  <Route path="settings" element={<FraudSettings />} />
                </Route>
              </Route>
              <Route path="admin/categories" element={<Categories />} />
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
