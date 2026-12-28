import nodemailer from 'nodemailer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadEnv } from '../src/config/env.js';
import {
  createDefaultMailer,
  createWebhookMailer,
} from '../src/services/notification.service.js';

describe('HTTPS Webhook mailer (optional)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads optional webhook env vars and validates EMAIL_WEBHOOK_URL protocol', () => {
    const defaultEnv = loadEnv({ NODE_ENV: 'development' });
    expect(defaultEnv.EMAIL_WEBHOOK_URL).toBe('');
    expect(defaultEnv.EMAIL_WEBHOOK_SECRET).toBe('');
    expect(defaultEnv.EMAIL_WEBHOOK_TIMEOUT_MS).toBe(8000);

    const configuredEnv = loadEnv({
      NODE_ENV: 'development',
      EMAIL_WEBHOOK_URL: '  https://script.google.com/macros/s/test/exec  ',
      EMAIL_WEBHOOK_SECRET: '  my-webhook-secret  ',
      EMAIL_WEBHOOK_TIMEOUT_MS: '',
    });
    expect(configuredEnv.EMAIL_WEBHOOK_URL).toBe('https://script.google.com/macros/s/test/exec');
    expect(configuredEnv.EMAIL_WEBHOOK_SECRET).toBe('my-webhook-secret');
    expect(configuredEnv.EMAIL_WEBHOOK_TIMEOUT_MS).toBe(8000);

    const customTimeoutEnv = loadEnv({
      NODE_ENV: 'development',
      EMAIL_WEBHOOK_URL: 'http://localhost:8080/send',
      EMAIL_WEBHOOK_TIMEOUT_MS: '4500',
    });
    expect(customTimeoutEnv.EMAIL_WEBHOOK_TIMEOUT_MS).toBe(4500);

    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(() =>
        loadEnv({ NODE_ENV: 'development', EMAIL_WEBHOOK_URL: 'ftp://invalid.example/hook' }),
      ).toThrow();
      expect(() =>
        loadEnv({ NODE_ENV: 'development', EMAIL_WEBHOOK_URL: 'not-a-url' }),
      ).toThrow();
    } finally {
      errSpy.mockRestore();
    }
  });

  it('sends POST payload with secret, fromName, to, html, base64 attachment with cid, and returns messageId', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ ok: true, messageId: '<gas-msg-001@cinevn.local>' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const mailer = createWebhookMailer({
      EMAIL_WEBHOOK_URL: 'https://script.google.com/macros/s/demo/exec',
      EMAIL_WEBHOOK_SECRET: 'super-secret-token',
      EMAIL_WEBHOOK_TIMEOUT_MS: 6000,
      SMTP_FROM: 'CineVN <no-reply@cinevn.example>',
    });

    const qrBuffer = Buffer.from('qr-png-bytes');
    const result = await mailer.sendMail({
      to: ['a@example.com', 'b@example.com'],
      subject: 'Vé điện tử DEMO0001',
      html: '<p><img src="cid:ticket-qr" /></p>',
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

    expect(result).toEqual({ messageId: '<gas-msg-001@cinevn.local>' });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe('https://script.google.com/macros/s/demo/exec');
    expect(options.method).toBe('POST');
    expect(options.redirect).toBe('follow');
    expect(options.headers).toEqual({
      'Content-Type': 'application/json',
      Accept: 'application/json',
    });
    expect(options.signal).toBeInstanceOf(AbortSignal);
    expect(JSON.parse(options.body)).toEqual({
      secret: 'super-secret-token',
      fromName: 'CineVN',
      to: 'a@example.com,b@example.com',
      subject: 'Vé điện tử DEMO0001',
      html: '<p><img src="cid:ticket-qr" /></p>',
      text: 'Vé điện tử DEMO0001',
      attachments: [
        {
          filename: 'ticket-qr.png',
          content: qrBuffer.toString('base64'),
          contentType: 'image/png',
          cid: 'ticket-qr',
        },
      ],
    });
  });

  it('throws with responseCode on HTTP non-2xx and { ok: false } without leaking secret or URL', async () => {
    const secret = 'webhook-secret-do-not-leak-123';
    const webhookUrl = 'https://script.google.com/macros/s/private-id-456/exec';
    const mailer = createWebhookMailer({
      EMAIL_WEBHOOK_URL: webhookUrl,
      EMAIL_WEBHOOK_SECRET: secret,
      SMTP_FROM: 'no-reply@cinevn.example',
    });

    const cases = [
      {
        response: new Response(JSON.stringify({ message: `forbidden ${secret} ${webhookUrl}` }), {
          status: 403,
          headers: { 'Content-Type': 'application/json' },
        }),
        expectedStatus: 403,
      },
      {
        response: new Response(JSON.stringify({ ok: false, error: `denied ${secret} ${webhookUrl}` }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
        expectedStatus: 502,
      },
    ];

    for (const testCase of cases) {
      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(testCase.response);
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
      expect(caught.responseCode).toBe(testCase.expectedStatus);
      expect(caught.message).not.toContain(secret);
      expect(caught.message).not.toContain(webhookUrl);
    }
  });

  it('throws ETIMEDOUT without leaking secret or URL when fetch times out', async () => {
    const secret = 'webhook-timeout-secret-789';
    const webhookUrl = 'https://script.google.com/macros/s/timeout-id-999/exec';
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(
      Object.assign(new Error(`timeout ${secret} ${webhookUrl}`), { name: 'TimeoutError' }),
    );

    const mailer = createWebhookMailer({
      EMAIL_WEBHOOK_URL: webhookUrl,
      EMAIL_WEBHOOK_SECRET: secret,
      EMAIL_WEBHOOK_TIMEOUT_MS: 1000,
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
    expect(caught.message).not.toContain(secret);
    expect(caught.message).not.toContain(webhookUrl);
  });

  it('prioritizes EMAIL_WEBHOOK_URL over BREVO_API_KEY over Nodemailer SMTP', async () => {
    const transportSpy = vi.spyOn(nodemailer, 'createTransport').mockReturnValue({
      sendMail: vi.fn(),
    });
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ ok: true, messageId: 'ok-id' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    // 1. EMAIL_WEBHOOK_URL wins over BREVO_API_KEY and SMTP
    const webhookMailer = createDefaultMailer({
      EMAIL_WEBHOOK_URL: 'https://script.google.com/macros/s/priority/exec',
      EMAIL_WEBHOOK_SECRET: 'sec',
      BREVO_API_KEY: 'xkeysib-also-set',
      SMTP_HOST: 'mailpit',
      SMTP_PORT: 1025,
      SMTP_SECURE: false,
      SMTP_FROM: 'CineVN <no-reply@cinevn.example>',
    });
    await webhookMailer.sendMail({ to: 'a@example.com', subject: 'S', html: '<p>H</p>' });
    expect(fetchSpy).toHaveBeenCalledWith(
      'https://script.google.com/macros/s/priority/exec',
      expect.any(Object),
    );
    expect(transportSpy).not.toHaveBeenCalled();

    // 2. BREVO_API_KEY wins over SMTP when EMAIL_WEBHOOK_URL is empty
    fetchSpy.mockClear();
    const brevoMailer = createDefaultMailer({
      EMAIL_WEBHOOK_URL: '   ',
      BREVO_API_KEY: 'xkeysib-active',
      SMTP_HOST: 'mailpit',
      SMTP_PORT: 1025,
      SMTP_SECURE: false,
      SMTP_FROM: 'CineVN <no-reply@cinevn.example>',
    });
    await brevoMailer.sendMail({ to: 'a@example.com', subject: 'S', html: '<p>H</p>' });
    expect(fetchSpy).toHaveBeenCalledWith(
      'https://api.brevo.com/v3/smtp/email',
      expect.any(Object),
    );
    expect(transportSpy).not.toHaveBeenCalled();

    // 3. Falls back to Nodemailer SMTP when both are empty
    createDefaultMailer({
      EMAIL_WEBHOOK_URL: '',
      BREVO_API_KEY: '',
      SMTP_HOST: 'mailpit',
      SMTP_PORT: 1025,
      SMTP_SECURE: false,
      SMTP_USER: '',
      SMTP_PASS: '',
    });
    expect(transportSpy).toHaveBeenCalledTimes(1);
  });
});
