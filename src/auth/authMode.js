import { getOktaAuthConfig } from './oktaConfig';
import { getTidAuthConfig } from './tidConfig';

/** @typedef {'tid' | 'okta' | 'none'} AuthProviderId */

/**
 * Resolve which IdP gates the SPA.
 *
 * - `VITE_AUTH_PROVIDER=tid|okta` forces a provider when that provider is configured
 * - Otherwise prefer Trimble ID (required for Assist agents/models/skills audiences)
 * - Fall back to Okta when only Okta SPA credentials are present
 *
 * Corporate Okta SSO into Trimble apps is usually Okta → Trimble ID federation:
 * keep `tid` and let users authenticate at Okta through Trimble ID.
 */
export function resolveAuthProvider() {
  const forced = String(import.meta.env.VITE_AUTH_PROVIDER || '')
    .trim()
    .toLowerCase();
  const tid = getTidAuthConfig();
  const okta = getOktaAuthConfig();

  if (forced === 'okta') {
    return okta.configured ? 'okta' : 'none';
  }
  if (forced === 'tid') {
    return tid.configured ? 'tid' : 'none';
  }

  if (tid.configured) return 'tid';
  if (okta.configured) return 'okta';
  return 'none';
}

export function getAuthProviderLabel(provider = resolveAuthProvider()) {
  if (provider === 'okta') return 'Okta';
  if (provider === 'tid') return 'Trimble ID';
  return 'identity provider';
}
