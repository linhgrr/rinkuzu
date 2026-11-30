// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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

const PLAY_HTML = '/en/try/photo/play';
const PAGE_HTML = `<html><head>
  <link rel="stylesheet" href="/_next/static/css/app.abc123.css"/>
  <script src="/_next/static/chunks/layout-1.js" async=""></script>
  <script>self.__next_f.push([1,"I[1,[\\"/_next/static/chunks/play-2.js\\"],\\"default\\"]"])</script>
  <script src="/_next/static/chunks/layout-1.js" async=""></script>
  <a href="/en/login">not an asset</a></head></html>`;

describe('warmGuestPlayer (RIN-1937)', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockImplementation(async () => new Response(PAGE_HTML, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    document.head.innerHTML = '';
  });
  afterEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  it('prefetches the play route and loads only the layout of a narrow viewport', async () => {
    matchesMedia.mockReturnValue(true);
    const prefetch = vi.fn();

    warmGuestPlayer({ prefetch }, '/try/photo/play', PLAY_HTML);
    await vi.dynamicImportSettled();

    expect(prefetch).toHaveBeenCalledWith('/try/photo/play');
    expect(mobileLoaded).toHaveBeenCalledTimes(1);
    expect(desktopLoaded).not.toHaveBeenCalled();
  });

  it('loads the desktop layout on a wide viewport', async () => {
    matchesMedia.mockReturnValue(false);

    warmGuestPlayer({ prefetch: vi.fn() }, '/try/text/play', '/en/try/text/play');
    await vi.dynamicImportSettled();

    expect(desktopLoaded).toHaveBeenCalledTimes(1);
  });

  it('survives a router without prefetch and a failing chunk', () => {
    matchesMedia.mockReturnValue(true);
    const prefetch = vi.fn(() => {
      throw new Error('no router');
    });

    expect(() => warmGuestPlayer({ prefetch }, '/try/pdf/play', '/en/try/pdf/play')).not.toThrow();
  });

  it('preloads each script and style file the play page lists, once', async () => {
    matchesMedia.mockReturnValue(true);

    warmGuestPlayer({ prefetch: vi.fn() }, '/try/photo/play', PLAY_HTML);
    await vi.waitFor(() => expect(document.head.querySelectorAll('link').length).toBe(3));

    expect(fetchMock).toHaveBeenCalledWith(PLAY_HTML, { credentials: 'same-origin' });
    const links = [...document.head.querySelectorAll('link[rel="preload"]')].map((link) => [
      link.getAttribute('as'),
      link.getAttribute('href'),
    ]);
    expect(links).toEqual([
      ['style', '/_next/static/css/app.abc123.css'],
      ['script', '/_next/static/chunks/layout-1.js'],
      ['script', '/_next/static/chunks/play-2.js'],
    ]);
  });

  it('keeps a file listed only late in a page that repeats the others', async () => {
    // A real play page lists 23 files in 56 places; the (app) error boundary first shows at
    // place 54, in the router data. Repeats must not use up the cap (measured, RIN-1937).
    matchesMedia.mockReturnValue(true);
    const repeated = '<script src="/_next/static/chunks/layout-1.js"></script>'.repeat(50);
    fetchMock.mockResolvedValue(
      new Response(`${repeated}"/_next/static/chunks/error-9.js"`, { status: 200 }),
    );

    warmGuestPlayer({ prefetch: vi.fn() }, '/try/photo/play', PLAY_HTML);
    await vi.waitFor(() => expect(document.head.querySelectorAll('link').length).toBe(2));

    expect(document.head.querySelector('link[href$="error-9.js"]')).not.toBeNull();
  });

  it('preloads nothing when the play page does not answer', async () => {
    matchesMedia.mockReturnValue(true);
    fetchMock.mockResolvedValue(new Response('nope', { status: 500 }));

    warmGuestPlayer({ prefetch: vi.fn() }, '/try/photo/play', PLAY_HTML);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await vi.dynamicImportSettled();

    expect(document.head.querySelectorAll('link').length).toBe(0);
  });

  it('ignores a network failure', async () => {
    matchesMedia.mockReturnValue(true);
    fetchMock.mockRejectedValue(new Error('offline'));

    expect(() =>
      warmGuestPlayer({ prefetch: vi.fn() }, '/try/photo/play', PLAY_HTML),
    ).not.toThrow();
    await vi.dynamicImportSettled();
  });
});
