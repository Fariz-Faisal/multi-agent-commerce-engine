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
  detail: (id) => api(`/products/${id}`),
  similar: (id, limit) => api(`/products/${id}/similar`, { query: { limit } }),
  recordView: (id) => api(`/products/${id}/view`, { method: 'POST' }),
  facets: (category) => api('/products/facets', { query: { category } }),
  /** Keyword search (GET). params: q, category, minPrice, maxPrice, brands[], features[], inStock, sort, page, limit */
  keywordSearch: (params, signal) => api('/products/search', { query: params, signal }),
  /** Natural-language search (POST). */
  naturalSearch: (body, signal) => api('/products/search/natural', { method: 'POST', body, signal }),
};

export const recommendationApi = {
  personal: (limit) => api('/recommendations', { query: { limit } }),
  preferences: () => api('/recommendations/preferences'),
  savePreferences: (data) => api('/recommendations/preferences', { method: 'PUT', body: data }),
  clearHistory: () => api('/recommendations/history', { method: 'DELETE' }),
};

export const assistantApi = {
  send: (body) => api('/assistant/messages', { method: 'POST', body }),
  conversations: () => api('/assistant/conversations'),
  conversation: (id) => api(`/assistant/conversations/${id}`),
  remove: (id) => api(`/assistant/conversations/${id}`, { method: 'DELETE' }),
};

/** Product Management (sellers: own listings, administrators: all) */
export const listingApi = {
  formOptions: () => api('/seller/products/form-options'),
  list: (query) => api('/seller/products', { query }),
  get: (id) => api(`/seller/products/${id}`),
  create: (data) => api('/seller/products', { method: 'POST', body: data }),
  update: (id, data) => api(`/seller/products/${id}`, { method: 'PUT', body: data }),
  updateInventory: (id, data) => api(`/seller/products/${id}/inventory`, { method: 'PATCH', body: data }),
  publish: (id) => api(`/seller/products/${id}/publish`, { method: 'POST' }),
  unpublish: (id) => api(`/seller/products/${id}/unpublish`, { method: 'POST' }),
  remove: (id) => api(`/seller/products/${id}`, { method: 'DELETE' }),
  addImage: (id, file) => api(`/seller/products/${id}/images`, { method: 'POST', file }),
  removeImage: (id, imageId) => api(`/seller/products/${id}/images/${imageId}`, { method: 'DELETE' }),
  makeMainImage: (id, imageId) => api(`/seller/products/${id}/images/${imageId}/main`, { method: 'POST' }),
};

export const adminApi = {
  createCategory: (data) => api('/admin/categories', { method: 'POST', body: data }),
  updateCategory: (id, data) => api(`/admin/categories/${id}`, { method: 'PUT', body: data }),
  deleteCategory: (id) => api(`/admin/categories/${id}`, { method: 'DELETE' }),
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

/** Order Management (Module 7) */
export const cartApi = {
  get: () => api('/cart'),
  add: (productId, quantity = 1) => api('/cart/items', { method: 'POST', body: { productId, quantity } }),
  setQuantity: (productId, quantity) => api(`/cart/items/${productId}`, { method: 'PATCH', body: { quantity } }),
  remove: (productId) => api(`/cart/items/${productId}`, { method: 'DELETE' }),
};

export const orderApi = {
  checkout: (body) => api('/orders', { method: 'POST', body }),
  list: (query) => api('/orders', { query }),
  get: (number) => api(`/orders/${number}`),
  cancel: (number, reason) => api(`/orders/${number}/cancel`, { method: 'POST', body: { reason } }),
  sellerList: (query) => api('/seller/orders', { query }),
  advance: (number, status) => api(`/seller/orders/${number}/status`, { method: 'POST', body: { status } }),
  payments: (query) => api('/admin/payments', { query }),
};

/** Fraud Detection (Module 8) */
export const fraudApi = {
  cases: (query) => api('/admin/fraud/cases', { query }),
  get: (number) => api(`/admin/fraud/cases/${number}`),
  decide: (number, decision, note) => api(`/admin/fraud/cases/${number}/decision`, { method: 'POST', body: { decision, note } }),
  settings: () => api('/admin/fraud/settings'),
  saveSettings: (review, alert) => api('/admin/fraud/settings', { method: 'PUT', body: { review, alert } }),
};

/** Sales Forecasting (Module 9) */
export const forecastApi = {
  get: (query) => api('/seller/forecast', { query }),
};
