import { expect, test, type Locator, type Page } from '@playwright/test';

const copy = {
  en: {
    single: ['Ribosome', 'Mitochondria'],
    long: 'Cell membranes regulate which substances can enter or leave the cell, including water, dissolved minerals, and molecules it needs to function.',
    image: 'Cell diagram',
    imageAlt: /Image for option [AB]/,
  },
  vi: {
    single: ['Ribosome', 'Ti thể'],
    long: 'Màng tế bào kiểm soát các chất đi vào và ra khỏi tế bào, bao gồm nước, khoáng chất hòa tan và các phân tử cần thiết cho tế bào hoạt động.',
    image: 'Sơ đồ tế bào',
    imageAlt: /Hình ảnh cho đáp án [AB]/,
  },
} as const;

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rinkuzu.guestDrafts.v1',
      JSON.stringify([{ token: 'keyboard-test-draft', createdAt: Date.now() }]),
    );
  });
});

async function loadDraft(page: Page, locale: keyof typeof copy, type: 'single' | 'multiple') {
  const text = copy[locale];
  const question =
    type === 'single'
      ? { id: 'single', question: 'ATP', options: text.single, type }
      : {
          id: 'multiple',
          question: 'Cell membrane',
          options: [`**${text.long}**`, text.image],
          optionImages: [null, '/icons/icon-128x128.png'],
          type,
        };
  await page.unroute('**/api/guest-drafts/play');
  await page.route('**/api/guest-drafts/play', (route) =>
    route.fulfill({
      json: {
        success: true,
        data: {
          title: 'Cell biology',
          complete: true,
          questions: [question],
        },
      },
    }),
  );
  await page.goto(`/${locale}/try/pdf/play`);
}

async function tabTo(page: Page, control: Locator) {
  await expect(control).toBeEnabled();
  for (let attempt = 0; attempt < 20; attempt++) {
    if (await control.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(control).toBeFocused();
}

async function expectNoHorizontalScroll(page: Page) {
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
}

for (const locale of ['en', 'vi'] as const) {
  for (const width of [1280, 1440]) {
    test(`desktop guest answers have names and visible keyboard focus (${locale}, ${width}px)`, async ({
      page,
    }) => {
      const text = copy[locale];
      await page.setViewportSize({ width, height: 900 });
      await loadDraft(page, locale, 'single');

      const radios = page.getByRole('radio');
      await expect(radios).toHaveCount(2);
      for (const answer of text.single) {
        await expect(page.getByRole('radio', { name: answer, exact: true })).toBeEnabled();
      }
      const first = radios.first();
      const second = radios.last();
      await tabTo(page, first);
      await expect(first).not.toBeChecked();
      await expect(first.locator('..')).toHaveCSS('outline-style', 'solid');
      await page.keyboard.press('ArrowRight');
      await expect(second).toBeFocused();
      await expect(second).toBeChecked();
      await expect(second.locator('..')).toHaveCSS('outline-style', 'solid');
      await expect(first.locator('..')).toHaveCSS('outline-style', 'none');

      await expectNoHorizontalScroll(page);
      await loadDraft(page, locale, 'multiple');
      const long = page.getByRole('checkbox', { name: text.long, exact: true });
      const image = page.getByRole('checkbox', { name: new RegExp(`^${text.image} `) });
      await expect(long).toBeEnabled();
      await expect(image).toHaveAccessibleName(
        new RegExp(`^${text.image} ${text.imageAlt.source}$`),
      );
      await expect(page.getByRole('img', { name: text.imageAlt })).toBeVisible();
      const checkboxes = page.getByRole('checkbox');
      await expect(checkboxes).toHaveCount(2);
      const firstCheckbox = checkboxes.first();
      const secondCheckbox = checkboxes.last();
      await tabTo(page, firstCheckbox);
      await expect(firstCheckbox.locator('..')).toHaveCSS('outline-style', 'solid');
      await page.keyboard.press('Space');
      await expect(firstCheckbox).toBeChecked();
      await page.keyboard.press('Tab');
      await expect(secondCheckbox).toBeFocused();
      await expect(secondCheckbox.locator('..')).toHaveCSS('outline-style', 'solid');
      await expect(firstCheckbox.locator('..')).toHaveCSS('outline-style', 'none');
      await page.keyboard.press('Space');
      await expect(image).toBeChecked();
      await expect(long).toBeChecked();
      await expectNoHorizontalScroll(page);
    });
  }

  for (const width of [320, 375]) {
    test(`mobile guest answers retain names and keyboard selection (${locale}, ${width}px)`, async ({
      page,
    }) => {
      const text = copy[locale];
      await page.setViewportSize({ width, height: 812 });
      await loadDraft(page, locale, 'single');
      const radio = page.getByRole('radio', { name: text.single[0], exact: true });
      await tabTo(page, radio);
      await expect(radio).toBeFocused();
      await expect(radio).not.toHaveCSS('outline-style', 'none');
      await page.keyboard.press('Space');
      await expect(radio).toBeChecked();
      await expectNoHorizontalScroll(page);
      await loadDraft(page, locale, 'multiple');
      const checkbox = page.getByRole('checkbox', { name: text.long, exact: true });
      await tabTo(page, checkbox);
      await expect(checkbox).toBeFocused();
      await expect(checkbox).not.toHaveCSS('outline-style', 'none');
      await page.keyboard.press('Space');
      await expect(checkbox).toBeChecked();
      await expectNoHorizontalScroll(page);
    });
  }
}

test('a failed keyboard submission can be retried from the submit button', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  let submissions = 0;
  await page.route('**/api/guest-drafts/attempt', async (route) => {
    submissions += 1;
    await route.fulfill({ status: 503, json: { success: false, error: { code: 'unavailable' } } });
  });
  await loadDraft(page, 'en', 'single');

  await tabTo(page, page.getByRole('radio').first());
  await page.keyboard.press('Space');
  const submit = page.getByRole('button', { name: 'Submit Quiz', exact: true });
  await tabTo(page, submit);
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-quiz-player]').getByRole('alert')).toContainText(/.+/);
  await expect(submit).toBeFocused();
  await page.keyboard.press('Enter');
  await expect.poll(() => submissions).toBe(2);
});
