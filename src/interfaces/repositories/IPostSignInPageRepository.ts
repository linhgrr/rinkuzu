import type { PostSignInPage } from '@/shared/constants/post-signin-pages';

/**
 * Which kinds of page a new learner opened after sign-in (RIN-2085), kept off
 * `IUserRepository` so only the post-sign-in beacon writes it.
 */
export interface IPostSignInPageRepository {
  /**
   * Adds `page` to the learner's `postSignIn.pagesSeen` and sets
   * `postSignIn.firstPage` if it has none, only while the account is a
   * learner (not admin, disabled or a test account), signed up less than
   * 7 days before `now`, and has not started a quiz. Otherwise writes nothing.
   */
  recordPage(userId: string, page: PostSignInPage, now: Date): Promise<void>;
}
