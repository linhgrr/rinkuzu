import { render } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import { locales } from '@/i18n/config';
import FAQPage from './page';

// The FAQ links directly to the English blog guide and the locale's premium quizzes.

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  usePathname: () => '/faq',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  useParams: () => ({}),
}));

vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string) => key,
}));

describe.each(locales)('faq cross-links on /%s', (locale) => {
  it('links to the blog guide and premium quizzes', async () => {
    const page = await FAQPage({ params: Promise.resolve({ locale }) });
    const { container } = render(
      <NextIntlClientProvider locale={locale} messages={{}}>
        {page}
      </NextIntlClientProvider>,
    );
    const hrefs = Array.from(container.querySelectorAll('a[href^="/"]')).map((a) =>
      a.getAttribute('href'),
    );

    expect(hrefs).toEqual(
      expect.arrayContaining([
        '/en/blog/ai-powered-quiz-generation-guide',
        `/${locale}/premium-quizzes`,
      ]),
    );
    expect(hrefs).not.toContain('/vi/blog/ai-powered-quiz-generation-guide');
  });
});
