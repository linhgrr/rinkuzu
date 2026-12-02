import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { createMock, createTextMock, createImagesMock, countMock } = vi.hoisted(() => ({
  createMock: vi.fn(),
  createTextMock: vi.fn(),
  createImagesMock: vi.fn(),
  countMock: vi.fn(),
}));

vi.mock('@/lib/guest-draft-factory', () => ({
  getGuestDraftService: () => ({
    create: createMock,
    createFromText: createTextMock,
    createFromImages: createImagesMock,
  }),
}));
vi.mock('@/lib/analytics/funnel-counter', () => ({ countGuestDraftStarted: countMock }));
vi.mock('@/lib/upload-counter-factory', () => ({
  getUploadCounterService: () => ({ recordOfficeDraft: vi.fn(), recordRejection: vi.fn() }),
}));
vi.mock('@/lib/quiz/image-source-request', () => ({
  countImageRejection: vi.fn(),
  readImageUploadForm: async (request: Request) => ({
    ok: true,
    form: await request.formData(),
    images: [new Blob(['x'])],
  }),
}));

import { POST as PDF } from '@/app/api/guest-drafts/route';
import { POST as IMAGE } from '@/app/api/guest-drafts/image/route';
import { POST as TEXT } from '@/app/api/guest-drafts/text/route';

const TOKEN = 'T'.repeat(43);
const DRAFT = { status: 'processing', progressPercent: 0 };
const OK = { ok: true, draft: DRAFT };
const LIMIT = { ok: false, error: 'limit', scope: 'ip', retryAfterSeconds: 60 };

function multipart(url: string, extra: (form: FormData) => void): NextRequest {
  const form = new FormData();
  form.append('locale', 'en');
  form.append('entry', 'landing');
  extra(form);
  return new NextRequest(url, {
    method: 'POST',
    headers: { 'x-guest-draft-token': TOKEN, 'x-forwarded-for': '203.0.113.7' },
    body: form,
  });
}

const pdfRequest = (trimmedFromPages?: string) =>
  multipart('http://localhost/api/guest-drafts', (form) => {
    form.append('file', new File(['%PDF-1.4\nbody'], 'n.pdf', { type: 'application/pdf' }));
    if (trimmedFromPages !== undefined) form.append('trimmedFromPages', trimmedFromPages);
  });
const imageRequest = () => multipart('http://localhost/api/guest-drafts/image', () => undefined);
const textRequest = () =>
  new NextRequest('http://localhost/api/guest-drafts/text', {
    method: 'POST',
    headers: {
      'x-guest-draft-token': TOKEN,
      'content-type': 'application/json',
      'x-forwarded-for': '203.0.113.7',
    },
    body: JSON.stringify({ locale: 'en', entry: 'landing', text: 'a'.repeat(300) }),
  });

describe('guest draft routes count a started draft (RIN-1953)', () => {
  beforeEach(() => {
    for (const mock of [createMock, createTextMock, createImagesMock, countMock]) mock.mockReset();
  });

  it.each([
    ['pdf', PDF, pdfRequest, createMock, [{ trimmed: false }]],
    ['text', TEXT, textRequest, createTextMock, []],
    ['image', IMAGE, imageRequest, createImagesMock, []],
  ] as const)('%s: counted on 201', async (source, handler, build, service, extra) => {
    service.mockResolvedValue(OK);
    const request = build();
    const response = await handler(request);
    expect(response.status).toBe(201);
    expect(countMock).toHaveBeenCalledTimes(1);
    expect(countMock).toHaveBeenCalledWith(request, source, ...extra);
  });

  it('pdf: stores and counts a draft trimmed in the browser (RIN-2073)', async () => {
    createMock.mockResolvedValue(OK);
    const request = pdfRequest('37');
    const response = await PDF(request);
    expect(response.status).toBe(201);
    expect(createMock).toHaveBeenCalledWith(expect.objectContaining({ trimmedFromPages: 37 }));
    expect(countMock).toHaveBeenCalledWith(request, 'pdf', { trimmed: true });
  });

  it('pdf: accepts the 2000-page ceiling (RIN-2073)', async () => {
    createMock.mockResolvedValue(OK);
    expect((await PDF(pdfRequest('2000'))).status).toBe(201);
    expect(createMock).toHaveBeenCalledWith(expect.objectContaining({ trimmedFromPages: 2000 }));
  });

  it.each(['abc', '5', '0', '10', '37.5', '-37', '1e2', '', '2001', '99999'])(
    'pdf: ignores trimmedFromPages=%j and creates the draft as today (RIN-2073)',
    async (value) => {
      createMock.mockResolvedValue(OK);
      const request = pdfRequest(value);
      const response = await PDF(request);
      expect(response.status).toBe(201);
      expect(createMock.mock.calls[0]?.[0]).not.toHaveProperty('trimmedFromPages');
      expect(countMock).toHaveBeenCalledWith(request, 'pdf', { trimmed: false });
    },
  );

  it.each([
    ['pdf', PDF, pdfRequest, createMock],
    ['text', TEXT, textRequest, createTextMock],
    ['image', IMAGE, imageRequest, createImagesMock],
  ] as const)('%s: not counted on a refusal', async (_source, handler, build, service) => {
    service.mockResolvedValue(LIMIT);
    const response = await handler(build());
    expect(response.status).toBe(429);
    expect(countMock).not.toHaveBeenCalled();
  });

  it('pdf: not counted on a 4xx before the service', async () => {
    const response = await PDF(multipart('http://localhost/api/guest-drafts', () => undefined));
    expect(response.status).toBe(400);
    expect(countMock).not.toHaveBeenCalled();
  });
});
