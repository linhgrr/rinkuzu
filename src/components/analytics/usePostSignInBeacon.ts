'use client';

import { usePathname } from '@/i18n/navigation';
import { useEffect } from 'react';

/**
 * Tells the server which kind of page a signed-in visitor opened (RIN-2085):
 * on mount and on each client navigation, after the page is shown. Sends
 * nothing when signed out; the server decides whether the learner is new
 * enough to record. The classifier and sender load as their own chunk, and
 * this hook opts out of the React Compiler (it has nothing worth memoizing),
 * so every route's first-load bundle carries only these few lines (route size
 * caps, RIN-2085).
 */
export function usePostSignInBeacon(signedIn: boolean): void {
  'use no memo';
  const pathname = usePathname();

  useEffect(() => {
    if (!signedIn) return;
    import('@/lib/analytics/post-signin-beacon').then(
      ({ reportPostSignInPage }) => reportPostSignInPage(pathname),
      () => undefined,
    );
  }, [signedIn, pathname]);
}
