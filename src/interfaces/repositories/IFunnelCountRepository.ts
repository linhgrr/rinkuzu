import type { FunnelCountEntry } from '@/lib/analytics/funnel-counter/aggregator';

/** One ISO week of a funnel count, summed over its days. Counts only. */
export interface FunnelWeekCount {
  /** Monday 00:00 UTC of the ISO week. */
  readonly weekStart: Date;
  readonly kind: FunnelCountEntry['kind'];
  readonly routeGroup: string;
  readonly locale: string;
  readonly utmSource: string;
  readonly referrerType: string;
  readonly source: string;
  readonly count: number;
}

export interface IFunnelCountRepository {
  /** Adds each entry's count to its day and key in one bulk upsert. */
  addCounts(entries: readonly FunnelCountEntry[]): Promise<void>;
  /** Counts of the days in `[from, to)` summed per ISO week (Monday, UTC), kind and key. */
  getWeeklyCounts(from: Date, to: Date): Promise<FunnelWeekCount[]>;
}
