'use client';

import { useLocale } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  classifyGuestDraftError,
  createGuestDraft,
  createGuestTextDraft,
} from '@/features/guest-draft/api/guest-draft-api';
import { useGuestDraftRun } from '@/features/guest-draft/hooks/useGuestDraftRun';
import {
  checkGuestPdf,
  guestOfficeFile,
  type GuestPdfCheck,
} from '@/features/guest-draft/lib/check-guest-pdf';
import {
  classifyGuestOfficeError,
  GuestOfficeRefusal,
} from '@/features/guest-draft/lib/guest-office-draft';
import {
  guestDraftEntryFromSearch,
  resolveGuestDraftEntry,
} from '@/features/guest-draft/lib/resolve-guest-entry';
import { reportUploadRejection } from '@/lib/upload-rejection-client';
import { pdfTrimRange, trimmedFits, trimmedTitleSuffix } from '@/lib/pdf-trim';
import {
  GUEST_DRAFT_MAX_PAGES,
  type GuestDraftOfficeSurface,
} from '@/shared/constants/guest-draft';
import { ROUTES } from '@/shared/constants/routes';
import type { UploadRejectionReason } from '@/shared/constants/upload-counters';

/** Browser-check refusals as counted reasons (RIN-1785). */
const GUEST_CHECK_REASON: Record<Exclude<GuestPdfCheck, 'ok'>, UploadRejectionReason> = {
  not_pdf: 'wrong_type',
  too_large: 'too_large',
  office_too_large: 'too_large',
  legacy_format: 'legacy_format',
};

type TrimOffer = Exclude<Awaited<ReturnType<typeof checkGuestPdf>>, GuestPdfCheck>;
type TrimStatus = 'trimming' | 'too_large' | 'trim_failed' | null;

/**
 * The guest upload flow (RIN-1448): browser checks, then the shared guest draft run
 * (upload, progress polling and the handoff to the guest player). The entry is the page's
 * known `?entry=`, else the referrer's, read at upload time (RIN-1645).
 *
 * A Word or PowerPoint file (RIN-1786) is never uploaded: on submit its text is read in the
 * browser and goes through the text draft route with its file type, under the same
 * "uploading" state. Such a draft is a text draft, so it opens in the text player.
 * `surface` is the page this runs on, for the refusal and office-draft counters.
 */
export function useGuestPdfDraft(surface: GuestDraftOfficeSurface = 'try_pdf') {
  const locale = useLocale() === 'en' ? 'en' : 'vi';
  const [office, setOffice] = useState(false);
  const [truncated, setTruncated] = useState(false);
  const [trimOffer, setTrimOffer] = useState<TrimOffer | null>(null);
  const [trimStart, setTrimStart] = useState<string | null>(null);
  const [trimStatus, setTrimStatus] = useState<TrimStatus>(null);
  const [trimmedFromPages, setTrimmedFromPages] = useState<number>();
  const selection = useRef<{ file: File; pendingRefusal: boolean } | null>(null);
  const startPage = trimStart === null ? 1 : Number(trimStart);
  const trimRange =
    trimOffer && Number.isInteger(startPage) && startPage >= 1 && startPage <= trimOffer.pages
      ? pdfTrimRange(trimOffer.pages, startPage, GUEST_DRAFT_MAX_PAGES)
      : null;
  const { state, dispatch, start, cancel, playNow } = useGuestDraftRun(
    office ? ROUTES.TRY_TEXT_PLAY : ROUTES.TRY_PDF_PLAY,
  );

  const reportAbandonment = useCallback(() => {
    const pending = selection.current;
    if (!pending?.pendingRefusal) return;
    pending.pendingRefusal = false;
    reportUploadRejection({ file: pending.file, reason: 'too_many_pages', surface });
  }, [surface]);

  useEffect(() => {
    window.addEventListener('pagehide', reportAbandonment);
    return () => {
      window.removeEventListener('pagehide', reportAbandonment);
      reportAbandonment();
      selection.current = null;
    };
  }, [reportAbandonment]);

  const dropSelection = () => {
    reportAbandonment();
    selection.current = null;
    setTrimOffer(null);
    setTrimStart(null);
    setTrimStatus(null);
    setTrimmedFromPages(undefined);
    setTruncated(false);
  };

  const choose = async (file: File | undefined) => {
    if (!file || trimStatus === 'trimming') return;
    dropSelection();
    const picked = { file, pendingRefusal: false };
    selection.current = picked;
    dispatch({ type: 'check_started', file });
    const result = await checkGuestPdf(file, surface !== 'try_slides');
    if (selection.current !== picked) return;
    if (typeof result !== 'string') {
      picked.pendingRefusal = true;
      setTrimOffer(result);
      dispatch({ type: 'check_finished', file, result: 'ok' });
      return;
    }
    if (result !== 'ok') {
      reportUploadRejection({ file, reason: GUEST_CHECK_REASON[result], surface });
    }
    dispatch({ type: 'check_finished', file, result });
  };

  const entry = () =>
    resolveGuestDraftEntry(
      guestDraftEntryFromSearch(window.location.search),
      document.referrer,
      surface === 'try_slides' ? 'try_slides' : undefined,
    );

  const submitOffice = (source: NonNullable<ReturnType<typeof guestOfficeFile>>, file: File) =>
    start(async (token, locale) => {
      // Loaded on first use: the parser stays out of the page's first bundle.
      const { extractOfficeText } = await import('@/lib/office-text');
      const extracted = await extractOfficeText(source.file);
      if (!extracted.ok) {
        reportUploadRejection({ file, reason: extracted.reason, surface });
        throw new GuestOfficeRefusal(extracted.reason);
      }
      setTruncated(extracted.truncated);
      return createGuestTextDraft({
        text: extracted.text,
        token,
        locale,
        entry: entry(),
        sourceFileType: extracted.fileType,
        surface,
      });
    }, classifyGuestOfficeError);

  const submitPdf = (file: File, originalPages?: number) =>
    start(
      (token, locale) =>
        createGuestDraft({
          file,
          token,
          locale,
          entry: entry(),
          ...(originalPages === undefined ? {} : { trimmedFromPages: originalPages }),
        }),
      classifyGuestDraftError,
    );

  const submit = async () => {
    const file = state.file;
    if (!file || trimStatus === 'trimming') return;
    if (trimOffer) {
      const picked = selection.current;
      if (!picked || !trimRange) return;
      setTrimStatus('trimming');
      let trimmed: File;
      try {
        trimmed = await trimOffer.trim(trimRange);
      } catch {
        if (selection.current === picked) setTrimStatus('trim_failed');
        return;
      }
      if (selection.current !== picked) return;
      if (!trimmedFits(trimmed)) {
        setTrimStatus('too_large');
        return;
      }
      const stem = file.name.replace(/\.pdf$/i, '');
      const name = `${stem}${trimmedTitleSuffix(trimRange, locale)}.pdf`;
      const named = new File([trimmed], name, { type: 'application/pdf' });
      selection.current = null;
      setOffice(false);
      setTrimOffer(null);
      setTrimStatus(null);
      setTrimmedFromPages(trimOffer.pages);
      dispatch({ type: 'check_started', file: named });
      dispatch({ type: 'check_finished', file: named, result: 'ok' });
      await submitPdf(named, trimOffer.pages);
      return;
    }
    const source = guestOfficeFile(file);
    setOffice(source !== null);
    setTruncated(false);
    if (source) {
      await submitOffice(source, file);
      return;
    }
    await submitPdf(file, trimmedFromPages);
  };

  return {
    state,
    office,
    truncated,
    trimPages: trimOffer?.pages,
    trimStart,
    trimRange,
    trimStatus,
    updateTrimStart: (value: string | null) => {
      if (trimStatus === 'trimming') return;
      setTrimStart(value);
      setTrimStatus(null);
    },
    choose,
    submit,
    remove: () => {
      if (trimStatus === 'trimming') return;
      dropSelection();
      dispatch({ type: 'removed' });
    },
    cancel,
    playNow,
  };
}
