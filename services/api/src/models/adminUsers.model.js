import { ROLES } from '@cinema/shared';
import { db } from '../db/knex.js';
import { toSafeUserDto } from './auth.model.js';

function escapeLikePattern(value) {
  return String(value).replaceAll('!', '!!').replaceAll('%', '!%').replaceAll('_', '!_');
}

async function assertValidCinemasIfTableExists(trx, cinemaIds) {
  if (!cinemaIds || cinemaIds.length === 0) return;
  const checkTable = await trx.raw("SELECT to_regclass('cinemas') AS tbl");
  const tableExists = Boolean(checkTable?.rows?.[0]?.tbl);
  if (!tableExists) return;

  const found = await trx('cinemas').select('id').whereIn('id', cinemaIds);
  if (found.length !== cinemaIds.length) {
    throw Object.assign(new Error('Có cụm rạp không tồn tại'), { code: 'INVALID_CINEMAS' });
  }
}

export function createKnexAdminUsersModel(knex = db) {
  async function getCinemaIdsMap(trxOrKnex, userIds) {
    const map = new Map();
    if (!userIds.length) return map;

    const rows = await trxOrKnex('cinema_staff_assignments')
      .whereIn('user_id', userIds)
      .select('user_id', 'cinema_id')
      .orderBy('created_at', 'asc');

    for (const row of rows) {
      if (!map.has(row.user_id)) map.set(row.user_id, []);
      map.get(row.user_id).push(row.cinema_id);
    }
    return map;
  }

  return {
    async listUsers({ page = 1, pageSize = 20, q, role, isActive } = {}) {
      const baseQuery = knex('users');

      if (role) {
        baseQuery.where('role', role);
      }
      if (typeof isActive === 'boolean') {
        baseQuery.where('is_active', isActive);
      }
      if (q) {
        const pattern = `%${escapeLikePattern(q.trim())}%`;
        baseQuery.where((nested) => {
          nested
            .whereRaw("full_name ILIKE ? ESCAPE '!'", [pattern])
            .orWhereRaw("email ILIKE ? ESCAPE '!'", [pattern]);
        });
      }

      const countRow = await baseQuery.clone().count('* as total').first();
      const total = Number(countRow?.total || 0);

      const rows = await baseQuery
        .clone()
        .select('*')
        .orderBy('created_at', 'desc')
        .orderBy('id', 'asc')
        .limit(pageSize)
        .offset((page - 1) * pageSize);

      const cinemaIdsMap = await getCinemaIdsMap(
        knex,
        rows.map((r) => r.id),
      );

      return {
        data: rows.map((row) => toSafeUserDto(row, cinemaIdsMap.get(row.id) || [])),
        total,
      };
    },

    async findUserById(id) {
      const row = await knex('users').where({ id }).first();
      if (!row) return null;
      const cinemaIdsMap = await getCinemaIdsMap(knex, [id]);
      return toSafeUserDto(row, cinemaIdsMap.get(id) || []);
    },

    async createUser({
      fullName,
      email,
      phone,
      passwordHash,
      role,
      isActive = true,
      emailVerified = true,
      cinemaIds = [],
    }) {
      return knex.transaction(async (trx) => {
        const assignable = role === ROLES.STAFF || role === ROLES.MANAGER;
        const targetCinemaIds = assignable ? cinemaIds : [];
        await assertValidCinemasIfTableExists(trx, targetCinemaIds);

        const [created] = await trx('users')
          .insert({
            full_name: fullName,
            email,
            phone: phone ?? null,
            password_hash: passwordHash,
            role,
            is_active: isActive,
            email_verified_at: emailVerified ? trx.fn.now() : null,
            email_verify_token_hash: null,
            email_verify_expires_at: null,
          })
          .returning('*');

        if (targetCinemaIds.length > 0) {
          await trx('cinema_staff_assignments').insert(
            targetCinemaIds.map((cinemaId) => ({
              user_id: created.id,
              cinema_id: cinemaId,
            })),
          );
        }

        return toSafeUserDto(created, targetCinemaIds);
      });
    },

    async updateUser(id, { fullName, phone, role, isActive }) {
      return knex.transaction(async (trx) => {
        const existing = await trx('users').where({ id }).forUpdate().first();
        if (!existing) return null;

        const updates = { updated_at: trx.fn.now() };
        if (fullName !== undefined) updates.full_name = fullName;
        if (phone !== undefined) updates.phone = phone;
        if (role !== undefined) updates.role = role;
        if (isActive !== undefined) updates.is_active = isActive;

        const roleChanged = role !== undefined && role !== existing.role;
        const deactivated = isActive === false && existing.is_active !== false;

        if (roleChanged || deactivated) {
          updates.token_version = trx.raw('token_version + 1');
        }

        const [updated] = await trx('users').where({ id }).update(updates).returning('*');

        if (roleChanged || deactivated) {
          await trx('refresh_tokens')
            .where({ user_id: id })
            .whereNull('revoked_at')
            .update({ revoked_at: trx.fn.now() });
        }

        if (roleChanged && role !== ROLES.STAFF && role !== ROLES.MANAGER) {
          await trx('cinema_staff_assignments').where({ user_id: id }).del();
        }

        const cinemaIdsMap = await getCinemaIdsMap(trx, [id]);
        return toSafeUserDto(updated, cinemaIdsMap.get(id) || []);
      });
    },

    async assignCinemas(id, cinemaIds) {
      return knex.transaction(async (trx) => {
        const user = await trx('users').where({ id }).forUpdate().first();
        if (!user) return { status: 'not_found' };

        if (user.role !== ROLES.STAFF && user.role !== ROLES.MANAGER) {
          return { status: 'invalid_role', user };
        }

        await assertValidCinemasIfTableExists(trx, cinemaIds);

        await trx('cinema_staff_assignments').where({ user_id: id }).del();
        if (cinemaIds.length > 0) {
          await trx('cinema_staff_assignments').insert(
            cinemaIds.map((cinemaId) => ({
              user_id: id,
              cinema_id: cinemaId,
            })),
          );
        }

        return {
          status: 'ok',
          user: toSafeUserDto(user, cinemaIds),
        };
      });
    },
  };
}
