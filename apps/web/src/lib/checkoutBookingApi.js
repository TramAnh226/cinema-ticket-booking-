import {
  bookingLookupSchema,
  guestCheckoutInfoSchema,
  BOOKING_STATUSES,
  seatHoldIdParamsSchema,
} from '@cinema/shared';
import { z } from 'zod';
import { apiFetch, refreshAccessToken } from './apiClient';
import { ownerOf } from './checkoutHoldApi';

// V22 §4. The checkout only consumes the creation receipt, never a paid ticket.
const amount = z.number().int().nonnegative();
const receipt = z.object({
  bookingId: z.uuid(),
  bookingCode: bookingLookupSchema.shape.bookingCode,
  status: z.literal(BOOKING_STATUSES.PENDING_PAYMENT),
  seatSubtotal: amount,
  comboSubtotal: amount,
  totalAmount: amount,
  paymentUrl: z.url().nullable(),
  paymentExpiresAt: z.iso.datetime({ offset: true }).nullable(),
});

export function prepareBooking(auth, hold, input) {
  const owner = ownerOf(auth);
  if (!owner || !hold || hold.holdId !== input.holdId || Date.parse(hold.expiresAt) <= Date.now())
    throw new Error('Lượt giữ đã thay đổi.');
  const { id: holdId } = seatHoldIdParamsSchema.parse({ id: input.holdId });
  const combos = z
    .array(z.object({ comboId: z.uuid(), quantity: z.number().int().min(1).max(20) }))
    .max(50)
    .parse(input.combos);
  if (new Set(combos.map((item) => item.comboId.toLowerCase())).size !== combos.length)
    throw new Error('Món bị trùng.');
  const expectedTotalAmount = amount.parse(input.expectedTotalAmount);
  const body = JSON.stringify({
    holdId,
    ...(!auth.user && { guest: guestCheckoutInfoSchema.parse(input.guest) }),
    combos,
    expectedTotalAmount,
  });
  return {
    owner,
    holdId,
    showtimeId: hold.showtimeId,
    body,
    key: crypto.randomUUID(),
    startedAt: Date.now(),
  };
}

// A replay must bypass local hold expiry and use the exact original payload.
export async function postBooking(auth, attempt) {
  const send = () => {
    if (ownerOf(auth) !== attempt.owner || Date.now() - attempt.startedAt >= 86400000)
      throw Object.assign(new Error('Không thể gửi lại yêu cầu trong phiên này.'), {
        code: 'BOOKING_SESSION_CHANGED',
      });
    return apiFetch('/bookings', {
      method: 'POST',
      body: attempt.body,
      headers: { 'Idempotency-Key': attempt.key },
      skipAuthRefresh: true,
      signal: AbortSignal.timeout(20000),
    });
  };
  let result;
  try {
    result = await send();
  } catch (error) {
    if (
      error.status !== 401 ||
      !auth.user ||
      error.code?.startsWith('GUEST_TOKEN_') ||
      ownerOf(auth) !== attempt.owner
    )
      throw error;
    auth = await refreshAccessToken();
    result = await send();
  }
  const data = receipt.parse(result?.data);
  if (
    data.totalAmount !== data.seatSubtotal + data.comboSubtotal ||
    data.totalAmount !== JSON.parse(attempt.body).expectedTotalAmount
  )
    throw new Error('Tổng tiền đơn không khớp.');
  return { data };
}

export function bookingFailure(error, replay = false) {
  const { status, code, retryAfter } = error;
  if (
    code === 'BOOKING_SESSION_CHANGED' ||
    code === 'IDEMPOTENCY_KEY_REUSED' ||
    (replay && [401, 403].includes(status))
  )
    return { status: 'unverified' };
  if (
    !status ||
    status >= 500 ||
    status === 408 ||
    status === 429 ||
    code === 'REQUEST_IN_PROGRESS'
  ) {
    const delay =
      Number(retryAfter) || (status === 429 ? 5 : code === 'REQUEST_IN_PROGRESS' ? 2 : 0);
    return { status: 'uncertain', limited: status === 429, retryAt: Date.now() + delay * 1000 };
  }
  if (['HOLD_NOT_FOUND', 'HOLD_EXPIRED', 'SEAT_TAKEN', 'SHOWTIME_NOT_ON_SALE'].includes(code))
    return { status: 'stopped', code };
  return { status: 'rejected', code, details: error.details };
}
