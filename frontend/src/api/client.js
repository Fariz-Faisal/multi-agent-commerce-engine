/**
 * Small fetch wrapper for the Express API.
 * - Always sends the httpOnly auth cookie (credentials: 'include').
 * - Normalizes errors into ApiError { status, code, message, details }.
 */
export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details || [];
  }

  /** Field errors as { fieldName: message } for forms. */
  fieldErrors() {
    return Object.fromEntries(this.details.map((d) => [d.field.split('.').pop(), d.message]));
  }
}

const BASE = import.meta.env.VITE_API_BASE || '/api';

export async function api(path, { method = 'GET', body, query, signal, file } = {}) {
  let url = `${BASE}${path}`;
  if (query) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined || value === null || value === '' || (Array.isArray(value) && !value.length)) continue;
      params.set(key, Array.isArray(value) ? value.join(',') : String(value));
    }
    const qs = params.toString();
    if (qs) url += `?${qs}`;
  }

  let response;
  try {
    response = await fetch(url, {
      method,
      credentials: 'include',
      headers: file ? { 'Content-Type': file.type } : body ? { 'Content-Type': 'application/json' } : undefined,
      body: file || (body ? JSON.stringify(body) : undefined),
      signal,
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the server. Check that the backend is running.');
  }

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok || payload?.success === false) {
    const err = payload?.error || {};
    throw new ApiError(
      response.status,
      err.code || 'HTTP_ERROR',
      err.message || `Request failed (${response.status}).`,
      err.details
    );
  }
  return payload;
}
