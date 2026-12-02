import { beforeEach, describe, expect, it, vi } from 'vitest';

const { fetchApiDataMock } = vi.hoisted(() => ({ fetchApiDataMock: vi.fn() }));

vi.mock('@/lib/api/client', () => ({ fetchApiData: fetchApiDataMock }));

import {
  fetchActivationFunnelViewModel,
  fetchActivationSourceRows,
} from '@/features/admin/stats/api/admin-stats-api';

function week(isoWeek: string, start: string, end: string, returnedWeek1: number | null) {
  return {
    isoWeek,
    start,
    end,
    signups: 3,
    signedIn: 2,
    material: 2,
    startedQuiz: 2,
    activated: 1,
    returnedWeek1,
  };
}

/** A topFunnel week: only the fields the view model reads are non-empty. */
function topWeek(isoWeek: string, pageLoads: number, guestStarts: number) {
  return {
    isoWeek,
    pageLoads,
    byRouteGroup: {},
    byUtmSource: [],
    byReferrerType: {},
    guestDraftsStarted: { total: guestStarts, bySource: {}, trimmed: 0, byUtmSource: [] },
  };
}

function guestWeek(isoWeek: string, guestCompleted: number) {
  return { isoWeek, guestCompleted, guestClaimed7d: 0, reviewOptInFromGuest: 0 };
}

describe('fetchActivationFunnelViewModel', () => {
  beforeEach(() => fetchApiDataMock.mockReset());

  it('asks for 8 weeks, puts the newest first and marks the week that contains generatedAt', async () => {
    fetchApiDataMock.mockResolvedValue({
      generatedAt: '2026-11-05T15:00:00.000Z',
      sources: { adaptive: 'unavailable' },
      weeks: [
        week('2026-W44', '2026-10-26T00:00:00.000Z', '2026-11-01T23:59:59.999Z', null),
        week('2026-W45', '2026-11-02T00:00:00.000Z', '2026-11-08T23:59:59.999Z', null),
      ],
      activationEmail: {
        weeks: [
          {
            isoWeek: '2026-W44',
            sent: 5,
            clicked: 1,
            activatedWithin7d: 2,
            byTrigger: {
              '24h': { sent: 4, clicked: 1, activatedWithin7d: 2 },
              backfill: { sent: 1, clicked: 0, activatedWithin7d: 0 },
            },
          },
          {
            isoWeek: '2026-W45',
            sent: 0,
            clicked: 0,
            activatedWithin7d: 0,
            byTrigger: {
              '24h': { sent: 0, clicked: 0, activatedWithin7d: 0 },
              backfill: { sent: 0, clicked: 0, activatedWithin7d: 0 },
            },
          },
        ],
      },
      uploads: {
        weeks: [
          {
            isoWeek: '2026-W44',
            uploadRejections: [{ ext: 'docx', reason: 'wrong_type', count: 5 }],
            officeDrafts: [{ surface: 'create_pdf', ext: 'docx', count: 1 }],
          },
          { isoWeek: '2026-W45', uploadRejections: [], officeDrafts: [] },
        ],
      },
      guestFunnel: { weeks: [guestWeek('2026-W44', 4), guestWeek('2026-W45', 1)] },
      topFunnel: { weeks: [topWeek('2026-W44', 0, 0), topWeek('2026-W45', 0, 0)] },
    });

    const result = await fetchActivationFunnelViewModel();

    expect(fetchApiDataMock.mock.calls[0]?.[0]).toBe('/api/admin/stats/activation?weeks=8');
    expect(result.adaptiveAvailable).toBe(false);
    expect(result.weeks.map((row) => [row.isoWeek, row.monday, row.inProgress])).toEqual([
      ['2026-W45', '2026-11-02', true],
      ['2026-W44', '2026-10-26', false],
    ]);
    expect(Object.keys(result.weeks[0] ?? {})).not.toContain('material');
    expect(result.emailWeeks).toEqual([
      {
        isoWeek: '2026-W45',
        monday: '2026-11-02',
        sent: 0,
        sentDay1: 0,
        sentBackfill: 0,
        clicked: 0,
        activatedWithin7d: 0,
        inProgress: true,
      },
      {
        isoWeek: '2026-W44',
        monday: '2026-10-26',
        sent: 5,
        sentDay1: 4,
        sentBackfill: 1,
        clicked: 1,
        activatedWithin7d: 2,
        inProgress: false,
      },
    ]);
    expect(result.uploadWeeks).toEqual([
      {
        isoWeek: '2026-W45',
        monday: '2026-11-02',
        rejections: [],
        officeDrafts: [],
        inProgress: true,
      },
      {
        isoWeek: '2026-W44',
        monday: '2026-10-26',
        rejections: [{ ext: 'docx', reason: 'wrong_type', count: 5 }],
        officeDrafts: [{ surface: 'create_pdf', ext: 'docx', count: 1 }],
        inProgress: false,
      },
    ]);
  });

  it('maps the after-sign-in stages, and null for a week cached before the field existed (RIN-1957)', async () => {
    const afterSignIn = {
      draftReady: 1,
      draftFailed: 2,
      draftInProgress: 0,
      openedQuizNoSubmit: 1,
      noAction: 3,
    };
    fetchApiDataMock.mockResolvedValue({
      generatedAt: '2026-11-05T15:00:00.000Z',
      sources: { adaptive: 'ok' },
      weeks: [
        week('2026-W44', '2026-10-26T00:00:00.000Z', '2026-11-01T23:59:59.999Z', 1),
        {
          ...week('2026-W45', '2026-11-02T00:00:00.000Z', '2026-11-08T23:59:59.999Z', null),
          afterSignIn,
          draftFailedBySource: [{ source: 'pdf', reason: 'ocr_failed', count: 2 }],
        },
      ],
      guestFunnel: { weeks: [guestWeek('2026-W45', 2)] },
      activationEmail: { weeks: [] },
      uploads: { weeks: [] },
    });

    const result = await fetchActivationFunnelViewModel();

    expect(result.weeks[0]?.afterSignIn).toEqual(afterSignIn);
    expect(result.weeks[0]?.draftFailedBySource).toEqual([
      { source: 'pdf', reason: 'ocr_failed', count: 2 },
    ]);
    expect(result.weeks[1]?.afterSignIn).toBeNull();
    expect(result.weeks[1]?.draftFailedBySource).toEqual([]);
    expect(result.visitWeeks[0]).toMatchObject({ counted: false, guestCompleted: 2 });
  });
});

describe('fetchActivationFunnelViewModel visitWeeks (RIN-1954)', () => {
  beforeEach(() => fetchApiDataMock.mockReset());

  it('joins visits, guest starts, guest completed and signups per week, newest first', async () => {
    fetchApiDataMock.mockResolvedValue({
      generatedAt: '2026-11-12T15:00:00.000Z',
      sources: { adaptive: 'ok' },
      weeks: [
        week('2026-W44', '2026-10-26T00:00:00.000Z', '2026-11-01T23:59:59.999Z', 1),
        week('2026-W45', '2026-11-02T00:00:00.000Z', '2026-11-08T23:59:59.999Z', 1),
        week('2026-W46', '2026-11-09T00:00:00.000Z', '2026-11-15T23:59:59.999Z', null),
      ],
      activationEmail: { weeks: [] },
      uploads: { weeks: [] },
      guestFunnel: {
        weeks: [guestWeek('2026-W44', 2), guestWeek('2026-W45', 5), guestWeek('2026-W46', 0)],
      },
      topFunnel: {
        weeks: [topWeek('2026-W44', 0, 0), topWeek('2026-W45', 120, 8), topWeek('2026-W46', 0, 0)],
      },
    });

    const { visitWeeks } = await fetchActivationFunnelViewModel();

    expect(visitWeeks).toEqual([
      {
        isoWeek: '2026-W46',
        monday: '2026-11-09',
        // After the first counted week a 0 is a real 0, not "not counted yet".
        counted: true,
        pageLoads: 0,
        guestStarts: 0,
        guestCompleted: 0,
        signups: 3,
        inProgress: true,
      },
      {
        isoWeek: '2026-W45',
        monday: '2026-11-02',
        counted: true,
        pageLoads: 120,
        guestStarts: 8,
        guestCompleted: 5,
        signups: 3,
        inProgress: false,
      },
      {
        isoWeek: '2026-W44',
        monday: '2026-10-26',
        counted: false,
        pageLoads: 0,
        guestStarts: 0,
        guestCompleted: 2,
        signups: 3,
        inProgress: false,
      },
    ]);
  });
});

describe('fetchActivationSourceRows', () => {
  beforeEach(() => fetchApiDataMock.mockReset());

  function segments(
    counts: Record<string, [signups: number, startedQuiz: number, activated: number]>,
  ) {
    return Object.fromEntries(
      Object.entries(counts).map(([key, [signups, startedQuiz, activated]]) => [
        key,
        { signups, startedQuiz, activated },
      ]),
    );
  }

  it('asks for the same 8 weeks by source and maps newest week first with catch-alls last', async () => {
    fetchApiDataMock.mockResolvedValue({
      by: 'source',
      segments: ['google', 'facebook', 'search', 'unknown', 'other'],
      weeks: [
        {
          isoWeek: '2026-W44',
          start: '2026-10-26T00:00:00.000Z',
          end: '2026-11-01T23:59:59.999Z',
          complete: true,
          segments: segments({ unknown: [2, 1, 0], search: [3, 2, 1], google: [0, 0, 0] }),
        },
        {
          isoWeek: '2026-W45',
          start: '2026-11-02T00:00:00.000Z',
          end: '2026-11-08T23:59:59.999Z',
          complete: false,
          segments: segments({
            other: [1, 0, 0],
            facebook: [2, 1, 0],
            google: [6, 4, 2],
            unknown: [4, 2, 1],
          }),
        },
      ],
    });

    const rows = await fetchActivationSourceRows();

    expect(fetchApiDataMock.mock.calls[0]?.[0]).toBe(
      '/api/admin/stats/activation?weeks=8&by=source',
    );
    expect(rows.map((row) => [row.isoWeek, row.source, row.signups])).toEqual([
      ['2026-W45', 'google', 6],
      ['2026-W45', 'facebook', 2],
      ['2026-W45', 'unknown', 4],
      ['2026-W45', 'other', 1],
      ['2026-W44', 'search', 3],
      ['2026-W44', 'unknown', 2],
    ]);
    expect(rows[0]).toEqual({
      isoWeek: '2026-W45',
      monday: '2026-11-02',
      source: 'google',
      signups: 6,
      startedQuiz: 4,
      activated: 2,
      inProgress: true,
    });
    expect(rows.at(-1)?.inProgress).toBe(false);
  });

  it('returns no rows when nobody signed up', async () => {
    fetchApiDataMock.mockResolvedValue({
      by: 'source',
      segments: [],
      weeks: [
        {
          isoWeek: '2026-W45',
          start: '2026-11-02T00:00:00.000Z',
          end: '2026-11-08T23:59:59.999Z',
          complete: false,
          segments: {},
        },
      ],
    });

    expect(await fetchActivationSourceRows()).toEqual([]);
  });
});
