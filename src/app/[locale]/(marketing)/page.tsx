import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { GuestLanding } from '@/features/landing/components/GuestLanding';
import { getLandingStarterHref } from '@/lib/dashboard-factory';
import { buildLocalizedMetadata } from '@/lib/seo';

export const dynamic = 'force-static';
// Refresh the server-rendered starter link on the same cadence as the /try cache.
export const revalidate = 600;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'landing.page.meta' });

  return buildLocalizedMetadata({
    locale,
    path: '/',
    title: t('title'),
    description: t('description'),
  });
}

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);

  const starterHref = await getLandingStarterHref(locale);
  return <GuestLanding locale={locale} starterHref={starterHref} />;
}
