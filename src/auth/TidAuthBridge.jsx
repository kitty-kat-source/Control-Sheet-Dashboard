import React, { useMemo } from 'react';
import { useAuth } from '@trimble-oss/trimble-id-react';
import { AppAuthContext } from './AppAuthContext';

/** Maps Trimble ID useAuth into the shared AppAuthContext. */
export default function TidAuthBridge({ children }) {
  const {
    isLoading,
    isAuthenticated,
    user,
    error,
    loginWithRedirect,
    logout,
    getAccessTokenSilently,
    getTokens,
    handleCallback,
  } = useAuth();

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
