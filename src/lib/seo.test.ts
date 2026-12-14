import { describe, expect, it } from 'vitest';
import {
  buildLocalizedMetadata,
  languageAlternates,
  languageAlternatesForPaths,
  siteUrl,
} from './seo';

describe('hreflang x-default (RIN-2384)', () => {
  const en = `${siteUrl.origin}/en/about`;
  const vi = `${siteUrl.origin}/vi/about`;
  const viTranslated = `${siteUrl.origin}/vi/gioi-thieu`;

  it.each([
    [['vi', 'en'], { en, vi, 'x-default': en }],
    [['vi'], { vi, 'x-default': vi }],
    [['en'], { en, 'x-default': en }],
    [[], {}],
  ] as const)(
    'uses the best available alternate for same-path locales %j',
    (pageLocales, expected) => {
      expect(languageAlternates('/about', pageLocales)).toEqual(expected);
    },
  );

  it.each([
    [
      { vi: '/gioi-thieu', en: '/about' },
      { en, vi: viTranslated, 'x-default': en },
    ],
    [{ vi: '/gioi-thieu' }, { vi: viTranslated, 'x-default': viTranslated }],
    [{ en: '/about' }, { en, 'x-default': en }],
    [{}, {}],
  ] as const)('uses the best available alternate for translated paths %j', (paths, expected) => {
    expect(languageAlternatesForPaths(paths)).toEqual(expected);
  });
});

function imageUrlOf(metadata: ReturnType<typeof buildLocalizedMetadata>): string {
  const images = metadata.openGraph?.images;
  const first = Array.isArray(images) ? images[0] : images;
  return typeof first === 'object' && first !== null && 'url' in first
    ? String(first.url)
    : String(first);
}

const base = {
  locale: 'vi',
  path: '/quiz/biology-basics',
  title: 'Biology basics | RinKuzu',
  description: 'Cells',
};

describe('buildLocalizedMetadata OG image (RIN-1180)', () => {
  it('keeps the title-only image path when no extra params are passed', () => {
    expect(imageUrlOf(buildLocalizedMetadata(base))).toBe(
      `${siteUrl.origin}/og?title=Biology%20basics%20%7C%20RinKuzu`,
    );
  });

  it('appends extra OG params after the title', () => {
    const metadata = buildLocalizedMetadata({
      ...base,
      ogImageParams: { count: '42', lang: 'vi', quick: '1' },
    });

    expect(imageUrlOf(metadata)).toBe(
      `${siteUrl.origin}/og?title=Biology%20basics%20%7C%20RinKuzu&count=42&lang=vi&quick=1`,
    );
    expect(metadata.twitter).toMatchObject({ images: [imageUrlOf(metadata)] });
    expect(metadata.openGraph?.url).toBe(`${siteUrl.origin}/vi/quiz/biology-basics`);
  });
});
