import 'server-only';
import { z } from 'zod';
import { formatZodIssues } from '@/lib/validation/zod-issues';

const OBJECT_STORAGE_REGIONS = ['auto', 'wnam', 'enam', 'weur', 'eeur', 'apac', 'oc'] as const;

function readMongoDatabaseName(uri: string): string | null {
  const scheme = uri.startsWith('mongodb://')
    ? 'mongodb://'
    : uri.startsWith('mongodb+srv://')
      ? 'mongodb+srv://'
      : null;
  if (!scheme) return null;

  const authorityAndPath = uri.slice(scheme.length).split('?', 1)[0] ?? '';
  const pathStart = authorityAndPath.indexOf('/');
  if (pathStart < 0) return null;
  const encodedDatabaseName = authorityAndPath.slice(pathStart + 1);
  if (!encodedDatabaseName) return null;

  try {
    const databaseName = decodeURIComponent(encodedDatabaseName).trim();
    return databaseName.length > 0 ? databaseName : null;
  } catch {
    return null;
  }
}

/** Reject common default/placeholder secrets without a shared secret library. */
function isObviousSecretPlaceholder(value: string): boolean {
  const lower = value.toLowerCase();
  if (/^(.)\1+$/.test(value)) return true;
  if (
    lower === 'replace-me' ||
    lower === 'changeme' ||
    lower === 'change-me' ||
    lower === 'secret' ||
    lower === 'password' ||
    lower === 'placeholder' ||
    lower.includes('replace-me') ||
    lower.includes('changeme') ||
    lower.includes('change-me') ||
    lower.includes('your-secret') ||
    lower.includes('your-token') ||
    lower.includes('placeholder') ||
    lower.includes('example-secret') ||
    lower.includes('example-token') ||
    // Vercel masks a secret it will not reveal as this literal.
    lower.includes('[sensitive]')
  ) {
    return true;
  }
  return false;
}

const internalServiceTokenSchema = z
  .string()
  .trim()
  .min(32, 'INTERNAL_SERVICE_TOKEN must be at least 32 chars')
  .refine(
    (value) => !isObviousSecretPlaceholder(value),
    'INTERNAL_SERVICE_TOKEN must not use a placeholder or default value',
  );

const subscriptionCronSecretSchema = z
  .string()
  .trim()
  .min(32, 'SUBSCRIPTION_CRON_SECRET must be at least 32 chars')
  .refine(
    (value) => !isObviousSecretPlaceholder(value),
    'SUBSCRIPTION_CRON_SECRET must not use a placeholder or default value',
  )
  .optional();

// Shared with the Cloudflare edge Worker; gates the trusted client-IP header
// (src/lib/client-ip.ts). Optional: unset means the trusted path is off.
const edgeSharedSecretSchema = z
  .string()
  .trim()
  .min(32, 'EDGE_SHARED_SECRET must be at least 32 chars')
  .refine(
    (value) => !isObviousSecretPlaceholder(value),
    'EDGE_SHARED_SECRET must not use a placeholder or default value',
  )
  .optional();

// Read straight from process.env by the billing services (billing-config.ts). Only the
// placeholder is rejected here: format and length stay checked where the value is used.
function placeholderFreeSecret(name: string) {
  return z
    .string()
    .trim()
    .refine(
      (value) => !isObviousSecretPlaceholder(value),
      `${name} must not use a placeholder or default value`,
    )
    .optional();
}

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    // Vercel builds Preview with NODE_ENV=production; VERCEL_ENV carries the real target.
    // Kept a plain string so an unknown value from Vercel never breaks parsing.
    VERCEL_ENV: z.string().optional(),
    // 'true' turns IndexNow pings on outside Vercel production (the VPS web, RIN-1754). A plain string so a typo never stops boot; anything but 'true' is off.
    INDEXNOW_ENABLED: z.string().optional(),
    MONGODB_URI: z
      .string()
      .min(1, 'MONGODB_URI is required')
      .refine(
        (value) => value.startsWith('mongodb://') || value.startsWith('mongodb+srv://'),
        'MONGODB_URI must use mongodb:// or mongodb+srv://',
      ),

    AUTH_SECRET: z
      .string()
      .min(32, 'AUTH_SECRET must be at least 32 chars')
      .refine((v) => v !== 'replace-me', 'AUTH_SECRET must be changed from the default'),
    // Required outside Vercel Preview (see superRefine). Auth.js rewrites every request
    // origin to AUTH_URL, so a Preview must leave it unset to keep logins on its own host.
    AUTH_URL: z.url('AUTH_URL must be a valid URL').optional(),
    AUTH_TRUST_HOST: z.enum(['true', 'false']).default('false'),
    // Temporary (RIN-1902): let unverified credentials accounts sign in while mail is down.
    AUTH_ALLOW_UNVERIFIED_LOGIN: z.enum(['true', 'false']).default('false'),
    NEXT_PUBLIC_SITE_URL: z.url('NEXT_PUBLIC_SITE_URL must be a valid URL'),
    NEXT_PUBLIC_API_URL: z.url('NEXT_PUBLIC_API_URL must be a valid URL'),

    SESSION_MAX_AGE_SECONDS: z.coerce.number().int().positive(),
    SESSION_UPDATE_AGE_SECONDS: z.coerce.number().int().positive(),
    AUTH_LOCKOUT_MAX_ATTEMPTS: z.coerce.number().int().positive(),
    AUTH_LOCKOUT_WINDOW_MINUTES: z.coerce.number().int().positive(),
    AUTH_LOCKOUT_DURATION_MINUTES: z.coerce.number().int().positive(),

    ADAPTIVE_PROXY_TIMEOUT_MS: z.coerce.number().int().positive(),
    INTERNAL_SERVICE_TOKEN: internalServiceTokenSchema,

    OBJECT_STORAGE_ENDPOINT_EXTERNAL: z.url('OBJECT_STORAGE_ENDPOINT_EXTERNAL must be a valid URL'),
    OBJECT_STORAGE_REGION: z.string().refine(
      (value): value is (typeof OBJECT_STORAGE_REGIONS)[number] => {
        return OBJECT_STORAGE_REGIONS.includes(value as (typeof OBJECT_STORAGE_REGIONS)[number]);
      },
      `OBJECT_STORAGE_REGION must be one of: ${OBJECT_STORAGE_REGIONS.join(', ')}`,
    ),
    OBJECT_STORAGE_ADDRESSING_STYLE: z.enum(['path', 'virtual']),
    OBJECT_STORAGE_ACCESS_KEY: z.string().min(1, 'OBJECT_STORAGE_ACCESS_KEY is required'),
    OBJECT_STORAGE_SECRET_KEY: z.string().min(1, 'OBJECT_STORAGE_SECRET_KEY is required'),
    OBJECT_STORAGE_BUCKET: z.string().min(1, 'OBJECT_STORAGE_BUCKET is required'),

    MAIL_FROM: z.email('MAIL_FROM must be a valid email'),
    RESEND_API_KEY: z.string().min(1, 'RESEND_API_KEY is required'),

    PAYOS_CLIENT_ID: z.string().min(1, 'PAYOS_CLIENT_ID is required'),
    PAYOS_API_KEY: z.string().min(1, 'PAYOS_API_KEY is required'),
    PAYOS_CHECKSUM_KEY: z.string().min(1, 'PAYOS_CHECKSUM_KEY is required'),

    // Bearer token for GET /api/health/signup (RIN-1932). Unset or empty: every request is 401.
    HEALTH_READ_TOKEN: z.string().optional(),
    AUTH_GOOGLE_ID: z.string().optional(),
    AUTH_GOOGLE_SECRET: z.string().optional(),
    SUBSCRIPTION_CRON_SECRET: subscriptionCronSecretSchema,
    EDGE_SHARED_SECRET: edgeSharedSecretSchema,
    ABUSE_SIGNAL_HASH_SECRET: placeholderFreeSecret('ABUSE_SIGNAL_HASH_SECRET'),
    BILLING_QUOTE_SIGNING_KEYS: placeholderFreeSecret('BILLING_QUOTE_SIGNING_KEYS'),
    // Public R2 bucket for user images, served on IMAGE_PUBLIC_BASE_URL (no trailing slash).
    IMAGE_STORAGE_BUCKET: z.string().min(1).optional(),
    IMAGE_PUBLIC_BASE_URL: z
      .url()
      .refine((value) => !value.endsWith('/'), 'IMAGE_PUBLIC_BASE_URL must not end with /')
      .optional(),
    NEXT_PUBLIC_GA_ID: z.string().optional(),
    NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN: z.string().optional(),
    NEXT_PUBLIC_POSTHOG_HOST: z.url().optional(),
    NEXT_IMAGE_UNOPTIMIZED: z.enum(['true', 'false']).optional(),
  })
  .superRefine((data, ctx) => {
    // Fail closed: only an explicit Vercel preview/development build relaxes production checks.
    const isDeployedProduction =
      data.NODE_ENV === 'production' &&
      data.VERCEL_ENV !== 'preview' &&
      data.VERCEL_ENV !== 'development';

    const mongoDatabaseName = readMongoDatabaseName(data.MONGODB_URI);
    if (
      isDeployedProduction &&
      (mongoDatabaseName === null || mongoDatabaseName.toLowerCase() === 'test')
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['MONGODB_URI'],
        message: 'Production MONGODB_URI must select an explicit non-test database',
      });
    }

    if (data.AUTH_URL === undefined && data.VERCEL_ENV !== 'preview') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['AUTH_URL'],
        message: 'AUTH_URL is required (only a Vercel Preview may omit it)',
      });
    }

    if (isDeployedProduction && data.AUTH_TRUST_HOST !== 'true') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['AUTH_TRUST_HOST'],
        message: 'AUTH_TRUST_HOST must be true in production',
      });
    }

    if (
      (data.AUTH_GOOGLE_ID && !data.AUTH_GOOGLE_SECRET) ||
      (!data.AUTH_GOOGLE_ID && data.AUTH_GOOGLE_SECRET)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['AUTH_GOOGLE_ID'],
        message: 'AUTH_GOOGLE_ID and AUTH_GOOGLE_SECRET must both be set, or both omitted',
      });
    }
  });

type Env = z.infer<typeof envSchema>;

let cached: Env | null = null;

function loadEnv(): Env {
  if (cached) return cached;

  const parsed = envSchema.safeParse(process.env);

  if (!parsed.success) {
    const issues = formatZodIssues(parsed.error.issues);
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }

  cached = parsed.data;
  return cached;
}

export const env = loadEnv();
