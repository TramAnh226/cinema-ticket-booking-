import crypto from 'node:crypto';
import { z } from 'zod';
import { env } from '../config/env.js';
import { defaultPaymentModel } from '../models/payment.model.js';
import { signWebhookPayload } from '../utils/hmac.js';

const DEFAULT_SESSION_TTL_MS = 10 * 60 * 1000;
const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;
const WEBHOOK_RETRY_DELAYS_MS = [1000, 5000, 30_000, 120_000, 600_000];
export const WEBHOOK_RETRY_INTERVAL_MS = 5000;
const WEBHOOK_MAX_ATTEMPTS = WEBHOOK_RETRY_DELAYS_MS.length + 1;

export const createSessionSchema = z.object({
  bookingRef: z.string().uuid('bookingRef phải là UUID hợp lệ'),
  bookingCode: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{8,16}$/, 'bookingCode không hợp lệ'),
  amount: z.coerce.number().int().positive(),
  currency: z.literal('VND'),
  description: z.string().trim().max(255).optional(),
  expiresAt: z.string().datetime().optional(),
  returnUrl: z.string().url(),
}).strict();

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
  const fallbackUrl = `${fallbackBase}/lookup?bookingCode=${encodeURIComponent(tx.booking_code ?? '')}`;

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
    paymentUrl: `${basePaymentUrl}/pay/${tx.session_id}`,
    expiresAt:
      tx.expires_at instanceof Date ? tx.expires_at.toISOString() : String(tx.expires_at),
  };
}

export function createPaymentService({
  paymentModel = defaultPaymentModel,
  fetchImpl = fetch,
  logger,
  retryDelaysMs = WEBHOOK_RETRY_DELAYS_MS,
  now = () => Date.now(),
} = {}) {
  async function deliverWebhook(delivery) {
    const rawBody = JSON.stringify(delivery.payload);
    const timestamp = String(now());
    const signature = signWebhookPayload({
      eventId: delivery.event_id,
      timestamp,
      payload: rawBody,
      secret: env.PAYMENT_WEBHOOK_SECRET,
    });

    await paymentModel.updateWebhookDelivery(delivery.id, { signature });

    let response;
    let lastError = null;
    try {
      response = await fetchImpl(delivery.target_url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Event-Id': delivery.event_id,
          'X-Timestamp': timestamp,
          'X-Signature': signature,
          ...(delivery.request_id ? { 'x-request-id': delivery.request_id } : {}),
        },
        body: rawBody,
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) {
        lastError = `HTTP ${response.status}`;
      }
    } catch (err) {
      lastError = err?.message ?? 'Network error';
    }

    const delivered = response?.ok === true;
    const attempts = delivery.attempts;
    const retryDelay =
      retryDelaysMs[attempts - 1] ?? retryDelaysMs[retryDelaysMs.length - 1] ?? 1000;
    const retryableFailure =
      !response || response.status === 429 || response.status >= 500;
    const shouldRetry =
      !delivered && retryableFailure && attempts < WEBHOOK_MAX_ATTEMPTS;
    if (!delivered) {
      logger?.error?.(
        { requestId: delivery.request_id, err: lastError, attempt: attempts },
        'Gửi webhook thanh toán thất bại',
      );
    }

    await paymentModel.updateWebhookDelivery(delivery.id, {
      deliveryStatus: delivered ? 'delivered' : shouldRetry ? 'pending' : 'failed',
      httpStatus: response?.status ?? null,
      attempts,
      lastError: delivered ? null : lastError,
      deliveredAt: delivered ? new Date(now()) : null,
      nextAttemptAt:
        shouldRetry && retryDelay !== undefined ? new Date(now() + retryDelay) : null,
    });
    return delivered;
  }

  async function sendOutcomeWebhook(tx, outcome, requestId) {
    const eventId = crypto.randomUUID();
    const eventType = OUTCOME_EVENT_MAP[outcome];
    const payload = {
      eventId,
      type: eventType,
      sessionId: tx.session_id,
      bookingRef: tx.booking_ref,
      amount: tx.amount,
      currency: tx.currency,
      status: outcome,
      occurredAt: new Date(now()).toISOString(),
    };
    const timestamp = String(now());
    const signature = signWebhookPayload({
      eventId,
      timestamp,
      payload: JSON.stringify(payload),
      secret: env.PAYMENT_WEBHOOK_SECRET,
    });
    const targetUrl = `${env.CORE_API_INTERNAL_URL.replace(/\/$/, '')}/api/v1/webhooks/payment`;
    const delivery = await paymentModel.createWebhookDelivery({
      transactionId: tx.id,
      eventId,
      eventType,
      targetUrl,
      requestId: requestId ?? null,
      payload,
      signature,
      deliveryStatus: 'sending',
      attempts: 1,
      nextAttemptAt: null,
    });
    return deliverWebhook(delivery);
  }

  async function transitionOutcome(sessionId, tx, outcome, requestId) {
    const updatedTx = await paymentModel.updateTransactionStatus(sessionId, {
      status: outcome,
      paidAt: outcome === 'paid' ? new Date(now()) : null,
    });
    if (!updatedTx) {
      return { tx: (await paymentModel.findBySessionId(sessionId)) ?? tx, webhookSent: false };
    }
    const webhookSent = await sendOutcomeWebhook(updatedTx, outcome, requestId);
    return { tx: updatedTx, webhookSent };
  }

  function hashIdempotencyPayload(data) {
    return crypto.createHash('sha256').update(JSON.stringify({
      bookingRef: data.bookingRef,
      bookingCode: data.bookingCode,
      amount: data.amount,
      currency: data.currency,
      description: data.description ?? null,
      expiresAt: data.expiresAt ?? null,
      returnUrl: data.returnUrl,
    })).digest('hex');
  }

  function replayOrReject(existing, payloadHash) {
    if (existing.payload_hash !== payloadHash) {
      const err = new Error('Idempotency-Key đã được dùng với payload khác');
      err.status = 422;
      err.code = 'IDEMPOTENCY_KEY_REUSED';
      throw err;
    }
    if (existing.status !== 'completed' || !existing.response_body || !existing.response_status) {
      const err = new Error('Yêu cầu cùng Idempotency-Key đang được xử lý');
      err.status = 409;
      err.code = 'REQUEST_IN_PROGRESS';
      throw err;
    }
    return { statusCode: existing.response_status, session: existing.response_body };
  }

  return {
    async createSession(input, { headerIdempotencyKey } = {}) {
      const parsed = createSessionSchema.safeParse(input);
      if (!parsed.success) {
        const err = new Error('Dữ liệu tạo phiên thanh toán không hợp lệ');
        err.status = 422;
        err.code = 'VALIDATION_ERROR';
        err.details = { fieldErrors: parsed.error.flatten().fieldErrors };
        throw err;
      }

      const data = parsed.data;
      if (!isAllowedReturnUrl(data.returnUrl)) {
        const err = new Error('returnUrl không thuộc origin được phép');
        err.status = 422;
        err.code = 'INVALID_RETURN_URL';
        throw err;
      }

      if (!headerIdempotencyKey || !z.uuid().safeParse(headerIdempotencyKey).success) {
        const err = new Error('Idempotency-Key phải là UUID hợp lệ');
        err.status = 422;
        err.code = 'VALIDATION_ERROR';
        err.details = {
          fieldErrors: { 'Idempotency-Key': ['Idempotency-Key phải là UUID hợp lệ'] },
        };
        throw err;
      }

      const idempotencyKey = headerIdempotencyKey;
      const payloadHash = hashIdempotencyPayload(data);
      let claim;
      try {
        claim = await paymentModel.claimIdempotencyKey({
          idempotencyKey,
          payloadHash,
          expiresAt: new Date(now() + IDEMPOTENCY_TTL_MS),
        });
      } catch (cause) {
        if (cause.code !== '23505' && !cause.constraint?.includes('payment_idempotency_keys')) {
          throw cause;
        }
        const existing = await paymentModel.findByIdempotencyKey(idempotencyKey);
        if (existing) return replayOrReject(existing, payloadHash);
        const err = new Error('Yêu cầu cùng Idempotency-Key đang được xử lý');
        err.status = 409;
        err.code = 'REQUEST_IN_PROGRESS';
        throw err;
      }
      if (!claim.claimed) return replayOrReject(claim.existing, payloadHash);

      const sessionId = crypto.randomUUID();
      const expiresAt = data.expiresAt
        ? new Date(data.expiresAt)
        : new Date(now() + DEFAULT_SESSION_TTL_MS);

      let tx;
      try {
        tx = await paymentModel.createTransaction({
          sessionId,
          bookingRef: data.bookingRef,
          bookingCode: data.bookingCode,
          amount: data.amount,
          currency: data.currency,
          description: data.description ?? null,
          status: 'pending',
          idempotencyKey,
          returnUrl: data.returnUrl ?? null,
          expiresAt,
        });
      } catch (cause) {
        await paymentModel.releaseIdempotencyKey(idempotencyKey);
        throw cause;
      }

      const session = formatSessionResponse(tx);
      await paymentModel.completeIdempotencyKey(idempotencyKey, {
        responseStatus: 201,
        responseBody: session,
      });
      return { statusCode: 201, session };
    },

    async getSessionForDisplay(sessionId, { requestId } = {}) {
      const tx = await paymentModel.findBySessionId(sessionId);
      if (!tx) return null;

      if (tx.status === 'pending' && new Date(tx.expires_at).getTime() <= Date.now()) {
        const { tx: updated } = await transitionOutcome(sessionId, tx, 'expired', requestId);
        return updated;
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
      const { tx: updatedTx, webhookSent } = await transitionOutcome(
        sessionId,
        tx,
        effectiveOutcome,
        requestId,
      );
      return { tx: updatedTx, safeReturnUrl, webhookSent };
    },

    async retryPendingWebhooks() {
      const deliveries = await paymentModel.claimDueWebhookDeliveries({
        maxAttempts: WEBHOOK_MAX_ATTEMPTS,
      });
      let delivered = 0;
      for (const delivery of deliveries) {
        if (await deliverWebhook(delivery)) delivered += 1;
      }
      return { attempted: deliveries.length, delivered };
    },
  };
}
