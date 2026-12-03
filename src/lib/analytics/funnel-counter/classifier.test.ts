import { describe, expect, it } from 'vitest';

import { bucketUtmSource, classifyPageLoad } from './classifier';

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';

function classify(
  pathname: string,
  headerInit: Record<string, string> = {},
  { method = 'GET', query = '' }: { method?: string; query?: string } = {},
) {
  const headers = new Headers({
    'user-agent': BROWSER_UA,
    accept: 'text/html,application/xhtml+xml',
    host: 'www.example.test',
    ...headerInit,
  });
  return classifyPageLoad(method, pathname, headers, new URLSearchParams(query));
}

describe('classifyPageLoad: route groups', () => {
  it.each([
    ['/vi', 'home'],
    ['/en/', 'home'],
    ['/vi/try', 'try_hub'],
    ['/vi/try/pdf', 'try_pdf'],
    ['/vi/try/photo', 'try_photo'],
    ['/en/try/text', 'try_text'],
    ['/en/try/slides', 'try_slides'],
    ['/vi/try/pdf/play', 'try_play'],
    ['/en/try/photo/play', 'try_play'],
    ['/vi/try/unknown/play', 'other'],
    ['/vi/try/pdf/play/unknown', 'other'],
    ['/vi/try/constructor', 'other'],
    ['/vi/quiz/abc-123', 'quiz_public'],
    ['/vi/quiz/abc-123/result', 'quiz_subpage'],
    ['/en/quiz/abc-123/flashcards', 'quiz_subpage'],
    ['/en/quiz/abc-123/result/details', 'quiz_subpage'],
    ['/en/quiz', 'other'],
    ['/vi/blog', 'blog'],
    ['/en/blog/some-post', 'blog'],
    ['/vi/explore', 'explore'],
    ['/vi/explore/toan-hoc', 'topic_hub'],
    ['/vi/premium-quizzes', 'premium'],
    ['/vi/login', 'login'],
    ['/en/register', 'register'],
    ['/en/register/', 'register'],
    ['/en/register/unknown', 'other'],
    ['/vi/check-email', 'auth_flow'],
    ['/vi/verify-email', 'auth_flow'],
    ['/en/forgot-password', 'auth_flow'],
    ['/en/reset-password', 'auth_flow'],
    ['/vi/dashboard', 'dashboard'],
    ['/vi/start', 'start'],
    ['/en/create/pdf/mobile', 'create'],
    ['/vi/draft/abc/edit', 'create'],
    ['/vi/edit/abc', 'create'],
    ['/vi/adaptive/result/abc', 'personalized'],
    ['/en/my-quizzes/folder/abc', 'library'],
    ['/en/history/abc', 'library'],
    ['/vi/profile/email-preferences', 'account'],
    ['/en/checkout', 'account'],
    ['/vi/pricing', 'static'],
    ['/vi/help', 'static'],
    ['/vi/feedback/preferences', 'static'],
    ['/en/admin/stats', 'admin'],
    ['/vi/unknown', 'other'],
  ])('%s is %s', (path, group) => {
    expect(classify(path)?.routeGroup).toBe(group);
  });

  it('reads the locale from the path', () => {
    expect(classify('/vi/blog')?.locale).toBe('vi');
    expect(classify('/en/blog')?.locale).toBe('en');
  });

  it('emits only aggregate dimensions for a page with a slug, cookie and referrer URL', () => {
    expect(
      classify(
        '/vi/quiz/quiz-slug/result',
        {
          cookie: 'session=test-session',
          'x-forwarded-for': '192.0.2.1',
          referer: 'https://www.example.test/vi/users/test-user',
        },
        { query: 'utm_source=Threads&userId=test-user' },
      ),
    ).toEqual({
      routeGroup: 'quiz_subpage',
      locale: 'vi',
      utmSource: 'threads',
      referrerType: 'internal',
    });
  });
});

describe('classifyPageLoad: utm_source bucketing', () => {
  it('lower-cases a valid value', () => {
    expect(classify('/vi', {}, { query: 'utm_source=Threads' })?.utmSource).toBe('threads');
  });

  it('is none when absent', () => {
    expect(classify('/vi')?.utmSource).toBe('none');
  });

  it('is none above 40 characters', () => {
    expect(bucketUtmSource('a'.repeat(40))).toBe('a'.repeat(40));
    expect(bucketUtmSource('a'.repeat(41))).toBe('none');
  });

  it('is none for characters outside the campaign pattern', () => {
    expect(bucketUtmSource('bad value')).toBe('none');
    expect(bucketUtmSource('<script>')).toBe('none');
    expect(bucketUtmSource('')).toBe('none');
    expect(bucketUtmSource(null)).toBe('none');
  });
});

describe('classifyPageLoad: referrer types', () => {
  it('is direct without a referrer', () => {
    expect(classify('/vi')?.referrerType).toBe('direct');
  });

  it.each([
    ['https://www.example.test/vi/blog', 'internal'],
    ['https://www.google.com/', 'search'],
    ['https://www.facebook.com/', 'social'],
    ['https://news.example.org/post', 'referral'],
  ])('%s is %s', (referer, type) => {
    expect(classify('/vi', { referer })?.referrerType).toBe(type);
  });

  it('uses the forwarded host, without a port, to spot an internal referrer', () => {
    const result = classify('/vi', {
      referer: 'https://www.example.test/vi',
      'x-forwarded-host': 'www.example.test:443',
      host: 'localhost:3000',
    });
    expect(result?.referrerType).toBe('internal');
  });
});

describe('classifyPageLoad: exclusions (one per rule)', () => {
  it('skips our own agents', () => {
    expect(classify('/vi', { 'user-agent': `${BROWSER_UA} rinkuzu-agent/qa` })).toBeNull();
  });

  it.each([
    'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
    'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)',
    'facebookexternalhit/1.1',
    'Twitterbot/1.0',
    'Mozilla/5.0 (compatible; AhrefsBot/7.0; +http://ahrefs.com/robot/)',
    'Mozilla/5.0 (compatible; SemrushBot/7~bl)',
    'curl/8.5.0',
    'Wget/1.21',
    'python-requests/2.31.0',
    `${BROWSER_UA} HeadlessChrome/130.0`,
    `${BROWSER_UA} Chrome-Lighthouse`,
  ])('skips the bot or tool %s', (ua) => {
    expect(classify('/vi', { 'user-agent': ua })).toBeNull();
  });

  it('skips a request with no User-Agent', () => {
    const headers = new Headers({ accept: 'text/html' });
    expect(classifyPageLoad('GET', '/vi', headers, new URLSearchParams())).toBeNull();
  });

  it('skips a non-GET request', () => {
    expect(classify('/vi', {}, { method: 'POST' })).toBeNull();
    expect(classify('/vi', {}, { method: 'HEAD' })).toBeNull();
  });

  it.each([
    ['next-router-prefetch', '1'],
    ['purpose', 'prefetch'],
    ['sec-purpose', 'prefetch;prerender'],
  ])('skips a prefetch (%s)', (name, value) => {
    expect(classify('/vi', { [name]: value })).toBeNull();
  });

  it('skips RSC and data requests', () => {
    expect(classify('/vi', { rsc: '1' })).toBeNull();
    expect(classify('/vi', { 'next-router-state-tree': '%5B%5D' })).toBeNull();
    expect(classify('/vi', {}, { query: '_rsc=abc' })).toBeNull();
  });

  it('skips a request that does not accept HTML', () => {
    expect(classify('/vi', { accept: 'application/json' })).toBeNull();
  });

  it.each(['/vi/logo.png', '/robots.txt', '/vi/sitemap.xml', '/favicon.ico'])(
    'skips the static asset %s',
    (path) => {
      expect(classify(path)).toBeNull();
    },
  );

  it('skips /api/*', () => {
    expect(classify('/api/health')).toBeNull();
    expect(classify('/api/guest-drafts', {}, { method: 'POST' })).toBeNull();
  });

  it('skips the internal signed-out twin path, so a proxied rewrite counts once', () => {
    expect(classify('/vi/signed-out/explore')).toBeNull();
    expect(classify('/en/signed-out/quiz/abc', { 'x-rinkuzu-signed-out-twin': '1' })).toBeNull();
  });

  it('skips a path with no locale prefix (it redirects to one)', () => {
    expect(classify('/')).toBeNull();
    expect(classify('/blog')).toBeNull();
  });
});
