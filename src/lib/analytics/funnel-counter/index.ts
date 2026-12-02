import type { NextRequest } from 'next/server';

import { FIRST_TOUCH_COOKIE, parseFirstTouch } from '@/lib/attribution/first-touch';

import { FunnelAggregator, TRIMMED_PDF_DRAFT_SOURCE, type FunnelCountEntry } from './aggregator';
import { bucketUtmSource, classifyPageLoad } from './classifier';
import type { GuestQuizEntryBucket, GuestQuizStep } from './guest-quiz';

/**
 * Cookie-free server-side funnel counters (RIN-1953).
 * `FUNNEL_COUNTER_DISABLED=1` turns counting off (used to measure its cost).
 */
let instance: FunnelAggregator | undefined;

async function writeBatch(entries: FunnelCountEntry[]): Promise<void> {
  // Loaded on the first flush so the request path never pulls in Mongo.
  const { FunnelCountRepository } = await import('@/repositories/FunnelCountRepository');
  await new FunnelCountRepository().addCounts(entries);
}

/** One map per process and bundle (proxy and routes each have one); the writes are `$inc`, so they add up. */
function aggregator(): FunnelAggregator {
  instance ??= new FunnelAggregator(writeBatch);
  return instance;
}

function disabled(): boolean {
  return process.env['FUNNEL_COUNTER_DISABLED'] === '1';
}

/** Counts one page load of the request, if it is one. Synchronous, never throws. */
export function countPageLoad(request: NextRequest): void {
  if (disabled()) return;
  try {
    const dims = classifyPageLoad(
      request.method,
      request.nextUrl.pathname,
      request.headers,
      request.nextUrl.searchParams,
    );
    if (dims) aggregator().record({ kind: 'page_load', source: '', ...dims });
  } catch {
    /* never reaches the response */
  }
}

/** Counts one guest quiz start or halfway point by entry bucket (RIN-2076). Synchronous, never throws. */
export function countGuestQuizStep(step: GuestQuizStep, entry: GuestQuizEntryBucket): void {
  if (disabled()) return;
  aggregator().record({
    kind: step === 'start' ? 'guest_quiz_start' : 'guest_quiz_halfway',
    routeGroup: '',
    locale: '',
    utmSource: '',
    referrerType: '',
    source: entry,
  });
}

/**
 * Counts one guest draft created, by source and the first-touch `utm_source` of `rk_ft`.
 * `trimmed`: a PDF the browser cut to 10 pages (RIN-2073), counted as `pdf_trimmed`.
 */
export function countGuestDraftStarted(
  request: NextRequest,
  source: 'pdf' | 'text' | 'image',
  { trimmed = false }: { trimmed?: boolean } = {},
): void {
  if (disabled()) return;
  try {
    const touch = parseFirstTouch(request.cookies.get(FIRST_TOUCH_COOKIE)?.value, new Date());
    aggregator().record({
      kind: 'guest_draft_started',
      routeGroup: '',
      locale: '',
      referrerType: '',
      utmSource: bucketUtmSource(touch?.utm_source),
      source: trimmed && source === 'pdf' ? TRIMMED_PDF_DRAFT_SOURCE : source,
    });
  } catch {
    /* never reaches the response */
  }
}
