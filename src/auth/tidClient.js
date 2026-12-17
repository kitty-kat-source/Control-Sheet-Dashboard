import { TIDClient } from '@trimble-oss/trimble-id-react';
import { getTidAuthConfig } from './tidConfig';

const config = getTidAuthConfig();

/** Shared TID client for SPA login (Authorization Code + PKCE via SDK). */
const tidClient = config.configured
  ? new TIDClient({
      config: {
        configurationEndpoint: config.configurationEndpoint,
        clientId: config.clientId,
        redirectUrl: config.redirectUrl,
        logoutRedirectUrl: config.logoutRedirectUrl,
        scopes: config.scopes,
      },
    })
  : null;

// TID React SDK config has no identityProvider field; the underlying
// AuthorizationCodeGrantTokenProvider supports WithIdentityProvider so the
// authorize URL includes identity_provider=<value> (e.g. okta_trimble → Okta SSO).
if (tidClient?.tokenProvider && config.identityProvider) {
  tidClient.tokenProvider = tidClient.tokenProvider.WithIdentityProvider(
    config.identityProvider
  );
}

export default tidClient;
