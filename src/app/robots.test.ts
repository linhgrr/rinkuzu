import { resolveRobots } from 'next/dist/build/webpack/loaders/metadata/resolve-route-data';
import { describe, expect, it } from 'vitest';
import { isAllowedByRule, robotsRuleFor } from '../../tests/helpers/robots-match';
import robots from './robots';

const TRAINING_CRAWLERS = [
  'GPTBot',
  'ClaudeBot',
  'anthropic-ai',
  'Claude-Web',
  'CCBot',
  'Google-Extended',
  'Applebot-Extended',
  'Bytespider',
  'Diffbot',
  'meta-externalagent',
  'Amazonbot',
  'cohere-ai',
  'MistralAI-Training',
];

const SEARCH_CRAWLERS = [
  'OAI-SearchBot',
  'ChatGPT-User',
  'PerplexityBot',
  'Claude-SearchBot',
  'Claude-User',
  'Claude-WebBot',
];

// Pages we want indexed (RIN-1246) stay crawlable for search and retrieval.
const ALLOWED = [
  '/',
  '/vi',
  '/vi/quiz/on-tap-sinh-hoc-000001',
  '/en/quiz/intro-to-ai-000002',
  '/vi/blog',
  '/vi/blog/x',
  '/vi/blog/cach-on-thi-hieu-qua',
  '/en/blog/play-smarter-study-less',
  '/vi/try/pdf',
  '/en/try/text',
  '/en/try/slides',
  '/en/try/photo',
  '/vi/explore',
  '/vi/explore/sinh-hoc',
  '/vi/premium-quizzes',
  '/vi/login',
  '/en/register',
];

// Pages with nothing to index, private pages and the API (RIN-1644 AC 6).
const DISALLOWED = [
  '/api/quizzes?page=1',
  '/api/premium-quizzes',
  '/vi/admin',
  '/en/admin/users',
  '/vi/dashboard',
  '/en/dashboard',
  '/vi/try/pdf/play',
  '/en/try/text/play',
  '/vi/try/slides/play',
  '/en/try/slides/play',
  '/vi/try/photo/play',
  '/vi/quiz/on-tap-sinh-hoc-000001/flashcards',
  '/vi/quiz/on-tap-sinh-hoc-000001/result',
  '/vi/explore?q=sinh',
  '/en/explore?type=quizzes&page=2',
];

describe('robots', () => {
  it.each([
    ['*', '*'],
    ['Googlebot', '*'],
    ['Bingbot', '*'],
    ...SEARCH_CRAWLERS.map((agent) => [agent, agent] as const),
  ] as const)('%s may crawl public pages and must skip restricted pages', (_agent, group) => {
    const rule = robotsRuleFor(robots(), group);
    for (const path of ALLOWED) expect(isAllowedByRule(rule, path), path).toBe(true);
    for (const path of DISALLOWED) expect(isAllowedByRule(rule, path), path).toBe(false);
  });

  it.each(TRAINING_CRAWLERS)('%s is blocked across the site', (userAgent) => {
    const rule = robotsRuleFor(robots(), userAgent);
    expect(rule).toEqual({ userAgent: rule.userAgent, disallow: '/' });
  });

  it('assigns each crawler to exactly one group', () => {
    const { rules } = robots();
    const groups = Array.isArray(rules) ? rules : [rules];
    const agents = groups.flatMap(({ userAgent }) => userAgent ?? '*');
    expect(agents.map((agent) => agent.toLowerCase()).sort()).toEqual(
      ['*', ...SEARCH_CRAWLERS, ...TRAINING_CRAWLERS].map((agent) => agent.toLowerCase()).sort(),
    );
  });

  it('gives search and retrieval crawlers the same allow and disallow rules as *', () => {
    const policy = robots();
    const defaultRule = robotsRuleFor(policy, '*');
    expect(defaultRule.allow).toBe('/');
    for (const userAgent of SEARCH_CRAWLERS) {
      const rule = robotsRuleFor(policy, userAgent);
      expect(rule.allow).toBe('/');
      expect(rule.disallow).toEqual(defaultRule.disallow);
    }
  });

  it('serializes the complete public robots.txt policy', () => {
    const disallowLines = [
      '/admin',
      '/dashboard',
      '/profile',
      '/history',
      '/review',
      '/subscription',
      '/create',
      '/adaptive/upload',
      '/adaptive/processing',
      '/adaptive/exercise',
      '/adaptive/subject',
      '/adaptive/result',
      '/draft',
      '/edit',
      '/payment',
      '/quiz/*/result',
      '/test-image-upload',
      '/try/pdf/play',
      '/try/text/play',
      '/try/slides/play',
      '/try/photo/play',
      '/quiz/*/flashcards',
      '/explore?',
    ].flatMap((path) => [`Disallow: /vi${path}`, `Disallow: /en${path}`]);
    const sitemap = new URL('/sitemap.xml', process.env['NEXT_PUBLIC_SITE_URL']);

    expect(resolveRobots(robots())).toBe(
      [
        'User-Agent: *',
        'Allow: /',
        ...disallowLines,
        'Disallow: /api/',
        'Content-Signal: search=yes,ai-input=yes,ai-train=no',
        '',
        ...SEARCH_CRAWLERS.map((userAgent) => `User-Agent: ${userAgent}`),
        'Allow: /',
        ...disallowLines,
        'Disallow: /api/',
        '',
        ...TRAINING_CRAWLERS.map((userAgent) => `User-Agent: ${userAgent}`),
        'Disallow: /',
        '',
        `Sitemap: ${sitemap.href}`,
        '',
      ].join('\n'),
    );
  });

  it('allows auth pages to be crawled so their noindex metadata can be read', () => {
    const disallow = robotsRuleFor(robots(), '*').disallow;

    expect(disallow).not.toContain('/vi/login');
    expect(disallow).not.toContain('/en/register');
    expect(disallow).toContain('/vi/dashboard');
    expect(disallow).toContain('/en/dashboard');
  });
});
