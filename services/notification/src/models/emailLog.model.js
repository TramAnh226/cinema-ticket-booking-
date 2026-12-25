import { randomUUID } from 'node:crypto';
import { db } from '../db/knex.js';

export function createEmailLogModel(knexInstance = db) {
  const lease = () => knexInstance.raw("CURRENT_TIMESTAMP + INTERVAL '60 seconds'");
  return {
    async createLog(data) {
      const [row] = await knexInstance('email_logs').insert({
        recipient: data.recipient,
        template_type: data.templateType,
        status: 'pending',
        request_id: data.requestId ?? null,
        idempotency_key: data.idempotencyKey ?? null,
        payload_hash: data.payloadHash ?? null,
        idempotency_expires_at: data.idempotencyKey
          ? knexInstance.raw("CURRENT_TIMESTAMP + INTERVAL '24 hours'") : null,
        lock_token: randomUUID(),
        lock_expires_at: lease(),
      }).returning('*');
      return row;
    },

    async updateLog(id, data, lockToken) {
      const [row] = await knexInstance('email_logs')
        .where({ id, lock_token: lockToken, status: 'sending' })
        .update({
          status: data.status,
          error_message: data.errorMessage ?? null,
          sent_at: data.sentAt ?? null,
          lock_expires_at: null,
          idempotency_expires_at: knexInstance.raw("CURRENT_TIMESTAMP + INTERVAL '24 hours'"),
          updated_at: knexInstance.fn.now(),
        }).returning('*');
      return row ?? null;
    },

    async findByIdempotencyKey(idempotencyKey) {
      // Never drop keys for unresolved deliveries, even after the replay TTL.
      await knexInstance('email_logs').where({ idempotency_key: idempotencyKey })
        .whereIn('status', ['sent', 'failed'])
        .where('idempotency_expires_at', '<=', knexInstance.fn.now())
        .update({ idempotency_key: null, payload_hash: null, idempotency_expires_at: null });
      await knexInstance('email_logs').where({ idempotency_key: idempotencyKey, status: 'sending' })
        .where('lock_expires_at', '<=', knexInstance.fn.now())
        .update({ status: 'uncertain', updated_at: knexInstance.fn.now() });
      return knexInstance('email_logs').where({ idempotency_key: idempotencyKey }).first();
    },

    async claimRetryableLog(id, payloadHash) {
      const [row] = await knexInstance('email_logs').where({ id, payload_hash: payloadHash })
        .where(function () {
          this.where({ status: 'failed' }).orWhere(function () {
            this.where({ status: 'pending' }).where('lock_expires_at', '<=', knexInstance.fn.now());
          });
        }).update({
          status: 'pending', error_message: null, lock_token: randomUUID(),
          lock_expires_at: lease(), updated_at: knexInstance.fn.now(),
          idempotency_expires_at: knexInstance.raw("CURRENT_TIMESTAMP + INTERVAL '24 hours'"),
        }).returning('*');
      return row ?? null;
    },

    async beginDelivery(id, lockToken) {
      const [row] = await knexInstance('email_logs')
        .where({ id, status: 'pending', lock_token: lockToken })
        .where('lock_expires_at', '>', knexInstance.fn.now())
        .update({ status: 'sending', lock_expires_at: knexInstance.raw("CURRENT_TIMESTAMP + INTERVAL '120 seconds'"),
          updated_at: knexInstance.fn.now() }).returning('*');
      return row ?? null;
    },
  };
}

export const defaultEmailLogModel = createEmailLogModel();
