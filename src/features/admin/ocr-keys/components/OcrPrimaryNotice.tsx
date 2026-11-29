import { useTranslations } from 'next-intl';
import { HiOutlineInformationCircle } from 'react-icons/hi';
import { ocrEngineLabelKey } from '@/features/admin/ocr-keys/ocr-primary';

/** Tells admins LandingAI is off the request path, so its key failures are not a breakage. */
export function OcrPrimaryNotice({ ocrPrimary }: { ocrPrimary: string }) {
  const t = useTranslations('admin');
  const labelKey = ocrEngineLabelKey(ocrPrimary);
  const engine = labelKey ? t(labelKey) : ocrPrimary;

  return (
    <div
      role="status"
      className="mb-6 flex items-start gap-3 rounded-lg border border-line-blue/30 bg-white p-4"
    >
      <HiOutlineInformationCircle
        className="mt-0.5 size-5 shrink-0 text-accent"
        aria-hidden="true"
      />
      <div className="min-w-0">
        <p className="text-sm font-semibold text-ink">{t('ocrPrimaryNotice', { engine })}</p>
        <p className="mt-1 text-sm text-ink/70">{t('ocrPrimaryNoticeHint')}</p>
      </div>
    </div>
  );
}
