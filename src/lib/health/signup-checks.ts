import 'server-only';

import { env } from '@/lib/env';
import { publicEnv } from '@/lib/public-env';

type CheckStatus = 'ok' | 'fail' | 'disabled';
type CheckResult = { status: CheckStatus; reason: string };
export type SignupHealth = {
  ok: boolean;
  checkedAt: string;
  checks: { mail: CheckResult; google: CheckResult; credentials: CheckResult };
};

const PROVIDER_TIMEOUT_MS = 3000;
const CACHE_TTL_MS = 10 * 60 * 1000;
const RESEND_DOMAINS_URL = 'https://api.resend.com/domains';
const GOOGLE_AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth';

const ok = (reason: string): CheckResult => ({ status: 'ok', reason });
const fail = (reason: string): CheckResult => ({ status: 'fail', reason });

function isTimeout(error: unknown): boolean {
  return error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
}

function mailDomain(): string {
  return env.MAIL_FROM.slice(env.MAIL_FROM.lastIndexOf('@') + 1).toLowerCase();
}

async function checkMail(): Promise<CheckResult> {
  const key = env.RESEND_API_KEY;
  if (!key || key.length < 20 || !key.startsWith('re_')) return fail('placeholder_secret');

  let response: Response;
  try {
    response = await fetch(RESEND_DOMAINS_URL, {
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      cache: 'no-store',
    });
  } catch (error) {
    return fail(isTimeout(error) ? 'timeout' : 'provider_unreachable');
  }

  if (response.status === 401 || response.status === 403) {
    // A sending-only key cannot list domains but is still a real key.
    const body = (await response.json().catch(() => null)) as { name?: unknown } | null;
    return body?.name === 'restricted_api_key'
      ? ok('key_valid_domain_unchecked')
      : fail('provider_401');
  }
  if (!response.ok) return fail('provider_error');

  const body = (await response.json().catch(() => null)) as {
    data?: Array<{ name?: unknown; status?: unknown }>;
  } | null;
  const domain = mailDomain();
  const verified = (body?.data ?? []).some(
    (entry) =>
      typeof entry.name === 'string' &&
      entry.name.toLowerCase() === domain &&
      entry.status === 'verified',
  );
  return verified ? ok('domain_verified') : fail('domain_unverified');
}

async function checkGoogle(): Promise<CheckResult> {
  const id = env.AUTH_GOOGLE_ID;
  const secret = env.AUTH_GOOGLE_SECRET;
  if (!id && !secret) return { status: 'disabled', reason: 'not_configured' };
  if (!id || !id.endsWith('.apps.googleusercontent.com') || !secret || secret.length < 20) {
    return fail('placeholder_secret');
  }

  const url = new URL(GOOGLE_AUTHORIZE_URL);
  url.search = new URLSearchParams({
    client_id: id,
    redirect_uri: `${publicEnv.NEXT_PUBLIC_SITE_URL.replace(/\/$/, '')}/api/auth/callback/google`,
    response_type: 'code',
    scope: 'openid',
  }).toString();

  try {
    const response = await fetch(url, {
      redirect: 'manual',
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      cache: 'no-store',
    });
    const location = response.headers.get('location') ?? '';
    return location.includes('/signin/oauth/error')
      ? fail('invalid_client')
      : ok('client_accepted');
  } catch (error) {
    return fail(isTimeout(error) ? 'timeout' : 'provider_unreachable');
  }
}

function checkCredentials(mail: CheckResult): CheckResult {
  if (mail.status === 'ok') return ok('mail_ok');
  if (env.AUTH_ALLOW_UNVERIFIED_LOGIN === 'true') return ok('unverified_login_allowed');
  return fail('no_verification_path');
}

async function runChecks(): Promise<SignupHealth> {
  const [mail, google] = await Promise.all([checkMail(), checkGoogle()]);
  const checks = { mail, google, credentials: checkCredentials(mail) };
  return {
    ok: Object.values(checks).every((check) => check.status !== 'fail'),
    checkedAt: new Date().toISOString(),
    checks,
  };
}

let cached: { at: number; value: SignupHealth } | null = null;
let inFlight: Promise<SignupHealth> | null = null;

/** One cache entry for the whole result; concurrent callers share one refresh. */
export function getSignupHealth(now: number = Date.now()): Promise<SignupHealth> {
  if (cached && now - cached.at < CACHE_TTL_MS) return Promise.resolve(cached.value);
  inFlight ??= runChecks()
    .then((value) => {
      cached = { at: now, value };
      return value;
    })
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}
