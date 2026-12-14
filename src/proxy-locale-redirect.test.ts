import { NextRequest, type NextFetchEvent } from 'next/server';
import { beforeAll, describe, expect, it, vi } from 'vitest';

// The real next-intl middleware runs; only the Auth.js wrapper is stubbed, so a
// guarded route sees a signed-out visitor.
vi.mock('next-auth', () => ({
  default: () => ({ auth: (handler: unknown) => handler }),
}));

const { default: proxy } = await import('./proxy');

const ORIGIN = 'https://www.rinkuzu.app';

async function run(
  path: string,
  acceptLanguage: string | null = 'en-US,en;q=0.9',
  cookie?: string,
) {
  const headers = new Headers();
  if (acceptLanguage !== null) headers.set('accept-language', acceptLanguage);
  if (cookie !== undefined) headers.set('cookie', `NEXT_LOCALE=${cookie}`);
  const request = new NextRequest(`${ORIGIN}${path}`, { headers });
  const response = await proxy(request, {} as NextFetchEvent);
  if (!response) throw new Error('proxy returned no response');
  return response;
}

beforeAll(() => {
  vi.stubEnv('AUTH_SECRET', 'fake-test-secret-for-proxy-locale-redirect');
});

describe('proxy: unprefixed paths move to the default locale for good (RIN-2242)', () => {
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

  it.each([
    ['/en/about', 'vi-VN', 'vi'],
    ['/vi/about', 'en-US', 'en'],
  ])('serves %s without a language redirect', async (path, language, cookie) => {
    const response = await run(path, language, cookie);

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

describe('proxy: bare root locale choice (RIN-2384)', () => {
  it.each([
    ['vi-VN,vi;q=0.9', undefined, 'vi'],
    ['en-US', undefined, 'en'],
    ['fr-FR', undefined, 'en'],
    [null, undefined, 'en'],
    ['en;q=0.9,vi;q=0.8', undefined, 'en'],
    ['vi;q=0.9,en;q=0.8', undefined, 'vi'],
    ['en-US', 'vi', 'vi'],
    ['vi-VN', 'en', 'en'],
    ['fr-FR', 'ja', 'en'],
  ] as const)('redirects language %j with cookie %j to /%s', async (language, cookie, locale) => {
    for (const search of ['', '?utm_source=x&entry=y']) {
      const response = await run(`/${search}`, language, cookie);

      expect(response.status).toBe(307);
      expect(response.headers.get('location')).toBe(`${ORIGIN}/${locale}${search}`);
      expect(response.headers.get('set-cookie')).toBeNull();
      expect(response.headers.get('cloudflare-cdn-cache-control')).toBe('no-store');
    }
  });
});
