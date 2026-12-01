import { expect, test } from '@playwright/test';

test.use({ javaScriptEnabled: false, viewport: { width: 375, height: 812 } });

test('home, blog index and blog post render all four localized footer links in the response', async ({
  request,
}) => {
  for (const [locale, path] of [
    ['vi', '/vi'],
    ['vi', '/vi/blog'],
    ['vi', '/vi/blog/cach-on-thi-trac-nghiem-hieu-qua'],
    ['en', '/en'],
    ['en', '/en/blog'],
  ] as const) {
    const response = await request.get(path);
    expect(response.ok(), path).toBe(true);
    const html = await response.text();
    const footer = html.match(/<footer\b[^>]*>[\s\S]*?<\/footer>/u)?.[0] ?? '';
    for (const tool of ['pdf', 'text', 'photo', 'slides']) {
      expect(footer, path).toContain(`href="/${locale}/try/${tool}"`);
    }
  }
});

test('blog PDF CTA and footer links are usable at 375 px with JavaScript disabled', async ({
  page,
}) => {
  await page.goto('/en/blog');

  const cta = page.getByRole('link', { name: 'Try making a quiz from a PDF — no account needed' });
  await expect(cta).toBeVisible();
  await expect(cta).toHaveAttribute('href', '/en/try/pdf');

  const footer = page.getByRole('contentinfo');
  await expect(footer.getByRole('heading', { name: 'Free tools' })).toBeVisible();
  for (const name of ['Quiz from PDF', 'From text', 'From a photo', 'From slides']) {
    const link = footer.getByRole('link', { name });
    await expect(link).toBeVisible();
    const bounds = await link.boundingBox();
    expect(bounds?.height ?? 0, name).toBeGreaterThanOrEqual(44);
    expect(bounds?.width ?? 0, name).toBeGreaterThanOrEqual(44);
  }
});
