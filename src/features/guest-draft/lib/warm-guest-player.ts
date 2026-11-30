import { matchesMedia } from '@/hooks/useMediaQuery';
import { MEDIA_MAX_MD } from '@/shared/constants/breakpoints';

/** The route half of the warm-up: what `useRouter().prefetch` accepts. */
interface RoutePrefetcher {
  prefetch: (href: string) => void;
}

/**
 * Warms the guest player while a draft is still being made (RIN-1937), so the handoff from
 * "Quiz ready" to the first question has less to fetch at that moment: the play route's
 * payload through the router, and the one question layout this viewport will render
 * through its dynamic import. Only chunk downloads: no API call, no token. Failures are
 * ignored; the play page loads whatever is still missing itself.
 *
 * Measured on a local build: this does not warm the play page's own chunks or the `(app)`
 * layout's (about 260 KB in 8 files, all fetched after the navigation), and importing the
 * play client from here does not either: the bundler emits a second copy of it instead of
 * reusing the route's chunk. Warming those needs their URLs; see RIN-1937.
 */
export function warmGuestPlayer(router: RoutePrefetcher, playRoute: string): void {
  try {
    router.prefetch(playRoute);
  } catch {
    // Prefetch is only a hint.
  }
  const layout = matchesMedia(MEDIA_MAX_MD)
    ? import('@/features/quiz/components/player/MobileQuizLayout')
    : import('@/features/quiz/components/player/DesktopQuizLayout');
  layout.catch(() => undefined);
}
