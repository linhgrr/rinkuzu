/** @vitest-environment jsdom */

import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AuthOptionsProvider } from '@/features/auth/context/AuthOptionsContext';
import { GuestDraftCapCard } from './GuestDraftCapCard';

vi.mock('next-auth/react', () => ({ signIn: vi.fn() }));
vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
  useLocale: () => 'en',
}));
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const NEXT = '/create/pdf';
const callback = (route: string) => `${route}?callbackUrl=${encodeURIComponent(NEXT)}`;

describe('GuestDraftCapCard', () => {
  it('keeps the Google button and both email links when Google is on', () => {
    const { container } = render(<GuestDraftCapCard source="pdf" />);

    expect(screen.getByRole('button', { name: 'google' })).toBeInTheDocument();
    expect(container.querySelector('[data-testid="google-logo"]')).not.toBeNull();
    expect(screen.getByRole('link', { name: 'signInEmail' })).toHaveAttribute(
      'href',
      callback('/login'),
    );
    expect(screen.getByRole('link', { name: 'createAccount' })).toHaveAttribute(
      'href',
      callback('/register'),
    );
    expect(screen.queryByRole('link', { name: 'createAccountPrimary' })).toBeNull();
  });

  it('leads with create account and one sign-in link when Google is off', () => {
    const { container } = render(
      <AuthOptionsProvider googleEnabled={false}>
        <GuestDraftCapCard source="pdf" />
      </AuthOptionsProvider>,
    );

    expect(screen.queryByRole('button')).toBeNull();
    expect(container.querySelector('[data-testid="google-logo"]')).toBeNull();
    expect(screen.getByRole('link', { name: 'createAccountPrimary' })).toHaveAttribute(
      'href',
      callback('/register'),
    );
    expect(screen.getByRole('link', { name: 'haveAccountSignIn' })).toHaveAttribute(
      'href',
      callback('/login'),
    );
    expect(screen.getAllByRole('link')).toHaveLength(2);
  });

  it('returns to the page of the source that hit the cap', () => {
    render(
      <AuthOptionsProvider googleEnabled={false}>
        <GuestDraftCapCard source="text" />
      </AuthOptionsProvider>,
    );

    expect(screen.getByRole('link', { name: 'createAccountPrimary' })).toHaveAttribute(
      'href',
      `/register?callbackUrl=${encodeURIComponent('/create/text')}`,
    );
  });
});
