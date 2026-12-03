import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { FunnelWeekCount } from '@/interfaces/repositories/IFunnelCountRepository';
import { ActivationStatsService } from '@/services/admin/ActivationStatsService';

const { holder, authMock } = vi.hoisted(() => ({
  holder: { service: undefined as unknown },
  authMock: vi.fn(),
}));

vi.mock('@/auth', () => ({ auth: authMock }));
vi.mock('@/lib/logger', () => ({
  logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/admin-factory', () => ({
  getActivationStatsService: () => holder.service,
}));

import { GET } from '@/app/api/admin/stats/activation/route';

const TOKEN = 'fake-analytics-token-0123456789abcdef';
const routeContext = { params: Promise.resolve({}) };
const NOW = new Date('2026-11-04T12:00:00.000Z'); // Wednesday of 2026-W45
const W43 = new Date('2026-10-19T00:00:00.000Z');
const W44 = new Date('2026-10-26T00:00:00.000Z');
const W45 = new Date('2026-11-02T00:00:00.000Z');

function pageLoad(
  weekStart: Date,
  routeGroup: string,
  utmSource: string,
  referrerType: string,
  count: number,
): FunnelWeekCount {
  return {
    weekStart,
    kind: 'page_load',
    routeGroup,
    locale: 'vi',
    utmSource,
    referrerType,
    source: '',
    count,
  };
}

function draft(weekStart: Date, source: string, utmSource: string, count: number): FunnelWeekCount {
  return {
    weekStart,
    kind: 'guest_draft_started',
    routeGroup: '',
    locale: '',
    utmSource,
    referrerType: '',
    source,
    count,
  };
}

function quizStep(
  weekStart: Date,
  kind: 'guest_quiz_start' | 'guest_quiz_halfway',
  entry: string,
  count: number,
): FunnelWeekCount {
  return {
    weekStart,
    kind,
    routeGroup: '',
    locale: '',
    utmSource: '',
    referrerType: '',
    source: entry,
    count,
  };
}

const NO_ENTRIES = {
  landing: 0,
  quiz_landing: 0,
  hub: 0,
  blog: 0,
  draft_failed: 0,
  none: 0,
  other: 0,
};

/** W44 and W45 counted, W43 before the counter shipped. */
const COUNTS: FunnelWeekCount[] = [
  pageLoad(W44, 'home', 'none', 'direct', 40),
  pageLoad(W44, 'try_pdf', 'threads', 'social', 7),
  pageLoad(W44, 'blog', 'none', 'search', 3),
  pageLoad(W44, 'auth', 'none', 'direct', 2),
  draft(W44, 'pdf', 'threads', 2),
  draft(W44, 'text', 'none', 1),
  // A PDF trimmed in the browser (RIN-2073): a pdf draft, also counted as trimmed.
  draft(W44, 'pdf_trimmed', 'threads', 1),
  quizStep(W44, 'guest_quiz_start', 'landing', 9),
  quizStep(W44, 'guest_quiz_start', 'none', 4),
  quizStep(W44, 'guest_quiz_start', 'other', 1),
  quizStep(W44, 'guest_quiz_halfway', 'landing', 5),
  quizStep(W44, 'guest_quiz_halfway', 'none', 2),
  // Twelve utm_source values in W45: the top 10 are kept, the last two summed as other.
  ...Array.from({ length: 12 }, (_, index) =>
    pageLoad(W45, 'quiz_public', `src${String(index).padStart(2, '0')}`, 'referral', 20 - index),
  ),
];

function makeService(counts: FunnelWeekCount[]) {
  const funnelCounts = { getWeeklyCounts: vi.fn().mockResolvedValue(counts) };
  const service = new ActivationStatsService({
    stats: {
      getActivationAggregates: vi
        .fn()
        .mockResolvedValue({ cohorts: [], firstAttempts: [], cohortEntries: [] }),
    },
    segments: { getActivationSegments: vi.fn().mockResolvedValue([]) },
    activationEmail: { getWeeklySends: vi.fn().mockResolvedValue([]) },
    guestFunnel: { getWeeklyGuestFunnel: vi.fn().mockResolvedValue([]) },
    uploads: { listDaily: vi.fn().mockResolvedValue([]) },
    funnelCounts,
    audit: { record: vi.fn().mockResolvedValue(undefined) },
    adaptiveEvents: vi.fn().mockResolvedValue([]),
    now: () => NOW,
  });
  return { service, funnelCounts };
}

function get(path: string, authorization?: string): Promise<Response> {
  return GET(
    new NextRequest(`http://localhost${path}`, {
      headers: authorization === undefined ? {} : { authorization },
    }),
    routeContext,
  );
}

async function topFunnelWeeks(weeks: number) {
  const response = await get(`/api/admin/stats/activation?weeks=${weeks}`, `Bearer ${TOKEN}`);
  expect(response.status).toBe(200);
  const body = await response.json();
  return { weeks: body.data.topFunnel.weeks, definitions: body.data.definitions };
}

describe('GET /api/admin/stats/activation topFunnel (RIN-1954)', () => {
  let funnelCounts: ReturnType<typeof makeService>['funnelCounts'];

  beforeEach(() => {
    vi.stubEnv('ANALYTICS_READ_TOKEN', TOKEN);
    authMock.mockResolvedValue(null);
    const made = makeService(COUNTS);
    holder.service = made.service;
    funnelCounts = made.funnelCounts;
  });
  afterEach(() => vi.unstubAllEnvs());

  it('reads the window with one repository call and returns one entry per week', async () => {
    const { weeks } = await topFunnelWeeks(3);
    expect(funnelCounts.getWeeklyCounts).toHaveBeenCalledTimes(1);
    expect(funnelCounts.getWeeklyCounts).toHaveBeenCalledWith(
      W43,
      new Date('2026-11-09T00:00:00.000Z'),
    );
    expect(weeks.map((week: { isoWeek: string }) => week.isoWeek)).toEqual([
      '2026-W43',
      '2026-W44',
      '2026-W45',
    ]);
  });

  it('sums a week by route group, utm_source, referrer type and guest draft source', async () => {
    const { weeks } = await topFunnelWeeks(3);
    expect(weeks[1]).toEqual({
      isoWeek: '2026-W44',
      pageLoads: 52,
      byRouteGroup: {
        home: 40,
        try_hub: 0,
        try_pdf: 7,
        try_photo: 0,
        try_text: 0,
        try_slides: 0,
        try_play: 0,
        quiz_public: 0,
        quiz_subpage: 0,
        blog: 3,
        topic_hub: 0,
        explore: 0,
        premium: 0,
        login: 0,
        register: 0,
        auth_flow: 0,
        dashboard: 0,
        start: 0,
        create: 0,
        personalized: 0,
        library: 0,
        account: 0,
        static: 0,
        admin: 0,
        other: 0,
        auth: 2,
      },
      byUtmSource: [
        { utmSource: 'none', count: 45 },
        { utmSource: 'threads', count: 7 },
      ],
      byReferrerType: { direct: 42, internal: 0, search: 3, social: 7, referral: 0 },
      guestDraftsStarted: {
        total: 4,
        bySource: { pdf: 3, text: 1, image: 0 },
        trimmed: 1,
        byUtmSource: [
          { utmSource: 'threads', count: 3 },
          { utmSource: 'none', count: 1 },
        ],
      },
      guestQuizStarts: {
        total: 14,
        halfway: 7,
        byEntry: { ...NO_ENTRIES, landing: 9, none: 4, other: 1 },
      },
    });
  });

  it('keeps the top 10 utm_source values and sums the rest as other', async () => {
    const { weeks } = await topFunnelWeeks(3);
    const rows = weeks[2].byUtmSource;
    expect(rows).toHaveLength(11);
    expect(rows[0]).toEqual({ utmSource: 'src00', count: 20 });
    expect(rows[9]).toEqual({ utmSource: 'src09', count: 11 });
    expect(rows[10]).toEqual({ utmSource: 'other', count: 10 + 9 });
    expect(weeks[2].pageLoads).toBe(
      rows.reduce((sum: number, row: { count: number }) => sum + row.count, 0),
    );
  });

  it('reads 0 for weeks before the counter shipped', async () => {
    const { weeks } = await topFunnelWeeks(3);
    expect(weeks[0]).toMatchObject({
      isoWeek: '2026-W43',
      pageLoads: 0,
      byUtmSource: [],
      guestDraftsStarted: {
        total: 0,
        bySource: { pdf: 0, text: 0, image: 0 },
        trimmed: 0,
        byUtmSource: [],
      },
      guestQuizStarts: { total: 0, halfway: 0, byEntry: NO_ENTRIES },
    });
    expect(Object.values(weeks[0].byRouteGroup).every((count) => count === 0)).toBe(true);
    expect(Object.keys(weeks[0].byRouteGroup)).toEqual(Object.keys(weeks[1].byRouteGroup));
  });

  it('defines every new field, with the exclusions and the lower bound', async () => {
    const { definitions, weeks } = await topFunnelWeeks(1);
    for (const key of [
      'topFunnel',
      'pageLoads',
      'byRouteGroup',
      'byUtmSource',
      'byReferrerType',
      'guestDraftsStarted',
      'guestQuizStarts',
      'guestQuizHalfway',
    ]) {
      expect(definitions[key]).toEqual(expect.any(String));
    }
    expect(definitions.pageLoads).toMatch(/lower bound/);
    expect(definitions.pageLoads).toMatch(/bots/);
    expect(definitions.pageLoads).toMatch(/prefetch/);
    expect(definitions.pageLoads).toMatch(/RSC/);
    expect(definitions.pageLoads).toMatch(/static assets/);
    expect(definitions.pageLoads).toMatch(/\/api/);
    for (const group of Object.keys(weeks[0].byRouteGroup)) {
      expect(definitions.byRouteGroup).toContain(`${group} (`);
    }
    expect(definitions.byRouteGroup).toMatch(/auth \(legacy/);
    expect(definitions.topFunnel).toMatch(/earlier weeks read 0/);
    expect(definitions.byUtmSource).toMatch(/top 10/i);
    expect(definitions.guestDraftsStarted).toMatch(/trimmed/);
    expect(definitions.guestDraftsStarted).toMatch(/more than 10 pages/);
    expect(definitions.guestQuizStarts).toMatch(/first answer/);
    expect(definitions.guestQuizStarts).toMatch(/earlier weeks read 0/);
    expect(definitions.guestQuizHalfway).toMatch(/ceil\(n\/2\)/);
  });

  it('serves an admin session too and nobody else', async () => {
    expect((await get('/api/admin/stats/activation')).status).toBe(401);
    authMock.mockResolvedValue({ user: { id: 'user-1', email: 'u@example.com', role: 'user' } });
    expect((await get('/api/admin/stats/activation')).status).toBe(403);
    expect(funnelCounts.getWeeklyCounts).not.toHaveBeenCalled();
    authMock.mockResolvedValue({ user: { id: 'admin-1', email: 'a@example.com', role: 'admin' } });
    const response = await get('/api/admin/stats/activation?weeks=2');
    expect(response.status).toBe(200);
    expect((await response.json()).data.topFunnel.weeks).toHaveLength(2);
  });
});
