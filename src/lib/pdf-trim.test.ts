import { PDFDocument } from 'pdf-lib';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { GUEST_DRAFT_MAX_PAGES, GUEST_DRAFT_MAX_PDF_BYTES } from '@/shared/constants/guest-draft';
import {
  guestPdfTrimDecision,
  openPdfForTrim,
  pdfTrimRange,
  trimmedFits,
  trimmedTitleSuffix,
} from './pdf-trim';

describe('openPdfForTrim', () => {
  let source: File;

  beforeAll(async () => {
    const document = await PDFDocument.create();
    for (let page = 1; page <= 25; page++) {
      document.addPage([500 + page, 700]);
    }
    source = new File([Uint8Array.from(await document.save())], 'lesson.pdf');
  });

  it('copies pages 1–10 in source order and preserves the filename', async () => {
    const opened = await openPdfForTrim(source);
    expect(opened.pageCount).toBe(25);

    const trimmed = await opened.trim({ start: 1, count: 10 });
    expect(trimmed).toBeInstanceOf(File);
    expect(trimmed.name).toBe('lesson.pdf');
    expect(trimmed.type).toBe('application/pdf');

    const document = await PDFDocument.load(await trimmed.arrayBuffer());
    expect(document.getPages().map((page) => page.getWidth())).toEqual([
      501, 502, 503, 504, 505, 506, 507, 508, 509, 510,
    ]);
  });

  it('copies exactly pages 21–25 when fewer than ten pages remain', async () => {
    const opened = await openPdfForTrim(source);
    const range = pdfTrimRange(opened.pageCount, 21, GUEST_DRAFT_MAX_PAGES);
    const trimmed = await opened.trim(range);

    const document = await PDFDocument.load(await trimmed.arrayBuffer());
    expect(document.getPages().map((page) => page.getWidth())).toEqual([521, 522, 523, 524, 525]);
  });

  it('reuses the source parse across multiple trims', async () => {
    const load = vi.spyOn(PDFDocument, 'load');
    try {
      const opened = await openPdfForTrim(source);
      await opened.trim({ start: 1, count: 10 });
      await opened.trim({ start: 21, count: 5 });
      expect(load).toHaveBeenCalledTimes(1);
    } finally {
      load.mockRestore();
    }
  });

  it('rejects a file pdf-lib cannot read', async () => {
    const broken = new File([new Uint8Array([91, 15, 204, 73])], 'broken.pdf', {
      type: 'application/pdf',
    });
    await expect(openPdfForTrim(broken)).rejects.toBeInstanceOf(Error);
  });
});

describe('pdfTrimRange', () => {
  it.each([
    { pages: 25, start: 1, limit: 10, expected: { start: 1, end: 10, count: 10 } },
    { pages: 25, start: 21, limit: 10, expected: { start: 21, end: 25, count: 5 } },
    { pages: 25, start: 0, limit: 10, expected: { start: 1, end: 10, count: 10 } },
    { pages: 25, start: 99, limit: 10, expected: { start: 25, end: 25, count: 1 } },
    { pages: 50, start: 4, limit: 30, expected: { start: 4, end: 33, count: 30 } },
  ])(
    'selects pages with $pages total, start $start, and limit $limit',
    ({ pages, start, limit, expected }) => {
      expect(pdfTrimRange(pages, start, limit)).toEqual(expected);
    },
  );
});

describe('guest PDF trim limits', () => {
  it.each([
    { pageCount: GUEST_DRAFT_MAX_PAGES, sizeBytes: GUEST_DRAFT_MAX_PDF_BYTES, expected: 'ok' },
    {
      pageCount: GUEST_DRAFT_MAX_PAGES,
      sizeBytes: GUEST_DRAFT_MAX_PDF_BYTES + 1,
      expected: 'too_large',
    },
    {
      pageCount: GUEST_DRAFT_MAX_PAGES + 1,
      sizeBytes: GUEST_DRAFT_MAX_PDF_BYTES,
      expected: 'trim',
    },
    {
      pageCount: GUEST_DRAFT_MAX_PAGES + 1,
      sizeBytes: GUEST_DRAFT_MAX_PDF_BYTES + 1,
      expected: 'trim',
    },
  ])(
    'returns $expected for $pageCount pages and $sizeBytes bytes',
    ({ sizeBytes, pageCount, expected }) => {
      expect(guestPdfTrimDecision({ sizeBytes, pageCount })).toBe(expected);
    },
  );

  it.each([
    { sizeBytes: GUEST_DRAFT_MAX_PDF_BYTES, expected: true },
    { sizeBytes: GUEST_DRAFT_MAX_PDF_BYTES + 1, expected: false },
  ])('reports whether a $sizeBytes-byte trimmed file fits', ({ sizeBytes, expected }) => {
    const file = new File([new Uint8Array(sizeBytes)], 'trimmed.pdf', {
      type: 'application/pdf',
    });
    expect(trimmedFits(file)).toBe(expected);
  });
});

describe('trimmedTitleSuffix', () => {
  it('uses the Vietnamese page abbreviation', () => {
    expect(trimmedTitleSuffix({ start: 1, end: 10 }, 'vi')).toBe(' (tr. 1–10)');
  });

  it('uses the English page abbreviation and formats the selected endpoints', () => {
    expect(trimmedTitleSuffix({ start: 21, end: 25 }, 'en')).toBe(' (pp. 21–25)');
  });
});
