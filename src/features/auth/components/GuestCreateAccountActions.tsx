import { Link } from '@/i18n/navigation';

interface GuestCreateAccountActionsProps {
  registerHref: string;
  signInHref: string;
  createLabel: string;
  signInLabel: string;
  /** Id of the text that explains why to sign up, read after the label. */
  describedBy: string;
  onCreateClick?: () => void;
}

const SIGN_IN_LINK_CLASS =
  'inline-flex min-h-11 items-center text-sm font-medium text-brand-trust underline hover:text-brand-trust-hover';

/**
 * The guest save surfaces' actions when Google sign-in is off (RIN-1929): a filled "create an
 * account" button and one "already have an account" link. Same width as the Google button.
 */
export function GuestCreateAccountActions({
  registerHref,
  signInHref,
  createLabel,
  signInLabel,
  describedBy,
  onCreateClick,
}: GuestCreateAccountActionsProps) {
  return (
    <>
      <div className="mx-auto mt-4 w-full sm:max-w-xs">
        <Link
          href={registerHref}
          onClick={onCreateClick}
          aria-describedby={describedBy}
          className="btn btn-primary h-auto min-h-11 w-full whitespace-normal px-3 py-2 text-center text-sm"
        >
          {createLabel}
        </Link>
      </div>
      <div className="mt-2 flex flex-col items-center">
        <Link href={signInHref} className={SIGN_IN_LINK_CLASS}>
          {signInLabel}
        </Link>
      </div>
    </>
  );
}
