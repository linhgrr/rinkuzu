import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { recordPage, sessionMock } = vi.hoisted(() => ({
  recordPage: vi.fn(),
  sessionMock: vi.fn(),
}));

vi.mock('@/lib/post-signin-factory', () => ({
  getPostSignInPageRepository: () => ({ recordPage }),
}));
vi.mock('@/lib/auth/session', () => ({ getCurrentSession: sessionMock }));

type Route = typeof import('@/app/api/funnel/post-signin/route');

const URL_ = 'http://localhost/api/funnel/post-signin';
const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0 Safari/537.36';
const LEARNER_ID = '64b7f0c2a1b2c3d4e5f60718';
const NOW = new Date('2026-12-03T10:00:00.000Z');
const SIGNED_IN = {
  origin: 'http://localhost',
  'sec-fetch-site': 'same-origin',
  'user-agent': BROWSER_UA,
  'x-forwarded-for': '203.0.113.7',
  'content-type': 'text/plain;charset=UTF-8',
  cookie: '__Secure-authjs.session-token=abc',
};

function beacon(body: string, headers: Record<string, string | undefined> = {}): NextRequest {
  const merged = Object.fromEntries(
    Object.entries({ ...SIGNED_IN, ...headers }).filter(
      (pair): pair is [string, string] => pair[1] !== undefined,
    ),
  );
  return new NextRequest(URL_, { method: 'POST', headers: merged, body });
}

const CREATE = JSON.stringify({ page: 'create' });

describe('POST /api/funnel/post-signin (RIN-2085)', () => {
  let route: Route;

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    recordPage.mockReset().mockResolvedValue(undefined);
    sessionMock.mockReset().mockResolvedValue({ user: { id: LEARNER_ID } });
    vi.resetModules();
    route = await import('@/app/api/funnel/post-signin/route');
  });
  afterEach(() => vi.useRealTimers());

  async function send(request: NextRequest): Promise<void> {
    const response = await route.POST(request);
    expect(response.status).toBe(204);
    expect(await response.text()).toBe('');
  }

  it('records the page type for the signed-in learner with the request time', async () => {
    expect(route.dynamic).toBe('force-dynamic');
    await send(beacon(CREATE));
    expect(recordPage).toHaveBeenCalledTimes(1);
    expect(recordPage).toHaveBeenCalledWith(LEARNER_ID, 'create', NOW);
  });

  it('records an application/json body too', async () => {
    await send(
      beacon(JSON.stringify({ page: 'dashboard' }), { 'content-type': 'application/json' }),
    );
    expect(recordPage).toHaveBeenCalledWith(LEARNER_ID, 'dashboard', NOW);
  });

  it.each([
    ['our own agents', { 'user-agent': `${BROWSER_UA} rinkuzu-agent/qa` }],
    ['a bot', { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1)' }],
    ['a cross-origin page', { origin: 'https://evil.example.com', 'sec-fetch-site': 'cross-site' }],
    ['a forged origin header', { origin: 'https://evil.example.com' }],
    ['no Sec-Fetch-Site', { 'sec-fetch-site': undefined }],
    ['no Origin', { origin: undefined }],
    ['no session cookie', { cookie: undefined }],
  ])('writes nothing for %s', async (_label, headers) => {
    await send(beacon(CREATE, headers));
    expect(recordPage).not.toHaveBeenCalled();
  });

  it('does not read the session for a request without a session cookie', async () => {
    await send(beacon(CREATE, { cookie: undefined }));
    expect(sessionMock).not.toHaveBeenCalled();
  });

  it('writes nothing when the cookie holds no valid session', async () => {
    sessionMock.mockResolvedValue(null);
    await send(beacon(CREATE));
    expect(recordPage).not.toHaveBeenCalled();
  });

  it.each([
    ['not JSON', 'page=create'],
    ['a JSON array', '["create"]'],
    ['an unknown page type', JSON.stringify({ page: 'admin' })],
    ['a URL instead of a page type', JSON.stringify({ page: '/vi/create/pdf' })],
    ['no page', JSON.stringify({ step: 'start' })],
    ['an empty body', ''],
    ['an oversized body', JSON.stringify({ page: 'create', pad: 'x'.repeat(1100) })],
  ])('writes nothing for %s', async (_label, body) => {
    await send(beacon(body));
    expect(recordPage).not.toHaveBeenCalled();
  });

  it('ignores the 31st request in a minute from one address', async () => {
    for (let index = 0; index < 31; index += 1) await send(beacon(CREATE));
    expect(recordPage).toHaveBeenCalledTimes(30);

    vi.setSystemTime(new Date(NOW.getTime() + 60_000));
    await send(beacon(CREATE));
    expect(recordPage).toHaveBeenCalledTimes(31);
  });

  it('answers 204 when the store fails (database down)', async () => {
    recordPage.mockRejectedValue(new Error('MongoServerSelectionError'));
    await send(beacon(CREATE));
    expect(recordPage).toHaveBeenCalledTimes(1);
  });

  it('answers 204 when reading the session throws', async () => {
    sessionMock.mockRejectedValue(new Error('boom'));
    await send(beacon(CREATE));
    expect(recordPage).not.toHaveBeenCalled();
  });
});
