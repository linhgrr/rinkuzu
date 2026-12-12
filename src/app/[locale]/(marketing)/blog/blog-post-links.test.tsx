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

it('links the Vietnamese PDF guide directly to the localized starter quiz', async () => {
  const { container, getByRole } = render(
    <NextIntlClientProvider locale="vi" messages={{}}>
      {await BlogPostPage({ params: Promise.resolve({ locale: 'vi', slug: 'tao-quiz-tu-pdf' }) })}
    </NextIntlClientProvider>,
  );
  const link = getByRole('link', { name: 'dùng thử' });
  expect(link).toHaveAttribute('href', '/vi/quiz/fake-vi-starter?entry=landing');
  expect(link.getAttribute('rel')?.split(' ')).toContain('nofollow');
  expect(container.querySelector('a[href="/vi/try"]')).toBeNull();
});

it('links both English PDF guide calls to action directly to the PDF tool', async () => {
  const { getByRole } = render(
    <NextIntlClientProvider locale="en" messages={{}}>
      {await BlogPostPage({ params: Promise.resolve({ locale: 'en', slug: 'pdf-to-quiz' }) })}
    </NextIntlClientProvider>,
  );
  for (const label of [
    'try it free, with no account',
    'Turn a PDF into a quiz without an account',
  ]) {
    expect(getByRole('link', { name: label })).toHaveAttribute('href', '/en/try/pdf?entry=blog');
  }
});

it('opens the guest text quiz tool from the AI guide’s first paragraph', async () => {
  const params = Promise.resolve({ locale: 'en', slug: 'ai-powered-quiz-generation-guide' });
  const { container, getByRole } = render(
    <NextIntlClientProvider locale="en" messages={{}}>
      {await BlogPostPage({ params })}
    </NextIntlClientProvider>,
  );
  const link = getByRole('link', { name: "RinKuzu's free text-to-quiz tool" });
  expect(link).toHaveAttribute('href', '/en/try/text?entry=blog');
  expect(container.querySelector('[data-rich-text="document"] p')).toContainElement(link);
});

it('pairs the AI guide’s signup button with the standard blog CTA copy', async () => {
  const params = Promise.resolve({ locale: 'en', slug: 'ai-powered-quiz-generation-guide' });
  const { getByRole, getByText } = render(
    <NextIntlClientProvider locale="en" messages={{}}>
      {await BlogPostPage({ params })}
    </NextIntlClientProvider>,
  );

  expect(getByRole('heading', { name: 'Turn your PDF into personalized practice' })).toBeVisible();
  expect(
    getByText('Upload a PDF and RinKuzu builds a personalized quiz from it, free.'),
  ).toBeVisible();
  expect(getByRole('link', { name: 'Get Started Free' })).toHaveAttribute(
    'href',
    '/en/register?next=/adaptive/upload',
  );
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
