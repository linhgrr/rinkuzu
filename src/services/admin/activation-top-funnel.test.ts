import { describe, expect, it } from 'vitest';

import type { FunnelWeekCount } from '@/interfaces/repositories/IFunnelCountRepository';
import { trailingIsoWeeks } from '@/lib/analytics/iso-week';
import { buildTopFunnelWeeks } from '@/services/admin/activation-top-funnel';

const NOW = new Date('2026-11-04T12:00:00.000Z'); // 2026-W45
const W45 = new Date('2026-11-02T00:00:00.000Z');

function row(overrides: Partial<FunnelWeekCount>): FunnelWeekCount {
  return {
    weekStart: W45,
    kind: 'page_load',
    routeGroup: 'home',
    locale: 'en',
    utmSource: 'none',
    referrerType: 'direct',
    source: '',
    count: 1,
    ...overrides,
  };
}

function week(rows: FunnelWeekCount[]) {
  const [only] = buildTopFunnelWeeks(trailingIsoWeeks(NOW, 1), rows);
  if (!only) throw new Error('expected one week');
  return only;
}

describe('buildTopFunnelWeeks (RIN-1954)', () => {
  it('counts a route group this build does not know as other', () => {
    const built = week([row({ routeGroup: 'future_group', count: 4 })]);
    expect(built.pageLoads).toBe(4);
    expect(built.byRouteGroup['other']).toBe(4);
    expect(built.byRouteGroup).not.toHaveProperty('future_group');
  });

  it('keeps only listed referrer types and draft sources', () => {
    const built = week([
      row({ referrerType: 'unknown_type', count: 2 }),
      row({ kind: 'guest_draft_started', source: 'unknown_source', count: 3 }),
    ]);
    expect(built.pageLoads).toBe(2);
    expect(built.byReferrerType).not.toHaveProperty('unknown_type');
    expect(Object.values(built.byReferrerType).every((count) => count === 0)).toBe(true);
    expect(built.guestDraftsStarted.total).toBe(3);
    expect(built.guestDraftsStarted.bySource).toEqual({ pdf: 0, text: 0, image: 0 });
  });

  it('orders utm sources of equal count by name and folds unsafe values into other', () => {
    const built = week([
      row({ utmSource: 'zeta', count: 5 }),
      row({ utmSource: 'alpha', count: 5 }),
      row({ utmSource: 'Bad Value!', count: 1 }),
      row({ kind: 'guest_draft_started', source: 'pdf', utmSource: 'x'.repeat(41), count: 2 }),
    ]);
    expect(built.byUtmSource).toEqual([
      { utmSource: 'alpha', count: 5 },
      { utmSource: 'zeta', count: 5 },
      { utmSource: 'other', count: 1 },
    ]);
    expect(built.guestDraftsStarted.byUtmSource).toEqual([{ utmSource: 'other', count: 2 }]);
  });

  it('returns zeros for a week with no counts', () => {
    const built = week([row({ weekStart: new Date('2026-10-26T00:00:00.000Z'), count: 9 })]);
    expect(built.pageLoads).toBe(0);
    expect(built.byUtmSource).toEqual([]);
    expect(built.guestDraftsStarted.total).toBe(0);
    expect(built.guestDraftsStarted.trimmed).toBe(0);
  });

  it('counts a trimmed PDF draft as pdf and as trimmed (RIN-2073)', () => {
    const built = week([
      row({ kind: 'guest_draft_started', source: 'pdf', count: 2 }),
      row({ kind: 'guest_draft_started', source: 'pdf_trimmed', count: 3 }),
      row({ kind: 'guest_draft_started', source: 'text', count: 1 }),
    ]);
    expect(built.guestDraftsStarted.total).toBe(6);
    expect(built.guestDraftsStarted.bySource).toEqual({ pdf: 5, text: 1, image: 0 });
    expect(built.guestDraftsStarted.trimmed).toBe(3);
  });

  it('builds guestQuizStarts from start and halfway rows, every entry listed (RIN-2076)', () => {
    const built = week([
      row({ kind: 'guest_quiz_start', source: 'hub', count: 3 }),
      row({ kind: 'guest_quiz_start', source: 'blog', count: 2 }),
      row({ kind: 'guest_quiz_start', source: 'future_entry', count: 1 }),
      row({ kind: 'guest_quiz_halfway', source: 'hub', count: 2 }),
    ]);
    expect(built.pageLoads).toBe(0);
    expect(built.guestDraftsStarted.total).toBe(0);
    expect(built.guestQuizStarts).toEqual({
      total: 6,
      halfway: 2,
      byEntry: {
        landing: 0,
        quiz_landing: 0,
        hub: 3,
        blog: 2,
        draft_failed: 0,
        none: 0,
        other: 1,
      },
    });
  });

  it('reads zero guest quiz starts in a week with none', () => {
    const built = week([row({ count: 5 })]);
    expect(built.guestQuizStarts.total).toBe(0);
    expect(built.guestQuizStarts.halfway).toBe(0);
    expect(Object.values(built.guestQuizStarts.byEntry)).toEqual([0, 0, 0, 0, 0, 0, 0]);
  });
});
