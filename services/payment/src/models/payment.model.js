import { db } from '../db/knex.js';

export function createPaymentModel(knexInstance = db) {
  return {
    async findBySessionId(sessionId) {
      return knexInstance('payment_transactions').where({ session_id: sessionId }).first();
    },

    async findByIdempotencyKey(idempotencyKey) {
      if (!idempotencyKey) return null;
      return knexInstance('payment_transactions')
        .where({ idempotency_key: idempotencyKey })
        .first();
    },

    async createTransaction(data) {
      const [row] = await knexInstance('payment_transactions')
        .insert({
          session_id: data.sessionId,
          booking_ref: data.bookingRef,
          amount: data.amount,
          currency: data.currency ?? 'VND',
          description: data.description ?? null,
          status: data.status ?? 'pending',
          idempotency_key: data.idempotencyKey ?? null,
          return_url: data.returnUrl ?? null,
          expires_at: data.expiresAt,
        })
        .returning('*');
      return row;
    },

    async updateTransactionStatus(sessionId, { status, paidAt = null }) {
      const [row] = await knexInstance('payment_transactions')
        .where({ session_id: sessionId, status: 'pending' })
        .update({
          status,
          paid_at: paidAt,
          updated_at: knexInstance.fn.now(),
        })
        .returning('*');
      return row ?? null;
    },

    async createWebhookDelivery(data) {
      const [row] = await knexInstance('webhook_deliveries')
        .insert({
          transaction_id: data.transactionId,
          event_id: data.eventId,
          event_type: data.eventType,
          target_url: data.targetUrl,
          request_id: data.requestId ?? null,
          payload: data.payload,
          signature: data.signature,
          delivery_status: data.deliveryStatus ?? 'pending',
          http_status: data.httpStatus ?? null,
          attempts: data.attempts ?? 0,
          last_error: data.lastError ?? null,
          delivered_at: data.deliveredAt ?? null,
        })
        .returning('*');
      return row;
    },

    async updateWebhookDelivery(id, data) {
      const [row] = await knexInstance('webhook_deliveries')
        .where({ id })
        .update({
          delivery_status: data.deliveryStatus,
          http_status: data.httpStatus ?? null,
          attempts: data.attempts,
          last_error: data.lastError ?? null,
          delivered_at: data.deliveredAt ?? null,
          updated_at: knexInstance.fn.now(),
        })
        .returning('*');
      return row ?? null;
    },

    async findWebhookDeliveriesByTransaction(transactionId) {
      return knexInstance('webhook_deliveries')
        .where({ transaction_id: transactionId })
        .orderBy('created_at', 'desc');
    },
  };
}

export const defaultPaymentModel = createPaymentModel();
