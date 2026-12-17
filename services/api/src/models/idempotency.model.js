import { AppError } from '../middlewares/errorHandler.js';
import { db } from '../db/knex.js';

function toJsonbParam(value) {
  return value === undefined || value === null ? null : JSON.stringify(value);
}

export function createKnexIdempotencyModel(knex = db) {
  async function findByKey(ownerKey, operation, idempotencyKey) {
    return knex('idempotency_keys')
      .where({
        owner_key: ownerKey,
        operation,
        idempotency_key: idempotencyKey,
      })
      .first();
  }

  return {
    async acquire({
      ownerKey,
      operation,
      idempotencyKey,
      requestHash,
      lockToken,
      lockExpiresAt,
      expiresAt,
      now = new Date(),
    }) {
      const existing = await findByKey(ownerKey, operation, idempotencyKey);

      if (!existing) {
        const [inserted] = await knex('idempotency_keys')
          .insert({
            owner_key: ownerKey,
            operation,
            idempotency_key: idempotencyKey,
            request_hash: requestHash,
            status: 'processing',
            lock_token: lockToken,
            lock_expires_at: lockExpiresAt,
            expires_at: expiresAt,
          })
          .onConflict(['owner_key', 'operation', 'idempotency_key'])
          .ignore()
          .returning('*');

        if (inserted) {
          return { outcome: 'acquired', record: inserted };
        }

        const raced = await findByKey(ownerKey, operation, idempotencyKey);
        if (!raced) {
          return { outcome: 'in_progress' };
        }
        return this._evaluateExisting(raced, {
          requestHash,
          lockToken,
          lockExpiresAt,
          expiresAt,
          now,
        });
      }

      return this._evaluateExisting(existing, {
        requestHash,
        lockToken,
        lockExpiresAt,
        expiresAt,
        now,
      });
    },

    async _evaluateExisting(existing, { requestHash, lockToken, lockExpiresAt, expiresAt, now }) {
      if (new Date(existing.expires_at).getTime() <= now.getTime()) {
        const [reset] = await knex('idempotency_keys')
          .where({ id: existing.id })
          .where('expires_at', '<=', now)
          .update({
            request_hash: requestHash,
            status: 'processing',
            lock_token: lockToken,
            lock_expires_at: lockExpiresAt,
            response_status: null,
            response_body: null,
            response_headers: null,
            expires_at: expiresAt,
            updated_at: knex.fn.now(),
          })
          .returning('*');

        if (reset) {
          return { outcome: 'acquired', record: reset };
        }
        return { outcome: 'in_progress' };
      }

      if (existing.request_hash !== requestHash) {
        return { outcome: 'reused_different_body' };
      }

      if (existing.status === 'completed') {
        return { outcome: 'replay', record: existing };
      }

      if (new Date(existing.lock_expires_at).getTime() > now.getTime()) {
        return { outcome: 'in_progress' };
      }

      const [takenOver] = await knex('idempotency_keys')
        .where({ id: existing.id, status: 'processing' })
        .where('lock_expires_at', '<=', now)
        .update({
          lock_token: lockToken,
          lock_expires_at: lockExpiresAt,
          updated_at: knex.fn.now(),
        })
        .returning('*');

      if (takenOver) {
        return { outcome: 'acquired', record: takenOver };
      }
      return { outcome: 'in_progress' };
    },

    async recordInTransaction(
      trx,
      { ownerKey, operation, idempotencyKey, lockToken, status, body, headers = null },
    ) {
      const updated = await trx('idempotency_keys')
        .where({
          owner_key: ownerKey,
          operation,
          idempotency_key: idempotencyKey,
          status: 'processing',
          lock_token: lockToken,
        })
        .update({
          status: 'completed',
          response_status: status,
          response_body: toJsonbParam(body),
          response_headers: toJsonbParam(headers),
          updated_at: trx.fn.now(),
        })
        .returning('*');

      if (!updated || updated.length === 0) {
        throw new AppError(
          409,
          'REQUEST_IN_PROGRESS',
          'Yêu cầu đã bị phiên xử lý mới tiếp quản, vui lòng thử lại',
        );
      }

      return updated[0];
    },

    async saveResult({
      ownerKey,
      operation,
      idempotencyKey,
      lockToken,
      status,
      body,
      headers = null,
    }) {
      const serializedBody = toJsonbParam(body);
      const serializedHeaders = toJsonbParam(headers);
      const isSuccessStatus = status >= 200 && status < 300;

      const query = knex('idempotency_keys').where({
        owner_key: ownerKey,
        operation,
        idempotency_key: idempotencyKey,
        lock_token: lockToken,
      });

      if (isSuccessStatus) {
        query.andWhere((qb) => {
          qb.where('status', 'processing').orWhere((completedQb) => {
            completedQb
              .where('status', 'completed')
              .andWhere('response_status', '>=', 200)
              .andWhere('response_status', '<', 300);
          });
        });
      } else {
        query.andWhere('status', 'processing');
      }

      const updated = await query.update({
        status: 'completed',
        response_status: status,
        response_body: serializedBody,
        response_headers: knex.raw(
          'CASE WHEN response_headers IS NULL AND ?::jsonb IS NULL THEN NULL ELSE COALESCE(response_headers, \'{}\'::jsonb) || COALESCE(?::jsonb, \'{}\'::jsonb) END',
          [serializedHeaders, serializedHeaders],
        ),
        updated_at: knex.fn.now(),
      });

      return updated > 0;
    },

    async releaseProcessing({ ownerKey, operation, idempotencyKey, lockToken }) {
      return knex('idempotency_keys')
        .where({
          owner_key: ownerKey,
          operation,
          idempotency_key: idempotencyKey,
          status: 'processing',
          lock_token: lockToken,
        })
        .del();
    },
  };
}
