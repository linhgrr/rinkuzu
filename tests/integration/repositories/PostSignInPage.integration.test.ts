import { Types } from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import connectDB from '@/lib/mongoose';
import Attempt from '@/models/Attempt';
import QuizProgress from '@/models/QuizProgress';
import User from '@/models/User';
import { PostSignInPageRepository } from '@/repositories/PostSignInPageRepository';
import { integrationDatabaseUri } from '../../setup/integration-db';

const NOW = new Date('2026-12-03T10:00:00.000Z');
const DAY_MS = 86_400_000;

interface SeedUser {
  email?: string;
  createdAt?: Date;
  role?: string;
  isTestAccount?: boolean;
  disable?: number;
}

/** RIN-2085: the post-sign-in page set is written only inside the window, firstPage once. */
describe('PostSignInPageRepository', () => {
  const repository = new PostSignInPageRepository();
  let seq = 0;

  async function seedUser(overrides: SeedUser = {}): Promise<Types.ObjectId> {
    seq += 1;
    const _id = new Types.ObjectId();
    await User.collection.insertOne({
      _id,
      email: `learner-${seq}@learners.fixture`,
      role: 'user',
      disable: 0,
      authVersion: 0,
      createdAt: new Date(NOW.getTime() - 2 * DAY_MS),
      ...overrides,
    });
    return _id;
  }

  async function postSignIn(id: Types.ObjectId): Promise<unknown> {
    const row = await User.collection.findOne({ _id: id }, { projection: { postSignIn: 1 } });
    return row?.['postSignIn'];
  }

  beforeAll(async () => {
    process.env['MONGODB_URI'] = integrationDatabaseUri();
    await connectDB();
  }, 15_000);

  beforeEach(async () => {
    await Promise.all([
      User.deleteMany({ email: /@(learners|example)\.(fixture|test)$/ }),
      Attempt.collection.deleteMany({}),
      QuizProgress.collection.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    await User.deleteMany({ email: /@(learners|example)\.(fixture|test)$/ });
  });

  it('keeps a set of at most five page types and never overwrites firstPage', async () => {
    const id = await seedUser();
    for (const page of ['dashboard', 'create', 'dashboard', 'quiz', 'create'] as const) {
      await repository.recordPage(id.toHexString(), page, NOW);
    }
    await Promise.all(
      (['catalog', 'other', 'quiz', 'dashboard'] as const).map((page) =>
        repository.recordPage(id.toHexString(), page, NOW),
      ),
    );

    const stored = (await postSignIn(id)) as { pagesSeen: string[]; firstPage: string };
    expect(stored.firstPage).toBe('dashboard');
    expect([...stored.pagesSeen].sort()).toEqual([
      'catalog',
      'create',
      'dashboard',
      'other',
      'quiz',
    ]);
    expect(Object.keys(stored).sort()).toEqual(['firstPage', 'pagesSeen']);
  });

  it('records a learner with an opened quiz that has no answer saved', async () => {
    const id = await seedUser();
    await QuizProgress.collection.insertOne({
      userId: id,
      quiz: new Types.ObjectId(),
      answeredCount: 0,
    });
    await repository.recordPage(id.toHexString(), 'quiz', NOW);
    expect(await postSignIn(id)).toEqual({ pagesSeen: ['quiz'], firstPage: 'quiz' });
  });

  it('writes nothing once the learner has an attempt', async () => {
    const id = await seedUser();
    await Attempt.collection.insertOne({ user: id, quiz: new Types.ObjectId(), takenAt: NOW });
    await repository.recordPage(id.toHexString(), 'dashboard', NOW);
    expect(await postSignIn(id)).toBeUndefined();
  });

  it('writes nothing once the learner saved an answer in a quiz in progress', async () => {
    const id = await seedUser();
    await QuizProgress.collection.insertOne({
      userId: id,
      quiz: new Types.ObjectId(),
      answeredCount: 1,
    });
    await repository.recordPage(id.toHexString(), 'dashboard', NOW);
    expect(await postSignIn(id)).toBeUndefined();
  });

  it('stops recording after the first quiz start but keeps what it had', async () => {
    const id = await seedUser();
    await repository.recordPage(id.toHexString(), 'create', NOW);
    await Attempt.collection.insertOne({ user: id, quiz: new Types.ObjectId(), takenAt: NOW });
    await repository.recordPage(id.toHexString(), 'quiz', NOW);
    expect(await postSignIn(id)).toEqual({ pagesSeen: ['create'], firstPage: 'create' });
  });

  it.each([
    ['signed up 7 days ago', { createdAt: new Date(NOW.getTime() - 7 * DAY_MS) }],
    ['signed up 30 days ago', { createdAt: new Date(NOW.getTime() - 30 * DAY_MS) }],
    ['a test account', { isTestAccount: true }],
    ['a reserved test address', { email: 'qa-learner@example.test' }],
    ['an admin', { role: 'admin' }],
    ['a disabled account', { disable: 1 }],
  ])('writes nothing for a learner %s', async (_label, overrides) => {
    const id = await seedUser(overrides);
    await repository.recordPage(id.toHexString(), 'dashboard', NOW);
    expect(await postSignIn(id)).toBeUndefined();
  });

  it('ignores an id that is not an ObjectId', async () => {
    await expect(repository.recordPage('not-an-id', 'dashboard', NOW)).resolves.toBeUndefined();
  });
});
