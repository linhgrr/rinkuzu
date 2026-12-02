import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { recordMock } = vi.hoisted(() => ({ recordMock: vi.fn() }));

vi.mock('./aggregator', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./aggregator')>()),
  FunnelAggregator: class {
    record = recordMock;
  },
}));

import { countGuestDraftStarted } from './index';

const request = () => new NextRequest('http://localhost/api/guest-drafts', { method: 'POST' });

describe('countGuestDraftStarted (RIN-2073)', () => {
  beforeEach(() => recordMock.mockReset());

  it('counts a PDF trimmed in the browser under its own source', () => {
    countGuestDraftStarted(request(), 'pdf', { trimmed: true });
    expect(recordMock).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'guest_draft_started', source: 'pdf_trimmed' }),
    );
  });

  it.each([
    ['pdf', { trimmed: false }],
    ['pdf', undefined],
    ['text', undefined],
    ['image', undefined],
  ] as const)('counts %s untrimmed under its source', (source, options) => {
    countGuestDraftStarted(request(), source, options);
    expect(recordMock).toHaveBeenCalledWith(expect.objectContaining({ source }));
  });
});
