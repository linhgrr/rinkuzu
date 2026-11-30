import type { AnalyticsProperties } from '@/lib/analytics/client';
import type { GuestDraftSource } from '@/shared/constants/guest-draft';

/** Where a guest draft's first question is timed from (RIN-1937). */
export interface GuestDraftStartTiming {
  /** Epoch milliseconds of the create click. */
  clickedAt: number;
  source: GuestDraftSource;
}

const ROUND_TO_MS = 100;
/** A longer gap is a draft opened much later, not a handoff: not reported. */
const MAX_PLAUSIBLE_MS = 15 * 60 * 1000;

/**
 * Extra `quiz_started` properties for a guest draft's first question (RIN-1937): the
 * source and the time from the create click to the first question on screen, rounded to
 * 100 ms. Numbers and a source name only: never photo, text, token or file content.
 */
export function guestDraftStartProperties(
  timing: GuestDraftStartTiming | null | undefined,
  now: number = Date.now(),
): AnalyticsProperties {
  if (!timing) return {};
  const elapsed = now - timing.clickedAt;
  if (!Number.isFinite(elapsed) || elapsed < 0 || elapsed > MAX_PLAUSIBLE_MS) {
    return { guest_source: timing.source };
  }
  return {
    guest_source: timing.source,
    ms_to_first_question: Math.round(elapsed / ROUND_TO_MS) * ROUND_TO_MS,
  };
}
