'use client';

import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { GUEST_SIGN_UP_LINK_CLASS } from '@/features/guest-draft/components/GuestDraftCapCard';
import type { useGuestPdfDraft } from '@/features/guest-draft/hooks/useGuestPdfDraft';
import { GUEST_DRAFT_LIMIT_COPY } from '@/features/guest-draft/lib/guest-limit-copy';
import { CreateQuizErrorAlert } from '@/features/quiz/components/create/CreateQuizErrorAlert';
import { Link } from '@/i18n/navigation';

export function GuestPdfTrimCard({
  flow,
  chooseAnother,
  signUpHref,
}: {
  flow: ReturnType<typeof useGuestPdfDraft>;
  chooseAnother: () => void;
  signUpHref: string;
}) {
  const t = useTranslations('guestDraft.trim');
  const alerts = useTranslations('guestDraft.alerts');
  const failed = useTranslations('guestDraft.failed');
  const { trimPages: pages, trimStatus, submit } = flow;
  const trimming = trimStatus === 'trimming';
  const tooLarge = trimStatus === 'too_large';

  if (!pages) return null;
  const limit = GUEST_DRAFT_LIMIT_COPY.pages;
  const values = { start: 1, end: limit };
  const busyLabel = t('preparing', values);

  return (
    <>
      {tooLarge && (
        <CreateQuizErrorAlert message={alerts('tooLarge', GUEST_DRAFT_LIMIT_COPY)} focusOnShow />
      )}
      {trimStatus === 'trim_failed' && <CreateQuizErrorAlert message={t('error')} focusOnShow />}
      <Card variant="bordered" className="space-y-4 p-4 sm:p-5">
        <p className="text-sm leading-relaxed text-neutral-700">
          {t('firstPages', { pages, limit })}
        </p>
        <div className="flex flex-col items-start gap-2">
          <Button
            disabled={trimming}
            onClick={() => void submit()}
            className="min-h-11 w-full whitespace-nowrap px-4 hover:translate-y-0 sm:w-fit"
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
              t('submit', values)
            )}
          </Button>
          <Link href={signUpHref} className={GUEST_SIGN_UP_LINK_CLASS}>
            {tooLarge ? alerts('tooLargeLink') : t('signUp')}
          </Link>
          <Button variant="link" className="min-h-11" disabled={trimming} onClick={chooseAnother}>
            {failed('chooseAnother')}
          </Button>
        </div>
      </Card>
    </>
  );
}
