import type { Quiz } from '@/entities/Quiz';
import type { UpdateQuizData } from '@/interfaces/repositories/IQuizRepository';

/** The authored fields of a stored or edited question, without its id. */
interface ComparableQuestion {
  readonly question: string;
  readonly options: readonly string[];
  readonly type: string;
  readonly correctIndex?: number | undefined;
  readonly correctIndexes?: readonly number[] | undefined;
  readonly questionImage?: string | undefined;
  readonly optionImages?: readonly (string | undefined)[] | undefined;
}

function comparableQuestion(question: ComparableQuestion): string {
  return JSON.stringify([
    question.question.trim(),
    question.options.map((option) => option.trim()),
    question.type,
    question.type === 'single' ? question.correctIndex : question.correctIndexes,
    question.questionImage ?? null,
    question.optionImages ?? null,
  ]);
}

function sameQuestions(
  stored: readonly ComparableQuestion[],
  edited: readonly ComparableQuestion[],
): boolean {
  return (
    stored.length === edited.length &&
    stored.every(
      (question, index) =>
        comparableQuestion(question) === comparableQuestion(edited[index] as ComparableQuestion),
    )
  );
}

/**
 * True when an edit really changes the title, description or questions of the
 * stored quiz (RIN-2021). The edit form sends all three on every save, so a save
 * that only ticks Premium or moves the folder must not count as a content edit.
 * Whitespace at the ends is ignored: the schema trims title and description.
 */
export function quizContentChanged(stored: Quiz, update: UpdateQuizData): boolean {
  if (update.title !== undefined && update.title.trim() !== stored.title.trim()) return true;
  if (
    update.description !== undefined &&
    update.description.trim() !== (stored.description ?? '').trim()
  ) {
    return true;
  }
  return update.questions !== undefined && !sameQuestions(stored.questions, update.questions);
}
