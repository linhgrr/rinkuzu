'use client';

import { createContext, use } from 'react';

interface AuthOptions {
  googleEnabled: boolean;
}

/** Google is on by default so a tree without a provider (tests, isolated stories) is unchanged. */
const AuthOptionsContext = createContext<AuthOptions>({ googleEnabled: true });

interface AuthOptionsProviderProps {
  /** Computed on the server by `isGoogleAuthEnabled()`; the client never reads `process.env`. */
  googleEnabled: boolean;
  children: React.ReactNode;
}

export function AuthOptionsProvider({ googleEnabled, children }: AuthOptionsProviderProps) {
  return <AuthOptionsContext value={{ googleEnabled }}>{children}</AuthOptionsContext>;
}

/** Whether the sign-in surfaces may offer Google (RIN-1929). */
export function useGoogleAuthEnabled(): boolean {
  return use(AuthOptionsContext).googleEnabled;
}
