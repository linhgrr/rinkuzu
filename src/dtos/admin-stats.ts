import type { PaginationMeta } from '@/dtos/common';
import { z } from 'zod';
import { BLOG_POST_SLUG_PATTERN } from '@/shared/constants/starter-quiz';

export const adminStatsListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type AdminStatsListQueryDto = z.infer<typeof adminStatsListQuerySchema>;

export type AdminGrowthPeriodDto = 7 | 30 | 90 | 365;

const adminGrowthPeriodSchema = z
  .enum(['7', '30', '90', '365'])
  .default('30')
  .transform((value): AdminGrowthPeriodDto => Number(value) as AdminGrowthPeriodDto);

export const adminGrowthQuerySchema = z.object({
  days: adminGrowthPeriodSchema,
});

export interface AdminOverviewStatsDto {
  totalQuizzes: number;
  totalUsers: number;
  totalAdmins: number;
  totalAttempts: number;
}

export interface AdminScoreStatsDto {
  averageScore: number;
  highestScore: number;
  lowestScore: number;
  passRate: number;
  scoreDistribution: AdminScoreDistributionBucketDto[];
}

interface AdminScoreDistributionBucketDto {
  range: string;
  min: number;
  max: number;
  count: number;
  passing: boolean;
}

interface AdminGrowthDataPointDto {
  date: string;
  newUsers: number;
  newQuizzes: number;
  attempts: number;
  averageScore: number | null;
}

interface AdminMetricComparisonDto {
  current: number;
  previous: number;
  changePercent: number | null;
}

export interface AdminGrowthTrendsDto {
  period: AdminGrowthPeriodDto;
  from: string;
  to: string;
  data: AdminGrowthDataPointDto[];
  comparison: {
    newUsers: AdminMetricComparisonDto;
    newQuizzes: AdminMetricComparisonDto;
    attempts: AdminMetricComparisonDto;
    averageScore: AdminMetricComparisonDto;
  };
}

interface AdminTimeBucketDto {
  newUsers: number;
  newQuizzes: number;
  attempts: number;
}

export interface AdminRecentUserDto {
  email: string;
  createdAt: string;
}

interface AdminRecentQuizDto {
  title: string;
  createdAt: string;
  author: {
    id: string;
    email?: string;
    name?: string;
    displayName?: string;
    avatar?: string;
  };
  questionCount: number;
}

export interface AdminRecentAttemptDto {
  id: string;
  score: number;
  takenAt: string;
  answeredQuestions: number;
  actor: {
    /** Absent for a claim-token guest (RIN-912): no email is collected. */
    email?: string;
    type: 'user' | 'guest';
  };
  quiz: { title: string };
}

export interface AdminActivityStatsDto {
  timeBasedStats: {
    today: AdminTimeBucketDto;
    thisWeek: AdminTimeBucketDto;
    thisMonth: AdminTimeBucketDto;
  };
  recentActivity: {
    users: AdminRecentUserDto[];
    quizzes: AdminRecentQuizDto[];
    attempts: AdminRecentAttemptDto[];
  };
}

export interface AdminCreatorStatDto {
  id: string;
  email: string;
  quizCount: number;
  totalQuestions: number;
  joinedAt: string;
  role: 'admin' | 'user';
}

export interface AdminStatsDto extends AdminOverviewStatsDto, AdminActivityStatsDto {
  overview: AdminOverviewStatsDto;
  topCreators: AdminCreatorStatDto[];
  scoreStats: AdminScoreStatsDto;
  growthTrends: AdminGrowthTrendsDto;
}

export interface AdminCreatorStatsListDto {
  creators: AdminCreatorStatDto[];
  pagination: PaginationMeta;
}

export interface AdminActivityStatsListDto {
  activities: Array<
    | {
        id: string;
        type: 'user';
        date: string;
        data: AdminRecentUserDto;
      }
    | {
        id: string;
        type: 'quiz';
        date: string;
        data: AdminRecentQuizDto;
      }
    | {
        id: string;
        type: 'attempt';
        date: string;
        data: AdminRecentAttemptDto;
      }
  >;
  pagination: PaginationMeta;
}

const ADMIN_ACTIVATION_DEFAULT_WEEKS = 8;
const ADMIN_ACTIVATION_MAX_WEEKS = 26;

export const adminActivationQuerySchema = z.object({
  weeks: z.coerce
    .number()
    .int()
    .min(1)
    .max(ADMIN_ACTIVATION_MAX_WEEKS)
    .default(ADMIN_ACTIVATION_DEFAULT_WEEKS),
  /** Split by signup locale or country (RIN-1268); absent = today's response. */
  by: z.enum(['locale', 'country', 'source']).optional(),
});

const isoInstantSchema = z.iso.datetime();
const countSchema = z.number().int().min(0);

/** quiz only, adaptive only, both: the three add up to the learner count. */
const activationPathCountsSchema = z
  .object({ quiz: countSchema, adaptive: countSchema, both: countSchema })
  .strict();

/** The cohort split, plus `claimedGuest` (a subset of activated) and its `claimedGuestDraft`. */
const cohortPathCountsSchema = activationPathCountsSchema
  .extend({ claimedGuest: countSchema, claimedGuestDraft: countSchema })
  .strict();

/** RIN-1256: activated signups by the entry of their first qualifying attempt. */
const activationEntryCountsSchema = z
  .object({
    blog: countSchema,
    landing: countSchema,
    post_signin_starter: countSchema,
    activation_email: countSchema,
    hub: countSchema,
    draft_failed: countSchema,
    none: countSchema,
  })
  .strict();

/** A public blog post slug and its activated signups; never a user id. */
const activationBlogPostSchema = z
  .object({ post: z.string().regex(BLOG_POST_SLUG_PATTERN), activated: countSchema })
  .strict();

/** RIN-1956: signed-in signups with no started quiz, by the furthest stage reached. */
const afterSignInSchema = z
  .object({
    draftReady: countSchema,
    draftFailed: countSchema,
    draftInProgress: countSchema,
    openedQuizNoSubmit: countSchema,
    noAction: countSchema,
  })
  .strict();

/** A draft source x stored error code and its learners; codes only, never error text. */
const draftFailureSchema = z
  .object({
    source: z.enum(['pdf', 'text', 'manual', 'docx', 'pptx', 'image', 'adaptive_upload', 'other']),
    reason: z.string().regex(/^[a-z][a-z0-9_]{0,63}$/),
    count: countSchema,
  })
  .strict();

const adminActivationWeekSchema = z
  .object({
    isoWeek: z.string().regex(/^\d{4}-W\d{2}$/),
    start: isoInstantSchema,
    end: isoInstantSchema,
    signups: countSchema,
    signedIn: countSchema,
    material: countSchema,
    startedQuiz: countSchema,
    activated: countSchema,
    activatedBy: cohortPathCountsSchema,
    weeklyActivatedLearners: countSchema,
    weeklyActivatedBy: activationPathCountsSchema,
    w1Retained: countSchema.nullable(),
    w1RetentionRate: z.number().min(0).max(1).nullable(),
    returnedWeek1: countSchema.nullable(),
    complete: z.boolean(),
    activatedByEntry: activationEntryCountsSchema,
    blogPosts: z.array(activationBlogPostSchema).max(10),
    afterSignIn: afterSignInSchema,
    draftFailedBySource: z.array(draftFailureSchema).max(5),
  })
  .strict();

/** Activation nudge sends of one trigger (RIN-1001). */
const activationEmailCountsSchema = z
  .object({ sent: countSchema, clicked: countSchema, activatedWithin7d: countSchema })
  .strict();

/** One UTC ISO week of activation nudges, by send week; the totals are the trigger sums. */
const activationEmailWeekSchema = activationEmailCountsSchema
  .extend({
    isoWeek: z.string().regex(/^\d{4}-W\d{2}$/),
    byTrigger: z
      .object({ '24h': activationEmailCountsSchema, backfill: activationEmailCountsSchema })
      .strict(),
  })
  .strict();

/** One UTC ISO week of the guest funnel (RIN-1711), by attempt or opt-in week. */
const guestFunnelWeekSchema = z
  .object({
    isoWeek: z.string().regex(/^\d{4}-W\d{2}$/),
    guestCompleted: countSchema,
    guestClaimed7d: countSchema,
    reviewOptInFromGuest: countSchema,
  })
  .strict();

const uploadExtSchema = z.string().regex(/^[a-z0-9]{1,8}$/);

const uploadWeekSchema = z
  .object({
    isoWeek: z.string().regex(/^\d{4}-W\d{2}$/),
    /** Top 10 `ext` x `reason` pairs, then one `other` x `other` row for the rest. */
    uploadRejections: z.array(
      z
        .object({
          ext: uploadExtSchema,
          reason: z.string().regex(/^[a-z_]{1,32}$/),
          count: countSchema,
        })
        .strict(),
    ),
    officeDrafts: z.array(
      z
        .object({
          surface: z.string().regex(/^[a-z_]{1,32}$/),
          ext: uploadExtSchema,
          count: countSchema,
        })
        .strict(),
    ),
  })
  .strict();

const funnelKeySchema = z.string().regex(/^[a-z_]{1,32}$/);
/** A bucketed `utm_source` (lower case, at most 40 URL-safe characters), `none` or `other`. */
const utmSourceCountSchema = z
  .object({ utmSource: z.string().regex(/^[a-z0-9._~-]{1,40}$/), count: countSchema })
  .strict();

/** One UTC ISO week of the cookie-free origin counters (RIN-1953, RIN-1954). Counts only. */
const topFunnelWeekSchema = z
  .object({
    isoWeek: z.string().regex(/^\d{4}-W\d{2}$/),
    pageLoads: countSchema,
    /** Every route group, 0 when none was counted. */
    byRouteGroup: z.record(funnelKeySchema, countSchema),
    /** Top 10 `utm_source` buckets, most first, then one `other` row for the rest. */
    byUtmSource: z.array(utmSourceCountSchema),
    /** Every referrer type, 0 when none was counted. */
    byReferrerType: z.record(funnelKeySchema, countSchema),
    guestDraftsStarted: z
      .object({
        total: countSchema,
        bySource: z.record(funnelKeySchema, countSchema),
        // PDF drafts trimmed to 10 pages in the browser, also in total and bySource.pdf (RIN-2073).
        trimmed: countSchema,
        byUtmSource: z.array(utmSourceCountSchema),
      })
      .strict(),
    /** Guest quiz starts and halfway points (RIN-2076); byEntry lists every entry bucket. */
    guestQuizStarts: z
      .object({
        total: countSchema,
        halfway: countSchema,
        byEntry: z.record(funnelKeySchema, countSchema),
      })
      .strict(),
  })
  .strict();

/**
 * Aggregate-only by contract: integers, rates, dates and definition strings.
 * Strict at every level so a future field cannot leak learner data unnoticed.
 */
export const adminActivationStatsSchema = z
  .object({
    generatedAt: isoInstantSchema,
    timezone: z.literal('UTC'),
    definitions: z
      .object({
        week: z.string(),
        exclusions: z.string(),
        signups: z.string(),
        signedIn: z.string(),
        material: z.string(),
        startedQuiz: z.string(),
        activated: z.string(),
        activatedBy: z.string(),
        weeklyActivatedLearners: z.string(),
        weeklyActivatedBy: z.string(),
        adaptiveCompletion: z.string(),
        succeededUpload: z.string(),
        w1Retained: z.string(),
        w1RetentionRate: z.string(),
        returnedWeek1: z.string(),
        complete: z.string(),
        sources: z.string(),
        limitations: z.string(),
        activationEmail: z.string(),
        activatedByEntry: z.string(),
        blogPosts: z.string(),
        guestCompleted: z.string(),
        guestClaimed7d: z.string(),
        reviewOptInFromGuest: z.string(),
        uploadRejections: z.string(),
        officeDrafts: z.string(),
        afterSignIn: z.string(),
        draftFailedBySource: z.string(),
        topFunnel: z.string(),
        pageLoads: z.string(),
        byRouteGroup: z.string(),
        byUtmSource: z.string(),
        byReferrerType: z.string(),
        guestDraftsStarted: z.string(),
        guestQuizStarts: z.string(),
        guestQuizHalfway: z.string(),
      })
      .strict(),
    // 'unavailable': the adaptive API did not answer, so every number is
    // quiz-only and undercounts Path B learners.
    sources: z.object({ adaptive: z.enum(['ok', 'unavailable']) }).strict(),
    weeks: z.array(adminActivationWeekSchema),
    // Same weeks as `weeks`, bucketed by send week rather than signup week.
    activationEmail: z.object({ weeks: z.array(activationEmailWeekSchema) }).strict(),
    // Same weeks as `weeks`, bucketed by the week the guest attempt or opt-in happened in.
    guestFunnel: z.object({ weeks: z.array(guestFunnelWeekSchema) }).strict(),
    // Same weeks as `weeks`, bucketed by the UTC day the file was refused or the draft made (RIN-1785).
    uploads: z.object({ weeks: z.array(uploadWeekSchema) }).strict(),
    // Same weeks as `weeks`, by the UTC day of the page load or guest draft (RIN-1954).
    topFunnel: z.object({ weeks: z.array(topFunnelWeekSchema) }).strict(),
  })
  .strict();

export type AdminActivationWeekDto = z.infer<typeof adminActivationWeekSchema>;
export type AdminActivationStatsDto = z.infer<typeof adminActivationStatsSchema>;

const adminReviewEmailWeekSchema = z
  .object({
    isoWeek: z.string().regex(/^\d{4}-W\d{2}$/),
    start: isoInstantSchema,
    end: isoInstantSchema,
    sent: countSchema,
    // null when Resend open tracking is off: no open was ever reported.
    opened: countSchema.nullable(),
    // Final day-5 touch (RIN-1304); sent/opened above are the day-2 email.
    sentD5: countSchema,
    openedD5: countSchema.nullable(),
    unsubscribed: countSchema,
    optIns: countSchema,
  })
  .strict();

/**
 * Week-1 review email panel (RIN-916). Aggregate-only and strict, like the
 * activation DTO: no learner ids, addresses or email content.
 */
export const adminReviewEmailStatsSchema = z
  .object({
    generatedAt: isoInstantSchema,
    timezone: z.literal('UTC'),
    opensTracked: z.boolean(),
    weeks: z.array(adminReviewEmailWeekSchema),
  })
  .strict();

export type AdminReviewEmailStatsDto = z.infer<typeof adminReviewEmailStatsSchema>;

/**
 * One segment key of the activation breakdown: a locale, an ISO-3166 alpha-2
 * country, `unknown` (no signup value recorded) or `other` (countries with
 * fewer signups than the fold threshold). Nothing else can be a key.
 */
const activationSegmentKeySchema = z
  .string()
  .regex(/^(?:[A-Z]{2}|en|vi|unknown|other|[a-z0-9._~-]{1,64})$/);

/** `startedQuiz` is present for `by=source` only (RIN-1763); locale and country keep two counts. */
const activationSegmentCountsSchema = z
  .object({ signups: countSchema, activated: countSchema, startedQuiz: countSchema.optional() })
  .strict();

const adminActivationBreakdownWeekSchema = z
  .object({
    isoWeek: z.string().regex(/^\d{4}-W\d{2}$/),
    start: isoInstantSchema,
    end: isoInstantSchema,
    complete: z.boolean(),
    segments: z.record(activationSegmentKeySchema, activationSegmentCountsSchema),
  })
  .strict();

/**
 * `GET /api/admin/stats/activation?by=locale|country` (RIN-1268). Aggregate
 * counts per ISO week and segment; strict like the default response.
 */
export const adminActivationBreakdownSchema = z
  .object({
    generatedAt: isoInstantSchema,
    timezone: z.literal('UTC'),
    by: z.enum(['locale', 'country', 'source']),
    definitions: z
      .object({
        segments: z.string(),
        signups: z.string(),
        activated: z.string(),
        complete: z.string(),
      })
      .strict(),
    sources: z.object({ adaptive: z.enum(['ok', 'unavailable']) }).strict(),
    /** Every key that appears in `weeks[].segments`, in display order. */
    segments: z.array(activationSegmentKeySchema),
    weeks: z.array(adminActivationBreakdownWeekSchema),
  })
  .strict();

export type AdminActivationBreakdownDto = z.infer<typeof adminActivationBreakdownSchema>;
