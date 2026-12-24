'use client';

import { lazy } from 'react';

// Exercise and result screens can show their existing loading state while
// Markdown and its parser load on demand.
export const AdaptiveMarkdown = lazy(async () => {
  const { MarkdownRenderer } = await import('@/components/ui/MarkdownRenderer');
  return { default: MarkdownRenderer };
});
