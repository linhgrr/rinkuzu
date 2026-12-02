import { expect, it } from 'vitest';
import { groupTopicQuizzes } from './group-topic-quizzes';

it.each([
  [[null, null], [[null, [0, 1]]]],
  [
    ['Chương 3', 'Chương 1', 'Chương 3'],
    [
      ['Chương 3', [0, 2]],
      ['Chương 1', [1]],
    ],
  ],
  [
    [null, 'Tổng hợp', null],
    [
      ['Tổng hợp', [1]],
      [null, [0, 2]],
    ],
  ],
] as const)('groups %j by first appearance with unlabelled quizzes last', (sections, expected) => {
  const quizzes = sections.map((section, index) => ({ section, index }));
  expect(
    groupTopicQuizzes(quizzes).map(({ section, quizzes }) => [
      section,
      quizzes.map(({ index }) => index),
    ]),
  ).toEqual(expected);
});
