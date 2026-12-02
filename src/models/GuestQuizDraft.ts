import mongoose, { Schema } from 'mongoose';

import { QuizQuestionSchema, type QuizQuestionDocument } from '@/models/schemas/QuizQuestionSchema';
import {
  GUEST_DRAFT_COMPLETIONS,
  GUEST_DRAFT_ENTRIES,
  GUEST_DRAFT_FILE_TYPES,
  GUEST_DRAFT_MAX_PAGES,
  GUEST_DRAFT_SOURCES,
  GUEST_DRAFT_STATUSES,
  GUEST_DRAFT_TRIMMED_FROM_MAX_PAGES,
  type GuestDraftCompletion,
  type GuestDraftEntry,
  type GuestDraftFileType,
  type GuestDraftSource,
  type GuestDraftStatus,
} from '@/shared/constants/guest-draft';

/**
 * A quiz a signed-out visitor generated from their own PDF (RIN-1441) or pasted text (RIN-1538). Kept out of the
 * `Quiz` collection on purpose: lists, sitemap, search and admin pages read `Quiz`, and a
 * guest draft must appear in none of them. Only the SHA-256 of the browser's token is
 * stored; the TTL index deletes an unclaimed draft 24 h after it was created.
 */
export interface GuestQuizDraftDocument {
  tokenHash: string;
  apiDraftId: string;
  status: GuestDraftStatus;
  title?: string;
  questions: QuizQuestionDocument[];
  /**
   * False while a ready draft holds only the first batch and the API extracts the rest
   * (RIN-1619). Absent on drafts made before RIN-1619, which were all complete.
   */
  complete?: boolean;
  /** Set when a ready draft is complete; absent on drafts made before RIN-1619 (full). */
  completion?: GuestDraftCompletion;
  locale: 'vi' | 'en';
  entry: GuestDraftEntry;
  /** Absent on drafts made before RIN-1538, which were all PDF drafts. */
  source?: GuestDraftSource;
  /** Photo drafts only (RIN-1792): how many photos, never their content. */
  pageCount?: number;
  /** Set when the text came from a .docx or .pptx read in the browser (RIN-1786). */
  sourceFileType?: GuestDraftFileType;
  /**
   * PDF drafts only (RIN-2073): the page count of the visitor's PDF when the browser cut a
   * range of up to 10 pages from it. Absent when untrimmed. Nothing else about the file.
   */
  trimmedFromPages?: number;
  failureReason?: string;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const GuestQuizDraftSchema = new Schema<GuestQuizDraftDocument>(
  {
    tokenHash: { type: String, required: true, match: /^[a-f0-9]{64}$/, immutable: true },
    apiDraftId: { type: String, required: true, maxlength: 64, immutable: true },
    status: { type: String, enum: GUEST_DRAFT_STATUSES, required: true },
    title: { type: String, trim: true, maxlength: 200 },
    questions: { type: [QuizQuestionSchema], default: [] },
    complete: { type: Boolean },
    completion: { type: String, enum: GUEST_DRAFT_COMPLETIONS },
    locale: { type: String, enum: ['vi', 'en'], required: true },
    entry: { type: String, enum: GUEST_DRAFT_ENTRIES, required: true },
    source: { type: String, enum: GUEST_DRAFT_SOURCES, default: 'pdf', immutable: true },
    pageCount: { type: Number, min: 1, max: 5, immutable: true },
    sourceFileType: { type: String, enum: GUEST_DRAFT_FILE_TYPES, immutable: true },
    trimmedFromPages: {
      type: Number,
      min: GUEST_DRAFT_MAX_PAGES + 1,
      max: GUEST_DRAFT_TRIMMED_FROM_MAX_PAGES,
      immutable: true,
    },
    failureReason: { type: String, maxlength: 64 },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);

GuestQuizDraftSchema.index({ tokenHash: 1 }, { unique: true });
GuestQuizDraftSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const GuestQuizDraftModel =
  (mongoose.models['GuestQuizDraft'] as mongoose.Model<GuestQuizDraftDocument> | undefined) ??
  mongoose.model<GuestQuizDraftDocument>('GuestQuizDraft', GuestQuizDraftSchema);

export default GuestQuizDraftModel;
