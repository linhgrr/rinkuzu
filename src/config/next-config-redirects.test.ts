import { createRequire } from 'node:module';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const requireFromTest = createRequire(import.meta.url);

type HasItem = { type: string; key?: string; value?: string };
type RedirectRule = {
  source: string;
  destination: string;
  permanent: boolean;
  has?: HasItem[];
};
type RequestLike = { headers: Record<string, string> };

// Next's own matchers, built as the server builds a redirect (buildCustomRoute in
// next/dist/server/lib/router-utils/filesystem.js), so the test reads `has` and
// `source` the way production does.
const { getPathMatch } = requireFromTest('next/dist/shared/lib/router/utils/path-match') as {
  getPathMatch: (
    source: string,
    options: {
      removeUnnamedParams: boolean;
      strict: boolean;
      regexModifier: (regex: string) => string;
    },
  ) => (pathname: string) => Record<string, string | string[]> | false;
};
const { modifyRouteRegex } = requireFromTest('next/dist/lib/redirect-status') as {
  modifyRouteRegex: (regex: string, restrictedPaths?: string[]) => string;
};
const { matchHas, prepareDestination } = requireFromTest(
  'next/dist/shared/lib/router/utils/prepare-destination',
) as {
  matchHas: (
    req: RequestLike,
    query: Record<string, string>,
    has: HasItem[] | undefined,
  ) => Record<string, string> | false;
  prepareDestination: (args: {
    appendParamsToQuery: boolean;
    destination: string;
    params: Record<string, unknown>;
    query: Record<string, string>;
  }) => { newUrl: string; parsedDestination: { protocol?: string; hostname?: string } };
};

async function redirectRules(): Promise<RedirectRule[]> {
  const createNextConfig = requireFromTest('../../next.config.js') as () => Promise<{
    redirects: () => Promise<RedirectRule[]>;
  }>;
  return (await createNextConfig()).redirects();
}

/** The first matching redirect, as Next evaluates the list: status and Location. */
async function resolve(
  pathname: string,
  headers: Record<string, string>,
): Promise<{ status: number; location: string } | null> {
  for (const rule of await redirectRules()) {
    const params = getPathMatch(rule.source, {
      removeUnnamedParams: true,
      strict: true,
      regexModifier: (regex) => modifyRouteRegex(regex, ['/_next']),
    })(pathname);
    if (!params) continue;
    const hasParams = matchHas({ headers }, {}, rule.has);
    if (!hasParams) continue;
    const { newUrl, parsedDestination } = prepareDestination({
      appendParamsToQuery: false,
      destination: rule.destination,
      params: { ...params, ...hasParams },
      query: {},
    });
    const { protocol, hostname } = parsedDestination;
    const origin = hostname ? `${protocol ?? ''}//${hostname}` : '';
    return { status: rule.permanent ? 308 : 307, location: `${origin}${newUrl}` };
  }
  return null;
}

describe('next.config.js redirects (RIN-2242)', () => {
  beforeAll(() => {
    vi.stubEnv('OBJECT_STORAGE_ENDPOINT_EXTERNAL', 'https://storage.example.test');
  });

  afterAll(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    // An empty path is the origin itself, as the apex rule already answers.
    ['/', 'https://www.rinkuzu.app'],
    ['/vi', 'https://www.rinkuzu.app/vi'],
    ['/vi/blog/some-post', 'https://www.rinkuzu.app/vi/blog/some-post'],
    ['/robots.txt', 'https://www.rinkuzu.app/robots.txt'],
    ['/sitemap.xml', 'https://www.rinkuzu.app/sitemap.xml'],
  ])('sends plain HTTP on www for %s to %s in one hop', async (pathname, location) => {
    await expect(
      resolve(pathname, { host: 'www.rinkuzu.app', 'x-forwarded-proto': 'http' }),
    ).resolves.toEqual({ status: 308, location });
  });

  it.each([
    ['https on www', { host: 'www.rinkuzu.app', 'x-forwarded-proto': 'https' }],
    ['no forwarded scheme (healthcheck, CI, local)', { host: 'www.rinkuzu.app' }],
    ['the container healthcheck', { host: '127.0.0.1:3000' }],
    ['a forged http header on localhost', { host: 'localhost:3000', 'x-forwarded-proto': 'http' }],
    ['the tunnel test host', { host: 'web-next.rinkuzu.app', 'x-forwarded-proto': 'http' }],
    ['a look-alike host', { host: 'wwwxrinkuzu.app', 'x-forwarded-proto': 'http' }],
  ])('never redirects %s', async (_, headers) => {
    await expect(resolve('/vi', headers)).resolves.toBeNull();
  });

  it.each(['http', 'https'])('sends the apex over %s to https://www in one hop', async (scheme) => {
    await expect(
      resolve('/vi/pricing', { host: 'rinkuzu.app', 'x-forwarded-proto': scheme }),
    ).resolves.toEqual({ status: 308, location: 'https://www.rinkuzu.app/vi/pricing' });
  });

  it.each([
    ['/en/adaptive-learning', '/en/adaptive'],
    ['/vi/adaptive-learning', '/vi/adaptive'],
    ['/en/adaptive-learning/upload', '/en/adaptive/upload'],
    ['/adaptive-learning', '/vi/adaptive'],
    ['/adaptive-learning/upload', '/vi/adaptive/upload'],
  ])('moves the old feature path %s to %s for good', async (pathname, location) => {
    await expect(resolve(pathname, { host: 'www.rinkuzu.app' })).resolves.toEqual({
      status: 308,
      location,
    });
  });

  it('makes every redirect in the list permanent', async () => {
    for (const rule of await redirectRules()) expect(rule.permanent, rule.source).toBe(true);
  });
});
