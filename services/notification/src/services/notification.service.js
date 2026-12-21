import nodemailer from 'nodemailer';
import { z } from 'zod';
import { env } from '../config/env.js';
import { defaultEmailLogModel } from '../models/emailLog.model.js';
import { escapeHtml } from '../utils/emailHelpers.js';

export const sendNotificationSchema = z.object({
  template: z.enum(['verify-email']).default('verify-email'),
  to: z.string().trim().email('Email người nhận không hợp lệ'),
  data: z.record(z.string(), z.unknown()).default({}),
});

export function sanitizeHttpUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return '#';
  try {
    const parsed = new URL(rawUrl);
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      return '#';
    }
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
      html: `<!doctype html>
<html lang="vi">
<body style="font-family: system-ui, sans-serif; background: #f8fafc; color: #0f172a; padding: 24px;">
  <div style="max-width: 560px; margin: 0 auto; background: #ffffff; border-radius: 12px; padding: 24px; border: 1px solid #e2e8f0;">
    <h2 style="margin-top: 0; color: #e11d48;">CineVN — Xác thực tài khoản</h2>
    <p>Xin chào <strong>${safeName}</strong>,</p>
    <p>Cảm ơn bạn đã đăng ký tài khoản tại CineVN. Vui lòng nhấn vào nút bên dưới để xác thực địa chỉ email của bạn:</p>
    <p style="margin: 24px 0;">
      <a href="${safeUrl}" style="display: inline-block; padding: 12px 20px; background: #e11d48; color: #ffffff; text-decoration: none; border-radius: 8px; font-weight: 600;">
        Xác thực email
      </a>
    </p>
    <p style="font-size: 13px; color: #64748b;">Nếu bạn không thực hiện yêu cầu này, vui lòng bỏ qua email này.</p>
  </div>
</body>
</html>`,
    };
  }

  const err = new Error('Template email không được hỗ trợ');
  err.status = 422;
  err.code = 'UNSUPPORTED_TEMPLATE';
  throw err;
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

export function createDefaultMailer(config = env) {
  return nodemailer.createTransport(buildTransportOptions(config));
}

export function createNotificationService({
  emailLogModel = defaultEmailLogModel,
  mailer = createDefaultMailer(),
  logger,
} = {}) {
  return {
    async sendEmail(input, { requestId } = {}) {
      const parsed = sendNotificationSchema.safeParse(input);
      if (!parsed.success) {
        const err = new Error('Dữ liệu gửi thông báo không hợp lệ');
        err.status = 422;
        err.code = 'VALIDATION_ERROR';
        err.details = parsed.error.flatten().fieldErrors;
        throw err;
      }

      const { template, to, data } = parsed.data;
      const rendered = renderEmailTemplate(template, data);

      const logRow = await emailLogModel.createLog({
        recipient: to,
        templateType: template,
        status: 'pending',
        requestId: requestId ?? null,
      });

      try {
        await mailer.sendMail({
          from: env.SMTP_FROM,
          to,
          subject: rendered.subject,
          text: rendered.text,
          html: rendered.html,
        });

        await emailLogModel.updateLog(logRow.id, {
          status: 'sent',
          errorMessage: null,
          sentAt: new Date(),
        });

        return { accepted: true, emailLogId: logRow.id, template, to };
      } catch (err) {
        logger?.error?.({ requestId, err: err?.message }, 'Gửi email thất bại');
        await emailLogModel.updateLog(logRow.id, {
          status: 'failed',
          errorMessage: err?.message ?? 'SMTP error',
          sentAt: null,
        });

        const serviceErr = new Error('Không thể gửi email qua máy chủ SMTP');
        serviceErr.status = 502;
        serviceErr.code = 'EMAIL_SEND_FAILED';
        throw serviceErr;
      }
    },
  };
}
