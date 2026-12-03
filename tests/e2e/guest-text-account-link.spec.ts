import { expect, test } from '@playwright/test';

const copy = {
  en: { account: 'Create a free account', consent: 'Analytics preference', count: '20,000' },
  vi: { account: 'Tạo tài khoản miễn phí', consent: 'Lựa chọn analytics', count: '20.000' },
} as const;

for (const locale of ['en', 'vi'] as const) {
  test(`guest text account link stays visible on keyboard focus with consent pending (${locale})`, async ({
    page,
  }) => {
    const link = page.getByRole('link', { name: copy[locale].account, exact: true });
    const banner = page.getByRole('complementary', { name: copy[locale].consent, exact: true });
    const textbox = page.getByRole('textbox');
    const destination = `/${locale}/register?callbackUrl=%2Fcreate`;

    for (const width of [320, 375, 1280, 1440]) {
      await page.setViewportSize({ width, height: width <= 375 ? 812 : 900 });
      await page.goto(`/${locale}/try/text`);
      await expect(banner).toBeVisible();
      await expect(link).toHaveAttribute('href', destination);

      for (const text of ['', 'a'.repeat(20_000)]) {
        await test.step(`${width}px with ${text.length} characters`, async () => {
          await textbox.fill(text);
          const count = copy[locale].count;
          await expect(page.getByTestId('guest-text-counter')).toHaveText(
            `${text ? count : '0'} / ${count}`,
          );
          await textbox.click();
          await page.keyboard.press('Tab');
          if (text && width === 1280) {
            // Leave the link itself clear but put its focus outline at the banner edge.
            const bannerTop = await banner.evaluate((node) => node.getBoundingClientRect().top);
            await link.evaluate((node, top) => {
              const bottom = node.getBoundingClientRect().bottom;
              window.scrollBy({ top: Math.ceil(bottom - top) + 1, behavior: 'instant' });
            }, bannerTop);
          }
          if (text) await page.keyboard.press('Tab');

          await expect(link).toBeFocused();
          await expect(link).toHaveCSS('outline-style', /^(auto|solid)$/);
          await expect(banner).toBeVisible();
          await expect
            .poll(async () => {
              const bannerTop = (await banner.boundingBox())?.y ?? 0;
              return link.evaluate((node, top) => {
                const bounds = node.getBoundingClientRect();
                const hit = document.elementFromPoint(
                  bounds.left + bounds.width / 2,
                  bounds.top + bounds.height / 2,
                );
                const style = getComputedStyle(node);
                const outline =
                  Number.parseFloat(style.outlineWidth) + Number.parseFloat(style.outlineOffset);
                return {
                  labelReceivesPointer: node.contains(hit),
                  outlineClearsBanner: bounds.bottom + outline <= top,
                  horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth,
                };
              }, bannerTop);
            })
            .toEqual({
              labelReceivesPointer: true,
              outlineClearsBanner: true,
              horizontalOverflow: false,
            });
        });
      }
    }

    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(destination);
  });
}
