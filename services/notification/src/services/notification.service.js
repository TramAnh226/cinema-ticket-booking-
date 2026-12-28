import { formatDateTimeVN, formatVND } from '@cinema/shared';
import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import QRCode from 'qrcode';
import { z } from 'zod';
import { env } from '../config/env.js';
import { defaultEmailLogModel } from '../models/emailLog.model.js';
import { escapeHtml } from '../utils/emailHelpers.js';

const ticketIssuedDataSchema = z.object({
  fullName: z.string().trim().min(1).max(100),
  bookingCode: z.string().regex(/^[A-Z0-9]{8,16}$/),
  movieTitle: z.string().trim().min(1).max(255),
  cinemaName: z.string().trim().min(1).max(255),
  screenName: z.string().trim().min(1).max(100),
  startsAt: z.iso.datetime({ offset: true }),
  seats: z.array(z.string().trim().min(1).max(16)).min(1).max(8),
  combos: z.array(z.object({ name: z.string().trim().min(1).max(100), quantity: z.number().int().positive() })).default([]),
  totalAmount: z.number().int().positive(),
  qrPayload: z.string().regex(/^[A-Z0-9]{8,16}$/),
}).strict().refine((data) => data.qrPayload === data.bookingCode, {
  message: 'qrPayload phải bằng bookingCode',
  path: ['qrPayload'],
});

const bookingCancelledDataSchema = z.object({
  fullName: z.string().trim().min(1).max(100),
  bookingCode: z.string().regex(/^[A-Z0-9]{8,16}$/),
  movieTitle: z.string().trim().min(1).max(255),
  startsAt: z.iso.datetime({ offset: true }),
  seats: z.array(z.string().trim().min(1).max(16)).min(1).max(8),
  cancelledAt: z.iso.datetime({ offset: true }),
  refundNote: z.string().trim().max(500).optional(),
}).strict();

const resetPasswordDataSchema = z.object({
  fullName: z.string().trim().min(1).max(100),
  resetUrl: z.string().url(),
}).strict();

export const sendNotificationSchema = z.object({
  template: z.enum(['verify-email', 'ticket-issued', 'booking-cancelled', 'reset-password']).default('verify-email'),
  to: z.string().trim().email('Email người nhận không hợp lệ'),
  data: z.record(z.string(), z.unknown()).default({}),
}).strict();

function validateTemplateData(template, data) {
  if (template === 'ticket-issued') return ticketIssuedDataSchema.safeParse(data);
  if (template === 'booking-cancelled') return bookingCancelledDataSchema.safeParse(data);
  if (template === 'reset-password') return resetPasswordDataSchema.safeParse(data);
  return { success: true, data };
}

export function sanitizeHttpUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return '#';
  try {
    const parsed = new URL(rawUrl);
    if (!['http:', 'https:'].includes(parsed.protocol)) return '#';
    return parsed.toString();
  } catch {
    return '#';
  }
}

export function renderEmailTemplate(template, data = {}) {
  if (template === 'verify-email') {
    const safeName = escapeHtml(data.fullName || 'Quý khách');
    const safeUrl = escapeHtml(sanitizeHttpUrl(data.verifyUrl));
    return {
      subject: 'Xác thực tài khoản CineVN',
      text: `Xin chào ${data.fullName || 'Quý khách'}, vui lòng mở liên kết sau để xác thực tài khoản CineVN: ${sanitizeHttpUrl(data.verifyUrl)}`,
      html: `<!doctype html><html lang="vi"><body style="font-family:system-ui,sans-serif;background:#f8fafc;color:#0f172a;padding:24px"><main style="max-width:560px;margin:auto;background:#fff;border-radius:12px;padding:24px;border:1px solid #e2e8f0"><h2 style="color:#e11d48">CineVN — Xác thực tài khoản</h2><p>Xin chào <strong>${safeName}</strong>,</p><p>Vui lòng nhấn vào nút bên dưới để xác thực địa chỉ email:</p><p><a href="${safeUrl}" style="display:inline-block;padding:12px 20px;background:#e11d48;color:#fff;text-decoration:none;border-radius:8px">Xác thực email</a></p></main></body></html>`,
    };
  }

  if (template === 'ticket-issued') {
    const safeName = escapeHtml(data.fullName);
    const safeCode = escapeHtml(data.bookingCode);
    const safeTitle = escapeHtml(data.movieTitle);
    const safeCinema = escapeHtml(data.cinemaName);
    const safeScreen = escapeHtml(data.screenName);
    const safeStartsAt = escapeHtml(formatDateTimeVN(data.startsAt));
    const safeSeats = data.seats.map(escapeHtml).join(', ');
    const safeCombos = data.combos.length
      ? data.combos.map((combo) => `${escapeHtml(combo.name)} × ${combo.quantity}`).join(', ')
      : 'Không có';
    const amount = formatVND(data.totalAmount);
    return {
      subject: `Vé điện tử ${safeCode} — ${safeTitle}`,
      text: `Xin chào ${data.fullName}, vé ${data.bookingCode} cho phim ${data.movieTitle} đã được xác nhận. Suất chiếu ${formatDateTimeVN(data.startsAt)} tại ${data.cinemaName}, ${data.screenName}. Ghế: ${data.seats.join(', ')}. Mã QR chứa mã đặt chỗ ${data.qrPayload}.`,
      html: `<!doctype html><html lang="vi"><body style="font-family:system-ui,sans-serif;background:#f8fafc;color:#0f172a;padding:24px"><main style="max-width:600px;margin:auto;background:#fff;border-radius:12px;padding:24px;border:1px solid #e2e8f0"><h1 style="color:#e11d48">Vé điện tử CineVN</h1><p>Xin chào <strong>${safeName}</strong>, thanh toán thành công.</p><h2>${safeTitle}</h2><p>${safeStartsAt}<br>${safeCinema} · ${safeScreen}</p><p>Mã đặt chỗ: <strong>${safeCode}</strong><br>Ghế: ${safeSeats}<br>Combo: ${safeCombos}<br>Tổng tiền: ${amount}</p><p style="text-align:center"><img src="cid:ticket-qr" width="220" height="220" alt="QR mã đặt chỗ ${safeCode}" /></p><p>QR chứa đúng mã đặt chỗ để nhân viên soát vé.</p></main></body></html>`,
      qrPayload: data.qrPayload,
    };
  }

  if (template === 'booking-cancelled') {
    const safeName = escapeHtml(data.fullName);
    const safeCode = escapeHtml(data.bookingCode);
    const safeTitle = escapeHtml(data.movieTitle);
    const safeStartsAt = escapeHtml(formatDateTimeVN(data.startsAt));
    const safeCancelledAt = escapeHtml(formatDateTimeVN(data.cancelledAt));
    const safeSeats = data.seats.map(escapeHtml).join(', ');
    const safeRefundNote = data.refundNote ? `<p>${escapeHtml(data.refundNote)}</p>` : '';
    return {
      subject: `Xác nhận hủy vé ${safeCode}`,
      text: `Xin chào ${data.fullName}, đơn ${data.bookingCode} đã được hủy. Phim: ${data.movieTitle}; suất chiếu: ${formatDateTimeVN(data.startsAt)}; ghế: ${data.seats.join(', ')}; thời điểm hủy: ${formatDateTimeVN(data.cancelledAt)}.${data.refundNote ? ` ${data.refundNote}` : ''}`,
      html: `<!doctype html><html lang="vi"><body style="font-family:system-ui,sans-serif;background:#f8fafc;color:#0f172a;padding:24px"><main style="max-width:600px;margin:auto;background:#fff;border-radius:12px;padding:24px;border:1px solid #e2e8f0"><h1>Đã hủy vé CineVN</h1><p>Xin chào ${safeName}, đơn <strong>${safeCode}</strong> đã được hủy.</p><p>${safeTitle}<br>${safeStartsAt}<br>Ghế: ${safeSeats}</p><p>Thời điểm hủy: ${safeCancelledAt}</p>${safeRefundNote}</main></body></html>`,
    };
  }

  if (template === 'reset-password') {
    const safeName = escapeHtml(data.fullName);
    const safeUrl = escapeHtml(sanitizeHttpUrl(data.resetUrl));
    return {
      subject: 'Đặt lại mật khẩu CineVN',
      text: `Xin chào ${data.fullName}, mở liên kết sau để đặt lại mật khẩu: ${sanitizeHttpUrl(data.resetUrl)}`,
      html: `<!doctype html><html lang="vi"><body style="font-family:system-ui,sans-serif;background:#f8fafc;color:#0f172a;padding:24px"><main style="max-width:560px;margin:auto;background:#fff;border-radius:12px;padding:24px;border:1px solid #e2e8f0"><h1 style="color:#e11d48">Đặt lại mật khẩu CineVN</h1><p>Xin chào <strong>${safeName}</strong>,</p><p>Nhấn liên kết sau để đặt lại mật khẩu. Liên kết chỉ sử dụng được trong thời gian giới hạn.</p><p><a href="${safeUrl}" style="display:inline-block;padding:12px 20px;background:#e11d48;color:#fff;text-decoration:none;border-radius:8px">Đặt lại mật khẩu</a></p></main></body></html>`,
    };
  }

  const err = new Error('Template email không được hỗ trợ');
  err.status = 422;
  err.code = 'UNSUPPORTED_TEMPLATE';
  throw err;
}

const DEFAULT_SMTP_CONNECTION_TIMEOUT_MS = 10_000;
const DEFAULT_SMTP_GREETING_TIMEOUT_MS = 10_000;
const DEFAULT_SMTP_SOCKET_TIMEOUT_MS = 15_000;
const DEFAULT_BREVO_API_URL = 'https://api.brevo.com/v3/smtp/email';
const DEFAULT_BREVO_API_TIMEOUT_MS = 8_000;
const DEFAULT_EMAIL_WEBHOOK_TIMEOUT_MS = 8_000;

function parsePositiveTimeoutMs(value, fallback) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export function parseSenderAddress(rawFrom) {
  const value = String(rawFrom ?? '').trim();
  const angleMatch = value.match(/^(.*?)<([^<>]+)>$/);
  if (angleMatch) {
    const email = angleMatch[2].trim();
    const name = angleMatch[1].trim().replace(/^"(.*)"$/, '$1').trim();
    if (!email) {
      const err = new Error('SMTP_FROM thiếu địa chỉ email hợp lệ');
      err.code = 'EENVELOPE';
      throw err;
    }
    return name ? { name, email } : { email };
  }
  if (!value || !value.includes('@')) {
    const err = new Error('SMTP_FROM không đúng định dạng email');
    err.code = 'EENVELOPE';
    throw err;
  }
  return { email: value };
}

function mapBrevoAttachments(attachments = []) {
  return attachments.map((att) => {
    const content = Buffer.isBuffer(att.content)
      ? att.content.toString('base64')
      : String(att.content ?? '');
    return {
      name: att.filename || att.name || 'attachment',
      content,
    };
  });
}

export function createBrevoMailer(config = env, { fetchImpl = null } = {}) {
  const apiKey = String(config.BREVO_API_KEY ?? '').trim();
  const timeoutMs = parsePositiveTimeoutMs(
    config.BREVO_API_TIMEOUT_MS ?? process.env.BREVO_API_TIMEOUT_MS,
    DEFAULT_BREVO_API_TIMEOUT_MS,
  );

  return {
    async sendMail(mail) {
      const sender = parseSenderAddress(mail.from ?? config.SMTP_FROM);
      const recipients = (Array.isArray(mail.to) ? mail.to : [mail.to])
        .map((item) => String(item ?? '').trim())
        .filter(Boolean)
        .map((email) => ({ email }));

      const payload = {
        sender,
        to: recipients,
        subject: mail.subject,
        htmlContent: mail.html,
      };
      if (mail.text) {
        payload.textContent = mail.text;
      }
      if (Array.isArray(mail.attachments) && mail.attachments.length > 0) {
        payload.attachment = mapBrevoAttachments(mail.attachments);
      }

      let response;
      try {
        response = await (fetchImpl ?? globalThis.fetch)(DEFAULT_BREVO_API_URL, {
          method: 'POST',
          headers: {
            'api-key': apiKey,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (err) {
        const isTimeout = err?.name === 'TimeoutError' || err?.name === 'AbortError';
        const wrapped = new Error(
          isTimeout
            ? 'Yêu cầu gửi email qua Brevo HTTP API quá thời gian chờ'
            : 'Không thể kết nối Brevo HTTP API',
        );
        wrapped.name = err?.name || 'Error';
        wrapped.code = isTimeout ? 'ETIMEDOUT' : 'ECONNECTION';
        throw wrapped;
      }

      if (!response.ok) {
        const err = new Error(`Brevo HTTP API từ chối yêu cầu (HTTP ${response.status})`);
        err.responseCode = response.status;
        throw err;
      }

      const body = await response.json().catch(() => null);
      return {
        messageId: body?.messageId ?? mail.messageId ?? null,
      };
    },
  };
}

export function buildTransportOptions(config = env) {
  const options = {
    host: config.SMTP_HOST,
    port: config.SMTP_PORT,
    secure: config.SMTP_SECURE,
  };
  if (config.SMTP_USER && config.SMTP_PASS) {
    options.auth = {
      user: config.SMTP_USER,
      pass: config.SMTP_PASS,
    };
  }
  return options;
}

function mapWebhookAttachments(attachments = []) {
  return attachments.map((att) => {
    const content = Buffer.isBuffer(att.content)
      ? att.content.toString('base64')
      : String(att.content ?? '');
    return {
      filename: att.filename || att.name || 'attachment',
      content,
      ...(att.contentType ? { contentType: att.contentType } : {}),
      ...(att.cid ? { cid: att.cid } : {}),
    };
  });
}

export function createWebhookMailer(config = env, { fetchImpl = null } = {}) {
  const webhookUrl = String(config.EMAIL_WEBHOOK_URL ?? '').trim();
  const webhookSecret = String(config.EMAIL_WEBHOOK_SECRET ?? '').trim();
  const timeoutMs = parsePositiveTimeoutMs(
    config.EMAIL_WEBHOOK_TIMEOUT_MS ?? process.env.EMAIL_WEBHOOK_TIMEOUT_MS,
    DEFAULT_EMAIL_WEBHOOK_TIMEOUT_MS,
  );

  return {
    async sendMail(mail) {
      const sender = parseSenderAddress(mail.from ?? config.SMTP_FROM);
      const to = Array.isArray(mail.to)
        ? mail.to.map((item) => String(item ?? '').trim()).filter(Boolean).join(',')
        : String(mail.to ?? '').trim();

      const payload = {
        secret: webhookSecret,
        fromName: sender.name || 'CineVN',
        to,
        subject: mail.subject,
        html: mail.html,
      };
      if (mail.text) {
        payload.text = mail.text;
      }
      if (Array.isArray(mail.attachments) && mail.attachments.length > 0) {
        payload.attachments = mapWebhookAttachments(mail.attachments);
      }

      let response;
      try {
        response = await (fetchImpl ?? globalThis.fetch)(webhookUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify(payload),
          redirect: 'follow',
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (err) {
        const isTimeout = err?.name === 'TimeoutError' || err?.name === 'AbortError';
        const wrapped = new Error(
          isTimeout
            ? 'Yêu cầu gửi email qua HTTPS Webhook quá thời gian chờ'
            : 'Không thể kết nối HTTPS Webhook gửi email',
        );
        wrapped.name = err?.name || 'Error';
        wrapped.code = isTimeout ? 'ETIMEDOUT' : 'ECONNECTION';
        throw wrapped;
      }

      const body = await response.json().catch(() => null);
      if (!response.ok || body?.ok === false) {
        const err = new Error(
          response.ok
            ? 'HTTPS Webhook từ chối yêu cầu gửi email'
            : `HTTPS Webhook từ chối yêu cầu (HTTP ${response.status})`,
        );
        err.responseCode = response.ok ? 502 : response.status;
        throw err;
      }

      return {
        messageId: body?.messageId ?? mail.messageId ?? null,
      };
    },
  };
}

export function createDefaultMailer(config = env) {
  if (String(config.EMAIL_WEBHOOK_URL ?? '').trim()) {
    return createWebhookMailer(config);
  }
  if (String(config.BREVO_API_KEY ?? '').trim()) {
    return createBrevoMailer(config);
  }
  return nodemailer.createTransport({
    ...buildTransportOptions(config),
    connectionTimeout: parsePositiveTimeoutMs(
      config.SMTP_CONNECTION_TIMEOUT_MS ?? process.env.SMTP_CONNECTION_TIMEOUT_MS,
      DEFAULT_SMTP_CONNECTION_TIMEOUT_MS,
    ),
    greetingTimeout: parsePositiveTimeoutMs(
      config.SMTP_GREETING_TIMEOUT_MS ?? process.env.SMTP_GREETING_TIMEOUT_MS,
      DEFAULT_SMTP_GREETING_TIMEOUT_MS,
    ),
    socketTimeout: parsePositiveTimeoutMs(
      config.SMTP_SOCKET_TIMEOUT_MS ?? process.env.SMTP_SOCKET_TIMEOUT_MS,
      DEFAULT_SMTP_SOCKET_TIMEOUT_MS,
    ),
  });
}

function hashPayload(value) {
  return crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function makeError(status, code, message) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

export function createNotificationService({
  emailLogModel = defaultEmailLogModel,
  mailer = createDefaultMailer(),
  logger,
  qrCode = QRCode,
} = {}) {
  async function findIdempotentLog(idempotencyKey, payloadHash) {
    if (!idempotencyKey || !emailLogModel.findByIdempotencyKey) return null;
    const existing = await emailLogModel.findByIdempotencyKey(idempotencyKey);
    if (!existing) return null;
    if (existing.payload_hash !== payloadHash) {
      throw makeError(422, 'IDEMPOTENCY_KEY_REUSED', 'Idempotency-Key đã được dùng với payload khác');
    }
    if (existing.status === 'sent') return { replay: true, row: existing };
    if (existing.status === 'uncertain') {
      throw makeError(409, 'EMAIL_DELIVERY_UNCERTAIN', 'Cần đối chiếu SMTP trước khi gửi lại email');
    }
    const claimed = await emailLogModel.claimRetryableLog(existing.id, payloadHash);
    if (!claimed) throw makeError(409, 'REQUEST_IN_PROGRESS', 'Yêu cầu gửi email đang được xử lý');
    return { replay: false, row: claimed };
  }

  return {
    async sendEmail(input, { requestId, idempotencyKey } = {}) {
      const parsed = sendNotificationSchema.safeParse(input);
      if (!parsed.success) {
        const err = makeError(422, 'VALIDATION_ERROR', 'Dữ liệu gửi thông báo không hợp lệ');
        err.details = { fieldErrors: parsed.error.flatten().fieldErrors };
        throw err;
      }
      if (idempotencyKey && !z.uuid().safeParse(idempotencyKey).success) {
        throw makeError(422, 'VALIDATION_ERROR', 'Idempotency-Key phải là UUID hợp lệ');
      }

      const { template, to, data } = parsed.data;
      if (['ticket-issued', 'booking-cancelled'].includes(template) && !idempotencyKey) {
        throw makeError(422, 'VALIDATION_ERROR', 'Idempotency-Key là bắt buộc cho template vé');
      }
      const templateData = validateTemplateData(template, data);
      if (!templateData.success) {
        const err = makeError(422, 'VALIDATION_ERROR', 'Dữ liệu template email không hợp lệ');
        err.details = { fieldErrors: templateData.error.flatten().fieldErrors };
        throw err;
      }

      const normalizedData = templateData.data;
      const payloadHash = hashPayload({ template, to, data: normalizedData });
      const rendered = renderEmailTemplate(template, normalizedData);
      const attachments = template === 'ticket-issued'
        ? [{
            filename: 'ticket-qr.png',
            content: await qrCode.toBuffer(rendered.qrPayload, {
              type: 'png',
              errorCorrectionLevel: 'M',
              margin: 1,
              width: 240,
            }),
            contentType: 'image/png',
            contentDisposition: 'inline',
            cid: 'ticket-qr',
          }]
        : [];
      let logRow;

      if (idempotencyKey) {
        const existing = await findIdempotentLog(idempotencyKey, payloadHash);
        if (existing?.replay) {
          return { accepted: true, emailLogId: existing.row.id, template, to };
        }
        if (existing) logRow = existing.row;
      }

      if (!logRow) {
        try {
          logRow = await emailLogModel.createLog({
            recipient: to,
            templateType: template,
            status: 'pending',
            requestId: requestId ?? null,
            idempotencyKey: idempotencyKey ?? null,
            payloadHash: idempotencyKey ? payloadHash : null,
          });
        } catch (cause) {
          if (idempotencyKey && cause.code === '23505') {
            const existing = await findIdempotentLog(idempotencyKey, payloadHash);
            if (existing?.replay) {
              return { accepted: true, emailLogId: existing.row.id, template, to };
            }
            if (existing) logRow = existing.row;
            else throw makeError(409, 'REQUEST_IN_PROGRESS', 'Yêu cầu gửi email đang được xử lý');
          } else {
            throw cause;
          }
        }
      }

      const delivery = await emailLogModel.beginDelivery(logRow.id, logRow.lock_token);
      if (!delivery) throw makeError(409, 'REQUEST_IN_PROGRESS', 'Yêu cầu gửi email đang được xử lý');
      let smtpAccepted = false;
      try {
        await mailer.sendMail({
          messageId: `<cinema-${logRow.id}@notifications.local>`,
          from: env.SMTP_FROM,
          to,
          subject: rendered.subject,
          text: rendered.text,
          html: rendered.html,
          ...(attachments.length ? { attachments } : {}),
        });
        smtpAccepted = true;
        const saved = await emailLogModel.updateLog(logRow.id,
          { status: 'sent', errorMessage: null, sentAt: new Date() }, logRow.lock_token);
        if (!saved) throw new Error('Delivery ownership changed');
        return { accepted: true, emailLogId: logRow.id, template, to };
      } catch (err) {
        const definitelyRejected = !smtpAccepted && (
          ['EDNS', 'EAUTH', 'EENVELOPE'].includes(err?.code) ||
          (err?.code === 'ECONNECTION' && err?.command === 'CONN') ||
          (err?.responseCode >= 400 && err?.responseCode < 600)
        );
        const code = definitelyRejected ? 'EMAIL_SEND_FAILED' : 'EMAIL_DELIVERY_UNCERTAIN';
        logger?.error?.({ requestId, emailLogId: logRow.id, code }, 'Gửi email thất bại');
        try {
          await emailLogModel.updateLog(logRow.id, {
            status: definitelyRejected ? 'failed' : 'uncertain', errorMessage: code, sentAt: null,
          }, logRow.lock_token);
        } catch {
          // Keep sending state; expiry turns it into uncertain, never a blind retry.
        }
        throw makeError(502, code, 'Không thể xác nhận gửi email qua máy chủ SMTP');
      }
    },
  };
}
