import { randomUUID } from 'node:crypto';
import { MongoClient } from 'mongodb';
import { expect, test } from '@playwright/test';

/**
 * RIN-1902 (temporary): the e2e server pins `AUTH_ALLOW_UNVERIFIED_LOGIN=false`
 * (playwright.config.ts), so this spec guards the safe default: signup shows "Check your
 * email", opens no session and leaves the account unverified. The flag-on behaviour is
 * covered by the unit and component tests (auth-sign-in-factory, RegisterForm).
 */
const PASSWORD = 'Rinkuzu-E2E-Password-42!';

test.describe('signup keeps email verification while the unverified-login flag is off (RIN-1902)', () => {
  test('shows Check your email, opens no session and keeps the account unverified', async ({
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

    await expect(page.getByText('Check your email')).toBeVisible({ timeout: 30_000 });
    const session = (await (await page.request.get('/api/auth/session')).json()) as {
      user?: { email?: string };
    } | null;
    expect(session?.user?.email).toBeUndefined();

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
