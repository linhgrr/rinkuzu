import { ErrorState } from '@/components/ui/ErrorState';

/** What an unknown quiz slug failed with: the same copy the player showed (RIN-753). */
const QUIZ_NOT_FOUND = { code: 'not_found', status: 404 } as const;

/**
 * An unknown quiz slug answers 404 (RIN-2242) with the localized page-level
 * not-found state the player used to render under a 200, inside the app chrome.
 */
export default function QuizNotFound() {
  return (
    <div className="flex items-center justify-center px-4 py-16 sm:py-24">
      <ErrorState error={QUIZ_NOT_FOUND} variant="page" />
    </div>
  );
}
