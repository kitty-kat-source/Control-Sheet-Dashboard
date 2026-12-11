/** Shared URL helpers for TID and Okta SPA redirect config. */

export function trim(value) {
  return String(value || '').trim();
}

export function parseScopes(raw) {
  return trim(raw)
    .split(/[,\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Keep path from env/absolute URL, but always use the current origin (port-safe). */
export function resolveAppUrl(configured, fallbackPath) {
  const origin = window.location.origin;
  const raw = trim(configured);
  if (!raw) return `${origin}${fallbackPath}`;
  try {
    if (/^https?:\/\//i.test(raw)) {
      const u = new URL(raw);
      return `${origin}${u.pathname}${u.search}`;
    }
  } catch {
    /* fall through */
  }
  const path = raw.startsWith('/') ? raw : `/${raw}`;
  return `${origin}${path}`;
}

export function isCallbackPath(pathname = window.location.pathname) {
  return (
    pathname === '/callback' ||
    pathname.endsWith('/callback') ||
    pathname === '/login/callback' ||
    pathname.endsWith('/login/callback')
  );
}

export function isLogoutCallbackPath(pathname = window.location.pathname) {
  return (
    pathname === '/logout-callback' || pathname.endsWith('/logout-callback')
  );
}
