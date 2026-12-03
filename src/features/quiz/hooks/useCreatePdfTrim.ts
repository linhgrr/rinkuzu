'use client';

import { useLocale } from 'next-intl';
import { useCallback, useRef, useState } from 'react';
import { usePdfPageLimitRefusal } from '@/hooks/usePdfPageLimitRefusal';
import { openPdfForTrim, pdfTrimRange, trimmedTitleSuffix } from '@/lib/pdf-trim';

type TrimOffer = {
  file: File;
  pages: number;
  status: 'trimming' | 'trim_failed' | 'too_large' | null;
};

export function useCreatePdfTrim(
  surface: 'create_pdf' | 'create_pdf_mobile',
  maxPages: number,
  maxBytes: number,
) {
  const locale = useLocale();
  const [offer, setOffer] = useState<TrimOffer | null>(null);
  const selection = useRef<{ file: File; pendingRefusal: boolean } | null>(null);
  const reportAbandonment = usePdfPageLimitRefusal(selection, surface);

  const discard = useCallback(() => {
    reportAbandonment();
    selection.current = null;
    setOffer(null);
  }, [reportAbandonment, selection]);

  const beginSelection = useCallback(
    (file: File) => {
      discard();
      const picked = { file, pendingRefusal: false };
      selection.current = picked;
      return {
        isCurrent: () => selection.current === picked,
        offerTrim: (pages: number) => {
          picked.pendingRefusal = true;
          setOffer({ file, pages, status: null });
        },
      };
    },
    [discard, selection],
  );

  const trimRange = offer ? pdfTrimRange(offer.pages, 1, maxPages) : null;
  const accept = async (submit: (trimmed: File) => Promise<void>) => {
    const picked = selection.current;
    if (!offer || !trimRange || !picked || offer.status === 'trimming') return;
    setOffer({ ...offer, status: 'trimming' });
    let trimmed: File;
    try {
      const source = await openPdfForTrim(offer.file);
      trimmed = await source.trim(trimRange);
    } catch {
      if (selection.current === picked) setOffer({ ...offer, status: 'trim_failed' });
      return;
    }
    if (selection.current !== picked) return;
    if (trimmed.size > maxBytes) {
      setOffer({ ...offer, status: 'too_large' });
      return;
    }
    picked.pendingRefusal = false;
    setOffer(null);
    const stem = trimmed.name.replace(/\.pdf$/i, '');
    const suffix = trimmedTitleSuffix(trimRange, locale === 'vi' ? 'vi' : 'en');
    await submit(new File([trimmed], `${stem}${suffix}.pdf`, { type: 'application/pdf' }));
  };

  return {
    beginSelection,
    discard,
    accept,
    trimPages: offer?.pages,
    trimStatus: offer?.status ?? null,
    trimRange,
  };
}
