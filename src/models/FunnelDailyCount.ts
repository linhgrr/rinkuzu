import mongoose, { Schema } from 'mongoose';

/** Retention of a daily funnel count (RIN-1953, AC 8). */
const FUNNEL_COUNT_TTL_SECONDS = 400 * 24 * 60 * 60;

/**
 * Cookie-free daily funnel counters: page loads by route group, locale,
 * `utm_source` bucket and referrer type, and guest drafts started by source and
 * `utm_source`. Counts only; no IP, user agent, cookie id, user id or URL.
 * Unused dimensions are `''` so one unique index covers both kinds.
 */
export interface FunnelDailyCountDocument {
  /** UTC midnight of the day counted. */
  day: Date;
  kind: 'page_load' | 'guest_draft_started';
  routeGroup: string;
  locale: string;
  utmSource: string;
  referrerType: string;
  source: string;
  count: number;
}

const FunnelDailyCountSchema = new Schema<FunnelDailyCountDocument>(
  {
    day: { type: Date, required: true },
    kind: { type: String, required: true, enum: ['page_load', 'guest_draft_started'] },
    routeGroup: { type: String, required: true, default: '' },
    locale: { type: String, required: true, default: '' },
    utmSource: { type: String, required: true, default: '' },
    referrerType: { type: String, required: true, default: '' },
    source: { type: String, required: true, default: '' },
    count: { type: Number, required: true, default: 0 },
  },
  { versionKey: false },
);

FunnelDailyCountSchema.index(
  { day: 1, kind: 1, routeGroup: 1, locale: 1, utmSource: 1, referrerType: 1, source: 1 },
  { unique: true },
);
// A TTL index must be on `day` alone.
FunnelDailyCountSchema.index({ day: 1 }, { expireAfterSeconds: FUNNEL_COUNT_TTL_SECONDS });

export const FunnelDailyCount =
  (mongoose.models['FunnelDailyCount'] as mongoose.Model<FunnelDailyCountDocument> | undefined) ??
  mongoose.model<FunnelDailyCountDocument>(
    'FunnelDailyCount',
    FunnelDailyCountSchema,
    'funnel_daily_counts',
  );
