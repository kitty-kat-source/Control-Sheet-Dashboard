import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  ModusWcAlert,
  ModusWcBadge,
  ModusWcButton,
  ModusWcCard,
  ModusWcIcon,
  ModusWcLogo,
  ModusWcTypography,
} from '@trimble-oss/moduswebcomponents-react';
import { fadeUp } from '../motion/presets';
import { getAuthProviderLabel } from './authMode';
import { getOktaAuthConfig } from './oktaConfig';
import '../styles/surface-helpers.css';
import '../styles/login.css';

/** Full-height canvas + centered column shared by the sign-in and session-check screens. */
function LoginFrame({ children }) {
  const reduceMotion = useReducedMotion();
  const enter = fadeUp(reduceMotion, 12);

  return (
    <main className="login-screen">
      <motion.div
        className="login-stage"
        initial={enter.initial}
        animate={enter.animate}
        transition={{ ...enter.transition, duration: 0.48 }}
      >
        <ModusWcCard bordered padding="comfortable">
          <div className="flex min-w-0 flex-col gap-4">
            <ModusWcLogo name="trimble" customClass="login-logo" />
            {children}
          </div>
        </ModusWcCard>
      </motion.div>
    </main>
  );
}

/** Shown while the active IdP resolves the session or finishes the redirect callback. */
export function AuthStatusScreen({
  message = 'Checking your identity session…',
}) {
  return (
    <LoginFrame>
      <div role="status" aria-live="polite">
        <ModusWcTypography hierarchy="p" size="md" label={message} />
      </div>
    </LoginFrame>
  );
}

function providerBlurb(provider) {
  if (provider === 'okta') {
    return 'Sign in with Okta (OIDC authorization code + PKCE) to view live control status and owners.';
  }
  if (provider === 'tid') {
    return 'Sign in with Trimble ID (corporate Okta SSO when federated) to view live control status and owners, and to run checklist audits with your user token.';
  }
  return 'Configure Trimble ID and/or Okta SPA credentials to sign in.';
}

export default function LoginScreen({
  onLogin,
  error,
  configured = true,
  missingHint = '',
  provider = 'tid',
}) {
  const errorMessage = error ? error.message || String(error) : '';
  const label = getAuthProviderLabel(provider);
  const okta = getOktaAuthConfig();
  const showOktaHint = provider === 'tid' && okta.configured;
  const showAssistOktaWarning = provider === 'okta';

  return (
    <LoginFrame>
      <div className="flex min-w-0 flex-col gap-2">
        <div>
          <ModusWcBadge color="default" size="sm" variant="outlined">
            <span>Control operations</span>
          </ModusWcBadge>
        </div>
        <ModusWcTypography
          hierarchy="h1"
          size="2xl"
          weight="semibold"
          customClass="!m-0"
          label="Control sheet dashboard"
        />
        <ModusWcTypography
          hierarchy="p"
          size="md"
          customClass="surface-muted !m-0"
          label={providerBlurb(provider)}
        />
      </div>

      <div className="flex min-w-0 flex-col gap-2">
        {!configured ? (
          <ModusWcAlert
            variant="error"
            role="alert"
            alertTitle="Sign-in isn't set up"
            alertDescription={
              missingHint ||
              'Add VITE_TID_* and/or VITE_OKTA_* values to .env, then restart the dev server.'
            }
          />
        ) : null}

        {showOktaHint ? (
          <ModusWcAlert
            variant="success"
            role="status"
            alertTitle="Okta federation credentials loaded"
            alertDescription={`Issuer and client ID are set${
              okta.domain ? ` (${okta.domain})` : ''
            }. Sign-in still uses Trimble ID; Okta is the federated IdP when your org has linked them.`}
          />
        ) : null}

        {showAssistOktaWarning ? (
          <ModusWcAlert
            variant="information"
            role="status"
            alertTitle="Assist needs Trimble ID"
            alertDescription="Okta signs you into this dashboard. Trimble Assist and Agents API still expect a Trimble ID token with agents, models, and skills. Prefer VITE_AUTH_PROVIDER=tid with Okta→Trimble ID federation for checklist runs."
          />
        ) : null}

        {errorMessage ? (
          <ModusWcAlert
            variant="error"
            role="alert"
            alertTitle="We couldn't sign you in"
            alertDescription={errorMessage}
          />
        ) : null}
      </div>

      <div className="flex justify-end">
        <ModusWcButton
          color="primary"
          variant="filled"
          size="sm"
          disabled={!configured}
          aria-label={`Sign in with ${label}`}
          onButtonClick={onLogin}
        >
          <ModusWcIcon name="sign-in" version="2.0" size="xs" decorative />
          <span>Sign in</span>
        </ModusWcButton>
      </div>
    </LoginFrame>
  );
}
