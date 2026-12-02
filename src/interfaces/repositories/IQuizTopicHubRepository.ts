import type {
  QuizTopicAssignmentRecord,
  QuizTopicRecord,
} from '@/interfaces/repositories/IQuizTopicAdminRepository';
import type { PublicQuizAuthorRecord } from '@/interfaces/repositories/IQuizRepository';

export interface QuizTopicHubAssignmentRecord extends QuizTopicAssignmentRecord {
  /** The most recent change to the assignment, when present on the stored row. */
  updatedAt?: Date;
}

/** The fields a topic hub needs from one assigned quiz, nothing else (RIN-1248). */
export interface QuizTopicHubQuizRecord {
  id: string;
  slug: string;
  title: string;
  visibility: string;
  authorId: string | null;
  /** Name and avatar for the hub card (RIN-1469); null for a deleted author. */
  author: PublicQuizAuthorRecord | null;
  questionCount: number;
  /** Personal data flagged with no admin clear in force (RIN-1341). */
  personalDataFlagged: boolean;
  /** Under a report hold (RIN-1341). */
  indexHold: boolean;
  createdAt: Date;
  /** Last content edit (RIN-2021); absent on quizzes not edited since the field existed. */
  contentUpdatedAt?: Date;
}

/** Public-side reads on `quiztopics`, `quiztopicassignments` and the assigned quizzes. */
export interface IQuizTopicHubRepository {
  /** The published topic with this slug, or null. */
  findPublishedTopicBySlug(slug: string): Promise<QuizTopicRecord | null>;
  /** The published topic this quiz is assigned to, or null (a quiz has at most one). */
  findPublishedTopicByQuizId(quizId: string): Promise<QuizTopicRecord | null>;
  /** Published topics, sorted by `order`. */
  listPublishedTopics(): Promise<QuizTopicRecord[]>;
  /** Assignments of these topics, sorted by topic, then `order`. */
  listAssignmentsByTopicIds(topicIds: readonly string[]): Promise<QuizTopicHubAssignmentRecord[]>;
  /** Public quizzes among these ids; private or deleted ones are left out. */
  findPublicQuizzesByIds(quizIds: readonly string[]): Promise<QuizTopicHubQuizRecord[]>;
}
