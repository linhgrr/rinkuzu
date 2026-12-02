import { expect, test, type Locator } from '@playwright/test';
import { MongoClient, ObjectId } from 'mongodb';
import { requireCiMongoUri } from './support/premium-seed';

const labels = {
  vi: {
    home: 'Trang chủ',
    rss: 'Theo dõi qua RSS',
    play: 'Chơi ngay',
    answers: 'Xem đáp án',
    helper: 'Không cần tài khoản',
    missing: 'Không tìm thấy nội dung',
  },
  en: {
    home: 'Home',
    rss: 'Subscribe via RSS',
    play: 'Play now',
    answers: 'See answers',
    helper: 'No account needed',
    missing: "We couldn't find this",
  },
};

async function expectTouchTarget(link: Locator) {
  const bounds = await link.boundingBox();
  expect(bounds?.width ?? 0).toBeGreaterThanOrEqual(44);
  expect(bounds?.height ?? 0).toBeGreaterThanOrEqual(44);
}

async function expectKeyboardFocus(link: Locator) {
  await link.focus();
  await link.press('Shift+Tab');
  await link.page().keyboard.press('Tab');
  await expect(link).toBeFocused();
  await expect(link).toHaveCSS('outline-style', /^(?:auto|solid)$/u);
  expect(
    Number.parseFloat(await link.evaluate((node) => getComputedStyle(node).outlineWidth)),
  ).toBeGreaterThanOrEqual(2);
}

for (const locale of ['vi', 'en'] as const) {
  const copy = labels[locale];

  test(`blog links are reachable at each width in ${locale}`, async ({ page }) => {
    await page.goto(`/${locale}/blog`);
    const home = page.locator('article header').getByRole('link', { name: copy.home, exact: true });
    const rss = page.getByRole('link', { name: copy.rss, exact: true });
    const homePath = `/${locale}`;
    const rssPath = `${homePath}/blog/rss.xml`;

    await expect(home).toHaveAttribute('href', homePath);
    await expect(rss).toHaveAttribute('href', rssPath);
    for (const width of [320, 375, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await expectTouchTarget(home);
      await expectTouchTarget(rss);
      await expect(home).toHaveCSS('min-height', '44px');
      const layout = await home.evaluate((link) => ({
        gutter: link.getBoundingClientRect().left,
        overflow: document.documentElement.scrollWidth - window.innerWidth,
      }));
      expect(layout.gutter).toBeGreaterThanOrEqual(24);
      expect(layout.overflow).toBe(0);
      const homeBottom = await home.evaluate((link) => link.getBoundingClientRect().bottom);
      const rssTop = await rss.evaluate((link) => link.getBoundingClientRect().top);
      expect(rssTop - homeBottom).toBeGreaterThanOrEqual(8);
      await expect(rss).toHaveCSS('margin-top', '24px');
      await expectKeyboardFocus(home);
      await expectKeyboardFocus(rss);
    }

    await Promise.all([page.waitForURL(homePath), home.press('Enter')]);
    await page.goto(`${homePath}/blog`);
    const response = page.waitForResponse((result) => new URL(result.url()).pathname === rssPath);
    await rss.focus();
    await rss.press('Enter');
    const feed = await response;
    expect(feed.status()).toBe(200);
    expect(feed.headers()['content-type']).toContain('application/rss+xml');
  });

  test(`guest quiz actions fit narrow screens in ${locale}`, async ({ page }) => {
    test.setTimeout(60_000);
    const { databaseName, uri } = requireCiMongoUri();
    const client = new MongoClient(uri);
    const quizzes = client.db(databaseName).collection('quizzes');
    const ids = [new ObjectId(), new ObjectId()];
    const now = new Date();
    const titles = [
      'Practice quiz',
      'Practice quiz with a longer title about planning and reviewing a new course',
    ];

    try {
      await quizzes.insertMany(
        ids.map((id, index) => ({
          _id: id,
          author: new ObjectId(),
          createdAt: now,
          updatedAt: now,
          slug: `public-controls-${id.toHexString()}`,
          title: titles[index],
          description:
            index === 0 ? 'Review a lesson.' : 'Review a lesson with examples. '.repeat(16),
          visibility: 'public',
          questions: Array.from({ length: index === 0 ? 6 : 20 }, (_, question) => ({
            _id: new ObjectId(),
            type: 'single',
            question: `Practice question ${question + 1}`,
            options: [
              index === 0 ? 'First answer' : 'A longer first answer with examples. '.repeat(10),
              'Second answer',
            ],
            correctIndex: 0,
          })),
        })),
      );

      for (const [index, id] of ids.entries()) {
        const path = `/${locale}/quiz/public-controls-${id.toHexString()}`;
        const mode = index === 0 ? 'full' : 'quick';
        const destination = `${path}?mode=${mode}&entry=quiz_landing`;
        await page.goto(path);
        const play = page.getByRole('link', { name: copy.play, exact: true });
        const answers = page.getByRole('link', { name: copy.answers, exact: true });

        for (const width of [320, 375]) {
          await page.setViewportSize({ width, height: 812 });
          expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
          for (const action of [play, answers]) {
            await expect(action).toHaveAttribute('href', destination);
            await expect(action).toHaveAccessibleDescription(copy.helper);
            await expectTouchTarget(action);
            await expectKeyboardFocus(action);
            const measurements = await action.evaluate((link) => {
              const bounds = link.getBoundingClientRect();
              const text = Array.from(link.childNodes).find(
                (node) => node.nodeType === Node.TEXT_NODE,
              );
              const helper = document.getElementById(link.getAttribute('aria-describedby') ?? '');
              const range = document.createRange();
              if (text) range.selectNode(text);
              const lines = Array.from(range.getClientRects());
              return {
                lines: lines.length,
                fits: lines.every((line) => line.left >= bounds.left && line.right <= bounds.right),
                gutter: Math.min(bounds.left, window.innerWidth - bounds.right),
                helperGap: bounds.top - (helper?.getBoundingClientRect().bottom ?? bounds.top),
              };
            });
            expect(measurements).toMatchObject({ lines: 1, fits: true });
            expect(measurements.gutter).toBeGreaterThanOrEqual(16);
            expect(measurements.helperGap).toBeGreaterThanOrEqual(16);
          }
        }

        for (const action of [play, answers]) {
          await action.focus();
          await Promise.all([page.waitForURL(destination), action.press('Enter')]);
          await page.goto(path);
        }
      }

      await page.goto(`/${locale}/quiz/missing-${ids[0]?.toHexString()}`);
      await expect(page.getByRole('heading', { name: copy.missing })).toBeVisible();
      await expect(page.getByRole('link', { name: copy.play, exact: true })).toHaveCount(0);
      await expect(page.getByRole('link', { name: copy.answers, exact: true })).toHaveCount(0);
    } finally {
      try {
        await quizzes.deleteMany({ _id: { $in: ids } });
      } finally {
        await client.close();
      }
    }
  });
}
