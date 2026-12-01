import LandingPage from './home/LandingPage';

interface GuestLandingProps {
  isAuthenticated?: boolean;
  locale: string;
  starterHref?: string | null;
}

export function GuestLanding({
  isAuthenticated = false,
  locale,
  starterHref = null,
}: GuestLandingProps) {
  return (
    <LandingPage isAuthenticated={isAuthenticated} locale={locale} starterHref={starterHref} />
  );
}
