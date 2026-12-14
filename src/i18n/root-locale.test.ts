import { describe, expect, it } from 'vitest';
import { pickRootLocale } from './root-locale';

describe('pickRootLocale', () => {
  it.each([
    ['vi', 'vi'],
    ['VI-vn', 'vi'],
    ['en-US', 'en'],
    ['en;q=0.9,vi;q=0.8', 'en'],
    ['vi;q=0.8,en;q=0.9', 'en'],
    ['vi;q=0.9,en;q=0.8', 'vi'],
    ['en;q=0.8,vi;q=0.9', 'vi'],
    ['fr-FR,vi;q=0.5', 'vi'],
    ['vi;q=0,fr-FR', 'en'],
    ['fr-FR', 'en'],
    [null, 'en'],
    ['', 'en'],
    ['vi_XX, vi;q=bogus, vi;q=2, vi;q=1.1', 'en'],
    ['en-US,vi-VN', 'en'],
    ['vi-VN,en-US', 'vi'],
  ] as const)('maps Accept-Language %j to %s', (acceptLanguage, expected) => {
    expect(pickRootLocale(acceptLanguage)).toBe(expected);
  });

  it.each([
    ['en-US', 'vi', 'vi'],
    ['vi-VN', 'en', 'en'],
    ['vi-VN', 'fr', 'vi'],
    ['en-US', '../vi', 'en'],
  ] as const)(
    'maps Accept-Language %j with cookie %j to %s',
    (acceptLanguage, cookie, expected) => {
      expect(pickRootLocale(acceptLanguage, cookie)).toBe(expected);
    },
  );
});
