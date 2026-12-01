import { expect, test } from '@playwright/test';

test.describe('marketing smoke', () => {
  test('loads localized about page', async ({ page }) => {
    const response = await page.goto('/en/about');
    expect(response?.ok()).toBeTruthy();
    await expect(page.locator('body')).toBeVisible();
  });

  for (const [locale, otherLocale, expectedCrossLocaleLinks] of [
    ['en', 'vi', []],
    [
      'vi',
      'en',
      [
        '/en/blog/ai-powered-quiz-generation-guide',
        '/en/blog/knowledge-graphs-adaptive-learning-pdfs',
      ],
    ],
  ] as const) {
    // RIN-408: force-static homepages must localize navigation.
    // RIN-2008: Vietnamese readers can follow direct links to the two English-only guides.
    test(`static homepage links use the expected locales on /${locale}`, async ({ page }) => {
      const response = await page.goto(`/${locale}`);
      expect(response?.ok()).toBeTruthy();

      const hrefs = await page
        .locator('a[href^="/"]')
        .evaluateAll((anchors) => anchors.map((anchor) => anchor.getAttribute('href') ?? ''));

      expect(hrefs.some((href) => href.startsWith(`/${locale}/register`))).toBeTruthy();
      expect(
        hrefs
          .filter((href) => href === `/${otherLocale}` || href.startsWith(`/${otherLocale}/`))
          .sort(),
      ).toEqual(expectedCrossLocaleLinks);
    });
  }

  test('robots endpoint is accessible', async ({ request }) => {
    const response = await request.get('/robots.txt');
    expect(response.ok()).toBeTruthy();
  });
});
