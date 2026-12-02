import { describe, expect, it } from 'vitest';

import { bucketGuestQuizEntry, GUEST_QUIZ_ENTRY_BUCKETS, parseGuestQuizStep } from './guest-quiz';
import { WindowLimiter } from './window-limiter';

describe('bucketGuestQuizEntry (RIN-2076)', () => {
  it.each(['landing', 'quiz_landing', 'hub', 'blog', 'draft_failed'])(
    'keeps the guest entry %s',
    (entry) => {
      expect(bucketGuestQuizEntry(entry)).toBe(entry);
    },
  );

  it.each(['post_signin_starter', 'activation_email'])(
    'folds the signed-in-only entry %s into other',
    (entry) => {
      expect(bucketGuestQuizEntry(entry)).toBe('other');
    },
  );

  it.each([undefined, null, '', 'explore', 'LANDING', 42, { entry: 'landing' }])(
    'reads %s as none',
    (entry) => {
      expect(bucketGuestQuizEntry(entry)).toBe('none');
    },
  );

  it('lists every bucket once', () => {
    expect(GUEST_QUIZ_ENTRY_BUCKETS).toEqual([
      'landing',
      'quiz_landing',
      'hub',
      'blog',
      'draft_failed',
      'none',
      'other',
    ]);
  });

  it('accepts only the two steps', () => {
    expect(parseGuestQuizStep('start')).toBe('start');
    expect(parseGuestQuizStep('halfway')).toBe('halfway');
    expect(parseGuestQuizStep('finish')).toBeNull();
    expect(parseGuestQuizStep(undefined)).toBeNull();
  });
});

describe('WindowLimiter (RIN-2076)', () => {
  it('caps a key per window and starts over in the next one', () => {
    let now = 0;
    const limiter = new WindowLimiter({ limit: 2, windowMs: 1000, maxKeys: 10, now: () => now });
    expect([limiter.tryTake('a'), limiter.tryTake('a'), limiter.tryTake('a')]).toEqual([
      true,
      true,
      false,
    ]);
    expect(limiter.tryTake('b')).toBe(true);
    now = 1000;
    expect(limiter.tryTake('a')).toBe(true);
  });

  it('refuses new keys once full until the window changes, so memory stays bounded', () => {
    let now = 0;
    const limiter = new WindowLimiter({ limit: 5, windowMs: 1000, maxKeys: 2, now: () => now });
    expect(limiter.tryTake('a')).toBe(true);
    expect(limiter.tryTake('b')).toBe(true);
    expect(limiter.tryTake('c')).toBe(false);
    expect(limiter.tryTake('a')).toBe(true);
    now = 1500;
    expect(limiter.tryTake('c')).toBe(true);
  });
});
