import { z } from 'zod';

/**
 * After-sign-in parts of an activation week row (RIN-1956, RIN-2086): counts
 * only, never a learner id.
 */
const countSchema = z.number().int().min(0);

/** RIN-2086: the `noAction` learners by the furthest page type opened after sign-in. */
const noActionBreakdownSchema = z
  .object({
    noPageAfterSignIn: countSchema,
    dashboardOnly: countSchema,
    openedCatalogOrQuiz: countSchema,
    openedCreate: countSchema,
    otherOnly: countSchema,
  })
  .strict();

/** RIN-1956: signed-in signups with no started quiz, by the furthest stage reached. */
export const afterSignInSchema = z
  .object({
    draftReady: countSchema,
    draftFailed: countSchema,
    draftInProgress: countSchema,
    openedQuizNoSubmit: countSchema,
    noAction: countSchema,
    noActionBreakdown: noActionBreakdownSchema,
  })
  .strict();

/** RIN-2086: the `noAction` learners by the first page type opened after sign-in. */
export const firstPageAfterSignInSchema = z
  .object({
    dashboard: countSchema,
    create: countSchema,
    quiz: countSchema,
    catalog: countSchema,
    other: countSchema,
    none: countSchema,
  })
  .strict();

/** A draft source x stored error code and its learners; codes only, never error text. */
export const draftFailureSchema = z
  .object({
    source: z.enum(['pdf', 'text', 'manual', 'docx', 'pptx', 'image', 'adaptive_upload', 'other']),
    reason: z.string().regex(/^[a-z][a-z0-9_]{0,63}$/),
    count: countSchema,
  })
  .strict();
