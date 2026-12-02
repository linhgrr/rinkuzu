import type {
  AdminActivationAfterSignInLearner,
  AdminAdaptiveLearnerEvents,
} from '@/interfaces/repositories/IAdminStatsRepository';
import { DAY_MS } from '@/lib/analytics/iso-week';
import { POST_SIGN_IN_PAGES, type PostSignInPage } from '@/shared/constants/post-signin-pages';

/**
 * Where a signed-in signup who never started a quiz stopped (RIN-1952,
 * RIN-1956). Each learner lands in exactly one stage, the furthest reached
 * within 7 days of signup, so the five stages add up to the learners given.
 * Pure: the learners come from the cohort pipeline, the draft facts from the
 * API's adaptive-events feed (RIN-1955), and only counts come out.
 */

type AfterSignInStage =
  'draftReady' | 'draftFailed' | 'draftInProgress' | 'openedQuizNoSubmit' | 'noAction';
type AfterSignInCounts = Record<AfterSignInStage, number>;

/**
 * RIN-2086: where a `noAction` learner went after sign-in, the furthest page
 * type reached (RIN-2085 `postSignIn.pagesSeen`), in this order of precedence.
 */
type NoActionBucket =
  'openedCreate' | 'openedCatalogOrQuiz' | 'dashboardOnly' | 'otherOnly' | 'noPageAfterSignIn';
type NoActionBreakdown = Record<NoActionBucket, number>;

/** `none`: no first page recorded (signed up before RIN-2085 deployed, or never opened one). */
type FirstPage = PostSignInPage | 'none';
type FirstPageCounts = Record<FirstPage, number>;

function noActionBucket(learner: AdminActivationAfterSignInLearner): NoActionBucket {
  const seen = new Set(learner.pagesSeen ?? []);
  if (seen.has('create')) return 'openedCreate';
  if (seen.has('catalog') || seen.has('quiz')) return 'openedCatalogOrQuiz';
  if (seen.has('dashboard')) return 'dashboardOnly';
  if (seen.has('other')) return 'otherOnly';
  return 'noPageAfterSignIn';
}

function firstPageOf(learner: AdminActivationAfterSignInLearner): FirstPage {
  return POST_SIGN_IN_PAGES.find((page) => page === learner.firstPage) ?? 'none';
}

/** `adaptive_upload`: an adaptive (Path B) document upload; `other`: anything unlisted. */
const FAILURE_SOURCES = [
  'pdf',
  'text',
  'manual',
  'docx',
  'pptx',
  'image',
  'adaptive_upload',
  'other',
] as const;
type DraftFailureSource = (typeof FAILURE_SOURCES)[number];

function failureSource(source: string): DraftFailureSource {
  return FAILURE_SOURCES.find((listed) => listed === source) ?? 'other';
}

const ADAPTIVE_UPLOAD_SOURCE: DraftFailureSource = 'adaptive_upload';
/** Reason of a failure the API stored without a code. */
const NO_REASON = 'none';
const TOP_FAILURE_ROWS = 5;

interface DraftFailureCount {
  source: DraftFailureSource;
  reason: string;
  count: number;
}

interface AfterSignInStages extends AfterSignInCounts {
  noActionBreakdown: NoActionBreakdown;
}

export interface AfterSignInWeek {
  afterSignIn: AfterSignInStages;
  draftFailedBySource: DraftFailureCount[];
  /** Over the `noAction` learners only. */
  firstPageAfterSignIn: FirstPageCounts;
}

/** Draft facts per learner id (lower-case hex); empty when the API did not answer. */
export type DraftFactsByLearner = ReadonlyMap<string, AdminAdaptiveLearnerEvents>;

export function indexDraftFacts(
  events: readonly AdminAdaptiveLearnerEvents[],
): DraftFactsByLearner {
  return new Map(events.map((learner) => [learner.userId.toLowerCase(), learner]));
}

interface Classified {
  stage: AfterSignInStage;
  /** `source reason` keys of the failures in the window, once each. */
  failures: ReadonlySet<string>;
}

function classify(
  learner: AdminActivationAfterSignInLearner,
  facts: AdminAdaptiveLearnerEvents | undefined,
): Classified {
  const from = learner.signupAt.getTime();
  const to = from + 7 * DAY_MS;
  const inWindow = (date: Date | null) =>
    date !== null && date.getTime() >= from && date.getTime() < to;
  const drafts = facts?.draftOutcomes ?? [];
  const none = new Set<string>();

  // A succeeded adaptive upload is material ready to study, like a ready draft.
  if (drafts.some((draft) => inWindow(draft.readyAt)) || facts?.succeededUploads.some(inWindow)) {
    return { stage: 'draftReady', failures: none };
  }
  const failures = new Set([
    ...drafts
      .filter((draft) => inWindow(draft.failedAt))
      .map((draft) => `${draft.source} ${draft.errorCode ?? NO_REASON}`),
    ...(facts?.failedUploads ?? [])
      .filter((upload) => inWindow(upload.at))
      .map((upload) => `${ADAPTIVE_UPLOAD_SOURCE} ${upload.errorCode ?? NO_REASON}`),
  ]);
  if (failures.size > 0) return { stage: 'draftFailed', failures };
  if (
    drafts.some((draft) => inWindow(draft.createdAt)) ||
    (facts?.startedUploads ?? []).some(inWindow)
  ) {
    return { stage: 'draftInProgress', failures: none };
  }
  return { stage: learner.openedQuizNoAnswer ? 'openedQuizNoSubmit' : 'noAction', failures: none };
}

function byCountThenKey(a: DraftFailureCount, b: DraftFailureCount): number {
  return b.count - a.count || a.source.localeCompare(b.source) || a.reason.localeCompare(b.reason);
}

/**
 * Stage counts for one signup week, and its top 5 `source x reason` failure
 * pairs among the `draftFailed` learners, each learner counted once per pair.
 * The `noAction` learners are also split by the furthest page type opened
 * after sign-in and by their first page (RIN-2086).
 */
export function buildAfterSignInWeek(
  learners: readonly AdminActivationAfterSignInLearner[],
  facts: DraftFactsByLearner,
): AfterSignInWeek {
  const afterSignIn: AfterSignInCounts = {
    draftReady: 0,
    draftFailed: 0,
    draftInProgress: 0,
    openedQuizNoSubmit: 0,
    noAction: 0,
  };
  const noActionBreakdown: NoActionBreakdown = {
    noPageAfterSignIn: 0,
    dashboardOnly: 0,
    openedCatalogOrQuiz: 0,
    openedCreate: 0,
    otherOnly: 0,
  };
  const firstPageAfterSignIn: FirstPageCounts = {
    dashboard: 0,
    create: 0,
    quiz: 0,
    catalog: 0,
    other: 0,
    none: 0,
  };
  const failureCounts = new Map<string, number>();
  for (const learner of learners) {
    const { stage, failures } = classify(learner, facts.get(learner.userId.toLowerCase()));
    afterSignIn[stage] += 1;
    if (stage === 'noAction') {
      noActionBreakdown[noActionBucket(learner)] += 1;
      firstPageAfterSignIn[firstPageOf(learner)] += 1;
    }
    for (const key of failures) failureCounts.set(key, (failureCounts.get(key) ?? 0) + 1);
  }
  const draftFailedBySource = [...failureCounts]
    .map(([key, count]): DraftFailureCount => {
      const [source = 'other', reason = NO_REASON] = key.split(' ');
      return { source: failureSource(source), reason, count };
    })
    .sort(byCountThenKey)
    .slice(0, TOP_FAILURE_ROWS);
  return {
    afterSignIn: { ...afterSignIn, noActionBreakdown },
    draftFailedBySource,
    firstPageAfterSignIn,
  };
}
