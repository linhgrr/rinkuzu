import { campaignValue, classifyReferrer, type ReferrerClass } from '@/lib/attribution/first-touch';
import { publicPathForInternalTwin } from '@/lib/routing/public-cache';
import { isAgentUserAgent } from '@/shared/constants/agent-traffic';

import { isBotUserAgent } from './bots';

/** Page-load buckets (RIN-1953). Tool pages get one group each; `other` is everything else. */
export const ROUTE_GROUPS = [
  'home',
  'try_hub',
  'try_pdf',
  'try_photo',
  'try_text',
  'try_slides',
  'quiz_public',
  'blog',
  'topic_hub',
  'explore',
  'premium',
  'auth',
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
const TRY_TOOLS: Record<string, RouteGroup> = {
  pdf: 'try_pdf',
  photo: 'try_photo',
  text: 'try_text',
  slides: 'try_slides',
};

/** `utm_source` as stored: lower case, at most 40 characters, URL-safe; anything else is `none`. */
export function bucketUtmSource(value: string | null | undefined): string {
  const lowered = value?.trim().toLowerCase();
  if (!lowered || lowered.length > MAX_UTM_LENGTH) return 'none';
  return campaignValue(new URLSearchParams({ v: lowered }), 'v') ?? 'none';
}

function routeGroupOf(rest: string): RouteGroup {
  const [first, second, third] = rest.split('/').filter(Boolean);
  if (first === undefined) return 'home';
  if (first === 'try') {
    if (second === undefined) return 'try_hub';
    return third === undefined ? (TRY_TOOLS[second] ?? 'other') : 'other';
  }
  if (first === 'quiz')
    return second !== undefined && third === undefined ? 'quiz_public' : 'other';
  if (first === 'blog') return 'blog';
  if (first === 'explore') return second === undefined ? 'explore' : 'topic_hub';
  if (first === 'premium-quizzes') return 'premium';
  if (first === 'login' || first === 'register') return 'auth';
  return 'other';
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
