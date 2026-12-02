import { resolveQuizEntryAttribution } from '@/shared/constants/starter-quiz';

const endpoint = '/api/funnel/guest-quiz';

export function sendGuestQuizProgressBeacon(
  step: 'start' | 'halfway',
  rawEntry: string | null | undefined,
): void {
  try {
    const { entry } = resolveQuizEntryAttribution(rawEntry, undefined);
    const body = JSON.stringify({ step, entry });
    if (typeof navigator.sendBeacon === 'function' && navigator.sendBeacon(endpoint, body)) {
      return;
    }

    void fetch(endpoint, {
      method: 'POST',
      body,
      keepalive: true,
      credentials: 'same-origin',
    }).catch(() => undefined);
  } catch {
    // Counting is best effort, including when the browser blocks the request.
  }
}
