import { NextRequest, NextResponse, type NextFetchEvent } from 'next/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next-intl/middleware', () => ({ default: () => () => NextResponse.next() }));
vi.mock('next-auth', () => ({
  default: () => ({ auth: (handler: unknown) => handler }),
}));
const { countPageLoad } = vi.hoisted(() => ({ countPageLoad: vi.fn() }));
vi.mock('@/lib/analytics/funnel-counter', () => ({ countPageLoad }));

const { default: proxy } = await import('./proxy');

const ORIGIN = 'https://www.rinkuzu.app';

function beacon(headers: Record<string, string>): NextRequest {
  return new NextRequest(`${ORIGIN}/api/funnel/guest-quiz`, {
    method: 'POST',
    headers: { 'content-type': 'text/plain;charset=UTF-8', ...headers },
    body: JSON.stringify({ step: 'start' }),
  });
}

describe('proxy: guest quiz beacon (RIN-2076)', () => {
  it('lets a signed-out same-origin POST through without counting a page load', async () => {
    const response = await proxy(
      beacon({ origin: ORIGIN, 'sec-fetch-site': 'same-origin' }),
      {} as NextFetchEvent,
    );

    expect(response?.status).toBe(200);
    expect(response?.headers.get('x-middleware-next')).toBe('1');
    expect(countPageLoad).not.toHaveBeenCalled();
  });

  it('still blocks a cross-site POST before the route', async () => {
    const response = await proxy(
      beacon({ origin: 'https://evil.example.com', 'sec-fetch-site': 'cross-site' }),
      {} as NextFetchEvent,
    );

    expect(response?.status).toBe(403);
    expect(countPageLoad).not.toHaveBeenCalled();
  });
});
