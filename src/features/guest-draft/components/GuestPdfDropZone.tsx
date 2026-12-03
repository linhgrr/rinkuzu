'use client';

import { useDropzone } from 'react-dropzone';
import { useTranslations } from 'next-intl';
import { useId, type ReactNode } from 'react';
import { HiOutlineDocumentText, HiOutlineUpload, HiOutlineX } from 'react-icons/hi';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { cn } from '@/lib/utils';
import { GUEST_FILE_ACCEPT } from '@/features/guest-draft/lib/check-guest-pdf';
import { GUEST_DRAFT_LIMIT_COPY } from '@/features/guest-draft/lib/guest-limit-copy';

interface GuestPdfDropZoneProps {
  file: File | null;
  checking: boolean;
  disabled: boolean;
  onChoose: (file: File | undefined) => void;
  onRemove: () => void;
  renderSelectedActions?: ((open: () => void) => ReactNode) | undefined;
  /** `/try/slides` (RIN-1788): the hint names PowerPoint and Word first. */
  slides?: boolean;
}

function ChosenFileRow({
  file,
  checking,
  disabled,
  onRemove,
}: Pick<GuestPdfDropZoneProps, 'checking' | 'disabled' | 'onRemove'> & { file: File }) {
  const t = useTranslations('guestDraft.upload');
  return (
    <Card variant="bordered" className="p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-center gap-x-3">
          <div className="flex-shrink-0 rounded-xl bg-red-100 p-2">
            <HiOutlineDocumentText className="size-6 text-red-600" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="break-words text-sm font-semibold text-ink" title={file.name}>
              {file.name}
            </p>
            {checking ? (
              <Spinner size="sm" label={t('checking')} />
            ) : (
              <p className="text-xs text-neutral-500">{(file.size / 1024 / 1024).toFixed(2)} MB</p>
            )}
          </div>
        </div>
        <Button
          type="button"
          variant="ghost"
          onClick={onRemove}
          disabled={disabled}
          aria-label={t('removeFile')}
          className="min-h-11 min-w-11 px-3 text-red-600 hover:bg-red-50 hover:text-red-700"
        >
          <HiOutlineX className="size-4" aria-hidden="true" />
        </Button>
      </div>
    </Card>
  );
}

/**
 * The file picker of the guest upload page (RIN-1448): the drop zone, or the chosen file.
 * It takes PDF, Word and PowerPoint files (RIN-1786).
 */
export function GuestPdfDropZone({
  file,
  checking,
  disabled,
  onChoose,
  onRemove,
  renderSelectedActions,
  slides = false,
}: GuestPdfDropZoneProps) {
  const t = useTranslations('guestDraft.upload');
  const limitHintId = useId();
  // No `accept` filter on the dropzone: any other file reaches `onChoose`, which says which
  // files are accepted. The picker's own `accept` below only narrows what the OS shows.
  const { getRootProps, getInputProps, isDragActive, open } = useDropzone({
    multiple: false,
    disabled,
    noKeyboard: true,
    onDrop: (accepted, rejected) => onChoose(accepted[0] ?? rejected[0]?.file),
  });

  if (file) {
    return (
      <div className="space-y-4 sm:space-y-6">
        <ChosenFileRow file={file} checking={checking} disabled={disabled} onRemove={onRemove} />
        {renderSelectedActions && (
          <>
            <input {...getInputProps({ accept: GUEST_FILE_ACCEPT })} />
            {renderSelectedActions(open)}
          </>
        )}
      </div>
    );
  }

  return (
    <div
      {...getRootProps()}
      className={cn(
        'relative cursor-pointer rounded-2xl border-2 border-dashed p-6 text-center sm:p-8 transition-[background-color,border-color] duration-300',
        isDragActive
          ? 'border-brand-action/60 bg-surface-warm'
          : 'border-neutral-300 bg-surface-page hover:border-brand-action/40 hover:bg-surface-warm',
      )}
    >
      <input {...getInputProps({ accept: GUEST_FILE_ACCEPT })} />
      <div className="space-y-4">
        <div
          className={cn(
            'inline-flex items-center justify-center rounded-2xl p-4 transition-colors duration-300',
            isDragActive ? 'bg-orange-500/10' : 'bg-neutral-100',
          )}
        >
          <HiOutlineUpload
            className={cn('size-8', isDragActive ? 'text-brand-action' : 'text-neutral-400')}
            aria-hidden="true"
          />
        </div>
        {isDragActive ? (
          <p className="text-lg font-semibold text-accent-ink">{t('dropHere')}</p>
        ) : (
          <div>
            <p className="mb-2 text-lg font-semibold text-ink">
              <span className="text-accent-ink">{t('clickToUpload')}</span> {t('dragAndDrop')}
            </p>
            <p id={limitHintId} className="text-sm text-ink-muted">
              {t(slides ? 'slidesLimitHint' : 'limitHint', GUEST_DRAFT_LIMIT_COPY)}
            </p>
          </div>
        )}
      </div>
      {/* The native button activates the picker's existing root click handler. */}
      <Button
        type="button"
        variant="ghost"
        aria-label={t('dropzoneLabel')}
        aria-describedby={isDragActive ? undefined : limitHintId}
        disabled={disabled}
        className="absolute inset-0 h-auto rounded-2xl p-0 hover:bg-transparent"
      />
    </div>
  );
}
