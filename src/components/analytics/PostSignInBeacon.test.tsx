/** @vitest-environment jsdom */

import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PostSignInBeacon, SessionPostSignInBeacon } from './PostSignInBeacon';

const mocks = vi.hoisted(() => ({
  pathname: '/dashboard',
  status: 'authenticated' as 'authenticated' | 'unauthenticated' | 'loading',
}));

vi.mock('@/i18n/navigation', () => ({ usePathname: () => mocks.pathname }));
vi.mock('next-auth/react', () => ({ useSession: () => ({ status: mocks.status }) }));

const ENDPOINT = '/api/funnel/post-signin';

/** Lets the lazily imported sender run for every effect so far. */
async function flushBeacon(): Promise<void> {
  await act(async () => {
    await import('@/lib/analytics/post-signin-beacon');
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function sentPages(sendBeacon: ReturnType<typeof vi.fn>): unknown[] {
  return sendBeacon.mock.calls.map(([url, body]) => {
    expect(url).toBe(ENDPOINT);
    return (JSON.parse(String(body)) as { page: unknown }).page;
  });
}

describe('PostSignInBeacon (RIN-2085)', () => {
  let sendBeacon: ReturnType<typeof vi.fn>;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    window.sessionStorage.clear();
    mocks.pathname = '/dashboard';
    mocks.status = 'authenticated';
    sendBeacon = vi.fn(() => true);
    fetchMock = vi.fn(() => Promise.resolve(new Response(null, { status: 204 })));
    Object.defineProperty(navigator, 'sendBeacon', { value: sendBeacon, configurable: true });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('sends one beacon per page type per tab, with the type only', async () => {
    const view = render(<PostSignInBeacon signedIn />);
    await flushBeacon();
    mocks.pathname = '/create/pdf';
    view.rerender(<PostSignInBeacon signedIn />);
    await flushBeacon();
    mocks.pathname = '/dashboard';
    view.rerender(<PostSignInBeacon signedIn />);
    await flushBeacon();
    mocks.pathname = '/create/text';
    view.rerender(<PostSignInBeacon signedIn />);
    await flushBeacon();
    mocks.pathname = '/quiz/some-quiz-slug';
    view.rerender(<PostSignInBeacon signedIn />);
    await flushBeacon();

    expect(sentPages(sendBeacon)).toEqual(['dashboard', 'create', 'quiz']);
    expect(sendBeacon.mock.calls.some(([, body]) => String(body).includes('/'))).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('does not send again for a type this tab already sent, after a remount', async () => {
    render(<PostSignInBeacon signedIn />);
    await flushBeacon();
    cleanup();
    render(<PostSignInBeacon signedIn />);
    await flushBeacon();
    expect(sendBeacon).toHaveBeenCalledTimes(1);
  });

  it('sends nothing when signed out', async () => {
    const view = render(<PostSignInBeacon signedIn={false} />);
    await flushBeacon();
    mocks.pathname = '/vi/create';
    view.rerender(<PostSignInBeacon signedIn={false} />);
    await flushBeacon();
    expect(sendBeacon).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(window.sessionStorage.length).toBe(0);
  });

  it('sends once the session is known to be signed in', async () => {
    const view = render(<PostSignInBeacon signedIn={false} />);
    await flushBeacon();
    view.rerender(<PostSignInBeacon signedIn />);
    await flushBeacon();
    expect(sentPages(sendBeacon)).toEqual(['dashboard']);
  });

  it('falls back to a keepalive fetch when sendBeacon refuses', async () => {
    sendBeacon.mockReturnValue(false);
    render(<PostSignInBeacon signedIn />);
    await flushBeacon();
    expect(fetchMock).toHaveBeenCalledWith(ENDPOINT, {
      method: 'POST',
      body: JSON.stringify({ page: 'dashboard' }),
      keepalive: true,
      credentials: 'same-origin',
    });
  });

  it('never throws when storage is blocked', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    expect(() => render(<PostSignInBeacon signedIn />)).not.toThrow();
    await flushBeacon();
    expect(sendBeacon).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it('reads signed-in state from the session provider', async () => {
    render(<SessionPostSignInBeacon />);
    await flushBeacon();
    expect(sentPages(sendBeacon)).toEqual(['dashboard']);
    cleanup();
    window.sessionStorage.clear();
    sendBeacon.mockClear();

    mocks.status = 'unauthenticated';
    render(<SessionPostSignInBeacon />);
    await flushBeacon();
    mocks.status = 'loading';
    render(<SessionPostSignInBeacon />);
    await flushBeacon();
    expect(sendBeacon).not.toHaveBeenCalled();
  });
});
