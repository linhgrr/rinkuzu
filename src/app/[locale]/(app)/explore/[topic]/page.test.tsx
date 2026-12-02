import { render, screen, within } from '@testing-library/react';
import { createTranslator, NextIntlClientProvider } from 'next-intl';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { getQuizTopicHubService } from '@/lib/quiz-topic-hub-factory';
import viExplore from '../../../../../../messages/vi/explore.json';
import viProfile from '../../../../../../messages/vi/profile.json';

type HubService = ReturnType<typeof getQuizTopicHubService>;
type QuizTopicHubDto = NonNullable<Awaited<ReturnType<HubService['getTopicWithIndexableQuizzes']>>>;

// RIN-1249 (spec RIN-1241 B3–B5, B7): the hub page, its robots and its JSON-LD.
// Fake topics and quizzes only.

const { getTopicWithIndexableQuizzes, notFoundError } = vi.hoisted(() => ({
  getTopicWithIndexableQuizzes: vi.fn<(slug: string) => Promise<QuizTopicHubDto | null>>(),
  notFoundError: new Error('NEXT_NOT_FOUND'),
}));

vi.mock('@/lib/quiz-topic-hub-factory', () => ({
  getQuizTopicHubService: () => ({ getTopicWithIndexableQuizzes }),
}));
vi.mock('next-intl/server', () => ({
  getTranslations: async ({ locale }: { locale: string }) =>
    createTranslator({ locale, messages: { explore: viExplore }, namespace: 'explore.hub' }),
}));
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  notFound: () => {
    throw notFoundError;
  },
  usePathname: () => '/explore/sinh-hoc',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  useParams: () => ({}),
}));
vi.mock('@/components/ui/MarkdownRenderer', () => ({
  MarkdownRenderer: ({ content }: { content: string }) => <div data-testid="intro">{content}</div>,
}));

import TopicHubPage, { generateMetadata } from './page';

const INTRO = `**Sinh học** lớp 12 ${Array.from({ length: 140 }, (_, i) => `từ${i}`).join(' ')}`;

function hub(quizCount: number, indexable = quizCount >= 3): QuizTopicHubDto {
  return {
    slug: 'sinh-hoc',
    locale: 'vi',
    name: 'Sinh học',
    intro: INTRO,
    indexable,
    quizzes: Array.from({ length: quizCount }, (_, i) => ({
      slug: `de-sinh-${i + 1}`,
      title: `Đề sinh ${i + 1}`,
      section: null,
      questionCount: i === 0 ? 40 : 8,
      // Fake people; the second quiz's author was deleted.
      author: i === 1 ? null : { name: null, displayName: `Học viên ${i + 1}`, avatar: null },
      updatedAt: '2026-11-01T00:00:00.000Z',
    })),
  };
}

const params = (locale = 'vi', topic = 'sinh-hoc') => ({
  params: Promise.resolve({ locale, topic }),
});

async function renderHub() {
  const page = await TopicHubPage(params());
  return render(
    <NextIntlClientProvider locale="vi" messages={{ profile: viProfile }}>
      {page}
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  getTopicWithIndexableQuizzes.mockReset();
});

describe('topic hub metadata (B4, B5)', () => {
  it('titles an indexable hub with its count, self-canonical, no en alternate', async () => {
    getTopicWithIndexableQuizzes.mockResolvedValue(hub(3));

    const metadata = await generateMetadata(params());

    expect(metadata.title).toBe('Đề trắc nghiệm Sinh học có đáp án – 3 bộ câu hỏi | RinKuzu');
    expect(metadata.description).toMatch(/^Sinh học lớp 12 từ0/);
    expect(String(metadata.description).length).toBeLessThanOrEqual(155);
    expect(metadata.alternates?.canonical).toMatch(/\/vi\/explore\/sinh-hoc$/);
    expect(metadata.alternates?.languages).toBeUndefined();
    expect(metadata.robots).toEqual({ index: true, follow: true });
  });

  it('keeps a hub below the threshold out of the index', async () => {
    getTopicWithIndexableQuizzes.mockResolvedValue(hub(2));

    expect((await generateMetadata(params())).robots).toEqual({ index: false, follow: true });
  });

  it('answers 404 for an unknown or unpublished topic, a bad slug and /en', async () => {
    getTopicWithIndexableQuizzes.mockResolvedValue(null);
    await expect(TopicHubPage(params())).rejects.toBe(notFoundError);

    getTopicWithIndexableQuizzes.mockResolvedValue(hub(3));
    await expect(TopicHubPage(params('en'))).rejects.toBe(notFoundError);
    await expect(TopicHubPage(params('vi', 'Sinh_Hoc'))).rejects.toBe(notFoundError);
    expect(await generateMetadata(params('en'))).toEqual({});
    expect(getTopicWithIndexableQuizzes).not.toHaveBeenCalledWith('Sinh_Hoc');
  });
});

describe('topic hub page (B3, B7)', () => {
  it('uses the accessible link colors for the more quizzes link', async () => {
    getTopicWithIndexableQuizzes.mockResolvedValue(hub(3));
    await renderHub();

    expect(screen.getByRole('link', { name: 'Xem thêm quiz khác' })).toHaveClass(
      'text-brand-trust',
      'hover:text-brand-trust-hover',
    );
  });

  it('lists crawlable hub-tagged quiz links with authors and no play button', async () => {
    getTopicWithIndexableQuizzes.mockResolvedValue(hub(3));
    await renderHub();

    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Đề trắc nghiệm Sinh học có đáp án',
    );
    expect(screen.getByText('3 bộ câu hỏi')).toBeInTheDocument();
    const breadcrumb = screen.getByRole('navigation', { name: 'Đường dẫn' });
    expect(within(breadcrumb).getByText('Sinh học')).toHaveAttribute('aria-current', 'page');

    const list = screen.getByRole('region', { name: 'Chọn một bộ đề' });
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(1);
    // RIN-1466: the shared QuizCard, with its title as an h3 under the list's h2.
    expect(within(list).getAllByRole('article')).toHaveLength(3);
    expect(within(list).getByRole('heading', { level: 3, name: 'Đề sinh 1' })).toBeInTheDocument();
    expect(within(list).getByText('40 câu hỏi')).toBeInTheDocument();
    // RIN-1469: the card itself carries the hub attribution to the landing.
    expect(within(list).getByRole('link', { name: /Đề sinh 1/ })).toHaveAttribute(
      'href',
      '/vi/quiz/de-sinh-1?entry=hub&topic=sinh-hoc',
    );
    expect(within(list).getByRole('link', { name: /Đề sinh 2/ })).toHaveAttribute(
      'href',
      '/vi/quiz/de-sinh-2?entry=hub&topic=sinh-hoc',
    );
    expect(within(list).getByText('Học viên 1')).toBeInTheDocument();
    expect(within(list).getByText('Học viên 3')).toBeInTheDocument();
    expect(within(list).getByText('RinKuzu learner')).toBeInTheDocument();
    expect(screen.queryByText('Chơi ngay')).toBeNull();
    for (const card of within(list).getAllByRole('article')) {
      expect(within(card).getAllByRole('link')).toHaveLength(1);
    }
  });

  it('emits the breadcrumb and the item list as JSON-LD', async () => {
    getTopicWithIndexableQuizzes.mockResolvedValue(hub(3));
    const { container } = await renderHub();

    const script = container.querySelector('script#topic-hub-schema');
    const data = JSON.parse(script?.textContent ?? '{}') as {
      '@graph': Array<{ '@type': string; itemListElement: Array<Record<string, unknown>> }>;
    };
    const [breadcrumb, itemList] = data['@graph'];
    expect(breadcrumb?.['@type']).toBe('BreadcrumbList');
    expect(breadcrumb?.itemListElement.map((item) => item['name'])).toEqual([
      'Trang chủ',
      'Khám phá',
      'Sinh học',
    ]);
    expect(itemList?.['@type']).toBe('ItemList');
    expect(itemList?.itemListElement).toHaveLength(3);
    expect(itemList?.itemListElement[0]).toMatchObject({
      position: 1,
      name: 'Đề sinh 1',
      url: expect.stringMatching(/\/vi\/quiz\/de-sinh-1$/),
    });
  });

  it('renders chapter headings and the unlabelled tail while keeping JSON-LD in assignment order', async () => {
    const topic = hub(4);
    const sections = [null, 'Chương 2', 'Chương 1', 'Chương 2'];
    getTopicWithIndexableQuizzes.mockResolvedValue({
      ...topic,
      quizzes: topic.quizzes.map((quiz, index) => ({ ...quiz, section: sections[index] ?? null })),
    });
    const { container } = await renderHub();
    expect(
      screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent),
    ).toEqual(['Chương 2', 'Chương 1', 'Đề khác']);
    const chapter = screen.getByRole('region', { name: 'Chương 2' });
    expect(
      within(chapter)
        .getAllByRole('heading', { level: 3 })
        .map((heading) => heading.textContent),
    ).toEqual(['Đề sinh 2', 'Đề sinh 4']);
    expect(
      within(screen.getByRole('region', { name: 'Đề khác' })).getByRole('heading', {
        name: 'Đề sinh 1',
      }),
    ).toBeInTheDocument();
    const data = JSON.parse(
      container.querySelector('script#topic-hub-schema')?.textContent ?? '{}',
    );
    expect(data['@graph'][1].itemListElement.map((item: { name: string }) => item.name)).toEqual([
      'Đề sinh 1',
      'Đề sinh 2',
      'Đề sinh 3',
      'Đề sinh 4',
    ]);
  });

  it('counts every quiz in the badge and the title but lists only the first 30', async () => {
    getTopicWithIndexableQuizzes.mockResolvedValue(hub(31));
    const { container } = await renderHub();

    expect(screen.getByText('31 bộ câu hỏi')).toBeInTheDocument();
    expect(screen.getAllByRole('article')).toHaveLength(30);
    const data = JSON.parse(
      container.querySelector('script#topic-hub-schema')?.textContent ?? '{}',
    ) as { '@graph': Array<{ itemListElement: unknown[] }> };
    expect(data['@graph'][1]?.itemListElement).toHaveLength(30);

    const metadata = await generateMetadata(params());
    expect(String(metadata.title)).toContain('31 bộ câu hỏi');
  });

  it('shows the empty block for a hub with no quizzes', async () => {
    getTopicWithIndexableQuizzes.mockResolvedValue(hub(0));
    await renderHub();

    expect(
      screen.getByRole('heading', { level: 2, name: 'Chưa có bộ đề nào cho chủ đề này' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Khám phá quiz' })).toHaveAttribute(
      'href',
      '/vi/explore',
    );
    expect(screen.queryByRole('article')).toBeNull();
    expect(screen.queryByText('0 bộ câu hỏi')).toBeNull();
  });
});
