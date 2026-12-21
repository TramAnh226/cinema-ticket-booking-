import { db } from '../db/knex.js';

/**
 * Chuẩn hóa DTO người dùng trả ra client, tuyệt đối không trả password_hash hay token_hash.
 */
export function toSafeUserDto(userRow, cinemaIds = []) {
  if (!userRow) return null;
  return {
    id: userRow.id,
    fullName: userRow.full_name,
    email: userRow.email,
    phone: userRow.phone ?? null,
    role: userRow.role,
    isActive: Boolean(userRow.is_active),
    emailVerifiedAt: userRow.email_verified_at
      ? new Date(userRow.email_verified_at).toISOString()
      : null,
    cinemaIds,
  };
}

export function createKnexAuthModel(knex = db) {
  return {
    async findUserByEmail(email) {
      return knex('users').where({ email }).first();
    },

    async findUserById(id) {
      return knex('users').where({ id }).first();
    },

    async findUserByVerifyTokenHash(tokenHash) {
      return knex('users').where({ email_verify_token_hash: tokenHash }).first();
    },

    async createUser({
      fullName,
      email,
      phone,
      passwordHash,
      role,
      verifyTokenHash,
      verifyExpiresAt,
    }) {
      const [created] = await knex('users')
        .insert({
          full_name: fullName,
          email,
          phone,
          password_hash: passwordHash,
          role,
          is_active: true,
          email_verified_at: null,
          email_verify_token_hash: verifyTokenHash,
          email_verify_expires_at: verifyExpiresAt,
        })
        .returning('*');
      return created;
    },

    async markEmailVerified(userId) {
      const [updated] = await knex('users')
        .where({ id: userId })
        .update({
          email_verified_at: knex.fn.now(),
          email_verify_token_hash: null,
          email_verify_expires_at: null,
          updated_at: knex.fn.now(),
        })
        .returning('*');
      return updated;
    },

    async updateVerifyToken(userId, { verifyTokenHash, verifyExpiresAt }) {
      const [updated] = await knex('users')
        .where({ id: userId })
        .update({
          email_verify_token_hash: verifyTokenHash,
          email_verify_expires_at: verifyExpiresAt,
          updated_at: knex.fn.now(),
        })
        .returning('*');
      return updated;
    },

    async getUserCinemaIds(userId) {
      const rows = await knex('cinema_staff_assignments')
        .where({ user_id: userId })
        .select('cinema_id');
      return rows.map((row) => row.cinema_id);
    },

    async createRefreshToken({ id, userId, tokenHash, familyId, expiresAt }) {
      const [created] = await knex('refresh_tokens')
        .insert({
          id,
          user_id: userId,
          token_hash: tokenHash,
          family_id: familyId,
          expires_at: expiresAt,
        })
        .returning('*');
      return created;
    },

    async findRefreshTokenByHash(tokenHash) {
      return knex('refresh_tokens').where({ token_hash: tokenHash }).first();
    },

    async rotateRefreshToken({ oldTokenId, newToken }) {
      return knex.transaction(async (trx) => {
        const [revoked] = await trx('refresh_tokens')
          .where({ id: oldTokenId })
          .whereNull('revoked_at')
          .update({
            revoked_at: trx.fn.now(),
            replaced_by: newToken.id,
          })
          .returning('*');

        if (!revoked) {
          return null;
        }

        const [created] = await trx('refresh_tokens')
          .insert({
            id: newToken.id,
            user_id: newToken.userId,
            token_hash: newToken.tokenHash,
            family_id: newToken.familyId,
            expires_at: newToken.expiresAt,
          })
          .returning('*');

        return created;
      });
    },

    async revokeTokenFamily(familyId) {
      return knex('refresh_tokens')
        .where({ family_id: familyId })
        .whereNull('revoked_at')
        .update({ revoked_at: knex.fn.now() });
    },

    async revokeTokenById(id) {
      return knex('refresh_tokens')
        .where({ id })
        .whereNull('revoked_at')
        .update({ revoked_at: knex.fn.now() });
    },

    async revokeAllUserRefreshTokens(userId) {
      return knex('refresh_tokens')
        .where({ user_id: userId })
        .whereNull('revoked_at')
        .update({ revoked_at: knex.fn.now() });
    },

    async updateProfile(userId, { fullName, phone }) {
      const updates = {
        full_name: fullName,
        updated_at: knex.fn.now(),
      };
      if (phone !== undefined) {
        updates.phone = phone;
      }

      const [updated] = await knex('users')
        .where({ id: userId })
        .update(updates)
        .returning('*');
      return updated || null;
    },

    async createPasswordResetToken({ id, userId, tokenHash, expiresAt }) {
      const [created] = await knex('password_reset_tokens')
        .insert({
          id,
          user_id: userId,
          token_hash: tokenHash,
          expires_at: expiresAt,
        })
        .returning('*');
      return created;
    },

    async findPasswordResetTokenByHash(tokenHash) {
      return knex('password_reset_tokens').where({ token_hash: tokenHash }).first();
    },

    async completePasswordReset({ tokenId, userId, passwordHash }) {
      return knex.transaction(async (trx) => {
        const [consumed] = await trx('password_reset_tokens')
          .where({ id: tokenId, user_id: userId })
          .whereNull('used_at')
          .where('expires_at', '>', trx.fn.now())
          .update({ used_at: trx.fn.now() })
          .returning('*');

        if (!consumed) {
          return false;
        }

        await trx('password_reset_tokens')
          .where({ user_id: userId })
          .whereNull('used_at')
          .update({ used_at: trx.fn.now() });

        await trx('users')
          .where({ id: userId })
          .update({
            password_hash: passwordHash,
            token_version: trx.raw('token_version + 1'),
            updated_at: trx.fn.now(),
          });

        await trx('refresh_tokens')
          .where({ user_id: userId })
          .whereNull('revoked_at')
          .update({ revoked_at: trx.fn.now() });

        return true;
      });
    },

    async changePasswordAndRevokeAll({ userId, passwordHash }) {
      return knex.transaction(async (trx) => {
        const [updated] = await trx('users')
          .where({ id: userId })
          .update({
            password_hash: passwordHash,
            token_version: trx.raw('token_version + 1'),
            updated_at: trx.fn.now(),
          })
          .returning('*');

        if (!updated) {
          return false;
        }

        await trx('password_reset_tokens')
          .where({ user_id: userId })
          .whereNull('used_at')
          .update({ used_at: trx.fn.now() });

        await trx('refresh_tokens')
          .where({ user_id: userId })
          .whereNull('revoked_at')
          .update({ revoked_at: trx.fn.now() });

        return true;
      });
    },
  };
}
