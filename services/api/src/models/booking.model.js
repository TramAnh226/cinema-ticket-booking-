import crypto from 'node:crypto';
import {
  BOOKING_CODE_ALPHABET,
  BOOKING_CODE_LENGTH,
  BOOKING_EXPIRY_BUFFER_SECONDS,
  BOOKING_PAYMENT_TTL_SECONDS,
  BOOKING_STATUSES,
  calculateSeatPrice,
  getVietnamDayType,
} from '@cinema/shared';
import { db } from '../db/knex.js';
import { AppError } from '../middlewares/errorHandler.js';

export function generateBookingCode() {
  let code = '';
  for (let i = 0; i < BOOKING_CODE_LENGTH; i += 1) {
    code += BOOKING_CODE_ALPHABET[crypto.randomInt(0, BOOKING_CODE_ALPHABET.length)];
  }
  return code;
}

function normalizeContactValue(value) {
  return String(value ?? '').trim();
}

export function matchesGuestBookingContact(booking, rawContact) {
  const contact = normalizeContactValue(rawContact);
  if (!contact || booking.user_id !== null) {
    return false;
  }
  const normalizedEmail = contact.toLowerCase();
  const bookingEmail = booking.guest_email ? String(booking.guest_email).trim().toLowerCase() : '';
  const bookingPhone = booking.guest_phone ? String(booking.guest_phone).trim() : '';
  return (bookingEmail && normalizedEmail === bookingEmail) || (bookingPhone && contact === bookingPhone);
}

/**
 * Chuyển trạng thái booking và giải phóng booking_seats.active trong cùng transaction
 * khi đơn chuyển sang cancelled hoặc expired (theo hợp đồng V22 mục C).
 */
export async function applyBookingTransition(
  trx,
  { bookingId, nextStatus, allowedFromStatuses = null, now = new Date() },
) {
  const query = trx('bookings').where({ id: bookingId });
  if (Array.isArray(allowedFromStatuses) && allowedFromStatuses.length > 0) {
    query.whereIn('status', allowedFromStatuses);
  }

  const updateFields = {
    status: nextStatus,
    updated_at: now,
  };
  if (nextStatus === BOOKING_STATUSES.CANCELLED) {
    updateFields.cancelled_at = now;
  }
  if (nextStatus === BOOKING_STATUSES.CHECKED_IN) {
    updateFields.checked_in_at = now;
  }

  const [updated] = await query.update(updateFields).returning('*');
  if (!updated) {
    return null;
  }

  if (
    nextStatus === BOOKING_STATUSES.CANCELLED ||
    nextStatus === BOOKING_STATUSES.EXPIRED
  ) {
    await trx('booking_seats')
      .where({ booking_id: bookingId, active: true })
      .update({ active: false });
  }

  return updated;
}

export function createBookingModel(
  connection = db,
  {
    paymentTtlSeconds = BOOKING_PAYMENT_TTL_SECONDS,
    expiryBufferSeconds = BOOKING_EXPIRY_BUFFER_SECONDS,
  } = {},
) {
  return {
    async createBookingFromHold({ actor, input, idempotency, paymentClient, requestId }) {
      if (actor.type === 'guest' && !input.guest) {
        throw new AppError(
          422,
          'VALIDATION_ERROR',
          'Khách vãng lai cần nhập đầy đủ họ tên, email và số điện thoại',
          {
            fieldErrors: { guest: ['Vui lòng nhập thông tin liên hệ'] },
            formErrors: [],
          },
        );
      }

      const now = new Date();
      const paymentDeadline = new Date(now.getTime() + paymentTtlSeconds * 1000);

      const txResult = await connection.transaction(async (trx) => {
        const holdSummary = await trx('seat_holds')
          .select('id', 'showtime_id')
          .where({ id: input.holdId })
          .first();

        if (!holdSummary) {
          throw new AppError(404, 'HOLD_NOT_FOUND', 'Không tìm thấy lượt giữ ghế');
        }

        // Thứ tự khóa V22: khóa showtime trước, sau đó khóa hold.
        const showtime = await trx('showtimes')
          .where({ id: holdSummary.showtime_id })
          .forUpdate()
          .first();

        if (!showtime) {
          throw new AppError(404, 'HOLD_NOT_FOUND', 'Không tìm thấy lượt giữ ghế');
        }

        const hold = await trx('seat_holds')
          .where({ id: input.holdId })
          .forUpdate()
          .first();

        if (!hold) {
          throw new AppError(404, 'HOLD_NOT_FOUND', 'Không tìm thấy lượt giữ ghế');
        }

        const isOwner =
          actor.type === 'customer'
            ? hold.user_id === actor.userId
            : hold.user_id === null && hold.guest_token_hash === actor.guestTokenHash;

        if (!isOwner) {
          throw new AppError(404, 'HOLD_NOT_FOUND', 'Không tìm thấy lượt giữ ghế');
        }

        if (hold.status === 'consumed' || hold.status === 'released') {
          throw new AppError(404, 'HOLD_NOT_FOUND', 'Lượt giữ ghế không còn hiệu lực');
        }

        if (hold.status === 'expired' || new Date(hold.expires_at).getTime() <= now.getTime()) {
          throw new AppError(409, 'HOLD_EXPIRED', 'Lượt giữ ghế đã hết hạn');
        }

        const venue = await trx('screens as sc')
          .join('cinemas as c', 'c.id', 'sc.cinema_id')
          .select('sc.is_active as screenActive', 'c.is_active as cinemaActive')
          .where('sc.id', showtime.screen_id)
          .first();

        if (
          !venue ||
          !venue.screenActive ||
          !venue.cinemaActive ||
          showtime.status !== 'on_sale' ||
          new Date(showtime.starts_at).getTime() <= now.getTime()
        ) {
          throw new AppError(
            409,
            'SHOWTIME_NOT_ON_SALE',
            'Suất chiếu đã ngừng bán hoặc đã bắt đầu',
          );
        }

        const heldSeats = await trx('seat_hold_items as shi')
          .join('seats as s', 's.id', 'shi.seat_id')
          .select('s.id', 's.seat_type as seatType', 's.is_active as isActive')
          .where('shi.hold_id', hold.id)
          .orderBy('s.row_label', 'asc')
          .orderBy('s.col_number', 'asc');

        if (heldSeats.length === 0 || heldSeats.some((s) => !s.isActive)) {
          throw new AppError(404, 'HOLD_NOT_FOUND', 'Không tìm thấy ghế trong lượt giữ');
        }

        const dayType = getVietnamDayType(showtime.starts_at);
        const pricingRule = await trx('pricing_rules')
          .select(
            'base_price as basePrice',
            'format_surcharge as formatSurcharge',
            'vip_multiplier as vipMultiplier',
            'couple_multiplier as coupleMultiplier',
          )
          .where({
            format: showtime.format,
            day_type: dayType,
          })
          .first();

        if (!pricingRule) {
          throw new AppError(
            409,
            'PRICE_UNAVAILABLE',
            'Chưa cấu hình bảng giá cho suất chiếu này',
          );
        }

        const seatRowsToInsert = heldSeats.map((seat) => {
          const seatPrice = calculateSeatPrice({
            seatType: seat.seatType,
            basePrice: pricingRule.basePrice,
            formatSurcharge: pricingRule.formatSurcharge,
            vipMultiplier: pricingRule.vipMultiplier,
            coupleMultiplier: pricingRule.coupleMultiplier,
          });
          return {
            seatId: seat.id,
            seatPrice,
          };
        });

        const seatSubtotal = seatRowsToInsert.reduce((sum, item) => sum + item.seatPrice, 0);

        let comboSubtotal = 0;
        const comboRowsToInsert = [];

        if (input.combos.length > 0) {
          const requestedIds = input.combos.map((item) => item.comboId);
          const dbCombos = await trx('combos')
            .select('id', 'price', 'is_active as isActive')
            .whereIn('id', requestedIds);

          const comboMap = new Map(dbCombos.map((c) => [c.id, c]));
          const unavailableComboIds = requestedIds.filter((id) => {
            const found = comboMap.get(id);
            return !found || !found.isActive;
          });

          if (unavailableComboIds.length > 0) {
            throw new AppError(
              409,
              'COMBO_UNAVAILABLE',
              'Một hoặc nhiều combo hiện đã ngừng bán',
              { comboIds: unavailableComboIds },
            );
          }

          for (const item of input.combos) {
            const combo = comboMap.get(item.comboId);
            const unitPrice = Number(combo.price);
            comboSubtotal += unitPrice * item.quantity;
            comboRowsToInsert.push({
              comboId: item.comboId,
              quantity: item.quantity,
              unitPrice,
            });
          }
        }

        const totalAmount = seatSubtotal + comboSubtotal;
        if (totalAmount !== input.expectedTotalAmount) {
          throw new AppError(
            409,
            'PRICE_CHANGED',
            'Giá vé hoặc combo đã thay đổi, vui lòng xác nhận lại',
            {
              seatSubtotal,
              comboSubtotal,
              totalAmount,
            },
          );
        }

        let createdBooking = null;
        for (let attempt = 0; attempt < 5; attempt += 1) {
          const bookingCode = generateBookingCode();
          try {
            const [inserted] = await trx('bookings')
              .insert({
                booking_code: bookingCode,
                user_id: actor.type === 'customer' ? actor.userId : null,
                showtime_id: showtime.id,
                hold_id: hold.id,
                guest_name: actor.type === 'guest' ? input.guest.fullName : null,
                guest_email: actor.type === 'guest' ? input.guest.email : null,
                guest_phone: actor.type === 'guest' ? input.guest.phone : null,
                status: BOOKING_STATUSES.PENDING_PAYMENT,
                seat_subtotal: seatSubtotal,
                combo_subtotal: comboSubtotal,
                total_amount: totalAmount,
                expires_at: paymentDeadline,
              })
              .returning('*');
            createdBooking = inserted;
            break;
          } catch (err) {
            if (err?.code === '23505') {
              if (err?.constraint === 'uq_bookings_hold_id') {
                throw new AppError(404, 'HOLD_NOT_FOUND', 'Lượt giữ ghế đã được sử dụng');
              }
              if (err?.constraint?.includes('booking_code')) {
                continue;
              }
            }
            throw err;
          }
        }

        if (!createdBooking) {
          throw new Error('Không thể sinh mã đặt chỗ duy nhất');
        }

        try {
          await trx('booking_seats').insert(
            seatRowsToInsert.map((item) => ({
              booking_id: createdBooking.id,
              showtime_id: showtime.id,
              seat_id: item.seatId,
              seat_price: item.seatPrice,
              active: true,
            })),
          );
        } catch (err) {
          if (err?.code === '23505') {
            throw new AppError(409, 'SEAT_TAKEN', 'Ghế đã được đặt trong đơn khác');
          }
          throw err;
        }

        if (comboRowsToInsert.length > 0) {
          await trx('booking_combos').insert(
            comboRowsToInsert.map((item) => ({
              booking_id: createdBooking.id,
              combo_id: item.comboId,
              quantity: item.quantity,
              unit_price: item.unitPrice,
            })),
          );
        }

        await trx('seat_holds')
          .where({ id: hold.id })
          .update({
            status: 'consumed',
            booking_id: createdBooking.id,
          });

        await trx('seat_hold_items').where({ hold_id: hold.id }).delete();

        const initialData = {
          bookingId: createdBooking.id,
          bookingCode: createdBooking.booking_code,
          status: createdBooking.status,
          seatSubtotal,
          comboSubtotal,
          totalAmount,
          paymentUrl: null,
          paymentExpiresAt: null,
        };

        await idempotency?.record(trx, {
          status: 201,
          body: { data: initialData },
        });

        return initialData;
      });

      const session = await paymentClient?.createSession({
        bookingId: txResult.bookingId,
        bookingCode: txResult.bookingCode,
        amount: txResult.totalAmount,
        expiresAt: paymentDeadline,
        idempotencyKey: idempotency?.key,
        requestId,
      });

      if (!session?.paymentUrl) {
        return txResult;
      }

      const paymentExpiresAtIso = session.expiresAt
        ? new Date(session.expiresAt).toISOString()
        : paymentDeadline.toISOString();

      await connection('bookings')
        .where({ id: txResult.bookingId, status: BOOKING_STATUSES.PENDING_PAYMENT })
        .update({
          payment_session_id: session.sessionId,
          payment_url: session.paymentUrl,
          payment_expires_at: new Date(paymentExpiresAtIso),
          updated_at: new Date(),
        });

      const finalData = {
        ...txResult,
        paymentUrl: session.paymentUrl,
        paymentExpiresAt: paymentExpiresAtIso,
      };

      await idempotency?.updateAfterCommit({
        status: 201,
        body: { data: finalData },
      });

      return finalData;
    },

    async createOrReusePaymentSession({ bookingId, actor, contact, paymentClient, requestId }) {
      const now = new Date();
      const bookingSummary = await connection('bookings')
        .select('id', 'showtime_id', 'user_id', 'guest_email', 'guest_phone')
        .where({ id: bookingId })
        .first();

      if (!bookingSummary) {
        throw new AppError(404, 'BOOKING_NOT_FOUND', 'Không tìm thấy đơn đặt vé');
      }

      const isAuthorized =
        actor.type === 'customer'
          ? bookingSummary.user_id === actor.userId
          : matchesGuestBookingContact(bookingSummary, contact);

      if (!isAuthorized) {
        throw new AppError(404, 'BOOKING_NOT_FOUND', 'Không tìm thấy đơn đặt vé');
      }

      const txCheck = await connection.transaction(async (trx) => {
        const showtime = await trx('showtimes')
          .where({ id: bookingSummary.showtime_id })
          .forUpdate()
          .first();

        const booking = await trx('bookings')
          .where({ id: bookingId })
          .forUpdate()
          .first();

        if (!booking || !showtime) {
          throw new AppError(404, 'BOOKING_NOT_FOUND', 'Không tìm thấy đơn đặt vé');
        }

        if (booking.status === BOOKING_STATUSES.EXPIRED) {
          throw new AppError(409, 'BOOKING_EXPIRED', 'Đơn đặt vé đã hết hạn thanh toán');
        }

        if (booking.status !== BOOKING_STATUSES.PENDING_PAYMENT) {
          throw new AppError(409, 'BOOKING_NOT_PAYABLE', 'Đơn đặt vé không còn ở trạng thái chờ thanh toán');
        }

        if (booking.expires_at && new Date(booking.expires_at).getTime() <= now.getTime()) {
          throw new AppError(409, 'BOOKING_EXPIRED', 'Đơn đặt vé đã hết hạn thanh toán');
        }

        if (
          showtime.status !== 'on_sale' ||
          new Date(showtime.starts_at).getTime() <= now.getTime()
        ) {
          throw new AppError(
            409,
            'SHOWTIME_NOT_ON_SALE',
            'Suất chiếu đã ngừng bán hoặc đã bắt đầu',
          );
        }

        if (
          booking.payment_url &&
          booking.payment_expires_at &&
          new Date(booking.payment_expires_at).getTime() > now.getTime()
        ) {
          return {
            reused: true,
            data: {
              bookingId: booking.id,
              paymentUrl: booking.payment_url,
              paymentExpiresAt: new Date(booking.payment_expires_at).toISOString(),
            },
          };
        }

        return {
          reused: false,
          bookingId: booking.id,
          bookingCode: booking.booking_code,
          totalAmount: Number(booking.total_amount),
          expiresAt: booking.expires_at
            ? new Date(booking.expires_at)
            : new Date(now.getTime() + paymentTtlSeconds * 1000),
        };
      });

      if (txCheck.reused) {
        return { created: false, data: txCheck.data };
      }

      const session = await paymentClient?.createSession({
        bookingId: txCheck.bookingId,
        bookingCode: txCheck.bookingCode,
        amount: txCheck.totalAmount,
        expiresAt: txCheck.expiresAt,
        idempotencyKey: crypto.randomUUID(),
        requestId,
      });

      if (!session?.paymentUrl) {
        throw new AppError(
          502,
          'PAYMENT_SERVICE_UNAVAILABLE',
          'Không thể khởi tạo phiên thanh toán, vui lòng thử lại sau',
        );
      }

      const paymentExpiresAtIso = session.expiresAt
        ? new Date(session.expiresAt).toISOString()
        : txCheck.expiresAt.toISOString();

      await connection('bookings')
        .where({ id: txCheck.bookingId, status: BOOKING_STATUSES.PENDING_PAYMENT })
        .update({
          payment_session_id: session.sessionId,
          payment_url: session.paymentUrl,
          payment_expires_at: new Date(paymentExpiresAtIso),
          updated_at: new Date(),
        });

      return {
        created: true,
        data: {
          bookingId: txCheck.bookingId,
          paymentUrl: session.paymentUrl,
          paymentExpiresAt: paymentExpiresAtIso,
        },
      };
    },

    async expirePendingBookings({
      bufferSeconds = expiryBufferSeconds,
      now = new Date(),
    } = {}) {
      const cutoff = new Date(now.getTime() - bufferSeconds * 1000);
      const candidates = await connection('bookings')
        .select('id', 'showtime_id')
        .where('status', BOOKING_STATUSES.PENDING_PAYMENT)
        .whereNotNull('expires_at')
        .where('expires_at', '<=', cutoff)
        .limit(100);

      if (candidates.length === 0) {
        return 0;
      }

      const showtimeIds = [...new Set(candidates.map((row) => row.showtime_id))].sort();
      const bookingIds = candidates.map((row) => row.id);

      return connection.transaction(async (trx) => {
        // Khóa showtime theo thứ tự tăng dần trước khi khóa booking.
        await trx('showtimes').whereIn('id', showtimeIds).orderBy('id', 'asc').forUpdate();
        const lockedBookings = await trx('bookings')
          .select('id')
          .whereIn('id', bookingIds)
          .where('status', BOOKING_STATUSES.PENDING_PAYMENT)
          .whereNotNull('expires_at')
          .where('expires_at', '<=', cutoff)
          .orderBy('id', 'asc')
          .forUpdate();

        let expiredCount = 0;
        for (const row of lockedBookings) {
          const updated = await applyBookingTransition(trx, {
            bookingId: row.id,
            nextStatus: BOOKING_STATUSES.EXPIRED,
            allowedFromStatuses: [BOOKING_STATUSES.PENDING_PAYMENT],
            now,
          });
          if (updated) {
            expiredCount += 1;
          }
        }
        return expiredCount;
      });
    },
  };
}
