import type { ScopedMutator } from 'swr';
import type { QuizDraft } from '@/features/quiz/types/quiz-draft';

/** SWR key of the "Your drafts" list on `/create`, shared so create pages can seed it. */
export const QUIZ_DRAFTS_HUB_KEY = 'quiz-drafts-hub';

/** Show the returned draft while the hub still has its previous list. */
export function cacheDraftInHub(mutate: ScopedMutator, draft: QuizDraft) {
  return mutate<QuizDraft[]>(
    QUIZ_DRAFTS_HUB_KEY,
    (current) => [draft, ...(current ?? []).filter((item) => item.id !== draft.id)],
    { revalidate: false },
  );
}
