import { beforeEach, describe, expect, it, vi } from 'vitest';

const { resendSendMock, ResendCtor } = vi.hoisted(() => {
  const resendSendMock = vi.fn();
  function ResendCtor() {
    return { emails: { send: resendSendMock } };
  }
  return { resendSendMock, ResendCtor };
});

const { loggerErrorMock } = vi.hoisted(() => ({ loggerErrorMock: vi.fn() }));
vi.mock('@/lib/logger', () => ({ logger: { error: loggerErrorMock } }));

vi.mock('resend', () => ({
  Resend: ResendCtor,
}));

import { sendTransactionalMail } from '@/lib/mail';
import { env } from '@/lib/env';

describe('sendTransactionalMail', () => {
  beforeEach(() => {
    resendSendMock.mockReset();
    loggerErrorMock.mockReset();
    resendSendMock.mockResolvedValue({ data: { id: 're_123' }, error: null });
  });

  it('sends via Resend SDK with idempotency key', async () => {
    await sendTransactionalMail({
      to: 'a@b.com',
      subject: 'hi',
      html: '<p>hi</p>',
      text: 'hi',
      idempotencyKey: 'verify-email/abc',
    });

    expect(resendSendMock).toHaveBeenCalledTimes(1);
    expect(resendSendMock).toHaveBeenCalledWith(
      expect.objectContaining({
        from: env.MAIL_FROM,
        to: ['a@b.com'],
        subject: 'hi',
        idempotencyKey: 'verify-email/abc',
      }),
    );
  });

  it('throws when Resend returns error in production', async () => {
    resendSendMock.mockResolvedValueOnce({
      data: null,
      error: { name: 'validation_error', message: 'Invalid `from`' },
    });

    await expect(
      sendTransactionalMail({
        to: 'a@b.com',
        subject: 'hi',
        html: '<p>hi</p>',
        text: 'hi',
      }),
    ).rejects.toThrow(/validation_error.*Invalid `from`/);
  });

  it('logs a successful Resend send', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    await sendTransactionalMail({
      to: 'a@b.com',
      subject: 'hi',
      html: '<p>hi</p>',
      text: 'hi-preview',
    });

    expect(warn).toHaveBeenCalledWith('[mail:resend] sent', { id: 're_123', subject: 'hi' });
    expect(resendSendMock).toHaveBeenCalledTimes(1);
  });

  it('logs the provider error name, message and status without the recipient', async () => {
    resendSendMock.mockResolvedValueOnce({
      data: null,
      error: { name: 'invalid_api_key', message: 'API key is invalid', statusCode: 401 },
    });

    await expect(
      sendTransactionalMail({ to: 'a@b.com', subject: 'hi', html: '<p>hi</p>', text: 'hi' }),
    ).rejects.toThrow(/invalid_api_key/);

    expect(loggerErrorMock).toHaveBeenCalledTimes(1);
    const [fields, message] = loggerErrorMock.mock.calls[0] as [Record<string, unknown>, string];
    expect(message).toBe('[mail] send failed');
    expect(fields).toMatchObject({
      providerErrorName: 'invalid_api_key',
      providerErrorMessage: 'API key is invalid',
      providerStatus: 401,
    });
    expect(JSON.stringify(fields)).not.toContain('a@b.com');
  });

  it('throws when Resend returns no id and no error', async () => {
    resendSendMock.mockResolvedValueOnce({ data: null, error: null });

    await expect(
      sendTransactionalMail({
        to: 'a@b.com',
        subject: 'hi',
        html: '<p>hi</p>',
        text: 'hi',
      }),
    ).rejects.toThrow(/returned no id and no error/);
  });
});
