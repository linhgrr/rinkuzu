import type {
  AdminActivationBreakdownDto,
  AdminActivationStatsDto,
  AdminActivationWeekDto,
} from '@/dtos/admin-stats';
import { adminActivationStatsSchema } from '@/dtos/admin-stats';
import type {
  ActivationEmailWeekRecord,
  IActivationEmailStatsRepository,
} from '@/interfaces/repositories/IActivationEmailStatsRepository';
import type {
  ActivationSegmentBy,
  IActivationSegmentStatsRepository,
} from '@/interfaces/repositories/IActivationSegmentStatsRepository';
import type {
  GuestFunnelWeekRecord,
  IGuestFunnelStatsRepository,
} from '@/interfaces/repositories/IGuestFunnelStatsRepository';
import type {
  IUploadCounterRepository,
  UploadCounterTotal,
} from '@/interfaces/repositories/IUploadCounterRepository';
import type { IAdminAuditRepository } from '@/interfaces/repositories/IAdminAuditRepository';
import type { IFunnelCountRepository } from '@/interfaces/repositories/IFunnelCountRepository';
import type {
  AdminActivationAggregates,
  AdminActivationEntryCounts,
  AdminActivationCohortPathCounts,
  AdminActivationPathCounts,
  AdminAdaptiveLearnerEvents,
  IAdminStatsRepository,
} from '@/interfaces/repositories/IAdminStatsRepository';
import { DAY_MS, trailingIsoWeeks } from '@/lib/analytics/iso-week';
import { logger } from '@/lib/logger';
import { buildActivationBreakdown } from '@/services/admin/activation-breakdown';
import {
  buildAfterSignInWeek,
  indexDraftFacts,
  type DraftFactsByLearner,
} from '@/services/admin/activation-after-signin';
import {
  buildTopFunnelWeeks,
  TOP_FUNNEL_DEFINITIONS,
} from '@/services/admin/activation-top-funnel';
import type { ServiceResult } from '@/interfaces/services/types';

const ACTIVATION_STATS_CACHE_TTL_MS = 10 * 60_000;
const ACTIVATION_STATS_AUDIT_ACTION = 'stats.activation.read';
const ANALYTICS_SERVICE_ACTOR = 'service:analytics-read';
/**
 * `AdminActionAudit.actorId` is a required ObjectId. A service caller has no
 * user id, so it is recorded under the all-zero id, which no user can have,
 * with `actorEmail` naming the service.
 */
const ANALYTICS_SERVICE_ACTOR_ID = '000000000000000000000000';
/** Adaptive events are fetched up to this long after the last week ends (retention). */
const ADAPTIVE_EVENTS_TAIL_MS = 14 * DAY_MS;
/** UTC day RIN-2085 (the post-sign-in page beacon) reached production. */
const POST_SIGN_IN_COUNTING_START = '2026-12-02';
const NO_PATH: AdminActivationPathCounts = { quiz: 0, adaptive: 0, both: 0 };
const NO_COHORT_PATH: AdminActivationCohortPathCounts = {
  ...NO_PATH,
  claimedGuest: 0,
  claimedGuestDraft: 0,
};
const NO_ENTRY: AdminActivationEntryCounts = {
  blog: 0,
  landing: 0,
  post_signin_starter: 0,
  activation_email: 0,
  hub: 0,
  draft_failed: 0,
  none: 0,
};

type AdaptiveSourceStatus = AdminActivationStatsDto['sources']['adaptive'];
type ActivationEmailWeekDto = AdminActivationStatsDto['activationEmail']['weeks'][number];
type ActivationEmailCounts = ActivationEmailWeekDto['byTrigger']['24h'];

export type ActivationStatsActor =
  { kind: 'admin'; userId: string; email: string } | { kind: 'service' };

const ACTIVATION_DEFINITIONS: AdminActivationStatsDto['definitions'] = {
  week: 'ISO-8601 week in UTC, Monday 00:00:00.000 to Sunday 23:59:59.999. `end` is the last millisecond of the week.',
  exclusions:
    'Users with role admin, disabled users (disable = 1), users an admin marked as test accounts in /admin/users (isTestAccount = true), and test/QA accounts on reserved example/.test/.invalid/.localhost email domains or in a documented constant list of company-owned addresses are never counted.',
  signups: 'Non-excluded users whose createdAt falls in the week.',
  signedIn:
    'Signups of the week with at least one successful sign-in (login_success audit event, Google sign-ins included) within 7 days of signup.',
  startedQuiz:
    'Signups of the week who, within 7 days of signup, submitted a quiz attempt or had an adaptive completion (every activated signup), or have an unsubmitted quiz with at least one answer saved after signup (in-progress quizzes keep only their last update time). activated <= startedQuiz <= signups.',
  material:
    'Signups of the week who, within 7 days of signup, authored a quiz, submitted an attempt on a quiz they did not author, or had a succeeded upload (Path B). Every activated signup is material.',
  activated:
    'Signups of the week with at least one completed (submitted) quiz attempt or adaptive completion within 7 days of signup. Each learner is counted once.',
  activatedBy:
    'Split of activated by path within the 7-day window: quiz (attempt only), adaptive (adaptive completion only), both. quiz + adaptive + both = activated. claimedGuest is a subset of activated, not a fourth path: activated signups with a qualifying attempt made as a guest and claimed into the account. claimedGuestDraft is a subset of claimedGuest: that attempt was on a quiz the guest made from their own PDF, claimed with the quiz.',
  weeklyActivatedLearners:
    'Distinct non-excluded users whose first ever completion, the earlier of their first completed attempt and their first adaptive completion, fell in the week, whatever their signup week. North-star series.',
  weeklyActivatedBy:
    'Split of weeklyActivatedLearners by the path that gave the first ever completion: quiz, adaptive, or both when the first attempt and the first adaptive completion fall in the same week.',
  adaptiveCompletion:
    'Path B: every 5th answered adaptive exercise (an answer was recorded) on one uploaded document, timed at that exercise. A learner with fewer than 5 answers on every document has none.',
  succeededUpload:
    'Path B: an adaptive document-processing job that reached completed, timed at its completion. Failed, cancelled and in-flight jobs do not count.',
  w1Retained:
    'Activated signups of the week who also completed a quiz attempt or an adaptive completion on days 7-13 after signup. null until the youngest signup of the week is 14 days old.',
  w1RetentionRate: 'w1Retained / activated, rounded to 4 decimals; null when either is null or 0.',
  returnedWeek1:
    'Signups of the week with a sign-in, quiz attempt or adaptive completion on a later calendar day in Asia/Ho_Chi_Minh than their signup day, and less than 7 days after signup. Activation is not required. null until 7 days after the end of the week. Weeks themselves stay UTC ISO weeks.',
  complete:
    'true once every number in the row is final: 14 days after the end of the week. The current week and the two before it are partial.',
  sources:
    'sources.adaptive is ok when the Path B events were read from the API, unavailable when that read failed or took over 2 s: every number is then quiz-only, and the response is not cached.',
  limitations:
    'Unsubmitted in-progress quiz attempts are not counted as material. A learner whose session is still live comes back without signing in again, so they count in returnedWeek1 only if they also attempt or complete. Adaptive learners with 1-4 answers and no completion are not visible to the web (Path B reports completions only), so they are missing from startedQuiz. Sign-in events are kept 180 days.',
  activationEmail:
    'One-time activation nudge emails (RIN-999), bucketed by the UTC ISO week they were sent in (the worker slot of the delivery the provider accepted), not by signup week. sent: delivered nudges of non-excluded learners. clicked: sends whose CTA click was recorded (0 until click tracking ships). activatedWithin7d: sends followed by a completed quiz attempt or adaptive completion in [send, send + 7 days); final 7 days after the week ends. byTrigger splits each count by what enqueued the email: 24h (the sweep 24 h after signup) or backfill; the totals are their sums.',
  activatedByEntry:
    'Split of activated by the entry point of the first qualifying attempt (the earliest completed quiz attempt within 7 days of signup), as the quiz link carried it (?entry=, stored on the attempt since RIN-1256): blog, landing (homepage play-first), post_signin_starter, activation_email, hub (a topic hub card, since RIN-1417; the topic slug of the hub is stored on the attempt as topic), draft_failed (a ready quiz opened after a guest draft failed). none: no tracked entry, which covers attempts before RIN-1256, untracked links, and learners activated by an adaptive completion only. The seven add up to activated. A claimed guest attempt keeps its entry.',
  guestCompleted:
    'guestFunnel.weeks[]: guest attempts taken (submitted) in the UTC ISO week, still-unclaimed ones with a claim token plus claimed ones, excluding attempts claimed into an excluded account. Counted per attempt, not per learner.',
  guestClaimed7d:
    'guestFunnel.weeks[]: of guestCompleted, the attempts claimed into an account within 7 days of being taken. Claims land in the week the attempt was taken, so the recent weeks are partial.',
  reviewOptInFromGuest:
    'guestFunnel.weeks[]: 2-day review opt-in consent events with source guest_result_review (recorded when a guest claims an attempt whose result card ticked it), by event week, excluding excluded accounts. A learner already opted in records no new event.',
  uploadRejections:
    'uploads.weeks[]: files an upload surface refused, by the UTC ISO week of the refusal, as ext x reason counts: the top 10 pairs, most first (ties by ext, reason), then one other x other row for the rest. ext is the lower-case file extension (1-8 letters or digits, else other); reason is wrong_type, too_large, legacy_format, encrypted, corrupt, too_little_text, too_many_pages or unreadable. Counted per file dropped, not per learner; no file name, content, IP or user is stored. Refusals before RIN-1785 shipped are not counted.',
  officeDrafts:
    'uploads.weeks[]: text drafts made from an office file (source_file_type set), by UTC ISO week, as surface x ext counts. Counted per draft, not per learner; nothing about the learner is stored.',
  blogPosts:
    'Top 10 public blog post slugs (?post=, with entry=blog) by activated signups of the week whose first qualifying attempt came from that post, most first, ties by slug. A blog entry without a valid post counts in activatedByEntry.blog only.',
  afterSignIn:
    'Signups of the week in signedIn and not in startedQuiz, each counted once in the furthest stage reached within 7 days of signup; the five add up to signedIn - startedQuiz. draftReady: a quiz draft reached ready, or an adaptive upload succeeded. draftFailed: a draft failed or an adaptive upload failed, and nothing reached ready. draftInProgress: a draft or an adaptive upload was started and had neither reached ready nor failed by day 7. openedQuizNoSubmit: an unsubmitted quiz with no answer saved; the quiz player saves progress only once an answer is chosen (an in-progress quiz with an answer is in startedQuiz), so this is 0 in practice. noAction: none of these (split in noActionBreakdown). Draft outcomes are recorded by the API only since RIN-1955 deployed (2026-11-30) and not for guest drafts, so older signups fall into draftInProgress (upload jobs only) or noAction. When sources.adaptive is unavailable there are no draft facts: the draft stages are 0 and those learners are in openedQuizNoSubmit or noAction.',
  draftFailedBySource:
    'Over the draftFailed learners of the week: the top 5 source x reason pairs by learners, most first (ties by source, reason); a learner counts once per pair. source is the draft file type (docx, pptx, image) or else its source type (pdf, text, manual), adaptive_upload for an adaptive document upload, other for anything else. reason is the error code the API stored (allow-listed there, other when not listed), none when it stored no code. Codes only: no error text, file name or content.',
  noActionBreakdown: `afterSignIn.noActionBreakdown: the noAction learners of the week by the furthest page type they opened after sign-in, each counted once; the five add up to noAction. Precedence: openedCreate (opened the quiz creation page) > openedCatalogOrQuiz (opened a catalog page or a quiz) > dashboardOnly (opened the dashboard, and otherwise only other pages) > otherOnly (opened only other pages) > noPageAfterSignIn (nothing recorded). Pages are recorded by a signed-in page beacon for learners less than 7 days after signup who have not started a quiz, as page types only, never a URL. Counting started when RIN-2085 deployed (${POST_SIGN_IN_COUNTING_START}): learners who signed up before then, and visits before then, read as noPageAfterSignIn.`,
  firstPageAfterSignIn: `weeks[].firstPageAfterSignIn: the noAction learners of the week by the first page type they opened after sign-in: dashboard, create, quiz, catalog, other, or none when nothing was recorded; they add up to noAction. Same recording as noActionBreakdown. Counting started when RIN-2085 deployed (${POST_SIGN_IN_COUNTING_START}): learners who signed up before then read as none, and for a learner who signed up shortly before that, the first page recorded may not be the first page they opened.`,
  ...TOP_FUNNEL_DEFINITIONS,
};

interface CacheEntry<T = AdminActivationStatsDto> {
  expiresAt: number;
  value: T;
}

/** Path B events for `[from, to)`; rejects when the API cannot answer. */
type AdaptiveActivationEventsReader = (
  from: Date,
  to: Date,
  actorId: string,
) => Promise<AdminAdaptiveLearnerEvents[]>;

export interface ActivationStatsServiceDeps {
  stats: Pick<IAdminStatsRepository, 'getActivationAggregates'>;
  segments: IActivationSegmentStatsRepository;
  activationEmail: IActivationEmailStatsRepository;
  guestFunnel: IGuestFunnelStatsRepository;
  uploads: Pick<IUploadCounterRepository, 'listDaily'>;
  funnelCounts: Pick<IFunnelCountRepository, 'getWeeklyCounts'>;
  audit: IAdminAuditRepository;
  adaptiveEvents: AdaptiveActivationEventsReader;
  now?: () => Date;
}

interface AdaptiveEventsRead {
  status: AdaptiveSourceStatus;
  events: AdminAdaptiveLearnerEvents[];
}

export class ActivationStatsService {
  private readonly cache = new Map<number, CacheEntry>();
  /** Keyed `<by>:<weeks>`: a breakdown never answers another `by` or the default. */
  private readonly breakdownCache = new Map<string, CacheEntry<AdminActivationBreakdownDto>>();
  private readonly now: () => Date;

  constructor(private readonly deps: ActivationStatsServiceDeps) {
    this.now = deps.now ?? (() => new Date());
  }

  async getWeeklyActivation(
    weeks: number,
    actor: ActivationStatsActor,
  ): Promise<ServiceResult<AdminActivationStatsDto>> {
    try {
      const actorId = await this.recordRead(actor, { weeks: String(weeks) });

      const nowMs = this.now().getTime();
      const cached = this.cache.get(weeks);
      if (cached && cached.expiresAt > nowMs) return { success: true, data: cached.value };

      const value = await this.compute(weeks, new Date(nowMs), actorId);
      // A quiz-only answer is served but never cached, so the next read
      // retries the adaptive API instead of repeating the undercount.
      if (value.sources.adaptive === 'ok') {
        this.cache.set(weeks, { expiresAt: nowMs + ACTIVATION_STATS_CACHE_TTL_MS, value });
      }
      return { success: true, data: value };
    } catch (error) {
      logger.error({ error }, 'Get weekly activation stats error');
      return { success: false, error: 'Failed to get activation statistics', statusCode: 500 };
    }
  }

  /** `?by=locale|country` (RIN-1268): signups and activated per week and segment. */
  async getActivationBreakdown(
    weeks: number,
    by: ActivationSegmentBy,
    actor: ActivationStatsActor,
  ): Promise<ServiceResult<AdminActivationBreakdownDto>> {
    try {
      const actorId = await this.recordRead(actor, { weeks: String(weeks), by });

      const nowMs = this.now().getTime();
      const key = `${by}:${weeks}`;
      const cached = this.breakdownCache.get(key);
      if (cached && cached.expiresAt > nowMs) return { success: true, data: cached.value };

      const now = new Date(nowMs);
      const windows = trailingIsoWeeks(now, weeks);
      const from = windows[0]?.start;
      const to = windows[windows.length - 1]?.endExclusive;
      if (!from || !to) throw new Error('weeks must be at least 1');
      const adaptive = await this.readAdaptiveEvents(
        from,
        new Date(to.getTime() + ADAPTIVE_EVENTS_TAIL_MS),
        actorId,
      );
      const records = await this.deps.segments.getActivationSegments(from, to, by, adaptive.events);
      const value = buildActivationBreakdown({
        by,
        windows,
        records,
        now,
        adaptive: adaptive.status,
      });
      if (adaptive.status === 'ok') {
        this.breakdownCache.set(key, {
          expiresAt: nowMs + ACTIVATION_STATS_CACHE_TTL_MS,
          value,
        });
      }
      return { success: true, data: value };
    } catch (error) {
      logger.error({ error }, 'Get activation breakdown error');
      return { success: false, error: 'Failed to get activation statistics', statusCode: 500 };
    }
  }

  /**
   * One audit entry per call, cached or not: the audit trail records reads,
   * not database work. Returns the actor id the adaptive API is called with.
   */
  private async recordRead(
    actor: ActivationStatsActor,
    details: Record<string, string>,
  ): Promise<string> {
    const actorId = actor.kind === 'admin' ? actor.userId : ANALYTICS_SERVICE_ACTOR_ID;
    await this.deps.audit.record({
      actorId,
      actorEmail: actor.kind === 'admin' ? actor.email : ANALYTICS_SERVICE_ACTOR,
      action: ACTIVATION_STATS_AUDIT_ACTION,
      entityType: 'stats',
      entityId: 'activation',
      details,
    });
    return actorId;
  }

  private async readAdaptiveEvents(
    from: Date,
    to: Date,
    actorId: string,
  ): Promise<AdaptiveEventsRead> {
    try {
      return { status: 'ok', events: await this.deps.adaptiveEvents(from, to, actorId) };
    } catch (error) {
      // The error names the failure only: no response content, no user data.
      logger.warn(
        { reason: error instanceof Error ? error.message : 'unknown' },
        'Adaptive activation events unavailable; serving quiz-only activation stats',
      );
      return { status: 'unavailable', events: [] };
    }
  }

  private async compute(
    weeks: number,
    now: Date,
    actorId: string,
  ): Promise<AdminActivationStatsDto> {
    const windows = trailingIsoWeeks(now, weeks);
    const first = windows[0];
    const last = windows[windows.length - 1];
    if (!first || !last) throw new Error('weeks must be at least 1');
    const from = first.start;
    const to = last.endExclusive;
    const adaptive = await this.readAdaptiveEvents(
      from,
      new Date(to.getTime() + ADAPTIVE_EVENTS_TAIL_MS),
      actorId,
    );
    const [aggregates, emailSends, guestWeeks, uploadCounters, funnelCounts] = await Promise.all([
      this.deps.stats.getActivationAggregates(from, to, adaptive.events),
      this.deps.activationEmail.getWeeklySends(from, to, adaptive.events),
      this.deps.guestFunnel.getWeeklyGuestFunnel(from, to),
      this.deps.uploads.listDaily(utcDay(from), utcDay(new Date(to.getTime() - 1))),
      this.deps.funnelCounts.getWeeklyCounts(from, to),
    ]);
    const rows = buildActivationWeeks(windows, aggregates, now, indexDraftFacts(adaptive.events));
    // Parse, not cast: the strict schema is what guarantees nothing but
    // aggregates leaves this service.
    return adminActivationStatsSchema.parse({
      generatedAt: now.toISOString(),
      timezone: 'UTC',
      definitions: ACTIVATION_DEFINITIONS,
      sources: { adaptive: adaptive.status },
      weeks: rows,
      activationEmail: { weeks: buildActivationEmailWeeks(windows, emailSends) },
      guestFunnel: { weeks: buildGuestFunnelWeeks(windows, guestWeeks) },
      uploads: { weeks: buildUploadWeeks(windows, uploadCounters) },
      topFunnel: { weeks: buildTopFunnelWeeks(windows, funnelCounts) },
    });
  }
}

function buildActivationWeeks(
  windows: ReturnType<typeof trailingIsoWeeks>,
  aggregates: AdminActivationAggregates,
  now: Date,
  draftFacts: DraftFactsByLearner,
): AdminActivationWeekDto[] {
  const cohorts = new Map(aggregates.cohorts.map((row) => [row.weekStart.getTime(), row]));
  const firsts = new Map(aggregates.firstAttempts.map((row) => [row.weekStart.getTime(), row]));
  const entries = new Map(aggregates.cohortEntries.map((row) => [row.weekStart.getTime(), row]));
  const afterSignIn = new Map(
    (aggregates.afterSignIn ?? []).map((row) => [row.weekStart.getTime(), row.learners]),
  );

  return windows.map((window) => {
    const key = window.start.getTime();
    const cohort = cohorts.get(key);
    const activated = cohort?.activated ?? 0;
    const final = now.getTime() >= window.endExclusive.getTime() + 14 * DAY_MS;
    const w1Retained = final ? (cohort?.w1Retained ?? 0) : null;
    const returnFinal = now.getTime() >= window.endExclusive.getTime() + 7 * DAY_MS;
    return {
      isoWeek: window.isoWeek,
      start: window.start.toISOString(),
      end: new Date(window.endExclusive.getTime() - 1).toISOString(),
      signups: cohort?.signups ?? 0,
      signedIn: cohort?.signedIn ?? 0,
      material: cohort?.material ?? 0,
      startedQuiz: cohort?.startedQuiz ?? 0,
      activated,
      activatedBy: cohort?.activatedBy ?? NO_COHORT_PATH,
      weeklyActivatedLearners: firsts.get(key)?.learners ?? 0,
      weeklyActivatedBy: firsts.get(key)?.activatedBy ?? NO_PATH,
      w1Retained,
      w1RetentionRate:
        w1Retained === null || activated === 0
          ? null
          : Math.round((w1Retained / activated) * 10_000) / 10_000,
      returnedWeek1: returnFinal ? (cohort?.returnedWeek1 ?? 0) : null,
      complete: final,
      activatedByEntry: entries.get(key)?.activatedByEntry ?? NO_ENTRY,
      blogPosts: entries.get(key)?.blogPosts ?? [],
      ...buildAfterSignInWeek(afterSignIn.get(key) ?? [], draftFacts),
    };
  });
}

/** One row per window, zeros where no guest attempt or opt-in happened (RIN-1711). */
function buildGuestFunnelWeeks(
  windows: ReturnType<typeof trailingIsoWeeks>,
  records: readonly GuestFunnelWeekRecord[],
): AdminActivationStatsDto['guestFunnel']['weeks'] {
  const byWeek = new Map(records.map((row) => [row.weekStart.getTime(), row]));
  return windows.map((window) => {
    const row = byWeek.get(window.start.getTime());
    return {
      isoWeek: window.isoWeek,
      guestCompleted: row?.guestCompleted ?? 0,
      guestClaimed7d: row?.guestClaimed7d ?? 0,
      reviewOptInFromGuest: row?.reviewOptInFromGuest ?? 0,
    };
  });
}

const TOP_UPLOAD_REJECTIONS = 10;

function utcDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function addCount(map: Map<string, number>, key: string, count: number): void {
  map.set(key, (map.get(key) ?? 0) + count);
}

function byCountThenKey(a: [string, number], b: [string, number]): number {
  return b[1] - a[1] || a[0].localeCompare(b[0]);
}

/** One row per window: refusals as top 10 ext x reason + other, office drafts by surface x ext (RIN-1785). */
function buildUploadWeeks(
  windows: ReturnType<typeof trailingIsoWeeks>,
  rows: readonly UploadCounterTotal[],
): AdminActivationStatsDto['uploads']['weeks'] {
  return windows.map((window) => {
    const fromDay = utcDay(window.start);
    const toDay = utcDay(new Date(window.endExclusive.getTime() - 1));
    const rejected = new Map<string, number>();
    const drafts = new Map<string, number>();
    for (const row of rows) {
      if (row.day < fromDay || row.day > toDay) continue;
      if (row.kind === 'file_rejected') addCount(rejected, `${row.ext} ${row.reason}`, row.count);
      else addCount(drafts, `${row.surface} ${row.ext}`, row.count);
    }
    const ranked = [...rejected].sort(byCountThenKey);
    const uploadRejections = ranked.slice(0, TOP_UPLOAD_REJECTIONS).map(([key, count]) => {
      const [ext = 'other', reason = 'other'] = key.split(' ');
      return { ext, reason, count };
    });
    const rest = ranked.slice(TOP_UPLOAD_REJECTIONS).reduce((sum, [, count]) => sum + count, 0);
    if (rest > 0) uploadRejections.push({ ext: 'other', reason: 'other', count: rest });
    const officeDrafts = [...drafts].sort(byCountThenKey).map(([key, count]) => {
      const [surface = 'other', ext = 'other'] = key.split(' ');
      return { surface, ext, count };
    });
    return { isoWeek: window.isoWeek, uploadRejections, officeDrafts };
  });
}

const NO_EMAIL: ActivationEmailCounts = { sent: 0, clicked: 0, activatedWithin7d: 0 };

function addEmailCounts(
  total: ActivationEmailCounts,
  row: ActivationEmailCounts,
): ActivationEmailCounts {
  return {
    sent: total.sent + row.sent,
    clicked: total.clicked + row.clicked,
    activatedWithin7d: total.activatedWithin7d + row.activatedWithin7d,
  };
}

/** One row per window, zeros where nothing was sent; totals are the trigger sums. */
function buildActivationEmailWeeks(
  windows: ReturnType<typeof trailingIsoWeeks>,
  sends: readonly ActivationEmailWeekRecord[],
): ActivationEmailWeekDto[] {
  return windows.map((window) => {
    const key = window.start.getTime();
    const byTrigger = { '24h': NO_EMAIL, backfill: NO_EMAIL };
    for (const row of sends) {
      if (row.weekStart.getTime() !== key) continue;
      byTrigger[row.trigger] = addEmailCounts(byTrigger[row.trigger], row);
    }
    return {
      isoWeek: window.isoWeek,
      ...addEmailCounts(byTrigger['24h'], byTrigger.backfill),
      byTrigger,
    };
  });
}
