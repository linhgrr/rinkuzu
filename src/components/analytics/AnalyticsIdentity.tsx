'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { useSession } from 'next-auth/react';
import {
  capturePendingAnalyticsLogin,
  capturePendingAnalyticsSignup,
  getAnalyticsConsent,
  identifyAnalyticsUser,
  subscribeToAnalyticsConsent,
} from '@/lib/analytics/client';
import { usePostSignInBeacon } from './usePostSignInBeacon';

export function AnalyticsIdentity() {
  const { data: session } = useSession();
  const userId = session?.user?.id;
  const role = session?.user?.role;
  const isNewAccount = session?.user?.isNewAccount === true;
  const consent = useSyncExternalStore(
    subscribeToAnalyticsConsent,
    getAnalyticsConsent,
    () => null,
  );
  // Not behind consent: only the page type goes to our own server (RIN-2085).
  usePostSignInBeacon(userId !== undefined);

  useEffect(() => {
    if (!userId || consent !== 'granted') return;
    void identifyAnalyticsUser(userId, { role }).then(() => {
      capturePendingAnalyticsSignup();
      capturePendingAnalyticsLogin({ isNewAccount });
    });
  }, [consent, isNewAccount, role, userId]);

  return null;
}
