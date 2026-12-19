/**
 * One function per backend endpoint used by the frontend.
 */
import { api } from './client';

export const authApi = {
  me: () => api('/auth/me'),
  login: (email, password) => api('/auth/login', { method: 'POST', body: { email, password } }),
  register: (data) => api('/auth/register', { method: 'POST', body: data }),
  logout: () => api('/auth/logout', { method: 'POST' }),
  forgotPassword: (email) => api('/auth/forgot-password', { method: 'POST', body: { email } }),
  resetPassword: (token, newPassword) => api('/auth/reset-password', { method: 'POST', body: { token, newPassword } }),
};

export const userApi = {
  dashboard: () => api('/users/dashboard'),
  profile: () => api('/users/profile'),
  updateProfile: (data) => api('/users/profile', { method: 'PUT', body: data }),
  changePassword: (currentPassword, newPassword) =>
    api('/users/change-password', { method: 'PUT', body: { currentPassword, newPassword } }),
};

export const productApi = {
  categories: () => api('/products/categories'),
  facets: (category) => api('/products/facets', { query: { category } }),
  /** Keyword search (GET). params: q, category, minPrice, maxPrice, brands[], features[], inStock, sort, page, limit */
  keywordSearch: (params, signal) => api('/products/search', { query: params, signal }),
  /** Natural-language search (POST). */
  naturalSearch: (body, signal) => api('/products/search/natural', { method: 'POST', body, signal }),
};

export const adminApi = {
  users: (query) => api('/admin/users', { query }),
  userStats: () => api('/admin/users/stats'),
  setStatus: (id, status) => api(`/admin/users/${id}/status`, { method: 'PATCH', body: { status } }),
  setRole: (id, role) => api(`/admin/users/${id}/role`, { method: 'PATCH', body: { role } }),
};

export const agentApi = {
  status: () => api('/agents/status'),
  tasks: (query) => api('/agents/tasks', { query }),
  task: (id) => api(`/agents/tasks/${id}`),
  submit: (taskType, input) => api('/agents/tasks', { method: 'POST', body: { taskType, input } }),
};
