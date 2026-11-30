import { createHash, timingSafeEqual } from 'node:crypto';
import type { NextRequest } from 'next/server';

function sha256(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

function bearerToken(request: NextRequest): string | null {
  const header = request.headers.get('authorization');
  const match = header ? /^Bearer\s+(\S+)\s*$/i.exec(header) : null;
  return match?.[1] ?? null;
}

/**
 * True only when the env var holds a non-empty value and the request's bearer
 * token equals it. Both sides are hashed first so `timingSafeEqual` always
 * compares equal-length buffers and the comparison leaks neither content nor
 * length. An unset or empty env var disables token access entirely.
 */
export function hasValidBearerToken(request: NextRequest, envName: string): boolean {
  const expected = process.env[envName]?.trim();
  if (!expected) return false;
  const provided = bearerToken(request);
  if (!provided) return false;
  return timingSafeEqual(sha256(provided), sha256(expected));
}
