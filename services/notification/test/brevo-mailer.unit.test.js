import nodemailer from 'nodemailer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadEnv } from '../src/config/env.js';
import {
  createBrevoMailer,
  createDefaultMailer,
  parseSenderAddress,
} from '../src/services/notification.service.js';

describe('Brevo HTTP API mailer (optional)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('parses sender address from both "Name <email>" and plain "email"', () => {
    expect(parseSenderAddress('CineVN <no-reply@cinevn.example>')).toEqual({
      name: 'CineVN',
      email: 'no-reply@cinevn.example',
    });
    expect(parseSenderAddress('"CineVN Support" <support@cinevn.example>')).toEqual({
      name: 'CineVN Support',
      email: 'support@cinevn.example',
    });
    expect(parseSenderAddress('no-reply@cinevn.example')).toEqual({
      email: 'no-reply@cinevn.example',
    });
    expect(() => parseSenderAddress('invalid-sender')).toThrow();
  });

  it('loads optional BREVO_API_KEY and BREVO_API_TIMEOUT_MS with safe defaults', () => {
    const defaultEnv = loadEnv({ NODE_ENV: 'development' });
    expect(defaultEnv.BREVO_API_KEY).toBe('');
    expect(defaultEnv.BREVO_API_TIMEOUT_MS).toBe(8000);

    const blankTimeoutEnv = loadEnv({
      NODE_ENV: 'development',
      BREVO_API_KEY: '  xkeysib-test-key  ',
      BREVO_API_TIMEOUT_MS: '',
    });
    expect(blankTimeoutEnv.BREVO_API_KEY).toBe('xkeysib-test-key');
    expect(blankTimeoutEnv.BREVO_API_TIMEOUT_MS).toBe(8000);

    const customEnv = loadEnv({
      NODE_ENV: 'development',
      BREVO_API_KEY: 'xkeysib-test-key',
      BREVO_API_TIMEOUT_MS: '4500',
    });
    expect(customEnv.BREVO_API_TIMEOUT_MS).toBe(4500);
  });

  it('sends HTTP 201 request with htmlContent, textContent, base64 attachment, and returns messageId', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ messageId: '<brevo-123@smtp-relay.brevo.com>' }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const mailer = createBrevoMailer({
      BREVO_API_KEY: 'xkeysib-secret-test-key',
      BREVO_API_TIMEOUT_MS: 6000,
      SMTP_FROM: 'CineVN <no-reply@cinevn.example>',
    });

    const qrBuffer = Buffer.from('fake-png-bytes');
    const result = await mailer.sendMail({
      to: 'viewer@example.com',
      subject: 'Vé điện tử DEMO0001',
      html: '<p>Xin chào <img src="cid:ticket-qr" /></p>',
      text: 'Vé điện tử DEMO0001',
      attachments: [
        {
          filename: 'ticket-qr.png',
          content: qrBuffer,
          contentType: 'image/png',
          cid: 'ticket-qr',
        },
      ],
    });

    expect(result).toEqual({ messageId: '<brevo-123@smtp-relay.brevo.com>' });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(options.method).toBe('POST');
    expect(options.headers).toEqual({
      'api-key': 'xkeysib-secret-test-key',
      'Content-Type': 'application/json',
      Accept: 'application/json',
    });
    expect(options.signal).toBeInstanceOf(AbortSignal);
    expect(JSON.parse(options.body)).toEqual({
      sender: { name: 'CineVN', email: 'no-reply@cinevn.example' },
      to: [{ email: 'viewer@example.com' }],
      subject: 'Vé điện tử DEMO0001',
      htmlContent: '<p>Xin chào <img src="cid:ticket-qr" /></p>',
      textContent: 'Vé điện tử DEMO0001',
      attachment: [
        {
          name: 'ticket-qr.png',
          content: qrBuffer.toString('base64'),
        },
      ],
    });
  });

  it('throws on HTTP 4xx/5xx without leaking BREVO_API_KEY', async () => {
    const secretKey = 'xkeysib-super-secret-value-12345';
    const mailer = createBrevoMailer({
      BREVO_API_KEY: secretKey,
      SMTP_FROM: 'no-reply@cinevn.example',
    });

    for (const status of [401, 503]) {
      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(JSON.stringify({ message: `bad key ${secretKey}` }), {
          status,
          headers: { 'Content-Type': 'application/json' },
        }),
      );

      let caught;
      try {
        await mailer.sendMail({
          to: 'viewer@example.com',
          subject: 'Test',
          html: '<p>Hi</p>',
        });
      } catch (err) {
        caught = err;
      }

      expect(caught).toBeInstanceOf(Error);
      expect(caught.responseCode).toBe(status);
      expect(caught.message).toContain(String(status));
      expect(caught.message).not.toContain(secretKey);
    }
  });

  it('throws timeout error without leaking BREVO_API_KEY when fetch aborts', async () => {
    const secretKey = 'xkeysib-timeout-secret-99999';
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(
      Object.assign(new Error(`timeout with key ${secretKey}`), { name: 'TimeoutError' }),
    );

    const mailer = createBrevoMailer({
      BREVO_API_KEY: secretKey,
      BREVO_API_TIMEOUT_MS: 1000,
      SMTP_FROM: 'no-reply@cinevn.example',
    });

    let caught;
    try {
      await mailer.sendMail({
        to: 'viewer@example.com',
        subject: 'Timeout test',
        html: '<p>Hi</p>',
      });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(Error);
    expect(caught.code).toBe('ETIMEDOUT');
    expect(caught.message).not.toContain(secretKey);
  });

  it('falls back to Nodemailer SMTP transport when BREVO_API_KEY is empty', () => {
    const transportSpy = vi.spyOn(nodemailer, 'createTransport').mockReturnValue({
      sendMail: vi.fn(),
    });

    createDefaultMailer({
      BREVO_API_KEY: '   ',
      SMTP_HOST: 'mailpit',
      SMTP_PORT: 1025,
      SMTP_SECURE: false,
      SMTP_USER: '',
      SMTP_PASS: '',
    });

    expect(transportSpy).toHaveBeenCalledTimes(1);
    expect(transportSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        host: 'mailpit',
        port: 1025,
        secure: false,
      }),
    );

    transportSpy.mockClear();
    const brevoMailer = createDefaultMailer({
      BREVO_API_KEY: 'xkeysib-active-key',
      SMTP_HOST: 'mailpit',
      SMTP_PORT: 1025,
      SMTP_SECURE: false,
    });
    expect(transportSpy).not.toHaveBeenCalled();
    expect(typeof brevoMailer.sendMail).toBe('function');
  });
});
