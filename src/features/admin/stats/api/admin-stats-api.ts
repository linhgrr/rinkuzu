import type {
  AdminActivationBreakdownDto,
  AdminActivationStatsDto,
  AdminActivationWeekDto,
  AdminStatsDto,
  AdminActivityStatsListDto,
  AdminCreatorStatsListDto,
  AdminGrowthTrendsDto,
} from '@/dtos/admin-stats';
import { fetchApiData } from '@/lib/api/client';
import {
  toAdminGrowthTrendsViewModel,
  toAdminStatsViewModel,
} from '@/features/admin/stats/mappers/admin-stats.mapper';
import { toStatsModalResultViewModel } from '@/features/admin/stats/mappers/stats-modal.mapper';
import type {
  ActivationFunnelViewModel,
  ActivationFunnelWeekViewModel,
  ActivationSourceRowViewModel,
  AdminGrowthPeriodViewModel,
  AdminGrowthTrendsViewModel,
  AdminStatsViewModel,
  VisitFunnelWeekViewModel,
} from '@/features/admin/stats/types/admin-stats-view-model';
import type {
  FetchStatsModalInput,
  StatsModalResultViewModel,
} from '@/features/admin/stats/types/stats-modal-view-model';

export async function fetchAdminStatsViewModel(): Promise<AdminStatsViewModel> {
  const data = await fetchApiData<AdminStatsDto>('/api/admin/stats');
  return toAdminStatsViewModel(data);
}

type StatsModalPayloadDto = AdminCreatorStatsListDto | AdminActivityStatsListDto;

export async function fetchStatsModalViewModel(
  input: FetchStatsModalInput,
): Promise<StatsModalResultViewModel> {
  const params = new URLSearchParams({
    page: input.page.toString(),
    limit: input.limit.toString(),
    ...(input.search ? { search: input.search } : {}),
    ...(input.sortBy ? { sortBy: input.sortBy } : {}),
    sortOrder: input.sortOrder,
  });
  const separator = input.apiEndpoint.includes('?') ? '&' : '?';
  const payload = await fetchApiData<StatsModalPayloadDto>(
    `${input.apiEndpoint}${separator}${params}`,
  );
  return toStatsModalResultViewModel(input.type, payload);
}

export async function fetchGrowthTrendsViewModel(
  days: AdminGrowthPeriodViewModel,
): Promise<AdminGrowthTrendsViewModel> {
  const dto = await fetchApiData<AdminGrowthTrendsDto>(`/api/admin/stats/growth?days=${days}`);
  return toAdminGrowthTrendsViewModel(dto);
}

/** A response cached before RIN-1956 has neither field: read both as optional. */
type AfterSignInFields = Partial<
  Pick<AdminActivationWeekDto, 'afterSignIn' | 'draftFailedBySource'>
>;

/** Older activation responses can lack the visit counters added by RIN-1954. */
type ActivationFunnelDto = Omit<AdminActivationStatsDto, 'topFunnel'> & {
  topFunnel?: AdminActivationStatsDto['topFunnel'];
};

function afterSignInOf(
  week: AfterSignInFields,
): Pick<ActivationFunnelWeekViewModel, 'afterSignIn' | 'draftFailedBySource'> {
  return {
    afterSignIn: week.afterSignIn ?? null,
    draftFailedBySource: week.draftFailedBySource ?? [],
  };
}

export async function fetchActivationFunnelViewModel(
  signal?: AbortSignal,
): Promise<ActivationFunnelViewModel> {
  const dto = await fetchApiData<ActivationFunnelDto>('/api/admin/stats/activation?weeks=8', {
    cache: 'no-store',
    ...(signal ? { signal } : {}),
  });
  const now = Date.parse(dto.generatedAt);
  const inProgress = (start: string, end: string) =>
    Date.parse(start) <= now && now <= Date.parse(end);
  const bounds = new Map(dto.weeks.map((week) => [week.isoWeek, week]));
  return {
    adaptiveAvailable: dto.sources.adaptive === 'ok',
    emailWeeks: dto.activationEmail.weeks
      .flatMap((email) => {
        const week = bounds.get(email.isoWeek);
        if (!week) return [];
        return [
          {
            isoWeek: email.isoWeek,
            monday: week.start.slice(0, 10),
            sent: email.sent,
            sentDay1: email.byTrigger['24h'].sent,
            sentBackfill: email.byTrigger.backfill.sent,
            clicked: email.clicked,
            activatedWithin7d: email.activatedWithin7d,
            inProgress: inProgress(week.start, week.end),
          },
        ];
      })
      .reverse(),
    uploadWeeks: dto.uploads.weeks
      .flatMap((upload) => {
        const week = bounds.get(upload.isoWeek);
        if (!week) return [];
        return [
          {
            isoWeek: upload.isoWeek,
            monday: week.start.slice(0, 10),
            rejections: upload.uploadRejections,
            officeDrafts: upload.officeDrafts,
            inProgress: inProgress(week.start, week.end),
          },
        ];
      })
      .reverse(),
    visitWeeks: toVisitWeeks(dto, inProgress),
    weeks: dto.weeks
      .map((week) => ({
        isoWeek: week.isoWeek,
        monday: week.start.slice(0, 10),
        signups: week.signups,
        signedIn: week.signedIn,
        startedQuiz: week.startedQuiz,
        activated: week.activated,
        returnedWeek1: week.returnedWeek1,
        inProgress: inProgress(week.start, week.end),
        ...afterSignInOf(week),
      }))
      .reverse(),
  };
}

/** Visits, guest starts, guest completed and signups per week, newest first (RIN-1954). */
function toVisitWeeks(
  dto: ActivationFunnelDto,
  inProgress: (start: string, end: string) => boolean,
): VisitFunnelWeekViewModel[] {
  const guest = new Map(dto.guestFunnel.weeks.map((week) => [week.isoWeek, week.guestCompleted]));
  const visits = new Map((dto.topFunnel?.weeks ?? []).map((week) => [week.isoWeek, week]));
  const firstCounted = dto.weeks.findIndex(
    (week) => (visits.get(week.isoWeek)?.pageLoads ?? 0) > 0,
  );
  return dto.weeks
    .map((week, index) => {
      const top = visits.get(week.isoWeek);
      return {
        isoWeek: week.isoWeek,
        monday: week.start.slice(0, 10),
        counted: firstCounted !== -1 && index >= firstCounted,
        pageLoads: top?.pageLoads ?? 0,
        guestStarts: top?.guestDraftsStarted.total ?? 0,
        guestCompleted: guest.get(week.isoWeek) ?? 0,
        signups: week.signups,
        inProgress: inProgress(week.start, week.end),
      };
    })
    .reverse();
}

/** The unknown and other keys are catch-alls: they sort after the named sources of a week. */
const LAST_SOURCES = ['unknown', 'other'];

function sourceRank(key: string): number {
  const index = LAST_SOURCES.indexOf(key);
  return index === -1 ? 0 : index + 1;
}

/** Signups by source for the same 8 weeks, newest week first (RIN-1761). */
export async function fetchActivationSourceRows(
  signal?: AbortSignal,
): Promise<ActivationSourceRowViewModel[]> {
  const dto = await fetchApiData<AdminActivationBreakdownDto>(
    '/api/admin/stats/activation?weeks=8&by=source',
    { cache: 'no-store', ...(signal ? { signal } : {}) },
  );
  return [...dto.weeks].reverse().flatMap((week) =>
    Object.entries(week.segments)
      .filter(([, counts]) => counts.signups > 0)
      .sort(
        ([a, x], [b, y]) =>
          sourceRank(a) - sourceRank(b) || y.signups - x.signups || a.localeCompare(b),
      )
      .map(([source, counts]) => ({
        isoWeek: week.isoWeek,
        monday: week.start.slice(0, 10),
        source,
        signups: counts.signups,
        startedQuiz: counts.startedQuiz ?? 0,
        activated: counts.activated,
        inProgress: !week.complete,
      })),
  );
}
