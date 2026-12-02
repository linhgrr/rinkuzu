'use client';

import { useEffect, useRef } from 'react';
import { sendGuestQuizProgressBeacon } from '@/features/quiz/lib/guest-quiz-progress-beacon';

interface GuestQuizProgress {
  quiz: { questions: readonly object[] } | null;
  ready: boolean;
  signedOut: boolean;
  sessionEmail: string | undefined;
  isGuestDraft: boolean;
  answeredCount: number;
  quickIndices: readonly number[] | null;
  entry: string | null | undefined;
}

export function useGuestQuizProgressBeacon({
  quiz,
  ready,
  signedOut,
  sessionEmail,
  isGuestDraft,
  answeredCount,
  quickIndices,
  entry,
}: GuestQuizProgress): void {
  const progress = useRef<{
    key: object;
    isGuest: boolean;
    started: boolean;
    halfway: boolean;
  } | null>(null);
  // A fresh draw creates new question objects. Answer edits and navigation keep them.
  const attemptKey = quiz?.questions[0];
  const halfwayAt = Math.ceil((quickIndices?.length ?? quiz?.questions.length ?? 0) / 2);
  const isGuest = ready && signedOut && !sessionEmail && !isGuestDraft;

  useEffect(() => {
    if (!attemptKey || answeredCount < 1 || halfwayAt < 1) return;

    if (progress.current?.key !== attemptKey) {
      progress.current = { key: attemptKey, isGuest, started: false, halfway: false };
    }
    const attempt = progress.current;
    if (!isGuest || !attempt.isGuest) return;

    if (!attempt.started) {
      attempt.started = true;
      sendGuestQuizProgressBeacon('start', entry);
    }
    if (!attempt.halfway && answeredCount >= halfwayAt) {
      attempt.halfway = true;
      sendGuestQuizProgressBeacon('halfway', entry);
    }
  }, [attemptKey, isGuest, answeredCount, halfwayAt, entry]);
}
