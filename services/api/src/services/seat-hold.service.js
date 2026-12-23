import {
  SEAT_HOLD_TTL_SECONDS,
  SHOWTIME_STATUSES,
  validateSeatSelection,
  createSeatHoldSchema,
} from '@cinema/shared';
import { db } from '../db/knex.js';
import { AppError } from '../middlewares/errorHandler.js';
import { createSeatHoldModel } from '../models/seat-hold.model.js';

// Identity comes only from authentication, never from the request body.
function ownerColumns({ type, userId, tokenHash } = {}) {
  if (type === 'customer' && userId) return { user_id: userId };
  if (type === 'guest' && tokenHash) return { guest_token_hash: tokenHash };
  throw new AppError(401, 'UNAUTHORIZED', 'Không xác định được chủ lượt giữ ghế');
}

function activeHoldError(hold) {
  return new AppError(
    409,
    'ACTIVE_HOLD_EXISTS',
    'Bạn đang giữ ghế. Bạn có muốn nhả ghế cũ để chọn lại không?',
    hold && { holdId: hold.id, expiresAt: hold.expires_at.toISOString() },
  );
}

function seatTaken() {
  return new AppError(409, 'SEAT_TAKEN', 'Ghế đã được giữ hoặc đặt');
}

function validateAndOrderSeatIds(seats, seatIds) {
  const selectedIds = new Set(seatIds);
  // Preserve the row and column order from listSeats, as in readActive.
  const selected = seats.filter((seat) => selectedIds.has(seat.id));
  if (selected.length !== seatIds.length) {
    throw new AppError(404, 'SEAT_NOT_FOUND', 'Ghế không tồn tại hoặc đã ngừng hoạt động');
  }
  if (selected.some((seat) => seat.status !== 'available')) throw seatTaken();
  const result = validateSeatSelection(seats, seatIds);
  if (!result.valid) {
    throw new AppError(422, 'LONE_SEAT_VIOLATION', result.reason, {
      row: result.row,
      orphanCol: result.orphanCol,
    });
  }
  return selected.map((seat) => seat.id);
}

function holdResponse(data) {
  return { status: 200, headers: { 'Cache-Control': 'no-store' }, body: { data } };
}

function holdExpired() {
  return new AppError(409, 'HOLD_EXPIRED', 'Lượt giữ ghế đã hết hạn');
}

export function createSeatHoldService(connection = db) {
  return {
    async createHold(identity, input, idempotency) {
      const owner = ownerColumns(identity);
      const parsed = createSeatHoldSchema.safeParse(input);
      if (!parsed.success) {
        throw new AppError(422, 'INVALID_SEAT_SELECTION', 'Thông tin giữ ghế không hợp lệ');
      }
      const { showtimeId, seatIds } = parsed.data;

      try {
        return await connection.transaction(async (trx) => {
          const model = createSeatHoldModel(trx);
          const previous = await model.findActive(owner);
          const ids = previous ? [showtimeId, previous.showtime_id] : [showtimeId];
          await model.lockShowtimes(ids);
          await model.expireHolds(showtimeId, previous?.id, owner);
          const active = await model.findActive(owner, ids);
          if (active) throw activeHoldError(active);

          const showtime = await model.getShowtime(showtimeId);
          if (!showtime) throw new AppError(404, 'SHOWTIME_NOT_FOUND', 'Suất chiếu không tồn tại');
          if (showtime.status !== SHOWTIME_STATUSES.ON_SALE || !showtime.upcoming) {
            throw new AppError(409, 'SHOWTIME_NOT_ON_SALE', 'Suất chiếu không còn mở bán');
          }
          const seats = await model.listSeats(showtimeId, showtime.screen_id);
          const orderedIds = validateAndOrderSeatIds(seats, seatIds);
          const data = await model.insertHold(owner, showtimeId, orderedIds, SEAT_HOLD_TTL_SECONDS);
          const response = {
            status: 201,
            body: { data },
            headers: { Location: `/api/v1/seat-holds/${data.holdId}`, 'Cache-Control': 'no-store' },
          };
          await idempotency.record(trx, response);
          return response;
        });
      } catch (error) {
        // Simultaneous requests for different showtimes can meet at the owner index.
        if (error.code !== '23505') throw error;
        if (
          ['uq_seat_holds_active_guest', 'uq_seat_holds_active_user'].includes(error.constraint)
        ) {
          throw activeHoldError(await createSeatHoldModel(connection).findActive(owner));
        }
        if (error.constraint === 'uq_seat_hold_items_showtime_seat') throw seatTaken();
        throw error;
      }
    },

    async getActiveHold(identity) {
      const data = await createSeatHoldModel(connection).readActive(ownerColumns(identity));
      return holdResponse(data);
    },

    // Pass req.owner and req.guest from requireJwtAndGuestToken, never client-supplied IDs.
    async transferHold(identity, guest, holdId) {
      if (identity?.type !== 'customer' || !guest?.tokenHash) {
        throw new AppError(401, 'UNAUTHORIZED', 'Cần xác thực cả tài khoản và phiên khách');
      }
      const owner = ownerColumns(identity);
      const previousOwner = { guest_token_hash: guest.tokenHash };
      try {
        return await connection.transaction(async (trx) => {
          const model = createSeatHoldModel(trx);
          const notFound = new AppError(404, 'HOLD_NOT_FOUND', 'Không tìm thấy lượt giữ ghế');
          const ref = await model.findShowtime(holdId, owner, previousOwner);
          if (!ref) throw notFound;
          const previous = await model.findActive(owner);
          const ids = previous ? [ref.showtime_id, previous.showtime_id] : [ref.showtime_id];
          await model.lockShowtimes(ids);
          const hold = await model.lockHold(holdId, owner, previousOwner);
          if (!hold || !['active', 'expired'].includes(hold.status)) throw notFound;
          if (hold.status === 'expired' || hold.expired) throw holdExpired();

          if (!hold.user_id) {
            await model.expireHolds(ref.showtime_id, previous?.id, owner);
            const active = await model.findActive(owner, ids);
            if (active) throw activeHoldError(active);
            await model.transferToCustomer(hold.id, owner.user_id);
          }
          const data = await model.readActive(owner, hold.id);
          if (!data) throw holdExpired();
          return holdResponse(data);
        });
      } catch (error) {
        if (error.code === '23505' && error.constraint === 'uq_seat_holds_active_user') {
          throw activeHoldError(await createSeatHoldModel(connection).findActive(owner));
        }
        throw error;
      }
    },

    async releaseHold(identity, holdId) {
      const owner = ownerColumns(identity);
      await connection.transaction(async (trx) => {
        const model = createSeatHoldModel(trx);
        const ref = await model.findShowtime(holdId, owner);
        const notFound = new AppError(404, 'HOLD_NOT_FOUND', 'Không tìm thấy lượt giữ ghế');
        if (!ref) throw notFound;
        await model.lockShowtimes([ref.showtime_id]);
        const hold = await model.lockHold(holdId, owner);
        if (!hold || !['active', 'expired'].includes(hold.status)) throw notFound;
        if (hold.status === 'active') {
          await model.closeHolds([hold.id], hold.expired ? 'expired' : 'released');
        }
      });
    },
  };
}
