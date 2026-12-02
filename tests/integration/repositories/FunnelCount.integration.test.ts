import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { FunnelCountEntry } from '@/lib/analytics/funnel-counter/aggregator';
import connectDB from '@/lib/mongoose';
import { FunnelDailyCount } from '@/models/FunnelDailyCount';
import { FunnelCountRepository } from '@/repositories/FunnelCountRepository';
import { integrationDatabaseUri } from '../../setup/integration-db';

const PAGE = {
  kind: 'page_load',
  routeGroup: 'blog',
  locale: 'vi',
  utmSource: 'threads',
  referrerType: 'social',
  source: '',
} as const;
const DRAFT = {
  kind: 'guest_draft_started',
  routeGroup: '',
  locale: '',
  utmSource: 'none',
  referrerType: '',
  source: 'pdf',
} as const;

/** RIN-1953: daily funnel counts are `$inc`-upserted and read back per ISO week. */
describe('FunnelCountRepository', () => {
  const repository = new FunnelCountRepository();
  // 2026-11-02 is a Monday; 2026-11-08 the Sunday after it.
  const entry = (day: string, base: Omit<FunnelCountEntry, 'day' | 'count'>, count: number) => ({
    ...base,
    day,
    count,
  });

  beforeAll(async () => {
    process.env['MONGODB_URI'] = integrationDatabaseUri();
    await connectDB();
    await FunnelDailyCount.createIndexes(); // autoIndex is off; production uses the index contract
    await FunnelDailyCount.deleteMany({});
  }, 15_000);

  afterAll(async () => {
    await FunnelDailyCount.deleteMany({});
  });

  it('adds to the same key across flushes and sums per ISO week and kind', async () => {
    await repository.addCounts([
      entry('2026-11-02', PAGE, 3),
      entry('2026-11-08', PAGE, 2),
      entry('2026-11-08', DRAFT, 4),
      entry('2026-11-09', PAGE, 7),
    ]);
    await repository.addCounts([entry('2026-11-02', PAGE, 1)]);

    const rows = await repository.getWeeklyCounts(
      new Date('2026-11-02T00:00:00Z'),
      new Date('2026-11-16T00:00:00Z'),
    );

    const byWeek = (kind: string, week: string) =>
      rows.find(
        (row) => row.kind === kind && row.weekStart.toISOString() === `${week}T00:00:00.000Z`,
      )?.count;
    expect(byWeek('page_load', '2026-11-02')).toBe(6);
    expect(byWeek('page_load', '2026-11-09')).toBe(7);
    expect(byWeek('guest_draft_started', '2026-11-02')).toBe(4);
    expect(await FunnelDailyCount.countDocuments({})).toBe(4);
  });

  it('excludes days outside [from, to)', async () => {
    const rows = await repository.getWeeklyCounts(
      new Date('2026-11-09T00:00:00Z'),
      new Date('2026-11-10T00:00:00Z'),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.count).toBe(7);
  });

  it('stores guest quiz starts and halfway points by entry beside the other kinds (RIN-2076)', async () => {
    const step = (kind: 'guest_quiz_start' | 'guest_quiz_halfway', source: string) =>
      ({ kind, routeGroup: '', locale: '', utmSource: '', referrerType: '', source }) as const;
    await repository.addCounts([
      entry('2026-11-16', step('guest_quiz_start', 'landing'), 5),
      entry('2026-11-17', step('guest_quiz_start', 'landing'), 2),
      entry('2026-11-17', step('guest_quiz_start', 'none'), 1),
      entry('2026-11-17', step('guest_quiz_halfway', 'landing'), 3),
      entry('2026-11-17', PAGE, 4),
    ]);

    const rows = await repository.getWeeklyCounts(
      new Date('2026-11-16T00:00:00Z'),
      new Date('2026-11-23T00:00:00Z'),
    );

    const count = (kind: string, source: string) =>
      rows.find((row) => row.kind === kind && row.source === source)?.count;
    expect(count('guest_quiz_start', 'landing')).toBe(7);
    expect(count('guest_quiz_start', 'none')).toBe(1);
    expect(count('guest_quiz_halfway', 'landing')).toBe(3);
    expect(count('page_load', '')).toBe(4);
    expect(rows).toHaveLength(4);
  });

  it('does nothing for an empty batch', async () => {
    await expect(repository.addCounts([])).resolves.toBeUndefined();
  });

  it('declares a 400-day TTL on day', async () => {
    const indexes = await FunnelDailyCount.collection.indexes();
    const ttl = indexes.find((index) => index.expireAfterSeconds !== undefined);
    expect(ttl?.key).toEqual({ day: 1 });
    expect(ttl?.expireAfterSeconds).toBe(400 * 86_400);
  });
});
