import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Types } from 'mongoose';

const mocks = vi.hoisted(() => ({
  connectDB: vi.fn(),
  findOne: vi.fn(),
  findById: vi.fn(),
  findOneAndUpdate: vi.fn(),
  updateOne: vi.fn(),
  create: vi.fn(),
  select: vi.fn(),
  lean: vi.fn(),
}));

vi.mock('@/lib/mongoose', () => ({ default: mocks.connectDB }));
vi.mock('@/models/User', () => ({
  default: {
    findOne: mocks.findOne,
    findById: mocks.findById,
    findOneAndUpdate: mocks.findOneAndUpdate,
    updateOne: mocks.updateOne,
    create: mocks.create,
  },
}));

import { AuthAccountRepository } from '@/repositories/AuthAccountRepository';

const accountId = '507f191e810c19729de860ea';
const now = new Date('2026-07-16T00:00:00.000Z');

function identityRecord(overrides: Record<string, unknown> = {}) {
  return {
    _id: new Types.ObjectId(accountId),
    email: 'user@example.com',
    role: 'user' as const,
    ...overrides,
  };
}

function queryChain(result: unknown = null) {
  const lean = vi.fn().mockResolvedValue(result);
  const select = vi.fn().mockReturnValue({ lean });
  return { select, lean };
}

describe('AuthAccountRepository', () => {
  beforeEach(() => {
    mocks.connectDB.mockReset();
    mocks.findOne.mockReset();
    mocks.findById.mockReset();
    mocks.findOneAndUpdate.mockReset();
    mocks.updateOne.mockReset();
    mocks.create.mockReset();
    const query = queryChain(null);
    mocks.findOne.mockReturnValue(query);
    mocks.findById.mockReturnValue(query);
    mocks.findOneAndUpdate.mockReturnValue(query);
  });

  it('matches verification tokens through the partial-index type contract', async () => {
    mocks.findOneAndUpdate.mockReturnValue(queryChain(identityRecord()));

    await expect(
      new AuthAccountRepository().verifyEmail('verification-hash', now),
    ).resolves.toMatchObject({
      id: accountId,
      email: 'user@example.com',
    });

    expect(mocks.findOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        disable: 0,
        emailVerificationTokenHash: { $eq: 'verification-hash', $type: 'string' },
        emailVerificationExpires: { $gt: now },
      }),
      expect.objectContaining({
        $set: { emailVerified: now },
        $unset: {
          emailVerificationTokenHash: 1,
          emailVerificationExpires: 1,
          guestClaimHashes: 1,
          guestDraftHashes: 1,
        },
      }),
      // The pre-image still carries the guest claim hashes the update removes (RIN-1310).
      { returnDocument: 'before' },
    );
    expect(mocks.findOneAndUpdate.mock.results[0]?.value.select).toHaveBeenCalledWith(
      'email role guestClaimHashes guestDraftHashes',
    );
  });

  it('matches password-reset tokens through the partial-index type contract', async () => {
    mocks.findOne.mockReturnValue(queryChain(identityRecord()));
    const repository = new AuthAccountRepository();

    await expect(
      repository.findValidPasswordResetAccount('reset-hash', now),
    ).resolves.toMatchObject({ id: accountId });

    expect(mocks.findOne).toHaveBeenCalledWith(
      expect.objectContaining({
        disable: 0,
        passwordResetTokenHash: { $eq: 'reset-hash', $type: 'string' },
        passwordResetExpires: { $gt: now },
      }),
    );
    expect(mocks.findOne.mock.results[0]?.value.select).toHaveBeenCalledWith('email role');
  });

  it('keeps the password-reset type guard in the atomic update', async () => {
    mocks.findOneAndUpdate.mockReturnValue(queryChain(identityRecord()));

    await expect(
      new AuthAccountRepository().resetPassword(accountId, 'reset-hash', 'password-hash', now),
    ).resolves.toMatchObject({ id: accountId });

    expect(mocks.findOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        _id: expect.any(Types.ObjectId),
        passwordResetTokenHash: { $eq: 'reset-hash', $type: 'string' },
        passwordResetExpires: { $gt: now },
      }),
      expect.objectContaining({
        $set: expect.objectContaining({
          password: 'password-hash',
          passwordChangedAt: now,
          emailVerified: now,
          failedLoginAttempts: 0,
        }),
      }),
      { returnDocument: 'after' },
    );
  });

  it('creates pending accounts and returns null on duplicate email', async () => {
    mocks.create
      .mockResolvedValueOnce(identityRecord({ password: 'hash' }))
      .mockRejectedValueOnce({ code: 11000 });

    const repository = new AuthAccountRepository();
    await expect(
      repository.createPending({
        email: 'user@example.com',
        passwordHash: 'hash',
        verificationTokenHash: 'verify-hash',
        verificationExpires: now,
        displayName: 'User',
        locale: 'en',
        signupOrigin: { signupLocale: 'en', signupCountry: 'SG' },
      }),
    ).resolves.toMatchObject({ email: 'user@example.com' });
    expect(mocks.create).toHaveBeenCalledWith({
      email: 'user@example.com',
      password: 'hash',
      role: 'user',
      disable: 0,
      authVersion: 0,
      disabledAt: null,
      disabledBy: null,
      displayName: 'User',
      locale: 'en',
      signupLocale: 'en',
      signupCountry: 'SG',
      emailVerificationTokenHash: 'verify-hash',
      emailVerificationExpires: now,
    });

    await expect(
      repository.createPending({
        email: 'user@example.com',
        passwordHash: 'hash',
        verificationTokenHash: 'verify-hash',
        verificationExpires: now,
        signupOrigin: { signupLocale: 'vi', signupCountry: null },
      }),
    ).resolves.toBeNull();
  });

  it('issues password-reset and email-verification tokens with typed filters', async () => {
    mocks.updateOne
      .mockResolvedValueOnce({ matchedCount: 1 })
      .mockResolvedValueOnce({ matchedCount: 0 })
      .mockResolvedValueOnce({ matchedCount: 1 })
      .mockResolvedValueOnce({ matchedCount: 0 });
    const repository = new AuthAccountRepository();

    await expect(
      repository.issuePasswordResetToken('user@example.com', 'reset-hash', now),
    ).resolves.toBe(true);
    await expect(
      repository.issuePasswordResetToken('user@example.com', 'reset-hash', now),
    ).resolves.toBe(false);
    expect(mocks.updateOne).toHaveBeenNthCalledWith(
      1,
      { email: 'user@example.com', disable: 0 },
      {
        $set: {
          passwordResetTokenHash: 'reset-hash',
          passwordResetExpires: now,
        },
      },
    );

    await expect(
      repository.issueVerificationToken('user@example.com', 'verify-hash', now),
    ).resolves.toBe(true);
    await expect(
      repository.issueVerificationToken('user@example.com', 'verify-hash', now),
    ).resolves.toBe(false);
    expect(mocks.updateOne).toHaveBeenNthCalledWith(
      3,
      {
        email: 'user@example.com',
        password: { $type: 'string' },
        emailVerified: null,
        disable: 0,
      },
      {
        $set: {
          emailVerificationTokenHash: 'verify-hash',
          emailVerificationExpires: now,
        },
      },
    );
  });

  it('loads security, login, and session projections for active accounts only', async () => {
    const securitySelect =
      'email role password authIdentities emailVerified emailVerificationTokenHash ' +
      'emailVerificationExpires passwordResetTokenHash passwordResetExpires';
    const loginSelect =
      'email role password emailVerified avatar displayName passwordChangedAt authVersion ' +
      'failedLoginAttempts failedLoginWindowStart lockedUntil';
    const sessionSelect =
      'email role emailVerified avatar displayName passwordChangedAt authVersion';

    mocks.findOne
      .mockReturnValueOnce(
        queryChain(
          identityRecord({
            password: 'hash',
            emailVerified: now,
          }),
        ),
      )
      .mockReturnValueOnce(
        queryChain(
          identityRecord({
            password: 'hash',
            authVersion: 2,
            failedLoginAttempts: 2,
            lockedUntil: new Date('2026-07-17T00:00:00.000Z'),
          }),
        ),
      )
      .mockReturnValueOnce(
        queryChain(
          identityRecord({
            avatar: 'https://example.com/a.png',
            displayName: 'User',
            passwordChangedAt: now,
            authVersion: 2,
          }),
        ),
      );

    const repository = new AuthAccountRepository();
    await expect(repository.findByEmail('user@example.com')).resolves.toMatchObject({
      passwordHash: 'hash',
      emailVerified: now,
    });
    expect(mocks.findOne).toHaveBeenNthCalledWith(1, {
      email: 'user@example.com',
      disable: 0,
    });
    expect(mocks.findOne.mock.results[0]?.value.select).toHaveBeenCalledWith(securitySelect);

    await expect(repository.findLoginAccount('user@example.com')).resolves.toMatchObject({
      failedLoginAttempts: 2,
      authVersion: 2,
    });
    expect(mocks.findOne).toHaveBeenNthCalledWith(2, {
      email: 'user@example.com',
      disable: 0,
    });
    expect(mocks.findOne.mock.results[1]?.value.select).toHaveBeenCalledWith(loginSelect);

    await expect(repository.findSessionUser(accountId)).resolves.toMatchObject({
      id: accountId,
      displayName: 'User',
      passwordChangedAt: now.getTime(),
      authVersion: 2,
    });
    expect(mocks.findOne).toHaveBeenNthCalledWith(
      3,
      expect.objectContaining({
        disable: 0,
      }),
    );
    expect(mocks.findOne.mock.results[2]?.value.select).toHaveBeenCalledWith(sessionSelect);
    await expect(repository.findSessionUser('not-an-object-id')).resolves.toBeNull();
  });

  it('returns null when security or login accounts are missing', async () => {
    mocks.findOne.mockReturnValue(queryChain(null));
    const repository = new AuthAccountRepository();
    await expect(repository.findByEmail('missing@example.com')).resolves.toBeNull();
    await expect(repository.findLoginAccount('missing@example.com')).resolves.toBeNull();
  });

  it('creates pending accounts without optional displayName and rethrows non-duplicate errors', async () => {
    mocks.create
      .mockResolvedValueOnce(identityRecord({ password: 'hash' }))
      .mockRejectedValueOnce(new Error('write concern failed'));

    const repository = new AuthAccountRepository();
    await repository.createPending({
      email: 'user@example.com',
      passwordHash: 'hash',
      verificationTokenHash: 'verify-hash',
      verificationExpires: now,
      signupOrigin: { signupLocale: 'vi', signupCountry: null },
    });
    expect(mocks.create).toHaveBeenCalledWith({
      email: 'user@example.com',
      password: 'hash',
      role: 'user',
      disable: 0,
      authVersion: 0,
      disabledAt: null,
      disabledBy: null,
      signupLocale: 'vi',
      signupCountry: null,
      emailVerificationTokenHash: 'verify-hash',
      emailVerificationExpires: now,
    });
    expect(mocks.create.mock.calls[0]?.[0]).not.toHaveProperty('displayName');

    // Second call must use the rejected mock (first resolved already consumed).
    await expect(
      repository.createPending({
        email: 'user@example.com',
        passwordHash: 'hash',
        verificationTokenHash: 'verify-hash',
        verificationExpires: now,
        signupOrigin: { signupLocale: 'vi', signupCountry: null },
      }),
    ).rejects.toThrow('write concern failed');
  });

  it('stores guest claim hashes on a pending account only when there are some (RIN-1310)', async () => {
    mocks.create.mockResolvedValue(identityRecord({ password: 'hash' }));
    const repository = new AuthAccountRepository();
    const base = {
      email: 'user@example.com',
      passwordHash: 'hash',
      verificationTokenHash: 'verify-hash',
      verificationExpires: now,
      signupOrigin: { signupLocale: 'en' as const, signupCountry: null },
    };

    await repository.createPending({
      ...base,
      guestClaimHashes: ['a'.repeat(64)],
      guestDraftHashes: ['c'.repeat(64)],
    });
    await repository.createPending({ ...base, guestClaimHashes: [], guestDraftHashes: [] });

    expect(mocks.create.mock.calls[0]?.[0]).toMatchObject({
      guestClaimHashes: ['a'.repeat(64)],
      guestDraftHashes: ['c'.repeat(64)],
    });
    expect(mocks.create.mock.calls[1]?.[0]).not.toHaveProperty('guestClaimHashes');
    expect(mocks.create.mock.calls[1]?.[0]).not.toHaveProperty('guestDraftHashes');
  });

  it('returns the guest claim hashes from the verified pre-image, and null for an unknown token (RIN-1310)', async () => {
    const repository = new AuthAccountRepository();
    mocks.findOneAndUpdate.mockReturnValueOnce(
      queryChain(
        identityRecord({ guestClaimHashes: ['b'.repeat(64)], guestDraftHashes: ['d'.repeat(64)] }),
      ),
    );

    await expect(repository.verifyEmail('verification-hash', now)).resolves.toEqual({
      id: accountId,
      email: 'user@example.com',
      role: 'user',
      guestClaimHashes: ['b'.repeat(64)],
      guestDraftHashes: ['d'.repeat(64)],
    });
    await expect(repository.verifyEmail('unknown-hash', now)).resolves.toBeNull();
  });

  it('unsets every password-reset and verification field on successful reset', async () => {
    mocks.findOneAndUpdate.mockReturnValue(queryChain(identityRecord()));

    await new AuthAccountRepository().resetPassword(accountId, 'reset-hash', 'password-hash', now);

    expect(mocks.findOneAndUpdate).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({
        $unset: {
          passwordResetTokenHash: 1,
          passwordResetExpires: 1,
          failedLoginWindowStart: 1,
          lockedUntil: 1,
          emailVerificationTokenHash: 1,
          emailVerificationExpires: 1,
        },
      }),
      { returnDocument: 'after' },
    );
    expect(mocks.findOneAndUpdate.mock.results[0]?.value.select).toHaveBeenCalledWith('email role');
  });

  it('records successful logins and google upserts with optional profile fields', async () => {
    mocks.findOneAndUpdate
      .mockReturnValueOnce(
        queryChain(
          identityRecord({
            displayName: 'User',
            passwordChangedAt: null,
            authVersion: 1,
          }),
        ),
      )
      .mockReturnValueOnce(queryChain(null))
      .mockReturnValueOnce(
        queryChain(
          identityRecord({
            displayName: 'User',
            passwordChangedAt: null,
            authVersion: 1,
          }),
        ),
      )
      .mockReturnValueOnce(queryChain(null))
      .mockReturnValueOnce(queryChain(null))
      .mockReturnValueOnce(
        queryChain({
          value: identityRecord({
            displayName: 'Google User',
            avatar: 'https://example.com/g.png',
            passwordChangedAt: null,
            authVersion: 1,
          }),
          lastErrorObject: { updatedExisting: true },
        }),
      )
      .mockReturnValueOnce(queryChain(null))
      .mockReturnValueOnce(queryChain(null))
      .mockReturnValueOnce(queryChain(null));
    const repository = new AuthAccountRepository();

    await expect(
      repository.recordSuccessfulLogin(accountId, 'hash', {
        now,
        ip: '127.0.0.1',
        expectedAuthVersion: 0,
        passwordHash: 'new-hash',
      }),
    ).resolves.toMatchObject({ authVersion: 1 });
    expect(mocks.findOneAndUpdate).toHaveBeenNthCalledWith(
      1,
      {
        _id: expect.any(Types.ObjectId),
        password: 'hash',
        authVersion: 0,
        disable: 0,
      },
      {
        $set: {
          failedLoginAttempts: 0,
          failedLoginWindowStart: null,
          lockedUntil: null,
          lastLoginAt: now,
          lastLoginIp: '127.0.0.1',
          password: 'new-hash',
        },
        $inc: { authVersion: 1 },
      },
      { returnDocument: 'after' },
    );

    await expect(
      repository.recordSuccessfulLogin(accountId, 'wrong-hash', {
        now,
        ip: '127.0.0.1',
        expectedAuthVersion: 0,
      }),
    ).resolves.toBeNull();

    await expect(
      repository.recordSuccessfulLogin(accountId, 'hash', {
        now,
        ip: '10.0.0.1',
        expectedAuthVersion: 0,
      }),
    ).resolves.toMatchObject({ authVersion: 1 });

    await expect(
      repository.resolveVerifiedGoogleAccount({
        subject: 'google-sub',
        email: 'user@example.com',
        now,
        ip: '127.0.0.1',
        displayName: 'Google User',
        avatar: 'https://example.com/g.png',
      }),
    ).resolves.toMatchObject({
      email: 'user@example.com',
      displayName: 'Google User',
      authVersion: 1,
      isNewAccount: false,
    });
    expect(mocks.findOneAndUpdate).toHaveBeenNthCalledWith(
      6,
      { email: 'user@example.com', disable: 0 },
      expect.objectContaining({
        $set: expect.objectContaining({
          displayName: 'Google User',
          avatar: 'https://example.com/g.png',
          emailVerified: now,
          lastLoginAt: now,
          lastLoginIp: '127.0.0.1',
        }),
        $setOnInsert: {
          role: 'user',
          disable: 0,
          disabledAt: null,
          disabledBy: null,
        },
        $inc: { authVersion: 1 },
      }),
      {
        upsert: true,
        returnDocument: 'after',
        setDefaultsOnInsert: true,
        includeResultMetadata: true,
      },
    );

    await expect(
      repository.resolveVerifiedGoogleAccount({
        subject: 'google-sub',
        email: 'user@example.com',
        now,
        ip: '127.0.0.1',
      }),
    ).resolves.toBeNull();
  });

  it('reports isNewAccount only when the Google upsert inserted a new user', async () => {
    const googleRecord = identityRecord({ passwordChangedAt: null, authVersion: 1 });
    mocks.findOneAndUpdate
      .mockReturnValueOnce(queryChain(null))
      .mockReturnValueOnce(queryChain(null))
      .mockReturnValueOnce(
        queryChain({ value: googleRecord, lastErrorObject: { updatedExisting: false } }),
      )
      .mockReturnValueOnce(queryChain(googleRecord));
    const repository = new AuthAccountRepository();
    const input = { subject: 'google-sub', email: 'user@example.com', now, ip: null };

    await expect(repository.resolveVerifiedGoogleAccount(input)).resolves.toMatchObject({
      email: 'user@example.com',
      isNewAccount: true,
    });
    // Returning user: the linked-identity lookup matches, so nothing is inserted.
    await expect(repository.resolveVerifiedGoogleAccount(input)).resolves.toMatchObject({
      email: 'user@example.com',
      isNewAccount: false,
    });
  });

  it('does not report a new account when the upsert result carries no write metadata', async () => {
    mocks.findOneAndUpdate
      .mockReturnValueOnce(queryChain(null))
      .mockReturnValueOnce(queryChain(null))
      .mockReturnValueOnce(
        queryChain({ value: identityRecord({ passwordChangedAt: null, authVersion: 1 }) }),
      );

    await expect(
      new AuthAccountRepository().resolveVerifiedGoogleAccount({
        subject: 'google-sub',
        email: 'user@example.com',
        now,
        ip: null,
      }),
    ).resolves.toMatchObject({ email: 'user@example.com', isNewAccount: false });
  });

  it('clears the password and pending tokens when Google links into an unverified credentials account', async () => {
    const clearedRecord = identityRecord({ passwordChangedAt: null, authVersion: 3 });
    mocks.findOneAndUpdate
      .mockReturnValueOnce(queryChain(null))
      .mockReturnValueOnce(queryChain(clearedRecord));

    await expect(
      new AuthAccountRepository().resolveVerifiedGoogleAccount({
        subject: 'google-sub',
        email: 'user@example.com',
        now,
        ip: '127.0.0.1',
      }),
    ).resolves.toMatchObject({
      email: 'user@example.com',
      authVersion: 3,
      isNewAccount: false,
      unverifiedPasswordCleared: true,
    });
    expect(mocks.findOneAndUpdate).toHaveBeenCalledTimes(2);
    expect(mocks.findOneAndUpdate).toHaveBeenNthCalledWith(
      2,
      {
        email: 'user@example.com',
        disable: 0,
        emailVerified: { $not: { $type: 'date' } },
        password: { $type: 'string' },
      },
      {
        $set: expect.objectContaining({
          emailVerified: now,
          emailVerificationTokenHash: null,
          emailVerificationExpires: null,
          passwordResetTokenHash: null,
          passwordResetExpires: null,
        }),
        $unset: { password: 1 },
        $addToSet: { authIdentities: { provider: 'google', subject: 'google-sub' } },
        $inc: { authVersion: 1 },
      },
      { returnDocument: 'after' },
    );
  });

  it('keeps the password of an already verified account when Google links into it', async () => {
    mocks.findOneAndUpdate
      .mockReturnValueOnce(queryChain(null))
      .mockReturnValueOnce(queryChain(null))
      .mockReturnValueOnce(
        queryChain({
          value: identityRecord({ passwordChangedAt: null, authVersion: 1 }),
          lastErrorObject: { updatedExisting: true },
        }),
      );

    const resolved = await new AuthAccountRepository().resolveVerifiedGoogleAccount({
      subject: 'google-sub',
      email: 'user@example.com',
      now,
      ip: null,
    });

    expect(resolved).toMatchObject({ isNewAccount: false });
    expect(resolved).not.toHaveProperty('unverifiedPasswordCleared');
    const upsertUpdate = mocks.findOneAndUpdate.mock.calls[2]?.[1] as Record<string, unknown>;
    expect(upsertUpdate).not.toHaveProperty('$unset');
  });

  it('treats a concurrent Google sign-in that won the E11000 race as a returning account', async () => {
    const duplicateKeyError = Object.assign(new Error('E11000 duplicate key error'), {
      code: 11000,
      keyPattern: { email: 1 },
    });
    mocks.findOneAndUpdate
      .mockReturnValueOnce(queryChain(null))
      .mockReturnValueOnce(queryChain(null))
      .mockReturnValueOnce({
        select: () => ({
          lean: vi.fn().mockRejectedValueOnce(duplicateKeyError),
        }),
      })
      .mockReturnValueOnce(queryChain(identityRecord({ passwordChangedAt: null, authVersion: 2 })));

    await expect(
      new AuthAccountRepository().resolveVerifiedGoogleAccount({
        subject: 'google-sub',
        email: 'user@example.com',
        now,
        ip: '127.0.0.1',
      }),
    ).resolves.toMatchObject({ email: 'user@example.com', isNewAccount: false });
  });

  it('rejects Google upsert generically on E11000 disabled-email collision', async () => {
    const duplicateKeyError = Object.assign(new Error('E11000 duplicate key error'), {
      code: 11000,
      keyPattern: { email: 1 },
    });
    // Mongoose chain rejects at lean() when the upsert hits the unique email index.
    mocks.findOneAndUpdate
      .mockReturnValueOnce(queryChain(null))
      .mockReturnValueOnce(queryChain(null))
      .mockReturnValueOnce({
        select: () => ({
          lean: vi.fn().mockRejectedValueOnce(duplicateKeyError),
        }),
      })
      .mockReturnValueOnce(queryChain(null));

    await expect(
      new AuthAccountRepository().resolveVerifiedGoogleAccount({
        subject: 'disabled-google-sub',
        email: 'disabled-owner@example.com',
        now,
        ip: '127.0.0.1',
      }),
    ).resolves.toBeNull();
  });

  it('rethrows a non-duplicate Google upsert error without the identity fallback lookup', async () => {
    const writeError = new Error('write concern failed');
    mocks.findOneAndUpdate
      .mockReturnValueOnce(queryChain(null))
      .mockReturnValueOnce(queryChain(null))
      .mockReturnValueOnce({
        select: () => ({
          lean: vi.fn().mockRejectedValueOnce(writeError),
        }),
      });

    await expect(
      new AuthAccountRepository().resolveVerifiedGoogleAccount({
        subject: 'google-sub',
        email: 'user@example.com',
        now,
        ip: '127.0.0.1',
      }),
    ).rejects.toBe(writeError);
    expect(mocks.findOneAndUpdate).toHaveBeenCalledTimes(3);
  });

  it('fails successful-login CAS when authVersion diverges after disable/restore', async () => {
    mocks.findOneAndUpdate.mockReturnValueOnce(queryChain(null));

    await expect(
      new AuthAccountRepository().recordSuccessfulLogin(accountId, 'hash', {
        now,
        ip: '127.0.0.1',
        expectedAuthVersion: 0,
      }),
    ).resolves.toBeNull();

    expect(mocks.findOneAndUpdate).toHaveBeenCalledWith(
      {
        _id: expect.anything(),
        password: 'hash',
        authVersion: 0,
        disable: 0,
      },
      expect.any(Object),
      { returnDocument: 'after' },
    );
  });

  it('maps failed-login lockouts and open attempt windows', async () => {
    mocks.findOneAndUpdate
      .mockReturnValueOnce(
        queryChain({
          failedLoginAttempts: 0,
          lockedUntil: new Date('2026-07-16T00:15:00.000Z'),
        }),
      )
      .mockReturnValueOnce(
        queryChain({
          failedLoginAttempts: 2,
          lockedUntil: null,
        }),
      )
      .mockReturnValueOnce(queryChain(null));

    const repository = new AuthAccountRepository();
    const policy = { maxAttempts: 5, windowMs: 15 * 60_000, lockoutMs: 15 * 60_000 };

    await expect(repository.recordFailedLogin(accountId, now, policy)).resolves.toEqual({
      attempts: 5,
      lockedUntil: new Date('2026-07-16T00:15:00.000Z'),
    });
    await expect(repository.recordFailedLogin(accountId, now, policy)).resolves.toEqual({
      attempts: 2,
    });
    await expect(repository.recordFailedLogin(accountId, now, policy)).resolves.toBeNull();
  });

  it('rejects malformed account ids before login mutation queries', async () => {
    const repository = new AuthAccountRepository();
    const policy = { maxAttempts: 5, windowMs: 15 * 60_000, lockoutMs: 15 * 60_000 };

    await expect(repository.recordFailedLogin('invalid-id', now, policy)).resolves.toBeNull();
    await expect(
      repository.recordSuccessfulLogin('invalid-id', 'hash', {
        now,
        ip: '127.0.0.1',
        expectedAuthVersion: 0,
      }),
    ).resolves.toBeNull();
    expect(mocks.findOneAndUpdate).not.toHaveBeenCalled();
    expect(mocks.updateOne).not.toHaveBeenCalled();
  });

  it('stores a locale only on an account that has none (RIN-1263)', async () => {
    const repository = new AuthAccountRepository();
    mocks.updateOne.mockResolvedValue({ modifiedCount: 1 });

    await repository.rememberLocaleIfMissing(accountId, 'en');
    expect(mocks.updateOne).toHaveBeenCalledWith(
      { _id: new Types.ObjectId(accountId), locale: null },
      { $set: { locale: 'en' } },
    );

    mocks.updateOne.mockClear();
    await repository.rememberLocaleIfMissing('invalid-id', 'vi');
    expect(mocks.updateOne).not.toHaveBeenCalled();
  });

  it('records a signup origin only on an account that has none (RIN-1268)', async () => {
    mocks.updateOne.mockResolvedValue({ matchedCount: 1 });
    const repository = new AuthAccountRepository();
    const accountId = '507f191e810c19729de860ea';

    await repository.recordSignupOriginIfMissing(accountId, {
      signupLocale: 'en',
      signupCountry: null,
    });
    expect(mocks.updateOne).toHaveBeenCalledWith(
      { _id: new Types.ObjectId(accountId), signupLocale: null },
      { $set: { signupLocale: 'en', signupCountry: null } },
    );

    mocks.updateOne.mockClear();
    await repository.recordSignupOriginIfMissing('invalid-id', {
      signupLocale: 'vi',
      signupCountry: 'VN',
    });
    expect(mocks.updateOne).not.toHaveBeenCalled();
  });

  it('builds the failed-login window floor and lockout pipeline from policy timings', async () => {
    mocks.findOneAndUpdate.mockReturnValue(
      queryChain({ failedLoginAttempts: 1, lockedUntil: null }),
    );
    const policy = { maxAttempts: 5, windowMs: 15 * 60_000, lockoutMs: 30 * 60_000 };
    const windowFloor = new Date(now.getTime() - policy.windowMs);
    const lockoutUntil = new Date(now.getTime() + policy.lockoutMs);
    const inWindow = {
      $and: [
        { $ne: [{ $ifNull: ['$failedLoginWindowStart', null] }, null] },
        { $gte: ['$failedLoginWindowStart', windowFloor] },
      ],
    };
    const nextAttempts = {
      $add: [
        {
          $cond: [inWindow, { $ifNull: ['$failedLoginAttempts', 0] }, 0],
        },
        1,
      ],
    };
    const shouldLock = { $gte: [nextAttempts, policy.maxAttempts] };

    await new AuthAccountRepository().recordFailedLogin(accountId, now, policy);

    expect(mocks.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: expect.any(Types.ObjectId), disable: 0 },
      [
        {
          $set: {
            failedLoginAttempts: { $cond: [shouldLock, 0, nextAttempts] },
            failedLoginWindowStart: {
              $cond: [
                shouldLock,
                null,
                {
                  $cond: [inWindow, '$failedLoginWindowStart', now],
                },
              ],
            },
            lockedUntil: {
              $cond: [shouldLock, lockoutUntil, null],
            },
          },
        },
      ],
      { returnDocument: 'after', updatePipeline: true },
    );
    expect(mocks.findOneAndUpdate.mock.results[0]?.value.select).toHaveBeenCalledWith(
      'failedLoginAttempts lockedUntil',
    );
  });
});
