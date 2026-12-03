'use client';

import { useLocale, useTranslations } from 'next-intl';
import { IntentPrefetchLink } from '@/components/navigation/IntentPrefetchLink';
import { Skeleton } from '@/components/ui/Skeleton';
import {
  ShareResultButton,
  type QuizShareTarget,
} from '@/features/quiz/components/result/ShareResultButton';
import { ReviewReminderPrompt } from '@/features/quiz/components/result/ReviewReminderPrompt';
import {
  fetchReviewReminderStatus,
  optInReviewReminder,
  snoozeReviewReminderPrompt,
} from '@/features/quiz/api/review-reminder-api';
import { captureAnalyticsEvent } from '@/lib/analytics/client';
import { routePathSegment } from '@/lib/routing/routeParams';
import { cn } from '@/lib/utils';
import { QUICK_ROUND_SIZE } from '@/shared/constants/quick-round';

/** Analytics campaign for the week-1 return loop (RIN-911); events carry nothing else but `missed_count`. */
const REVIEW_CAMPAIGN = 'w1-review';

const LEADING_LINK = 'btn w-full h-12 px-8 text-base';
const PRIMARY_LINK = `${LEADING_LINK} btn-primary`;
const SECONDARY_LINK = 'btn btn-secondary w-full min-h-11 text-center';

export type ResultViewer = 'signed_in' | 'guest' | 'pending';

interface ResultActionsProps {
  attemptId: string;
  slug: string;
  missedCount: number;
  nextQuiz: { slug: string; title: string; quick?: boolean } | null;
  viewer: ResultViewer;
  contentLocked: boolean;
  hasGuestSaveCard?: boolean;
  /** Result of a quick round (RIN-933): "Another 10" and "Full quiz" replace the redo link. */
  quickRound?: boolean;
  /** Public, non-Premium quiz only (RIN-1179): renders "Send to a classmate" as the last row. */
  share?: QuizShareTarget | null;
}

type PrimaryAction = 'retry' | 'another' | 'quickAnother' | 'home';

function choosePrimary(
  canPersonalize: boolean,
  missedCount: number,
  hasNextQuiz: boolean,
  quickRound: boolean,
): PrimaryAction {
  if (canPersonalize && missedCount > 0) return 'retry';
  if (quickRound) return 'quickAnother';
  if (!canPersonalize) return 'home';
  return hasNextQuiz ? 'another' : 'home';
}

/**
 * Result-page actions (RIN-917), including the 2-day review choice for signed-in
 * learners (RIN-1362). The guest save card takes priority when Back Home leads these actions.
 */
export function ResultActions({
  attemptId,
  slug,
  missedCount,
  nextQuiz,
  viewer,
  contentLocked,
  hasGuestSaveCard = false,
  quickRound = false,
  share = null,
}: ResultActionsProps) {
  const t = useTranslations('quiz.resultActions');
  const tQuiz = useTranslations('quiz');
  const encodedSlug = routePathSegment(slug);
  const canPersonalize = viewer === 'signed_in' && !contentLocked;
  const primary = choosePrimary(canPersonalize, missedCount, nextQuiz !== null, quickRound);
  const quickAnother = {
    href: `/quiz/${encodedSlug}?mode=quick`,
    label: tQuiz('quickRound.another', { count: QUICK_ROUND_SIZE }),
  };
  const analytics = { campaign: REVIEW_CAMPAIGN, missed_count: missedCount };

  let primaryNode;
  if (viewer === 'pending' && !contentLocked) {
    primaryNode = <Skeleton aria-hidden="true" className="h-12 w-full" />;
  } else if (primary === 'retry') {
    primaryNode = (
      <IntentPrefetchLink
        href={`/quiz/${encodedSlug}?retryOf=${encodeURIComponent(attemptId)}`}
        className={PRIMARY_LINK}
        onClick={() => captureAnalyticsEvent('retry_missed_clicked', analytics)}
      >
        {t('retryMissed', { count: missedCount })}
      </IntentPrefetchLink>
    );
  } else if (primary === 'another' && nextQuiz) {
    primaryNode = (
      <IntentPrefetchLink
        href={`/quiz/${routePathSegment(nextQuiz.slug)}${nextQuiz.quick ? '?mode=quick' : ''}`}
        className={PRIMARY_LINK}
        onClick={() => captureAnalyticsEvent('try_another_quiz_clicked', analytics)}
      >
        {t('tryAnother')}
      </IntentPrefetchLink>
    );
  } else if (primary === 'quickAnother') {
    primaryNode = (
      <IntentPrefetchLink href={quickAnother.href} className={PRIMARY_LINK}>
        {quickAnother.label}
      </IntentPrefetchLink>
    );
  } else {
    primaryNode = (
      <IntentPrefetchLink
        href="/"
        className={hasGuestSaveCard ? `${LEADING_LINK} btn-secondary` : PRIMARY_LINK}
      >
        {tQuiz('backHome')}
      </IntentPrefetchLink>
    );
  }

  const showHomeAsSecondary = primary !== 'home' || viewer === 'pending';
  // Three quick-round secondaries stack; two sit side by side from 400 px.
  const stackSecondaries = !showHomeAsSecondary || (quickRound && primary !== 'quickAnother');

  return (
    <div className="mx-auto mb-8 flex w-full max-w-md flex-col gap-3">
      {primaryNode}
      <div
        className={cn(
          'grid gap-3',
          stackSecondaries ? 'grid-cols-1' : 'grid-cols-1 min-[400px]:grid-cols-2',
        )}
      >
        {quickRound ? (
          <QuickRoundSecondaries
            another={primary === 'quickAnother' ? null : quickAnother}
            fullHref={`/quiz/${encodedSlug}?mode=full`}
            fullLabel={tQuiz('quickRound.fullQuiz')}
          />
        ) : (
          <IntentPrefetchLink href={`/quiz/${encodedSlug}`} className={SECONDARY_LINK}>
            {tQuiz('redo')}
          </IntentPrefetchLink>
        )}
        {showHomeAsSecondary ? (
          <IntentPrefetchLink href="/" className={SECONDARY_LINK}>
            {tQuiz('backHome')}
          </IntentPrefetchLink>
        ) : null}
      </div>
      {share && !contentLocked ? (
        <ShareResultButton share={share} isGuest={viewer === 'guest'} />
      ) : null}
      {canPersonalize && missedCount > 0 ? (
        <ResultReviewPrompt attemptId={attemptId} missedCount={missedCount} />
      ) : null}
    </div>
  );
}

function QuickRoundSecondaries({
  another,
  fullHref,
  fullLabel,
}: {
  another: { href: string; label: string } | null;
  fullHref: string;
  fullLabel: string;
}) {
  return (
    <>
      {another ? (
        <IntentPrefetchLink href={another.href} className={SECONDARY_LINK}>
          {another.label}
        </IntentPrefetchLink>
      ) : null}
      <IntentPrefetchLink href={fullHref} className={SECONDARY_LINK}>
        {fullLabel}
      </IntentPrefetchLink>
    </>
  );
}

/** The review prompt bound to this attempt, source `result_page_review` (RIN-1362). */
function ResultReviewPrompt({
  attemptId,
  missedCount,
}: {
  attemptId: string;
  missedCount: number;
}) {
  const locale = useLocale() === 'en' ? 'en' : 'vi';
  return (
    <ReviewReminderPrompt
      missedCount={missedCount}
      loadStatus={() => fetchReviewReminderStatus(attemptId)}
      optIn={() => optInReviewReminder({ attemptId, locale })}
      snooze={() => snoozeReviewReminderPrompt(attemptId)}
      onOptIn={() =>
        captureAnalyticsEvent('review_email_opt_in', {
          campaign: REVIEW_CAMPAIGN,
          missed_count: missedCount,
        })
      }
    />
  );
}
