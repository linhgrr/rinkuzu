import { expect, test } from '@playwright/test';

const englishPdfGuide = '/en/blog/pdf-to-quiz';
const vietnamesePdfGuide = '/vi/blog/tao-quiz-tu-pdf';

const redirects = [
  ['/vi/blog/pdf-to-quiz', vietnamesePdfGuide],
  ['/vi/blog/ai-powered-quiz-generation-guide', '/en/blog/ai-powered-quiz-generation-guide'],
  [
    '/vi/blog/how-personalized-quiz-difficulty-works',
    '/en/blog/how-personalized-quiz-difficulty-works',
  ],
  [
    '/vi/blog/knowledge-graphs-adaptive-learning-pdfs',
    '/en/blog/knowledge-graphs-adaptive-learning-pdfs',
  ],
] as const;

test('redirects Vietnamese article aliases with HTTP 308', async ({ request }) => {
  for (const [source, target] of redirects) {
    const response = await request.head(source, { maxRedirects: 0 });
    expect(response.status(), source).toBe(308);
    expect(new URL(response.headers()['location'] ?? '', response.url()).pathname).toBe(target);
  }
  const missing = await request.head('/vi/blog/no-such-post', { maxRedirects: 0 });
  expect(missing.status()).toBe(404);
});

test('serves reciprocal hreflang in both PDF guides and in the sitemap', async ({ request }) => {
  const expectedPaths = {
    en: englishPdfGuide,
    vi: vietnamesePdfGuide,
    'x-default': vietnamesePdfGuide,
  };

  for (const path of [englishPdfGuide, vietnamesePdfGuide]) {
    const response = await request.get(path, {
      maxRedirects: 0,
      headers: { 'User-Agent': 'Twitterbot' },
    });
    expect(response.status()).toBe(200);
    const [head] = (await response.text()).split('</head>');
    for (const [language, alternate] of Object.entries(expectedPaths)) {
      const link = head?.match(new RegExp(`<link[^>]*hreflang="${language}"[^>]*>`, 'i'))?.[0];
      expect(link).toContain(`${alternate}"`);
    }
  }

  const response = await request.get('/sitemap.xml');
  expect(response.status()).toBe(200);
  const xml = await response.text();
  for (const [source] of redirects) expect(xml).not.toContain(source);
  for (const path of [englishPdfGuide, vietnamesePdfGuide]) {
    const entry = xml.split('</url>').find((block) => block.includes(`${path}</loc>`));
    for (const [language, alternate] of Object.entries(expectedPaths)) {
      const link = entry?.match(new RegExp(`<xhtml:link[^>]*hreflang="${language}"[^>]*>`))?.[0];
      expect(link).toContain(`${alternate}"`);
    }
  }
});
