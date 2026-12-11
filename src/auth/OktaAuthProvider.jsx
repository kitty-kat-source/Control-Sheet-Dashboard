import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AppAuthContext } from './AppAuthContext';
import oktaClient from './oktaClient';

function claimsToUser(claims) {
  if (!claims || typeof claims !== 'object') return null;
  return {
    name: claims.name || claims.preferred_username || '',
    email: claims.email || '',
    preferred_username: claims.preferred_username || claims.email || '',
    sub: claims.sub || '',
    ...claims,
  };
}

function toError(err) {
  if (!err) return null;
  if (err instanceof Error) return err;
  return new Error(String(err?.message || err));
}

/**
 * Okta Auth JS provider — Authorization Code + PKCE redirect model.
 * @see https://developer.okta.com/docs/guides/sign-into-spa-redirect/react/main/
 */
export default function OktaAuthProvider({ children, onRedirectCallback }) {
  const [isLoading, setIsLoading] = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [user, setUser] = useState(null);
  const [error, setError] = useState(null);

  const syncFromAuthState = useCallback(async (authState) => {
    const state =
      authState || (await oktaClient.authStateManager.getAuthState());
    const nextUser = claimsToUser(state?.idToken?.claims);
    setIsAuthenticated(Boolean(state?.isAuthenticated));
    setUser(nextUser);
    setError(state?.error ? toError(state.error) : null);
    return state;
  }, []);

  useEffect(() => {
    if (!oktaClient) {
      setIsLoading(false);
      setError(new Error('Okta is not configured'));
      return undefined;
    }

    let cancelled = false;

    async function bootstrap() {
      setIsLoading(true);
      try {
        await oktaClient.start();
        if (oktaClient.isLoginRedirect()) {
          await oktaClient.handleLoginRedirect();
          if (!cancelled) {
            const returnTo = oktaClient.getOriginalUri() || '/';
            await syncFromAuthState();
            onRedirectCallback?.({ returnTo });
          }
        } else {
          await oktaClient.authStateManager.updateAuthState();
          if (!cancelled) await syncFromAuthState();
        }
      } catch (err) {
        if (!cancelled) {
          setError(toError(err));
          setIsAuthenticated(false);
          setUser(null);
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }

    void bootstrap();

    const handler = (authState) => {
      if (cancelled) return;
      void syncFromAuthState(authState).finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    };
    oktaClient.authStateManager.subscribe(handler);

    return () => {
      cancelled = true;
      oktaClient.authStateManager.unsubscribe(handler);
      void oktaClient.stop();
    };
  }, [onRedirectCallback, syncFromAuthState]);

  const loginWithRedirect = useCallback(async (options = {}) => {
    setError(null);
    const originalUri =
      typeof options.returnTo === 'string'
        ? options.returnTo
        : window.location.pathname || '/';
    await oktaClient.signInWithRedirect({ originalUri });
  }, []);

  const logout = useCallback(async (options = {}) => {
    setError(null);
    if (options.disabledAutoRedirect) {
      try {
        await oktaClient.revokeAccessToken();
      } catch {
        /* best effort */
      }
      await oktaClient.tokenManager.clear();
      setIsAuthenticated(false);
      setUser(null);
      return;
    }
    await oktaClient.signOut({ clearTokensBeforeRedirect: true });
  }, []);

  const getAccessTokenSilently = useCallback(async () => {
    let token = await oktaClient.getAccessToken();
    if (!token) {
      try {
        await oktaClient.tokenManager.renew('accessToken');
      } catch {
        /* fall through */
      }
      token = await oktaClient.getAccessToken();
    }
    if (!token) {
      throw new Error('Okta access token not found');
    }
    return token;
  }, []);

  const getTokens = useCallback(async () => {
    const accessToken = await oktaClient.tokenManager.get('accessToken');
    const idToken = await oktaClient.tokenManager.get('idToken');
    const refreshToken = await oktaClient.tokenManager.get('refreshToken');
    if (!accessToken?.accessToken) {
      throw new Error('Okta tokens not found');
    }
    return {
      access_token: accessToken.accessToken,
      id_token: idToken?.idToken || '',
      refresh_token: refreshToken?.refreshToken || '',
      expires_in: accessToken.expiresAt
        ? Math.max(0, accessToken.expiresAt - Math.floor(Date.now() / 1000))
        : 0,
      token_type: accessToken.tokenType || 'Bearer',
    };
  }, []);

  const handleCallback = useCallback(async () => {
    await oktaClient.handleLoginRedirect();
    await syncFromAuthState();
    return { returnTo: oktaClient.getOriginalUri() || '/' };
  }, [syncFromAuthState]);

  const value = useMemo(
    () => ({
      provider: 'okta',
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
