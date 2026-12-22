import { db } from '../db/knex.js';

export function createEmailLogModel(knexInstance = db) {
  return {
    async createLog(data) {
      const [row] = await knexInstance('email_logs')
        .insert({
          recipient: data.recipient,
          template_type: data.templateType,
          status: data.status ?? 'pending',
          request_id: data.requestId ?? null,
          error_message: data.errorMessage ?? null,
          sent_at: data.sentAt ?? null,
          idempotency_key: data.idempotencyKey ?? null,
          payload_hash: data.payloadHash ?? null,
          idempotency_expires_at: data.idempotencyKey
            ? new Date(Date.now() + 24 * 60 * 60 * 1000)
            : null,
        })
        .returning('*');
      return row;
    },

    async updateLog(id, data) {
      const [row] = await knexInstance('email_logs')
        .where({ id })
        .update({
          status: data.status,
          error_message: data.errorMessage ?? null,
          sent_at: data.sentAt ?? null,
          updated_at: knexInstance.fn.now(),
        })
        .returning('*');
      return row ?? null;
    },

    async findByIdempotencyKey(idempotencyKey) {
      const row = await knexInstance('email_logs').where({ idempotency_key: idempotencyKey }).first();
      if (!row) return null;
      if (row.idempotency_expires_at && new Date(row.idempotency_expires_at).getTime() <= Date.now()) {
        await knexInstance('email_logs').where({ id: row.id }).update({
          idempotency_key: null,
          payload_hash: null,
          idempotency_expires_at: null,
          updated_at: knexInstance.fn.now(),
        });
        return null;
      }
      return row;
    },

    async claimFailedLog(id) {
      const [row] = await knexInstance('email_logs')
        .where({ id, status: 'failed' })
        .update({ status: 'pending', error_message: null, updated_at: knexInstance.fn.now() })
        .returning('*');
      return row ?? null;
    },
  };
}

export const defaultEmailLogModel = createEmailLogModel();
