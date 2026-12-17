import { createContext, useContext } from 'react';
import { resolveAuthProvider } from './authMode';

/**
 * Unified SPA auth surface (mirrors Trimble ID useAuth fields the app uses).
 * Provided by TidAuthBridge or OktaAuthProvider.
 */
export const AppAuthContext = createContext(null);

export function useAppAuth() {
  const ctx = useContext(AppAuthContext);
  if (!ctx) {
    throw new Error('useAppAuth must be used within an auth provider');
  }
  return ctx;
}

/** Safe for shell chrome that may render outside the gate in uiPreview. */
export function useAppAuthOptional() {
  return useContext(AppAuthContext);
}

export function useAuthProviderId() {
  return useAppAuthOptional()?.provider ?? resolveAuthProvider();
}
