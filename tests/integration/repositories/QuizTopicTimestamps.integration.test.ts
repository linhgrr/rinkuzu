import mongoose, { Types } from 'mongoose';
import { afterAll, beforeAll, expect, it } from 'vitest';
import connectDB from '@/lib/mongoose';
import QuizTopicModel from '@/models/QuizTopic';
import QuizTopicAssignmentModel from '@/models/QuizTopicAssignment';
import { QuizTopicAdminRepository } from '@/repositories/QuizTopicAdminRepository';
import { QuizTopicHubRepository } from '@/repositories/QuizTopicHubRepository';

const topicId = new Types.ObjectId();
const assignmentId = new Types.ObjectId();
const initialDate = new Date('2026-10-01T00:00:00.000Z');

beforeAll(async () => {
  await connectDB();
  await QuizTopicModel.collection.insertOne({
    _id: topicId,
    slug: `topic-timestamps-${topicId}`,
    locale: 'vi',
    name: 'Sinh học',
    intro: '',
    order: 1,
    published: true,
    createdAt: initialDate,
    updatedAt: initialDate,
  });
  await QuizTopicAssignmentModel.collection.insertOne({
    _id: assignmentId,
    topicId,
    quizId: new Types.ObjectId(),
    order: 1,
    createdAt: initialDate,
    updatedAt: initialDate,
  });
});

afterAll(async () => {
  try {
    if (mongoose.connection.readyState === 1) {
      await QuizTopicAssignmentModel.deleteOne({ _id: assignmentId });
      await QuizTopicModel.deleteOne({ _id: topicId });
    }
  } finally {
    await mongoose.disconnect();
  }
});

it('preserves a topic timestamp during renumbering and updates it on a content edit', async () => {
  const repo = new QuizTopicAdminRepository();
  const id = topicId.toString();
  const actorId = new Types.ObjectId().toString();

  await expect(repo.updateTopics([{ id, order: 2 }], actorId)).resolves.toBe(true);
  const reordered = await QuizTopicModel.findById(topicId).lean().exec();
  expect(reordered).toMatchObject({ order: 2, updatedAt: initialDate });

  await expect(repo.updateTopics([{ id, name: 'Sinh học 12', order: 3 }], actorId)).resolves.toBe(
    true,
  );
  const edited = await QuizTopicModel.findById(topicId).lean().exec();
  expect(edited).toMatchObject({ name: 'Sinh học 12', order: 3 });
  expect(edited?.updatedAt.getTime()).toBeGreaterThan(initialDate.getTime());
});

it('projects the stored assignment timestamp for the public hub', async () => {
  const repo = new QuizTopicHubRepository();
  const assignments = await repo.listAssignmentsByTopicIds([topicId.toString()]);

  expect(assignments).toEqual([
    expect.objectContaining({ id: assignmentId.toString(), updatedAt: initialDate }),
  ]);
});
