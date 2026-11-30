import { env } from '@/lib/env';

/**
 * Whether Google sign-in is configured on this deployment. The one source of truth for the
 * auth pages and the guest save surfaces (RIN-1929): `env.ts` already rejects a half-set pair.
 * Server only: client components receive the value through `AuthOptionsProvider`.
 */
export function isGoogleAuthEnabled(): boolean {
  return Boolean(env.AUTH_GOOGLE_ID && env.AUTH_GOOGLE_SECRET);
}
