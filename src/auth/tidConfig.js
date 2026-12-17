/**
 * Browser-side Trimble ID (user login) settings.
 * Must use VITE_* keys so Vite exposes them to the client.
 * Never put TID_CLIENT_SECRET here — that stays server-only for n8n.
 */

import {
  isCallbackPath,
  isLogoutCallbackPath,
  parseScopes,
  resolveAppUrl,
  trim,
} from './urlHelpers';

export function getTidAuthConfig() {
  const configurationEndpoint = trim(
    import.meta.env.VITE_TID_CONFIGURATION_ENDPOINT
  );
  const clientId = trim(import.meta.env.VITE_TID_CLIENT_ID);
  const redirectUrl = resolveAppUrl(
    import.meta.env.VITE_TID_REDIRECT_URL,
    '/callback'
  );
  const logoutRedirectUrl = resolveAppUrl(
    import.meta.env.VITE_TID_LOGOUT_REDIRECT_URL,
    '/logout-callback'
  );
  // Merged into SPA login. Prefer agents,models,skills so both Agents API
  // and Assist iframe modes work after one sign-in (panel can switch).
  const scopes = [
    ...parseScopes(import.meta.env.VITE_TID_SCOPES),
    ...parseScopes(import.meta.env.VITE_ASSIST_API_SCOPE),
  ].filter((scope, index, all) => all.indexOf(scope) === index);

  // Forces TID /oauth/authorize to federate to Okta (e.g. okta_trimble).
  // Confirm the exact value with Okta / TID admins — Assist still uses the TID token.
  const identityProvider = trim(import.meta.env.VITE_TID_IDENTITY_PROVIDER);

  const configured = Boolean(
    configurationEndpoint && clientId && scopes.length > 0
  );

  return {
    configured,
    configurationEndpoint,
    clientId,
    redirectUrl,
    logoutRedirectUrl,
    scopes,
    identityProvider,
  };
}

export { isCallbackPath, isLogoutCallbackPath };
