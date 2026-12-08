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
  };
}

export const defaultEmailLogModel = createEmailLogModel();
