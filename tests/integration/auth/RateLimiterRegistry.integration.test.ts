import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import mongoose from 'mongoose';

import { createRateLimiterRegistry } from '@/lib/rate-limit-core';
import { integrationDatabaseUri } from '../../setup/integration-db';

/**
 * RIN-2264: the unit tests mock rate-limiter-flexible, so only a real driver
 * shows whether the limiter and the MongoDB driver agree on the
 * findOneAndUpdate result shape. rate-limiter-flexible 8.x could not detect
 * driver 7, got `null` back from the first upsert and broke every sign-in.
 */
describe('createRateLimiterRegistry against a real MongoDB', () => {
  const collection = `rin2264_rate_limits_${Date.now()}`;
  const registry = createRateLimiterRegistry(
    { collection, keyPrefix: 'rin2264:', envPrefix: 'RIN2264_TEST_LIMIT' },
    { login: { points: 2, durationSec: 60 } },
  );

  beforeAll(async () => {
    try {
      await mongoose.connect(integrationDatabaseUri(), { serverSelectionTimeoutMS: 2_000 });
    } catch (error) {
      throw new Error('Rate limiter integration database is unavailable', { cause: error });
    }
  }, 15_000);

  afterAll(async () => {
    if (mongoose.connection.readyState !== 1) return;
    await mongoose.connection.db
      ?.collection(collection)
      .drop()
      .catch(() => undefined);
    await mongoose.disconnect();
  }, 10_000);

  it('counts points from the first request and limits after the quota', async () => {
    const key = `ip-${Date.now()}`;

    await expect(registry.consume('login', key)).resolves.toMatchObject({
      allowed: true,
      remaining: 1,
      limit: 2,
    });
    await expect(registry.consume('login', key)).resolves.toMatchObject({
      allowed: true,
      remaining: 0,
    });
    const limited = await registry.consume('login', key);
    expect(limited).toMatchObject({ allowed: false, limit: 2 });
    expect(limited.allowed ? 0 : limited.retryAfterSeconds).toBeGreaterThan(0);
  });

  it('gives a refunded point back', async () => {
    const key = `refund-${Date.now()}`;
    await registry.consume('login', key);
    await registry.consume('login', key);

    await registry.refund('login', key);

    await expect(registry.consume('login', key)).resolves.toMatchObject({
      allowed: true,
      remaining: 0,
    });
  });
});
