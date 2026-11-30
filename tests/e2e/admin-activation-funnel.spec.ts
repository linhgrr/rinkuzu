import { expect, test, type Locator } from '@playwright/test';
import { login, withAccounts } from './support/admin-accounts';

const LEGACY_WEEKS = [
  {
    isoWeek: '2026-W44',
    start: '2026-10-26T00:00:00.000Z',
    end: '2026-11-01T23:59:59.999Z',
    signups: 3,
    signedIn: 2,
    material: 2,
    startedQuiz: 2,
    activated: 1,
    returnedWeek1: 1,
  },
  {
    isoWeek: '2026-W45',
    start: '2026-11-02T00:00:00.000Z',
    end: '2026-11-08T23:59:59.999Z',
    signups: 20,
    signedIn: 18,
    material: 7,
    startedQuiz: 3,
    activated: 2,
    returnedWeek1: 1,
  },
] as const;

const WEEKS = [
  {
    ...LEGACY_WEEKS[0],
    afterSignIn: {
      draftReady: 0,
      draftFailed: 0,
      draftInProgress: 0,
      openedQuizNoSubmit: 0,
      noAction: 0,
    },
    draftFailedBySource: [],
  },
  {
    ...LEGACY_WEEKS[1],
    afterSignIn: {
      draftReady: 1,
      draftFailed: 2,
      draftInProgress: 3,
      openedQuizNoSubmit: 4,
      noAction: 5,
    },
    draftFailedBySource: [
      { source: 'pdf', reason: 'ocr_failed', count: 1 },
      { source: 'docx', reason: 'unsupported_layout', count: 1 },
    ],
  },
];

const LOCALES = [
  {
    locale: 'en',
    workspace: 'Statistics workspace',
    periods: /^(7D|30D|90D|1Y)$/,
    funnel: 'First-session funnel by signup week',
    heading: 'After sign-in, before a first quiz',
    reasons: 'Top failed-draft reasons (source · reason · learners)',
    columns: [
      'Signup week',
      'No quiz started',
      'Draft ready, not played',
      'Draft failed',
      'Draft still processing',
      'Opened a quiz, no answer',
      'Did nothing',
    ],
  },
  {
    locale: 'vi',
    workspace: 'Khu vực thống kê',
    periods: /^(7N|30N|90N|1N)$/,
    funnel: 'Phễu phiên đầu tiên theo tuần đăng ký',
    heading: 'Sau khi đăng nhập, trước bài quiz đầu tiên',
    reasons: 'Lý do bản nháp lỗi nhiều nhất (nguồn · lý do · người học)',
    columns: [
      'Tuần đăng ký',
      'Chưa làm quiz',
      'Bản nháp xong, chưa làm',
      'Bản nháp lỗi',
      'Bản nháp đang xử lý',
      'Mở quiz, chưa trả lời',
      'Chưa làm gì',
    ],
  },
];

async function expectControlSpacing(buttons: Locator, count: number) {
  await expect(buttons).toHaveCount(count);
  const controls = await buttons.evaluateAll((elements) =>
    elements.map((element) => {
      const { width, height, left, right, top, bottom } = element.getBoundingClientRect();
      return { width, height, left, right, top, bottom };
    }),
  );

  for (const [index, control] of controls.entries()) {
    expect(control.width).toBeGreaterThanOrEqual(44);
    expect(control.height).toBeGreaterThanOrEqual(44);
    for (const other of controls.slice(index + 1)) {
      const horizontal = Math.max(other.left - control.right, control.left - other.right);
      const vertical = Math.max(other.top - control.bottom, control.top - other.bottom);
      expect(Math.max(horizontal, vertical)).toBeGreaterThanOrEqual(8);
    }
  }
}

test('shows the localized after-sign-in breakdown and hides it for legacy stats @critical-admin-activation-funnel', async ({
  page,
}, testInfo) => {
  test.setTimeout(90_000);
  const isMobile = testInfo.project.use.isMobile;
  if (isMobile) await page.setViewportSize({ width: 375, height: 812 });
  else await page.setViewportSize({ width: 1440, height: 900 });

  // Use real admin login and return deterministic aggregates for the funnel request only.
  let legacy = false;
  await page.route('**/api/admin/stats/activation?weeks=8', (route) =>
    route.fulfill({
      json: {
        success: true,
        data: {
          generatedAt: '2026-11-09T12:00:00.000Z',
          sources: { adaptive: 'ok' },
          weeks: legacy ? LEGACY_WEEKS : WEEKS,
          guestFunnel: { weeks: [] },
          ...(legacy ? {} : { topFunnel: { weeks: [] } }),
          activationEmail: { weeks: [] },
          uploads: { weeks: [] },
        },
      },
    }),
  );

  await withAccounts(testInfo, async ({ admin }) => {
    await login(page, admin);

    for (const { locale, workspace, periods, funnel, heading, reasons, columns } of LOCALES) {
      legacy = false;
      await page.goto(`/${locale}/admin/stats`);
      await expectControlSpacing(
        page.getByRole('navigation', { name: workspace }).getByRole('button'),
        5,
      );
      await expectControlSpacing(page.getByRole('button', { name: periods }), 4);

      const breakdown = page.getByRole('region', { name: heading });
      const table = breakdown.getByRole('table');
      await expect(table.getByRole('columnheader')).toHaveText(columns);
      await expect(
        table.getByRole('row').filter({ hasText: '2026-W45' }).getByRole('cell'),
      ).toHaveText(['15', '1', '2', '3', '4', '5']);
      await expect(
        table.getByRole('row').filter({ hasText: '2026-W44' }).getByRole('cell'),
      ).toHaveText(['–', '–', '–', '–', '–', '–']);

      await expect(breakdown.getByRole('list', { name: reasons }).getByRole('listitem')).toHaveText(
        ['2026-W45: pdf · ocr_failed · 1, docx · unsupported_layout · 1'],
      );

      if (isMobile) {
        const scroller = table.locator('..');
        const start = await scroller.evaluate((element) => ({
          viewport: window.innerWidth,
          page: document.documentElement.scrollWidth,
          container: element.clientWidth,
          content: element.scrollWidth,
          overflow: getComputedStyle(element).overflowX,
        }));
        expect(start.viewport).toBe(375);
        expect(start.page).toBe(start.viewport);
        expect(start.content).toBeGreaterThan(start.container);
        expect(['auto', 'scroll']).toContain(start.overflow);

        const end = await scroller.evaluate((element) => {
          element.scrollLeft = element.scrollWidth;
          const lastHeader = element.querySelector('th:last-child')?.getBoundingClientRect();
          return {
            offset: element.scrollLeft,
            pageOffset: window.scrollX,
            lastColumnRight: lastHeader?.right,
            containerRight: element.getBoundingClientRect().right,
          };
        });
        expect(end.offset).toBeGreaterThan(0);
        expect(end.pageOffset).toBe(0);
        expect(end.lastColumnRight).toBeLessThanOrEqual(end.containerRight);
      }

      legacy = true;
      await page.reload();
      await expect(page.getByRole('table', { name: funnel })).toBeVisible();
      await expect(breakdown).toHaveCount(0);
    }
  });
});
