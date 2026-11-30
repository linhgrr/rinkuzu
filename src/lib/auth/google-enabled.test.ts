import { afterEach, describe, expect, it, vi } from 'vitest';

const mockEnv = vi.hoisted(() => ({
  AUTH_GOOGLE_ID: undefined as string | undefined,
  AUTH_GOOGLE_SECRET: undefined as string | undefined,
}));

vi.mock('@/lib/env', () => ({ env: mockEnv }));

import { isGoogleAuthEnabled } from './google-enabled';

describe('isGoogleAuthEnabled', () => {
  afterEach(() => {
    mockEnv.AUTH_GOOGLE_ID = undefined;
    mockEnv.AUTH_GOOGLE_SECRET = undefined;
  });

  it('is on when both keys are set', () => {
    mockEnv.AUTH_GOOGLE_ID = 'id';
    mockEnv.AUTH_GOOGLE_SECRET = 'secret';
    expect(isGoogleAuthEnabled()).toBe(true);
  });

  it('is off when neither key is set', () => {
    expect(isGoogleAuthEnabled()).toBe(false);
  });

  it('is off when one key is missing', () => {
    mockEnv.AUTH_GOOGLE_ID = 'id';
    expect(isGoogleAuthEnabled()).toBe(false);
    mockEnv.AUTH_GOOGLE_ID = undefined;
    mockEnv.AUTH_GOOGLE_SECRET = 'secret';
    expect(isGoogleAuthEnabled()).toBe(false);
  });

  it('is off for empty strings', () => {
    mockEnv.AUTH_GOOGLE_ID = '';
    mockEnv.AUTH_GOOGLE_SECRET = '';
    expect(isGoogleAuthEnabled()).toBe(false);
  });
});
