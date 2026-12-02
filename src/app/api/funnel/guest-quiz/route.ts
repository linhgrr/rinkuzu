import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { countGuestQuizStep } from '@/lib/analytics/funnel-counter';
import { isBotUserAgent } from '@/lib/analytics/funnel-counter/bots';
import {
  bucketGuestQuizEntry,
  parseGuestQuizStep,
} from '@/lib/analytics/funnel-counter/guest-quiz';
import { WindowLimiter } from '@/lib/analytics/funnel-counter/window-limiter';
import { resolveClientIp } from '@/lib/client-ip';
import { hasSessionCookie } from '@/lib/routing/public-cache';
import { isAgentUserAgent } from '@/shared/constants/agent-traffic';

export const dynamic = 'force-dynamic';

const MAX_BODY_BYTES = 1024;

/** 60 counted requests per minute per client address; at most 10k addresses per minute. */
const limiter = new WindowLimiter({ limit: 60, windowMs: 60_000, maxKeys: 10_000 });

function noContent(): NextResponse {
  return new NextResponse(null, { status: 204 });
}

/** The browser's own same-origin signals: `Sec-Fetch-Site` and an `Origin` of this host. */
function isSameOriginBrowser(request: NextRequest): boolean {
  if (request.headers.get('sec-fetch-site') !== 'same-origin') return false;
  const origin = request.headers.get('origin');
  if (!origin) return false;
  const host =
    request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? request.nextUrl.host;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** The body as text, or null when it is over `MAX_BODY_BYTES`. Never reads past the cap. */
async function readCappedText(request: NextRequest): Promise<string | null> {
  const declared = Number(request.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return null;
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

function parseBody(text: string): { step: unknown; entry: unknown } | null {
  try {
    const body: unknown = JSON.parse(text);
    if (typeof body !== 'object' || body === null || Array.isArray(body)) return null;
    const record = body as Record<string, unknown>;
    return { step: record['step'], entry: record['entry'] };
  } catch {
    return null;
  }
}

/**
 * Guest quiz start / halfway beacon (RIN-2069, RIN-2076). Always 204 with no
 * body. Counts one aggregate per UTC day, step and entry bucket; nothing about
 * the visitor (IP, user agent, cookie, answer) is stored or logged. The client
 * IP is used only as an in-memory rate-limit key. Signed-in visitors are
 * skipped by the presence of the session cookie (no decoding, no DB call).
 */
export async function POST(request: NextRequest) {
  try {
    const userAgent = request.headers.get('user-agent');
    if (!isSameOriginBrowser(request)) return noContent();
    if (isAgentUserAgent(userAgent) || isBotUserAgent(userAgent)) return noContent();
    if (hasSessionCookie(request.cookies.getAll().map((cookie) => cookie.name))) {
      return noContent();
    }
    const text = await readCappedText(request);
    const body = text === null ? null : parseBody(text);
    const step = body ? parseGuestQuizStep(body.step) : null;
    if (!body || !step) return noContent();
    if (!limiter.tryTake(resolveClientIp(request.headers) ?? 'unattributed')) return noContent();
    countGuestQuizStep(step, bucketGuestQuizEntry(body.entry));
  } catch {
    /* nothing to retry, nothing to show */
  }
  return noContent();
}
