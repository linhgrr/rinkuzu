/** @vitest-environment jsdom */

import { describe, expect, it, vi } from 'vitest';
import enGuest from '../../../../../../messages/en/guestDraft.json';
import viGuest from '../../../../../../messages/vi/guestDraft.json';

const { GuestPhotoPage } = vi.hoisted(() => ({ GuestPhotoPage: vi.fn(() => null) }));

vi.mock('next-intl/server', () => ({
  getTranslations:
    async ({ locale, namespace }: { locale: string; namespace: string }) =>
    (key: string) =>
      `${locale}:${namespace}.${key}`,
  setRequestLocale: vi.fn(),
}));
vi.mock('@/features/guest-draft/components/GuestPhotoPage', () => ({ GuestPhotoPage }));
vi.mock('@/features/guest-draft/components/GuestPhotoSeoContent', () => ({
  GuestPhotoSeoContent: () => null,
}));

import TryPhotoPage, { generateMetadata } from './page';

const params = Promise.resolve({ locale: 'vi' });

describe('/try/photo page (RIN-1793, RIN-1795)', () => {
  it.each(['vi', 'en'])('is indexable in %s with a self canonical and hreflang', async (locale) => {
    const metadata = await generateMetadata({ params: Promise.resolve({ locale }) });
    expect(metadata.robots).toEqual({ index: true, follow: true });
    expect(metadata.title).toBe(`${locale}:guestDraft.photoMeta.title`);
    expect(String(metadata.alternates?.canonical)).toMatch(new RegExp(`/${locale}/try/photo$`));
    expect(metadata.referrer).toBe('no-referrer');
    const languages = metadata.alternates?.languages as Record<string, string>;
    expect(languages['vi']).toMatch(/\/vi\/try\/photo$/);
    expect(languages['en']).toMatch(/\/en\/try\/photo$/);
    expect(languages['x-default']).toMatch(/\/vi\/try\/photo$/);
  });

  it('builds the vi title and description around the keyword', () => {
    const keyword = /tạo câu hỏi trắc nghiệm từ ảnh/i;
    expect(viGuest.photoMeta.title).toMatch(keyword);
    expect(viGuest.photoMeta.description).toMatch(keyword);
  });

  it('targets photo-to-quiz searches in en metadata and advertises no account', () => {
    expect(enGuest.photoMeta.title).toMatch(/quiz from photos/i);
    expect(enGuest.photoMeta.description).toMatch(/photo to quiz maker/i);
    expect(enGuest.photoMeta.title).toMatch(/no account/i);
    expect(enGuest.photoMeta.description).toMatch(/no account/i);
  });

  it('puts the Vietnamese keyword in the h1', () => {
    expect(viGuest.photo.title).toMatch(/tạo câu hỏi trắc nghiệm từ ảnh/i);
  });

  it('renders the SEO section under the widget', async () => {
    const page = await TryPhotoPage({ params });
    expect(page.type).toBe(GuestPhotoPage);
    expect(page.props.children.props.locale).toBe('vi');
  });

  it('takes no entry prop: the browser reads ?entry= so the page stays static (RIN-1645)', async () => {
    const page = await TryPhotoPage({ params });
    expect(page.props).not.toHaveProperty('entry');
  });
});
