/** Group quizzes already in assignment order, with unlabelled quizzes at the end. */
export function groupTopicQuizzes<T extends { section: string | null }>(quizzes: readonly T[]) {
  const labelled = new Map<string, T[]>();
  const unlabelled: T[] = [];
  for (const quiz of quizzes) {
    if (!quiz.section) {
      unlabelled.push(quiz);
      continue;
    }
    const group = labelled.get(quiz.section);
    if (group) group.push(quiz);
    else labelled.set(quiz.section, [quiz]);
  }
  return [
    ...Array.from(labelled, ([section, quizzes]) => ({ section, quizzes })),
    ...(unlabelled.length ? [{ section: null, quizzes: unlabelled }] : []),
  ];
}
