import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FunnelAggregator } from './aggregator';
import { countGuestDraftStarted, countGuestQuizStep } from './index';

describe('countGuestQuizStep (RIN-2076)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('records the step kind with the entry bucket as source and every other dimension empty', () => {
    const record = vi.spyOn(FunnelAggregator.prototype, 'record').mockImplementation(() => {});
    countGuestQuizStep('start', 'hub');
    countGuestQuizStep('halfway', 'none');
    const empty = { routeGroup: '', locale: '', utmSource: '', referrerType: '' };
    expect(record.mock.calls).toEqual([
      [{ kind: 'guest_quiz_start', ...empty, source: 'hub' }],
      [{ kind: 'guest_quiz_halfway', ...empty, source: 'none' }],
    ]);
  });

  it('counts nothing when FUNNEL_COUNTER_DISABLED=1', () => {
    vi.stubEnv('FUNNEL_COUNTER_DISABLED', '1');
    const record = vi.spyOn(FunnelAggregator.prototype, 'record').mockImplementation(() => {});
    countGuestQuizStep('start', 'landing');
    expect(record).not.toHaveBeenCalled();
  });
});

const request = () => new NextRequest('http://localhost/api/guest-drafts', { method: 'POST' });

describe('countGuestDraftStarted (RIN-2073)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('counts a PDF trimmed in the browser under its own source', () => {
    const record = vi.spyOn(FunnelAggregator.prototype, 'record').mockImplementation(() => {});
    countGuestDraftStarted(request(), 'pdf', { trimmed: true });
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'guest_draft_started', source: 'pdf_trimmed' }),
    );
  });

  it.each([
    ['pdf', { trimmed: false }],
    ['pdf', undefined],
    ['text', undefined],
    ['image', undefined],
  ] as const)('counts %s untrimmed under its source', (source, options) => {
    const record = vi.spyOn(FunnelAggregator.prototype, 'record').mockImplementation(() => {});
    countGuestDraftStarted(request(), source, options);
    expect(record).toHaveBeenCalledWith(expect.objectContaining({ source }));
  });
});
