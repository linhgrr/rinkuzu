import mongoose, { Document, Schema, Types } from 'mongoose';

import { locales, type Locale } from '@/i18n/config';
import { PASSWORD_MIN_LENGTH } from '@/lib/validation/auth';
import {
  ACCOUNT_DISABLE_ACTIVE,
  ACCOUNT_DISABLE_DISABLED,
} from '@/shared/constants/account-disable';
import { canonicalizeEmail } from '@/shared/email/canonical-email';
import { USER_ROLES, type UserRole } from '@/shared/constants/user-role';
import { POST_SIGN_IN_PAGES, type PostSignInPage } from '@/shared/constants/post-signin-pages';

export interface UserDocument extends Document {
  email: string;
  password?: string;
  name?: string;
  displayName?: string;
  bio?: string;
  avatar?: string;
  role: UserRole;

  /** Canonical soft-disable: 0 = active, 1 = disabled. Never hard-delete accounts. */
  disable: typeof ACCOUNT_DISABLE_ACTIVE | typeof ACCOUNT_DISABLE_DISABLED;
  disabledAt?: Date | null;
  disabledBy?: Types.ObjectId | null;
  /** Set by an admin in /admin/users; excluded from activation stats. Absent = false. */
  isTestAccount?: boolean;
  /** UI locale of the signup page, set once at creation (RIN-1268). Absent = unknown. */
  signupLocale?: Locale;
  /** ISO-3166 alpha-2 country of the signup request, set once at creation; null = not known. */
  signupCountry?: string | null;
  /** First touch of the signup (RIN-1762), set once at creation; absent = unknown. */
  signupSource?: {
    utm_source?: string;
    utm_medium?: string;
    utm_campaign?: string;
    utm_content?: string;
    referrer_class: 'direct' | 'internal' | 'search' | 'social' | 'referral';
    entry_path: string;
    first_seen_at: Date;
  };
  /** UI locale of signup, else of the first sign-in that knew one (RIN-1263). Absent = unknown. */
  locale?: Locale;
  /**
   * Kinds of page opened within 7 days of signup and before any quiz start
   * (RIN-2085). Never a URL. Absent = none recorded (or signed up before it).
   */
  postSignIn?: { pagesSeen?: PostSignInPage[]; firstPage?: PostSignInPage };
  /** Monotonic session generation; increments on login and real disable/restore. */
  authVersion: number;
  authIdentities?: Array<{ provider: string; subject: string }>;

  // Email verification
  emailVerified?: Date | null;
  emailVerificationTokenHash?: string | null;
  emailVerificationExpires?: Date | null;
  /** Guest claim token hashes from sign-up; claimed and removed at verification (RIN-1310). */
  guestClaimHashes?: string[];
  /** Guest draft token hashes held until the email is verified (RIN-1447). */
  guestDraftHashes?: string[];

  // Password reset
  passwordResetTokenHash?: string | null;
  passwordResetExpires?: Date | null;
  passwordChangedAt?: Date | null;

  // Lockout / login telemetry
  failedLoginAttempts?: number;
  failedLoginWindowStart?: Date | null;
  lockedUntil?: Date | null;
  lastLoginAt?: Date | null;
  lastLoginIp?: string | null;

  createdAt: Date;
}

const AuthIdentitySchema = new Schema(
  {
    provider: { type: String, required: true, trim: true, lowercase: true },
    subject: { type: String, required: true, trim: true },
  },
  { _id: false },
);

const UserSchema = new Schema<UserDocument>({
  email: {
    type: String,
    required: [true, 'Email is required'],
    unique: true,
    set: canonicalizeEmail,
    match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Please enter a valid email'],
  },
  password: {
    type: String,
    minlength: [PASSWORD_MIN_LENGTH, `Password must be at least ${PASSWORD_MIN_LENGTH} characters`],
  },
  name: { type: String, required: false },
  displayName: {
    type: String,
    maxlength: [50, 'Display name must be at most 50 characters'],
  },
  bio: {
    type: String,
    maxlength: [160, 'Bio must be at most 160 characters'],
  },
  avatar: { type: String },
  role: {
    type: String,
    enum: USER_ROLES,
    default: 'user',
  },
  disable: {
    type: Number,
    enum: [ACCOUNT_DISABLE_ACTIVE, ACCOUNT_DISABLE_DISABLED],
    required: true,
    default: ACCOUNT_DISABLE_ACTIVE,
  },
  disabledAt: { type: Date, default: null },
  disabledBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  isTestAccount: { type: Boolean, default: false },
  // Analytics only (RIN-1268): no default, so accounts created before stay absent.
  signupLocale: { type: String, enum: locales, required: false },
  signupCountry: { type: String, match: /^[A-Z]{2}$/, required: false },
  signupSource: {
    type: new Schema(
      {
        utm_source: { type: String, maxlength: 64 },
        utm_medium: { type: String, maxlength: 64 },
        utm_campaign: { type: String, maxlength: 64 },
        utm_content: { type: String, maxlength: 64 },
        referrer_class: {
          type: String,
          enum: ['direct', 'internal', 'search', 'social', 'referral'],
          required: true,
        },
        entry_path: { type: String, maxlength: 200, required: true },
        first_seen_at: { type: Date, required: true },
      },
      { _id: false },
    ),
    required: false,
  },
  locale: { type: String, enum: locales, required: false },
  // Analytics only (RIN-2085): written by the post-sign-in beacon, no default.
  postSignIn: {
    type: new Schema(
      {
        pagesSeen: {
          type: [{ type: String, enum: POST_SIGN_IN_PAGES }],
          default: undefined,
        },
        firstPage: { type: String, enum: POST_SIGN_IN_PAGES },
      },
      { _id: false },
    ),
    required: false,
  },
  authVersion: {
    type: Number,
    required: true,
    default: 0,
    min: [0, 'authVersion must be a non-negative integer'],
    validate: {
      validator(value: number) {
        return Number.isInteger(value) && value >= 0;
      },
      message: 'authVersion must be a non-negative integer',
    },
  },
  authIdentities: { type: [AuthIdentitySchema], required: false, default: undefined },
  emailVerified: { type: Date, default: null },
  emailVerificationTokenHash: { type: String, default: null },
  emailVerificationExpires: { type: Date, default: null },
  guestClaimHashes: { type: [String], default: undefined, select: false },
  guestDraftHashes: { type: [String], default: undefined, select: false },

  passwordResetTokenHash: { type: String, default: null },
  passwordResetExpires: { type: Date, default: null },
  passwordChangedAt: { type: Date, default: null },

  failedLoginAttempts: { type: Number, default: 0 },
  failedLoginWindowStart: { type: Date, default: null },
  lockedUntil: { type: Date, default: null },
  lastLoginAt: { type: Date, default: null },
  lastLoginIp: { type: String, default: null },

  createdAt: { type: Date, default: Date.now },
});

UserSchema.index({ role: 1, createdAt: -1 });
UserSchema.index({ createdAt: -1 });
/** Admin user list filtered by disable status, sorted by newest first. */
UserSchema.index({ disable: 1, createdAt: -1 });
/** Active-admin invariant count: role + disable exact match. */
UserSchema.index({ role: 1, disable: 1 });
UserSchema.index(
  { passwordResetTokenHash: 1 },
  { partialFilterExpression: { passwordResetTokenHash: { $type: 'string' } } },
);
UserSchema.index(
  { emailVerificationTokenHash: 1 },
  { partialFilterExpression: { emailVerificationTokenHash: { $type: 'string' } } },
);
UserSchema.index({ lockedUntil: 1 }, { sparse: true });
UserSchema.index(
  { 'authIdentities.provider': 1, 'authIdentities.subject': 1 },
  {
    unique: true,
    partialFilterExpression: {
      'authIdentities.provider': { $type: 'string' },
      'authIdentities.subject': { $type: 'string' },
    },
  },
);
UserSchema.pre('save', function stampPasswordChange() {
  if (this.isModified('password') && this.password) {
    this.passwordChangedAt = new Date();
  }
});

const User =
  (mongoose.models['User'] as mongoose.Model<UserDocument> | undefined) ??
  mongoose.model<UserDocument>('User', UserSchema);

export default User;
