import { expect, test, type Page } from '@playwright/test';

/**
 * RIN-1714: a returning guest sees "your result is still here" on the landing page,
 * the guest tools and Explore; closing it sticks across a reload. The claim is seeded
 * in localStorage (fake data); no account and no server round trip are involved.
 */

const CLAIMS_KEY = 'rinkuzu.guestClaims.v1';

async function seedClaim(page: Page, quizTitle = 'Fake quiz title') {
  await page.addInitScript(
    ([key, title]) => {
      window.localStorage.setItem(
        key,
        JSON.stringify([
          {
            attemptId: 'fake-attempt-1',
            token: 'T'.repeat(43),
            quizSlug: 'fake-quiz',
            takenAt: Date.now() - 2 * 60 * 60 * 1000,
            score: 71,
            quizTitle: title,
          },
        ]),
      );
    },
    [CLAIMS_KEY, quizTitle] as const,
  );
}

test.describe('guest resume banner (RIN-1714)', () => {
  test('landing: shown for a claim, closed for good, focus on the main landmark', async ({
    page,
  }) => {
    await seedClaim(page);
    await page.goto('/vi');

    const banner = page.getByRole('region', { name: 'Kết quả bài quiz đã lưu trên thiết bị này' });
    await expect(banner).toBeVisible();
    await expect(banner).toContainText('Kết quả của bạn vẫn còn: 71%');
    await expect(banner).toContainText('Fake quiz title');
    await expect(banner.getByRole('link', { name: 'Tạo tài khoản để lưu' })).toBeVisible();
    await expect(banner.getByRole('link', { name: 'Xem lại' })).toHaveAttribute(
      'href',
      '/vi/quiz/fake-quiz/result?attemptId=fake-attempt-1&score=71',
    );

    await banner.getByRole('button', { name: 'Đóng thông báo kết quả' }).click();
    await expect(banner).toHaveCount(0);
    await expect(page.locator('#landing-main-content')).toBeFocused();

    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('region', { name: /Kết quả bài quiz đã lưu/ })).toHaveCount(0);
  });

  test('with no claim nothing is added to the page', async ({ page }) => {
    await page.goto('/en');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(
      page.getByRole('region', { name: 'Quiz result saved on this device' }),
    ).toHaveCount(0);
  });

  for (const path of ['/en/explore', '/en/try/pdf', '/en/try/text']) {
    test(`${path}: shown in flow under the header, never fixed`, async ({ page }) => {
      await seedClaim(page);
      await page.goto(path);

      const banner = page.getByRole('region', { name: 'Quiz result saved on this device' });
      await expect(banner).toBeVisible();
      await expect(banner).toContainText('Your result is still here: 71%');
      expect(await banner.evaluate((el) => getComputedStyle(el).position)).toBe('static');
    });
  }

  // RIN-1931: with Google sign-in off the save action is the longer create-account label;
  // the dismiss button must stay inside the viewport with the page gutter at 320 and 375 px.
  for (const width of [320, 375]) {
    test(`landing at ${width} px: every action stays inside the viewport`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await seedClaim(page, 'Fake quiz title with a fairly long name here');
      await page.goto('/en');

      const banner = page.getByRole('region', { name: 'Quiz result saved on this device' });
      await expect(banner).toBeVisible();
      for (const control of [
        banner.getByRole('link', { name: 'Create an account to save' }),
        banner.getByRole('link', { name: 'See it' }),
        banner.getByRole('button', { name: 'Dismiss saved result notice' }),
      ]) {
        const box = await control.boundingBox();
        if (!box) throw new Error('control has no box');
        expect(box.x).toBeGreaterThanOrEqual(16 - 1);
        expect(box.x + box.width).toBeLessThanOrEqual(width - 16 + 1);
      }
    });
  }
});
