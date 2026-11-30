import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { getSignupHealthMock } = vi.hoisted(() => ({ getSignupHealthMock: vi.fn() }));
vi.mock('@/lib/health/signup-checks', () => ({ getSignupHealth: getSignupHealthMock }));

import { GET } from './route';

const TOKEN = 'fake-health-token-0123456789abcdef';

function request(authorization?: string): NextRequest {
  return new NextRequest('http://localhost/api/health/signup', {
    headers: authorization === undefined ? {} : { authorization },
  });
}

const okCheck = { status: 'ok', reason: 'fine' };
const healthy = {
  ok: true,
  checkedAt: '2026-11-30T00:00:00.000Z',
  checks: { mail: okCheck, google: okCheck, credentials: okCheck },
};

describe('GET /api/health/signup', () => {
  beforeEach(() => {
    getSignupHealthMock.mockReset();
    vi.stubEnv('HEALTH_READ_TOKEN', TOKEN);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('answers 401 without running any check for a missing or wrong token', async () => {
    expect((await GET(request())).status).toBe(401);
    expect((await GET(request('Bearer nope'))).status).toBe(401);
    expect(getSignupHealthMock).not.toHaveBeenCalled();
  });

  it('answers 401 for every request when the token is unset or empty', async () => {
    vi.stubEnv('HEALTH_READ_TOKEN', '');
    expect((await GET(request(`Bearer ${TOKEN}`))).status).toBe(401);
    expect((await GET(request('Bearer '))).status).toBe(401);
  });

  it('answers 200 with no-store when every check passes', async () => {
    getSignupHealthMock.mockResolvedValue(healthy);
    const response = await GET(request(`Bearer ${TOKEN}`));
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual(healthy);
  });

  it('answers 503 when a check fails', async () => {
    getSignupHealthMock.mockResolvedValue({
      ...healthy,
      ok: false,
      checks: { ...healthy.checks, mail: { status: 'fail', reason: 'provider_401' } },
    });
    const response = await GET(request(`Bearer ${TOKEN}`));
    expect(response.status).toBe(503);
    expect((await response.json()).checks.mail.reason).toBe('provider_401');
  });

  it('delegates caching to the shared health getter (one call per request)', async () => {
    getSignupHealthMock.mockResolvedValue(healthy);
    await GET(request(`Bearer ${TOKEN}`));
    await GET(request(`Bearer ${TOKEN}`));
    expect(getSignupHealthMock).toHaveBeenCalledTimes(2);
  });
});
