// @vitest-environment jsdom

import type { AnchorHTMLAttributes, PropsWithChildren } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const posthogMock = vi.hoisted(() => ({
  init: vi.fn(),
  capture: vi.fn(),
  identify: vi.fn(),
  opt_in_capturing: vi.fn(),
  opt_out_capturing: vi.fn(),
  reset: vi.fn(),
}));

vi.mock('posthog-js', () => ({ default: posthogMock }));

const navigationMock = vi.hoisted(() => ({ search: '' }));

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(navigationMock.search),
}));

vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
}));

vi.mock('@/i18n/navigation', () => ({
  Link: ({
    children,
    href,
    ...props
  }: PropsWithChildren<AnchorHTMLAttributes<HTMLAnchorElement>>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}));

const registerAccountMock = vi.hoisted(() => vi.fn());

vi.mock('@/features/auth/api/auth-api', () => ({
  registerAccount: registerAccountMock,
}));

const signInMock = vi.hoisted(() => vi.fn());
const replaceBrowserLocationMock = vi.hoisted(() => vi.fn());

vi.mock('next-auth/react', () => ({ signIn: signInMock }));
vi.mock('@/lib/routing/browser-navigation', () => ({
  replaceBrowserLocation: replaceBrowserLocationMock,
}));

vi.mock('@/features/auth/components/GoogleAuthButton', () => ({
  GoogleAuthButton: ({
    onBeforeSignIn,
    callbackUrl,
  }: {
    onBeforeSignIn?: () => void;
    callbackUrl: string;
  }) => (
    <button type="button" onClick={onBeforeSignIn} data-callback-url={callbackUrl}>
      mock-google-button
    </button>
  ),
}));

async function renderRegisterForm() {
  const { RegisterForm } = await import('@/features/auth/components/RegisterForm');
  return render(<RegisterForm locale="en" googleEnabled />);
}

describe('RegisterForm Google sign-up analytics', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    navigationMock.search = '';
    vi.clearAllMocks();
    vi.stubEnv('NEXT_PUBLIC_GA_ID', 'G-TEST123');
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN', 'phc_test');
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_HOST', 'https://us.i.posthog.com');
  });

  it('fires signup_started and marks the Google auth pending when consent is granted', async () => {
    window.localStorage.setItem('rinkuzu_analytics_consent_v1', 'granted');
    const user = userEvent.setup();
    await renderRegisterForm();

    await user.click(screen.getByRole('button', { name: 'mock-google-button' }));

    await vi.waitFor(() => expect(posthogMock.capture).toHaveBeenCalledTimes(1));
    expect(posthogMock.capture).toHaveBeenCalledWith(
      'signup_started',
      expect.objectContaining({ method: 'google', locale: 'en' }),
      { send_instantly: true, transport: 'sendBeacon' },
    );
    // signup vs. login is decided on return from the server's isNewAccount flag.
    expect(window.sessionStorage.getItem('rinkuzu_analytics_pending_login_v1')).toEqual(
      expect.stringContaining('"method":"google"'),
    );
    expect(window.localStorage.getItem('rinkuzu_analytics_pending_signup_v1')).toBeNull();
  });

  it('does not capture or mark anything when consent has been withheld', async () => {
    window.localStorage.setItem('rinkuzu_analytics_consent_v1', 'denied');
    const user = userEvent.setup();
    await renderRegisterForm();

    await user.click(screen.getByRole('button', { name: 'mock-google-button' }));

    expect(posthogMock.capture).not.toHaveBeenCalled();
    expect(window.sessionStorage.getItem('rinkuzu_analytics_pending_login_v1')).toBeNull();
  });
});

describe('RegisterForm callbackUrl', () => {
  // Every form in this block renders on /vi, so the signup stores `vi` (RIN-1263).
  const credentials = { email: 'learner@example.com', password: 'Str0ng-Passw0rd!', locale: 'vi' };

  beforeEach(() => {
    vi.clearAllMocks();
    navigationMock.search = '';
    registerAccountMock.mockResolvedValue({ message: 'check your inbox' });
  });

  async function renderVi() {
    const { RegisterForm } = await import('@/features/auth/components/RegisterForm');
    return render(<RegisterForm locale="vi" googleEnabled />);
  }

  async function submitValidForm() {
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('emailAddress'), credentials.email);
    await user.type(screen.getByLabelText('password'), credentials.password);
    await user.type(screen.getByLabelText('confirmPassword'), credentials.password);
    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: 'createAccountButton' }));
    // The success screen uses localized copy, never the server's English meta.message.
    await screen.findByText('checkEmailMessage');
    expect(screen.queryByText('check your inbox')).not.toBeInTheDocument();
  }

  it('carries a safe callbackUrl into Google, the sign-in link and the verification email', async () => {
    navigationMock.search = 'callbackUrl=%2Fquiz%2Fnhap-mon-ai';
    await renderVi();

    expect(screen.getByRole('button', { name: 'mock-google-button' })).toHaveAttribute(
      'data-callback-url',
      '/vi/quiz/nhap-mon-ai',
    );
    expect(screen.getByRole('link', { name: 'signIn' })).toHaveAttribute(
      'href',
      '/login?callbackUrl=%2Fquiz%2Fnhap-mon-ai',
    );

    await submitValidForm();
    expect(registerAccountMock).toHaveBeenCalledWith({
      ...credentials,
      callbackUrl: '/quiz/nhap-mon-ai',
    });
  });

  // RIN-1310: the verification link may open in another browser, so the guest
  // result's claim token goes to the server with the sign-up.
  it('sends the guest claim tokens this browser holds with the sign-up', async () => {
    const { addGuestClaim } = await import('@/features/quiz/lib/guest-claims');
    const { addGuestDraftClaim } = await import('@/features/quiz/lib/guest-draft-claims');
    const token = 'A'.repeat(43);
    const draftToken = 'D'.repeat(43);
    addGuestClaim({ attemptId: 'attempt-1', token, quizSlug: 'nhap-mon-ai', takenAt: Date.now() });
    addGuestDraftClaim({ token: draftToken, createdAt: Date.now() });
    try {
      await renderVi();
      await submitValidForm();
      expect(registerAccountMock).toHaveBeenCalledWith({
        ...credentials,
        guestClaimTokens: [token],
        guestDraftTokens: [draftToken],
      });
    } finally {
      window.localStorage.clear();
    }
  });

  it('hands the safe callback to the in-shell switch to sign-in', async () => {
    navigationMock.search = 'callbackUrl=%2Fvi%2Fquiz%2Fnhap-mon-ai';
    const onSwitchMode = vi.fn();
    const { RegisterForm } = await import('@/features/auth/components/RegisterForm');
    render(<RegisterForm locale="vi" onSwitchMode={onSwitchMode} />);

    const signInButton = screen.getByRole('button', { name: 'signIn' });
    expect(signInButton).toHaveClass('text-accent-ink', 'hover:text-accent-ink', 'underline');
    await userEvent.setup().click(signInButton);

    expect(onSwitchMode).toHaveBeenCalledWith('/quiz/nhap-mon-ai');
  });

  it('lands on the post-sign-in start route when there is no callbackUrl', async () => {
    await renderVi();

    expect(screen.getByRole('button', { name: 'mock-google-button' })).toHaveAttribute(
      'data-callback-url',
      '/vi/start',
    );
    expect(screen.getByRole('link', { name: 'signIn' })).toHaveAttribute('href', '/login');

    await submitValidForm();
    expect(registerAccountMock).toHaveBeenCalledWith(credentials);
  });

  it.each([['//evil.com'], ['https://evil.com'], ['/vi/register']])(
    'falls back to the post-sign-in start route for an unsafe callbackUrl %j',
    async (callbackUrl) => {
      navigationMock.search = `callbackUrl=${encodeURIComponent(callbackUrl)}`;
      await renderVi();

      expect(screen.getByRole('button', { name: 'mock-google-button' })).toHaveAttribute(
        'data-callback-url',
        '/vi/start',
      );
      expect(screen.getByRole('link', { name: 'signIn' })).toHaveAttribute('href', '/login');

      await submitValidForm();
      expect(registerAccountMock).toHaveBeenCalledWith(credentials);
    },
  );
});

describe('RegisterForm appearance', () => {
  it('uses high-contrast auth text colours for the submit button and links', async () => {
    await renderRegisterForm();

    expect(screen.getByRole('button', { name: 'createAccountButton' })).toHaveClass(
      'bg-brand-trust',
      'text-neutral-warm-8',
      'hover:bg-brand-trust-hover',
    );
    for (const name of ['Terms', 'Privacy', 'signIn']) {
      expect(screen.getByRole('link', { name })).toHaveClass(
        'text-accent-ink',
        'hover:text-accent-ink',
        'underline',
      );
    }
  });
});

describe('RegisterForm field feedback', () => {
  it('leaves no reserved error slot on the empty form', async () => {
    const { container } = await renderRegisterForm();

    expect(container.querySelector('form .min-h-6, form .min-h-9')).not.toBeInTheDocument();
    expect(container.querySelector('fieldset')).toHaveClass('space-y-6');
  });

  it('describes invalid fields with their visible validation message', async () => {
    const user = userEvent.setup();
    await renderRegisterForm();

    const email = screen.getByLabelText('emailAddress');
    await user.type(email, 'invalid');
    await user.tab();

    expect(await screen.findByText('invalidEmailFormat')).toHaveClass('mt-2');
    expect(email).toHaveAccessibleDescription('invalidEmailFormat');
  });

  it('keeps the terms hit area without adding space above its validation message', async () => {
    const user = userEvent.setup();
    await renderRegisterForm();

    const checkbox = screen.getByRole('checkbox');
    const label = checkbox.closest('label');
    await user.click(checkbox);
    await user.click(checkbox);
    await user.tab();

    const error = await screen.findByText('mustAgreeTerms');
    expect(checkbox).toHaveAccessibleDescription('mustAgreeTerms');
    expect(error).toHaveClass('mt-2');
    expect(label).toHaveClass('min-h-11', '-mb-6', 'pb-6');
    expect(label?.className).not.toMatch(/has-\[input\[aria-invalid=true\]\]:(?:mb|pb)-0/);
  });

  it('lets keyboard users reach and activate the password visibility button', async () => {
    const user = userEvent.setup();
    await renderRegisterForm();

    const password = screen.getByLabelText('password');
    await user.click(password);
    await user.tab();

    expect(screen.getByRole('button', { name: 'showPassword' })).toHaveFocus();
    await user.keyboard(' ');
    expect(password).toHaveAttribute('type', 'text');
  });
});

describe('RegisterForm server errors', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    navigationMock.search = '';
  });

  async function submit() {
    const { RegisterForm } = await import('@/features/auth/components/RegisterForm');
    render(<RegisterForm locale="en" />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('emailAddress'), 'learner@example.com');
    await user.type(screen.getByLabelText('password'), 'Str0ng-Passw0rd!');
    await user.type(screen.getByLabelText('confirmPassword'), 'Str0ng-Passw0rd!');
    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: 'createAccountButton' }));
  }

  it('shows localized server copy instead of the raw server message', async () => {
    const { ApiResponseError } = await import('@/lib/api/client');
    registerAccountMock.mockRejectedValue(
      new ApiResponseError({
        payload: null,
        message: 'MongoServerError: E11000 duplicate key',
        status: 500,
      }),
    );

    await submit();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('errors.api.server');
    const submitButton = screen.getByRole('button', { name: 'createAccountButton' });
    expect(
      submitButton.compareDocumentPosition(alert) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.queryByText(/MongoServerError/)).not.toBeInTheDocument();
  });

  it('keeps the specific copy for a registration method mismatch', async () => {
    const { ApiResponseError } = await import('@/lib/api/client');
    registerAccountMock.mockRejectedValue(
      new ApiResponseError({
        payload: null,
        message: 'Account uses google',
        status: 409,
        code: 'registration_method_mismatch',
      }),
    );

    await submit();

    expect(await screen.findByRole('alert')).toHaveTextContent('registrationMethodMismatch');
  });

  it('sends the en page locale with the signup (RIN-1263)', async () => {
    registerAccountMock.mockResolvedValue({ message: 'check your inbox' });

    await submit();

    expect(registerAccountMock).toHaveBeenCalledWith({
      email: 'learner@example.com',
      password: 'Str0ng-Passw0rd!',
      locale: 'en',
    });
  });
});

// RIN-1902: while mail is down the server lets unverified accounts sign in, so signup
// signs the learner in straight away.
describe('RegisterForm sign-in after signup (AUTH_ALLOW_UNVERIFIED_LOGIN)', () => {
  const credentials = { email: 'learner@example.com', password: 'Str0ng-Passw0rd!' };

  beforeEach(() => {
    vi.clearAllMocks();
    navigationMock.search = 'callbackUrl=%2Fquiz%2Fnhap-mon-ai';
    registerAccountMock.mockResolvedValue({ message: 'check your inbox' });
  });

  async function submitValidForm(allowUnverifiedSignIn: boolean) {
    const { RegisterForm } = await import('@/features/auth/components/RegisterForm');
    render(<RegisterForm locale="vi" allowUnverifiedSignIn={allowUnverifiedSignIn} />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('emailAddress'), credentials.email);
    await user.type(screen.getByLabelText('password'), credentials.password);
    await user.type(screen.getByLabelText('confirmPassword'), credentials.password);
    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: 'createAccountButton' }));
  }

  it('signs in with the new credentials and goes to the callback when the flag is on', async () => {
    signInMock.mockResolvedValue({ ok: true, error: undefined, url: '/vi/quiz/nhap-mon-ai' });
    await submitValidForm(true);

    await vi.waitFor(() =>
      expect(replaceBrowserLocationMock).toHaveBeenCalledWith('/vi/quiz/nhap-mon-ai'),
    );
    expect(signInMock).toHaveBeenCalledWith('credentials', {
      ...credentials,
      redirect: false,
      callbackUrl: '/vi/quiz/nhap-mon-ai',
      locale: 'vi',
    });
    expect(screen.queryByText('checkEmailMessage')).not.toBeInTheDocument();
  });

  it.each([
    ['an auth error', { ok: false, error: 'CredentialsSignin', code: 'invalid_credentials' }],
    ['no result', undefined],
  ])('falls back to the check-email state on %s', async (_label, result) => {
    signInMock.mockResolvedValue(result);
    await submitValidForm(true);

    await screen.findByText('checkEmailMessage');
    expect(replaceBrowserLocationMock).not.toHaveBeenCalled();
  });

  it('falls back to the check-email state when sign-in throws', async () => {
    signInMock.mockRejectedValue(new Error('network'));
    await submitValidForm(true);

    await screen.findByText('checkEmailMessage');
    expect(replaceBrowserLocationMock).not.toHaveBeenCalled();
  });

  it('never attempts a sign-in when the flag is off', async () => {
    await submitValidForm(false);

    await screen.findByText('checkEmailMessage');
    expect(signInMock).not.toHaveBeenCalled();
    expect(replaceBrowserLocationMock).not.toHaveBeenCalled();
  });
});
