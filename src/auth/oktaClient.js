import { OktaAuth } from '@okta/okta-auth-js';
import { getOktaAuthConfig } from './oktaConfig';

const config = getOktaAuthConfig();

/**
 * Shared Okta Auth JS client (Authorization Code + PKCE).
 * @see https://developer.okta.com/docs/concepts/oauth-openid/
 */
const oktaClient = config.configured
  ? new OktaAuth({
      issuer: config.issuer,
      clientId: config.clientId,
      redirectUri: config.redirectUri,
      postLogoutRedirectUri: config.postLogoutRedirectUri,
      scopes: config.scopes,
      pkce: true,
      // Keep tokens in memory for SPA parity with Trimble ID v1.
      tokenManager: {
        storage: 'memory',
        autoRenew: true,
        expireEarlySeconds: 60,
      },
      services: {
        autoRenew: true,
        autoRemove: true,
      },
    })
  : null;

export default oktaClient;
