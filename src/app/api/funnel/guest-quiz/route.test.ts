import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { countMock } = vi.hoisted(() => ({ countMock: vi.fn() }));

vi.mock('@/lib/analytics/funnel-counter', () => ({ countGuestQuizStep: countMock }));

type Route = typeof import('@/app/api/funnel/guest-quiz/route');

const URL_ = 'http://localhost/api/funnel/guest-quiz';
const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0 Safari/537.36';
const SAME_ORIGIN = {
  origin: 'http://localhost',
  'sec-fetch-site': 'same-origin',
  'user-agent': BROWSER_UA,
  'x-forwarded-for': '203.0.113.7',
  'content-type': 'text/plain;charset=UTF-8',
};

function beacon(body: string, headers: Record<string, string | undefined> = {}): NextRequest {
  const merged = Object.fromEntries(
    Object.entries({ ...SAME_ORIGIN, ...headers }).filter(
      (pair): pair is [string, string] => pair[1] !== undefined,
    ),
  );
  return new NextRequest(URL_, { method: 'POST', headers: merged, body });
}

const START = JSON.stringify({ step: 'start', entry: 'landing' });

describe('POST /api/funnel/guest-quiz (RIN-2076)', () => {
  let route: Route;

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-03T10:00:00.000Z'));
    countMock.mockReset();
    vi.resetModules();
    route = await import('@/app/api/funnel/guest-quiz/route');
  });
  afterEach(() => vi.useRealTimers());

  async function send(request: NextRequest): Promise<Response> {
    const response = await route.POST(request);
    expect(response.status).toBe(204);
    expect(await response.text()).toBe('');
    return response;
  }

  it('counts a start once per request with its entry bucket', async () => {
    expect(route.dynamic).toBe('force-dynamic');
    await send(beacon(START));
    expect(countMock).toHaveBeenCalledTimes(1);
    expect(countMock).toHaveBeenCalledWith('start', 'landing');
  });

  it('counts a halfway point, an application/json body and a missing entry as none', async () => {
    await send(beacon(JSON.stringify({ step: 'halfway' }), { 'content-type': 'application/json' }));
    await send(beacon(JSON.stringify({ step: 'start', entry: 'activation_email' })));
    expect(countMock.mock.calls).toEqual([
      ['halfway', 'none'],
      ['start', 'other'],
    ]);
  });

  it.each([
    ['our own agents', { 'user-agent': `${BROWSER_UA} rinkuzu-agent/qa` }],
    ['a bot', { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1)' }],
    ['a cross-origin page', { origin: 'https://evil.example.com', 'sec-fetch-site': 'cross-site' }],
    ['a forged origin header', { origin: 'https://evil.example.com' }],
    ['no Sec-Fetch-Site', { 'sec-fetch-site': undefined }],
    ['no Origin', { origin: undefined }],
    ['a signed-in visitor', { cookie: '__Secure-authjs.session-token=abc' }],
  ])('does not count %s', async (_label, headers) => {
    await send(beacon(START, headers));
    expect(countMock).not.toHaveBeenCalled();
  });

  it.each([
    ['not JSON', 'step=start'],
    ['a JSON array', '["start"]'],
    ['an unknown step', JSON.stringify({ step: 'finish' })],
    ['no step', JSON.stringify({ entry: 'landing' })],
    ['an empty body', ''],
    ['an oversized body', JSON.stringify({ step: 'start', entry: 'x'.repeat(1100) })],
  ])('does not count %s', async (_label, body) => {
    await send(beacon(body));
    expect(countMock).not.toHaveBeenCalled();
  });

  it('does not count a body that declares more than 1 KB', async () => {
    await send(beacon(START, { 'content-length': '5000' }));
    expect(countMock).not.toHaveBeenCalled();
  });

  it('ignores the 61st request in a minute from one address and counts again the next minute', async () => {
    for (let index = 0; index < 61; index += 1) await send(beacon(START));
    expect(countMock).toHaveBeenCalledTimes(60);

    await send(beacon(START, { 'x-forwarded-for': '198.51.100.9' }));
    expect(countMock).toHaveBeenCalledTimes(61);

    vi.setSystemTime(new Date('2026-12-03T10:01:00.000Z'));
    await send(beacon(START));
    expect(countMock).toHaveBeenCalledTimes(62);
  });

  it('does not use the rate limit on requests it would not count', async () => {
    for (let index = 0; index < 70; index += 1) await send(beacon('not json'));
    await send(beacon(START));
    expect(countMock).toHaveBeenCalledTimes(1);
  });

  it('answers 204 even when counting throws', async () => {
    countMock.mockImplementation(() => {
      throw new Error('boom');
    });
    await send(beacon(START));
  });
});
