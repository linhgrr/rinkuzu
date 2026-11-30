import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { fakeEnv } = vi.hoisted(() => ({
  fakeEnv: {
    MAIL_FROM: 'no-reply@mail.example.test',
    RESEND_API_KEY: 're_' + 'a'.repeat(30),
    AUTH_GOOGLE_ID: '123-abc.apps.googleusercontent.com' as string | undefined,
    AUTH_GOOGLE_SECRET: 'g'.repeat(24) as string | undefined,
    AUTH_ALLOW_UNVERIFIED_LOGIN: 'false',
  },
}));

vi.mock('@/lib/env', () => ({ env: fakeEnv }));
vi.mock('@/lib/public-env', () => ({
  publicEnv: { NEXT_PUBLIC_SITE_URL: 'https://app.example.test/' },
}));

type Checks = Awaited<ReturnType<typeof import('./signup-checks').getSignupHealth>>['checks'];

// Each run gets a fresh module so the 10-minute cache never leaks between tests.
async function runAll(): Promise<Checks> {
  vi.resetModules();
  const { getSignupHealth } = await import('./signup-checks');
  return (await getSignupHealth()).checks;
}

type Responder = () => Promise<Response> | Response;

const fetchMock = vi.fn();
let mailResponder: Responder;
let googleResponder: Responder;

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status });
}

const verified = () => json(200, { data: [{ name: 'mail.example.test', status: 'verified' }] });
const googleOk = () =>
  new Response(null, { status: 302, headers: { location: 'https://accounts.example.test/v3' } });
const timeout = () => Promise.reject(new DOMException('slow', 'TimeoutError'));

function urlsCalled(host: string): string[] {
  return fetchMock.mock.calls.map((call) => String(call[0])).filter((u) => u.includes(host));
}

beforeEach(() => {
  mailResponder = verified;
  googleResponder = googleOk;
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (input: unknown) =>
    String(input).startsWith('https://api.resend.com') ? mailResponder() : googleResponder(),
  );
  vi.stubGlobal('fetch', fetchMock);
  fakeEnv.RESEND_API_KEY = 're_' + 'a'.repeat(30);
  fakeEnv.AUTH_GOOGLE_ID = '123-abc.apps.googleusercontent.com';
  fakeEnv.AUTH_GOOGLE_SECRET = 'g'.repeat(24);
  fakeEnv.AUTH_ALLOW_UNVERIFIED_LOGIN = 'false';
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('mail check', () => {
  it.each(['', 'short', 'xx_' + 'a'.repeat(30), 're_short'])(
    'fails placeholder key %j with no network call',
    async (key) => {
      fakeEnv.RESEND_API_KEY = key;
      expect((await runAll()).mail).toEqual({ status: 'fail', reason: 'placeholder_secret' });
      expect(urlsCalled('resend.com')).toHaveLength(0);
    },
  );

  it('is ok when the sender domain is verified, with one read-only call', async () => {
    expect((await runAll()).mail).toEqual({ status: 'ok', reason: 'domain_verified' });
    expect(urlsCalled('resend.com')).toEqual(['https://api.resend.com/domains']);
    const init = fetchMock.mock.calls.find((c) => String(c[0]).includes('resend'))?.[1];
    expect(init).not.toHaveProperty('method');
  });

  it('fails when the domain is missing or unverified', async () => {
    mailResponder = () => json(200, { data: [] });
    expect((await runAll()).mail).toEqual({ status: 'fail', reason: 'domain_unverified' });
    mailResponder = () => json(200, { data: [{ name: 'mail.example.test', status: 'pending' }] });
    expect((await runAll()).mail).toEqual({ status: 'fail', reason: 'domain_unverified' });
  });

  it('maps 401 and 403 to provider_401', async () => {
    mailResponder = () => json(401, { name: 'invalid_api_key' });
    expect((await runAll()).mail).toEqual({ status: 'fail', reason: 'provider_401' });
    mailResponder = () => json(403, {});
    expect((await runAll()).mail).toEqual({ status: 'fail', reason: 'provider_401' });
  });

  it('treats a restricted sending-only key as valid', async () => {
    mailResponder = () => json(401, { name: 'restricted_api_key' });
    expect((await runAll()).mail).toEqual({ status: 'ok', reason: 'key_valid_domain_unchecked' });
  });

  it('reports timeout and other provider failures', async () => {
    mailResponder = timeout;
    expect((await runAll()).mail).toEqual({ status: 'fail', reason: 'timeout' });
    mailResponder = () => Promise.reject(new Error('dns'));
    expect((await runAll()).mail).toEqual({ status: 'fail', reason: 'provider_unreachable' });
    mailResponder = () => json(500, {});
    expect((await runAll()).mail).toEqual({ status: 'fail', reason: 'provider_error' });
  });
});

describe('google check', () => {
  it('is disabled when neither value is set', async () => {
    fakeEnv.AUTH_GOOGLE_ID = undefined;
    fakeEnv.AUTH_GOOGLE_SECRET = undefined;
    expect((await runAll()).google.status).toBe('disabled');
    expect(urlsCalled('accounts.')).toHaveLength(0);
  });

  it('fails a placeholder id or short secret with no network call', async () => {
    fakeEnv.AUTH_GOOGLE_ID = 'placeholder';
    expect((await runAll()).google).toEqual({ status: 'fail', reason: 'placeholder_secret' });
    fakeEnv.AUTH_GOOGLE_ID = '123-abc.apps.googleusercontent.com';
    fakeEnv.AUTH_GOOGLE_SECRET = 'short';
    expect((await runAll()).google).toEqual({ status: 'fail', reason: 'placeholder_secret' });
    expect(urlsCalled('accounts.')).toHaveLength(0);
  });

  it('fails invalid_client when Google redirects to the oauth error page', async () => {
    googleResponder = () =>
      new Response(null, {
        status: 302,
        headers: { location: 'https://accounts.google.com/signin/oauth/error?x=1' },
      });
    expect((await runAll()).google).toEqual({ status: 'fail', reason: 'invalid_client' });
    const call = fetchMock.mock.calls.find((c) => String(c[0]).includes('accounts.google.com'));
    const url = new URL(String(call?.[0]));
    expect(url.searchParams.get('redirect_uri')).toBe(
      'https://app.example.test/api/auth/callback/google',
    );
    expect(url.searchParams.get('response_type')).toBe('code');
    expect(call?.[1]).toMatchObject({ redirect: 'manual' });
  });

  it('is ok on any other answer and reports a timeout', async () => {
    expect((await runAll()).google.status).toBe('ok');
    googleResponder = timeout;
    expect((await runAll()).google).toEqual({ status: 'fail', reason: 'timeout' });
  });
});

describe('credentials check', () => {
  it('is ok when mail is ok, else needs the unverified-login switch', async () => {
    expect((await runAll()).credentials.status).toBe('ok');
    mailResponder = () => json(401, {});
    expect((await runAll()).credentials).toEqual({
      status: 'fail',
      reason: 'no_verification_path',
    });
    fakeEnv.AUTH_ALLOW_UNVERIFIED_LOGIN = 'true';
    expect((await runAll()).credentials.status).toBe('ok');
  });
});

describe('getSignupHealth', () => {
  it('shares one in-flight run and caches the result for 10 minutes', async () => {
    vi.resetModules();
    const { getSignupHealth } = await import('./signup-checks');
    const t0 = 1_000_000;
    const [a, b] = await Promise.all([getSignupHealth(t0), getSignupHealth(t0)]);
    expect(a).toBe(b);
    expect(a.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    await getSignupHealth(t0 + 9 * 60_000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await getSignupHealth(t0 + 10 * 60_000 + 1);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('never leaks keys, client ids or addresses in the result', async () => {
    vi.resetModules();
    const { getSignupHealth } = await import('./signup-checks');
    const text = JSON.stringify(await getSignupHealth());
    expect(text).not.toContain('re_');
    expect(text).not.toContain('googleusercontent');
    expect(text).not.toContain('@');
  });
});
