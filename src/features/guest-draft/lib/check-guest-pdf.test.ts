import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getPdfPageCount } = vi.hoisted(() => ({ getPdfPageCount: vi.fn() }));
vi.mock('@/lib/pdf-trim', async (importActual) => ({
  ...(await importActual<typeof import('@/lib/pdf-trim')>()),
  openPdfForTrim: async (file: File) => ({ pageCount: await getPdfPageCount(file), trim: vi.fn() }),
}));

import { checkGuestPdf, GUEST_FILE_ACCEPT, guestOfficeFile } from './check-guest-pdf';

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const PPTX_MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
const MB = 1024 * 1024;

function file(name: string, type = '', bytes = 10) {
  return new File([new Uint8Array(bytes)], name, { type });
}

describe('checkGuestPdf (RIN-1448, RIN-1786)', () => {
  beforeEach(() => {
    getPdfPageCount.mockReset();
    getPdfPageCount.mockResolvedValue(5);
  });

  it('checks the byte limit for a readable PDF of at most 10 pages', async () => {
    getPdfPageCount.mockResolvedValue(10);
    expect(await checkGuestPdf(file('a.pdf', 'application/pdf'))).toBe('ok');
    expect(await checkGuestPdf(file('a.pdf', '', 4 * MB + 1))).toBe('too_large');
  });

  it.each([1024, 15 * MB])('offers trimming for a 60-page PDF of %i bytes', async (bytes) => {
    getPdfPageCount.mockResolvedValue(60);
    expect(await checkGuestPdf(file('a.pdf', '', bytes))).toMatchObject({
      kind: 'too_many_pages',
      pages: 60,
    });
  });

  it('lets the server decide on an unreadable PDF even above the byte limit', async () => {
    getPdfPageCount.mockRejectedValue(new Error('encrypted'));
    expect(await checkGuestPdf(file('a.pdf', '', 4 * MB + 1))).toBe('ok');
  });

  it.each([
    { allowTrim: true, bytes: 1024, expected: 'ok' },
    { allowTrim: false, bytes: 1024, expected: 'ok' },
    { allowTrim: true, bytes: 4 * MB + 1, expected: 'too_large' },
  ])(
    'finishes a stalled PDF check with $expected ($bytes bytes, trim=$allowTrim)',
    async ({ allowTrim, bytes, expected }) => {
      vi.useFakeTimers();
      try {
        getPdfPageCount.mockImplementation(() => new Promise(() => {}));
        const finished = vi.fn();
        void checkGuestPdf(file('lecture.pdf', 'application/pdf', bytes), allowTrim).then(finished);

        await vi.advanceTimersByTimeAsync(8_000);

        expect(finished).toHaveBeenCalledExactlyOnceWith(expected);
      } finally {
        vi.useRealTimers();
      }
    },
  );

  it.each([
    ['notes.docx', ''],
    ['deck.pptx', ''],
    ['Lecture', DOCX_MIME],
    ['Deck', PPTX_MIME],
  ])('accepts %s (%s) up to 20 MB without reading pages', async (name, type) => {
    expect(await checkGuestPdf(file(name, type, 20 * MB))).toBe('ok');
    expect(getPdfPageCount).not.toHaveBeenCalled();
  });

  it('refuses an office file over 20 MB with its own result', async () => {
    expect(await checkGuestPdf(file('big.docx', DOCX_MIME, 20 * MB + 1))).toBe('office_too_large');
  });

  it.each([
    ['old.doc', ''],
    ['old.PPT', ''],
    ['x', 'application/msword'],
    ['x', 'application/vnd.ms-powerpoint'],
  ])('sends %s (%s) to the legacy-format message', async (name, type) => {
    expect(await checkGuestPdf(file(name, type))).toBe('legacy_format');
  });

  it('refuses anything else as not a PDF', async () => {
    expect(await checkGuestPdf(file('photo.png', 'image/png'))).toBe('not_pdf');
    expect(await checkGuestPdf(file('noextension'))).toBe('not_pdf');
  });
});

describe('guestOfficeFile', () => {
  it('keeps a file whose name already ends in its type', () => {
    const docx = file('notes.DOCX');
    expect(guestOfficeFile(docx)).toEqual({ file: docx, type: 'docx' });
  });

  it('renames a file known only by its MIME type', () => {
    const result = guestOfficeFile(file('Deck', PPTX_MIME));
    expect(result?.type).toBe('pptx');
    expect(result?.file.name).toBe('Deck.pptx');
  });

  it('is null for a PDF, a legacy file or an unknown one', () => {
    expect(guestOfficeFile(file('a.pdf', 'application/pdf'))).toBeNull();
    expect(guestOfficeFile(file('a.doc'))).toBeNull();
    expect(guestOfficeFile(file('a.png', 'image/png'))).toBeNull();
  });
});

describe('GUEST_FILE_ACCEPT', () => {
  it('lists the PDF, Word and PowerPoint types and extensions, and the legacy ones', () => {
    expect(GUEST_FILE_ACCEPT.split(',')).toEqual(
      expect.arrayContaining(['.pdf', '.docx', '.pptx', '.doc', '.ppt', DOCX_MIME, PPTX_MIME]),
    );
  });
});
