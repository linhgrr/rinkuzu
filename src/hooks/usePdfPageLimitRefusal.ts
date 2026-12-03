'use client';

import { useCallback, useEffect, type RefObject } from 'react';
import { reportUploadRejection } from '@/lib/upload-rejection-client';
import type { UploadSurface } from '@/shared/constants/upload-counters';

export function usePdfPageLimitRefusal(
  selectionRef: RefObject<{ file: File; pendingRefusal: boolean } | null>,
  surface: UploadSurface,
) {
  const reportAbandonment = useCallback(() => {
    const picked = selectionRef.current;
    if (!picked?.pendingRefusal) return;
    picked.pendingRefusal = false;
    reportUploadRejection({ file: picked.file, reason: 'too_many_pages', surface });
  }, [selectionRef, surface]);

  useEffect(() => {
    window.addEventListener('pagehide', reportAbandonment);
    return () => {
      window.removeEventListener('pagehide', reportAbandonment);
      reportAbandonment();
      selectionRef.current = null;
    };
  }, [reportAbandonment, selectionRef]);

  return reportAbandonment;
}
