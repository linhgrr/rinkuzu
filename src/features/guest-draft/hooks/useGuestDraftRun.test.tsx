/** @vitest-environment jsdom */

import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useGuestDraftRun } from '@/features/guest-draft/hooks/useGuestDraftRun';
import type { GuestDraftProgress } from '@/features/guest-draft/types/guest-draft-view-model';
import { GUEST_DRAFTS_STORAGE_KEY } from '@/features/quiz/lib/guest-draft-claims';

const { push, prefetch, warmGuestPlayer } = vi.hoisted(() => ({
  push: vi.fn(),
  prefetch: vi.fn(),
  warmGuestPlayer: vi.fn(),
}));

vi.mock('next-intl', () => ({ useLocale: () => 'en' }));
vi.mock('@/i18n/navigation', () => ({ useRouter: () => ({ push, prefetch }) }));
vi.mock('@/features/guest-draft/lib/warm-guest-player', () => ({ warmGuestPlayer }));

const PLAY_ROUTE = '/try/photo/play';
const processing: GuestDraftProgress = {
  status: 'processing',
  percent: 10,
  questionCount: 0,
  title: null,
};

const classify = () => 'upload_error' as const;

describe('useGuestDraftRun warm-up (RIN-1937)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
  });

  it('warms the player once, after the create call succeeded', async () => {
    const create = vi.fn().mockResolvedValue(processing);
    const { result } = renderHook(() => useGuestDraftRun(PLAY_ROUTE));

    await act(() => result.current.start(create, classify));

    expect(warmGuestPlayer).toHaveBeenCalledTimes(1);
    expect(warmGuestPlayer).toHaveBeenCalledWith(
      expect.objectContaining({ prefetch }),
      PLAY_ROUTE,
      `/en${PLAY_ROUTE}`,
    );
  });

  it('does not warm anything when the create call is refused', async () => {
    const create = vi.fn().mockRejectedValue(new Error('refused'));
    const { result } = renderHook(() => useGuestDraftRun(PLAY_ROUTE));

    await act(() => result.current.start(create, classify));

    expect(warmGuestPlayer).not.toHaveBeenCalled();
    expect(result.current.state.phase).not.toBe('processing');
  });

  it('does not warm anything when the visitor cancels before the create answers', async () => {
    let finish: (progress: GuestDraftProgress) => void = () => undefined;
    const create = vi.fn(
      () =>
        new Promise<GuestDraftProgress>((resolve) => {
          finish = resolve;
        }),
    );
    const { result } = renderHook(() => useGuestDraftRun(PLAY_ROUTE));

    let started: Promise<void> = Promise.resolve();
    act(() => {
      started = result.current.start(create, classify);
    });
    act(() => result.current.cancel());
    await act(async () => {
      finish(processing);
      await started;
    });

    expect(warmGuestPlayer).not.toHaveBeenCalled();
  });

  it('keeps the create-click time on the stored claim for the first-question timing', async () => {
    const create = vi.fn().mockResolvedValue(processing);
    const { result } = renderHook(() => useGuestDraftRun(PLAY_ROUTE));
    const before = Date.now();

    await act(() => result.current.start(create, classify));

    const [claim] = JSON.parse(window.localStorage.getItem(GUEST_DRAFTS_STORAGE_KEY) ?? '[]') as {
      clickedAt: number;
      createdAt: number;
    }[];
    expect(claim?.clickedAt).toBeGreaterThanOrEqual(before);
    expect(claim?.clickedAt).toBeLessThanOrEqual(claim?.createdAt ?? 0);
  });
});
