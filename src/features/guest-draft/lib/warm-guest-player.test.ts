// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';
import { warmGuestPlayer } from '@/features/guest-draft/lib/warm-guest-player';

const { matchesMedia } = vi.hoisted(() => ({ matchesMedia: vi.fn() }));
const { mobileLoaded, desktopLoaded } = vi.hoisted(() => ({
  mobileLoaded: vi.fn(),
  desktopLoaded: vi.fn(),
}));

vi.mock('@/hooks/useMediaQuery', () => ({ matchesMedia }));
vi.mock('@/features/quiz/components/player/MobileQuizLayout', () => {
  mobileLoaded();
  return { MobileQuizLayout: () => null };
});
vi.mock('@/features/quiz/components/player/DesktopQuizLayout', () => {
  desktopLoaded();
  return { DesktopQuizLayout: () => null };
});

describe('warmGuestPlayer (RIN-1937)', () => {
  afterEach(() => vi.clearAllMocks());

  it('prefetches the play route and loads only the layout of a narrow viewport', async () => {
    matchesMedia.mockReturnValue(true);
    const prefetch = vi.fn();

    warmGuestPlayer({ prefetch }, '/try/photo/play');
    await vi.dynamicImportSettled();

    expect(prefetch).toHaveBeenCalledWith('/try/photo/play');
    expect(mobileLoaded).toHaveBeenCalledTimes(1);
    expect(desktopLoaded).not.toHaveBeenCalled();
  });

  it('loads the desktop layout on a wide viewport', async () => {
    matchesMedia.mockReturnValue(false);

    warmGuestPlayer({ prefetch: vi.fn() }, '/try/text/play');
    await vi.dynamicImportSettled();

    expect(desktopLoaded).toHaveBeenCalledTimes(1);
  });

  it('survives a router without prefetch and a failing chunk', () => {
    matchesMedia.mockReturnValue(true);
    const prefetch = vi.fn(() => {
      throw new Error('no router');
    });

    expect(() => warmGuestPlayer({ prefetch }, '/try/pdf/play')).not.toThrow();
  });
});
