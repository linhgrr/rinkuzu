import { describe, expect, it } from 'vitest';
import { getBlogAuthor } from './authors';
import { getAllBlogPosts } from './content';
import {
  blogImageAt,
  formatBlogDate,
  formatReadTime,
  getAdjacentBlogArticles,
  getBlogArticle,
  getBlogArticleSlugs,
  getBlogAuthorSlugs,
  getBlogIndexPosts,
  getBlogSitemapRoutes,
  isPublished,
  toBlogLocale,
} from './posts';

describe('blog post queries', () => {
  it('formats dates and read times per locale', () => {
    expect(formatBlogDate('2026-03-27', 'en')).toBe('March 27, 2026');
    expect(formatBlogDate('2026-03-07', 'vi')).toBe('7 tháng 3, 2026');
    expect(formatReadTime(8, 'en')).toBe('8 min read');
    expect(formatReadTime(8, 'vi')).toBe('8 phút đọc');
  });

  it('resizes Unsplash images only', () => {
    expect(blogImageAt('https://images.unsplash.com/photo-1?w=1200&q=80', 800)).toBe(
      'https://images.unsplash.com/photo-1?w=800&q=80',
    );
    expect(blogImageAt('/images/blog/hero.jpg', 800)).toBe('/images/blog/hero.jpg');
  });

  it('reads any non-vi route locale as English', () => {
    expect(toBlogLocale('vi')).toBe('vi');
    expect(toBlogLocale('en')).toBe('en');
    expect(toBlogLocale('fr')).toBe('en');
  });

  it.each([
    'pdf-to-quiz',
    'ai-powered-quiz-generation-guide',
    'how-personalized-quiz-difficulty-works',
    'knowledge-graphs-adaptive-learning-pdfs',
  ])('keeps %s in the English catalog and out of the Vietnamese catalog', (slug) => {
    expect(getBlogArticle('en', slug)?.locale).toBe('en');
    expect(getBlogArticle('vi', slug)).toBeUndefined();
    expect(getBlogIndexPosts('vi').map((post) => post.slug)).not.toContain(slug);
  });

  it('has no article for an unknown slug', () => {
    expect(getBlogArticle('en', 'no-such-post')).toBeUndefined();
    expect(getBlogArticleSlugs()).not.toContain('no-such-post');
  });

  it('orders neighbours newest first', () => {
    const [newest, older] = getBlogIndexPosts('en');
    expect(newest && older && newest.date >= older.date).toBe(true);
    if (!newest || !older) return;
    expect(getAdjacentBlogArticles(newest)).toEqual({ previous: undefined, next: older });
    expect(getAdjacentBlogArticles(older).previous).toBe(newest);
  });

  it('gives every post an author profile and every slug an article', () => {
    for (const slug of getBlogAuthorSlugs()) {
      expect(getBlogAuthor(slug)).toBeDefined();
    }
    // Drafts and scheduled posts have no article until they publish (RIN-1329).
    for (const post of getAllBlogPosts().filter((p) => isPublished(p))) {
      expect(getBlogArticle(post.locale, post.slug)).toBeDefined();
    }
  });

  it('derives sitemap routes for every article and author from content/blog (RIN-406)', () => {
    expect(getBlogSitemapRoutes()).toEqual(
      expect.arrayContaining([
        {
          paths: { en: '/blog/ai-powered-quiz-generation-guide' },
          lastModified: '2026-12-12',
        },
        {
          paths: { en: '/blog/knowledge-graphs-adaptive-learning-pdfs' },
          lastModified: '2026-03-20',
        },
        {
          paths: { en: '/blog/authors/rinkuzu-team', vi: '/blog/authors/rinkuzu-team' },
          lastModified: expect.any(String),
        },
      ]),
    );
  });
});
