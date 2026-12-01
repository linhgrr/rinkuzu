import { render } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import { locales } from '@/i18n/config';
import BlogPostPage, { generateMetadata } from './[slug]/page';

// RIN-504 AC3/AC5: each post links back to the FAQ and the upload CTA on its locale,
// and og:url matches the locale-prefixed canonical instead of a redirecting bare path.

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  usePathname: () => '/blog',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  useParams: () => ({}),
}));
vi.mock('next/image', () => ({ default: () => null }));
vi.mock('next-intl/server', () => import('../../../../../tests/helpers/blog-intl-mock'));
vi.mock('@/components/blog/ReadingProgressBar', () => ({ ReadingProgressBar: () => null }));
vi.mock('@/components/blog/ShareButtons', () => ({ ShareButtons: () => null }));
vi.mock('@/components/blog/TableOfContents', () => ({ TableOfContents: () => null }));
vi.mock('@/lib/dashboard-factory', () => ({
  getLandingStarterHref: async (locale: string) => `/quiz/fake-${locale}-starter?entry=landing`,
}));

it.each([
  ['vi', 'tao-quiz-tu-pdf', 'dùng thử'],
  ['en', 'pdf-to-quiz', 'try it first'],
])('links the /%s article directly to the localized starter quiz', async (locale, slug, label) => {
  const { container, getByRole } = render(
    <NextIntlClientProvider locale={locale} messages={{}}>
      {await BlogPostPage({ params: Promise.resolve({ locale, slug }) })}
    </NextIntlClientProvider>,
  );
  const link = getByRole('link', { name: label });
  expect(link).toHaveAttribute('href', `/${locale}/quiz/fake-${locale}-starter?entry=landing`);
  expect(link.getAttribute('rel')?.split(' ')).toContain('nofollow');
  expect(container.querySelector(`a[href="/${locale}/try"]`)).toBeNull();
});

describe.each(locales)('blog posts on /%s', (locale) => {
  const posts =
    locale === 'vi'
      ? [{ slug: 'tao-quiz-tu-pdf' }, { slug: 'cach-on-thi-trac-nghiem-hieu-qua' }]
      : [
          { slug: 'ai-powered-quiz-generation-guide' },
          { slug: 'knowledge-graphs-adaptive-learning-pdfs' },
        ];
  it.each(posts)('$slug links back to the faq and the upload CTA', async ({ slug }) => {
    const params = Promise.resolve({ locale, slug });
    const { container } = render(
      <NextIntlClientProvider locale={locale} messages={{}}>
        {await BlogPostPage({ params })}
      </NextIntlClientProvider>,
    );
    const hrefs = Array.from(container.querySelectorAll('a')).map((a) => a.getAttribute('href'));

    expect(hrefs).toEqual(
      expect.arrayContaining([`/${locale}/faq`, `/${locale}/register?next=/adaptive/upload`]),
    );
  });

  it.each(posts)('$slug sets a locale-prefixed og:url equal to the canonical', async (post) => {
    const metadata = await generateMetadata({
      params: Promise.resolve({ locale, slug: post.slug }),
    });
    const ogUrl = String(metadata.openGraph?.url);

    expect(ogUrl.endsWith(`/${locale}/blog/${post.slug}`)).toBe(true);
    expect(ogUrl).toBe(String(metadata.alternates?.canonical));
  });
});
