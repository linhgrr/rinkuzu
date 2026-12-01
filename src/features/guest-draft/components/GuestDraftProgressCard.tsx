'use client';

import { useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import {
  HiOutlineCamera,
  HiOutlineCheckCircle,
  HiOutlineDocumentText,
  HiOutlineExclamationCircle,
} from 'react-icons/hi';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import type { GuestDraftProgress } from '@/features/guest-draft/types/guest-draft-view-model';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import type { GuestDraftSource } from '@/shared/constants/guest-draft';
import { ROUTES } from '@/shared/constants/routes';
import { DRAFT_FAILED_ENTRY } from '@/shared/constants/starter-quiz';

interface GuestDraftProgressCardProps {
  phase: 'uploading' | 'processing' | 'ready';
  /** File name, or "Your text · 1,234 characters": never the pasted content (RIN-1539). */
  label: string;
  /** Second line under the label, e.g. the file size. */
  meta?: string | undefined;
  /** `text` says "Sending…" instead of "Uploading…"; `image` "Reading the text in your photos…". */
  source?: GuestDraftSource;
  progress: GuestDraftProgress | null;
  pollErrors: number;
  onCancel: () => void;
  onPlayNow: () => void;
}

function statusLine(
  t: ReturnType<typeof useTranslations<'guestDraft.progress'>>,
  props: GuestDraftProgressCardProps,
): string {
  const count = props.progress?.questionCount ?? 0;
  if (props.phase === 'ready') {
    // A first batch never states a total: more are on the way (RIN-1620, spec state 1).
    return props.progress?.complete === false
      ? t('readyFirstBatch', { count })
      : t('ready', { count });
  }
  if (props.phase === 'uploading') {
    // A photo draft is read (OCR) in the same request, so "Uploading…" would be wrong (RIN-1793).
    if (props.source === 'image') return t('reading');
    return props.source === 'text' ? t('sending') : t('uploading');
  }
  if (props.pollErrors > 0) return t('pollError');
  return t('processing', { percent: props.progress?.percent ?? 0, count });
}

/**
 * Upload and processing progress of a guest draft, then "Quiz ready" (RIN-1448 AC4), or
 * "First 5 questions ready" when the player opens on the first batch (RIN-1620).
 */
export function GuestDraftProgressCard(props: GuestDraftProgressCardProps) {
  const { phase, label, meta, progress, source, onCancel, onPlayNow } = props;
  const t = useTranslations('guestDraft.progress');
  const playRef = useRef<HTMLButtonElement>(null);
  const ready = phase === 'ready';
  const percent = ready ? 100 : (progress?.percent ?? 0);
  // A full bar reads "all done"; a first-batch hand-off shows for under a second without one.
  const showBar = !(ready && progress?.complete === false);

  useEffect(() => {
    if (ready) playRef.current?.focus();
  }, [ready]);

  return (
    <Card variant="bordered" className="space-y-4 p-5 sm:p-6">
      <div className="flex min-w-0 items-center gap-x-3">
        {ready ? (
          <HiOutlineCheckCircle
            className="size-10 flex-shrink-0 text-green-500"
            aria-hidden="true"
          />
        ) : (
          <div className="flex-shrink-0 rounded-xl bg-red-100 p-2">
            {source === 'image' ? (
              <HiOutlineCamera className="size-6 text-red-600" aria-hidden="true" />
            ) : (
              <HiOutlineDocumentText className="size-6 text-red-600" aria-hidden="true" />
            )}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-neutral-900" title={label}>
            {label}
          </p>
          {meta ? <p className="text-xs text-neutral-500">{meta}</p> : null}
        </div>
      </div>
      {showBar ? (
        <div className="h-2 overflow-hidden rounded-full bg-neutral-100">
          <div
            data-testid="guest-draft-progress-fill"
            className={cn(
              'h-full rounded-full bg-brand-trust transition-[width] duration-500',
              phase === 'uploading' && 'w-2/5 motion-safe:animate-pulse',
            )}
            style={phase === 'uploading' ? undefined : { width: `${percent}%` }}
          />
        </div>
      ) : null}
      <p role="status" aria-live="polite" className="text-sm text-neutral-600">
        {statusLine(t, props)}
      </p>
      {ready ? (
        <Button
          ref={playRef}
          size="lg"
          onClick={onPlayNow}
          className="h-14 w-full sm:w-auto sm:min-w-64"
        >
          {t('playNow')}
        </Button>
      ) : (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-neutral-500">
            {phase === 'uploading' && source === 'image' ? t('readingHint') : t('hint')}
          </p>
          <Button
            variant="ghost"
            onClick={onCancel}
            className="min-h-11 self-start text-red-600 hover:bg-red-50 hover:text-red-700 sm:self-auto"
          >
            {t('cancel')}
          </Button>
        </div>
      )}
    </Card>
  );
}

interface GuestDraftFailedCardProps {
  onRetry: () => void;
  /** "Choose another file", or "Edit text" for a pasted text. */
  onChooseAnother: () => void;
  source?: GuestDraftSource;
  /** A Word or PowerPoint file: its own copy, "choose another file" (RIN-1786). */
  office?: boolean;
  failureReason?: GuestDraftProgress['failureReason'];
}

export function GuestDraftReadyQuizLink({ primary = false }: { primary?: boolean }) {
  const t = useTranslations('guestDraft.recovery');
  return (
    <Link
      href={`${ROUTES.TRY}?entry=${DRAFT_FAILED_ENTRY}`}
      prefetch={false}
      className={cn(
        'btn w-full sm:w-auto',
        primary ? 'btn-primary hover:transform-none' : 'btn-secondary',
      )}
    >
      {t('playReadyQuiz')}
    </Link>
  );
}

/** Recover from a failed extraction by trying again, changing material, or opening a ready quiz. */
export function GuestDraftFailedCard({
  onRetry,
  onChooseAnother,
  source = 'pdf',
  office = false,
  failureReason,
}: GuestDraftFailedCardProps) {
  const paused = failureReason === 'ocr_failed' || failureReason === 'provider_unavailable';
  const t = useTranslations(
    office
      ? 'guestDraft.failedOffice'
      : source === 'text'
        ? 'guestDraft.failedText'
        : source === 'image'
          ? 'guestDraft.failedPhoto'
          : 'guestDraft.failed',
  );
  const recovery = useTranslations('guestDraft.recovery');
  return (
    <Card variant="bordered" role="alert" className="space-y-4 border-red-200 bg-red-50 p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3 text-red-700">
        <div className="min-w-0">
          <h2 className="font-semibold">{t('title')}</h2>
          <p className="mt-2 text-sm leading-normal">
            {paused ? recovery('pausedBody') : t('body')}
          </p>
        </div>
        <HiOutlineExclamationCircle className="size-6 shrink-0" aria-hidden="true" />
      </div>
      <div className="flex flex-col items-start gap-2">
        {paused && <GuestDraftReadyQuizLink primary />}
        <div className="flex w-full flex-col gap-2 sm:flex-row">
          <Button
            variant={paused ? 'secondary' : 'primary'}
            onClick={onRetry}
            className="w-full hover:transform-none sm:w-auto [&>span]:contents"
          >
            {t('retry')}
          </Button>
          <Button
            variant="ghost"
            onClick={onChooseAnother}
            className="w-full sm:w-auto [&>span]:contents"
          >
            {t('chooseAnother')}
          </Button>
        </div>
        {!paused && <GuestDraftReadyQuizLink />}
      </div>
    </Card>
  );
}
