import 'server-only';

import { z } from 'zod';

import type { AdminAdaptiveLearnerEvents } from '@/interfaces/repositories/IAdminStatsRepository';
import { proxyAdaptiveRequest } from './proxy';

/**
 * Server-side client for the API's `GET /admin/activation/adaptive-events`
 * (RIN-669): per-learner Path B events that the activation stats merge with
 * the web's quiz data. Called with the service token and `x-user-role: admin`
 * through the adaptive proxy; never exposed to the browser.
 */

const TARGET_PATH = '/admin/activation/adaptive-events';
/** The stats answer quiz-only rather than wait longer than this. */
const ADAPTIVE_EVENTS_TIMEOUT_MS = 2_000;

// An instant with a zone designator, or a naive one the API means as UTC.
const ZONED_INSTANT = /(?:Z|[+-]\d{2}:?\d{2})$/i;
/** An API instant as a `Date`; also used by the review-facts client (RIN-1364). */
export const instantSchema = z
  .string()
  .transform((value) => new Date(ZONED_INSTANT.test(value) ? value : `${value}Z`))
  .refine((date) => !Number.isNaN(date.getTime()), 'invalid instant');

/**
 * RIN-1955 draft outcome. Codes are only kept when they look like a code, so
 * no free text can reach the stats even if the API ever sent some.
 */
const DRAFT_SOURCES = ['pdf', 'text', 'manual', 'docx', 'pptx', 'image'] as const;
const ERROR_CODE = /^[a-z][a-z0-9_]{0,63}$/;

function draftSource(sourceType: string, fileType: string | null | undefined): string {
  const source = fileType ?? sourceType;
  return (DRAFT_SOURCES as readonly string[]).includes(source) ? source : 'other';
}

const errorCodeSchema = z
  .string()
  .nullish()
  .transform((code) => (code == null ? null : ERROR_CODE.test(code) ? code : 'other'));

const draftOutcomeSchema = z
  .object({
    source_type: z.string(),
    source_file_type: z.string().nullish(),
    created_at: instantSchema,
    ready_at: instantSchema.nullish(),
    failed_at: instantSchema.nullish(),
    error_code: errorCodeSchema,
  })
  .transform((outcome) => ({
    source: draftSource(outcome.source_type, outcome.source_file_type),
    createdAt: outcome.created_at,
    readyAt: outcome.ready_at ?? null,
    failedAt: outcome.failed_at ?? null,
    errorCode: outcome.error_code,
  }));

const failedUploadSchema = z
  .object({ at: instantSchema, error_code: errorCodeSchema })
  .transform((upload) => ({ at: upload.at, errorCode: upload.error_code }));

const learnerSchema = z.object({
  user_id: z.string(),
  first_completion_at: instantSchema.nullable(),
  completions: z.array(instantSchema),
  succeeded_uploads: z.array(instantSchema),
  // RIN-1955: optional, so the stats still work against an API without them.
  draft_outcomes: z.array(draftOutcomeSchema).optional(),
  failed_uploads: z.array(failedUploadSchema).optional(),
  started_uploads: z.array(instantSchema).optional(),
});

const envelopeSchema = z.object({
  success: z.literal(true),
  data: z.object({ learners: z.array(learnerSchema) }),
});

/** Thrown with a message that never carries response content or user data. */
class AdaptiveEventsUnavailableError extends Error {
  constructor(reason: string) {
    super(`adaptive activation events unavailable: ${reason}`);
    this.name = 'AdaptiveEventsUnavailableError';
  }
}

/**
 * Events in `[from, to)`. `actorId` is the admin reading the stats, or the
 * all-zero service id. Throws `AdaptiveEventsUnavailableError` on any
 * non-2xx, timeout or malformed body.
 */
export async function fetchAdaptiveActivationEvents(
  from: Date,
  to: Date,
  actorId: string,
): Promise<AdminAdaptiveLearnerEvents[]> {
  const url = new URL(`http://internal/api/adaptive${TARGET_PATH}`);
  url.searchParams.set('from', from.toISOString());
  url.searchParams.set('to', to.toISOString());
  const response = await proxyAdaptiveRequest(
    new Request(url, { method: 'GET' }),
    TARGET_PATH,
    { userId: actorId, userRole: 'admin' },
    { method: 'GET', timeoutMs: ADAPTIVE_EVENTS_TIMEOUT_MS },
  );
  if (!response.ok) throw new AdaptiveEventsUnavailableError(`status ${response.status}`);

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new AdaptiveEventsUnavailableError('body is not JSON');
  }
  const parsed = envelopeSchema.safeParse(payload);
  if (!parsed.success) throw new AdaptiveEventsUnavailableError('unexpected body shape');
  return parsed.data.data.learners.map((learner) => ({
    userId: learner.user_id,
    firstCompletionAt: learner.first_completion_at,
    completions: learner.completions,
    succeededUploads: learner.succeeded_uploads,
    ...(learner.draft_outcomes && { draftOutcomes: learner.draft_outcomes }),
    ...(learner.failed_uploads && { failedUploads: learner.failed_uploads }),
    ...(learner.started_uploads && { startedUploads: learner.started_uploads }),
  }));
}
