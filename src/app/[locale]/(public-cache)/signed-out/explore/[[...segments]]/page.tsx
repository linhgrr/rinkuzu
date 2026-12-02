import { notFound } from 'next/navigation';
import { setRequestLocale } from 'next-intl/server';
import { loadExploreHubLinks } from '@/app/[locale]/(app)/explore/TopicHubLinks';
import { CachedExplorePageClient } from '@/features/explore/components/ExplorePageClient';

// Keep the guest HTML in ISR (RIN-1646), but generate it on the first visit.
// The optional segment keeps `/explore` out of the locale layout's build-time
// paths so the first render can read the hub links from the runtime database.
export const revalidate = 600;
export const dynamicParams = true;

export function generateStaticParams(): { segments: string[] }[] {
  return [];
}

type Props = { params: Promise<{ locale: string; segments?: string[] }> };

/** `/explore` for a visitor with no session cookie, served from the cache. */
export default async function SignedOutExplorePage({ params }: Props) {
  const { locale, segments } = await params;
  if (segments?.length) notFound();
  setRequestLocale(locale);
  const hubLinks = await loadExploreHubLinks(locale);
  return <CachedExplorePageClient hubLinks={hubLinks} />;
}
