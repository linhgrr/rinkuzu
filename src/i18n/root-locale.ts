import type { Locale } from './config';

const SUPPORTED_LANGUAGE_RANGE =
  /^(en|vi)(?:-[a-z0-9]{1,8})*(?:\s*;\s*q=(0(?:\.\d{0,3})?|1(?:\.0{0,3})?))?$/u;

/** Negotiates the public root independently of the default for old unprefixed paths. */
export function pickRootLocale(acceptLanguage: string | null, cookieLocale?: string): Locale {
  if (cookieLocale === 'en' || cookieLocale === 'vi') return cookieLocale;

  let preferred: Locale = 'en';
  let bestQuality = 0;
  // At equal quality, keep the first listed supported language.
  for (const range of (acceptLanguage ?? '').toLowerCase().split(',')) {
    const match = SUPPORTED_LANGUAGE_RANGE.exec(range.trim());
    if (!match) continue;

    const quality = Number(match[2] ?? '1');
    if (quality > bestQuality) {
      preferred = match[1] === 'vi' ? 'vi' : 'en';
      bestQuality = quality;
    }
  }
  return preferred;
}
