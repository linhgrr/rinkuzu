import {
  BLOG_ENTRY,
  DRAFT_FAILED_ENTRY,
  HUB_ENTRY,
  LANDING_ENTRY,
  QUIZ_LANDING_ENTRY,
  TRACKED_QUIZ_ENTRIES,
} from '@/shared/constants/starter-quiz';

/** The two guest quiz steps the player reports (RIN-2069). */
export type GuestQuizStep = 'start' | 'halfway';

const GUEST_ENTRIES = [
  LANDING_ENTRY,
  QUIZ_LANDING_ENTRY,
  HUB_ENTRY,
  BLOG_ENTRY,
  DRAFT_FAILED_ENTRY,
] as const;

/**
 * Entry buckets of a guest quiz step, named like the attempt's stored `entry`
 * and `activatedByEntry` so the two line up (RIN-2076). `none`: no tracked entry
 * (a direct quiz link, the `/try` hub redirect, explore). `other`: a tracked
 * entry a guest should not carry (`post_signin_starter`, `activation_email`).
 */
export const GUEST_QUIZ_ENTRY_BUCKETS = [...GUEST_ENTRIES, 'none', 'other'] as const;
export type GuestQuizEntryBucket = (typeof GUEST_QUIZ_ENTRY_BUCKETS)[number];

function isGuestEntry(value: string): value is (typeof GUEST_ENTRIES)[number] {
  return (GUEST_ENTRIES as readonly string[]).includes(value);
}

/** Untrusted `entry` → its bucket; never throws. */
export function bucketGuestQuizEntry(entry: unknown): GuestQuizEntryBucket {
  if (typeof entry !== 'string' || !TRACKED_QUIZ_ENTRIES.includes(entry)) return 'none';
  return isGuestEntry(entry) ? entry : 'other';
}

/** The `step` of a beacon body, or null when it is not one of the two. */
export function parseGuestQuizStep(value: unknown): GuestQuizStep | null {
  return value === 'start' || value === 'halfway' ? value : null;
}
