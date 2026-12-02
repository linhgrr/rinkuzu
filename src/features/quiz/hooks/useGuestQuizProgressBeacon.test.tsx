import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useGuestQuizProgressBeacon } from './useGuestQuizProgressBeacon';

const endpoint = '/api/funnel/guest-quiz';
const initial = {
  attemptKey: {},
  isGuest: true,
  answeredCount: 0,
  questionCount: 5,
  quickRoundSize: undefined as number | undefined,
  entry: 'landing',
};
const sendBeacon = vi.fn<(url: string, body: string) => boolean>();
const fetchBeacon = vi.fn<typeof fetch>();

beforeEach(() => {
  sendBeacon.mockReset().mockReturnValue(true);
  fetchBeacon.mockReset().mockResolvedValue(new Response(null, { status: 404 }));
  vi.stubGlobal('navigator', { sendBeacon });
  vi.stubGlobal('fetch', fetchBeacon);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function mount(overrides: Partial<typeof initial> = {}) {
  return renderHook(
    ({ attemptKey, isGuest, answeredCount, questionCount, quickRoundSize, entry }) =>
      useGuestQuizProgressBeacon({
        quiz: { questions: Array.from({ length: questionCount }, () => attemptKey) },
        ready: true,
        signedOut: isGuest,
        sessionEmail: undefined,
        isGuestDraft: false,
        answeredCount,
        quickIndices: quickRoundSize
          ? Array.from({ length: quickRoundSize }, (_, index) => index)
          : null,
        entry,
      }),
    { initialProps: { ...initial, ...overrides } },
  );
}

function beacons() {
  return sendBeacon.mock.calls.map(([, body]) => JSON.parse(body) as unknown);
}

describe('useGuestQuizProgressBeacon', () => {
  it.each([
    { questionCount: 1, quickRoundSize: undefined, midpoint: 1 },
    { questionCount: 4, quickRoundSize: undefined, midpoint: 2 },
    { questionCount: 5, quickRoundSize: undefined, midpoint: 3 },
    { questionCount: 20, quickRoundSize: 6, midpoint: 3 },
  ])(
    'sends halfway at $midpoint of $questionCount questions (quick size $quickRoundSize)',
    ({ questionCount, quickRoundSize, midpoint }) => {
      const attempt = { ...initial, questionCount, quickRoundSize };
      const { rerender } = mount(attempt);
      expect(beacons()).toEqual([]);

      rerender({ ...attempt, answeredCount: 1 });
      if (midpoint > 1) {
        expect(beacons()).toEqual([{ step: 'start', entry: 'landing' }]);
        rerender({ ...attempt, answeredCount: midpoint - 1 });
        expect(sendBeacon).toHaveBeenCalledTimes(1);
      }

      rerender({ ...attempt, answeredCount: midpoint });
      expect(beacons()).toEqual([
        { step: 'start', entry: 'landing' },
        { step: 'halfway', entry: 'landing' },
      ]);
      expect(sendBeacon.mock.calls.map(([url]) => url)).toEqual([endpoint, endpoint]);
      expect(fetchBeacon).not.toHaveBeenCalled();
    },
  );

  it('does not resend on a rerender, a changed answer or a lower answer count', () => {
    const { rerender } = mount();
    for (const answeredCount of [1, 1, 0, 1, 2, 3, 3, 2, 3, 5]) {
      rerender({ ...initial, answeredCount });
    }

    expect(beacons()).toEqual([
      { step: 'start', entry: 'landing' },
      { step: 'halfway', entry: 'landing' },
    ]);
  });

  it.each([{ quickRoundSize: undefined }, { quickRoundSize: 5 }])(
    'starts over for a new attempt even when the question count is unchanged ($quickRoundSize)',
    ({ quickRoundSize }) => {
      const attempt = { ...initial, quickRoundSize };
      const { rerender } = mount({ ...attempt, answeredCount: 3 });
      const nextAttempt = { ...attempt, attemptKey: {} };
      rerender(nextAttempt);
      expect(sendBeacon).toHaveBeenCalledTimes(2);
      rerender({ ...nextAttempt, answeredCount: 3 });

      expect(beacons()).toEqual([
        { step: 'start', entry: 'landing' },
        { step: 'halfway', entry: 'landing' },
        { step: 'start', entry: 'landing' },
        { step: 'halfway', entry: 'landing' },
      ]);
    },
  );

  it('sends nothing for a signed-in attempt, even if its session ends', () => {
    const { rerender } = mount({ isGuest: false, answeredCount: 1 });
    rerender({ ...initial, isGuest: true, answeredCount: 3 });
    expect(sendBeacon).not.toHaveBeenCalled();
    expect(fetchBeacon).not.toHaveBeenCalled();
  });

  it('omits an untracked entry', () => {
    mount({ answeredCount: 1, entry: 'newsletter' });
    expect(beacons()).toEqual([{ step: 'start' }]);
  });

  it.each(['missing', 'declined'])('uses one keepalive fetch when sendBeacon is %s', (mode) => {
    if (mode === 'missing') vi.stubGlobal('navigator', {});
    else sendBeacon.mockReturnValue(false);

    const { rerender } = mount({ answeredCount: 1 });
    rerender({ ...initial, answeredCount: 2 });

    expect(fetchBeacon).toHaveBeenCalledExactlyOnceWith(endpoint, {
      method: 'POST',
      body: '{"step":"start","entry":"landing"}',
      keepalive: true,
      credentials: 'same-origin',
    });
  });

  it('swallows a sendBeacon exception without another send', () => {
    sendBeacon.mockImplementation(() => {
      throw new Error('blocked');
    });
    const { rerender } = mount({ answeredCount: 1 });
    rerender({ ...initial, answeredCount: 2 });

    expect(sendBeacon).toHaveBeenCalledTimes(1);
    expect(fetchBeacon).not.toHaveBeenCalled();
  });

  it('swallows a synchronous fetch exception without retrying', () => {
    sendBeacon.mockReturnValue(false);
    fetchBeacon.mockImplementation(() => {
      throw new Error('blocked');
    });

    const { rerender } = mount({ answeredCount: 1 });
    rerender({ ...initial, answeredCount: 2 });
    expect(fetchBeacon).toHaveBeenCalledTimes(1);
  });

  it('handles a rejected fetch without retrying', async () => {
    sendBeacon.mockReturnValue(false);
    fetchBeacon.mockRejectedValue(new Error('offline'));

    const { rerender } = mount({ answeredCount: 1 });
    await Promise.resolve();
    rerender({ ...initial, answeredCount: 2 });
    expect(fetchBeacon).toHaveBeenCalledTimes(1);
  });
});
