import crypto from 'node:crypto';
import {
  BOOKING_CANCEL_MIN_MINUTES,
  BOOKING_CODE_ALPHABET,
  BOOKING_CODE_LENGTH,
  BOOKING_EXPIRY_BUFFER_SECONDS,
  BOOKING_PAYMENT_TTL_SECONDS,
  BOOKING_STATUSES,
  calculateSeatPrice,
  getVietnamDayType,
  maskEmail,
  maskFullName,
  maskPhone,
} from '@cinema/shared';
import { db } from '../db/knex.js';
import { logger } from '../config/logger.js';
import { AppError } from '../middlewares/errorHandler.js';
import { createPaymentIdempotencyKey } from '../services/payment.client.js';

function hasBlockingPaymentSession(booking) {
  if (!booking || booking.status !== BOOKING_STATUSES.PENDING_PAYMENT) {
    return false;
  }
  const sessionId = booking.payment_session_id ?? booking.paymentSessionId ?? null;
  const sessionStatus = booking.payment_session_status ?? booking.paymentSessionStatus ?? null;
  if (!sessionId) {
    return false;
  }
  return sessionStatus !== 'failed' && sessionStatus !== 'expired';
}

function hasBlockingPaymentSessionForAdmin(booking, now = new Date()) {
  if (!booking || booking.status !== BOOKING_STATUSES.PENDING_PAYMENT) {
    return false;
  }
  const sessionId = booking.payment_session_id ?? booking.paymentSessionId ?? null;
  const sessionStatus = booking.payment_session_status ?? booking.paymentSessionStatus ?? null;
  if (sessionStatus === 'failed' || sessionStatus === 'expired') {
    return false;
  }
  if (sessionId) {
    return true;
  }
  const attemptCount = Number(booking.payment_attempt_count ?? booking.paymentAttemptCount ?? 0);
  const expiresAt = booking.expires_at ?? booking.expiresAt ?? null;
  if (attemptCount > 0 && (!expiresAt || new Date(expiresAt).getTime() > now.getTime())) {
    return true;
  }
  return false;
}

function escapeLikePattern(value) {
  return String(value ?? '')
    .replaceAll('\\', '\\\\')
    .replaceAll('%', '\\%')
    .replaceAll('_', '\\_');
}

function parseVietnamDayStart(dateStr) {
  return new Date(`${dateStr}T00:00:00+07:00`);
}

function parseVietnamNextDayStart(dateStr) {
  return new Date(Date.parse(`${dateStr}T00:00:00+07:00`) + 24 * 60 * 60 * 1000);
}

function hasReusablePaymentSession(booking, nowMs = Date.now()) {
  if (!booking || booking.status !== BOOKING_STATUSES.PENDING_PAYMENT) {
    return false;
  }
  if (booking.expires_at && new Date(booking.expires_at).getTime() <= nowMs) {
    return false;
  }
  return Boolean(
    booking.payment_url &&
      booking.payment_session_status !== 'failed' &&
      booking.payment_session_status !== 'expired' &&
      booking.payment_expires_at &&
      new Date(booking.payment_expires_at).getTime() > nowMs,
  );
}

async function handleOrphanedPaymentSession({
  bookingId,
  session,
  latestStatus,
  paymentClient,
  requestId,
}) {
  logger.warn(
    {
      requestId,
      bookingId,
      sessionId: session?.sessionId ?? null,
      bookingStatus: latestStatus ?? 'missing',
    },
    'Không gắn phiên thanh toán vừa tạo vì trạng thái đơn đã thay đổi trong lúc gọi Payment Service',
  );

  // Payment Service hiện chưa có endpoint void/cancel session; hỗ trợ hook best-effort nếu về sau bổ sung.
  if (typeof paymentClient?.cancelSession === 'function' && session?.sessionId) {
    try {
      await paymentClient.cancelSession({
        sessionId: session.sessionId,
        bookingId,
        requestId,
      });
    } catch (err) {
      logger.warn(
        {
          requestId,
          bookingId,
          sessionId: session.sessionId,
          err: err?.message,
        },
        'Hủy phiên thanh toán mồ côi tại Payment Service thất bại',
      );
    }
  }
}

function dispatchBookingCancelledNotification(notificationClient, payload) {
  if (!notificationClient) {
    return;
  }

  if (typeof notificationClient.enqueueBookingCancelled === 'function') {
    try {
      const queued = notificationClient.enqueueBookingCancelled(payload);
      Promise.resolve(queued?.promise).catch((err) => {
        logger.error(
          { requestId: payload.requestId, bookingId: payload.bookingId, err: err?.message },
          'Gửi email thông báo hủy vé thất bại sau khi đã commit hủy đơn',
        );
      });
    } catch (err) {
      logger.error(
        { requestId: payload.requestId, bookingId: payload.bookingId, err: err?.message },
        'Không thể đưa email thông báo hủy vé vào hàng đợi sau khi đã commit hủy đơn',
      );
    }
    return;
  }

  if (typeof notificationClient.sendBookingCancelled === 'function') {
    setImmediate(() => {
      Promise.resolve()
        .then(() => notificationClient.sendBookingCancelled(payload))
        .catch((err) => {
          logger.error(
            { requestId: payload.requestId, bookingId: payload.bookingId, err: err?.message },
            'Gửi email thông báo hủy vé thất bại sau khi đã commit hủy đơn',
          );
        });
    });
  }
}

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

const BOOKING_ALLOWED_FROM = Object.freeze({
  [BOOKING_STATUSES.CONFIRMED]: [
    BOOKING_STATUSES.PENDING_PAYMENT,
  ],

  [BOOKING_STATUSES.CHECKED_IN]: [
    BOOKING_STATUSES.CONFIRMED,
  ],

  [BOOKING_STATUSES.CANCELLED]: [
    BOOKING_STATUSES.PENDING_PAYMENT,
    BOOKING_STATUSES.CONFIRMED,
  ],

  [BOOKING_STATUSES.EXPIRED]: [
    BOOKING_STATUSES.PENDING_PAYMENT,
  ],
});

/**
 * Chuyển trạng thái Booking duy nhất.
 *
 * Mọi thay đổi trạng thái phải đi qua hàm này.
 * Việc kiểm tra trạng thái nguồn được thực hiện
 * ngay trong câu UPDATE để tránh race condition.
 */
export async function applyBookingTransition(
  trx,
  {
    bookingId,
    to,
    actor = 'system',
    allowedFromStatuses = null,
    now = new Date(),
  },
) {
  const permittedFrom = BOOKING_ALLOWED_FROM[to];

  if (
    !bookingId ||
    !permittedFrom ||
    typeof actor !== 'string' ||
    !actor.trim()
  ) {
    return null;
  }

  // Caller chỉ được thu hẹp trạng thái nguồn,
  // không được mở rộng transition ngoài chính sách.
  const allowedFrom = allowedFromStatuses
    ? permittedFrom.filter((status) =>
        allowedFromStatuses.includes(status),
      )
    : permittedFrom;

  if (allowedFrom.length === 0) {
    return null;
  }

  const updateFields = {
    status: to,
    updated_at: now,
  };

  if (to === BOOKING_STATUSES.CANCELLED) {
    updateFields.cancelled_at = now;
  }

  if (to === BOOKING_STATUSES.CHECKED_IN) {
    updateFields.checked_in_at = now;
  }

  const [updated] = await trx('bookings')
    .where({ id: bookingId })
    .whereIn('status', allowedFrom)
    .update(updateFields)
    .returning('*');

  if (!updated) {
    return null;
  }

  // Hủy hoặc hết hạn phải giải phóng ghế
  // trong cùng transaction.
  if (
    to === BOOKING_STATUSES.CANCELLED ||
    to === BOOKING_STATUSES.EXPIRED
  ) {
    await trx('booking_seats')
      .where({
        booking_id: bookingId,
        active: true,
      })
      .update({
        active: false,
      });
  }

  return updated;
}


/**
 * Đọc mốc thời gian hiện tại của PostgreSQL (statement_timestamp) sau khi đã khóa hàng.
 */
async function getTransactionNow(trx) {
  if (typeof trx?.raw === 'function') {
    const result = await trx.raw('SELECT statement_timestamp() AS now');
    const dbNow = result?.rows?.[0]?.now;
    if (dbNow) {
      return new Date(dbNow);
    }
  }
  return new Date();
}

function capPaymentExpiresAt(sessionExpiresAt, bookingExpiresAt) {
  const bookingMs =
    bookingExpiresAt instanceof Date
      ? bookingExpiresAt.getTime()
      : new Date(bookingExpiresAt).getTime();
  if (!sessionExpiresAt) {
    return new Date(bookingMs).toISOString();
  }
  const sessionMs = new Date(sessionExpiresAt).getTime();
  if (!Number.isFinite(sessionMs)) {
    return new Date(bookingMs).toISOString();
  }
  return new Date(Math.min(sessionMs, bookingMs)).toISOString();
}

async function updateBookingPaymentSessionOutcome(
  trx,
  { bookingId, sessionId = null, now = new Date(), paymentSessionStatus },
) {
  if (!bookingId) return null;

  const query = trx('bookings').where({
    id: bookingId,
    status: BOOKING_STATUSES.PENDING_PAYMENT,
  });

  if (sessionId) {
    query.where((builder) => {
      builder.where('payment_session_id', sessionId).orWhereNull('payment_session_id');
    });
  }

  const [updated] = await query
    .update({
      payment_session_status: paymentSessionStatus,
      payment_url: null,
      payment_expires_at: null,
      updated_at: now,
    })
    .returning('*');

  return updated || null;
}

/**
 * Đánh dấu phiên thanh toán hiện tại đã thất bại (gọi từ Webhook payment.failed trong cùng transaction).
 * Giữ nguyên bookings.status = 'pending_payment' để khách có thể tạo phiên mới khi đơn còn hạn,
 * đồng thời xóa payment_url/payment_expires_at để POST /bookings/:id/payment-sessions không tái sử dụng link lỗi.
 */
export async function markBookingPaymentSessionFailed(
  trx,
  { bookingId, sessionId = null, now = new Date() },
) {
  return updateBookingPaymentSessionOutcome(trx, {
    bookingId,
    sessionId,
    now,
    paymentSessionStatus: 'failed',
  });
}

/**
 * Đánh dấu phiên thanh toán hiện tại đã hết hạn (gọi từ Webhook payment.expired trong cùng transaction).
 * Giữ nguyên bookings.status = 'pending_payment' để job hết hạn xử lý theo grace period.
 */
export async function markBookingPaymentSessionExpired(
  trx,
  { bookingId, sessionId = null, now = new Date() },
) {
  return updateBookingPaymentSessionOutcome(trx, {
    bookingId,
    sessionId,
    now,
    paymentSessionStatus: 'expired',
  });
}

/**
 * Đồng bộ trạng thái/ID phiên thanh toán trên bookings sau khi transition trạng thái đơn từ webhook.
 */
export async function syncBookingPaymentSessionAfterTransition(
  trx,
  { bookingId, updated, to, sessionId = null, now = new Date() },
) {
  if (!updated) return;

  const nextSessionStatus =
    to === BOOKING_STATUSES.CONFIRMED
      ? 'succeeded'
      : to === BOOKING_STATUSES.EXPIRED
        ? 'expired'
        : null;

  if (!nextSessionStatus) return;

  const sessionUpdate = trx('bookings').where({ id: bookingId });
  if (sessionId) {
    sessionUpdate.where((builder) => {
      builder.where('payment_session_id', sessionId).orWhereNull('payment_session_id');
    });
  }

  await sessionUpdate.update({
    payment_session_status: nextSessionStatus,
    ...(sessionId && !updated.payment_session_id
      ? { payment_session_id: sessionId }
      : {}),
    updated_at: now,
  });
}

export function createBookingModel(
  connection = db,
  {
    paymentTtlSeconds = BOOKING_PAYMENT_TTL_SECONDS,
    expiryBufferSeconds = BOOKING_EXPIRY_BUFFER_SECONDS,
    cancelMinMinutes = BOOKING_CANCEL_MIN_MINUTES,
    bookingCodeGenerator = generateBookingCode,
  } = {},
) {
  const paymentSessionQueues = new Map();

  function withBookingPaymentLock(bookingId, task) {
    const key = String(bookingId);
    const previous = paymentSessionQueues.get(key) ?? Promise.resolve();
    const current = previous.catch(() => {}).then(() => task());
    const cleanup = current.catch(() => {}).finally(() => {
      if (paymentSessionQueues.get(key) === cleanup) {
        paymentSessionQueues.delete(key);
      }
    });
    paymentSessionQueues.set(key, cleanup);
    return current;
  }
  function evaluateCancelEligibility(booking, showtimeStartsAt, now = new Date()) {
    if (booking.status === BOOKING_STATUSES.CANCELLED) {
      return {
        canCancel: false,
        code: 'BOOKING_ALREADY_CANCELLED',
        reason: 'Đơn đặt vé đã được hủy trước đó',
      };
    }
    if (
      booking.status !== BOOKING_STATUSES.PENDING_PAYMENT &&
      booking.status !== BOOKING_STATUSES.CONFIRMED
    ) {
      return {
        canCancel: false,
        code: 'BOOKING_NOT_CANCELLABLE',
        reason: 'Trạng thái đơn đặt vé hiện tại không cho phép hủy',
      };
    }
    if (hasBlockingPaymentSession(booking)) {
      return {
        canCancel: false,
        code: 'BOOKING_NOT_CANCELLABLE',
        reason:
          'Đơn đang có phiên thanh toán đang chờ xử lý, vui lòng hoàn tất thanh toán hoặc chờ phiên hết hạn',
      };
    }
    const minCutoffMs = cancelMinMinutes * 60 * 1000;
    const startsAtMs = new Date(showtimeStartsAt).getTime();
    if (startsAtMs - now.getTime() < minCutoffMs) {
      return {
        canCancel: false,
        code: 'CANCEL_WINDOW_CLOSED',
        reason: `Chỉ hỗ trợ hủy vé trước giờ chiếu tối thiểu ${cancelMinMinutes} phút`,
      };
    }
    return { canCancel: true, code: null, reason: null };
  }

  function evaluateAdminCancelEligibility(booking, showtimeStartsAt, now = new Date()) {
    if (
      booking.status !== BOOKING_STATUSES.PENDING_PAYMENT &&
      booking.status !== BOOKING_STATUSES.CONFIRMED
    ) {
      return {
        canAdminCancel: false,
        code: 'BOOKING_NOT_CANCELLABLE',
        reason: 'Trạng thái đơn đặt vé hiện tại không cho phép hủy',
      };
    }
    const startsAtMs = new Date(showtimeStartsAt).getTime();
    if (startsAtMs <= now.getTime()) {
      return {
        canAdminCancel: false,
        code: 'SHOWTIME_ALREADY_STARTED',
        reason: 'Suất chiếu đã bắt đầu, không thể hủy đơn đặt vé',
      };
    }
    if (hasBlockingPaymentSessionForAdmin(booking, now)) {
      return {
        canAdminCancel: false,
        code: 'PAYMENT_SESSION_ACTIVE',
        reason:
          'Đơn đang có phiên thanh toán hoạt động hoặc đang khởi tạo, không thể hủy để tránh xung đột thanh toán',
      };
    }
    return { canAdminCancel: true, code: null, reason: null };
  }

  function toIsoOrNull(val) {
    return val ? new Date(val).toISOString() : null;
  }

  async function loadAdminBookingDetailById(trxOrDb, bookingId, { adminCancelReason } = {}) {
    const row = await trxOrDb('bookings as b')
      .join('showtimes as st', 'st.id', 'b.showtime_id')
      .join('movies as m', 'm.id', 'st.movie_id')
      .join('screens as sc', 'sc.id', 'st.screen_id')
      .join('cinemas as c', 'c.id', 'sc.cinema_id')
      .leftJoin('users as u', 'u.id', 'b.user_id')
      .select(
        'b.id as bookingId',
        'b.booking_code as bookingCode',
        'b.user_id as userId',
        'b.status',
        'b.seat_subtotal as seatSubtotal',
        'b.combo_subtotal as comboSubtotal',
        'b.total_amount as totalAmount',
        'b.payment_attempt_count as paymentAttemptCount',
        'b.payment_session_id as paymentSessionId',
        'b.payment_session_status as paymentSessionStatus',
        'b.expires_at as expiresAt',
        'b.cancelled_at as cancelledAt',
        'b.checked_in_at as checkedInAt',
        'b.created_at as createdAt',
        'b.guest_name as guestName',
        'b.guest_email as guestEmail',
        'b.guest_phone as guestPhone',
        'u.full_name as userFullName',
        'u.email as userEmail',
        'u.phone as userPhone',
        'st.id as showtimeId',
        'st.starts_at as startsAt',
        'st.format',
        'm.id as movieId',
        'm.title as movieTitle',
        'c.id as cinemaId',
        'c.name as cinemaName',
        'sc.id as screenId',
        'sc.name as screenName',
      )
      .where('b.id', bookingId)
      .first();

    if (!row) return null;

    const [seats, combos] = await Promise.all([
      trxOrDb('booking_seats as bs')
        .join('seats as s', 's.id', 'bs.seat_id')
        .select(
          's.id',
          's.row_label as rowLabel',
          's.col_number as colNumber',
          's.seat_type as seatType',
          'bs.seat_price as seatPrice',
        )
        .where('bs.booking_id', bookingId)
        .orderBy('s.row_label', 'asc')
        .orderBy('s.col_number', 'asc'),
      trxOrDb('booking_combos as bc')
        .join('combos as cb', 'cb.id', 'bc.combo_id')
        .select(
          'bc.combo_id as comboId',
          'cb.name',
          'bc.quantity',
          'bc.unit_price as unitPrice',
        )
        .where('bc.booking_id', bookingId)
        .orderBy('cb.name', 'asc'),
    ]);

    const seatLabels = seats.map((s) => `${s.rowLabel}${s.colNumber}`);
    const cancelInfo = evaluateAdminCancelEligibility(row, row.startsAt);
    const rawFullName = row.userId ? row.userFullName : row.guestName;
    const rawEmail = row.userId ? row.userEmail : row.guestEmail;
    const rawPhone = row.userId ? row.userPhone : row.guestPhone;

    const detail = {
      bookingId: row.bookingId,
      bookingCode: row.bookingCode,
      status: row.status,
      paymentSessionStatus: row.paymentSessionStatus ?? null,
      seatSubtotal: Number(row.seatSubtotal),
      comboSubtotal: Number(row.comboSubtotal),
      totalAmount: Number(row.totalAmount),
      createdAt: toIsoOrNull(row.createdAt),
      expiresAt: toIsoOrNull(row.expiresAt),
      cancelledAt: toIsoOrNull(row.cancelledAt),
      checkedInAt: toIsoOrNull(row.checkedInAt),
      canAdminCancel: cancelInfo.canAdminCancel,
      seatCount: seatLabels.length,
      seatLabels,
      customer: {
        fullName: rawFullName ?? '',
        email: rawEmail ?? '',
        phone: rawPhone ?? '',
      },
      showtime: {
        id: row.showtimeId,
        movieId: row.movieId,
        movieTitle: row.movieTitle,
        cinemaId: row.cinemaId,
        cinemaName: row.cinemaName,
        screenId: row.screenId,
        screenName: row.screenName,
        startsAt: toIsoOrNull(row.startsAt),
        format: row.format,
      },
      seats: seats.map((s) => ({
        id: s.id,
        rowLabel: s.rowLabel,
        colNumber: Number(s.colNumber),
        seatType: s.seatType,
        seatPrice: Number(s.seatPrice),
      })),
      combos: combos.map((c) => ({
        comboId: c.comboId,
        name: c.name,
        quantity: Number(c.quantity),
        unitPrice: Number(c.unitPrice),
      })),
    };

    if (adminCancelReason !== undefined) {
      detail.adminCancelReason = adminCancelReason;
    }

    return detail;
  }

  async function loadBookingDetailById(trxOrDb, bookingId, { maskPii = false } = {}) {
    const row = await trxOrDb('bookings as b')
      .join('showtimes as st', 'st.id', 'b.showtime_id')
      .join('movies as m', 'm.id', 'st.movie_id')
      .join('screens as sc', 'sc.id', 'st.screen_id')
      .join('cinemas as c', 'c.id', 'sc.cinema_id')
      .leftJoin('users as u', 'u.id', 'b.user_id')
      .select(
        'b.id as bookingId',
        'b.booking_code as bookingCode',
        'b.user_id as userId',
        'b.status',
        'b.seat_subtotal as seatSubtotal',
        'b.combo_subtotal as comboSubtotal',
        'b.total_amount as totalAmount',
        'b.payment_session_id as paymentSessionId',
        'b.payment_session_status as paymentSessionStatus',
        'b.payment_url as paymentUrl',
        'b.payment_expires_at as paymentExpiresAt',
        'b.expires_at as expiresAt',
        'b.cancelled_at as cancelledAt',
        'b.checked_in_at as checkedInAt',
        'b.created_at as createdAt',
        'b.guest_name as guestName',
        'b.guest_email as guestEmail',
        'b.guest_phone as guestPhone',
        'u.full_name as userFullName',
        'u.email as userEmail',
        'u.phone as userPhone',
        'st.id as showtimeId',
        'st.starts_at as startsAt',
        'st.ends_at as endsAt',
        'st.format',
        'm.id as movieId',
        'm.title as movieTitle',
        'm.poster_url as posterUrl',
        'c.id as cinemaId',
        'c.name as cinemaName',
        'c.address as cinemaAddress',
        'sc.id as screenId',
        'sc.name as screenName',
      )
      .where('b.id', bookingId)
      .first();

    if (!row) return null;

    const [seats, combos] = await Promise.all([
      trxOrDb('booking_seats as bs')
        .join('seats as s', 's.id', 'bs.seat_id')
        .select(
          's.id',
          's.row_label as rowLabel',
          's.col_number as colNumber',
          's.seat_type as seatType',
          'bs.seat_price as seatPrice',
        )
        .where('bs.booking_id', bookingId)
        .orderBy('s.row_label', 'asc')
        .orderBy('s.col_number', 'asc'),
      trxOrDb('booking_combos as bc')
        .join('combos as cb', 'cb.id', 'bc.combo_id')
        .select(
          'bc.combo_id as comboId',
          'cb.name',
          'bc.quantity',
          'bc.unit_price as unitPrice',
        )
        .where('bc.booking_id', bookingId)
        .orderBy('cb.name', 'asc'),
    ]);

    const cancelInfo = evaluateCancelEligibility(
      {
        status: row.status,
        paymentSessionId: row.paymentSessionId,
        paymentSessionStatus: row.paymentSessionStatus,
      },
      row.startsAt,
    );
    const rawFullName = row.userId ? row.userFullName : row.guestName;
    const rawEmail = row.userId ? row.userEmail : row.guestEmail;
    const rawPhone = row.userId ? row.userPhone : row.guestPhone;

    const isPayable =
      row.status === BOOKING_STATUSES.PENDING_PAYMENT &&
      row.paymentSessionStatus !== 'failed' &&
      row.paymentSessionStatus !== 'expired' &&
      Boolean(row.paymentExpiresAt) &&
      new Date(row.paymentExpiresAt).getTime() > Date.now();
    const hasTicketQr =
      row.status === BOOKING_STATUSES.CONFIRMED || row.status === BOOKING_STATUSES.CHECKED_IN;

    return {
      bookingId: row.bookingId,
      bookingCode: row.bookingCode,
      status: row.status,
      seatSubtotal: Number(row.seatSubtotal),
      comboSubtotal: Number(row.comboSubtotal),
      totalAmount: Number(row.totalAmount),
      paymentUrl: isPayable ? row.paymentUrl ?? null : null,
      paymentExpiresAt: isPayable ? toIsoOrNull(row.paymentExpiresAt) : null,
      expiresAt: toIsoOrNull(row.expiresAt),
      cancelledAt: toIsoOrNull(row.cancelledAt),
      checkedInAt: toIsoOrNull(row.checkedInAt),
      createdAt: toIsoOrNull(row.createdAt),
      canCancel: cancelInfo.canCancel,
      cancelPolicyReason: cancelInfo.reason,
      qrPayload: hasTicketQr ? row.bookingCode : null,
      showtime: {
        id: row.showtimeId,
        movieId: row.movieId,
        movieTitle: row.movieTitle,
        posterUrl: row.posterUrl ?? null,
        cinemaId: row.cinemaId,
        cinemaName: row.cinemaName,
        cinemaAddress: row.cinemaAddress,
        screenId: row.screenId,
        screenName: row.screenName,
        startsAt: toIsoOrNull(row.startsAt),
        endsAt: toIsoOrNull(row.endsAt),
        format: row.format,
      },
      customer: maskPii
        ? {
            fullName: maskFullName(rawFullName),
            email: maskEmail(rawEmail),
            phone: maskPhone(rawPhone),
          }
        : {
            fullName: rawFullName ?? '',
            email: rawEmail ?? '',
            phone: rawPhone ?? '',
          },
      seats: seats.map((s) => ({
        id: s.id,
        rowLabel: s.rowLabel,
        colNumber: Number(s.colNumber),
        seatType: s.seatType,
        seatPrice: Number(s.seatPrice),
      })),
      combos: combos.map((c) => ({
        comboId: c.comboId,
        name: c.name,
        quantity: Number(c.quantity),
        unitPrice: Number(c.unitPrice),
      })),
    };
  }

  return {
    async findBookingByCodeForStaff(bookingCode) {
      const normalizedCode = String(bookingCode ?? '').trim().toUpperCase();
      const row = await connection('bookings as b')
        .join('showtimes as st', 'st.id', 'b.showtime_id')
        .join('screens as sc', 'sc.id', 'st.screen_id')
        .join('cinemas as c', 'c.id', 'sc.cinema_id')
        .join('movies as m', 'm.id', 'st.movie_id')
        .leftJoin('users as u', 'u.id', 'b.user_id')
        .select(
          'b.id as bookingId',
          'b.booking_code as bookingCode',
          'b.status',
          'b.checked_in_at as checkedInAt',
          'b.showtime_id as showtimeId',
          'c.id as cinemaId',
          'c.name as cinemaName',
          'sc.name as screenName',
          'm.title as movieTitle',
          'st.starts_at as startsAt',
          'st.format',
          connection.raw('COALESCE(u.full_name, b.guest_name) as customerName'),
        )
        .where('b.booking_code', normalizedCode)
        .first();
      if (!row) return null;

      const seats = await connection('booking_seats as bs')
        .join('seats as s', 's.id', 'bs.seat_id')
        .select('s.row_label as rowLabel', 's.col_number as colNumber')
        .where({ 'bs.booking_id': row.bookingId, 'bs.active': true })
        .orderBy('s.row_label')
        .orderBy('s.col_number');

      return {
        bookingId: row.bookingId,
        bookingCode: row.bookingCode,
        status: row.status,
        checkedInAt: toIsoOrNull(row.checkedInAt),
        customerName: row.customerName,
        cinemaId: row.cinemaId,
        showtimeId: row.showtimeId,
        showtime: {
          movieTitle: row.movieTitle,
          cinemaName: row.cinemaName,
          screenName: row.screenName,
          startsAt: toIsoOrNull(row.startsAt),
          format: row.format,
        },
        seats: seats.map((seat) => ({
          rowLabel: seat.rowLabel,
          colNumber: Number(seat.colNumber),
          label: `${seat.rowLabel}${seat.colNumber}`,
        })),
      };
    },

    async findCinemaIdForShowtime(showtimeId) {
      const row = await connection('showtimes as st')
        .join('screens as sc', 'sc.id', 'st.screen_id')
        .join('cinemas as c', 'c.id', 'sc.cinema_id')
        .select('c.id as cinemaId')
        .where('st.id', showtimeId)
        .first();
      return row?.cinemaId ?? null;
    },

    async listUpcomingShowtimesForStaff(cinemaIds, { includeAll = false } = {}) {
      const query = connection('showtimes as st')
        .join('screens as sc', 'sc.id', 'st.screen_id')
        .join('cinemas as c', 'c.id', 'sc.cinema_id')
        .join('movies as m', 'm.id', 'st.movie_id')
        .select(
          'st.id as showtimeId',
          'st.starts_at as startsAt',
          'st.format',
          'c.id as cinemaId',
          'c.name as cinemaName',
          'sc.name as screenName',
          'm.title as movieTitle',
        )
        .whereIn('st.status', ['on_sale', 'started'])
        .where('st.ends_at', '>', connection.fn.now())
        .where('c.is_active', true)
        .where('sc.is_active', true)
        .orderBy('st.starts_at')
        .limit(100);
      if (!includeAll) {
        if (!cinemaIds?.length) return [];
        query.whereIn('c.id', cinemaIds);
      }
      const rows = await query;
      return rows.map((row) => ({
        id: row.showtimeId,
        movieTitle: row.movieTitle,
        cinemaId: row.cinemaId,
        cinemaName: row.cinemaName,
        screenName: row.screenName,
        startsAt: toIsoOrNull(row.startsAt),
        format: row.format,
      }));
    },

    async listShowtimeAudienceForStaff(showtimeId) {
      const showtime = await connection('showtimes as st')
        .join('screens as sc', 'sc.id', 'st.screen_id')
        .join('cinemas as c', 'c.id', 'sc.cinema_id')
        .join('movies as m', 'm.id', 'st.movie_id')
        .select(
          'st.id as showtimeId',
          'st.starts_at as startsAt',
          'st.format',
          'c.id as cinemaId',
          'c.name as cinemaName',
          'sc.name as screenName',
          'm.title as movieTitle',
        )
        .where('st.id', showtimeId)
        .first();
      if (!showtime) return null;

      const rows = await connection('bookings as b')
        .leftJoin('users as u', 'u.id', 'b.user_id')
        .select(
          'b.id as bookingId',
          'b.booking_code as bookingCode',
          'b.status',
          'b.checked_in_at as checkedInAt',
          connection.raw('COALESCE(u.full_name, b.guest_name) as customerName'),
        )
        .where('b.showtime_id', showtimeId)
        .whereIn('b.status', [BOOKING_STATUSES.CONFIRMED, BOOKING_STATUSES.CHECKED_IN])
        .orderBy('b.booking_code');

      const seats = rows.length
        ? await connection('booking_seats as bs')
            .join('seats as s', 's.id', 'bs.seat_id')
            .select('bs.booking_id as bookingId', 's.row_label as rowLabel', 's.col_number as colNumber')
            .whereIn('bs.booking_id', rows.map((row) => row.bookingId))
            .where('bs.active', true)
            .orderBy('s.row_label')
            .orderBy('s.col_number')
        : [];
      const seatMap = new Map();
      for (const seat of seats) {
        if (!seatMap.has(seat.bookingId)) seatMap.set(seat.bookingId, []);
        seatMap.get(seat.bookingId).push(`${seat.rowLabel}${seat.colNumber}`);
      }

      return {
        showtime: {
          id: showtime.showtimeId,
          movieTitle: showtime.movieTitle,
          cinemaName: showtime.cinemaName,
          screenName: showtime.screenName,
          startsAt: toIsoOrNull(showtime.startsAt),
          format: showtime.format,
        },
        audience: rows.map((row) => ({
          bookingId: row.bookingId,
          bookingCode: row.bookingCode,
          customerName: row.customerName,
          status: row.status,
          checkedInAt: toIsoOrNull(row.checkedInAt),
          seats: seatMap.get(row.bookingId) ?? [],
        })),
      };
    },

    async checkInBooking({ bookingId, actor = 'staff' }) {
      return connection.transaction(async (trx) => {
        const updated = await applyBookingTransition(trx, {
          bookingId,
          to: BOOKING_STATUSES.CHECKED_IN,
          actor,
          allowedFromStatuses: [BOOKING_STATUSES.CONFIRMED],
        });
        if (!updated) return null;
        const detail = await loadBookingDetailById(trx, bookingId, { maskPii: false });
        return {
          bookingId: detail.bookingId,
          bookingCode: detail.bookingCode,
          status: detail.status,
          checkedInAt: detail.checkedInAt,
          qrPayload: detail.qrPayload,
          seats: detail.seats.map((seat) => `${seat.rowLabel}${seat.colNumber}`),
          showtime: detail.showtime,
        };
      });
    },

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

        // Lấy thời gian sau khi đã giữ đủ khóa DB để kiểm tra hạn chính xác.
        const now = await getTransactionNow(trx);
        const paymentDeadline = new Date(now.getTime() + paymentTtlSeconds * 1000);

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
          const bookingCode = bookingCodeGenerator();
          try {
            const insertBooking = (targetTrx) =>
              targetTrx('bookings')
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
                  payment_attempt_count: 1,
                  expires_at: paymentDeadline,
                })
                .returning('*');

            // Bọc trong SAVEPOINT (nested transaction) để lỗi 23505 trùng booking_code
            // không làm hủy cả transaction PostgreSQL (lỗi 25P02 ở lần thử kế tiếp).
            const [inserted] =
              typeof trx.transaction === 'function'
                ? await trx.transaction(insertBooking)
                : await insertBooking(trx);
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

        const initialHeaders = {
          Location: `/api/v1/bookings/${createdBooking.id}`,
          'Cache-Control': 'no-store',
        };

        // Ghi kết quả 201 ban đầu vào bảng idempotency_keys trong cùng transaction tạo đơn.
        if (idempotency?.record) {
          await idempotency.record(trx, {
            status: 201,
            body: { data: initialData },
            headers: initialHeaders,
          });
        }

        return {
          initialData,
          initialHeaders,
          bookingExpiresAt: paymentDeadline,
        };
      });

      return withBookingPaymentLock(txResult.initialData.bookingId, async () => {
        const session = await paymentClient?.createSession({
          bookingId: txResult.initialData.bookingId,
          bookingCode: txResult.initialData.bookingCode,
          amount: txResult.initialData.totalAmount,
          expiresAt: txResult.bookingExpiresAt,
          idempotencyKey: createPaymentIdempotencyKey(txResult.initialData.bookingId, 1),
          requestId,
        });

        if (!session?.paymentUrl) {
          return txResult.initialData;
        }

        const paymentExpiresAtIso = capPaymentExpiresAt(
          session.expiresAt,
          txResult.bookingExpiresAt,
        );

        const [updatedRow] = await connection('bookings')
          .where({
            id: txResult.initialData.bookingId,
            status: BOOKING_STATUSES.PENDING_PAYMENT,
            payment_attempt_count: 1,
          })
          .whereNull('payment_session_id')
          .update({
            payment_session_id: session.sessionId,
            payment_session_status: 'pending',
            payment_url: session.paymentUrl,
            payment_expires_at: new Date(paymentExpiresAtIso),
            updated_at: new Date(),
          })
          .returning(['id', 'status', 'payment_url', 'payment_expires_at']);

        if (!updatedRow) {
          const latest = await connection('bookings')
            .select(
              'id',
              'status',
              'expires_at',
              'payment_session_status',
              'payment_url',
              'payment_expires_at',
            )
            .where({ id: txResult.initialData.bookingId })
            .first();

          if (hasReusablePaymentSession(latest)) {
            return {
              ...txResult.initialData,
              paymentUrl: latest.payment_url,
              paymentExpiresAt: new Date(latest.payment_expires_at).toISOString(),
            };
          }

          await handleOrphanedPaymentSession({
            bookingId: txResult.initialData.bookingId,
            session,
            latestStatus: latest?.status,
            paymentClient,
            requestId,
          });

          return {
            ...txResult.initialData,
            status: latest?.status ?? txResult.initialData.status,
            paymentUrl: null,
            paymentExpiresAt: null,
          };
        }

        return {
          ...txResult.initialData,
          paymentUrl: updatedRow.payment_url,
          paymentExpiresAt: new Date(updatedRow.payment_expires_at).toISOString(),
        };
      });
    },

    async createOrReusePaymentSession({ bookingId, actor, contact, paymentClient, requestId }) {
      const bookingSummary = await connection('bookings')
        .select('id', 'showtime_id', 'user_id', 'guest_email', 'guest_phone')
        .where({ id: bookingId })
        .first();

      if (!bookingSummary) {
        throw new AppError(404, 'BOOKING_NOT_FOUND', 'Không tìm thấy đơn đặt vé');
      }

      const isCustomerOwner = actor.type === 'customer' && bookingSummary.user_id === actor.userId;
      const isGuestOwner = Boolean(contact) && matchesGuestBookingContact(bookingSummary, contact);

      if (!isCustomerOwner && !isGuestOwner) {
        throw new AppError(404, 'BOOKING_NOT_FOUND', 'Không tìm thấy đơn đặt vé');
      }

      return withBookingPaymentLock(bookingId, async () => {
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

          // Lấy thời gian sau khi đã khóa DB để kiểm tra hạn đơn, hạn phiên và giờ chiếu chính xác.
          const now = await getTransactionNow(trx);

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
            booking.payment_session_status !== 'failed' &&
            booking.payment_session_status !== 'expired' &&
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

          // Lần đầu từ POST /bookings chưa lưu được phiên (payment_session_id = null, chưa failed/expired, attempt >= 1) thì retry cùng attempt cũ;
          // nếu phiên cũ đã tồn tại và hết hạn/thất bại thì tăng attemptNumber để sinh UUID v5 mới theo hợp đồng Nguyên.
          const currentAttempt = Number(booking.payment_attempt_count ?? 0);
          const isInitialUncreatedAttempt =
            !booking.payment_session_id &&
            booking.payment_session_status !== 'failed' &&
            booking.payment_session_status !== 'expired' &&
            currentAttempt >= 1;
          const attemptNumber = isInitialUncreatedAttempt ? currentAttempt : currentAttempt + 1;

          if (
            attemptNumber !== currentAttempt ||
            booking.payment_url ||
            booking.payment_session_id ||
            booking.payment_session_status
          ) {
            await trx('bookings')
              .where({ id: booking.id })
              .update({
                payment_attempt_count: attemptNumber,
                payment_session_id: null,
                payment_session_status: null,
                payment_url: null,
                payment_expires_at: null,
                updated_at: now,
              });
          }

          return {
            reused: false,
            bookingId: booking.id,
            bookingCode: booking.booking_code,
            totalAmount: Number(booking.total_amount),
            attemptNumber,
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
          idempotencyKey: createPaymentIdempotencyKey(txCheck.bookingId, txCheck.attemptNumber),
          requestId,
        });

        if (!session?.paymentUrl) {
          throw new AppError(
            502,
            'PAYMENT_SERVICE_UNAVAILABLE',
            'Không thể khởi tạo phiên thanh toán, vui lòng thử lại sau',
          );
        }

        const paymentExpiresAtIso = capPaymentExpiresAt(session.expiresAt, txCheck.expiresAt);

        const [updatedRow] = await connection('bookings')
          .where({
            id: txCheck.bookingId,
            status: BOOKING_STATUSES.PENDING_PAYMENT,
            payment_attempt_count: txCheck.attemptNumber,
          })
          .whereNull('payment_session_id')
          .update({
            payment_session_id: session.sessionId,
            payment_session_status: 'pending',
            payment_url: session.paymentUrl,
            payment_expires_at: new Date(paymentExpiresAtIso),
            updated_at: new Date(),
          })
          .returning(['id', 'payment_url', 'payment_expires_at']);

        if (!updatedRow) {
          const latest = await connection('bookings')
            .select(
              'id',
              'status',
              'expires_at',
              'payment_session_status',
              'payment_url',
              'payment_expires_at',
            )
            .where({ id: txCheck.bookingId })
            .first();

          if (hasReusablePaymentSession(latest)) {
            return {
              created: false,
              data: {
                bookingId: latest.id,
                paymentUrl: latest.payment_url,
                paymentExpiresAt: new Date(latest.payment_expires_at).toISOString(),
              },
            };
          }

          await handleOrphanedPaymentSession({
            bookingId: txCheck.bookingId,
            session,
            latestStatus: latest?.status,
            paymentClient,
            requestId,
          });

          if (!latest) {
            throw new AppError(404, 'BOOKING_NOT_FOUND', 'Không tìm thấy đơn đặt vé');
          }

          if (
            latest.status === BOOKING_STATUSES.EXPIRED ||
            (latest.expires_at && new Date(latest.expires_at).getTime() <= Date.now())
          ) {
            throw new AppError(409, 'BOOKING_EXPIRED', 'Đơn đặt vé đã hết hạn thanh toán');
          }

          throw new AppError(
            409,
            'BOOKING_NOT_PAYABLE',
            'Đơn đặt vé không còn ở trạng thái chờ thanh toán',
          );
        }

        return {
          created: true,
          data: {
            bookingId: updatedRow.id,
            paymentUrl: updatedRow.payment_url,
            paymentExpiresAt: new Date(updatedRow.payment_expires_at).toISOString(),
          },
        };
      });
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
            to: BOOKING_STATUSES.EXPIRED,
            actor: 'system',
            now,
          });
          if (updated) {
            expiredCount += 1;
          }
        }
        return expiredCount;
      });
    },

    async lookupBooking({ actor, bookingCode, contact }) {
      if (actor.type === 'guest' && !contact) {
        throw new AppError(
          422,
          'VALIDATION_ERROR',
          'Vui lòng nhập email hoặc số điện thoại để tra cứu vé',
          {
            fieldErrors: { contact: ['Vui lòng nhập email hoặc số điện thoại'] },
            formErrors: [],
          },
        );
      }

      const normalizedCode = String(bookingCode ?? '').trim().toUpperCase();
      const booking = await connection('bookings')
        .select('id', 'user_id', 'guest_email', 'guest_phone')
        .where('booking_code', normalizedCode)
        .first();

      if (!booking) {
        throw new AppError(404, 'BOOKING_NOT_FOUND', 'Không tìm thấy đơn đặt vé phù hợp');
      }

      const isCustomerOwner =
        actor.type === 'customer' &&
        booking.user_id === actor.userId;

      const isGuestOwner =
        Boolean(contact) &&
        matchesGuestBookingContact(booking, contact);

      if (!isCustomerOwner && !isGuestOwner) {
        throw new AppError(
          404,
          'BOOKING_NOT_FOUND',
          'Không tìm thấy đơn đặt vé phù hợp',
        );
      }

      return loadBookingDetailById(connection, booking.id, {
        maskPii: !isCustomerOwner,
      });
    },

    async cancelBooking({ bookingId, actor, contact, notificationClient, requestId }) {
      if (actor.type === 'guest' && !contact) {
        throw new AppError(
          422,
          'VALIDATION_ERROR',
          'Khách vãng lai cần nhập email hoặc số điện thoại để xác nhận hủy vé',
          {
            fieldErrors: { contact: ['Vui lòng nhập email hoặc số điện thoại'] },
            formErrors: [],
          },
        );
      }

      const summary = await connection('bookings')
        .select('id', 'showtime_id', 'user_id', 'guest_email', 'guest_phone')
        .where({ id: bookingId })
        .first();

      if (!summary) {
        throw new AppError(404, 'BOOKING_NOT_FOUND', 'Không tìm thấy đơn đặt vé');
      }

      const isCustomerOwner = actor.type === 'customer' && summary.user_id === actor.userId;
      const isGuestOwner = Boolean(contact) && matchesGuestBookingContact(summary, contact);

      if (!isCustomerOwner && !isGuestOwner) {
        throw new AppError(404, 'BOOKING_NOT_FOUND', 'Không tìm thấy đơn đặt vé');
      }

      const txResult = await connection.transaction(async (trx) => {
        const showtime = await trx('showtimes')
          .where({ id: summary.showtime_id })
          .forUpdate()
          .first();

        const booking = await trx('bookings').where({ id: bookingId }).forUpdate().first();
        if (!booking || !showtime) {
          throw new AppError(404, 'BOOKING_NOT_FOUND', 'Không tìm thấy đơn đặt vé');
        }

        const now = await getTransactionNow(trx);
        const eligibility = evaluateCancelEligibility(booking, showtime.starts_at, now);
        if (!eligibility.canCancel) {
          throw new AppError(409, eligibility.code, eligibility.reason);
        }

        const previousStatus = booking.status;
        const transitioned = await applyBookingTransition(trx, {
          bookingId: booking.id,
          to: BOOKING_STATUSES.CANCELLED,
          actor: actor.type,
          now,
        });

        if (!transitioned) {
          throw new AppError(
            409,
            'BOOKING_NOT_CANCELLABLE',
            'Trạng thái đơn đặt vé đã thay đổi, không thể hủy.',
          );
        }

        const detail = await loadBookingDetailById(trx, booking.id, {
          maskPii: !isCustomerOwner,
        });

        let emailRecipient = null;
        if (previousStatus === BOOKING_STATUSES.CONFIRMED) {
          if (booking.user_id) {
            const owner = await trx('users')
              .select('email', 'full_name')
              .where({ id: booking.user_id })
              .first();
            if (owner?.email) {
              emailRecipient = { to: owner.email, fullName: owner.full_name };
            }
          } else if (booking.guest_email) {
            emailRecipient = { to: booking.guest_email, fullName: booking.guest_name };
          }
        }

        return { detail, emailRecipient };
      });


      if (txResult.emailRecipient) {
        dispatchBookingCancelledNotification(notificationClient, {
          bookingId: txResult.detail.bookingId,
          to: txResult.emailRecipient.to,
          data: {
            fullName: txResult.emailRecipient.fullName,
            bookingCode: txResult.detail.bookingCode,
            movieTitle: txResult.detail.showtime.movieTitle,
            startsAt: txResult.detail.showtime.startsAt,
            seats: txResult.detail.seats.map((seat) => `${seat.rowLabel}${seat.colNumber}`),
            cancelledAt: txResult.detail.cancelledAt,
          },
          requestId,
        });
      }

      return txResult.detail;
    },

    async listCustomerBookings({ userId, page = 1, pageSize = 10, status }) {
      const applyFilter = (query) => {
        query.where('b.user_id', userId);
        if (status) {
          query.where('b.status', status);
        }
      };

      const [rows, countRow] = await Promise.all([
        connection('bookings as b')
          .join('showtimes as st', 'st.id', 'b.showtime_id')
          .join('movies as m', 'm.id', 'st.movie_id')
          .join('screens as sc', 'sc.id', 'st.screen_id')
          .join('cinemas as c', 'c.id', 'sc.cinema_id')
          .select(
            'b.id as bookingId',
            'b.booking_code as bookingCode',
            'b.status',
            'b.total_amount as totalAmount',
            'b.payment_session_id as paymentSessionId',
            'b.payment_session_status as paymentSessionStatus',
            'b.created_at as createdAt',
            'b.expires_at as expiresAt',
            'st.id as showtimeId',
            'st.starts_at as startsAt',
            'st.format',
            'm.title as movieTitle',
            'm.poster_url as posterUrl',
            'c.name as cinemaName',
            'sc.name as screenName',
          )
          .modify(applyFilter)
          .orderBy('b.created_at', 'desc')
          .orderBy('b.id', 'desc')
          .limit(pageSize)
          .offset((page - 1) * pageSize),
        connection('bookings as b').modify(applyFilter).count('* as total').first(),
      ]);

      const bookingIds = rows.map((r) => r.bookingId);
      const seatRows =
        bookingIds.length > 0
          ? await connection('booking_seats as bs')
              .join('seats as s', 's.id', 'bs.seat_id')
              .select('bs.booking_id as bookingId', 's.row_label as rowLabel', 's.col_number as colNumber')
              .whereIn('bs.booking_id', bookingIds)
              .orderBy('s.row_label', 'asc')
              .orderBy('s.col_number', 'asc')
          : [];

      const seatMap = new Map();
      for (const s of seatRows) {
        if (!seatMap.has(s.bookingId)) seatMap.set(s.bookingId, []);
        seatMap.get(s.bookingId).push(`${s.rowLabel}${s.colNumber}`);
      }

      const data = rows.map((row) => {
        const labels = seatMap.get(row.bookingId) ?? [];
        const cancelInfo = evaluateCancelEligibility(
          {
            status: row.status,
            paymentSessionId: row.paymentSessionId,
            paymentSessionStatus: row.paymentSessionStatus,
          },
          row.startsAt,
        );
        return {
          bookingId: row.bookingId,
          bookingCode: row.bookingCode,
          status: row.status,
          totalAmount: Number(row.totalAmount),
          createdAt: toIsoOrNull(row.createdAt),
          expiresAt: toIsoOrNull(row.expiresAt),
          canCancel: cancelInfo.canCancel,
          seatCount: labels.length,
          seatLabels: labels,
          showtime: {
            id: row.showtimeId,
            movieTitle: row.movieTitle,
            posterUrl: row.posterUrl ?? null,
            cinemaName: row.cinemaName,
            screenName: row.screenName,
            startsAt: toIsoOrNull(row.startsAt),
            format: row.format,
          },
        };
      });

      const total = Number(countRow?.total ?? 0);
      return {
        data,
        pagination: {
          page,
          pageSize,
          total,
          totalPages: Math.ceil(total / pageSize),
        },
      };
    },

    async getCustomerBookingById({ bookingId, userId }) {
      const ownerRow = await connection('bookings')
        .select('id', 'user_id')
        .where({ id: bookingId })
        .first();

      if (!ownerRow || ownerRow.user_id !== userId) {
        throw new AppError(404, 'BOOKING_NOT_FOUND', 'Không tìm thấy đơn đặt vé');
      }

      return loadBookingDetailById(connection, bookingId, { maskPii: false });
    },

    async findCinemaIdForBooking(bookingId) {
      const row = await connection('bookings as b')
        .join('showtimes as st', 'st.id', 'b.showtime_id')
        .join('screens as sc', 'sc.id', 'st.screen_id')
        .select('sc.cinema_id as cinemaId')
        .where('b.id', bookingId)
        .first();
      return row?.cinemaId ?? null;
    },

    async listAdminBookings({
      page = 1,
      pageSize = 10,
      status,
      cinemaId,
      showtimeId,
      q,
      from,
      to,
      scopeCinemaIds = null,
    } = {}) {
      if (scopeCinemaIds !== null) {
        if (!Array.isArray(scopeCinemaIds) || scopeCinemaIds.length === 0) {
          return {
            data: [],
            pagination: { page, pageSize, total: 0, totalPages: 0 },
          };
        }
        if (cinemaId && !scopeCinemaIds.includes(cinemaId)) {
          return {
            data: [],
            pagination: { page, pageSize, total: 0, totalPages: 0 },
          };
        }
      }

      const trimmedQ = typeof q === 'string' ? q.trim() : '';
      const escapedPattern = trimmedQ ? `%${escapeLikePattern(trimmedQ)}%` : null;

      const applyFilters = (query) => {
        if (scopeCinemaIds !== null) {
          query.whereIn('c.id', scopeCinemaIds);
        }
        if (cinemaId) {
          query.where('c.id', cinemaId);
        }
        if (status) {
          query.where('b.status', status);
        }
        if (showtimeId) {
          query.where('b.showtime_id', showtimeId);
        }
        if (from) {
          query.where('b.created_at', '>=', parseVietnamDayStart(from));
        }
        if (to) {
          query.where('b.created_at', '<', parseVietnamNextDayStart(to));
        }
        if (escapedPattern) {
          query.where((builder) => {
            builder
              .whereRaw("b.booking_code ILIKE ? ESCAPE '\\'", [escapedPattern])
              .orWhereRaw("COALESCE(u.email, '') ILIKE ? ESCAPE '\\'", [escapedPattern])
              .orWhereRaw("COALESCE(u.phone, '') ILIKE ? ESCAPE '\\'", [escapedPattern])
              .orWhereRaw("COALESCE(b.guest_email, '') ILIKE ? ESCAPE '\\'", [escapedPattern])
              .orWhereRaw("COALESCE(b.guest_phone, '') ILIKE ? ESCAPE '\\'", [escapedPattern]);
          });
        }
      };

      const baseJoin = () =>
        connection('bookings as b')
          .join('showtimes as st', 'st.id', 'b.showtime_id')
          .join('movies as m', 'm.id', 'st.movie_id')
          .join('screens as sc', 'sc.id', 'st.screen_id')
          .join('cinemas as c', 'c.id', 'sc.cinema_id')
          .leftJoin('users as u', 'u.id', 'b.user_id');

      const [rows, countRow] = await Promise.all([
        baseJoin()
          .select(
            'b.id as bookingId',
            'b.booking_code as bookingCode',
            'b.user_id as userId',
            'b.status',
            'b.total_amount as totalAmount',
            'b.payment_attempt_count as paymentAttemptCount',
            'b.payment_session_id as paymentSessionId',
            'b.payment_session_status as paymentSessionStatus',
            'b.created_at as createdAt',
            'b.expires_at as expiresAt',
            'b.cancelled_at as cancelledAt',
            'b.checked_in_at as checkedInAt',
            'b.guest_name as guestName',
            'b.guest_email as guestEmail',
            'b.guest_phone as guestPhone',
            'u.full_name as userFullName',
            'u.email as userEmail',
            'u.phone as userPhone',
            'st.id as showtimeId',
            'st.starts_at as startsAt',
            'st.format',
            'm.id as movieId',
            'm.title as movieTitle',
            'c.id as cinemaId',
            'c.name as cinemaName',
            'sc.id as screenId',
            'sc.name as screenName',
          )
          .modify(applyFilters)
          .orderBy('b.created_at', 'desc')
          .orderBy('b.id', 'desc')
          .limit(pageSize)
          .offset((page - 1) * pageSize),
        baseJoin().modify(applyFilters).count('* as total').first(),
      ]);

      const bookingIds = rows.map((r) => r.bookingId);
      const seatRows =
        bookingIds.length > 0
          ? await connection('booking_seats as bs')
              .join('seats as s', 's.id', 'bs.seat_id')
              .select('bs.booking_id as bookingId', 's.row_label as rowLabel', 's.col_number as colNumber')
              .whereIn('bs.booking_id', bookingIds)
              .orderBy('s.row_label', 'asc')
              .orderBy('s.col_number', 'asc')
          : [];

      const seatMap = new Map();
      for (const s of seatRows) {
        if (!seatMap.has(s.bookingId)) seatMap.set(s.bookingId, []);
        seatMap.get(s.bookingId).push(`${s.rowLabel}${s.colNumber}`);
      }

      const now = new Date();
      const data = rows.map((row) => {
        const labels = seatMap.get(row.bookingId) ?? [];
        const cancelInfo = evaluateAdminCancelEligibility(row, row.startsAt, now);
        const rawFullName = row.userId ? row.userFullName : row.guestName;
        const rawEmail = row.userId ? row.userEmail : row.guestEmail;
        const rawPhone = row.userId ? row.userPhone : row.guestPhone;

        return {
          bookingId: row.bookingId,
          bookingCode: row.bookingCode,
          status: row.status,
          paymentSessionStatus: row.paymentSessionStatus ?? null,
          totalAmount: Number(row.totalAmount),
          createdAt: toIsoOrNull(row.createdAt),
          expiresAt: toIsoOrNull(row.expiresAt),
          cancelledAt: toIsoOrNull(row.cancelledAt),
          checkedInAt: toIsoOrNull(row.checkedInAt),
          canAdminCancel: cancelInfo.canAdminCancel,
          seatCount: labels.length,
          seatLabels: labels,
          customer: {
            fullName: rawFullName ?? '',
            email: rawEmail ?? '',
            phone: rawPhone ?? '',
          },
          showtime: {
            id: row.showtimeId,
            movieId: row.movieId,
            movieTitle: row.movieTitle,
            cinemaId: row.cinemaId,
            cinemaName: row.cinemaName,
            screenId: row.screenId,
            screenName: row.screenName,
            startsAt: toIsoOrNull(row.startsAt),
            format: row.format,
          },
        };
      });

      const total = Number(countRow?.total ?? 0);
      return {
        data,
        pagination: {
          page,
          pageSize,
          total,
          totalPages: Math.ceil(total / pageSize),
        },
      };
    },

    async getAdminBookingById({ bookingId }) {
      const detail = await loadAdminBookingDetailById(connection, bookingId);
      if (!detail) {
        throw new AppError(404, 'BOOKING_NOT_FOUND', 'Không tìm thấy đơn đặt vé');
      }
      return detail;
    },

    async adminCancelBooking({ bookingId, adminUserId, reason, notificationClient, requestId }) {
      const normalizedReason = String(reason ?? '').trim();

      const summary = await connection('bookings')
        .select('id', 'showtime_id')
        .where({ id: bookingId })
        .first();

      if (!summary) {
        throw new AppError(404, 'BOOKING_NOT_FOUND', 'Không tìm thấy đơn đặt vé');
      }

      const txResult = await withBookingPaymentLock(bookingId, () =>
        connection.transaction(async (trx) => {
          const showtime = await trx('showtimes')
            .where({ id: summary.showtime_id })
            .forUpdate()
            .first();

          const booking = await trx('bookings').where({ id: bookingId }).forUpdate().first();
          if (!booking || !showtime) {
            throw new AppError(404, 'BOOKING_NOT_FOUND', 'Không tìm thấy đơn đặt vé');
          }

          const now = await getTransactionNow(trx);
          const eligibility = evaluateAdminCancelEligibility(booking, showtime.starts_at, now);
          if (!eligibility.canAdminCancel) {
            throw new AppError(409, eligibility.code, eligibility.reason);
          }

          const previousStatus = booking.status;
          const transitioned = await applyBookingTransition(trx, {
            bookingId: booking.id,
            to: BOOKING_STATUSES.CANCELLED,
            actor: `admin:${adminUserId}`,
            now,
          });

          if (!transitioned) {
            throw new AppError(
              409,
              'BOOKING_NOT_CANCELLABLE',
              'Trạng thái đơn đặt vé đã thay đổi, không thể hủy.',
            );
          }

          const detail = await loadAdminBookingDetailById(trx, booking.id, {
            adminCancelReason: normalizedReason,
          });

          let emailRecipient = null;
          if (previousStatus === BOOKING_STATUSES.CONFIRMED) {
            if (booking.user_id) {
              const owner = await trx('users')
                .select('email', 'full_name')
                .where({ id: booking.user_id })
                .first();
              if (owner?.email) {
                emailRecipient = { to: owner.email, fullName: owner.full_name };
              }
            } else if (booking.guest_email) {
              emailRecipient = { to: booking.guest_email, fullName: booking.guest_name };
            }
          }

          return { detail, previousStatus, emailRecipient };
        }),
      );

      logger.info(
        {
          event: 'admin.booking.cancelled',
          requestId,
          actorUserId: adminUserId,
          bookingId: txResult.detail.bookingId,
          bookingCode: txResult.detail.bookingCode,
          previousStatus: txResult.previousStatus,
          reason: normalizedReason,
          cancelledAt: txResult.detail.cancelledAt,
          refunded: false,
        },
        'Admin đã hủy đơn đặt vé (không tự động hoàn tiền)',
      );

      if (txResult.emailRecipient) {
        dispatchBookingCancelledNotification(notificationClient, {
          bookingId: txResult.detail.bookingId,
          to: txResult.emailRecipient.to,
          data: {
            fullName: txResult.emailRecipient.fullName,
            bookingCode: txResult.detail.bookingCode,
            movieTitle: txResult.detail.showtime.movieTitle,
            startsAt: txResult.detail.showtime.startsAt,
            seats: txResult.detail.seats.map((seat) => `${seat.rowLabel}${seat.colNumber}`),
            cancelledAt: txResult.detail.cancelledAt,
          },
          requestId,
        });
      }

      return txResult.detail;
    },
  };
}
