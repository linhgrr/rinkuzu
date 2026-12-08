import QuizNotFound from '@/app/[locale]/(app)/quiz/[slug]/not-found';

/** The cached signed-out twin answers an unknown slug like the dynamic route (RIN-2242). */
export default function SignedOutQuizNotFound() {
  return <QuizNotFound />;
}
