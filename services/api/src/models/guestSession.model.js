import { db } from '../db/knex.js';

export function createKnexGuestSessionModel(knex = db) {
  return {
    async createGuestSession({ id, tokenHash, expiresAt }) {
      const [created] = await knex('guest_sessions')
        .insert({
          id,
          token_hash: tokenHash,
          expires_at: expiresAt,
        })
        .returning('*');
      return created;
    },

    async findGuestSessionByHash(tokenHash) {
      return knex('guest_sessions').where({ token_hash: tokenHash }).first();
    },

    async deleteExpiredGuestSessions(now = new Date()) {
      return knex('guest_sessions').where('expires_at', '<=', now).del();
    },
  };
}
