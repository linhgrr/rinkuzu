import type { AdminActivationStatsDto } from '@/dtos/admin-stats';
import type { FunnelWeekCount } from '@/interfaces/repositories/IFunnelCountRepository';
import { TRIMMED_PDF_DRAFT_SOURCE } from '@/lib/analytics/funnel-counter/aggregator';
import { ROUTE_GROUPS } from '@/lib/analytics/funnel-counter/classifier';
import { GUEST_QUIZ_ENTRY_BUCKETS } from '@/lib/analytics/funnel-counter/guest-quiz';
import type { trailingIsoWeeks } from '@/lib/analytics/iso-week';
import { REFERRER_CLASSES } from '@/lib/attribution/first-touch';

type TopFunnelWeekDto = AdminActivationStatsDto['topFunnel']['weeks'][number];
type UtmSourceCount = TopFunnelWeekDto['byUtmSource'][number];

const TOP_UTM_SOURCES = 10;
const GUEST_DRAFT_SOURCES = ['pdf', 'text', 'image'] as const;
const UTM_SOURCE_PATTERN = /^[a-z0-9._~-]{1,40}$/;

const LEGACY_ROUTE_GROUPS = ['auth'] as const;
const REPORTED_ROUTE_GROUPS = [...ROUTE_GROUPS, ...LEGACY_ROUTE_GROUPS] as const;
const ROUTE_GROUP_DESCRIPTIONS: Record<(typeof REPORTED_ROUTE_GROUPS)[number], string> = {
  home: 'localized home',
  try_hub: '/try',
  try_pdf: '/try/pdf',
  try_photo: '/try/photo',
  try_text: '/try/text',
  try_slides: '/try/slides',
  try_play: 'guest quiz player under /try/<tool>/play',
  quiz_public: 'public quiz landing pages at /quiz/<slug>',
  quiz_subpage: 'quiz flashcards, results and other pages under /quiz/<slug>/',
  blog: 'blog, articles and author pages',
  topic_hub: 'topic pages under /explore',
  explore: 'explore landing page',
  premium: 'Premium quiz catalog',
  login: 'sign-in page at /login',
  register: 'signup page at /register',
  auth_flow: 'email verification and password recovery pages',
  dashboard: 'learner dashboard',
  start: 'post-sign-in starter page',
  create: '/create tools, draft review and quiz editing',
  personalized: 'personalized learning pages under /adaptive',
  library: 'owned quizzes, history and attempt details, bookmarks, review and /quizzes',
  account: 'profile, settings, credits, subscriptions, checkout and learner support',
  static: 'about, privacy, terms, pricing, contact, help, FAQ, cookies, unsubscribe and feedback',
  admin: 'admin pages',
  other: 'public learner profiles, unmatched paths and unrecognized stored groups',
  auth: 'legacy login and register loads combined before RIN-2104',
};

const COUNTED =
  'Counted by the web server itself, cookie-free: no IP, user agent, cookie id, user id or URL is stored, only daily counts per bucket. Counting started when RIN-1953 deployed (2026-11-30); earlier weeks read 0.';

/** The `definitions` entries of the top-of-funnel fields (RIN-1954). */
export const TOP_FUNNEL_DEFINITIONS = {
  topFunnel: `topFunnel.weeks[]: origin page loads and guest drafts started, by the UTC ISO week of the UTC day they were counted, same weeks as weeks[]. ${COUNTED}`,
  pageLoads:
    'topFunnel.weeks[]: origin page loads, a lower bound of visits. A page load is a GET of a localised page (/vi or /en) that asked for HTML. Not counted: our own agents (rinkuzu-agent user agents), known bots and crawlers, prefetches, RSC and data requests, static assets, /api, the internal signed-out twin of a page (its public path is counted instead) and paths without a locale (they redirect to one). Only requests that reach the web server are counted: signed-out pages are cached by the CDN for 5 minutes per URL and location, so repeat views of one URL inside that time (campaign-tagged URLs included) are missing.',
  byRouteGroup: `topFunnel.weeks[] reports pageLoads by page type. ${REPORTED_ROUTE_GROUPS.map(
    (group) => `${group} (${ROUTE_GROUP_DESCRIPTIONS[group]})`,
  ).join(', ')}. Every group is listed, 0 when none was counted. The groups add up to pageLoads.`,
  byUtmSource:
    'topFunnel.weeks[] and guestDraftsStarted: counts by the utm_source of the URL (page loads) or of the first-touch cookie (guest drafts), lower-cased, none when absent, too long or not URL-safe. The top 10 values of the week, most first (ties by name), then one other row summing the rest; the rows add up to the total.',
  byReferrerType:
    'topFunnel.weeks[]: pageLoads split by the type of the referring site: direct (no referrer), internal (this site), search, social, referral (any other site). Every type is listed, 0 when none was counted. Only the type is kept, never the referring URL.',
  guestDraftsStarted:
    'topFunnel.weeks[]: guest drafts created (a signed-out visitor started making a quiz), counted when the draft request is accepted. total, bySource (pdf, text, image; every source listed, 0 when none), trimmed and byUtmSource (top 10, rest as other). trimmed: PDF drafts where the PDF the visitor picked had more than 10 pages and they sent a range of up to 10 pages cut in the browser; they are also in total and bySource.pdf. trimmed counting started when RIN-2073 deployed; earlier weeks read 0. Counted per draft, not per visitor.',
  guestQuizStarts:
    'topFunnel.weeks[].guestQuizStarts: a signed-out visitor started a ready quiz, counted on the first answer of an attempt, once per attempt per page load; a retry is a new attempt. total, halfway (see guestQuizHalfway) and byEntry: starts by how the quiz was opened, named like the attempt entry and activatedByEntry: landing (home play-first), quiz_landing (public quiz page), hub (topic hub), blog, draft_failed, none (no tracked entry: a direct link, the /try redirect, explore), other (an entry only signed-in learners get). Every entry is listed, 0 when none. Counted by the web server from a cookie-free browser beacon: no IP, user agent, cookie id, user id or answer is stored, only daily counts per entry; our own agents, bots, signed-in visitors and more than 60 a minute from one address are not counted. Counting started when RIN-2076 deployed; earlier weeks read 0.',
  guestQuizHalfway:
    'topFunnel.weeks[].guestQuizStarts.halfway: a signed-out visitor reached the middle of a ready quiz, counted on the answer that brings the answered count to ceil(n/2) of its n questions, once per attempt per page load. Same exclusions and start date as guestQuizStarts.',
} as const;

function zeros(keys: readonly string[]): Record<string, number> {
  return Object.fromEntries(keys.map((key) => [key, 0]));
}

/** Adds to a listed key only: the record keeps exactly its listed keys. */
function addListed(record: Record<string, number>, key: string, count: number): void {
  const current = record[key];
  if (current !== undefined) record[key] = current + count;
}

function addTo(map: Map<string, number>, key: string, count: number): void {
  map.set(key, (map.get(key) ?? 0) + count);
}

/** Top 10 by count (ties by name), then the rest as one `other` row. */
function topUtmSources(counts: Map<string, number>): UtmSourceCount[] {
  const ranked = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const rows = ranked.slice(0, TOP_UTM_SOURCES).map(([utmSource, count]) => ({ utmSource, count }));
  const rest = ranked.slice(TOP_UTM_SOURCES).reduce((sum, [, count]) => sum + count, 0);
  if (rest > 0) rows.push({ utmSource: 'other', count: rest });
  return rows;
}

function utmKey(value: string): string {
  return UTM_SOURCE_PATTERN.test(value) ? value : 'other';
}

function buildWeek(isoWeek: string, rows: readonly FunnelWeekCount[]): TopFunnelWeekDto {
  const byRouteGroup = zeros(REPORTED_ROUTE_GROUPS);
  const byReferrerType = zeros(REFERRER_CLASSES);
  const bySource = zeros(GUEST_DRAFT_SOURCES);
  const pageUtm = new Map<string, number>();
  const draftUtm = new Map<string, number>();
  let pageLoads = 0;
  let drafts = 0;
  let trimmed = 0;
  const byEntry = zeros(GUEST_QUIZ_ENTRY_BUCKETS);
  let quizStarts = 0;
  let quizHalfway = 0;
  for (const row of rows) {
    if (row.kind === 'page_load') {
      pageLoads += row.count;
      // A group this build does not know is still a page load: it goes to `other`.
      addListed(
        byRouteGroup,
        Object.hasOwn(byRouteGroup, row.routeGroup) ? row.routeGroup : 'other',
        row.count,
      );
      addListed(byReferrerType, row.referrerType, row.count);
      addTo(pageUtm, utmKey(row.utmSource), row.count);
    } else if (row.kind === 'guest_draft_started') {
      drafts += row.count;
      // A trimmed PDF (RIN-2073) is still a pdf draft, and is also counted as trimmed.
      const isTrimmed = row.source === TRIMMED_PDF_DRAFT_SOURCE;
      if (isTrimmed) trimmed += row.count;
      addListed(bySource, isTrimmed ? 'pdf' : row.source, row.count);
      addTo(draftUtm, utmKey(row.utmSource), row.count);
    } else if (row.kind === 'guest_quiz_start') {
      quizStarts += row.count;
      // An entry this build does not know is still a start: it goes to `other`.
      addListed(byEntry, row.source in byEntry ? row.source : 'other', row.count);
    } else {
      quizHalfway += row.count;
    }
  }
  return {
    isoWeek,
    pageLoads,
    byRouteGroup,
    byUtmSource: topUtmSources(pageUtm),
    byReferrerType,
    guestDraftsStarted: { total: drafts, bySource, trimmed, byUtmSource: topUtmSources(draftUtm) },
    guestQuizStarts: { total: quizStarts, halfway: quizHalfway, byEntry },
  };
}

/** One row per window, zeros for weeks with no count (before the counter shipped). */
export function buildTopFunnelWeeks(
  windows: ReturnType<typeof trailingIsoWeeks>,
  rows: readonly FunnelWeekCount[],
): TopFunnelWeekDto[] {
  return windows.map((window) => {
    const key = window.start.getTime();
    return buildWeek(
      window.isoWeek,
      rows.filter((row) => row.weekStart.getTime() === key),
    );
  });
}
