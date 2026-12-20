import { createSeatHoldSchema, ROLES } from '@cinema/shared';
import { queryOptions } from '@tanstack/react-query';
import { z } from 'zod';
import {
  apiFetch,
  createGuestSession,
  getInMemoryAccessToken,
  getInMemoryGuestToken,
  refreshAccessToken,
} from './apiClient';

const holdSchema = createSeatHoldSchema.extend({
  holdId: z.uuid(),
  expiresAt: z.iso.datetime(),
});

// Guest sessions have no public ID. Only expose an opaque generation to Query.
let lastGuestToken;
let guestGeneration = 0;

function ownerKey({ isInitializing, user, accessToken }) {
  if (isInitializing || (accessToken ?? null) !== getInMemoryAccessToken()) return null;
  if (user || accessToken) {
    return accessToken && user?.role === ROLES.CUSTOMER && user.id ? `customer:${user.id}` : null;
  }
  const token = getInMemoryGuestToken();
  if (token !== lastGuestToken) {
    lastGuestToken = token;
    guestGeneration++;
  }
  return token ? `guest:${guestGeneration}` : null;
}

function holdError(code, message) {
  return Object.assign(new Error(message), { code });
}

function checkOwner(auth, owner) {
  if (!owner || ownerKey(auth) !== owner) {
    throw holdError('HOLD_SESSION_CHANGED', 'Vui lòng kiểm tra lại phiên đặt vé.');
  }
}

// Never let a 401 replay a personal request under a different account.
async function request(auth, owner, path, options) {
  checkOwner(auth, owner);
  const send = () => apiFetch(path, { ...options, skipAuthRefresh: true });
  let result;
  try {
    result = await send();
  } catch (error) {
    if (error.status !== 401 || !auth.user || error.code?.startsWith('GUEST_TOKEN_')) throw error;
    checkOwner(auth, owner);
    options.signal?.throwIfAborted();
    auth = await refreshAccessToken();
    checkOwner(auth, owner);
    options.signal?.throwIfAborted();
    result = await send();
  }
  checkOwner(auth, owner);
  return { data: result.data, auth };
}

export async function getActiveSeatHold(auth, signal, owner = ownerKey(auth)) {
  const { data } = await request(auth, owner, '/seat-holds/active', { signal, cache: 'no-store' });
  return holdSchema.nullable().parse(data);
}

export function clearActiveSeatHold(queryClient) {
  queryClient.removeQueries({ queryKey: ['seat-holds', 'active'] });
  if (!getInMemoryGuestToken()) lastGuestToken = undefined;
}

export function activeSeatHoldOptions(auth) {
  const owner = ownerKey(auth);
  return queryOptions({
    queryKey: ['seat-holds', 'active', owner],
    queryFn: ({ signal }) => getActiveSeatHold(auth, signal, owner),
    enabled: Boolean(owner),
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
}

// One instance per explicit selection. Reuse submit for an uncertain outcome only.
export function prepareSeatHold(input) {
  const selection = createSeatHoldSchema.parse(input);
  const body = JSON.stringify(selection);
  const key = crypto.randomUUID();
  let owner;
  let pending;
  let retryAt = 0;
  let finished = false;

  async function submit(auth) {
    if (finished) throw holdError('HOLD_REQUEST_CLOSED', 'Vui lòng chọn lại ghế.');
    if (Date.now() < retryAt) {
      throw Object.assign(holdError('RATE_LIMITED', 'Vui lòng chờ trước khi thử lại.'), {
        status: 429,
        retryAfter: Math.ceil((retryAt - Date.now()) / 1000),
      });
    }
    const retry = Boolean(owner);
    if (
      !retry &&
      !auth.isInitializing &&
      !auth.user &&
      !auth.accessToken &&
      !getInMemoryAccessToken() &&
      !getInMemoryGuestToken()
    ) {
      await createGuestSession();
    }
    owner ??= ownerKey(auth);
    checkOwner(auth, owner);
    const result = await request(auth, owner, '/seat-holds', {
      method: 'POST',
      signal: AbortSignal.timeout(12000),
      headers: { 'Idempotency-Key': key },
      body,
    });
    const created = holdSchema.parse(result.data);
    // V22 can replay a 201 long after the hold was released or consumed.
    const hold = retry
      ? await getActiveSeatHold(result.auth, AbortSignal.timeout(12000), owner)
      : created;
    finished = true;
    if (
      !hold ||
      hold.holdId !== created.holdId ||
      Date.parse(hold.expiresAt) <= Date.now() ||
      hold.showtimeId.toLowerCase() !== selection.showtimeId.toLowerCase() ||
      hold.seatIds.length !== selection.seatIds.length ||
      !selection.seatIds.every((id) => hold.seatIds.includes(id))
    ) {
      throw holdError('HOLD_NOT_CURRENT', 'Lượt giữ không còn khớp với ghế đã chọn.');
    }
    return hold;
  }

  return function createSeatHold(auth) {
    if (
      pending &&
      (auth.isInitializing || (owner ? ownerKey(auth) !== owner : auth.user || auth.accessToken))
    ) {
      return Promise.reject(
        holdError('HOLD_SESSION_CHANGED', 'Vui lòng kiểm tra lại phiên đặt vé.'),
      );
    }
    if (!pending) {
      pending = submit(auth)
        .catch((error) => {
          if (error.status === 429 && Date.now() >= retryAt) {
            retryAt = Date.now() + (Number(error.retryAfter) || 5) * 1000;
          }
          if (
            [400, 403, 404, 409, 422].includes(error.status) &&
            error.code !== 'REQUEST_IN_PROGRESS'
          ) {
            finished = true;
          }
          throw error;
        })
        .finally(() => {
          pending = null;
        });
    }
    return pending;
  };
}
