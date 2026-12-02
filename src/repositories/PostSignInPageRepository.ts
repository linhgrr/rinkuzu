import { Types } from 'mongoose';
import connectDB from '@/lib/mongoose';
import Attempt from '@/models/Attempt';
import QuizProgress from '@/models/QuizProgress';
import User from '@/models/User';
import { LEARNER_FILTER } from '@/repositories/AdminStatsRepository';
import type { IPostSignInPageRepository } from '@/interfaces/repositories/IPostSignInPageRepository';
import {
  POST_SIGN_IN_WINDOW_DAYS,
  type PostSignInPage,
} from '@/shared/constants/post-signin-pages';

const DAY_MS = 86_400_000;

export class PostSignInPageRepository implements IPostSignInPageRepository {
  /**
   * Two round trips. First, whether the learner started a quiz, read the way
   * the activation cohort reads it (RIN-1956): any attempt (`Attempt
   * {user:1,takenAt:-1}`) or a quiz in progress with an answer saved
   * (`QuizProgress {userId:1,updatedAt:-1}`), both index point lookups run in
   * parallel. Reading the facts at write time needs no change to the quiz
   * paths and cannot drift from them. Then one `bulkWrite` of two `_id`
   * updates under the same filter: `$addToSet` (at most the five page types),
   * and `firstPage` only where it is still absent, so it is never overwritten.
   */
  async recordPage(userId: string, page: PostSignInPage, now: Date): Promise<void> {
    if (!Types.ObjectId.isValid(userId)) return;
    const id = new Types.ObjectId(userId);
    await connectDB();

    const [attempted, inProgress] = await Promise.all([
      Attempt.exists({ user: id }),
      QuizProgress.exists({ userId: id, answeredCount: { $gte: 1 } }),
    ]);
    if (attempted || inProgress) return;

    const filter = {
      ...LEARNER_FILTER,
      _id: id,
      createdAt: { $gt: new Date(now.getTime() - POST_SIGN_IN_WINDOW_DAYS * DAY_MS) },
    };
    await User.bulkWrite(
      [
        { updateOne: { filter, update: { $addToSet: { 'postSignIn.pagesSeen': page } } } },
        {
          updateOne: {
            filter: { ...filter, 'postSignIn.firstPage': { $exists: false } },
            update: { $set: { 'postSignIn.firstPage': page } },
          },
        },
      ],
      { ordered: false },
    );
  }
}
