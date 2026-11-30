/**
 * User-Agent fragments of crawlers, link-preview fetchers, uptime monitors and
 * headless browsers that must not count as a visit (RIN-1953).
 *
 * Source: the vendors' published crawler lists (Google, Bing, Meta, X, Ahrefs,
 * Semrush) plus the common HTTP-library and headless-browser defaults. Matching
 * is case-insensitive on a substring, so the list errs on the side of excluding.
 * It is a floor, not a filter against a bot that lies about its User-Agent.
 */
const BOT_USER_AGENT_FRAGMENTS = [
  'googlebot',
  'google-inspectiontool',
  'adsbot-google',
  'mediapartners-google',
  'bingbot',
  'bingpreview',
  'yandex',
  'baiduspider',
  'duckduckbot',
  'applebot',
  'facebookexternalhit',
  'facebot',
  'meta-externalagent',
  'twitterbot',
  'linkedinbot',
  'slackbot',
  'telegrambot',
  'whatsapp',
  'discordbot',
  'pinterestbot',
  'ahrefsbot',
  'semrushbot',
  'mj12bot',
  'dotbot',
  'petalbot',
  'bytespider',
  'gptbot',
  'claudebot',
  'perplexitybot',
  'ccbot',
  'uptimerobot',
  'pingdom',
  'statuscake',
  'curl/',
  'wget/',
  'python-requests',
  'python-urllib',
  'aiohttp',
  'go-http-client',
  'okhttp',
  'node-fetch',
  'undici',
  'axios/',
  'libwww-perl',
  'headlesschrome',
  'chrome-lighthouse',
  'lighthouse',
  'phantomjs',
  'playwright',
  'puppeteer',
  'spider',
  'crawler',
] as const;

/** A missing User-Agent is not a browser either. */
export function isBotUserAgent(userAgent: string | null | undefined): boolean {
  if (!userAgent) return true;
  const ua = userAgent.toLowerCase();
  return BOT_USER_AGENT_FRAGMENTS.some((fragment) => ua.includes(fragment));
}
