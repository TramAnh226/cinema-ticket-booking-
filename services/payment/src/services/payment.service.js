import crypto from 'node:crypto';
import { z } from 'zod';
import { env } from '../config/env.js';
import { defaultPaymentModel } from '../models/payment.model.js';
import { signWebhookPayload } from '../utils/hmac.js';

const DEFAULT_SESSION_TTL_MS = 10 * 60 * 1000;

export const createSessionSchema = z.object({
  bookingRef: z.string().trim().min(1, 'bookingRef là bắt buộc').max(64),
  amount: z.coerce.number().int().min(0).default(0),
  currency: z.string().trim().min(3).max(10).default('VND'),
  description: z.string().trim().max(255).optional(),
  expiresAt: z.string().datetime().optional(),
  returnUrl: z.string().url().optional(),
  idempotencyKey: z.string().trim().min(1).max(128).optional(),
});

export const simulateOutcomeSchema = z.object({
  outcome: z.enum(['paid', 'failed', 'expired']),
});

const OUTCOME_EVENT_MAP = {
  paid: 'payment.succeeded',
  failed: 'payment.failed',
  expired: 'payment.expired',
};

export function getAllowedClientOrigins(clientOrigin = env.CLIENT_ORIGIN) {
  return clientOrigin
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)
    .map((origin) => {
      try {
        return new URL(origin).origin;
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

export function isAllowedReturnUrl(returnUrl, clientOrigin = env.CLIENT_ORIGIN) {
  if (!returnUrl) return true;
  try {
    const parsed = new URL(returnUrl);
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      return false;
    }
    const allowedOrigins = getAllowedClientOrigins(clientOrigin);
    return allowedOrigins.includes(parsed.origin);
  } catch {
    return false;
  }
}

export function buildSafeReturnUrl(tx, clientOrigin = env.CLIENT_ORIGIN) {
  const fallbackBase = getAllowedClientOrigins(clientOrigin)[0] ?? 'http://localhost:5173';
  const fallbackUrl = `${fallbackBase}/lookup?bookingCode=${encodeURIComponent(tx.booking_ref)}`;

  if (!tx.return_url || !isAllowedReturnUrl(tx.return_url, clientOrigin)) {
    return fallbackUrl;
  }
  return tx.return_url;
}

export function formatSessionResponse(tx) {
  const basePaymentUrl = env.PUBLIC_PAYMENT_URL.replace(/\/$/, '');
  return {
    sessionId: tx.session_id,
    bookingRef: tx.booking_ref,
    amount: tx.amount,
    currency: tx.currency,
    status: tx.status,
    paymentUrl: `${basePaymentUrl}/pay/${tx.session_id}`,
    expiresAt:
      tx.expires_at instanceof Date ? tx.expires_at.toISOString() : String(tx.expires_at),
  };
}

export function createPaymentService({
  paymentModel = defaultPaymentModel,
  fetchImpl = fetch,
  logger,
} = {}) {
  return {
    async createSession(input, { headerIdempotencyKey } = {}) {
      const parsed = createSessionSchema.safeParse(input);
      if (!parsed.success) {
        const err = new Error('Dữ liệu tạo phiên thanh toán không hợp lệ');
        err.status = 400;
        err.code = 'VALIDATION_ERROR';
        err.details = parsed.error.flatten().fieldErrors;
        throw err;
      }

      const data = parsed.data;
      if (data.returnUrl && !isAllowedReturnUrl(data.returnUrl)) {
        const err = new Error('returnUrl không thuộc origin được phép');
        err.status = 400;
        err.code = 'INVALID_RETURN_URL';
        throw err;
      }

      const idempotencyKey = data.idempotencyKey || headerIdempotencyKey || null;
      if (idempotencyKey) {
        const existing = await paymentModel.findByIdempotencyKey(idempotencyKey);
        if (existing) {
          return { created: false, session: formatSessionResponse(existing) };
        }
      }

      const sessionId = crypto.randomUUID();
      const expiresAt = data.expiresAt
        ? new Date(data.expiresAt)
        : new Date(Date.now() + DEFAULT_SESSION_TTL_MS);

      const tx = await paymentModel.createTransaction({
        sessionId,
        bookingRef: data.bookingRef,
        amount: data.amount,
        currency: data.currency,
        description: data.description ?? null,
        status: 'pending',
        idempotencyKey,
        returnUrl: data.returnUrl ?? null,
        expiresAt,
      });

      return { created: true, session: formatSessionResponse(tx) };
    },

    async getSessionForDisplay(sessionId) {
      const tx = await paymentModel.findBySessionId(sessionId);
      if (!tx) return null;

      if (tx.status === 'pending' && new Date(tx.expires_at).getTime() <= Date.now()) {
        const updated = await paymentModel.updateTransactionStatus(sessionId, {
          status: 'expired',
          paidAt: null,
        });
        return updated ?? tx;
      }
      return tx;
    },

    async simulateOutcome(sessionId, rawOutcome, { requestId } = {}) {
      const parsed = simulateOutcomeSchema.safeParse({ outcome: rawOutcome });
      if (!parsed.success) {
        const err = new Error('Kết quả mô phỏng không hợp lệ');
        err.status = 400;
        err.code = 'INVALID_OUTCOME';
        throw err;
      }

      const tx = await paymentModel.findBySessionId(sessionId);
      if (!tx) {
        const err = new Error('Không tìm thấy phiên thanh toán');
        err.status = 404;
        err.code = 'SESSION_NOT_FOUND';
        throw err;
      }

      const safeReturnUrl = buildSafeReturnUrl(tx);
      if (tx.status !== 'pending') {
        return { tx, safeReturnUrl, webhookSent: false };
      }

      const effectiveOutcome =
        new Date(tx.expires_at).getTime() <= Date.now() ? 'expired' : parsed.data.outcome;
      const paidAt = effectiveOutcome === 'paid' ? new Date() : null;

      const updatedTx = await paymentModel.updateTransactionStatus(sessionId, {
        status: effectiveOutcome,
        paidAt,
      });
      if (!updatedTx) {
        return { tx, safeReturnUrl, webhookSent: false };
      }

      const eventId = crypto.randomUUID();
      const eventType = OUTCOME_EVENT_MAP[effectiveOutcome];
      const payload = {
        eventId,
        eventType,
        sessionId: updatedTx.session_id,
        bookingRef: updatedTx.booking_ref,
        amount: updatedTx.amount,
        currency: updatedTx.currency,
        status: effectiveOutcome,
        occurredAt: new Date().toISOString(),
      };

      const rawBody = JSON.stringify(payload);
      const timestamp = String(Date.now());
      const signature = signWebhookPayload({
        eventId,
        timestamp,
        payload: rawBody,
        secret: env.PAYMENT_WEBHOOK_SECRET,
      });

      const targetUrl = `${env.CORE_API_INTERNAL_URL.replace(/\/$/, '')}/api/v1/webhooks/payment`;
      const delivery = await paymentModel.createWebhookDelivery({
        transactionId: updatedTx.id,
        eventId,
        eventType,
        targetUrl,
        requestId: requestId ?? null,
        payload,
        signature,
        deliveryStatus: 'pending',
        attempts: 0,
      });

      let webhookSent = false;
      try {
        const response = await fetchImpl(targetUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-webhook-event-id': eventId,
            'x-webhook-timestamp': timestamp,
            'x-webhook-signature': signature,
            ...(requestId ? { 'x-request-id': requestId } : {}),
          },
          body: rawBody,
          signal: AbortSignal.timeout(5000),
        });

        webhookSent = response.ok;
        await paymentModel.updateWebhookDelivery(delivery.id, {
          deliveryStatus: response.ok ? 'delivered' : 'failed',
          httpStatus: response.status,
          attempts: 1,
          lastError: response.ok ? null : `HTTP ${response.status}`,
          deliveredAt: response.ok ? new Date() : null,
        });
      } catch (err) {
        logger?.error?.({ requestId, err: err?.message }, 'Gửi webhook thanh toán thất bại');
        await paymentModel.updateWebhookDelivery(delivery.id, {
          deliveryStatus: 'failed',
          httpStatus: null,
          attempts: 1,
          lastError: err?.message ?? 'Network error',
          deliveredAt: null,
        });
      }

      return { tx: updatedTx, safeReturnUrl, webhookSent };
    },
  };
}
