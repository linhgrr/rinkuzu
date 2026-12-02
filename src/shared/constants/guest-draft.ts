/** Guest quiz drafts (RIN-1441): a signed-out visitor turns their own PDF into a quiz. */

/**
 * Where the guest started; carried on every guest_draft_* event. `seo`: no known `?entry=`
 * and a search engine referrer (RIN-1497). `try_text`: `/try/text` with no known `?entry=`
 * (RIN-1539), its own row in the activation-by-entry table. `try_slides`: the same for
 * `/try/slides` (RIN-1788), which ignores the referrer.
 */
export const GUEST_DRAFT_ENTRIES = [
  'landing',
  'create',
  'blog',
  'quiz_landing',
  'seo',
  'try_text',
  'try_photo',
  'try_slides',
] as const;
export type GuestDraftEntry = (typeof GUEST_DRAFT_ENTRIES)[number];

export const GUEST_DRAFT_STATUSES = ['processing', 'ready', 'failed'] as const;
export type GuestDraftStatus = (typeof GUEST_DRAFT_STATUSES)[number];

/**
 * Guest upload ceiling. The spec's 10 MB cannot hold: Vercel refuses a request body over
 * 4.5 MB before the route runs (CTO decision on RIN-1446). The API also caps pages.
 */
export const GUEST_DRAFT_MAX_PDF_BYTES = 4 * 1024 * 1024;

/** An unclaimed guest draft is deleted after this long (spec AC6). */
export const GUEST_DRAFT_TTL_MS = 24 * 60 * 60 * 1000;

/** Header that carries the guest draft token on the multipart create call. Never a URL. */
export const GUEST_DRAFT_TOKEN_HEADER = 'x-guest-draft-token';

/** `reason` on the 429 when a guest cap is hit, so the UI shows "Sign up to create more". */
export const GUEST_DRAFT_LIMIT_REASON = 'guest_draft_limit';

/**
 * Snapshot slug of an attempt on a guest draft, and the key of the review-queue progress a
 * claimed one writes (RIN-1446). Reserved: no Quiz slug starts with `guest-draft-`.
 */
export function guestDraftSnapshotSlug(draftId: string): string {
  return `guest-draft-${draftId}`;
}

/** Guest page ceiling, checked in the browser for instant feedback; the API enforces it too. */
export const GUEST_DRAFT_MAX_PAGES = 10;

/**
 * Largest page count the server keeps as `trimmedFromPages` (RIN-2073): the visitor's PDF
 * had more than `GUEST_DRAFT_MAX_PAGES` pages and the browser cut a range out of it.
 */
export const GUEST_DRAFT_TRIMMED_FROM_MAX_PAGES = 2000;

/**
 * Route slug of a guest draft in the player and on its result page
 * (`/quiz/guest-draft-play/result`). Under the reserved `guest-draft-` prefix, so never a
 * real quiz, and not an id, so never a snapshot slug.
 */
export const GUEST_DRAFT_PLAY_SLUG = 'guest-draft-play';

/** A guest draft's route or snapshot slug: it has no quiz page of its own. */
export function isGuestDraftSlug(slug: string): boolean {
  return slug.startsWith('guest-draft-');
}

/**
 * Most questions the API writes for a guest draft (its `GUEST_QUIZ_MAX_QUESTIONS` default,
 * RIN-1444). Shown on `/try/pdf` (RIN-1498); the API is the enforcer.
 */
export const GUEST_DRAFT_MAX_QUESTIONS = 10;

/**
 * Guest photo drafts (RIN-1792): the browser prepares each photo as a JPEG (RIN-1790), so
 * at most 5 of at most 1 MB each and 4.4 MB in all fit the 4.5 MB request-body cap of the
 * web functions. Checked here before any upstream call; the API enforces its own limits.
 */
export const GUEST_DRAFT_MAX_IMAGES = 5;
export const GUEST_DRAFT_MAX_IMAGE_BYTES = 1024 * 1024;
export const GUEST_DRAFT_MAX_IMAGES_TOTAL_BYTES = 4.4 * 1024 * 1024;

/** What a guest draft was made from (RIN-1538); carried on every guest_draft_* event. */
export const GUEST_DRAFT_SOURCES = ['pdf', 'text', 'image'] as const;
export type GuestDraftSource = (typeof GUEST_DRAFT_SOURCES)[number];

/**
 * The Word or PowerPoint file a text draft was extracted from in the browser (RIN-1786).
 * The source stays `text`; only this type is stored and sent to the API, never the file.
 */
export const GUEST_DRAFT_FILE_TYPES = ['docx', 'pptx'] as const;
export type GuestDraftFileType = (typeof GUEST_DRAFT_FILE_TYPES)[number];

/** Pages that may count a guest office draft on `office_draft_created` (RIN-1785). */
export const GUEST_DRAFT_OFFICE_SURFACES = ['try_pdf', 'try_slides'] as const;
export type GuestDraftOfficeSurface = (typeof GUEST_DRAFT_OFFICE_SURFACES)[number];

/**
 * How a ready guest draft ended (RIN-1619): `first_batch_only` when the rest of the
 * questions never came (the API failed after the first batch), `full` otherwise.
 */
export const GUEST_DRAFT_COMPLETIONS = ['full', 'first_batch_only'] as const;
export type GuestDraftCompletion = (typeof GUEST_DRAFT_COMPLETIONS)[number];
