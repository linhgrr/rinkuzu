'use client';

import { usePathname } from '@/i18n/navigation';
import { useSession } from 'next-auth/react';
import { useEffect } from 'react';
import { reportPostSignInPage } from '@/lib/analytics/post-signin-beacon';

interface PostSignInBeaconProps {
  signedIn: boolean;
}

/**
 * Tells the server which kind of page a signed-in visitor opened (RIN-2085):
 * on mount and on each client navigation, after the page is shown. Renders
 * nothing and sends nothing when signed out; the server decides whether the
 * learner is new enough to record.
 */
export function PostSignInBeacon({ signedIn }: PostSignInBeaconProps) {
  const pathname = usePathname();

  useEffect(() => {
    if (signedIn && pathname) reportPostSignInPage(pathname);
  }, [signedIn, pathname]);

  return null;
}

/** `PostSignInBeacon` inside a `SessionProvider`: no extra session request. */
export function SessionPostSignInBeacon() {
  const { status } = useSession();
  return <PostSignInBeacon signedIn={status === 'authenticated'} />;
}
