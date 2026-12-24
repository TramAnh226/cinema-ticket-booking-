import { db } from '../db/knex.js';

export function createPaymentModel(knexInstance = db) {
  return {
    async findBySessionId(sessionId) {
      return knexInstance('payment_transactions').where({ session_id: sessionId }).first();
    },

    async findByIdempotencyKey(idempotencyKey) {
      if (!idempotencyKey) return null;
      await knexInstance('payment_idempotency_keys')
        .where({ idempotency_key: idempotencyKey })
        .where('expires_at', '<=', knexInstance.fn.now())
        .del();
      return knexInstance('payment_idempotency_keys')
        .where({ idempotency_key: idempotencyKey })
        .first();
    },

    async createTransaction(data) {
      const [row] = await knexInstance('payment_transactions')
        .insert({
          session_id: data.sessionId,
          booking_ref: data.bookingRef,
          booking_code: data.bookingCode ?? null,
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

    async claimIdempotencyKey({ idempotencyKey, payloadHash, expiresAt }) {
      return knexInstance.transaction(async (trx) => {
        await trx('payment_idempotency_keys')
          .where({ idempotency_key: idempotencyKey })
          .where('expires_at', '<=', trx.fn.now())
          .del();

        const [record] = await trx('payment_idempotency_keys')
          .insert({
            idempotency_key: idempotencyKey,
            payload_hash: payloadHash,
            status: 'processing',
            expires_at: expiresAt,
          })
          .onConflict('idempotency_key')
          .ignore()
          .returning('*');
        if (record) return { claimed: true, record };

        const existing = await trx('payment_idempotency_keys')
          .where({ idempotency_key: idempotencyKey })
          .first();
        return { claimed: false, existing };
      });
    },

    async completeIdempotencyKey(idempotencyKey, { responseStatus, responseBody }) {
      const [row] = await knexInstance('payment_idempotency_keys')
        .where({ idempotency_key: idempotencyKey })
        .update({
          status: 'completed',
          response_status: responseStatus,
          response_body: responseBody,
          updated_at: knexInstance.fn.now(),
        })
        .returning('*');
      return row ?? null;
    },

    async releaseIdempotencyKey(idempotencyKey) {
      await knexInstance('payment_idempotency_keys')
        .where({ idempotency_key: idempotencyKey, status: 'processing' })
        .del();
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
          next_attempt_at: data.nextAttemptAt ?? null,
          delivered_at: data.deliveredAt ?? null,
        })
        .returning('*');
      return row;
    },

    async updateWebhookDelivery(id, data) {
      const updates = { updated_at: knexInstance.fn.now() };
      if (data.deliveryStatus !== undefined) updates.delivery_status = data.deliveryStatus;
      if (data.httpStatus !== undefined) updates.http_status = data.httpStatus;
      if (data.attempts !== undefined) updates.attempts = data.attempts;
      if (data.lastError !== undefined) updates.last_error = data.lastError;
      if (data.signature !== undefined) updates.signature = data.signature;
      if (data.nextAttemptAt !== undefined) updates.next_attempt_at = data.nextAttemptAt;
      if (data.deliveredAt !== undefined) updates.delivered_at = data.deliveredAt;

      const [row] = await knexInstance('webhook_deliveries')
        .where({ id })
        .update(updates)
        .returning('*');
      return row ?? null;
    },

    async claimDueWebhookDeliveries({
      limit = 20,
      staleAfterMs = 60_000,
      maxAttempts = 6,
    } = {}) {
      return knexInstance.transaction(async (trx) => {
        const staleBefore = new Date(Date.now() - staleAfterMs);
        await trx('webhook_deliveries')
          .where({ delivery_status: 'sending' })
          .where('attempts', '>=', maxAttempts)
          .andWhere('updated_at', '<=', staleBefore)
          .update({
            delivery_status: 'failed',
            last_error: 'Maximum webhook delivery attempts reached',
            next_attempt_at: null,
            updated_at: trx.fn.now(),
          });

        const due = await trx('webhook_deliveries')
          .where(function () {
            this.where(function () {
              this.where({ delivery_status: 'pending' })
                .andWhere('attempts', '<', maxAttempts)
                .andWhere(function () {
                  this.where('next_attempt_at', '<=', trx.fn.now()).orWhereNull('next_attempt_at');
                });
            }).orWhere(function () {
              this.where({ delivery_status: 'sending' })
                .andWhere('attempts', '<', maxAttempts)
                .andWhere('updated_at', '<=', staleBefore);
            });
          })
          .orderBy('created_at', 'asc')
          .forUpdate()
          .skipLocked()
          .limit(limit);

        if (due.length === 0) return [];

        return trx('webhook_deliveries')
          .whereIn(
            'id',
            due.map((delivery) => delivery.id),
          )
          .update({
            delivery_status: 'sending',
            attempts: trx.raw('attempts + 1'),
            updated_at: trx.fn.now(),
          })
          .returning('*');
      });
    },

    async findWebhookDeliveriesByTransaction(transactionId) {
      return knexInstance('webhook_deliveries')
        .where({ transaction_id: transactionId })
        .orderBy('created_at', 'desc');
    },
  };
}

export const defaultPaymentModel = createPaymentModel();
