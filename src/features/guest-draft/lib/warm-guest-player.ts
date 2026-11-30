import { matchesMedia } from '@/hooks/useMediaQuery';
import { MEDIA_MAX_MD } from '@/shared/constants/breakpoints';

/** The route half of the warm-up: what `useRouter().prefetch` accepts. */
interface RoutePrefetcher {
  prefetch: (href: string) => void;
}

/**
 * Warms the guest player while a draft is still being made (RIN-1937), so the handoff from
 * "Quiz ready" to the first question does not wait on JS chunks at that moment: the play
 * route (its page and the player bundle) through the router, and the one question layout
 * this viewport will render through its dynamic import. Only chunk downloads: no API call,
 * no token. Failures are ignored; the play page loads whatever is still missing itself.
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
