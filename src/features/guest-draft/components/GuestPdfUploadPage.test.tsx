/** @vitest-environment jsdom */

import '@testing-library/jest-dom/vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import enGuest from '../../../../messages/en/guestDraft.json';
import viGuest from '../../../../messages/vi/guestDraft.json';
import { ApiResponseError } from '@/lib/api/client';
import { GUEST_DRAFT_LIMIT_COPY } from '@/features/guest-draft/lib/guest-limit-copy';
import { GUEST_DRAFTS_STORAGE_KEY } from '@/features/quiz/lib/guest-draft-claims';

const { push, createGuestDraft, fetchGuestDraftProgress, getPdfPageCount } = vi.hoisted(() => ({
  push: vi.fn(),
  createGuestDraft: vi.fn(),
  fetchGuestDraftProgress: vi.fn(),
  getPdfPageCount: vi.fn(),
}));

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  useRouter: () => ({ push }),
}));
vi.mock('@/features/auth/components/GoogleAuthButton', () => ({
  GoogleAuthButton: ({ label }: { label: string }) => <span>{label}</span>,
}));
const { reportUploadRejectionMock, reportDropzoneRejectionMock } = vi.hoisted(() => ({
  reportUploadRejectionMock: vi.fn(),
  reportDropzoneRejectionMock: vi.fn(),
}));
const { trimPdf } = vi.hoisted(() => ({ trimPdf: vi.fn() }));
vi.mock('@/lib/pdf-trim', async (importActual) => ({
  ...(await importActual<typeof import('@/lib/pdf-trim')>()),
  openPdfForTrim: async (file: File) => ({ pageCount: await getPdfPageCount(file), trim: trimPdf }),
}));
// RIN-1785: refusals are counted with the surface they happened on.
vi.mock('@/lib/upload-rejection-client', () => ({
  reportUploadRejection: reportUploadRejectionMock,
  reportDropzoneRejection: reportDropzoneRejectionMock,
}));
vi.mock('@/features/guest-draft/api/guest-draft-api', async (importActual) => ({
  ...(await importActual<typeof import('@/features/guest-draft/api/guest-draft-api')>()),
  createGuestDraft,
  fetchGuestDraftProgress,
}));

import { GuestPdfUploadPage } from './GuestPdfUploadPage';

const messages = { en: { guestDraft: enGuest }, vi: { guestDraft: viGuest } } as const;

function renderPage(
  locale: 'en' | 'vi' = 'en',
  { entry, tool = 'pdf' }: { entry?: 'create'; tool?: 'pdf' | 'slides' } = { entry: 'create' },
) {
  // The page is static (RIN-1645): the hook reads `?entry=` from the URL at upload time.
  window.history.replaceState(null, '', `/${locale}/try/${tool}${entry ? `?entry=${entry}` : ''}`);
  return render(
    <NextIntlClientProvider locale={locale} messages={messages[locale]}>
      <GuestPdfUploadPage surface={tool === 'slides' ? 'try_slides' : 'try_pdf'} />
    </NextIntlClientProvider>,
  );
}

function pdf(name = 'notes.pdf', bytes = 1024, type = 'application/pdf') {
  return new File([new Uint8Array(bytes)], name, { type });
}

async function choose(file: File) {
  const input = document.querySelector('input[type="file"]');
  if (!input) throw new Error('no file input');
  await act(async () => {
    fireEvent.change(input, { target: { files: [file] } });
  });
}

const processing = { status: 'processing', percent: 40, questionCount: 3, title: null } as const;
const ready = { status: 'ready', percent: 100, questionCount: 8, title: 'Notes' } as const;
const failed = { status: 'failed', percent: 0, questionCount: 0, title: null } as const;

function apiError(status: number, meta: Record<string, unknown> = {}) {
  return new ApiResponseError({ message: 'refused', status, payload: null, meta });
}

describe('GuestPdfUploadPage (RIN-1448)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.clearAllMocks();
    localStorage.clear();
    getPdfPageCount.mockResolvedValue(5);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('starts idle with the trial limits and a disabled Create quiz button', () => {
    renderPage('vi');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Tạo câu hỏi trắc nghiệm từ PDF, làm ngay',
    );
    expect(
      screen.getByText(/PDF tối đa 10 trang và 4 MB, Word và PowerPoint tối đa 20 MB/),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tạo quiz' })).toBeDisabled();
  });

  it.each([
    ['en', 'pdf'],
    ['vi', 'pdf'],
    ['en', 'slides'],
    ['vi', 'slides'],
  ] as const)('shows readable upload guidance in %s on /try/%s', async (locale, tool) => {
    renderPage(locale, { tool });
    const copy = messages[locale].guestDraft.upload;
    const picker = screen.getByRole('button', { name: copy.dropzoneLabel });
    expect(picker.tabIndex).toBe(0);
    expect(screen.getByText(copy.clickToUpload)).toHaveClass('text-accent-ink');

    const { mb, officeMb, pages } = GUEST_DRAFT_LIMIT_COPY;
    const hint =
      locale === 'vi'
        ? new RegExp(
            `PDF tối đa ${pages} trang và ${mb} MB.*${officeMb} MB|${officeMb} MB.*PDF tối đa ${pages} trang và ${mb} MB`,
          )
        : new RegExp(
            `PDF up to ${pages} pages and ${mb} MB.*${officeMb} MB|${officeMb} MB.*PDF up to ${pages} pages and ${mb} MB`,
          );
    expect(picker).toHaveAccessibleDescription(hint);

    const file = pdf();
    await act(async () => {
      fireEvent.dragEnter(picker, { dataTransfer: { files: [file], types: ['Files'] } });
    });
    expect(screen.getByText(copy.dropHere)).toHaveClass('text-accent-ink');
  });

  it('renders the server copy after the widget, so the widget stays first (RIN-1498)', () => {
    render(
      <NextIntlClientProvider locale="en" messages={messages.en}>
        <GuestPdfUploadPage>
          <section data-testid="seo-copy">How it works</section>
        </GuestPdfUploadPage>
      </NextIntlClientProvider>,
    );
    const submit = screen.getByRole('button', { name: 'Create quiz' });
    const copy = screen.getByTestId('seo-copy');
    expect(submit.compareDocumentPosition(copy) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('offers the first ten pages of a large PDF without counting a refusal', async () => {
    getPdfPageCount.mockResolvedValue(60);
    renderPage();
    await choose(pdf('lecture.pdf', 15 * 1024 * 1024));

    expect(screen.getByText(/Your file has 60 pages/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Make a quiz from pages 1–10' })).toBeEnabled();
    expect(screen.getByRole('link', { name: 'Sign up to use the whole file' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Create quiz' })).not.toBeInTheDocument();
    expect(reportUploadRejectionMock).not.toHaveBeenCalled();
    expect(createGuestDraft).not.toHaveBeenCalled();
  });

  it.each(['remove', 'replace', 'pagehide'] as const)(
    'counts an abandoned PDF on %s only once',
    async (action) => {
      getPdfPageCount.mockResolvedValueOnce(60);
      renderPage();
      const file = pdf();
      await choose(file);
      expect(reportUploadRejectionMock).not.toHaveBeenCalled();

      if (action === 'remove') fireEvent.click(screen.getByRole('button', { name: 'Remove file' }));
      if (action === 'replace') await choose(pdf('other.pdf'));
      window.dispatchEvent(new Event('pagehide'));
      window.dispatchEvent(new Event('pagehide'));
      expect(reportUploadRejectionMock).toHaveBeenCalledExactlyOnceWith({
        file,
        reason: 'too_many_pages',
        surface: 'try_pdf',
      });
    },
  );

  it('updates the range and blocks submission until the start page is valid', async () => {
    getPdfPageCount.mockResolvedValue(60);
    renderPage();
    await choose(pdf());

    const disclose = screen.getByRole('button', { name: 'Choose other pages' });
    expect(disclose).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(disclose);
    expect(disclose).toHaveAttribute('aria-expanded', 'true');
    const start = screen.getByRole('spinbutton', { name: 'Start page' });
    expect(start).toHaveValue(1);
    expect(start).toHaveAttribute('min', '1');
    expect(start).toHaveAttribute('max', '60');
    expect(start).toHaveAttribute('step', '1');
    fireEvent.change(start, { target: { value: '21' } });
    expect(start).toHaveAccessibleDescription('Pages 21–30 of 60 will be used.');
    expect(screen.getByRole('button', { name: 'Make a quiz from pages 21–30' })).toBeEnabled();
    expect(screen.queryByText(/Rinkuzu will make a quiz from the first/)).not.toBeInTheDocument();

    for (const invalid of ['', '0', '61', '2.5']) {
      fireEvent.change(start, { target: { value: invalid } });
      expect(start).toHaveAttribute('aria-invalid', 'true');
      expect(start).toHaveAccessibleDescription('Enter a whole page number from 1 to 60.');
      const submit = screen.getByRole('button', { name: 'Create quiz' });
      expect(submit).toBeDisabled();
      fireEvent.click(submit);
    }
    expect(createGuestDraft).not.toHaveBeenCalled();
    expect(reportUploadRejectionMock).not.toHaveBeenCalled();

    fireEvent.change(start, { target: { value: '60' } });
    expect(screen.getByRole('button', { name: 'Make a quiz from pages 60–60' })).toBeEnabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it.each([
    ['en', 'Choose other pages', 'Start page', 'Quiz from pages 9998–10000'],
    ['vi', 'Chọn trang khác', 'Trang bắt đầu', 'Tạo quiz trang 9998–10000'],
  ] as const)(
    'uses the compact label for long page ranges (%s)',
    async (locale, pick, field, label) => {
      getPdfPageCount.mockResolvedValue(10_000);
      renderPage(locale);
      await choose(pdf());
      fireEvent.click(screen.getByRole('button', { name: pick }));
      fireEvent.change(screen.getByRole('spinbutton', { name: field }), {
        target: { value: '9998' },
      });
      expect(screen.getByRole('button', { name: label })).toBeEnabled();
    },
  );

  it('uses a shorter final range and keeps the Vietnamese suffix through retry', async () => {
    getPdfPageCount.mockResolvedValue(60);
    trimPdf
      .mockResolvedValueOnce(pdf('trimmed.pdf', 4 * 1024 * 1024 + 1))
      .mockResolvedValueOnce(pdf());
    createGuestDraft.mockResolvedValueOnce(processing);
    renderPage('vi');
    await choose(pdf('lecture.pdf'));
    fireEvent.click(screen.getByRole('button', { name: 'Chọn trang khác' }));
    const start = screen.getByRole('spinbutton', { name: 'Trang bắt đầu' });
    fireEvent.change(start, { target: { value: '21' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tạo quiz từ trang 21–30' }));
    expect(await screen.findByRole('alert')).toBeVisible();
    expect(start).toHaveValue(21);
    expect(createGuestDraft).not.toHaveBeenCalled();

    fireEvent.change(start, { target: { value: '58' } });
    expect(start).toHaveAccessibleDescription('Sẽ dùng trang 58–60 trong 60 trang.');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tạo quiz từ trang 58–60' }));
    await waitFor(() =>
      expect(createGuestDraft).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          file: expect.objectContaining({ name: 'lecture (tr. 58–60).pdf' }),
          trimmedFromPages: 60,
        }),
      ),
    );
    expect(trimPdf).toHaveBeenLastCalledWith({ start: 58, end: 60, count: 3 });
    expect(reportUploadRejectionMock).not.toHaveBeenCalled();
  });

  it('resets the range when a guest picks a replacement PDF', async () => {
    getPdfPageCount.mockResolvedValue(60);
    renderPage();
    const first = pdf();
    await choose(first);
    fireEvent.click(screen.getByRole('button', { name: 'Choose other pages' }));
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Start page' }), {
      target: { value: '21' },
    });

    await choose(pdf('replacement.pdf'));
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Make a quiz from pages 1–10' })).toBeEnabled();
    expect(reportUploadRejectionMock).toHaveBeenCalledExactlyOnceWith({
      file: first,
      reason: 'too_many_pages',
      surface: 'try_pdf',
    });
  });

  it('uses the specified Vietnamese label for the first range', async () => {
    getPdfPageCount.mockResolvedValue(60);
    renderPage('vi');
    await choose(pdf());
    expect(screen.getByRole('button', { name: 'Tạo quiz từ trang 1–10' })).toBeEnabled();
  });

  it('submits the trimmed file, keeps its range on retry and skips the abandonment count', async () => {
    getPdfPageCount.mockResolvedValue(60);
    let finishTrim: ((file: File) => void) | undefined;
    trimPdf.mockReturnValueOnce(
      new Promise<File>((resolve) => {
        finishTrim = resolve;
      }),
    );
    createGuestDraft.mockRejectedValueOnce(apiError(503)).mockResolvedValueOnce(processing);
    renderPage();
    await choose(pdf('lecture.PDF'));
    fireEvent.click(screen.getByRole('button', { name: 'Make a quiz from pages 1–10' }));
    expect(screen.getByRole('button', { name: 'Remove file' })).toBeDisabled();
    expect(screen.getByRole('status', { name: 'Preparing pages 1–10…' })).toBeInTheDocument();
    await act(() => finishTrim?.(pdf()));
    expect(await screen.findByRole('alert')).toHaveTextContent("We couldn't upload your file");
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('40% done • 3 questions')).toBeInTheDocument();
    expect(trimPdf).toHaveBeenCalledExactlyOnceWith({ start: 1, end: 10, count: 10 });
    expect(createGuestDraft).toHaveBeenLastCalledWith(
      expect.objectContaining({
        file: expect.objectContaining({ name: 'lecture (pp. 1–10).pdf' }),
        trimmedFromPages: 60,
      }),
    );
    window.dispatchEvent(new Event('pagehide'));
    expect(reportUploadRejectionMock).not.toHaveBeenCalled();
  });

  it.each([
    [null, "Couldn't prepare these pages"],
    [4 * 1024 * 1024 + 1, 'This PDF is over the trial limit'],
  ])('keeps the original and offers recovery after an unsuccessful trim', async (bytes, copy) => {
    getPdfPageCount.mockResolvedValue(60);
    if (bytes === null) trimPdf.mockRejectedValueOnce(new Error('cannot copy pages'));
    else trimPdf.mockResolvedValueOnce(pdf('trimmed.pdf', bytes));
    renderPage();
    await choose(pdf());
    fireEvent.click(screen.getByRole('button', { name: 'Make a quiz from pages 1–10' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(copy);
    await waitFor(() => expect(alert).toHaveFocus());
    expect(screen.getByText('notes.pdf')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Choose another file' })).toBeEnabled();
    expect(createGuestDraft).not.toHaveBeenCalled();
    expect(reportUploadRejectionMock).not.toHaveBeenCalled();
  });

  it('refuses a short PDF over 4 MB after reading its pages', async () => {
    renderPage();
    await choose(pdf('big.pdf', 4 * 1024 * 1024 + 1));
    expect(await screen.findByRole('alert')).toHaveTextContent('over the trial limit');
    expect(getPdfPageCount).toHaveBeenCalledOnce();
    expect(reportUploadRejectionMock).toHaveBeenCalledWith(
      expect.objectContaining({ reason: 'too_large', surface: 'try_pdf' }),
    );
  });

  it('refuses a file that is not a PDF', async () => {
    renderPage('vi');
    await choose(pdf('photo.png', 10, 'image/png'));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Chỉ nhận tệp PDF, Word hoặc PowerPoint.',
    );
    expect(reportUploadRejectionMock).toHaveBeenCalledWith(
      expect.objectContaining({ reason: 'wrong_type', surface: 'try_pdf' }),
    );
  });

  it('shows the sign-up card, not an error, when a guest cap is hit', async () => {
    createGuestDraft.mockRejectedValue(apiError(429, { reason: 'guest_draft_limit' }));
    renderPage();
    await choose(pdf());
    fireEvent.click(await screen.findByRole('button', { name: 'Create quiz' }));

    expect(await screen.findByRole('heading', { name: 'Sign up to create more' })).toBeVisible();
    expect(screen.getByText('Continue with Google')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create quiz' })).not.toBeInTheDocument();
  });

  it('keeps the file after an upload error and offers Try again', async () => {
    createGuestDraft.mockRejectedValueOnce(apiError(503));
    renderPage();
    await choose(pdf());
    fireEvent.click(await screen.findByRole('button', { name: 'Create quiz' }));

    expect(await screen.findByRole('alert')).toHaveTextContent("We couldn't upload your file.");
    expect(screen.getByText('notes.pdf')).toBeInTheDocument();
    createGuestDraft.mockResolvedValueOnce(processing);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('40% done • 3 questions')).toBeInTheDocument();
  });

  it('uploads with the entry, stores the token, polls and opens the player', async () => {
    createGuestDraft.mockResolvedValue(processing);
    fetchGuestDraftProgress.mockResolvedValue(ready);
    renderPage();
    const filename = `${'lecture-notes-'.repeat(14)}.pdf`;
    await choose(pdf(filename));
    expect(screen.getByText(filename)).toHaveClass('break-words');
    fireEvent.click(await screen.findByRole('button', { name: 'Create quiz' }));

    expect(await screen.findByText('40% done • 3 questions')).toBeInTheDocument();
    expect(screen.getByText(filename)).toHaveClass('break-words');
    expect(createGuestDraft).toHaveBeenCalledWith(
      expect.objectContaining({ entry: 'create', locale: 'en' }),
    );
    const token = createGuestDraft.mock.calls[0]?.[0].token as string;
    expect(localStorage.getItem(GUEST_DRAFTS_STORAGE_KEY)).toContain(token);

    await act(() => vi.advanceTimersByTimeAsync(2_000));
    expect(fetchGuestDraftProgress).toHaveBeenCalledWith(token);
    expect(await screen.findByText('Quiz ready • 8 questions')).toBeInTheDocument();
    expect(screen.getByText(filename)).toHaveClass('break-words');
    expect(screen.getByRole('button', { name: 'Play now' })).toHaveFocus();
    await act(() => vi.advanceTimersByTimeAsync(800));
    expect(push).toHaveBeenCalledWith('/try/pdf/play');
  });

  it.each([
    ['en', 'First 5 questions ready • more on the way', 'Play now'],
    ['vi', '5 câu đầu tiên đã sẵn sàng • còn nữa đang được tạo', 'Làm quiz ngay'],
  ] as const)(
    'hands a first batch to the player without a total or a bar (%s, RIN-1620)',
    async (locale, status, playNow) => {
      createGuestDraft.mockResolvedValue(processing);
      fetchGuestDraftProgress.mockResolvedValue({
        status: 'ready',
        percent: 100,
        questionCount: 5,
        title: 'Notes',
        complete: false,
      });
      renderPage(locale);
      await choose(pdf());
      fireEvent.click(await screen.findByRole('button', { name: /Create quiz|Tạo quiz/ }));
      await screen.findByTestId('guest-draft-progress-fill');

      await act(() => vi.advanceTimersByTimeAsync(2_000));
      expect(await screen.findByText(status)).toBeInTheDocument();
      expect(screen.queryByTestId('guest-draft-progress-fill')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: playNow })).toHaveFocus();
      await act(() => vi.advanceTimersByTimeAsync(800));
      expect(push).toHaveBeenCalledWith('/try/pdf/play');
    },
  );

  it('uploads with entry=seo when there is no ?entry= and the referrer is a search engine', async () => {
    createGuestDraft.mockResolvedValue(processing);
    vi.spyOn(document, 'referrer', 'get').mockReturnValue('https://www.google.com/');
    renderPage('en', {});
    await choose(pdf());
    fireEvent.click(await screen.findByRole('button', { name: 'Create quiz' }));

    expect(await screen.findByText('40% done • 3 questions')).toBeInTheDocument();
    expect(createGuestDraft).toHaveBeenCalledWith(expect.objectContaining({ entry: 'seo' }));
  });

  it('Cancel returns to the chosen file', async () => {
    createGuestDraft.mockResolvedValue(processing);
    renderPage();
    await choose(pdf());
    fireEvent.click(await screen.findByRole('button', { name: 'Create quiz' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));

    expect(screen.getByText('notes.pdf')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create quiz' })).toBeEnabled();
  });

  it('shows the retry card on a failed draft, and Try again re-sends the same file', async () => {
    createGuestDraft.mockResolvedValue(failed);
    renderPage('vi');
    const file = pdf();
    await choose(file);
    fireEvent.click(await screen.findByRole('button', { name: 'Tạo quiz' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Chưa tạo được quiz từ PDF này');
    createGuestDraft.mockResolvedValue(processing);
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    await waitFor(() => expect(createGuestDraft).toHaveBeenCalledTimes(2));
    expect(createGuestDraft.mock.calls[1]?.[0].file).toBe(file);
  });

  it('gives up after three failed status checks', async () => {
    createGuestDraft.mockResolvedValue(processing);
    fetchGuestDraftProgress.mockRejectedValue(new Error('offline'));
    renderPage();
    await choose(pdf());
    fireEvent.click(await screen.findByRole('button', { name: 'Create quiz' }));
    await screen.findByText('40% done • 3 questions');

    await act(() => vi.advanceTimersByTimeAsync(2_000));
    expect(await screen.findByText("We can't check progress. Retrying…")).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(2_000));
    await act(() => vi.advanceTimersByTimeAsync(2_000));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "We couldn't make a quiz from this PDF",
    );
  });
});
