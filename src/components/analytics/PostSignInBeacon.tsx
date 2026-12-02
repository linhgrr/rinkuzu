'use client';

import { usePathname } from '@/i18n/navigation';
import { useSession } from 'next-auth/react';
import { useEffect } from 'react';

interface PostSignInBeaconProps {
  signedIn: boolean;
}

/**
 * Tells the server which kind of page a signed-in visitor opened (RIN-2085):
 * on mount and on each client navigation, after the page is shown. Renders
 * nothing and sends nothing when signed out; the server decides whether the
 * learner is new enough to record. The classifier and sender load as their
 * own chunk after the page is shown, so every route's first-load bundle only
 * carries this component (route size caps, RIN-2085).
 */
export function PostSignInBeacon({ signedIn }: PostSignInBeaconProps) {
  const pathname = usePathname();

  useEffect(() => {
    if (!signedIn || !pathname) return;
    import('@/lib/analytics/post-signin-beacon')
      .then(({ reportPostSignInPage }) => reportPostSignInPage(pathname))
      .catch(() => undefined);
  }, [signedIn, pathname]);

  return null;
}

/** `PostSignInBeacon` inside a `SessionProvider`: no extra session request. */
export function SessionPostSignInBeacon() {
  const { status } = useSession();
  return <PostSignInBeacon signedIn={status === 'authenticated'} />;
}
