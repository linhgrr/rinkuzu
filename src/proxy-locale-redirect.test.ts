import { NextRequest, type NextFetchEvent } from 'next/server';
import { beforeAll, describe, expect, it, vi } from 'vitest';

// The real next-intl middleware runs; only the Auth.js wrapper is stubbed, so a
// guarded route sees a signed-out visitor.
vi.mock('next-auth', () => ({
  default: () => ({ auth: (handler: unknown) => handler }),
}));

const { default: proxy } = await import('./proxy');

const ORIGIN = 'https://www.rinkuzu.app';

async function run(path: string, acceptLanguage = 'en-US,en;q=0.9') {
  const request = new NextRequest(`${ORIGIN}${path}`, {
    headers: { 'accept-language': acceptLanguage },
  });
  const response = await proxy(request, {} as NextFetchEvent);
  if (!response) throw new Error('proxy returned no response');
  return response;
}

describe('proxy: unprefixed paths move to the default locale for good (RIN-2242)', () => {
  beforeAll(() => {
    vi.stubEnv('AUTH_SECRET', 'fake-test-secret-for-proxy-locale-redirect');
  });

  it.each([
    '/about',
    '/pricing',
    '/faq',
    '/privacy',
    '/terms',
    '/contact',
    '/explore',
    '/adaptive',
    '/blog/authors',
  ])('answers 308 from %s to the /vi page, whatever the visitor language', async (path) => {
    for (const language of ['en-US,en;q=0.9', 'vi-VN,vi;q=0.9']) {
      const response = await run(path, language);

      expect(response.status).toBe(308);
      expect(new URL(response.headers.get('location') ?? '', ORIGIN).pathname).toBe(`/vi${path}`);
    }
  });

  it('keeps the query string', async () => {
    const response = await run('/explore?q=sinh&page=2');

    expect(response.status).toBe(308);
    expect(response.headers.get('location')).toBe(`${ORIGIN}/vi/explore?q=sinh&page=2`);
  });

  it('keeps `/` a temporary redirect that follows Accept-Language', async () => {
    const english = await run('/', 'en-US,en;q=0.9');
    const vietnamese = await run('/', 'vi-VN,vi;q=0.9');

    expect(english.status).toBe(307);
    expect(new URL(english.headers.get('location') ?? '', ORIGIN).pathname).toBe('/en');
    expect(vietnamese.status).toBe(307);
    expect(new URL(vietnamese.headers.get('location') ?? '', ORIGIN).pathname).toBe('/vi');
  });

  it('serves a locale-prefixed public page without a redirect', async () => {
    const response = await run('/en/about');

    expect(response.headers.get('location')).toBeNull();
  });

  it('keeps the temporary sign-in redirect of a guarded page', async () => {
    const response = await run('/vi/dashboard');

    expect(response.status).toBe(307);
    expect(new URL(response.headers.get('location') ?? '', ORIGIN).pathname).toBe('/vi/login');
  });

  it('marks the permanent locale redirect as not cacheable at the edge', async () => {
    const response = await run('/about');

    expect(response.headers.get('cloudflare-cdn-cache-control')).toBe(
      (await run('/')).headers.get('cloudflare-cdn-cache-control'),
    );
  });
});
