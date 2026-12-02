import type { Locale } from '@/i18n/config';
import { GUEST_DRAFT_MAX_PAGES, GUEST_DRAFT_MAX_PDF_BYTES } from '@/shared/constants/guest-draft';

type PdfTrimRange = {
  start: number;
  end: number;
  count: number;
};

/**
 * Keep the parsed source available for trimming. Let read errors reach the
 * caller so it can fall back to server validation.
 */
export async function openPdfForTrim(file: File): Promise<{
  pageCount: number;
  trim: (range: Pick<PdfTrimRange, 'start' | 'count'>) => Promise<File>;
}> {
  const [{ PDFDocument }, buffer] = await Promise.all([import('pdf-lib'), file.arrayBuffer()]);
  const source = await PDFDocument.load(buffer);

  return {
    pageCount: source.getPageCount(),
    async trim({ start, count }) {
      const trimmed = await PDFDocument.create();
      const indices = Array.from({ length: count }, (_, index) => start - 1 + index);
      const pages = await trimmed.copyPages(source, indices);
      for (const page of pages) {
        trimmed.addPage(page);
      }

      const bytes = Uint8Array.from(await trimmed.save());
      return new File([bytes], file.name, { type: 'application/pdf' });
    },
  };
}

/** Select a 1-based range of up to `limit` pages from a non-empty PDF. */
export function pdfTrimRange(pageCount: number, start: number, limit: number): PdfTrimRange {
  const firstPage = Math.max(1, Math.min(start, pageCount));
  const end = Math.min(firstPage + limit - 1, pageCount);

  return { start: firstPage, end, count: end - firstPage + 1 };
}

export function trimmedTitleSuffix(
  { start, end }: Pick<PdfTrimRange, 'start' | 'end'>,
  locale: Locale,
): string {
  return ` (${locale === 'vi' ? 'tr.' : 'pp.'} ${start}–${end})`;
}

export function guestPdfTrimDecision({
  sizeBytes,
  pageCount,
}: {
  sizeBytes: number;
  pageCount: number;
}): 'ok' | 'trim' | 'too_large' {
  if (pageCount > GUEST_DRAFT_MAX_PAGES) return 'trim';
  return sizeBytes <= GUEST_DRAFT_MAX_PDF_BYTES ? 'ok' : 'too_large';
}

export function trimmedFits(file: File): boolean {
  return file.size <= GUEST_DRAFT_MAX_PDF_BYTES;
}
