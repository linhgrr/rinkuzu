import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FunnelAggregator, type FunnelCountEntry } from './aggregator';

const PAGE = {
  kind: 'page_load',
  routeGroup: 'home',
  locale: 'vi',
  utmSource: 'none',
  referrerType: 'direct',
  source: '',
} as const;

describe('FunnelAggregator', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-30T10:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('batches every count of the minute into one sink call', async () => {
    const sink = vi.fn<(entries: FunnelCountEntry[]) => Promise<void>>().mockResolvedValue();
    const aggregator = new FunnelAggregator(sink);

    aggregator.record(PAGE);
    aggregator.record(PAGE);
    aggregator.record({ ...PAGE, routeGroup: 'blog' });
    expect(sink).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(60_000);

    expect(sink).toHaveBeenCalledTimes(1);
    expect(sink.mock.calls[0]?.[0]).toEqual([
      { ...PAGE, day: '2026-11-30', count: 2 },
      { ...PAGE, routeGroup: 'blog', day: '2026-11-30', count: 1 },
    ]);
  });

  it('keys by the UTC day', async () => {
    const sink = vi.fn<(entries: FunnelCountEntry[]) => Promise<void>>().mockResolvedValue();
    const aggregator = new FunnelAggregator(sink);
    vi.setSystemTime(new Date('2026-11-30T23:59:59Z'));
    aggregator.record(PAGE);
    vi.setSystemTime(new Date('2026-12-01T00:00:01Z'));
    aggregator.record(PAGE);

    await aggregator.flush();

    expect(sink.mock.calls[0]?.[0].map((entry) => entry.day)).toEqual(['2026-11-30', '2026-12-01']);
  });

  it('does not call the sink when nothing was counted', async () => {
    const sink = vi.fn().mockResolvedValue(undefined);
    const aggregator = new FunnelAggregator(sink);
    await aggregator.flush();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(sink).not.toHaveBeenCalled();
  });

  it('drops the batch and does not throw when the sink fails', async () => {
    const sink = vi.fn().mockRejectedValue(new Error('mongo down'));
    const warn = vi.fn();
    const aggregator = new FunnelAggregator(sink, { warn });
    aggregator.record(PAGE);

    await expect(aggregator.flush()).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(1);

    // Dropped, not put back: the next flush has nothing to send.
    await aggregator.flush();
    expect(sink).toHaveBeenCalledTimes(1);
  });

  it('logs at most one warning per minute', async () => {
    const sink = vi.fn().mockRejectedValue(new Error('mongo down'));
    const warn = vi.fn();
    const aggregator = new FunnelAggregator(sink, { warn });

    for (let i = 0; i < 3; i += 1) {
      aggregator.record(PAGE);
      await aggregator.flush();
    }
    expect(warn).toHaveBeenCalledTimes(1);

    vi.setSystemTime(new Date('2026-11-30T10:01:01Z'));
    aggregator.record(PAGE);
    await aggregator.flush();
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it('keeps counting after a failed flush', async () => {
    const sink = vi
      .fn<(entries: FunnelCountEntry[]) => Promise<void>>()
      .mockRejectedValueOnce(new Error('x'))
      .mockResolvedValue();
    const aggregator = new FunnelAggregator(sink, { warn: vi.fn() });
    aggregator.record(PAGE);
    await aggregator.flush();
    aggregator.record(PAGE);
    await aggregator.flush();
    expect(sink.mock.calls[1]?.[0]).toHaveLength(1);
  });

  it('counts without awaiting anything', () => {
    const aggregator = new FunnelAggregator(vi.fn().mockResolvedValue(undefined));
    expect(aggregator.record(PAGE)).toBeUndefined();
  });
});
