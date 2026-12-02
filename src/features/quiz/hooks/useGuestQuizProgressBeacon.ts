'use client';

import { useEffect, useRef } from 'react';
import { sendGuestQuizProgressBeacon } from '@/features/quiz/lib/guest-quiz-progress-beacon';

interface GuestQuizProgress {
  attemptKey: object | undefined;
  isGuest: boolean;
  answeredCount: number;
  questionCount: number;
  quickRoundSize: number | undefined;
  entry: string | null | undefined;
}

export function useGuestQuizProgressBeacon({
  attemptKey,
  isGuest,
  answeredCount,
  questionCount,
  quickRoundSize,
  entry,
}: GuestQuizProgress): void {
  const progress = useRef<{
    key: object;
    isGuest: boolean;
    started: boolean;
    halfway: boolean;
  } | null>(null);
  const halfwayAt = Math.ceil((quickRoundSize ?? questionCount) / 2);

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
