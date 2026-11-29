import type { VerifiedGoogleAccountData } from '@/interfaces/repositories/IAuthAccountRepository';

/** An account whose email was never verified and that still holds a stored password. */
export const UNVERIFIED_CREDENTIALS_FILTER = {
  emailVerified: { $not: { $type: 'date' } },
  password: { $type: 'string' },
} as const;

interface GoogleProfileUpdates {
  emailVerified: Date;
  lastLoginAt: Date;
  lastLoginIp: string | null;
  displayName?: string;
  avatar?: string;
}

export function buildGoogleProfileUpdates(data: VerifiedGoogleAccountData): GoogleProfileUpdates {
  return {
    emailVerified: data.now,
    lastLoginAt: data.now,
    lastLoginIp: data.ip,
    ...(data.displayName ? { displayName: data.displayName } : {}),
    ...(data.avatar ? { avatar: data.avatar } : {}),
  };
}

interface GoogleIdentity {
  provider: string;
  subject: string;
}

interface ClearedTokenFields {
  emailVerificationTokenHash: null;
  emailVerificationExpires: null;
  passwordResetTokenHash: null;
  passwordResetExpires: null;
}

interface UnsetPassword {
  password: 1;
}

interface GoogleIdentityLink {
  authIdentities: GoogleIdentity;
}

interface AuthVersionIncrement {
  authVersion: 1;
}

interface UnverifiedPasswordClearUpdate {
  $set: GoogleProfileUpdates & ClearedTokenFields;
  $unset: UnsetPassword;
  $addToSet: GoogleIdentityLink;
  $inc: AuthVersionIncrement;
}

/**
 * Links a Google identity into an unverified credentials account (RIN-1912). Whoever registered
 * the address first set that password, so it is removed together with the pending verification
 * and reset tokens; the authVersion bump ends every session the account already has.
 */
export function buildUnverifiedPasswordClearUpdate(
  data: VerifiedGoogleAccountData,
  identity: GoogleIdentity,
): UnverifiedPasswordClearUpdate {
  return {
    $set: {
      ...buildGoogleProfileUpdates(data),
      emailVerificationTokenHash: null,
      emailVerificationExpires: null,
      passwordResetTokenHash: null,
      passwordResetExpires: null,
    },
    $unset: { password: 1 },
    $addToSet: { authIdentities: identity },
    $inc: { authVersion: 1 },
  };
}
