import type { NextRequest } from 'next/server';

import { apiErr } from '@/lib/api/response';
import { hasValidBearerToken } from '@/lib/api/bearer-token';
import { getSignupHealth } from '@/lib/health/signup-checks';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest): Promise<Response> {
  if (!hasValidBearerToken(request, 'HEALTH_READ_TOKEN')) {
    return apiErr('unauthorized', 'Unauthorized', 401);
  }
  const health = await getSignupHealth();
  // Plain Response: the monitor reads { ok, checkedAt, checks } at the top level.
  return Response.json(health, {
    status: health.ok ? 200 : 503,
    headers: { 'Cache-Control': 'no-store' },
  });
}
