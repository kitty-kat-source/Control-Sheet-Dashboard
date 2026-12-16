import React, { useCallback, useMemo } from 'react';
import { useAuth } from '@trimble-oss/trimble-id-react';
import { AppAuthContext } from './AppAuthContext';
import { getTidAuthConfig } from './tidConfig';

/**
 * Ensure identity_provider is on the TID authorize URL (belt-and-suspenders with
 * tidClient.tokenProvider.WithIdentityProvider).
 */
function withIdentityProviderParam(authorizeUrl, identityProvider) {
  if (!identityProvider || !authorizeUrl) return authorizeUrl;
  try {
    const next = new URL(authorizeUrl);
    if (!next.searchParams.get('identity_provider')) {
      next.searchParams.set('identity_provider', identityProvider);
    }
    return next.toString();
  } catch {
    return authorizeUrl;
  }
}

/** Maps Trimble ID useAuth into the shared AppAuthContext. */
export default function TidAuthBridge({ children }) {
  const {
    isLoading,
    isAuthenticated,
    user,
    error,
    loginWithRedirect: tidLoginWithRedirect,
    logout,
    getAccessTokenSilently,
    getTokens,
    handleCallback,
  } = useAuth();
  const { identityProvider } = getTidAuthConfig();

  const loginWithRedirect = useCallback(
    async (options = {}) => {
      const userOnRedirect = options.onRedirect;
      await tidLoginWithRedirect({
        ...options,
        onRedirect: (url) => {
          const next = withIdentityProviderParam(url, identityProvider);
          if (typeof userOnRedirect === 'function') {
            userOnRedirect(next);
            return;
          }
          window.location.assign(next);
        },
      });
    },
    [tidLoginWithRedirect, identityProvider]
  );

  const value = useMemo(
    () => ({
      provider: 'tid',
      isLoading,
      isAuthenticated,
      user,
      error,
      loginWithRedirect,
      logout,
      getAccessTokenSilently,
      getTokens,
      handleCallback,
    }),
    [
      isLoading,
      isAuthenticated,
      user,
      error,
      loginWithRedirect,
      logout,
      getAccessTokenSilently,
      getTokens,
      handleCallback,
    ]
  );

  return (
    <AppAuthContext.Provider value={value}>{children}</AppAuthContext.Provider>
  );
}
