import type { NextRequest } from 'next/server';
import { withAdmin } from './auth';
import { hasValidBearerToken } from './bearer-token';

/**
 * Read-only bearer credential for ground-truth analytics.
 *
 * It unlocks only the routes that wrap themselves in
 * `withAnalyticsReadOrAdmin` (today: `/api/admin/stats/activation`). `withAdmin`
 * itself never looks at it, so every other admin route still answers 401 to a
 * token-only request.
 */
const ANALYTICS_READ_TOKEN_ENV = 'ANALYTICS_READ_TOKEN';

type AnalyticsReadActor = { kind: 'admin'; userId: string; email: string } | { kind: 'service' };

type AnalyticsReadHandler = (request: NextRequest, actor: AnalyticsReadActor) => Promise<Response>;

/**
 * Route-local auth: a valid analytics token first, otherwise the normal admin
 * session check (401 unauthenticated, 403 non-admin).
 */
export function withAnalyticsReadOrAdmin(handler: AnalyticsReadHandler) {
  const adminHandler = withAdmin((request, context) =>
    handler(request, { kind: 'admin', userId: context.userId, email: context.email }),
  );
  return async (
    request: NextRequest,
    routeContext: { params: Promise<Record<string, string | string[]>> },
  ): Promise<Response> => {
    if (hasValidBearerToken(request, ANALYTICS_READ_TOKEN_ENV))
      return handler(request, { kind: 'service' });
    return adminHandler(request, routeContext);
  };
}
