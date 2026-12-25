import { useContext, useRef, useLayoutEffect, useEffect, useState } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import { matchesHold } from './bookingReducer';
import { ROLES } from '@cinema/shared';
import { useOptionalAuth } from './AuthContext';
import { getInMemoryGuestToken, clearInMemoryGuestToken } from '@/lib/apiClient';
import { clearActiveSeatHold } from '@/lib/seatHoldApi';
import { ownerOf, transferHold, releaseHold, sameHold, verifyActive } from '@/lib/checkoutHoldApi';

const idle = { status: 'idle' };
const pending = { status: 'pending' };

async function reconcile(auth, client, hold, job, signal) {
  if (job.releaseId && Date.parse(hold.expiresAt) > Date.now() && getInMemoryGuestToken()) {
    await releaseHold(auth, job.releaseId, AbortSignal.any([signal, AbortSignal.timeout(10000)]));
    clearActiveSeatHold(client);
  }
  let failure;
  if (Date.parse(hold.expiresAt) > Date.now() && getInMemoryGuestToken()) {
    try {
      await transferHold(auth, hold, AbortSignal.any([signal, AbortSignal.timeout(10000)]));
      return { transferred: true };
    } catch (error) {
      if (error?.status === 429) throw error;
      failure = error;
    }
  }
  // A lost PUT response may already have moved the hold. Verify with JWT only.
  const active = await verifyActive(auth, client, signal);
  if (sameHold(hold, active)) return { transferred: true };

  if (
    !getInMemoryGuestToken() ||
    Date.parse(hold.expiresAt) <= Date.now() ||
    ['HOLD_NOT_FOUND', 'HOLD_EXPIRED', 'GUEST_TOKEN_INVALID', 'GUEST_TOKEN_EXPIRED'].includes(
      failure?.code,
    )
  )
    return { gone: true };
  if (active && Date.parse(active.expiresAt) > Date.now() && failure?.code === 'ACTIVE_HOLD_EXISTS')
    return { accountHold: active };
  throw failure;
}

function definitive(error) {
  return (
    [
      'HOLD_NOT_SENT',
      'HOLD_SESSION_CHANGED',
      'HOLD_NOT_CURRENT',
      'HOLD_REQUEST_CLOSED',
      'GUEST_TOKEN_EXPIRED',
      'GUEST_TOKEN_INVALID',
    ].includes(error?.code) ||
    ([400, 401, 403, 404, 409, 422].includes(error?.status) &&
      error.code !== 'REQUEST_IN_PROGRESS' &&
      error.code !== 'ACTIVE_HOLD_EXISTS')
  );
}

// A null Guest lookup can race the original commit. Only an explicit retry
// may replay the same operation through B's original Guest credentials.
async function receiveGuest(entry, retry, signal) {
  try {
    return await entry.promise;
  } catch (error) {
    signal.throwIfAborted();
    if (error?.status === 429) return null;
    if (definitive(error)) throw error;
    // A business conflict finishes the POST. A successful empty lookup is final here.
    if (error?.code === 'ACTIVE_HOLD_EXISTS') return entry.recover();
    const hold = await (retry ? entry.recover({ retry: true }) : entry.recover());
    if (!hold) throw new Error('Chưa xác minh được lượt giữ.', { cause: error });
    return hold;
  }
}

// Lives above both routes. A token refresh for the same account is not a new owner.
export function useHoldTransfer(state, dispatch) {
  const auth = useOptionalAuth();
  const client = useContext(QueryClientContext);
  const account = auth?.user?.id ?? null;
  const [previous, setPrevious] = useState(account);
  const [job, setJob] = useState(idle);
  const changed = previous !== account;
  const cacheOwner = useRef(account);
  const guestPost = useRef(null);
  const [tracking, setTracking] = useState(false);

  // Guest renewal leaves the account ID null. Compare B's opaque session keys,
  // without storing a token or dropping the new SeatMap selection.
  const guest = !account && auth && !auth.isInitializing ? ownerOf(auth) : null;
  const [previousGuest, setPreviousGuest] = useState(guest);
  if (guest !== previousGuest) {
    setPreviousGuest(guest);
    if (previousGuest && !account) dispatch({ type: 'RESET_GUEST_DRAFT' });
  }

  function trackGuestHold(operation) {
    if (
      account ||
      cacheOwner.current ||
      guestPost.current?.inFlight ||
      state.hold ||
      job.status !== 'idle'
    )
      return false;
    const entry = { ...operation, inFlight: true };
    guestPost.current = entry;
    setTracking(true);
    // B owns the result until login. Keep it across SeatMap unmount, even if
    // the response arrives while the customer is still on the login page.
    operation.promise.then(
      () => {
        entry.inFlight = false;
        entry.owner = getInMemoryGuestToken();
      },
      (error) => {
        entry.inFlight = false;
        if (
          guestPost.current === entry &&
          !cacheOwner.current &&
          (definitive(error) || error?.status === 429)
        ) {
          guestPost.current = null;
          setTracking(false);
        }
      },
    );
    return true;
  }

  // Reset the provider's own state before rendering either route for a new identity.
  if (changed) {
    setPrevious(account);
    if (previous || auth?.user?.role !== ROLES.CUSTOMER) {
      dispatch({ type: 'RESET_BOOKING' });
      setJob(idle);
    } else {
      if (state.order) dispatch({ type: 'CLEAR_BOOKING_REQUEST' });
      if (state.customerInfo) dispatch({ type: 'SET_CUSTOMER_INFO', payload: null });
      setJob((state.hold || tracking) && client ? pending : idle);
    }
  } else if (!state.hold && !tracking && job.status !== 'idle') setJob(idle);
  if (tracking && (state.hold || (changed && (previous || auth?.user?.role !== ROLES.CUSTOMER))))
    setTracking(false);

  useLayoutEffect(() => {
    if (!tracking) guestPost.current = null;
    if (cacheOwner.current === account) return;
    cacheOwner.current = account;
    if (job.status === 'idle') clearInMemoryGuestToken();
    if (client) clearActiveSeatHold(client);
  }, [account, client, job.status, tracking]);

  useEffect(() => {
    const entry = guestPost.current;
    if (!entry || !account || state.hold || job.status !== 'pending') return;
    const controller = new AbortController();
    const current = () =>
      !controller.signal.aborted && guestPost.current === entry && cacheOwner.current === account;
    receiveGuest(entry, job.retry, controller.signal)
      .then((hold) => {
        if (!current()) return;
        if (!hold) {
          clearInMemoryGuestToken();
          setTracking(false);
          setJob(idle);
          return;
        }
        if (entry.owner && entry.owner !== getInMemoryGuestToken())
          throw Object.assign(new Error(), { code: 'HOLD_SESSION_CHANGED' });
        if (
          !matchesHold(hold, entry.showtimeId, entry.selectedSeats) ||
          Date.parse(hold.expiresAt) <= Date.now()
        ) {
          throw Object.assign(new Error(), { code: 'HOLD_NOT_CURRENT' });
        }
        // The regular transfer effect takes over once the exact seats are restored.
        dispatch({ type: 'RESTORE_HOLD', payload: { hold, selectedSeats: entry.selectedSeats } });
      })
      .catch((error) => {
        if (!current()) return;
        if (definitive(error)) {
          if (error?.code !== 'HOLD_SESSION_CHANGED') clearInMemoryGuestToken();
          setTracking(false);
          setJob(idle);
        } else
          setJob({
            status: 'conflict',
            retryAfter: error?.status === 429 ? Number(error.retryAfter) || 5 : undefined,
          });
      });
    return () => controller.abort();
  }, [account, dispatch, job, state.hold]);

  useEffect(() => {
    if (changed || job.status !== 'pending' || !state.hold) return;
    const controller = new AbortController();
    const { signal } = controller;
    const hold = state.hold;
    reconcile(auth, client, hold, job, signal)
      .then((result) => {
        if (signal.aborted) return;
        if (result.accountHold) {
          setJob({ status: 'conflict', accountHold: result.accountHold });
          return;
        }
        clearInMemoryGuestToken();
        clearActiveSeatHold(client);
        if (result.gone) dispatch({ type: 'CLEAR_HOLD', payload: { holdId: hold.holdId } });
        setJob(idle);
      })
      .catch((error) => {
        if (!signal.aborted)
          setJob({
            status: 'conflict',
            retryAfter: error?.status === 429 ? Number(error.retryAfter) || 5 : undefined,
          });
      });
    return () => controller.abort();
  }, [auth, changed, client, dispatch, job, state.hold]);

  useEffect(() => {
    if (job.status !== 'conflict' || !state.hold || job.retryAfter) return;
    const until = Math.min(
      Date.parse(state.hold.expiresAt),
      job.accountHold ? Date.parse(job.accountHold.expiresAt) : Infinity,
    );
    if (!job.accountHold && until <= Date.now()) return;
    const timer = setTimeout(() => setJob(pending), Math.max(0, until - Date.now()));
    return () => clearTimeout(timer);
  }, [job, state.hold]);
  function useAccountHold() {
    clearInMemoryGuestToken();
    clearActiveSeatHold(client);
    dispatch({ type: 'RESET_BOOKING' });
    setJob(idle);
  }
  return {
    trackGuestHold,
    status: changed ? 'pending' : job.status,
    accountHold: job.accountHold,
    retryAfter: job.retryAfter,
    retry: () => setJob({ ...pending, retry: true }),
    useAccountHold,
    releaseAccount: () => setJob({ ...pending, releaseId: job.accountHold.holdId }),
  };
}
