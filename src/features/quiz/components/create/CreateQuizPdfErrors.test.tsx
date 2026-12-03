/** @vitest-environment jsdom */

import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PDFDocument } from 'pdf-lib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toast } from 'sonner';
import { SWRConfig } from 'swr';
import type { QuizDraft } from '@/features/quiz/types/quiz-draft';
import { getPdfPageCount, uploadPdfViaPresignedUrl } from '@/lib/pdf';
import { createQuizDraft } from '@/lib/quiz/draftApi';
import { reportDropzoneRejection, reportUploadRejection } from '@/lib/upload-rejection-client';
import { CreateQuizPage } from './CreateQuizPage';
import { MobileCreateQuizPage } from './MobileCreateQuizPage';
import { QUIZ_DRAFTS_HUB_KEY } from './quiz-drafts-hub-key';

// RIN-991: a .txt pick showed the "corrupted PDF" copy, and a failed submit
// put its error above a long form, ~1000px away from the button at 375px.
// The alert focuses itself in a passive effect, which can run after
// findByRole has already seen it in the DOM, so focus is awaited (RIN-1101).

const translate = (key: string, values?: { end?: number }) =>
  key === 'submit' && values?.end ? `${key} 1–${values.end}` : key;
vi.mock('next-intl', () => ({
  useLocale: () => 'en',
  useTranslations: () => translate,
}));

vi.mock('next-auth/react', () => ({
  useSession: () => ({ data: null, status: 'unauthenticated' }),
}));

vi.mock('@/i18n/navigation', () => ({
  Link: ({
    children,
    href,
    className,
  }: {
    children: React.ReactNode;
    href: string;
    className?: string;
  }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock('@/hooks/useMediaQuery', () => ({ matchesMedia: () => false }));
vi.mock('@/hooks/useCreateResponsiveRedirect', () => ({
  useCreateResponsiveRedirect: () => false,
}));
vi.mock('@/hooks/usePdfUploadPolicy', () => ({
  usePdfUploadPolicy: () => ({ maxPages: 30, maxBytes: 100 * 1024 * 1024, isLoading: false }),
}));
vi.mock('@/lib/api/use-api-error', () => ({
  useApiErrorMessage: () => (_error: unknown, fallback?: string) => fallback ?? '',
}));
vi.mock('@/store/useDraftStore', () => ({ useDraftStore: () => ({ addDraft: vi.fn() }) }));
vi.mock('@/store/usePendingQuizUploadStore', () => ({
  usePendingQuizUploadStore: (select: (state: { consumeFile: () => null }) => unknown) =>
    select({ consumeFile: () => null }),
}));
vi.mock('@/lib/pdf', () => ({
  getPdfPageCount: vi.fn(async () => 5),
  uploadPdfViaPresignedUrl: vi.fn(),
  deletePendingPdfUpload: vi.fn(async () => undefined),
  shouldCleanupPendingPdfUpload: () => false,
}));
// RIN-1785: every refusal is counted with the surface it happened on.
vi.mock('@/lib/upload-rejection-client', () => ({
  reportUploadRejection: vi.fn(),
  reportDropzoneRejection: vi.fn(),
}));
vi.mock('@/lib/quiz/draftApi', () => ({ createQuizDraft: vi.fn() }));
vi.mock('swr', async (importOriginal) => ({
  ...(await importOriginal<typeof import('swr')>()),
  default: () => ({ data: undefined, error: null, isLoading: false }),
}));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock('@/features/quiz/components/PDFViewer', () => ({ default: () => null }));
vi.mock('@/features/folders/components/FolderSelector', () => ({
  FolderSelector: () => null,
}));
vi.mock('@/features/quiz/components/QuizMetaForm', () => ({
  default: ({
    title,
    onTitleChange,
    notice,
  }: {
    title: string;
    onTitleChange: (v: string) => void;
    notice?: React.ReactNode;
  }) => (
    <>
      <input aria-label="quizTitle" value={title} onChange={(e) => onTitleChange(e.target.value)} />
      {notice}
    </>
  ),
}));
// The notice's own copy and Terms link are covered with real messages in
// PublicQuizNotice.test.tsx; here only its variant and placement matter.
vi.mock('@/features/quiz/components/PublicQuizNotice', () => ({
  PublicQuizNotice: ({
    variant,
    showPremiumPointer,
  }: {
    variant: string;
    showPremiumPointer?: boolean;
  }) => (
    <p data-testid="public-quiz-notice" data-variant={variant}>
      {showPremiumPointer ? 'notice+pointer' : 'notice'}
    </p>
  ),
}));

const scrollIntoView = vi.fn();

beforeEach(() => {
  Element.prototype.scrollIntoView = scrollIntoView;
});

afterEach(() => {
  vi.clearAllMocks();
});

function pick(container: HTMLElement, file: File) {
  const input = container.querySelector('input[type="file"]');
  if (!input) throw new Error('file input missing');
  fireEvent.change(input, { target: { files: [file] } });
}

const textFile = () => new File(['notes'], 'notes.txt', { type: 'text/plain' });
const pdfFile = () => new File(['%PDF-1.4'], 'chapter-1.pdf', { type: 'application/pdf' });
const serviceDown = () =>
  Object.assign(new Error('Adaptive service request timed out'), { status: 502 });

describe('CreateQuizPage (desktop) file and submit errors', () => {
  it('counts a refused file on the create_pdf surface (RIN-1785)', async () => {
    const { container } = render(<CreateQuizPage />);

    pick(container, textFile());

    await screen.findByRole('alert');
    const counted = [
      ...vi.mocked(reportUploadRejection).mock.calls.map(([arg]) => arg.surface),
      ...vi.mocked(reportDropzoneRejection).mock.calls.map(([, surface]) => surface),
    ];
    expect(counted).toEqual(['create_pdf']);
  });

  it('shows the wrong-type message for a non-PDF file', async () => {
    const { container } = render(<CreateQuizPage />);

    pick(container, textFile());

    expect(await screen.findByRole('alert')).toHaveTextContent('pdfWrongType');
    expect(screen.queryByText('pdfUnreadable')).not.toBeInTheDocument();
  });

  it('puts a failed submit next to the submit button and focuses it', async () => {
    vi.mocked(uploadPdfViaPresignedUrl).mockRejectedValueOnce(serviceDown());
    const { container } = render(<CreateQuizPage />);
    pick(container, pdfFile());
    const submit = await screen.findByRole('button', { name: /createQuizBackground/ });
    await waitFor(() => expect(submit).toBeEnabled());

    fireEvent.click(submit);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('serviceTemporarilyUnavailable');
    expect(alert.nextElementSibling).toContainElement(submit);
    await waitFor(() => expect(alert).toHaveFocus());
    expect(scrollIntoView).toHaveBeenCalled();
  });

  // RIN-1732: the file error sat above the card, off-screen once the form was filled.
  it('shows a file error inside the card above the dropzone and focuses it', async () => {
    const { container } = render(<CreateQuizPage />);

    pick(container, textFile());

    const alert = await screen.findByRole('alert');
    const dropzone = screen.getByLabelText('pdfDocument');
    expect(alert.closest('form')).not.toBeNull();
    expect(alert.nextElementSibling).toContainElement(dropzone);
    await waitFor(() => expect(alert).toHaveFocus());
  });

  it('keeps submit enabled and says what is missing when the form is incomplete', async () => {
    render(<CreateQuizPage />);
    const submit = screen.getByRole('button', { name: /createQuizBackground/ });
    expect(submit).toBeEnabled();

    fireEvent.click(submit);
    expect(await screen.findByRole('alert')).toHaveTextContent('titleRequired');

    fireEvent.change(screen.getByLabelText('quizTitle'), { target: { value: 'Chapter 1' } });
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());

    fireEvent.click(submit);
    expect(await screen.findByRole('alert')).toHaveTextContent('uploadOnePDF');
    expect(uploadPdfViaPresignedUrl).not.toHaveBeenCalled();
  });

  it('replaces a stale submit message with the file error: one alert only', async () => {
    const { container } = render(<CreateQuizPage />);
    fireEvent.change(screen.getByLabelText('quizTitle'), { target: { value: 'Chapter 1' } });
    fireEvent.click(screen.getByRole('button', { name: /createQuizBackground/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('uploadOnePDF');

    pick(container, textFile());

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('pdfWrongType'));
    expect(screen.getAllByRole('alert')).toHaveLength(1);
  });

  it('replaces a stale file error with the submit message: one alert only', async () => {
    const { container } = render(<CreateQuizPage />);
    fireEvent.change(screen.getByLabelText('quizTitle'), { target: { value: 'Chapter 1' } });
    pick(container, textFile());
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('pdfWrongType'));

    fireEvent.click(screen.getByRole('button', { name: /createQuizBackground/ }));

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('uploadOnePDF'));
    expect(screen.getAllByRole('alert')).toHaveLength(1);
  });

  it('cancels with one link to the create hub, no button nested in an anchor', () => {
    const { container } = render(<CreateQuizPage />);

    const cancel = screen.getByRole('link', { name: /cancel/ });
    expect(cancel).toHaveAttribute('href', '/create');
    expect(container.querySelectorAll('a button')).toHaveLength(0);
  });

  it('has a 44px preview toggle', async () => {
    const { container } = render(<CreateQuizPage />);
    pick(container, pdfFile());

    const toggle = await screen.findByRole('button', { name: /showPDFPreview/ });
    expect(toggle).toHaveClass('min-h-11');
  });

  it('has one page heading', () => {
    render(<CreateQuizPage />);

    const headings = screen.getAllByRole('heading', { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent('uploadPDFDocument');
  });
});

describe('MobileCreateQuizPage file and submit errors', () => {
  it('counts a refused file on the create_pdf_mobile surface (RIN-1785)', async () => {
    const { container } = render(<MobileCreateQuizPage />);

    pick(container, textFile());

    await screen.findByRole('alert');
    const counted = [
      ...vi.mocked(reportUploadRejection).mock.calls.map(([arg]) => arg.surface),
      ...vi.mocked(reportDropzoneRejection).mock.calls.map(([, surface]) => surface),
    ];
    expect(counted).toEqual(['create_pdf_mobile']);
  });

  // RIN-1082: file-level errors were toasts on mobile and vanished after a
  // few seconds, while desktop kept them in a persistent alert.
  it('keeps the wrong-type message under the dropzone until the file changes', async () => {
    const { container } = render(<MobileCreateQuizPage />);

    pick(container, textFile());

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('pdfWrongType');
    expect(container.querySelector('input[type="file"]')?.parentElement?.nextElementSibling).toBe(
      alert,
    );
    expect(toast.error).not.toHaveBeenCalled();

    pick(container, pdfFile());

    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });

  it('shows unreadable PDFs in the alert, not a toast', async () => {
    const { container } = render(<MobileCreateQuizPage />);

    vi.mocked(getPdfPageCount).mockRejectedValueOnce(new Error('bad pdf'));
    pick(container, pdfFile());
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('pdfUnreadable'));
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('shows a failed submit right above the button and focuses it', async () => {
    vi.mocked(uploadPdfViaPresignedUrl).mockRejectedValueOnce(serviceDown());
    const { container } = render(<MobileCreateQuizPage />);
    pick(container, pdfFile());
    const submit = await screen.findByRole('button', { name: /createQuiz/ });

    fireEvent.click(submit);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('serviceTemporarilyUnavailable');
    expect(alert.nextElementSibling).toBe(submit);
    await waitFor(() => expect(alert).toHaveFocus());
    expect(scrollIntoView).toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('has the same single page heading as desktop, with the same classes', () => {
    const { unmount } = render(<CreateQuizPage />);
    const desktopClass = screen.getByRole('heading', { level: 1 }).className;
    unmount();
    render(<MobileCreateQuizPage />);

    const headings = screen.getAllByRole('heading', { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent('uploadPDFDocument');
    // RIN-1082: the app h1 style (profile, checkout, quiz player).
    expect(headings[0]).toHaveClass('text-2xl', 'font-semibold', 'text-ink');
    expect(headings[0]?.className).toBe(desktopClass);
  });
});

describe.each([
  ['desktop', CreateQuizPage, 'create_pdf'],
  ['mobile', MobileCreateQuizPage, 'create_pdf_mobile'],
] as const)('over-limit PDF on %s', (_name, Page, surface) => {
  it('uploads the first 30 pages as an ordinary PDF draft without reporting a refusal', async () => {
    const source = await PDFDocument.create();
    for (let page = 0; page < 31; page++) source.addPage([200 + page, 200]);
    const bytes = Uint8Array.from(await source.save());
    const file = new File([bytes], 'lecture.pdf', { type: 'application/pdf' });
    Object.defineProperty(file, 'arrayBuffer', { value: async () => bytes.buffer });
    vi.mocked(getPdfPageCount).mockResolvedValueOnce(31);
    vi.mocked(uploadPdfViaPresignedUrl).mockResolvedValueOnce({ s3Key: 'fixture.pdf' });
    const draft = { id: 'draft-1', title: 'lecture (pp. 1–30)', status: 'processing' } as QuizDraft;
    vi.mocked(createQuizDraft).mockResolvedValueOnce(draft);
    const cache = new Map([[QUIZ_DRAFTS_HUB_KEY, { data: [] as QuizDraft[] }]]);
    const { container, unmount } = render(
      <SWRConfig value={{ provider: () => cache }}>
        <Page />
      </SWRConfig>,
    );
    pick(container, file);

    const trim = await screen.findByRole('button', { name: 'submit 1–30' });
    expect(screen.getByRole('link', { name: 'viewPlans' })).toHaveAttribute(
      'href',
      '/subscription',
    );
    expect(reportUploadRejection).not.toHaveBeenCalled();
    expect(uploadPdfViaPresignedUrl).not.toHaveBeenCalled();
    fireEvent.click(trim);

    await waitFor(() => expect(createQuizDraft).toHaveBeenCalledOnce());
    const uploaded = vi.mocked(uploadPdfViaPresignedUrl).mock.calls[0]?.[0];
    expect(uploaded?.name).toBe('lecture (pp. 1–30).pdf');
    if (!uploaded) throw new Error('expected a PDF upload');
    const uploadedBytes = await new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = reject;
      reader.readAsArrayBuffer(uploaded);
    });
    const trimmed = await PDFDocument.load(uploadedBytes);
    expect(trimmed.getPageCount()).toBe(30);
    expect(trimmed.getPages().at(-1)?.getWidth()).toBe(229);
    expect(createQuizDraft).toHaveBeenCalledWith(
      expect.objectContaining({ s3Key: 'fixture.pdf', title: 'lecture (pp. 1–30)' }),
    );
    await waitFor(() => expect(cache.get(QUIZ_DRAFTS_HUB_KEY)?.data).toEqual([draft]));
    unmount();
    expect(reportUploadRejection).not.toHaveBeenCalled();
  });

  it('counts a page-limit refusal once when the learner chooses another file', async () => {
    vi.mocked(getPdfPageCount).mockResolvedValueOnce(31);
    const { container, unmount } = render(<Page />);
    const file = pdfFile();
    pick(container, file);

    const chooseAnother = await screen.findByRole('button', { name: 'chooseAnother' });
    expect(reportUploadRejection).not.toHaveBeenCalled();
    fireEvent.click(chooseAnother);
    expect(screen.queryByRole('button', { name: 'submit 1–30' })).not.toBeInTheDocument();
    unmount();
    expect(reportUploadRejection).toHaveBeenCalledExactlyOnceWith({
      file,
      reason: 'too_many_pages',
      surface,
    });
    expect(uploadPdfViaPresignedUrl).not.toHaveBeenCalled();
  });
});

// RIN-1339 (spec RIN-1336 Part 1): the learner reads that the quiz goes public
// before the submit button, on both PDF create screens, with no new control.
describe('public-quiz notice on the PDF create screens', () => {
  function expectBefore(first: HTMLElement, second: HTMLElement) {
    expect(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  }

  it('desktop: full notice with the Premium pointer, above submit, no new input', async () => {
    const { container } = render(<CreateQuizPage />);
    const inputsBefore = container.querySelectorAll('input').length;

    const notice = screen.getByTestId('public-quiz-notice');
    expect(notice).toHaveAttribute('data-variant', 'full');
    expect(notice).toHaveTextContent('notice+pointer');
    expectBefore(notice, screen.getByRole('button', { name: /createQuizBackground/ }));
    expect(container.querySelectorAll('input')).toHaveLength(inputsBefore);
  });

  it('mobile: full notice without a Premium pointer (no Premium checkbox there), above submit', async () => {
    const { container } = render(<MobileCreateQuizPage />);
    pick(container, pdfFile());
    const submit = await screen.findByRole('button', { name: /createQuiz/ });

    const notice = screen.getByTestId('public-quiz-notice');
    expect(notice).toHaveAttribute('data-variant', 'full');
    expect(notice).toHaveTextContent(/^notice$/);
    expectBefore(notice, submit);
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });
});
