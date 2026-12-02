import { expect, it } from 'vitest';
import { topicDisplayName } from './topic-display-name';

it.each([
  ['Trắc nghiệm Công nghệ phần mềm', 'Công nghệ phần mềm'],
  ['  TrẮc nGhIệM  — : |  Công nghệ phần mềm  ', 'Công nghệ phần mềm'],
  ['TRẮC NGHIỆM: Sinh học'.normalize('NFD'), 'Sinh học'],
  ['Trắc   nghiệm\tSinh học', 'Sinh học'],
  ['  Trắc nghiệm  ', 'Trắc nghiệm'],
  ['Trắc nghiệm —', 'Trắc nghiệm —'],
  ['  Sinh học  ', 'Sinh học'],
  ['Trắc nghiệmx Sinh học', 'Trắc nghiệmx Sinh học'],
])('formats %j as %j', (name, expected) => {
  expect(topicDisplayName(name)).toBe(expected);
});
