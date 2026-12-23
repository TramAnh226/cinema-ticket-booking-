import { ROLES, SEAT_TYPES, seatHoldIdParamsSchema } from '@cinema/shared';
import { apiFetch, getInMemoryGuestToken } from './apiClient';
import { activeSeatHoldOptions } from './seatHoldApi';

export function sameHold(left, right) {
  return (
    !!left &&
    !!right &&
    left.holdId === right.holdId &&
    left.showtimeId === right.showtimeId &&
    Date.parse(left.expiresAt) === Date.parse(right.expiresAt) &&
    Array.isArray(right.seatIds) &&
    left.seatIds.length === right.seatIds.length &&
    left.seatIds.every((id) => right.seatIds.includes(id))
  );
}

export function ownerOf(auth) {
  if (!auth || auth.isInitializing || (auth.user && auth.user.role !== ROLES.CUSTOMER)) return null;
  return activeSeatHoldOptions(auth).queryKey[2];
}

function assertOwner(auth, owner) {
  if (!owner || ownerOf(auth) !== owner) throw new Error('Phiên đặt vé đã thay đổi.');
}

export async function verifyActive(auth, client, signal) {
  signal.throwIfAborted();
  const options = activeSeatHoldOptions(auth);
  if (!options.enabled) throw new Error('Phiên đã đổi.');
  return client.fetchQuery({
    ...options,
    networkMode: 'always',
    queryFn: (ctx) =>
      options.queryFn({
        ...ctx,
        signal: AbortSignal.any([signal, ctx.signal, AbortSignal.timeout(10000)]),
      }),
  });
}

export async function releaseHold(auth, holdId, signal) {
  const owner = ownerOf(auth);
  assertOwner(auth, owner);
  const { id } = seatHoldIdParamsSchema.parse({ id: holdId });
  try {
    await apiFetch('/seat-holds/' + id, { method: 'DELETE', skipAuthRefresh: true, signal });
  } catch (error) {
    if (error.status !== 404 || error.code !== 'HOLD_NOT_FOUND') throw error;
  }
  assertOwner(auth, owner);
}

export async function transferHold(auth, hold, signal) {
  const owner = ownerOf(auth);
  assertOwner(auth, owner);
  if (!auth.user || !getInMemoryGuestToken()) throw new Error('Thiếu phiên khách.');
  const { id } = seatHoldIdParamsSchema.parse({ id: hold.holdId });
  const result = await apiFetch('/seat-holds/' + id + '/owner', {
    method: 'PUT',
    includeGuestToken: true,
    skipAuthRefresh: true,
    signal,
  });
  assertOwner(auth, owner);
  if (!sameHold(hold, result?.data)) throw new Error('Lượt giữ không khớp.');
}

export async function readHeldSeats(hold, signal) {
  const { data } = await apiFetch('/showtimes/' + hold.showtimeId + '/seats', {
    signal,
    cache: 'no-store',
    skipAuthRefresh: true,
  });
  signal.throwIfAborted();
  return hold.seatIds.map((id) => {
    const seat = data.find((item) => item.id === id);
    if (
      !seat ||
      seat.status !== 'held' ||
      (seat.expiresAt != null && Date.parse(seat.expiresAt) !== Date.parse(hold.expiresAt)) ||
      !Object.values(SEAT_TYPES).includes(seat.seatType) ||
      !seat.rowLabel ||
      !Number.isInteger(seat.colNumber)
    )
      throw new Error('Không xác minh được ghế.');
    const { rowLabel: row, colNumber: col, seatType: type } = seat;
    return { id, row, col, type, label: row + col };
  });
}
