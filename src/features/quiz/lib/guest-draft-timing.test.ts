import { describe, expect, it } from 'vitest';
import { guestDraftStartProperties } from '@/features/quiz/lib/guest-draft-timing';

const CLICK = Date.UTC(2026, 10, 30, 2, 0, 0);

describe('guestDraftStartProperties (RIN-1937)', () => {
  it('adds nothing without a timing', () => {
    expect(guestDraftStartProperties(null)).toEqual({});
    expect(guestDraftStartProperties(undefined)).toEqual({});
  });

  it.each(['image', 'text', 'pdf'] as const)(
    'reports %s with the click-to-question time rounded to 100 ms',
    (source) => {
      expect(guestDraftStartProperties({ clickedAt: CLICK, source }, CLICK + 33_449)).toEqual({
        guest_source: source,
        ms_to_first_question: 33_400,
      });
      expect(guestDraftStartProperties({ clickedAt: CLICK, source }, CLICK + 33_450)).toEqual({
        guest_source: source,
        ms_to_first_question: 33_500,
      });
    },
  );

  it('leaves the duration out when it is not a plausible handoff', () => {
    const timing = { clickedAt: CLICK, source: 'image' } as const;
    expect(guestDraftStartProperties(timing, CLICK - 1)).toEqual({ guest_source: 'image' });
    expect(guestDraftStartProperties(timing, CLICK + 16 * 60_000)).toEqual({
      guest_source: 'image',
    });
  });
});
