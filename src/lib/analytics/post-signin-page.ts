import { POST_SIGN_IN_PAGES, type PostSignInPage } from '@/shared/constants/post-signin-pages';

const LOCALE_PREFIX = /^\/(?:vi|en)(?=\/|$)/;
/** Guest upload tools under `/try`; a signed-in learner there is starting to create. */
const TRY_TOOLS = new Set(['pdf', 'photo', 'text', 'slides']);
const CATALOG_ROOTS = new Set(['explore', 'premium-quizzes', 'quizzes']);
const CREATE_ROOTS = new Set(['create', 'draft']);

function tryPage(tool: string | undefined, step: string | undefined): PostSignInPage {
  if (tool === undefined) return 'create';
  if (!TRY_TOOLS.has(tool)) return 'other';
  if (step === undefined) return 'create';
  return step === 'play' ? 'quiz' : 'other';
}

function adaptivePage(second: string | undefined): PostSignInPage {
  if (second === 'upload') return 'create';
  if (second === 'exercise') return 'quiz';
  return 'other';
}

/**
 * The kind of page a pathname is (RIN-2085). Pure; the locale prefix is
 * dropped first and anything unlisted is `other`. Only this value leaves the
 * browser, never the path.
 */
export function classifyPostSignInPath(pathname: string): PostSignInPage {
  const rest = pathname.replace(LOCALE_PREFIX, '');
  const [first, second, third] = rest.split('/').filter(Boolean);
  if (first === undefined) return 'other';
  if (first === 'dashboard') return 'dashboard';
  if (CREATE_ROOTS.has(first)) return 'create';
  if (first === 'quiz') return 'quiz';
  if (CATALOG_ROOTS.has(first)) return 'catalog';
  if (first === 'adaptive') return adaptivePage(second);
  if (first === 'try') return tryPage(second, third);
  return 'other';
}

/** The page type in a beacon body, or null when it is not one of the five. */
export function parsePostSignInPage(value: unknown): PostSignInPage | null {
  return POST_SIGN_IN_PAGES.find((page) => page === value) ?? null;
}
