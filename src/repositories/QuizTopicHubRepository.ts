import { Types } from 'mongoose';
import connectDB from '@/lib/mongoose';
import QuizModel from '@/models/Quiz';
import QuizTopicModel from '@/models/QuizTopic';
import QuizTopicAssignmentModel from '@/models/QuizTopicAssignment';
import { QUIZ_INDEX_BLOCK_PROJECTION } from '@/repositories/quiz-index-filter';
import {
  PUBLIC_QUIZ_AUTHOR_LOOKUP,
  toPublicQuizAuthor,
  type PublicQuizAuthorPersistence,
} from '@/repositories/pipelines/public-quiz-author';
import {
  TOPIC_PROJECTION,
  toTopicRecord,
  type QuizTopicPersistence,
} from '@/repositories/QuizTopicAdminRepository';
import type { QuizTopicRecord } from '@/interfaces/repositories/IQuizTopicAdminRepository';
import type {
  IQuizTopicHubRepository,
  QuizTopicHubAssignmentRecord,
  QuizTopicHubQuizRecord,
} from '@/interfaces/repositories/IQuizTopicHubRepository';

interface HubAssignmentPersistence {
  _id: Types.ObjectId;
  quizId: Types.ObjectId;
  topicId: Types.ObjectId;
  order: number;
  section?: string | null;
  updatedAt?: Date;
}

interface HubQuizPersistence {
  _id: Types.ObjectId;
  slug: string;
  title?: string;
  visibility: string;
  author?: Types.ObjectId | null;
  authorIdentity?: PublicQuizAuthorPersistence[];
  questionCount: number;
  personalDataFlagged: boolean;
  indexHold: boolean;
  createdAt: Date;
  contentUpdatedAt?: Date | null;
}

const ASSIGNMENT_PROJECTION = { _id: 1, quizId: 1, topicId: 1, order: 1, section: 1, updatedAt: 1 };

function toObjectIds(ids: readonly string[]): Types.ObjectId[] {
  return ids.filter((id) => Types.ObjectId.isValid(id)).map((id) => new Types.ObjectId(id));
}

/**
 * Topic hub reads (RIN-1248, consumed by the hubs in RIN-1249). Topics number in
 * the tens and hold tens of quizzes each: every call is one indexed query
 * (`slug` unique, `{ topicId, order, createdAt }`, `_id`).
 */
export class QuizTopicHubRepository implements IQuizTopicHubRepository {
  async findPublishedTopicBySlug(slug: string): Promise<QuizTopicRecord | null> {
    await connectDB();
    const row = await QuizTopicModel.findOne({ slug, published: true }, TOPIC_PROJECTION)
      .lean<QuizTopicPersistence>()
      .exec();
    return row ? toTopicRecord(row) : null;
  }

  async findPublishedTopicByQuizId(quizId: string): Promise<QuizTopicRecord | null> {
    if (!Types.ObjectId.isValid(quizId)) return null;
    await connectDB();
    // Unique `quizId` index, then the topic by `_id`: two point reads.
    const assignment = await QuizTopicAssignmentModel.findOne(
      { quizId: new Types.ObjectId(quizId) },
      { topicId: 1 },
    )
      .lean<Pick<HubAssignmentPersistence, 'topicId'>>()
      .exec();
    if (!assignment) return null;
    const row = await QuizTopicModel.findOne(
      { _id: assignment.topicId, published: true },
      TOPIC_PROJECTION,
    )
      .lean<QuizTopicPersistence>()
      .exec();
    return row ? toTopicRecord(row) : null;
  }

  async listPublishedTopics(): Promise<QuizTopicRecord[]> {
    await connectDB();
    const rows = await QuizTopicModel.find({ published: true }, TOPIC_PROJECTION)
      .sort({ order: 1, _id: 1 })
      .lean<QuizTopicPersistence[]>()
      .exec();
    return rows.map(toTopicRecord);
  }

  async listAssignmentsByTopicIds(
    topicIds: readonly string[],
  ): Promise<QuizTopicHubAssignmentRecord[]> {
    const ids = toObjectIds(topicIds);
    if (ids.length === 0) return [];
    await connectDB();
    const rows = await QuizTopicAssignmentModel.find(
      { topicId: { $in: ids } },
      ASSIGNMENT_PROJECTION,
    )
      .sort({ topicId: 1, order: 1, createdAt: -1 })
      .lean<HubAssignmentPersistence[]>()
      .exec();
    return rows.map((row) => ({
      id: row._id.toString(),
      quizId: row.quizId.toString(),
      topicId: row.topicId.toString(),
      order: row.order,
      section: row.section ?? null,
      ...(row.updatedAt ? { updatedAt: row.updatedAt } : {}),
    }));
  }

  async findPublicQuizzesByIds(quizIds: readonly string[]): Promise<QuizTopicHubQuizRecord[]> {
    const ids = toObjectIds(quizIds);
    if (ids.length === 0) return [];
    await connectDB();
    const rows = await QuizModel.aggregate<HubQuizPersistence>([
      { $match: { _id: { $in: ids }, visibility: 'public' } },
      PUBLIC_QUIZ_AUTHOR_LOOKUP,
      {
        $project: {
          slug: 1,
          title: 1,
          visibility: 1,
          author: 1,
          authorIdentity: 1,
          createdAt: 1,
          contentUpdatedAt: 1,
          questionCount: { $size: { $ifNull: ['$questions', []] } },
          ...QUIZ_INDEX_BLOCK_PROJECTION,
        },
      },
    ]);
    return rows.map((row) => ({
      id: row._id.toString(),
      slug: row.slug,
      title: row.title ?? '',
      visibility: row.visibility,
      authorId: row.author ? row.author.toString() : null,
      author: toPublicQuizAuthor(row.authorIdentity),
      questionCount: row.questionCount,
      personalDataFlagged: row.personalDataFlagged,
      indexHold: row.indexHold,
      createdAt: row.createdAt,
      ...(row.contentUpdatedAt ? { contentUpdatedAt: row.contentUpdatedAt } : {}),
    }));
  }
}
