import { OFFICE_MAX_FILE_BYTES } from '@/lib/office-text/types';
import { guestPdfTrimDecision, openPdfForTrim } from '@/lib/pdf-trim';
import { GUEST_DRAFT_MAX_PDF_BYTES, type GuestDraftFileType } from '@/shared/constants/guest-draft';

export type GuestPdfCheck = 'ok' | 'not_pdf' | 'too_large' | 'office_too_large' | 'legacy_format';
type GuestPdfTrimOffer = {
  kind: 'too_many_pages';
  pages: number;
  trim: Awaited<ReturnType<typeof openPdfForTrim>>['trim'];
};

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const PPTX_MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
const LEGACY_MIMES: readonly string[] = ['application/msword', 'application/vnd.ms-powerpoint'];
const PDF_CHECK_TIMEOUT_MS = 8_000;

/**
 * What the file picker offers (RIN-1786): PDF, .docx and .pptx by MIME and by extension,
 * since phones often send an empty or generic type, plus .doc and .ppt so a legacy file
 * reaches the "save as .docx or PDF" message instead of being greyed out.
 */
export const GUEST_FILE_ACCEPT = [
  'application/pdf',
  '.pdf',
  DOCX_MIME,
  '.docx',
  PPTX_MIME,
  '.pptx',
  ...LEGACY_MIMES,
  '.doc',
  '.ppt',
].join(',');

function extensionOf(file: File): string {
  const name = file.name.toLowerCase();
  const dot = name.lastIndexOf('.');
  return dot === -1 ? '' : name.slice(dot + 1);
}

function looksLikePdf(file: File): boolean {
  return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
}

function isLegacyOffice(file: File): boolean {
  const ext = extensionOf(file);
  return ext === 'doc' || ext === 'ppt' || LEGACY_MIMES.includes(file.type);
}

/** The Office type by extension, else by MIME type (a phone may name the file without one). */
function officeTypeOf(file: File): GuestDraftFileType | null {
  const ext = extensionOf(file);
  if (ext === 'docx' || ext === 'pptx') return ext;
  if (file.type === DOCX_MIME) return 'docx';
  return file.type === PPTX_MIME ? 'pptx' : null;
}

/**
 * A .docx or .pptx as the extractor reads it: its type, and the file under a name that ends
 * in that type (extraction goes by extension). Null for anything else.
 */
export function guestOfficeFile(file: File): { file: File; type: GuestDraftFileType } | null {
  const type = officeTypeOf(file);
  if (!type) return null;
  if (extensionOf(file) === type) return { file, type };
  return { file: new File([file], `${file.name}.${type}`, { type: file.type }), type };
}

/**
 * Check page count first so a long PDF can be cut to fit both limits. Keep the parsed
 * document only for a trim offer, so pressing its primary action does not parse twice.
 * The server decides on unreadable PDFs. The slides surface keeps its existing limits.
 */
export async function checkGuestPdf(
  file: File,
  allowTrim = true,
): Promise<GuestPdfCheck | GuestPdfTrimOffer> {
  if (isLegacyOffice(file)) return 'legacy_format';
  if (!looksLikePdf(file)) {
    if (!officeTypeOf(file)) return 'not_pdf';
    return file.size > OFFICE_MAX_FILE_BYTES ? 'office_too_large' : 'ok';
  }
  if (!allowTrim && file.size > GUEST_DRAFT_MAX_PDF_BYTES) return 'too_large';
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const opened = await Promise.race([
      openPdfForTrim(file),
      new Promise<null>((resolve) => {
        timeout = setTimeout(() => resolve(null), PDF_CHECK_TIMEOUT_MS);
      }),
    ]);
    // A stalled parser should not block a PDF the server can validate on submit.
    if (!opened) return file.size > GUEST_DRAFT_MAX_PDF_BYTES ? 'too_large' : 'ok';
    const { pageCount, trim } = opened;
    const decision = guestPdfTrimDecision({ pageCount, sizeBytes: file.size });
    if (decision !== 'trim') return decision;
    return allowTrim ? { kind: 'too_many_pages', pages: pageCount, trim } : 'too_large';
  } catch {
    return 'ok';
  } finally {
    clearTimeout(timeout);
  }
}
