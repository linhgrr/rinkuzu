import { defaultLocale, type Locale } from '@/i18n/config';
import type { LocalePaths } from '@/lib/seo';
import { getBlogAuthor } from './authors';
import { getAllBlogPosts, getBlogPostBySlug, getBlogPostsByLocale, type BlogPost } from './content';

/** Route `locale` param → content locale; anything but `vi` reads as English. */
export const toBlogLocale = (locale: string): Locale => (locale === 'vi' ? 'vi' : 'en');

const hasBody = (post: BlogPost): boolean => post.content.trim().length > 0;

/** `YYYY-MM-DD` of `now` in UTC, comparable with frontmatter `date`. */
const utcDateKey = (now: Date): string => now.toISOString().slice(0, 10);

/**
 * The single publication rule (RIN-1329): a post is live unless it is a
 * `draft`, or its `date` is after today (UTC). Every list, the sitemap and the
 * post route go through it; pages revalidate hourly, so a scheduled post
 * appears on its date without a deploy.
 *
 * @public The RSS feed (RIN-1259 part B) filters with it too.
 */
export const isPublished = (post: BlogPost, now: Date = new Date()): boolean =>
  post.draft !== true && post.date <= utcDateKey(now);

const published = (posts: BlogPost[], now: Date): BlogPost[] =>
  posts.filter((post) => hasBody(post) && isPublished(post, now));

const byNewestFirst = (a: BlogPost, b: BlogPost): number =>
  b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug);

/** Published posts listed on `/<locale>/blog`, newest first. */
export const getBlogIndexPosts = (locale: Locale, now: Date = new Date()): BlogPost[] =>
  published(getBlogPostsByLocale(locale), now).sort(byNewestFirst);

/** Published posts by one author on `/<locale>/blog/authors/<author>`, newest first. */
export const getBlogPostsByAuthor = (
  locale: Locale,
  author: string,
  now: Date = new Date(),
): BlogPost[] => getBlogIndexPosts(locale, now).filter((post) => post.author === author);

/** Slugs of every author who has at least one published post. */
export const getBlogAuthorSlugs = (now: Date = new Date()): string[] => [
  ...new Set(published(getAllBlogPosts(), now).map((post) => post.author)),
];

/** The published article with a body at `/<locale>/blog/<slug>`. */
export const getBlogArticle = (
  locale: Locale,
  slug: string,
  now: Date = new Date(),
): BlogPost | undefined => {
  const post = getBlogPostBySlug(locale, slug);
  return post && hasBody(post) && isPublished(post, now) ? post : undefined;
};

/** Every slug that has a published article page, for `generateStaticParams`. */
export const getBlogArticleSlugs = (now: Date = new Date()): string[] => [
  ...new Set(published(getAllBlogPosts(), now).map((post) => post.slug)),
];

const findTranslation = (post: BlogPost, posts: BlogPost[]): BlogPost | undefined =>
  posts.find(
    (candidate) =>
      candidate.locale !== post.locale &&
      (candidate.slug === post.translationOf || candidate.translationOf === post.slug),
  );

const articlePaths = (post: BlogPost, translation: BlogPost | undefined): LocalePaths => {
  const paths: LocalePaths = { [post.locale]: `/blog/${post.slug}` };
  if (translation) paths[translation.locale] = `/blog/${translation.slug}`;
  return paths;
};

/** Canonical paths for this article and its translation, once both are published. */
export const getBlogArticlePaths = (post: BlogPost, now: Date = new Date()): LocalePaths =>
  articlePaths(post, findTranslation(post, published(getAllBlogPosts(), now)));

/**
 * Neighbours of an article among the published articles in its locale, newest
 * first: `previous` is the next newer post and `next` the next older one.
 */
export const getAdjacentBlogArticles = (
  article: BlogPost,
  now: Date = new Date(),
): { previous: BlogPost | undefined; next: BlogPost | undefined } => {
  const articles = getBlogIndexPosts(article.locale, now);
  const index = articles.findIndex((post) => post.slug === article.slug);
  if (index === -1) {
    return { previous: undefined, next: undefined };
  }
  return { previous: articles[index - 1], next: articles[index + 1] };
};

const RELATED_POSTS_LIMIT = 3;

const tagsOf = (post: BlogPost): Set<string> =>
  new Set((post.tags ?? []).map((tag) => tag.toLowerCase()));

type RelatedCandidate = { post: BlogPost; sharedTags: number; sameCategory: boolean };

const byRelevance = (a: RelatedCandidate, b: RelatedCandidate): number =>
  b.sharedTags - a.sharedTags ||
  Number(b.sameCategory) - Number(a.sameCategory) ||
  byNewestFirst(a.post, b.post);

/**
 * Posts related to `post` in its own locale (RIN-1331): a candidate shares at
 * least one tag or the category and has a published body in that locale. Most
 * shared tags first, then same category, then newest. Excludes the post itself.
 */
export const getRelatedBlogArticles = (
  post: BlogPost,
  limit: number = RELATED_POSTS_LIMIT,
  now: Date = new Date(),
): BlogPost[] => {
  const tags = tagsOf(post);
  return published(getBlogPostsByLocale(post.locale), now)
    .filter((candidate) => candidate.slug !== post.slug)
    .map((candidate) => ({
      post: candidate,
      sharedTags: [...tagsOf(candidate)].filter((tag) => tags.has(tag)).length,
      sameCategory: candidate.category === post.category,
    }))
    .filter(({ sharedTags, sameCategory }) => sharedTags > 0 || sameCategory)
    .sort(byRelevance)
    .slice(0, limit)
    .map((candidate) => candidate.post);
};

/**
 * The canonical paths for a blog sitemap entry and its alternates, dated by
 * the newest post behind them (`YYYY-MM-DD`).
 */
type BlogSitemapRoute = { paths: LocalePaths; lastModified: string };

/** A post's last real change: `updated` when set, else `date` (RIN-1499). */
const lastChangeOf = (post: BlogPost): string => post.updated ?? post.date;

const newestDate = (posts: BlogPost[]): string =>
  posts.reduce((newest, post) => {
    const changed = lastChangeOf(post);
    return changed > newest ? changed : newest;
  }, '');

/**
 * Newest change (`YYYY-MM-DD`) across the published posts, which `/blog` and
 * `/blog/authors` list; `undefined` while nothing is published.
 */
export const getBlogLastModified = (now: Date = new Date()): string | undefined =>
  newestDate(published(getAllBlogPosts(), now)) || undefined;

/**
 * Article and author routes for the sitemap, derived from the published posts
 * in content/blog: one per article or translation pair and one per author, so
 * a new post needs no hand-written sitemap entry.
 */
export const getBlogSitemapRoutes = (now: Date = new Date()): BlogSitemapRoute[] => {
  const posts = published(getAllBlogPosts(), now);
  const articles = posts.flatMap((post) => {
    const translation = findTranslation(post, posts);
    if (translation?.locale === defaultLocale) return [];
    return [
      {
        paths: articlePaths(post, translation),
        lastModified: translation ? newestDate([post, translation]) : lastChangeOf(post),
      },
    ];
  });
  const authors = getBlogAuthorSlugs(now)
    .filter((author) => getBlogAuthor(author))
    .map((author) => {
      const path = `/blog/authors/${author}`;
      return {
        paths: { vi: path, en: path },
        lastModified: newestDate(posts.filter((post) => post.author === author)),
      };
    });
  return [...articles, ...authors];
};

const VI_MONTH_PREFIX = 'tháng';

/** `2026-03-27` → `March 27, 2026` (en) or `27 tháng 3, 2026` (vi). */
export const formatBlogDate = (isoDate: string, locale: Locale): string => {
  const [year, month, day] = isoDate.split('-').map(Number);
  if (locale === 'vi') {
    return `${day} ${VI_MONTH_PREFIX} ${month}, ${year}`;
  }
  return new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, day)).toLocaleDateString('en-US', {
    timeZone: 'UTC',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
};

/** `8 min read` (en) or `8 phút đọc` (vi). */
export const formatReadTime = (minutes: number, locale: Locale): string =>
  locale === 'vi' ? `${minutes} phút đọc` : `${minutes} min read`;

/**
 * Sets the width of an Unsplash image URL (`?w=`); other URLs are returned
 * unchanged. Frontmatter stores the full-size hero, cards ask for less.
 */
export const blogImageAt = (url: string, width: number): string => {
  if (!url.startsWith('https://images.unsplash.com/')) {
    return url;
  }
  const parsed = new URL(url);
  parsed.searchParams.set('w', String(width));
  return parsed.toString();
};
