/** @vitest-environment jsdom */

import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PostSignInBeacon, SessionPostSignInBeacon } from './PostSignInBeacon';

const mocks = vi.hoisted(() => ({
  pathname: '/dashboard',
  status: 'authenticated' as 'authenticated' | 'unauthenticated' | 'loading',
}));

vi.mock('@/i18n/navigation', () => ({ usePathname: () => mocks.pathname }));
vi.mock('next-auth/react', () => ({ useSession: () => ({ status: mocks.status }) }));

const ENDPOINT = '/api/funnel/post-signin';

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

  it('sends one beacon per page type per tab, with the type only', () => {
    const view = render(<PostSignInBeacon signedIn />);
    mocks.pathname = '/create/pdf';
    view.rerender(<PostSignInBeacon signedIn />);
    mocks.pathname = '/dashboard';
    view.rerender(<PostSignInBeacon signedIn />);
    mocks.pathname = '/create/text';
    view.rerender(<PostSignInBeacon signedIn />);
    mocks.pathname = '/quiz/some-quiz-slug';
    view.rerender(<PostSignInBeacon signedIn />);

    expect(sentPages(sendBeacon)).toEqual(['dashboard', 'create', 'quiz']);
    expect(sendBeacon.mock.calls.some(([, body]) => String(body).includes('/'))).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('does not send again for a type this tab already sent, after a remount', () => {
    render(<PostSignInBeacon signedIn />);
    cleanup();
    render(<PostSignInBeacon signedIn />);
    expect(sendBeacon).toHaveBeenCalledTimes(1);
  });

  it('sends nothing when signed out', () => {
    const view = render(<PostSignInBeacon signedIn={false} />);
    mocks.pathname = '/vi/create';
    view.rerender(<PostSignInBeacon signedIn={false} />);
    expect(sendBeacon).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(window.sessionStorage.length).toBe(0);
  });

  it('sends once the session is known to be signed in', () => {
    const view = render(<PostSignInBeacon signedIn={false} />);
    view.rerender(<PostSignInBeacon signedIn />);
    expect(sentPages(sendBeacon)).toEqual(['dashboard']);
  });

  it('falls back to a keepalive fetch when sendBeacon refuses', () => {
    sendBeacon.mockReturnValue(false);
    render(<PostSignInBeacon signedIn />);
    expect(fetchMock).toHaveBeenCalledWith(ENDPOINT, {
      method: 'POST',
      body: JSON.stringify({ page: 'dashboard' }),
      keepalive: true,
      credentials: 'same-origin',
    });
  });

  it('never throws when storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    expect(() => render(<PostSignInBeacon signedIn />)).not.toThrow();
    expect(sendBeacon).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it('reads signed-in state from the session provider', () => {
    render(<SessionPostSignInBeacon />);
    expect(sentPages(sendBeacon)).toEqual(['dashboard']);
    cleanup();
    window.sessionStorage.clear();
    sendBeacon.mockClear();

    mocks.status = 'unauthenticated';
    render(<SessionPostSignInBeacon />);
    mocks.status = 'loading';
    render(<SessionPostSignInBeacon />);
    expect(sendBeacon).not.toHaveBeenCalled();
  });
});
