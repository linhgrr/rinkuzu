'use client';

import type { ReactNode } from 'react';
import { usePathname } from '@/i18n/navigation';
import { shouldHideGlobalFooter } from '@/lib/routing/pathname';

export function GlobalFooter({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (!pathname) return null;
  if (shouldHideGlobalFooter(pathname)) return null;
  return <div className="hidden md:block">{children}</div>;
}
