import { describe, expect, it } from 'vitest';

import { classifyPostSignInPath, parsePostSignInPage } from './post-signin-page';

describe('classifyPostSignInPath (RIN-2085)', () => {
  it.each([
    ['/vi/dashboard', 'dashboard'],
    ['/en/dashboard/', 'dashboard'],
    ['/dashboard', 'dashboard'],
    ['/vi/create', 'create'],
    ['/en/create/pdf', 'create'],
    ['/vi/create/pdf/mobile', 'create'],
    ['/vi/create/photo', 'create'],
    ['/vi/create/text', 'create'],
    ['/vi/create/mobile', 'create'],
    ['/vi/draft/abc123/edit', 'create'],
    ['/vi/adaptive/upload', 'create'],
    ['/vi/try', 'create'],
    ['/en/try/pdf', 'create'],
    ['/vi/try/photo', 'create'],
    ['/vi/try/text', 'create'],
    ['/vi/try/slides', 'create'],
    ['/vi/try/pdf/play', 'quiz'],
    ['/vi/quiz/some-quiz-slug', 'quiz'],
    ['/en/quiz/some-quiz-slug/flashcards', 'quiz'],
    ['/vi/quiz/some-quiz-slug/result', 'quiz'],
    ['/vi/adaptive/exercise/abc', 'quiz'],
    ['/vi/explore', 'catalog'],
    ['/en/explore/biology', 'catalog'],
    ['/vi/premium-quizzes', 'catalog'],
    ['/vi/quizzes', 'catalog'],
    ['/vi', 'other'],
    ['/en/', 'other'],
    ['/', 'other'],
    ['', 'other'],
    ['/vi/adaptive', 'other'],
    ['/vi/adaptive/subject/abc', 'other'],
    ['/vi/adaptive/processing', 'other'],
    ['/vi/try/unknown', 'other'],
    ['/vi/try/pdf/other', 'other'],
    ['/vi/my-quizzes', 'other'],
    ['/vi/history', 'other'],
    ['/vi/profile', 'other'],
    ['/vi/blog/some-post', 'other'],
    ['/vi/pricing', 'other'],
    ['/vi/subscription', 'other'],
    ['/vietnam/dashboard', 'other'],
    ['/fr/dashboard', 'other'],
  ])('%s is %s', (pathname, page) => {
    expect(classifyPostSignInPath(pathname)).toBe(page);
  });
});

describe('parsePostSignInPage', () => {
  it.each(['dashboard', 'create', 'quiz', 'catalog', 'other'])('accepts %s', (page) => {
    expect(parsePostSignInPage(page)).toBe(page);
  });

  it.each([undefined, null, '', 'Dashboard', 'admin', 3, ['quiz'], { page: 'quiz' }])(
    'rejects %j',
    (value) => {
      expect(parsePostSignInPage(value)).toBeNull();
    },
  );
});
