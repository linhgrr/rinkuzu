import type {
  FunnelWeekCount,
  IFunnelCountRepository,
} from '@/interfaces/repositories/IFunnelCountRepository';
import type { FunnelCountEntry } from '@/lib/analytics/funnel-counter/aggregator';
import connectDB from '@/lib/mongoose';
import { FunnelDailyCount } from '@/models/FunnelDailyCount';
import { utcWeekStart } from '@/repositories/pipelines/activation-stages';

interface WeekRow {
  _id: Omit<FunnelWeekCount, 'count'>;
  count: number;
}

export class FunnelCountRepository implements IFunnelCountRepository {
  async addCounts(entries: readonly FunnelCountEntry[]): Promise<void> {
    if (entries.length === 0) return;
    await connectDB();
    await FunnelDailyCount.bulkWrite(
      entries.map(({ day, count, ...dims }) => ({
        updateOne: {
          filter: { ...dims, day: new Date(`${day}T00:00:00.000Z`) },
          update: { $inc: { count } },
          upsert: true,
        },
      })),
      { ordered: false },
    );
  }

  async getWeeklyCounts(from: Date, to: Date): Promise<FunnelWeekCount[]> {
    await connectDB();
    // `day` leads the unique index, so the range is an index scan.
    const rows = await FunnelDailyCount.aggregate<WeekRow>([
      { $match: { day: { $gte: from, $lt: to } } },
      {
        $group: {
          _id: {
            weekStart: utcWeekStart('$day'),
            kind: '$kind',
            routeGroup: '$routeGroup',
            locale: '$locale',
            utmSource: '$utmSource',
            referrerType: '$referrerType',
            source: '$source',
          },
          count: { $sum: '$count' },
        },
      },
      { $sort: { '_id.weekStart': 1 } },
    ]);
    return rows.map((row) => ({ ...row._id, count: row.count }));
  }
}
