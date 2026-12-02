import type { NextRequest } from 'next/server';

import { beaconNoContent, readBeaconBody } from '@/lib/analytics/beacon-request';
import { countGuestQuizStep } from '@/lib/analytics/funnel-counter';
import {
  bucketGuestQuizEntry,
  parseGuestQuizStep,
} from '@/lib/analytics/funnel-counter/guest-quiz';
import { WindowLimiter } from '@/lib/analytics/funnel-counter/window-limiter';
import { resolveClientIp } from '@/lib/client-ip';

export const dynamic = 'force-dynamic';

/** 60 counted requests per minute per client address; at most 10k addresses per minute. */
const limiter = new WindowLimiter({ limit: 60, windowMs: 60_000, maxKeys: 10_000 });

/**
 * Guest quiz start / halfway beacon (RIN-2069, RIN-2076). Always 204 with no
 * body. Counts one aggregate per UTC day, step and entry bucket; nothing about
 * the visitor (IP, user agent, cookie, answer) is stored or logged. The client
 * IP is used only as an in-memory rate-limit key. Signed-in visitors are
 * skipped by the presence of the session cookie (no decoding, no DB call).
 */
export async function POST(request: NextRequest) {
  try {
    const body = await readBeaconBody(request, 'signed-out');
    const step = body ? parseGuestQuizStep(body['step']) : null;
    if (!body || !step) return beaconNoContent();
    if (!limiter.tryTake(resolveClientIp(request.headers) ?? 'unattributed')) {
      return beaconNoContent();
    }
    countGuestQuizStep(step, bucketGuestQuizEntry(body['entry']));
  } catch {
    /* nothing to retry, nothing to show */
  }
  return beaconNoContent();
}
