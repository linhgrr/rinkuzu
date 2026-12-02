import { describe, expect, it } from 'vitest';

import type { AdminAdaptiveLearnerEvents } from '@/interfaces/repositories/IAdminStatsRepository';
import { buildAfterSignInWeek, indexDraftFacts } from '@/services/admin/activation-after-signin';
import type { PostSignInPage } from '@/shared/constants/post-signin-pages';

type AdminAdaptiveDraftOutcome = NonNullable<AdminAdaptiveLearnerEvents['draftOutcomes']>[number];

const DAY_MS = 86_400_000;
const SIGNUP = new Date('2026-11-02T10:00:00.000Z');
const at = (days: number) => new Date(SIGNUP.getTime() + days * DAY_MS);

// Fake ids only.
const id = (n: number) => `64b0000000000000000000${n.toString(16).padStart(2, '0')}`;

function learner(n: number, openedQuizNoAnswer = false) {
  return { userId: id(n), signupAt: SIGNUP, openedQuizNoAnswer };
}

/** A learner with what the RIN-2085 beacon recorded. */
function visitor(n: number, pagesSeen: PostSignInPage[], firstPage?: PostSignInPage) {
  return { ...learner(n), pagesSeen, ...(firstPage === undefined ? {} : { firstPage }) };
}

const NO_PAGES = {
  noPageAfterSignIn: 0,
  dashboardOnly: 0,
  openedCatalogOrQuiz: 0,
  openedCreate: 0,
  otherOnly: 0,
};
const NO_FIRST_PAGE = { dashboard: 0, create: 0, quiz: 0, catalog: 0, other: 0, none: 0 };

function draft(overrides: Partial<AdminAdaptiveDraftOutcome>): AdminAdaptiveDraftOutcome {
  return {
    source: 'pdf',
    createdAt: at(1),
    readyAt: null,
    failedAt: null,
    errorCode: null,
    ...overrides,
  };
}

function facts(n: number, overrides: Partial<AdminAdaptiveLearnerEvents>) {
  return {
    userId: id(n),
    firstCompletionAt: null,
    completions: [],
    succeededUploads: [],
    ...overrides,
  };
}

describe('buildAfterSignInWeek', () => {
  it('puts each learner in the furthest stage within 7 days; the stages sum to the learners', () => {
    const learners = [
      learner(1),
      learner(2),
      learner(3),
      learner(4),
      learner(5, true),
      learner(6),
      learner(7),
      learner(8),
      learner(9),
    ];
    const events = [
      // 1: a failed and a ready draft -> draftReady only.
      facts(1, {
        draftOutcomes: [
          draft({ failedAt: at(1), errorCode: 'no_text' }),
          draft({ createdAt: at(2), readyAt: at(2) }),
        ],
      }),
      // 2: a failed docx draft and a failed upload.
      facts(2, {
        draftOutcomes: [draft({ source: 'docx', failedAt: at(1), errorCode: 'extract_failed' })],
        failedUploads: [{ at: at(3), errorCode: 'pipeline_timeout' }],
        startedUploads: [at(3)],
      }),
      // 3: a draft that never finished.
      facts(3, { draftOutcomes: [draft({})] }),
      // 4: an upload job still running.
      facts(4, { startedUploads: [at(6)] }),
      // 6: a succeeded upload beats a failed draft.
      facts(6, {
        succeededUploads: [at(2)],
        draftOutcomes: [draft({ failedAt: at(1), errorCode: 'timeout' })],
      }),
      // 7: everything happened after day 7: nothing counts.
      facts(7, { draftOutcomes: [draft({ createdAt: at(8), failedAt: at(8) })] }),
      // 8: ready only after day 7: in progress at day 7.
      facts(8, { draftOutcomes: [draft({ createdAt: at(6), readyAt: at(8) })] }),
      // 9: a failure without a code.
      facts(9, { draftOutcomes: [draft({ source: 'text', failedAt: at(0) })] }),
      // Not a learner of this week (e.g. an excluded account): never counted.
      facts(42, { draftOutcomes: [draft({ failedAt: at(1), errorCode: 'no_text' })] }),
    ];

    const week = buildAfterSignInWeek(learners, indexDraftFacts(events));

    expect(week.afterSignIn).toEqual({
      draftReady: 2,
      draftFailed: 2,
      draftInProgress: 3,
      openedQuizNoSubmit: 1,
      noAction: 1,
      noActionBreakdown: { ...NO_PAGES, noPageAfterSignIn: 1 },
    });
    const { noActionBreakdown, ...stages } = week.afterSignIn;
    expect(Object.values(stages).reduce((sum, n) => sum + n, 0)).toBe(learners.length);
    expect(noActionBreakdown.noPageAfterSignIn).toBe(stages.noAction);
    expect(week.draftFailedBySource).toEqual([
      { source: 'adaptive_upload', reason: 'pipeline_timeout', count: 1 },
      { source: 'docx', reason: 'extract_failed', count: 1 },
      { source: 'text', reason: 'none', count: 1 },
    ]);
  });

  it('keeps the top 5 failure pairs, most learners first, ties by source then reason', () => {
    const reasons = ['a', 'b', 'c', 'd', 'e', 'f'];
    const learners = Array.from({ length: 8 }, (_, index) => learner(index + 1));
    const events = learners.map((row, index) =>
      facts(index + 1, {
        userId: row.userId.toUpperCase(),
        draftOutcomes: [
          // Two failures with one code count once for the learner.
          draft({ failedAt: at(1), errorCode: reasons[index % 6] ?? 'a' }),
          draft({ failedAt: at(2), errorCode: reasons[index % 6] ?? 'a' }),
        ],
      }),
    );

    const week = buildAfterSignInWeek(learners, indexDraftFacts(events));

    expect(week.afterSignIn.draftFailed).toBe(8);
    expect(week.draftFailedBySource).toEqual([
      { source: 'pdf', reason: 'a', count: 2 },
      { source: 'pdf', reason: 'b', count: 2 },
      { source: 'pdf', reason: 'c', count: 1 },
      { source: 'pdf', reason: 'd', count: 1 },
      { source: 'pdf', reason: 'e', count: 1 },
    ]);
  });

  it('puts every learner in openedQuizNoSubmit or noAction when there are no draft facts', () => {
    const week = buildAfterSignInWeek([learner(1, true), learner(2)], indexDraftFacts([]));
    expect(week).toEqual({
      afterSignIn: {
        draftReady: 0,
        draftFailed: 0,
        draftInProgress: 0,
        openedQuizNoSubmit: 1,
        noAction: 1,
        noActionBreakdown: { ...NO_PAGES, noPageAfterSignIn: 1 },
      },
      draftFailedBySource: [],
      firstPageAfterSignIn: { ...NO_FIRST_PAGE, none: 1 },
    });
  });

  it('splits noAction by the furthest page type opened; the buckets sum to noAction (RIN-2086)', () => {
    const learners = [
      learner(1), // signed up before RIN-2085 deployed: no field
      visitor(2, ['dashboard'], 'dashboard'),
      visitor(3, ['dashboard', 'catalog'], 'dashboard'),
      visitor(4, ['quiz'], 'quiz'),
      visitor(5, ['create', 'quiz', 'dashboard'], 'quiz'),
      visitor(6, ['other'], 'other'),
      visitor(7, ['other', 'dashboard'], 'other'),
      visitor(8, ['catalog', 'other'], 'catalog'),
      visitor(9, ['create'], 'create'),
      // Pages but no first page: counted by pages, first page none.
      visitor(10, ['dashboard']),
      // Not noAction: a ready draft. Its pages are in no bucket.
      visitor(11, ['create'], 'create'),
      // Not noAction: opened a quiz without answering.
      { ...visitor(12, ['quiz'], 'quiz'), openedQuizNoAnswer: true },
    ];
    const events = [facts(11, { draftOutcomes: [draft({ readyAt: at(1) })] })];

    const week = buildAfterSignInWeek(learners, indexDraftFacts(events));

    expect(week.afterSignIn).toMatchObject({ draftReady: 1, openedQuizNoSubmit: 1, noAction: 10 });
    expect(week.afterSignIn.noActionBreakdown).toEqual({
      noPageAfterSignIn: 1,
      dashboardOnly: 3,
      openedCatalogOrQuiz: 3,
      openedCreate: 2,
      otherOnly: 1,
    });
    const buckets = Object.values(week.afterSignIn.noActionBreakdown);
    expect(buckets.reduce((sum, n) => sum + n, 0)).toBe(week.afterSignIn.noAction);
    expect(week.firstPageAfterSignIn).toEqual({
      dashboard: 2,
      create: 1,
      quiz: 2,
      catalog: 1,
      other: 2,
      none: 2,
    });
    const firsts = Object.values(week.firstPageAfterSignIn);
    expect(firsts.reduce((sum, n) => sum + n, 0)).toBe(week.afterSignIn.noAction);
  });

  it('reads an empty page set as no page', () => {
    const week = buildAfterSignInWeek([visitor(1, [])], indexDraftFacts([]));
    expect(week.afterSignIn.noActionBreakdown).toEqual({ ...NO_PAGES, noPageAfterSignIn: 1 });
    expect(week.firstPageAfterSignIn).toEqual({ ...NO_FIRST_PAGE, none: 1 });
  });
});
