interface AdminOverviewStatsViewModel {
  totalQuizzes: number;
  totalUsers: number;
  totalAdmins: number;
  totalAttempts: number;
}

interface AdminTimeBucketViewModel {
  newUsers: number;
  newQuizzes: number;
  attempts: number;
}

interface AdminRecentUserViewModel {
  email: string;
  createdAt: string;
  createdAtLabel: string;
}

interface AdminRecentQuizViewModel {
  title: string;
  createdAt: string;
  createdAtLabel: string;
  questionCount: number;
}

export interface AdminRecentAttemptViewModel {
  id: string;
  score: number;
  takenAt: string;
  takenAtLabel: string;
  answeredQuestions: number;
  actor: {
    email?: string;
    type: 'user' | 'guest';
  };
  quiz: {
    title: string;
  };
}

export type AdminGrowthPeriodViewModel = 7 | 30 | 90 | 365;

interface AdminGrowthDataPointViewModel {
  date: string;
  newUsers: number;
  newQuizzes: number;
  attempts: number;
  averageScore: number | null;
}

export interface AdminMetricComparisonViewModel {
  current: number;
  previous: number;
  changePercent: number | null;
}

export interface AdminGrowthTrendsViewModel {
  period: AdminGrowthPeriodViewModel;
  from: string;
  to: string;
  data: AdminGrowthDataPointViewModel[];
  comparison: {
    newUsers: AdminMetricComparisonViewModel;
    newQuizzes: AdminMetricComparisonViewModel;
    attempts: AdminMetricComparisonViewModel;
    averageScore: AdminMetricComparisonViewModel;
  };
}

interface AdminCreatorStatsViewModel {
  id: string;
  email: string;
  quizCount: number;
  totalQuestions: number;
  joinedAt: string;
  role: 'admin' | 'user';
}

export interface AdminStatsViewModel {
  overview: AdminOverviewStatsViewModel;
  timeBasedStats: {
    today: AdminTimeBucketViewModel;
    thisWeek: AdminTimeBucketViewModel;
    thisMonth: AdminTimeBucketViewModel;
  };
  recentActivity: {
    users: AdminRecentUserViewModel[];
    quizzes: AdminRecentQuizViewModel[];
    attempts: AdminRecentAttemptViewModel[];
  };
  topCreators: AdminCreatorStatsViewModel[];
  scoreStats: {
    averageScore: number;
    highestScore: number;
    lowestScore: number;
    passRate: number;
    scoreDistribution: {
      range: string;
      min: number;
      max: number;
      count: number;
      passing: boolean;
    }[];
  };
  growthTrends: AdminGrowthTrendsViewModel;
}

/** Signed-in learners with no started quiz, each in the furthest stage reached (RIN-1957). */
export interface AfterSignInStagesViewModel {
  draftReady: number;
  draftFailed: number;
  draftInProgress: number;
  openedQuizNoSubmit: number;
  noAction: number;
}

/** A draft source, its stored error code and the learners it stopped; codes only. */
interface DraftFailureViewModel {
  source: string;
  reason: string;
  count: number;
}

/** One signup week of the first-session funnel: aggregate counts only (RIN-935). */
export interface ActivationFunnelWeekViewModel {
  isoWeek: string;
  /** Monday of the week, `YYYY-MM-DD` (UTC). */
  monday: string;
  signups: number;
  signedIn: number;
  startedQuiz: number;
  activated: number;
  /** null until 7 days after the week ends. */
  returnedWeek1: number | null;
  /** The week that contains `generatedAt`. */
  inProgress: boolean;
  /** null when the response predates the field (an older cache). */
  afterSignIn: AfterSignInStagesViewModel | null;
  /** Top failed-draft source and reason pairs; empty when none or absent. */
  draftFailedBySource: DraftFailureViewModel[];
}

/** One send week of activation nudge emails: aggregate counts only (RIN-1001). */
export interface ActivationEmailWeekViewModel {
  isoWeek: string;
  /** Monday of the week, `YYYY-MM-DD` (UTC). */
  monday: string;
  sent: number;
  /** Sent by the sweep 24 h after signup. */
  sentDay1: number;
  /** Sent by the backfill. */
  sentBackfill: number;
  clicked: number;
  activatedWithin7d: number;
  /** The week that contains `generatedAt`. */
  inProgress: boolean;
}

/** One week of refused uploads and office drafts: counts by ext, reason or surface (RIN-1785). */
export interface UploadWeekViewModel {
  isoWeek: string;
  /** Monday of the week, `YYYY-MM-DD` (UTC). */
  monday: string;
  rejections: { ext: string; reason: string; count: number }[];
  officeDrafts: { surface: string; ext: string; count: number }[];
  /** The week that contains `generatedAt`. */
  inProgress: boolean;
}

/** One week from visit to signup: aggregate counts only (RIN-1954). */
export interface VisitFunnelWeekViewModel {
  isoWeek: string;
  /** Monday of the week, `YYYY-MM-DD` (UTC). */
  monday: string;
  /** False for weeks before the first week with a counted page load. */
  counted: boolean;
  /** Origin page loads: a lower bound of visits. */
  pageLoads: number;
  guestStarts: number;
  guestCompleted: number;
  signups: number;
  /** The week that contains `generatedAt`. */
  inProgress: boolean;
}

export interface ActivationFunnelViewModel {
  /** False when the adaptive API did not answer: every count is quiz-only. */
  adaptiveAvailable: boolean;
  /** Newest week first. */
  weeks: ActivationFunnelWeekViewModel[];
  /** Same weeks by send week, newest first. */
  emailWeeks: ActivationEmailWeekViewModel[];
  /** Same weeks, refused uploads and office drafts, newest first (RIN-1785). */
  uploadWeeks: UploadWeekViewModel[];
  /** Same weeks, visits to signups, newest first (RIN-1954). */
  visitWeeks: VisitFunnelWeekViewModel[];
}

/** One source's counts inside one signup week of the source breakdown (RIN-1761). */
export interface ActivationSourceRowViewModel {
  isoWeek: string;
  /** Monday of the week, `YYYY-MM-DD` (UTC). */
  monday: string;
  /** A channel key such as `google`, or `unknown` / `other`. */
  source: string;
  signups: number;
  startedQuiz: number;
  activated: number;
  /** The week is not complete yet. */
  inProgress: boolean;
}
