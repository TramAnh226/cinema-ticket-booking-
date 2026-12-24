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
  return guestKey();
}

function guestKey() {
  const token = getInMemoryGuestToken();
  if (token !== lastGuestToken) {
    lastGuestToken = token;
    guestGeneration++;
  }
  return token ? `guest:${guestGeneration}` : null;
}

function checkGuest(owner) {
  if (!owner || guestKey() !== owner) {
    throw holdError('HOLD_SESSION_CHANGED', 'Phiên khách đã thay đổi.');
  }
}

// Only for resolving a previously sent Guest operation. apiFetch would attach the
// new account's JWT, which takes precedence over X-Guest-Token under V22.
async function guestRequest(owner, post) {
  checkGuest(owner);
  const base = import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api/v1';
  const headers = new Headers({ 'X-Guest-Token': getInMemoryGuestToken() });
  if (post) {
    headers.set('Content-Type', 'application/json');
    headers.set('Idempotency-Key', post.key);
  }
  const response = await fetch(base + (post ? '/seat-holds' : '/seat-holds/active'), {
    method: post ? 'POST' : 'GET',
    body: post?.body,
    headers,
    credentials: 'omit',
    cache: 'no-store',
    signal: AbortSignal.timeout(12000),
  });
  const result = await response.json().catch(() => null);
  checkGuest(owner);
  if (!response.ok) {
    const message = result?.error?.message || 'Chưa thể xác minh lượt giữ của khách.';
    throw Object.assign(holdError(result?.error?.code, message), {
      status: response.status,
      retryAfter: Number(response.headers.get('Retry-After')) || undefined,
    });
  }
  return (post ? holdSchema : holdSchema.nullable()).parse(result?.data);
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
  let createdId;
  let recovering;

  function checkRateLimit() {
    if (Date.now() < retryAt) {
      throw Object.assign(holdError('RATE_LIMITED', 'Vui lòng chờ trước khi thử lại.'), {
        status: 429,
        retryAfter: Math.ceil((retryAt - Date.now()) / 1000),
      });
    }
  }

  function validate(hold) {
    if (
      !hold ||
      (createdId && hold.holdId !== createdId) ||
      Date.parse(hold.expiresAt) <= Date.now() ||
      hold.showtimeId.toLowerCase() !== selection.showtimeId.toLowerCase() ||
      hold.seatIds.length !== selection.seatIds.length ||
      !selection.seatIds.every((id) => hold.seatIds.includes(id))
    ) {
      throw holdError('HOLD_NOT_CURRENT', 'Lượt giữ không còn khớp với ghế đã chọn.');
    }
    return hold;
  }

  async function submit(auth, tracked = false) {
    if (finished) throw holdError('HOLD_REQUEST_CLOSED', 'Vui lòng chọn lại ghế.');
    checkRateLimit();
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
    const options = {
      method: 'POST',
      signal: AbortSignal.timeout(12000),
      headers: { 'Idempotency-Key': key },
      body,
    };
    const result = tracked
      ? await apiFetch('/seat-holds', { ...options, skipAuthRefresh: true })
      : await request(auth, owner, '/seat-holds', options);
    if (tracked) checkGuest(owner);
    const created = holdSchema.parse(result.data);
    createdId = created.holdId;
    // V22 can replay a 201 long after the hold was released or consumed.
    let hold = created;
    if (retry) {
      hold = tracked
        ? await guestRequest(owner)
        : await getActiveSeatHold(result.auth, AbortSignal.timeout(12000), owner);
    }
    finished = true;
    return validate(hold);
  }

  function recordFailure(error) {
    if (error.status === 429 && Date.now() >= retryAt) {
      retryAt = Date.now() + (Number(error.retryAfter) || 5) * 1000;
    }
    if (
      error.code === 'HOLD_NOT_CURRENT' ||
      ([400, 403, 404, 409, 422].includes(error.status) && error.code !== 'REQUEST_IN_PROGRESS')
    ) {
      finished = true;
    }
    throw error;
  }

  async function resolveGuest(retry) {
    checkRateLimit();
    const active = await guestRequest(owner);
    if (active) {
      const hold = validate(active);
      createdId = hold.holdId;
      return hold;
    }
    // A null read may precede commit. Only an explicit retry replays the original request.
    if (!retry || finished || createdId) return null;
    const created = await guestRequest(owner, { key, body });
    createdId = validate(created).holdId;
    return validate(await guestRequest(owner));
  }

  function recover(retry) {
    if (!recovering) {
      recovering = resolveGuest(retry)
        .catch(recordFailure)
        .finally(() => {
          recovering = null;
        });
    }
    return recovering;
  }

  function registerGuest(auth, { beforePost, trackGuestHold, selectedSeats }) {
    // Reserve the provider slot synchronously, before cancelQueries or session creation.
    const originalGuest = guestKey();
    let accepted = false;
    const promise = Promise.resolve().then(async () => {
      if (!accepted) return null;
      try {
        await beforePost();
        if (originalGuest) checkGuest(originalGuest);
        return await submit(auth, true);
      } catch (error) {
        if (!owner && error.status !== 429) {
          throw holdError('HOLD_NOT_SENT', 'Chưa gửi yêu cầu giữ ghế.');
        }
        return recordFailure(error);
      }
    });

    async function recoverGuest({ retry = false } = {}) {
      if (!accepted) return null;
      try {
        await promise;
      } catch (error) {
        if (!owner || error.code === 'HOLD_SESSION_CHANGED') throw error;
        const uncertain =
          !error.status ||
          error.status === 408 ||
          error.status >= 500 ||
          error.code === 'REQUEST_IN_PROGRESS';
        return recover(retry && uncertain);
      }
      return recover(false);
    }

    accepted =
      trackGuestHold({
        showtimeId: selection.showtimeId,
        selectedSeats,
        promise,
        recover: recoverGuest,
      }) !== false;
    if (!accepted) return null;
    // Checkout may receive the late 201, but the old SeatMap must not dispatch it.
    return promise.then((hold) => {
      checkOwner(auth, owner);
      return hold;
    });
  }

  return function createSeatHold(auth, handoff) {
    if (
      pending &&
      (auth.isInitializing || (owner ? ownerKey(auth) !== owner : auth.user || auth.accessToken))
    ) {
      return Promise.reject(
        holdError('HOLD_SESSION_CHANGED', 'Vui lòng kiểm tra lại phiên đặt vé.'),
      );
    }
    if (!pending) {
      const task =
        handoff && !auth.user && !auth.accessToken
          ? registerGuest(auth, handoff)
          : submit(auth).catch(recordFailure);
      if (!task) return null;
      pending = task.finally(() => {
        pending = null;
      });
    }
    return pending;
  };
}
