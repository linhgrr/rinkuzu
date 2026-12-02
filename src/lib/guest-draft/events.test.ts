import { describe, expect, it, vi } from 'vitest';

import { createGuestDraftEvents } from '@/lib/guest-draft/events';

const context = {
  draftId: '6730a0000000000000000001',
  locale: 'vi' as const,
  entry: 'blog' as const,
  source: 'pdf' as const,
};

describe('createGuestDraftEvents', () => {
  it('sends started / ready / failed / claimed with locale, entry, source and reason only', async () => {
    const capture = vi.fn(async () => true);
    const events = createGuestDraftEvents(capture);

    await events.started(context);
    await events.ready(context);
    await events.failed(context, 'ocr_failed');
    await events.claimed(context);

    const base = {
      locale: 'vi',
      entry: 'blog',
      source: 'pdf',
      $process_person_profile: false,
      $geoip_disable: true,
    };
    expect(capture.mock.calls).toEqual([
      ['guest_draft_started', 'guest_draft:6730a0000000000000000001', base],
      ['guest_draft_ready', 'guest_draft:6730a0000000000000000001', base],
      [
        'guest_draft_failed',
        'guest_draft:6730a0000000000000000001',
        { ...base, reason: 'ocr_failed' },
      ],
      ['guest_draft_claimed', 'guest_draft:6730a0000000000000000001', base],
    ]);
    const sentKeys = capture.mock.calls.flatMap((call) => Object.keys(call.at(2) ?? {}));
    for (const forbidden of ['ip', 'token', 'fileName', 'title', 'text']) {
      expect(sentKeys).not.toContain(forbidden);
    }
  });

  it('carries source image and page_count, and nothing about the photos (RIN-1792)', async () => {
    const capture = vi.fn(async () => true);
    const events = createGuestDraftEvents(capture);
    const imageContext = { ...context, source: 'image' as const, pageCount: 3 };

    await events.started(imageContext);
    await events.firstBatchReady(imageContext, 1200);
    await events.ready(imageContext);
    await events.failed(imageContext, 'no_questions');
    await events.claimed(imageContext);

    const payloads = capture.mock.calls.map((call) => call.at(2) ?? {});
    expect(payloads).toHaveLength(5);
    for (const payload of payloads) {
      expect(payload).toMatchObject({ source: 'image', page_count: 3 });
      expect(Object.keys(payload).sort()).not.toEqual(expect.arrayContaining(['file', 'name']));
    }
    const allKeys = new Set(payloads.flatMap((payload) => Object.keys(payload)));
    for (const forbidden of ['ip', 'token', 'fileName', 'images', 'text', 'ocr']) {
      expect(allKeys).not.toContain(forbidden);
    }
  });

  it('carries source text on every event of a pasted-text draft (RIN-1538)', async () => {
    const capture = vi.fn(async () => true);
    const events = createGuestDraftEvents(capture);
    const textContext = { ...context, source: 'text' as const };

    await events.started(textContext);
    await events.ready(textContext);
    await events.failed(textContext, 'no_questions');
    await events.claimed(textContext);

    expect(capture.mock.calls.map((call) => call.at(2))).toEqual(
      Array.from({ length: 4 }, () => expect.objectContaining({ source: 'text' })),
    );
  });

  it('adds file_type on every event of a draft made from an office file (RIN-1786)', async () => {
    const capture = vi.fn(async () => true);
    const events = createGuestDraftEvents(capture);
    const officeContext = { ...context, source: 'text' as const, fileType: 'pptx' as const };

    await events.started(officeContext);
    await events.ready(officeContext);
    await events.claimed(officeContext);
    await events.started({ ...context, source: 'text' as const });

    expect(capture.mock.calls.map((call) => call.at(2))).toEqual([
      expect.objectContaining({ source: 'text', file_type: 'pptx' }),
      expect.objectContaining({ file_type: 'pptx' }),
      expect.objectContaining({ file_type: 'pptx' }),
      expect.not.objectContaining({ file_type: expect.anything() }),
    ]);
  });

  it('sends first_batch_ready with ms_since_submit and no content (RIN-1619)', async () => {
    const capture = vi.fn(async () => true);
    const events = createGuestDraftEvents(capture);

    await events.firstBatchReady({ ...context, source: 'text' }, 8250);

    expect(capture).toHaveBeenCalledExactlyOnceWith(
      'guest_draft_first_batch_ready',
      'guest_draft:6730a0000000000000000001',
      {
        locale: 'vi',
        entry: 'blog',
        source: 'text',
        ms_since_submit: 8250,
        $process_person_profile: false,
        $geoip_disable: true,
      },
    );
  });
  it('sends guest_draft_refused with scope and source, a fresh id and no IP (RIN-2072)', async () => {
    const capture = vi.fn(async () => true);
    const ids = ['r-1', 'r-2'];
    const events = createGuestDraftEvents(capture, () => ids.shift() ?? 'none');
    const refusal = { locale: 'vi' as const, entry: 'blog' as const, source: 'pdf' as const };

    await events.refused({ ...refusal, scope: 'ip' });
    await events.refused({ ...refusal, source: 'text', fileType: 'pptx', scope: 'daily' });

    expect(capture.mock.calls).toEqual([
      [
        'guest_draft_refused',
        'guest_draft_refused:r-1',
        {
          locale: 'vi',
          entry: 'blog',
          source: 'pdf',
          scope: 'ip',
          $process_person_profile: false,
          $geoip_disable: true,
        },
      ],
      [
        'guest_draft_refused',
        'guest_draft_refused:r-2',
        expect.objectContaining({ source: 'text', file_type: 'pptx', scope: 'daily' }),
      ],
    ]);
    const sentKeys = capture.mock.calls.flatMap((call) => Object.keys(call.at(2) ?? {}));
    for (const forbidden of ['ip', 'token', 'retryAfterSeconds']) {
      expect(sentKeys).not.toContain(forbidden);
    }
  });
});
