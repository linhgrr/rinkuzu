import { fetchGuestPlayPageHtml } from '@/features/guest-draft/api/guest-draft-api';
import { matchesMedia } from '@/hooks/useMediaQuery';
import { MEDIA_MAX_MD } from '@/shared/constants/breakpoints';

/** The route half of the warm-up: what `useRouter().prefetch` accepts. */
interface RoutePrefetcher {
  prefetch: (href: string) => void;
}

/** Static files the play page's own document asks for (scripts and styles of this build). */
const STATIC_ASSET = /\/_next\/static\/[^"'\s<>]+?\.(?:js|css)(?![\w.])/g;
/** A play page lists about 15 files; the cap only stops a malformed answer from flooding. */
const MAX_PRELOADED_ASSETS = 40;

/**
 * Reads the script and style files out of the play page's HTML and asks the browser to
 * download them now, so the client navigation at "Quiz ready" finds them already there.
 * `router.prefetch` cannot do this: it loads the server payload only, never the chunks
 * (RIN-1937, measured on a local build: 8 files, about 260 KB, all fetched after the
 * navigation). Every failure is ignored; the play page then loads what is missing itself.
 */
async function preloadPlayPageAssets(htmlPath: string): Promise<void> {
  const html = await fetchGuestPlayPageHtml(htmlPath);
  if (html === null) return;
  // Unique files first, then the cap: a page names each file in two or three places, and
  // the (app) error boundary first shows near the end, in the router data (RIN-1937).
  const assets = [...new Set(html.match(STATIC_ASSET))].slice(0, MAX_PRELOADED_ASSETS);
  for (const href of assets) {
    const link = document.createElement('link');
    link.rel = 'preload';
    link.setAttribute('as', href.endsWith('.css') ? 'style' : 'script');
    link.href = href;
    document.head.appendChild(link);
  }
}

/**
 * Warms the guest player while a draft is still being made (RIN-1937), so the handoff from
 * "Quiz ready" to the first question has little left to fetch at that moment: the play
 * route's payload through the router, the files of the play page and the `(app)` layout it
 * mounts in, and the one question layout this viewport will render. Only downloads of
 * public files: no API call, no token. Failures are ignored.
 *
 * `playHtmlPath` is the locale-prefixed URL of the play page, which the router hides.
 */
export function warmGuestPlayer(
  router: RoutePrefetcher,
  playRoute: string,
  playHtmlPath: string,
): void {
  try {
    router.prefetch(playRoute);
  } catch {
    // Prefetch is only a hint.
  }
  preloadPlayPageAssets(playHtmlPath).catch(() => undefined);
  const layout = matchesMedia(MEDIA_MAX_MD)
    ? import('@/features/quiz/components/player/MobileQuizLayout')
    : import('@/features/quiz/components/player/DesktopQuizLayout');
  layout.catch(() => undefined);
}
