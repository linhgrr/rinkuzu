import { randomUUID } from 'node:crypto';
import { ObjectId, type Db } from 'mongodb';
import { expect, test, type APIRequestContext, type Locator } from '@playwright/test';
import { login, withAccounts } from './support/admin-accounts';

/**
 * RIN-1646 (spec RIN-1642 AC 1 and AC 3): a request with no session cookie
 * gets the cached signed-out twin of `/explore`, which holds nobody's data;
 * a signed-in request keeps the per-request page with only its own session.
 */

const NAMES = ['E2E Admin User', 'E2E Regular User'] as const;

async function seedExploreTopics(db: Db, runId: string) {
  const now = new Date();
  const timestamps = { _e2eRun: runId, createdAt: now, updatedAt: now };
  const subjects = [
    { slug: 'cong-nghe-phan-mem', name: 'Trắc nghiệm Công nghệ phần mềm', published: true },
    { slug: 'sinh-hoc', name: 'Sinh học', published: true },
    { slug: 'de-nhap', name: 'Đề nháp', published: false },
  ];
  const topics = subjects.map((subject, index) => ({
    ...subject,
    ...timestamps,
    _id: new ObjectId(),
    slug: `${subject.slug}-${runId}`,
    intro: 'Mỗi bộ câu hỏi giúp ôn tập kiến thức cơ bản. '.repeat(12).trim(),
    locale: 'vi',
    order: index + 1,
  }));
  await db.collection('quiztopics').insertMany(topics);

  const assignments = topics.flatMap((topic) =>
    Array.from({ length: 3 }, (_, index) => ({
      ...timestamps,
      topicId: topic._id,
      quizId: new ObjectId(),
      order: index + 1,
      slug: `${topic.slug}-${index + 1}`,
    })),
  );
  await db.collection('quizzes').insertMany(
    assignments.map(({ quizId, slug }) => ({
      ...timestamps,
      _id: quizId,
      author: new ObjectId(),
      slug,
      title: 'Bộ câu hỏi ôn tập',
      visibility: 'public',
      questions: Array.from({ length: 5 }, (_, index) => ({
        _id: new ObjectId(),
        type: 'single',
        question: `Câu hỏi ${index + 1}?`,
        options: ['Đúng', 'Sai'],
        correctIndex: 0,
      })),
    })),
  );
  await db
    .collection('quiztopicassignments')
    .insertMany(assignments.map(({ slug: _slug, ...assignment }) => assignment));
}

async function html(request: APIRequestContext, path: string) {
  const response = await request.get(path);
  expect(response.status(), path).toBe(200);
  return {
    body: await response.text(),
    cacheControl: response.headers()['cache-control'] ?? '',
    cdn: response.headers()['cloudflare-cdn-cache-control'] ?? '',
    setCookie: response.headers()['set-cookie'] ?? '',
  };
}

async function gapBelowText(text: Locator, control: Locator) {
  const button = await control.elementHandle();
  try {
    return await text.evaluate((element, action) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return action.getBoundingClientRect().top - range.getBoundingClientRect().bottom;
    }, button);
  } finally {
    await button.dispose();
  }
}

test.describe('signed-out explore from the cache (RIN-1646)', () => {
  test('admin section edits persist and shape the signed-out hub @critical-admin', async ({
    page,
    request,
  }, testInfo) => {
    test.setTimeout(90_000);
    await withAccounts(testInfo, async ({ admin, db }) => {
      const runId = randomUUID();
      const slug = `cong-nghe-phan-mem-${runId}`;
      try {
        await seedExploreTopics(db, runId);
        await login(page, admin);
        await page.goto('/vi/admin/quizzes');
        const topics = page.getByRole('region', { name: 'Chủ đề', exact: true });
        const topic = topics.getByRole('listitem').filter({
          has: page.getByText(`/vi/explore/${slug}`, { exact: false }),
        });
        const open = topic.getByRole('button', { name: /Xem quiz/ });
        const create = topics.getByRole('button', { name: 'Tạo chủ đề' });
        const description = topics.getByText(/^Mỗi chủ đề là một trang/);
        const title = topic.getByRole('heading', { name: 'Trắc nghiệm Công nghệ phần mềm' });
        const metadata = topic.getByText(`/vi/explore/${slug}`, { exact: false });
        const originalViewport = page.viewportSize();

        await expect(open).toHaveAttribute('aria-expanded', 'false');
        await page.evaluate(async () => {
          await document.fonts.ready;
        });
        for (const width of [320, 375, 1280, 1440]) {
          await page.setViewportSize({ width, height: 900 });
          expect
            .soft(await gapBelowText(description, create), `Description at ${width}px`)
            .toBeGreaterThanOrEqual(16);
          if (width <= 375) {
            const edit = topic.getByRole('button', { name: 'Sửa', exact: true });
            expect
              .soft(await gapBelowText(metadata, open), `View at ${width}px`)
              .toBeGreaterThanOrEqual(16);
            expect
              .soft(await gapBelowText(metadata, edit), `Edit at ${width}px`)
              .toBeGreaterThanOrEqual(16);
            for (const text of [title, metadata]) {
              const rightGutter = await text.evaluate((element) => {
                const range = document.createRange();
                range.selectNodeContents(element);
                return window.innerWidth - range.getBoundingClientRect().right;
              });
              expect
                .soft(rightGutter, `Topic text gutter at ${width}px`)
                .toBeGreaterThanOrEqual(16);
            }
          }
        }
        if (originalViewport) await page.setViewportSize(originalViewport);

        await open.click();
        const section = topic.getByRole('textbox', { name: /^Mục \(không bắt buộc\)/ }).first();
        const assignmentRoute = '**/api/admin/quiz-topics/*/quizzes/*';
        const waitForSectionWrite = () =>
          page.waitForResponse(
            (response) =>
              new URL(response.url()).pathname.includes('/api/admin/quiz-topics/') &&
              response.request().method() === 'PATCH',
          );

        await section.fill('Chương 2');
        const saved = waitForSectionWrite();
        await section.press('Enter');
        expect((await saved).ok()).toBe(true);
        await page.reload();
        await open.click();
        await expect(section).toHaveValue('Chương 2');

        const grouped = await html(request, `/vi/explore/${slug}`);
        expect(grouped.body).toMatch(/<h2[^>]*>Chương 2<\/h2>/);
        expect(grouped.body).toMatch(/<h2[^>]*>Đề khác<\/h2>/);

        const maxLengthLabel = '1234567890123456789012345678901234567890';
        await section.fill(maxLengthLabel);
        await section.press('End');
        await section.pressSequentially('1');
        await expect(section).toHaveValue(maxLengthLabel);
        const savedOnBlur = waitForSectionWrite();
        await section.press('Tab');
        expect((await savedOnBlur).ok()).toBe(true);
        await page.reload();
        await open.click();
        await expect(section).toHaveValue(maxLengthLabel);

        await page.route(assignmentRoute, async (route) => {
          if (route.request().method() !== 'PATCH') return route.fallback();
          await route.fulfill({ status: 500, json: {} });
        });
        const failed = waitForSectionWrite();
        await section.fill('Mục chưa lưu');
        await section.press('Enter');
        expect((await failed).status()).toBe(500);
        const errorToast = page.locator('[data-sonner-toast][data-type="error"]');
        await expect(errorToast).toBeVisible();
        await expect(errorToast).toContainText('Không thể lưu tên mục. Vui lòng thử lại.');
        await expect(section).toHaveValue(maxLengthLabel);
        await page.unroute(assignmentRoute);
        await page.reload();
        await open.click();
        await expect(section).toHaveValue(maxLengthLabel);

        const cleared = waitForSectionWrite();
        await section.fill('');
        await section.press('Tab');
        expect((await cleared).ok()).toBe(true);
        await page.reload();
        await open.click();
        await expect(section).toHaveValue('');
      } finally {
        await Promise.all(
          ['quiztopics', 'quizzes', 'quiztopicassignments'].map((collection) =>
            db.collection(collection).deleteMany({ _e2eRun: runId }),
          ),
        );
      }
    });
  });

  test('the first signed-out Explore response contains public hub links with room below the heading', async ({
    page,
    request,
  }, testInfo) => {
    test.setTimeout(90_000);
    await withAccounts(testInfo, async ({ admin, db }) => {
      const runId = randomUUID();
      try {
        await seedExploreTopics(db, runId);
        const softwareHref = `/vi/explore/cong-nghe-phan-mem-${runId}`;
        const biologyHref = `/vi/explore/sinh-hoc-${runId}`;
        const firstResponse = await html(request, '/vi/explore');
        expect(firstResponse.cacheControl).toContain('s-maxage=600');
        expect(firstResponse.body.includes(`href="${softwareHref}"`), softwareHref).toBe(true);
        expect(firstResponse.body.includes(`href="${biologyHref}"`), biologyHref).toBe(true);
        expect(firstResponse.body.includes(`href="/vi/explore/de-nhap-${runId}"`), 'draft').toBe(
          false,
        );

        await page.setViewportSize({ width: 375, height: 900 });
        await page.goto('/vi/explore', { waitUntil: 'domcontentloaded' });

        const heading = page.getByRole('heading', { name: 'Đề trắc nghiệm theo môn' });
        const hubs = page.getByRole('navigation', { name: 'Đề trắc nghiệm theo môn' });
        const software = hubs.getByRole('link', { name: 'Công nghệ phần mềm', exact: true });
        const biology = hubs.getByRole('link', { name: 'Sinh học', exact: true });
        await expect(software).toHaveAttribute('href', softwareHref);
        await expect(biology).toHaveAttribute('href', biologyHref);

        for (const width of [320, 375, 1440]) {
          await page.setViewportSize({ width, height: 900 });
          await page.evaluate(async () => {
            await document.fonts.ready;
          });
          await expect(software).toBeVisible();
          const headingBottom = await heading.evaluate((element) => {
            const text = document.createRange();
            text.selectNodeContents(element);
            return text.getBoundingClientRect().bottom;
          });
          for (const link of [software, biology]) {
            const top = await link.evaluate((element) => element.getBoundingClientRect().top);
            expect.soft(top - headingBottom, `${width} px viewport`).toBeGreaterThanOrEqual(16);
          }
        }

        await login(page, admin);
        await page.goto('/vi/admin/quizzes');
        const topics = page.getByRole('region', { name: 'Chủ đề', exact: true });
        await expect(
          topics.getByText('Trắc nghiệm Công nghệ phần mềm', { exact: true }),
        ).toBeVisible();
      } finally {
        await Promise.all(
          ['quiztopics', 'quizzes', 'quiztopicassignments'].map((collection) =>
            db.collection(collection).deleteMany({ _e2eRun: runId }),
          ),
        );
      }
    });
  });

  test('the signed-out HTML is shared and session-free; each session sees only itself', async ({
    browser,
    playwright,
    baseURL,
  }, testInfo) => {
    test.setTimeout(90_000);
    const origin = baseURL ?? 'http://localhost:3000';

    await withAccounts(testInfo, async ({ admin, regular }) => {
      const guest = await playwright.request.newContext({ baseURL: origin });
      const signedOut = await html(guest, '/vi/explore');
      const topicMiss = await guest.get('/vi/explore/khong-co-chu-de-nay');
      const internal = await guest.get('/vi/signed-out/explore', { maxRedirects: 0 });
      await guest.dispose();

      // Served by the ISR twin, not rendered per request.
      expect(signedOut.cacheControl).toContain('s-maxage=600');
      // RIN-1679: Cloudflare may keep it, and nothing on it sets a cookie.
      expect(signedOut.cdn).toBe('public, max-age=300, stale-while-revalidate=600');
      expect(signedOut.setCookie).toBe('');
      expect(signedOut.body).toContain('<link rel="canonical" href=');
      expect(signedOut.body).toMatch(/rel="canonical" href="[^"]*\/vi\/explore"/);
      expect(topicMiss.status()).toBe(404);
      // The internal twin path is never served by itself.
      expect(internal.status()).toBe(307);
      expect(new URL(internal.headers()['location'] ?? '', origin).pathname).toBe('/vi/explore');

      const sessions = [];
      for (const user of [admin, regular]) {
        const context = await browser.newContext({ baseURL: origin });
        const page = await context.newPage();
        await login(page, user);
        sessions.push({ user, ...(await html(context.request, '/vi/explore')) });
        await context.close();
      }

      for (const forbidden of [admin.email, regular.email, ...NAMES]) {
        expect(signedOut.body).not.toContain(forbidden);
      }
      for (const [index, session] of sessions.entries()) {
        const other = sessions[1 - index];
        expect(session.cacheControl).not.toContain('s-maxage');
        expect(session.cdn).toBe('no-store');
        expect(session.body).toContain(session.user.email);
        expect(session.body).not.toContain(other?.user.email ?? 'missing');
      }
    });
  });
});
