'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef } from 'react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Spinner } from '@/components/ui/Spinner';
import { GUEST_SIGN_UP_LINK_CLASS } from '@/features/guest-draft/components/GuestDraftCapCard';
import type { useGuestPdfDraft } from '@/features/guest-draft/hooks/useGuestPdfDraft';
import { GUEST_DRAFT_LIMIT_COPY } from '@/features/guest-draft/lib/guest-limit-copy';
import { CreateQuizErrorAlert } from '@/features/quiz/components/create/CreateQuizErrorAlert';
import { Link } from '@/i18n/navigation';
import { ROUTES } from '@/shared/constants/routes';

type GuestTrimFlow = ReturnType<typeof useGuestPdfDraft>;
type TrimCardProps = {
  flow: Pick<GuestTrimFlow, 'trimPages' | 'trimRange' | 'trimStatus' | 'submit'> &
    Partial<Pick<GuestTrimFlow, 'trimStart' | 'updateTrimStart'>>;
  chooseAnother: () => void;
} & (
  | { signUpHref: string; plan?: never }
  | { signUpHref?: never; plan: { maxPages: number; maxBytes: number } }
);

export function GuestPdfTrimCard({ flow, chooseAnother, signUpHref, plan }: TrimCardProps) {
  const t = useTranslations('guestDraft.trim');
  const upload = useTranslations('guestDraft.upload');
  const alerts = useTranslations('guestDraft.alerts');
  const failed = useTranslations('guestDraft.failed');
  const create = useTranslations('create');
  const { trimPages: pages, trimStart, trimRange, trimStatus, submit, updateTrimStart } = flow;
  const rangeFieldId = useId();
  const summaryRef = useRef<HTMLParagraphElement>(null);
  const expanded = typeof trimStart === 'string';
  const trimming = trimStatus === 'trimming';
  const tooLarge = trimStatus === 'too_large';
  const signedInOffer = Boolean(plan && pages);

  useEffect(() => {
    if (signedInOffer) summaryRef.current?.focus();
  }, [signedInOffer]);

  if (!pages) return null;
  const limit = plan?.maxPages ?? GUEST_DRAFT_LIMIT_COPY.pages;
  const busyLabel = trimRange ? t('preparing', trimRange) : '';
  const submitLabel = trimRange
    ? t(trimRange.end >= 1_000 ? 'submitCompact' : 'submit', trimRange)
    : upload('submit');

  return (
    <>
      {tooLarge && (
        <CreateQuizErrorAlert
          message={
            plan
              ? create('pdfTooLarge', { size: plan.maxBytes / 1024 ** 2 })
              : alerts('tooLarge', GUEST_DRAFT_LIMIT_COPY)
          }
          focusOnShow
        />
      )}
      {trimStatus === 'trim_failed' && <CreateQuizErrorAlert message={t('error')} focusOnShow />}
      <Card variant="bordered" className="space-y-4 p-4 sm:p-5">
        <p
          ref={summaryRef}
          tabIndex={plan ? -1 : undefined}
          className="text-sm leading-relaxed text-neutral-700"
        >
          {expanded ? t('pageCount', { pages }) : t('firstPages', { pages, limit })}
        </p>
        {updateTrimStart && (
          <div className="flex flex-col items-start gap-2">
            <Button
              variant="secondary"
              className="min-h-11 hover:translate-y-0"
              aria-expanded={expanded}
              aria-controls={rangeFieldId}
              disabled={trimming}
              onClick={() => updateTrimStart(expanded ? null : '1')}
            >
              {t('choosePages')}
            </Button>
            <div
              id={rangeFieldId}
              hidden={!expanded}
              className="w-full [&_[role=alert]]:leading-normal [&_[role=alert]]:text-red-700"
            >
              {expanded && (
                <Input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={pages}
                  step={1}
                  value={trimStart}
                  label={t('startPage')}
                  hint={trimRange ? t('range', { ...trimRange, pages }) : ''}
                  error={trimRange ? '' : t('invalidStart', { pages })}
                  disabled={trimming}
                  onChange={(event) => updateTrimStart(event.currentTarget.value)}
                  className="max-w-32"
                />
              )}
            </div>
          </div>
        )}
        <div className="flex flex-col items-start gap-2">
          <Button
            disabled={trimming || !trimRange}
            onClick={() => void submit()}
            className="min-h-11 w-full px-4 hover:translate-y-0 sm:w-fit"
          >
            {trimming ? (
              <>
                <Spinner
                  size="sm"
                  label={busyLabel}
                  className="shrink-0 motion-reduce:animate-none"
                />
                <span aria-hidden="true">{busyLabel}</span>
              </>
            ) : (
              submitLabel
            )}
          </Button>
          <Link href={signUpHref ?? ROUTES.SUBSCRIPTION} className={GUEST_SIGN_UP_LINK_CLASS}>
            {plan ? create('viewPlans') : tooLarge ? alerts('tooLargeLink') : t('signUp')}
          </Link>
          <Button variant="link" className="min-h-11" disabled={trimming} onClick={chooseAnother}>
            {failed('chooseAnother')}
          </Button>
        </div>
      </Card>
    </>
  );
}
