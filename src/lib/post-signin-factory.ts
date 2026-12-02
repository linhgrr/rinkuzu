import type { IPostSignInPageRepository } from '@/interfaces/repositories/IPostSignInPageRepository';
import { PostSignInPageRepository } from '@/repositories/PostSignInPageRepository';

let repository: IPostSignInPageRepository | undefined;

/** The post-sign-in page store (RIN-2085), one per process. */
export function getPostSignInPageRepository(): IPostSignInPageRepository {
  repository ??= new PostSignInPageRepository();
  return repository;
}
