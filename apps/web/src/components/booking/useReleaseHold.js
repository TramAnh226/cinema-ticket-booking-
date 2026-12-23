import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import { useBooking } from '@/contexts/BookingContext';
import { useOptionalAuth } from '@/contexts/AuthContext';
import { clearActiveSeatHold } from '@/lib/seatHoldApi';
import { ownerOf, releaseHold, verifyActive } from '@/lib/checkoutHoldApi';

export function useReleaseHold(holdId, onReleased) {
  const auth = useOptionalAuth();
  const client = useContext(QueryClientContext);
  const { dispatch } = useBooking();
  const request = useRef(null);
  const [busy, setBusy] = useState(false);
  const [delay, setDelay] = useState(0);
  const [error, setError] = useState('');
  const [uncertain, setUncertain] = useState(false);
  useLayoutEffect(() => () => request.current?.abort(), [holdId]);
  useEffect(() => {
    if (!delay) return;
    const timer = setTimeout(() => setDelay(0), delay * 1000);
    return () => clearTimeout(timer);
  }, [delay]);

  async function release() {
    if (request.current || delay || !holdId) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError('');
    try {
      try {
        await releaseHold(
          auth,
          holdId,
          AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
        );
      } catch (failure) {
        if (controller.signal.aborted || (failure?.status && failure.status < 500)) throw failure;
        // A lost DELETE may already have succeeded. Never release a replacement hold.
        setUncertain(true);
        const current = await verifyActive(auth, client, controller.signal);
        if (current?.holdId === holdId) {
          setUncertain(false);
          throw failure;
        }
      }
      if (controller.signal.aborted) return;
      clearActiveSeatHold(client);
      dispatch({ type: 'CLEAR_HOLD', payload: { holdId } });
      onReleased();
    } catch (failure) {
      if (controller.signal.aborted) return;
      if (failure?.status === 429) setDelay(Number(failure.retryAfter) || 5);
      setError(
        failure?.status === 429
          ? 'Bạn thao tác quá nhanh. Vui lòng chờ trước khi đổi ghế.'
          : 'Chưa thể xác nhận nhả ghế. Vui lòng thử lại.',
      );
      setBusy(false);
    } finally {
      request.current = null;
    }
  }

  return {
    release,
    busy,
    error,
    uncertain,
    blocked: () => Boolean(request.current || uncertain),
    disabled: busy || Boolean(delay),
    available: Boolean(onReleased && client && ownerOf(auth)),
  };
}
