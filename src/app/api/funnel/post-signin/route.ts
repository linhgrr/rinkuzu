import type { NextRequest } from 'next/server';

import { beaconNoContent, readBeaconBody } from '@/lib/analytics/beacon-request';
import { WindowLimiter } from '@/lib/analytics/funnel-counter/window-limiter';
import { parsePostSignInPage } from '@/lib/analytics/post-signin-page';
import { getCurrentSession } from '@/lib/auth/session';
import { resolveClientIp } from '@/lib/client-ip';
import { getPostSignInPageRepository } from '@/lib/post-signin-factory';

export const dynamic = 'force-dynamic';

/** 30 recorded requests per minute per client address; a tab sends at most 5. */
const limiter = new WindowLimiter({ limit: 30, windowMs: 60_000, maxKeys: 10_000 });

/**
 * Post-sign-in page beacon (RIN-2084, RIN-2085). Always 204 with no body and
 * never throws to the client. The body is `{ page }`, one of five page types;
 * no URL, user agent or time per page is stored, and the client IP is only an
 * in-memory rate-limit key. Signed-out requests stop at the cookie check
 * (no decoding, no DB call); the repository decides whether the learner is
 * still in the window (learner, signed up < 7 days ago, no quiz started).
 * No server render calls this: the browser sends it after the page is shown.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await readBeaconBody(request, 'signed-in');
    const page = body ? parsePostSignInPage(body['page']) : null;
    if (!page) return beaconNoContent();
    if (!limiter.tryTake(resolveClientIp(request.headers) ?? 'unattributed')) {
      return beaconNoContent();
    }
    const userId = (await getCurrentSession())?.user?.id;
    if (!userId) return beaconNoContent();
    await getPostSignInPageRepository().recordPage(userId, page, new Date());
  } catch {
    /* nothing to retry, nothing to show */
  }
  return beaconNoContent();
}
