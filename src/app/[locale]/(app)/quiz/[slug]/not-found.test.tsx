import { describe, expect, it, vi } from 'vitest';

vi.mock('@/components/ui/ErrorState', () => ({ ErrorState: () => null }));

import { ErrorState } from '@/components/ui/ErrorState';
import SignedOutQuizNotFound from '@/app/[locale]/(public-cache)/signed-out/quiz/[slug]/not-found';
import QuizNotFound from './not-found';

describe('quiz not-found boundary (RIN-2242)', () => {
  it('shows the page-level not-found state the player showed for an unknown slug', () => {
    expect(QuizNotFound()).toMatchObject({
      props: {
        children: {
          type: ErrorState,
          props: { error: { code: 'not_found', status: 404 }, variant: 'page' },
        },
      },
    });
  });

  it('is the same boundary on the cached signed-out twin', () => {
    expect(SignedOutQuizNotFound()).toMatchObject({ type: QuizNotFound });
  });
});
