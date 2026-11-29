import { randomUUID } from 'node:crypto';
import { MongoClient } from 'mongodb';
import { expect, test } from '@playwright/test';

/**
 * RIN-1902 (temporary): with `AUTH_ALLOW_UNVERIFIED_LOGIN=true` on the server, signup
 * signs the learner in at once and the account stays unverified. The gate's server runs
 * with the flag off, so this spec skips there. Run it locally with the flag set:
 * `AUTH_ALLOW_UNVERIFIED_LOGIN=true npx playwright test tests/e2e/unverified-signup.spec.ts`.
 */
const FLAG_ON = process.env['AUTH_ALLOW_UNVERIFIED_LOGIN'] === 'true';
const PASSWORD = 'Rinkuzu-E2E-Password-42!';

test.describe('signup without email verification (RIN-1902)', () => {
  test.skip(!FLAG_ON, 'needs AUTH_ALLOW_UNVERIFIED_LOGIN=true on the e2e server');

  test('signs the new learner in, lands on the callback and keeps the account unverified', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const email = `e2e-unverified-${randomUUID().slice(0, 12)}@example.com`;
    await page.goto('/en/register?callbackUrl=%2Fexplore');
    const emailInput = page.getByLabel('Email Address');
    // Fill only once React owns the form, or Create Account stays disabled.
    await expect
      .poll(() =>
        emailInput.evaluate((node) =>
          Object.keys(node).some((key) => key.startsWith('__reactProps$')),
        ),
      )
      .toBe(true);
    await emailInput.fill(email);
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByLabel('Confirm password').fill(PASSWORD);
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: 'Create Account', exact: true }).click();

    await page.waitForURL(/\/en\/explore/, { timeout: 30_000 });
    await expect(page.getByText('Check your email')).toHaveCount(0);
    const session = (await (await page.request.get('/api/auth/session')).json()) as {
      user?: { email?: string };
    };
    expect(session.user?.email).toBe(email);

    const uri = process.env['MONGODB_URI'];
    if (!uri) throw new Error('MONGODB_URI is not set');
    const client = new MongoClient(uri);
    try {
      await client.connect();
      const db = client.db();
      if (db.databaseName !== 'rinkuzu_ci')
        throw new Error('refusing a database other than rinkuzu_ci');
      const user = await db.collection('users').findOne({ email });
      expect(user).not.toBeNull();
      expect(user?.['emailVerified'] ?? null).toBeNull();
      await db.collection('users').deleteMany({ email });
    } finally {
      await client.close();
    }
  });
});
