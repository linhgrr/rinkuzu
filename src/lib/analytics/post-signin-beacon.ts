import { classifyPostSignInPath } from './post-signin-page';

const ENDPOINT = '/api/funnel/post-signin';
/** One `sessionStorage` key per page type, so a tab sends at most five beacons. */
const POST_SIGN_IN_SENT_KEY_PREFIX = 'rk_post_signin_sent:';

/**
 * Sends the kind of page `pathname` is (RIN-2085), once per page type per tab.
 * Only the page type leaves the browser, never the path. Best effort: when
 * storage or the request is blocked, nothing is sent and nothing throws.
 */
export function reportPostSignInPage(pathname: string): void {
  try {
    const page = classifyPostSignInPath(pathname);
    const key = `${POST_SIGN_IN_SENT_KEY_PREFIX}${page}`;
    if (window.sessionStorage.getItem(key) !== null) return;
    window.sessionStorage.setItem(key, '1');

    const body = JSON.stringify({ page });
    if (typeof navigator.sendBeacon === 'function' && navigator.sendBeacon(ENDPOINT, body)) {
      return;
    }
    void fetch(ENDPOINT, {
      method: 'POST',
      body,
      keepalive: true,
      credentials: 'same-origin',
    }).catch(() => undefined);
  } catch {
    // Recording is best effort.
  }
}
