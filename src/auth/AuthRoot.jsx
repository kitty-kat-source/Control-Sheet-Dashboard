import React, { useCallback, useEffect, useState } from 'react';
import {
  AuthenticationGuard,
  TIDProvider,
} from '@trimble-oss/trimble-id-react';
import AppRoutes from '../AppRoutes';
import {
  getAuthProviderLabel,
  resolveAuthProvider,
} from './authMode';
import { useAppAuth } from './AppAuthContext';
import LoginScreen, { AuthStatusScreen } from './LoginScreen';
import OktaAuthProvider from './OktaAuthProvider';
import oktaClient from './oktaClient';
import { getOktaAuthConfig } from './oktaConfig';
import TidAuthBridge from './TidAuthBridge';
import tidClient from './tidClient';
import { getTidAuthConfig } from './tidConfig';
import { isCallbackPath, isLogoutCallbackPath } from './urlHelpers';

function AuthLoading({ message }) {
  return <AuthStatusScreen message={message} />;
}

function normalizePath(returnTo = '/') {
  const raw =
    returnTo && returnTo.startsWith('/') ? returnTo.split('?')[0] : '/';
  if (
    raw === '/callback' ||
    raw === '/login/callback' ||
    raw === '/logout-callback'
  ) {
    return '/';
  }
  return raw || '/';
}

/**
 * Soft navigate only — NEVER window.location.replace after login.
 * TID v1 (and our Okta memory token manager) store tokens in memory; a full
 * reload drops the session.
 */
function useSoftPath() {
  const [path, setPath] = useState(() => window.location.pathname || '/');

  const navigate = useCallback((next) => {
    const target = normalizePath(next);
    if (`${window.location.pathname}` !== target) {
      window.history.replaceState({}, document.title, target);
    }
    setPath(target);
  }, []);

  useEffect(() => {
    const onPop = () => setPath(window.location.pathname || '/');
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  return { path, navigate };
}

function LogoutCallbackView({ onGoHome, provider }) {
  const { loginWithRedirect } = useAppAuth();
  return (
    <LoginScreen
      provider={provider}
      onLogin={async () => {
        onGoHome('/');
        await loginWithRedirect();
      }}
    />
  );
}

function CallbackView({ onGoHome, provider }) {
  const { isLoading, isAuthenticated, error, loginWithRedirect } = useAppAuth();

  useEffect(() => {
    if (!isLoading && isAuthenticated) {
      onGoHome('/');
    }
  }, [isLoading, isAuthenticated, onGoHome]);

  if (error) {
    return (
      <LoginScreen
        provider={provider}
        onLogin={async () => {
          onGoHome('/');
          await loginWithRedirect();
        }}
        error={error}
      />
    );
  }

  return (
    <AuthLoading
      message={`Signing you in with ${getAuthProviderLabel(provider)}…`}
    />
  );
}

function AuthenticatedApp({ path, navigate, provider }) {
  const { isLoading, isAuthenticated, loginWithRedirect, error } = useAppAuth();

  if (isLogoutCallbackPath(path)) {
    return <LogoutCallbackView onGoHome={navigate} provider={provider} />;
  }

  if (isCallbackPath(path)) {
    return <CallbackView onGoHome={navigate} provider={provider} />;
  }

  if (isLoading) {
    return (
      <AuthLoading
        message={`Checking your ${getAuthProviderLabel(provider)} session…`}
      />
    );
  }

  if (!isAuthenticated) {
    return (
      <LoginScreen
        provider={provider}
        onLogin={async () => {
          await loginWithRedirect();
        }}
        error={error}
      />
    );
  }

  if (provider === 'tid') {
    return (
      <AuthenticationGuard
        renderComponent={<AppRoutes />}
        loader={
          <AuthLoading message="Checking your Trimble ID session…" />
        }
      />
    );
  }

  return <AppRoutes />;
}

function MissingConfigApp() {
  const tid = getTidAuthConfig();
  const okta = getOktaAuthConfig();
  const missing = [];
  if (!tid.configured) {
    if (!tid.configurationEndpoint) missing.push('VITE_TID_CONFIGURATION_ENDPOINT');
    if (!tid.clientId) missing.push('VITE_TID_CLIENT_ID');
    if (!tid.scopes.length) missing.push('VITE_TID_SCOPES');
  }
  if (!okta.configured) {
    if (!okta.issuer) missing.push('VITE_OKTA_ISSUER');
    if (!okta.clientId) missing.push('VITE_OKTA_CLIENT_ID');
  }

  return (
    <LoginScreen
      configured={false}
      provider="none"
      missingHint={`Missing identity config: ${missing.join(', ') || 'see .env.example'}. Add Trimble ID (VITE_TID_*) and/or Okta SPA (VITE_OKTA_*) values, then restart npm run dev.`}
      onLogin={() => {}}
    />
  );
}

function TidAuthApp() {
  const { path, navigate } = useSoftPath();

  const handleRedirect = useCallback(
    (authState) => {
      navigate(authState?.returnTo || '/');
    },
    [navigate]
  );

  return (
    <TIDProvider
      tidClient={tidClient}
      checkRedirectUrlMatch={false}
      onRedirectCallback={handleRedirect}
    >
      <TidAuthBridge>
        <AuthenticatedApp path={path} navigate={navigate} provider="tid" />
      </TidAuthBridge>
    </TIDProvider>
  );
}

function OktaAuthApp() {
  const { path, navigate } = useSoftPath();

  const handleRedirect = useCallback(
    (authState) => {
      navigate(authState?.returnTo || '/');
    },
    [navigate]
  );

  return (
    <OktaAuthProvider onRedirectCallback={handleRedirect}>
      <AuthenticatedApp path={path} navigate={navigate} provider="okta" />
    </OktaAuthProvider>
  );
}

function UiPreviewApp() {
  const handleRedirect = useCallback(() => {}, []);
  const provider = resolveAuthProvider();

  if (provider === 'okta' && oktaClient) {
    return (
      <OktaAuthProvider onRedirectCallback={handleRedirect}>
        <AppRoutes />
      </OktaAuthProvider>
    );
  }

  if (!tidClient) {
    return <AppRoutes />;
  }

  return (
    <TIDProvider
      tidClient={tidClient}
      checkRedirectUrlMatch={false}
      onRedirectCallback={handleRedirect}
    >
      <TidAuthBridge>
        <AppRoutes />
      </TidAuthBridge>
    </TIDProvider>
  );
}

export default function AuthRoot() {
  if (
    import.meta.env.DEV &&
    new URLSearchParams(window.location.search).has('uiPreview')
  ) {
    return <UiPreviewApp />;
  }

  const provider = resolveAuthProvider();
  if (provider === 'tid') return <TidAuthApp />;
  if (provider === 'okta') return <OktaAuthApp />;
  return <MissingConfigApp />;
}
