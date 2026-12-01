import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../../messages/en/guestDraft.json';
import viMessages from '../../../../messages/vi/guestDraft.json';
import { GuestDraftFailedCard } from './GuestDraftProgressCard';

describe('GuestDraftFailedCard', () => {
  it.each([
    ['en', en, 'Play a ready quiz now'],
    ['vi', viMessages, 'Làm thử một bài quiz có sẵn'],
  ] as const)('offers a ready quiz after the draft actions in %s', (locale, guestDraft, label) => {
    render(
      <NextIntlClientProvider locale={locale} messages={{ guestDraft }}>
        <GuestDraftFailedCard onRetry={vi.fn()} onChooseAnother={vi.fn()} />
      </NextIntlClientProvider>,
    );

    const link = screen.getByRole('link', { name: label });
    expect(link).toHaveAttribute('href', `/${locale}/try?entry=draft_failed`);
    expect(link).not.toHaveClass('btn-primary');
    expect([...screen.getByRole('alert').querySelectorAll('button, a')]).toEqual([
      screen.getByRole('button', { name: guestDraft.failed.retry }),
      screen.getByRole('button', { name: guestDraft.failed.chooseAnother }),
      link,
    ]);
  });

  it('leads with the ready quiz when creation is paused', () => {
    render(
      <NextIntlClientProvider locale="en" messages={{ guestDraft: en }}>
        <GuestDraftFailedCard
          failureReason="ocr_failed"
          onRetry={vi.fn()}
          onChooseAnother={vi.fn()}
        />
      </NextIntlClientProvider>,
    );

    const card = screen.getByRole('alert');
    const link = screen.getByRole('link', { name: 'Play a ready quiz now' });
    const retry = screen.getByRole('button', { name: en.failed.retry });
    expect(card).toHaveTextContent('Quiz creation is temporarily paused');
    expect([...card.querySelectorAll('button, a')]).toEqual([
      link,
      retry,
      screen.getByRole('button', { name: en.failed.chooseAnother }),
    ]);
    expect(link).toHaveClass('btn-primary');
    expect(retry).not.toHaveClass('btn-primary');
  });
});
