import type { PublicQuizAuthorDto } from '@/dtos/quiz';

/** One indexable quiz on a topic hub (RIN-1248, rendered by RIN-1249). */
export interface QuizTopicHubQuizDto {
  slug: string;
  title: string;
  section: string | null;
  questionCount: number;
  /** For the card's author line (RIN-1469). */
  author: PublicQuizAuthorDto | null;
  /** ISO date of the last content edit, else creation (RIN-2021), for the hub's sitemap `lastModified`. */
  updatedAt: string;
}

/** A published topic with its indexable quizzes in hub order. */
export interface QuizTopicHubDto {
  slug: string;
  locale: 'vi';
  name: string;
  intro: string;
  quizzes: QuizTopicHubQuizDto[];
  /** Spec B5 (`isTopicIndexable`): false → the hub renders with `noindex`. */
  indexable: boolean;
}

/** A quiz's published topic and the other indexable quizzes in it (quiz page, C11/C12). */
export interface QuizTopicContextDto {
  slug: string;
  name: string;
  quizzes: QuizTopicHubQuizDto[];
}

/** An indexable hub, for the sitemap and the hub index. */
export interface QuizTopicHubSummaryDto {
  slug: string;
  locale: 'vi';
  name: string;
  indexableQuizCount: number;
  /** ISO date of the newest change to the topic or one of its indexable quizzes (D15). */
  lastModified: string;
}
