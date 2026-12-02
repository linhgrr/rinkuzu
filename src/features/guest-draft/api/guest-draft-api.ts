import type { GuestDraftPlayDto, GuestDraftStatusDto } from '@/dtos/guest-draft';
import type { QuizAttemptResultDto } from '@/dtos/quiz';
import type { QuizPlayViewModel } from '@/features/quiz/types/quiz-play-view-model';
import type {
  GuestDraftAttemptInput,
  GuestDraftProgress,
  GuestDraftRefusal,
  SubmittedGuestDraftAttempt,
} from '@/features/guest-draft/types/guest-draft-view-model';
import { quizTextRefusal } from '@/features/guest-draft/lib/quiz-text-limit';
import { ApiResponseError, fetchApiData } from '@/lib/api/client';
import {
  GUEST_DRAFT_LIMIT_REASON,
  GUEST_DRAFT_PLAY_SLUG,
  GUEST_DRAFT_TOKEN_HEADER,
  type GuestDraftEntry,
  type GuestDraftFileType,
  type GuestDraftOfficeSurface,
} from '@/shared/constants/guest-draft';

interface CreateGuestDraftInput {
  file: File;
  token: string;
  locale: 'vi' | 'en';
  entry: GuestDraftEntry;
  trimmedFromPages?: number;
}

function toProgress(dto: GuestDraftStatusDto): GuestDraftProgress {
  return {
    status: dto.status,
    percent: Math.max(0, Math.min(100, Math.round(dto.progressPercent))),
    questionCount: dto.questionCount,
    title: dto.title,
    failureReason: dto.failureReason,
    complete: dto.complete,
    completion: dto.completion,
  };
}

function metaReason(meta: unknown): Record<string, unknown> {
  return typeof meta === 'object' && meta !== null ? (meta as Record<string, unknown>) : {};
}

/**
 * Why the server refused an upload, in the words the page shows. The cap copy is the same
 * whichever cap fired; a too-large or too-long PDF gets the trial-limit alert.
 */
export function classifyGuestDraftError(error: unknown): GuestDraftRefusal {
  if (!(error instanceof ApiResponseError)) return 'upload_error';
  const meta = metaReason(error.meta);
  if (error.status === 429 && meta['reason'] === GUEST_DRAFT_LIMIT_REASON) return 'cap';
  if (error.status === 413 || meta['limit_pages'] !== undefined) return 'too_large';
  if (error.status === 415) return 'not_pdf';
  return 'upload_error';
}

/**
 * Why the server refused a pasted text (RIN-1539): too long is `too_large`, too short is
 * `too_short` (told apart by `quizTextRefusal`, RIN-1542), a guest cap is `cap`.
 */
export function classifyGuestTextDraftError(error: unknown, text: string): GuestDraftRefusal {
  if (!(error instanceof ApiResponseError)) return 'upload_error';
  if (error.status === 429 && metaReason(error.meta)['reason'] === GUEST_DRAFT_LIMIT_REASON) {
    return 'cap';
  }
  const refusal = quizTextRefusal(error, text);
  if (refusal === 'too_long') return 'too_large';
  return refusal ?? 'upload_error';
}

/** `POST /api/guest-drafts` (RIN-1446): the token rides in a header, never in the URL. */
export async function createGuestDraft({
  file,
  token,
  locale,
  entry,
  trimmedFromPages,
}: CreateGuestDraftInput): Promise<GuestDraftProgress> {
  const body = new FormData();
  body.append('file', file);
  body.append('locale', locale);
  body.append('entry', entry);
  if (trimmedFromPages !== undefined) body.append('trimmedFromPages', String(trimmedFromPages));
  const dto = await fetchApiData<GuestDraftStatusDto>('/api/guest-drafts', {
    method: 'POST',
    headers: { [GUEST_DRAFT_TOKEN_HEADER]: token },
    body,
  });
  return toProgress(dto);
}

interface CreateGuestTextDraftInput {
  text: string;
  token: string;
  locale: 'vi' | 'en';
  entry: GuestDraftEntry;
  /** Set when the text was read from a .docx or .pptx in the browser (RIN-1786). */
  sourceFileType?: GuestDraftFileType;
  /** The page the file was dropped on, for the daily office counter; with `sourceFileType`. */
  surface?: GuestDraftOfficeSurface;
}

/**
 * `POST /api/guest-drafts/text` (RIN-1538): pasted text instead of a PDF, same token header,
 * caps and progress as `createGuestDraft`. Refusals: 422 `guest_text_too_short` and 413
 * `guest_text_too_long`, each with `meta.limit_chars`. The text of a Word or PowerPoint
 * file goes the same way with `source_file_type` (RIN-1786): the file never leaves the browser.
 *
 * @public consumed by the /try/text page (RIN-1536 part C).
 */
export async function createGuestTextDraft({
  text,
  token,
  locale,
  entry,
  sourceFileType,
  surface,
}: CreateGuestTextDraftInput): Promise<GuestDraftProgress> {
  const dto = await fetchApiData<GuestDraftStatusDto>('/api/guest-drafts/text', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', [GUEST_DRAFT_TOKEN_HEADER]: token },
    body: JSON.stringify({
      text,
      locale,
      entry,
      ...(sourceFileType ? { source_file_type: sourceFileType, upload_surface: surface } : {}),
    }),
  });
  return toProgress(dto);
}

interface CreateGuestImageDraftInput {
  /** The prepared JPEGs (RIN-1790), in page order. */
  images: readonly Blob[];
  token: string;
  locale: 'vi' | 'en';
  entry: GuestDraftEntry;
}

/**
 * Why the server refused a photo draft (RIN-1793): a guest cap is `cap`; 422
 * `too_little_text` (the text recognition found under 200 characters, nothing was created
 * and no cap was used); 503 is the kill switch or an outage, `service_unavailable`.
 */
export function classifyGuestImageDraftError(error: unknown): GuestDraftRefusal {
  if (!(error instanceof ApiResponseError)) return 'upload_error';
  if (error.status === 429 && metaReason(error.meta)['reason'] === GUEST_DRAFT_LIMIT_REASON) {
    return 'cap';
  }
  if (error.status === 422 && error.code === 'too_little_text') return 'too_little_text';
  if (error.status === 503) return 'service_unavailable';
  return 'upload_error';
}

/**
 * `POST /api/guest-drafts/image` (RIN-1792): 1-5 prepared JPEGs as multipart `images`, same
 * token header, locale, entry and caps as the other create calls. The route reads the text
 * in the photos before it creates the draft, so this call can take up to ~20 s. The photos
 * are sent once and never stored by the page.
 */
export async function createGuestImageDraft({
  images,
  token,
  locale,
  entry,
}: CreateGuestImageDraftInput): Promise<GuestDraftProgress> {
  const body = new FormData();
  images.forEach((image, index) => body.append('images', image, `page-${index + 1}.jpg`));
  body.append('locale', locale);
  body.append('entry', entry);
  const dto = await fetchApiData<GuestDraftStatusDto>('/api/guest-drafts/image', {
    method: 'POST',
    headers: { [GUEST_DRAFT_TOKEN_HEADER]: token },
    body,
  });
  return toProgress(dto);
}

/** `POST /api/guest-drafts/status`: the token in the body, never in a URL. */
export async function fetchGuestDraftProgress(token: string): Promise<GuestDraftProgress> {
  const dto = await fetchApiData<GuestDraftStatusDto>('/api/guest-drafts/status', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  });
  return toProgress(dto);
}

/** A ready guest draft for the player; `complete` false while more questions may come (RIN-1620). */
export interface GuestDraftPlay {
  quiz: QuizPlayViewModel;
  complete: boolean;
}

/** The questions of a ready guest draft as the player's quiz (RIN-1448). 404: gone or not ready. */
export async function fetchGuestDraftPlay(token: string): Promise<GuestDraftPlay> {
  const dto = await fetchApiData<GuestDraftPlayDto>('/api/guest-drafts/play', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  });
  const now = new Date().toISOString();
  const quiz: QuizPlayViewModel = {
    id: GUEST_DRAFT_PLAY_SLUG,
    slug: GUEST_DRAFT_PLAY_SLUG,
    title: dto.title,
    author: null,
    folder: null,
    visibility: 'public',
    questionCount: dto.questions.length,
    createdAt: now,
    updatedAt: now,
    questions: dto.questions,
  };
  return { quiz, complete: dto.complete };
}

/** `POST /api/guest-drafts/attempt`: scored on the server, stored as a RIN-912 guest attempt. */
export async function submitGuestDraftAttempt(
  token: string,
  input: GuestDraftAttemptInput,
): Promise<SubmittedGuestDraftAttempt> {
  const dto = await fetchApiData<QuizAttemptResultDto>('/api/guest-drafts/attempt', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, ...input }),
  });
  return { attemptId: dto.attemptId, score: dto.score };
}

/** True when the draft is gone (expired, claimed, another browser): show the expired card. */
export function isGuestDraftGone(error: unknown): boolean {
  return error instanceof ApiResponseError && error.status === 404;
}

/**
 * The play page's HTML, read only for the names of its script and style files (RIN-1937):
 * a public page, no token and no API call. Null when the page does not answer.
 */
export async function fetchGuestPlayPageHtml(path: string): Promise<string | null> {
  const response = await fetch(path, { credentials: 'same-origin' });
  return response.ok ? response.text() : null;
}
