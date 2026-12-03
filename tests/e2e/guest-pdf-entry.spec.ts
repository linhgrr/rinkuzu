import { expect, test, type Page } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import enGuest from '../../messages/en/guestDraft.json';
import viGuest from '../../messages/vi/guestDraft.json';

/**
 * RIN-1473: the signed-out entry points to the guest PDF trial. The landing hero pill and
 * the public `/create` hub both open `/try/pdf` without a sign-in redirect; `/create/pdf`
 * still needs an account.
 */

const COPY = {
  vi: {
    heroPill: 'Thử với PDF của bạn – không cần tài khoản',
    hubCta: 'Tải PDF lên',
    hubTitle: 'Tạo quiz',
    tryPdfTitle: 'Tạo câu hỏi trắc nghiệm từ PDF, làm ngay',
  },
  en: {
    heroPill: 'Try it with your own PDF, no account needed',
    hubCta: 'Upload a PDF',
    hubTitle: 'Create a quiz',
    tryPdfTitle: 'PDF to quiz generator: turn your PDF into a quiz now',
  },
} as const;

async function waitForHydration(page: Page, selector: ReturnType<Page['getByRole']>) {
  await expect
    .poll(() =>
      selector.evaluate((node) => Object.keys(node).some((key) => key.startsWith('__reactProps$'))),
    )
    .toBe(true);
}

test.describe('guest PDF entry points (RIN-1473) @critical-quiz', () => {
  for (const locale of ['vi', 'en'] as const) {
    const copy = COPY[locale];

    test(`the ${locale} landing hero opens the guest PDF page without sign-in`, async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      const pill = page
        .locator('#landing-main-content > section')
        .first()
        .getByRole('link', { name: copy.heroPill });
      await expect(pill).toHaveAttribute('href', `/${locale}/try/pdf?entry=landing`);
      await waitForHydration(page, pill);

      await pill.click();

      await expect(page).toHaveURL(new RegExp(`/${locale}/try/pdf\\?entry=landing$`));
      await expect(page.getByRole('heading', { level: 1, name: copy.tryPdfTitle })).toBeVisible();
    });

    test(`the ${locale} /create hub is public and leads to the guest PDF page`, async ({
      page,
    }) => {
      await page.goto(`/${locale}/create`);

      await expect(page).toHaveURL(new RegExp(`/${locale}/create$`));
      await expect(page.getByRole('heading', { level: 1, name: copy.hubTitle })).toBeVisible();
      const cta = page.getByRole('link', { name: copy.hubCta, exact: true });
      await expect(cta).toHaveAttribute('href', `/${locale}/try/pdf?entry=create`);

      await cta.click();

      await expect(page).toHaveURL(new RegExp(`/${locale}/try/pdf\\?entry=create$`));
      await expect(page.getByRole('heading', { level: 1, name: copy.tryPdfTitle })).toBeVisible();
    });
  }

  test('keeps /create/pdf behind sign-in', async ({ page }) => {
    await page.goto('/en/create/pdf');

    await expect(page).toHaveURL(/\/en\/login\?callbackUrl=%2Fcreate%2Fpdf$/);
  });
});

for (const { locale, copy, unsupported } of [
  { locale: 'en', copy: enGuest.upload, unsupported: enGuest.alerts.notPdf },
  { locale: 'vi', copy: viGuest.upload, unsupported: viGuest.alerts.notPdf },
]) {
  for (const tool of ['pdf', 'slides']) {
    test(`guest ${tool} picker opens by keyboard and wraps filenames in ${locale} (RIN-2136)`, async ({
      page,
    }) => {
      const labInit = process.env['PLAYWRIGHT_LAB_INIT_SCRIPT'];
      if (labInit) await page.addInitScript({ content: labInit });
      await page.addInitScript(() =>
        localStorage.setItem('rinkuzu_analytics_consent_v1', 'denied'),
      );
      await page.setViewportSize({ width: 320, height: 812 });
      page.on('filechooser', () => {
        // Enable browser interception during navigation, before either key can open the picker.
      });
      await page.goto(`/${locale}/try/${tool}`);

      const picker = page.getByRole('button', { name: copy.dropzoneLabel });
      const submit = page.getByRole('button', { name: copy.submit, exact: true });
      await expect(submit).toBeDisabled();
      await waitForHydration(page, picker);
      await page.getByRole('heading', { level: 1 }).evaluate((heading) => {
        heading.tabIndex = -1;
        heading.focus();
      });
      await page.keyboard.press('Tab');
      await expect(picker).toBeFocused();
      await expect(picker).toHaveCSS('outline-style', 'solid');

      const [enterChooser] = await Promise.all([
        page.waitForEvent('filechooser'),
        page.keyboard.press('Enter'),
      ]);
      await enterChooser.setFiles({
        name: 'notes.txt',
        mimeType: 'text/plain',
        buffer: Buffer.from('notes'),
      });
      await expect(page.getByText(unsupported, { exact: true })).toBeVisible();
      await expect(submit).toBeDisabled();

      const source = await PDFDocument.create();
      source.addPage();
      const filename = `${'LectureNotes'.repeat(16)}.pdf`;
      await picker.focus();
      const [spaceChooser] = await Promise.all([
        page.waitForEvent('filechooser'),
        page.keyboard.press('Space'),
      ]);
      await spaceChooser.setFiles({
        name: filename,
        mimeType: 'application/pdf',
        buffer: Buffer.from(await source.save()),
      });
      await expect(submit).toBeEnabled();
      const selected = page.getByText(filename, { exact: true });
      await expect(selected).toBeVisible();
      expect(
        await selected.evaluate((label) => label.getBoundingClientRect().height),
      ).toBeGreaterThan(20);
      for (const width of [320, 375, 1280, 1440]) {
        await page.setViewportSize({ width, height: 812 });
        expect(await selected.evaluate((label) => label.scrollWidth)).toBeLessThanOrEqual(
          await selected.evaluate((label) => label.clientWidth),
        );
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      }
      await page.getByRole('button', { name: copy.removeFile }).click();
      await expect(picker).toBeVisible();
      await expect(submit).toBeDisabled();
    });
  }
}

test.describe('guest PDF trimming (RIN-2074)', { tag: '@chromium-timing' }, () => {
  test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });

  test('sends the first ten pages of a 60-page PDF within three seconds at 4× CPU', async ({
    page,
  }, testInfo) => {
    // Fixture creation and page setup finish before the separate tap-to-request budget.
    test.setTimeout(60_000);
    const source = await PDFDocument.create();
    const font = await source.embedFont(StandardFonts.Helvetica);
    const line = '(Sample lecture notes for the guest quiz.) Tj T*\n';
    for (let i = 0; i < 60; i++) {
      const sheet = source.addPage();
      const fontKey = sheet.node.newFontDictionary('Helvetica', font.ref);
      // Keep each page near 256 KiB using uncompressed PDF text operators.
      const content = `BT ${fontKey} 12 Tf 14 TL 32 760 Td (${i + 1}) Tj T*\n${line.repeat(
        Math.floor((256 * 1024) / line.length),
      )}ET`;
      sheet.node.addContentStream(source.context.register(source.context.stream(content)));
    }
    const bytes = await source.save();
    expect(bytes.byteLength).toBeGreaterThan(14 * 1024 * 1024);
    expect(bytes.byteLength).toBeLessThan(16 * 1024 * 1024);

    const labInit = process.env['PLAYWRIGHT_LAB_INIT_SCRIPT'];
    if (labInit) await page.addInitScript({ content: labInit });
    await page.addInitScript(() => localStorage.setItem('rinkuzu_analytics_consent_v1', 'denied'));
    await page.route('**/api/guest-drafts', (route) => route.fulfill({ status: 429 }));
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Network.enable');
    let sentAt = 0;
    cdp.on('Network.requestWillBeSent', ({ request, wallTime }) => {
      if (request.method === 'POST' && new URL(request.url).pathname === '/api/guest-drafts') {
        sentAt = wallTime * 1000;
      }
    });
    await page.goto('/en/try/pdf', { waitUntil: 'domcontentloaded' });
    const picker = page.locator('input[type="file"]');
    await waitForHydration(page, picker);
    // The test output path contains “×”, which Chromium cannot open under the gate's POSIX locale.
    await picker.setInputFiles({
      name: 'lecture.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from(bytes),
    });
    await expect(page.getByText(/Your file has 60 pages/)).toBeVisible();
    const primary = page.getByRole('button', { name: 'Make a quiz from pages 1–10' });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await primary.evaluate((button) =>
      button.addEventListener('click', () => performance.mark('trim-tap'), {
        capture: true,
        once: true,
      }),
    );

    const requestSent = page.waitForRequest(
      (request) =>
        request.method() === 'POST' && new URL(request.url()).pathname === '/api/guest-drafts',
    );
    await primary.tap();
    const request = await requestSent;
    const tappedAt = await page.evaluate(() => {
      const [tap] = performance.getEntriesByName('trim-tap');
      return performance.timeOrigin + (tap?.startTime ?? Number.NaN);
    });
    await expect.poll(() => sentAt).toBeGreaterThan(0);
    const elapsed = Math.round(sentAt - tappedAt);
    await testInfo.attach('trim timing', {
      body: `${elapsed} ms at 4× CPU`,
      contentType: 'text/plain',
    });
    expect(elapsed).toBeGreaterThanOrEqual(0);
    expect(elapsed).toBeLessThanOrEqual(3_000);

    const body = request.postDataBuffer();
    expect(body).not.toBeNull();
    const form = await new Response(Uint8Array.from(body ?? []), {
      headers: request.headers(),
    }).formData();
    expect(form.get('trimmedFromPages')).toBe('60');
    const file = form.get('file');
    expect(file).toBeInstanceOf(File);
    if (!(file instanceof File)) throw new Error('Expected the multipart PDF file');
    expect(file.name).toBe('lecture (pp. 1–10).pdf');
    expect((await PDFDocument.load(await file.arrayBuffer())).getPageCount()).toBe(10);
  });
});

test('guest PDF range selection sends only the chosen final pages (RIN-2074)', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const source = await PDFDocument.create();
  for (let index = 0; index < 60; index++) {
    source.addPage([500 + index, 800]);
  }
  const labInit = process.env['PLAYWRIGHT_LAB_INIT_SCRIPT'];
  if (labInit) await page.addInitScript({ content: labInit });
  await page.addInitScript(() => localStorage.setItem('rinkuzu_analytics_consent_v1', 'denied'));
  await page.route('**/api/guest-drafts', (route) => route.fulfill({ status: 429 }));
  await page.goto('/en/try/pdf', { waitUntil: 'domcontentloaded' });
  const picker = page.locator('input[type="file"]');
  await waitForHydration(page, picker);
  await picker.setInputFiles({
    name: 'lecture.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await source.save()),
  });

  await page.getByRole('button', { name: 'Choose other pages' }).click();
  const start = page.getByRole('spinbutton', { name: 'Start page' });
  await start.fill('61');
  await expect(start).toHaveAccessibleDescription('Enter a whole page number from 1 to 60.');
  await expect(page.getByRole('button', { name: 'Create quiz', exact: true })).toBeDisabled();
  await start.fill('58');
  await expect(start).toHaveAccessibleDescription('Pages 58–60 of 60 will be used.');
  const requestSent = page.waitForRequest(
    (request) =>
      request.method() === 'POST' && new URL(request.url()).pathname === '/api/guest-drafts',
  );
  await page.getByRole('button', { name: 'Make a quiz from pages 58–60' }).click();
  const request = await requestSent;

  const body = request.postDataBuffer();
  expect(body).not.toBeNull();
  const form = await new Response(Uint8Array.from(body ?? []), {
    headers: request.headers(),
  }).formData();
  expect(form.get('trimmedFromPages')).toBe('60');
  const file = form.get('file');
  if (!(file instanceof File)) throw new Error('Expected the multipart PDF file');
  expect(file.name).toBe('lecture (pp. 58–60).pdf');
  const trimmed = await PDFDocument.load(await file.arrayBuffer());
  expect(trimmed.getPages().map((sheet) => sheet.getWidth())).toEqual([557, 558, 559]);
});
