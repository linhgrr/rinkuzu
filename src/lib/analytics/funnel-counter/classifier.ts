import { campaignValue, classifyReferrer, type ReferrerClass } from '@/lib/attribution/first-touch';
import { publicPathForInternalTwin } from '@/lib/routing/public-cache';
import { isAgentUserAgent } from '@/shared/constants/agent-traffic';

import { isBotUserAgent } from './bots';

/** Page-load buckets emitted by the classifier. */
export const ROUTE_GROUPS = [
  'home',
  'try_hub',
  'try_pdf',
  'try_photo',
  'try_text',
  'try_slides',
  'try_play',
  'quiz_public',
  'quiz_subpage',
  'blog',
  'topic_hub',
  'explore',
  'premium',
  'login',
  'register',
  'auth_flow',
  'dashboard',
  'start',
  'create',
  'personalized',
  'library',
  'account',
  'static',
  'admin',
  'other',
] as const;
type RouteGroup = (typeof ROUTE_GROUPS)[number];

export interface PageLoadDims {
  readonly routeGroup: RouteGroup;
  readonly locale: 'vi' | 'en';
  readonly utmSource: string;
  readonly referrerType: ReferrerClass;
}

const MAX_UTM_LENGTH = 40;
const LOCALE_PATH = /^\/(vi|en)(\/.*)?$/;
const ASSET_PATH = /\.[A-Za-z0-9]{1,8}$/;
const TRY_TOOLS = new Map<string, RouteGroup>([
  ['pdf', 'try_pdf'],
  ['photo', 'try_photo'],
  ['text', 'try_text'],
  ['slides', 'try_slides'],
]);

const ROUTE_PREFIX_GROUPS = new Map<string, RouteGroup>([
  ['blog', 'blog'],
  ['premium-quizzes', 'premium'],
  ['check-email', 'auth_flow'],
  ['verify-email', 'auth_flow'],
  ['forgot-password', 'auth_flow'],
  ['reset-password', 'auth_flow'],
  ['dashboard', 'dashboard'],
  ['start', 'start'],
  ['create', 'create'],
  ['draft', 'create'],
  ['edit', 'create'],
  ['adaptive', 'personalized'],
  ['my-quizzes', 'library'],
  ['history', 'library'],
  ['bookmarks', 'library'],
  ['review', 'library'],
  ['quizzes', 'library'],
  ['profile', 'account'],
  ['subscription', 'account'],
  ['checkout', 'account'],
  ['support', 'account'],
  ['about', 'static'],
  ['privacy', 'static'],
  ['terms', 'static'],
  ['pricing', 'static'],
  ['contact', 'static'],
  ['help', 'static'],
  ['faq', 'static'],
  ['cookies', 'static'],
  ['unsubscribe', 'static'],
  ['feedback', 'static'],
  ['admin', 'admin'],
]);

/** `utm_source` as stored: lower case, at most 40 characters, URL-safe; anything else is `none`. */
export function bucketUtmSource(value: string | null | undefined): string {
  const lowered = value?.trim().toLowerCase();
  if (!lowered || lowered.length > MAX_UTM_LENGTH) return 'none';
  return campaignValue(new URLSearchParams({ v: lowered }), 'v') ?? 'none';
}

function routeGroupOf(rest: string): RouteGroup {
  const [first, second, third, fourth] = rest.split('/').filter(Boolean);
  if (first === undefined) return 'home';
  if (first === 'try') {
    if (second === undefined) return 'try_hub';
    const toolGroup = TRY_TOOLS.get(second);
    if (toolGroup === undefined) return 'other';
    if (third === undefined) return toolGroup;
    return third === 'play' && fourth === undefined ? 'try_play' : 'other';
  }
  if (first === 'quiz') {
    if (second === undefined) return 'other';
    return third === undefined ? 'quiz_public' : 'quiz_subpage';
  }
  if (first === 'explore') return second === undefined ? 'explore' : 'topic_hub';
  if (first === 'login' || first === 'register') return second === undefined ? first : 'other';
  return ROUTE_PREFIX_GROUPS.get(first) ?? 'other';
}

/** Navigation prefetches and RSC/data fetches are not page loads. */
function isPrefetchOrData(headers: Headers, searchParams: URLSearchParams): boolean {
  return (
    searchParams.has('_rsc') ||
    headers.get('rsc') === '1' ||
    headers.has('next-router-state-tree') ||
    headers.get('next-router-prefetch') === '1' ||
    headers.get('purpose') === 'prefetch' ||
    headers.get('sec-purpose')?.includes('prefetch') === true
  );
}

/**
 * The dimensions of one visible page load, or null when the request is not one:
 * non-GET, our own agents, bots, prefetch, RSC/data, non-HTML, static assets,
 * `/api/*`, the internal signed-out twin (the public path is counted instead),
 * and paths with no locale prefix (they redirect to one). Reads nothing that
 * identifies a visitor: no IP, no cookie, and only the bucketed `utm_source`.
 */
export function classifyPageLoad(
  method: string,
  pathname: string,
  headers: Headers,
  searchParams: URLSearchParams,
): PageLoadDims | null {
  if (method !== 'GET') return null;
  if (pathname === '/api' || pathname.startsWith('/api/')) return null;
  if (publicPathForInternalTwin(pathname) !== null) return null;
  if (ASSET_PATH.test(pathname)) return null;
  const match = LOCALE_PATH.exec(pathname);
  if (!match) return null;

  const userAgent = headers.get('user-agent');
  if (isAgentUserAgent(userAgent) || isBotUserAgent(userAgent)) return null;
  if (isPrefetchOrData(headers, searchParams)) return null;
  const accept = headers.get('accept');
  if (accept !== null && !accept.includes('text/html')) return null;

  const host = headers.get('x-forwarded-host') ?? headers.get('host') ?? '';
  return {
    routeGroup: routeGroupOf(match[2] ?? ''),
    locale: match[1] as 'vi' | 'en',
    utmSource: bucketUtmSource(searchParams.get('utm_source')),
    referrerType: classifyReferrer(headers.get('referer') ?? '', host.split(':')[0] ?? ''),
  };
}
