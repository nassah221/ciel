/**
 * Client for the auth sidecar (`/api/auth/*`).
 *
 * The sidecar runs on port 8083 next to Traccar. When the app is served by
 * Traccar itself (port 8082) it is not behind the same origin, so the request
 * is addressed cross-origin; everywhere else (Vite dev, preview) `/api/auth`
 * is proxied and a plain relative path is used.
 */
const authBaseUrl = () =>
  window.location.port === '8082'
    ? `${window.location.protocol}//${window.location.hostname}:8083`
    : '';

export const authFetch = async (path, { body, headers, ...options } = {}) => {
  const response = await fetch(`${authBaseUrl()}${path}`, {
    ...options,
    headers: body ? { 'Content-Type': 'application/json', ...headers } : headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload.error || `Request failed with status ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return payload;
};

/** Status probe that never throws — the login screen must still render offline. */
export const fetchAuthStatus = async () => {
  try {
    return await authFetch('/api/auth/status');
  } catch {
    return { ok: false, registrationEnabled: false, email2faEnabled: false };
  }
};
