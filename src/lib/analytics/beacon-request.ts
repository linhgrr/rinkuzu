import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { isBotUserAgent } from '@/lib/analytics/funnel-counter/bots';
import { hasSessionCookie } from '@/lib/routing/public-cache';
import { isAgentUserAgent } from '@/shared/constants/agent-traffic';

/** Largest beacon body read; anything longer is ignored unread. */
const MAX_BEACON_BODY_BYTES = 1024;

/** Every beacon answer: 204, no body. */
export function beaconNoContent(): NextResponse {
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

/** The body as text, or null when it is over `MAX_BEACON_BODY_BYTES`. Never reads past the cap. */
async function readCappedText(request: NextRequest): Promise<string | null> {
  const declared = Number(request.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > MAX_BEACON_BODY_BYTES) return null;
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BEACON_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

/** The body's top-level JSON object, or null when it is not one. */
function parseBeaconObject(text: string): Record<string, unknown> | null {
  try {
    const body: unknown = JSON.parse(text);
    if (typeof body !== 'object' || body === null || Array.isArray(body)) return null;
    return body as Record<string, unknown>;
  } catch {
    return null;
  }
}

/** Which visitors a beacon is for, read from the session cookie's presence only. */
export type BeaconAudience = 'signed-in' | 'signed-out';

/**
 * The beacon's JSON object, or null when the request must be ignored: not a
 * same-origin browser request, our own agents or a bot, the other audience
 * (session cookie presence only, no decoding), over 1 KB or not an object.
 */
export async function readBeaconBody(
  request: NextRequest,
  audience: BeaconAudience,
): Promise<Record<string, unknown> | null> {
  const userAgent = request.headers.get('user-agent');
  if (!isSameOriginBrowser(request)) return null;
  if (isAgentUserAgent(userAgent) || isBotUserAgent(userAgent)) return null;
  const signedIn = hasSessionCookie(request.cookies.getAll().map((cookie) => cookie.name));
  if (signedIn !== (audience === 'signed-in')) return null;
  const text = await readCappedText(request);
  return text === null ? null : parseBeaconObject(text);
}
