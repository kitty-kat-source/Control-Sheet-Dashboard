/**
 * Browser-side Okta OIDC (SPA) settings — Authorization Code + PKCE.
 * Docs: https://developer.okta.com/docs/guides/sign-into-spa-redirect/react/main/
 * Never put an Okta client secret in VITE_* keys (public SPA client).
 */

import { parseScopes, resolveAppUrl, trim } from './urlHelpers';

function domainFromIssuer(issuer) {
  try {
    return new URL(issuer).hostname;
  } catch {
    return '';
  }
}

/**
 * Normalize issuer to an authorization-server base URL.
 * Accepts org domain, issuer URL, or full .well-known URL.
 */
export function normalizeOktaIssuer(raw) {
  const value = trim(raw);
  if (!value) return '';
  try {
    if (/^https?:\/\//i.test(value)) {
      const u = new URL(value);
      let path = u.pathname.replace(/\/$/, '');
      if (path.endsWith('/.well-known/openid-configuration')) {
        path = path.slice(0, -'/.well-known/openid-configuration'.length);
      }
      if (!path || path === '/') {
        // Org URL without auth server → default authorization server
        return `${u.origin}/oauth2/default`;
      }
      return `${u.origin}${path}`;
    }
  } catch {
    return '';
  }
  // Bare domain → default auth server
  const host = value.replace(/^https?:\/\//i, '').replace(/\/$/, '');
  return `https://${host}/oauth2/default`;
}

export function getOktaAuthConfig() {
  const issuer = normalizeOktaIssuer(
    import.meta.env.VITE_OKTA_ISSUER || import.meta.env.VITE_OKTA_DOMAIN
  );
  const clientId = trim(import.meta.env.VITE_OKTA_CLIENT_ID);
  const domain =
    trim(import.meta.env.VITE_OKTA_DOMAIN) || domainFromIssuer(issuer);
  const redirectUri = resolveAppUrl(
    import.meta.env.VITE_OKTA_REDIRECT_URI ||
      import.meta.env.VITE_TID_REDIRECT_URL,
    '/callback'
  );
  const postLogoutRedirectUri = resolveAppUrl(
    import.meta.env.VITE_OKTA_LOGOUT_REDIRECT_URI ||
      import.meta.env.VITE_TID_LOGOUT_REDIRECT_URL,
    '/logout-callback'
  );
  const scopes = parseScopes(
    import.meta.env.VITE_OKTA_SCOPES ||
      'openid,profile,email,offline_access'
  );

  const configured = Boolean(issuer && clientId && scopes.length > 0);

  return {
    configured,
    issuer,
    domain,
    clientId,
    redirectUri,
    postLogoutRedirectUri,
    scopes,
  };
}
