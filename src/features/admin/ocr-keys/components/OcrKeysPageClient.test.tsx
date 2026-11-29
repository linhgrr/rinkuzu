import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { fetchKeysMock } = vi.hoisted(() => ({ fetchKeysMock: vi.fn() }));

const translate = vi.hoisted(() => {
  const t = (key: string, values?: Record<string, string>) =>
    values?.['engine'] ? `${key}:${values['engine']}` : key;
  return t;
});
vi.mock('next-intl', () => ({ useTranslations: () => translate, useLocale: () => 'en' }));
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock('@/i18n/navigation', () => ({
  usePathname: () => '/admin/ocr-keys',
  useRouter: () => ({ replace: vi.fn() }),
}));
vi.mock('@/features/admin/components/AdminPageShell', () => ({
  AdminPageShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock('@/features/admin/components/AdminPageHeader', () => ({
  AdminPageHeader: () => null,
}));
vi.mock('@/features/admin/ocr-keys/components/OcrModelPanel', () => ({
  OcrModelPanel: () => null,
}));
vi.mock('@/features/admin/ocr-keys/api/admin-ocr-keys-api', () => ({
  createAdminOcrKey: vi.fn(),
  deleteAdminOcrKey: vi.fn(),
  fetchAdminOcrKeysViewModel: fetchKeysMock,
  testAdminOcrKey: vi.fn(),
  updateAdminOcrKey: vi.fn(),
}));
const describeError = vi.hoisted(() => (_error: unknown, fallback: string) => fallback);
vi.mock('@/lib/api/use-api-error', () => ({ useAdminApiErrorMessage: () => describeError }));

import { OcrKeysPageClient } from './OcrKeysPageClient';

const failedKey = {
  id: 'key-1',
  provider: 'landingai',
  label: 'Fake key',
  maskedKey: 'fake••••1234',
  enabled: true,
  status: 'failed' as const,
  priority: 10,
  successCount: 0,
  failureCount: 3,
  lastUsedAt: null,
  lastSuccessAt: null,
  lastErrorAt: null,
  lastErrorCode: 'payment_required',
  lastErrorMessage: 'HTTP 402',
  createdAt: '2026-07-10T00:00:00Z',
  updatedAt: '2026-07-10T00:00:00Z',
};

function viewModel(ocrPrimary: string | undefined) {
  return {
    keys: [failedKey],
    fallbackEnvConfigured: false,
    activeKeyCount: 1,
    failedKeyCount: 1,
    ...(ocrPrimary !== undefined ? { ocrPrimary } : { ocrPrimary: 'landingai' }),
  };
}

describe('OcrKeysPageClient LandingAI notice', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ['vision', 'ocrPrimaryNotice:ocrEngineVision'],
    ['deepseek_ocr', 'ocrPrimaryNotice:ocrEngineDeepseekOcr'],
    ['some_new_engine', 'ocrPrimaryNotice:some_new_engine'],
  ])('shows the notice when the primary is %s', async (primary, text) => {
    fetchKeysMock.mockResolvedValue(viewModel(primary));
    render(<OcrKeysPageClient />);

    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.getByText('HTTP 402', { exact: false }).className).not.toContain('text-red-600');
  });

  it('leaves the screen unchanged when LandingAI is the primary', async () => {
    fetchKeysMock.mockResolvedValue(viewModel('landingai'));
    render(<OcrKeysPageClient />);

    expect(await screen.findByText('Fake key')).toBeInTheDocument();
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByText('HTTP 402', { exact: false }).className).toContain('text-red-600');
  });
});
