import type { MetadataRoute } from 'next';
import { locales } from '@/i18n/config';
import { siteUrl } from '@/lib/seo';
import { NON_INDEXABLE_CRAWL_PREFIXES, PRIVATE_ROUTE_PREFIXES } from '@/lib/seo.routes';

function localizedDisallow(path: string): string[] {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return locales.map((locale) => (normalized === '/' ? `/${locale}` : `/${locale}${normalized}`));
}

// AI search and retrieval crawlers can access public pages. Cloudflare's
// managed robots block supplies the training crawler exclusions.
const SEARCH_AND_RETRIEVAL_CRAWLERS = [
  'OAI-SearchBot',
  'ChatGPT-User',
  'PerplexityBot',
  'Claude-SearchBot',
  'Claude-User',
];

export default function robots(): MetadataRoute.Robots {
  const disallow = [
    ...[...PRIVATE_ROUTE_PREFIXES, ...NON_INDEXABLE_CRAWL_PREFIXES].flatMap((path) =>
      localizedDisallow(path),
    ),
    '/api/',
  ];

  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow,
        other: { 'Content-Signal': 'search=yes,ai-input=yes,ai-train=no' },
      },
      // Search and retrieval crawlers with their own group need the same path restrictions.
      { userAgent: SEARCH_AND_RETRIEVAL_CRAWLERS, allow: '/', disallow },
    ],
    sitemap: `${siteUrl.origin}/sitemap.xml`,
  };
}
