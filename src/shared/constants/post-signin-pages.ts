/**
 * Kinds of page a new learner opens after sign-in (RIN-2084, RIN-2085). Stored
 * on the user as `postSignIn.pagesSeen` (a set of these) and
 * `postSignIn.firstPage`; never a URL.
 */
export const POST_SIGN_IN_PAGES = ['dashboard', 'create', 'quiz', 'catalog', 'other'] as const;

export type PostSignInPage = (typeof POST_SIGN_IN_PAGES)[number];

/** Nothing is recorded for a learner whose signup is older than this. */
export const POST_SIGN_IN_WINDOW_DAYS = 7;
