import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { onlineManager, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { ROLES } from '@cinema/shared';
import { useOptionalAuth } from '@/contexts/AuthContext';
import { useBooking } from '@/contexts/BookingContext';
import { prepareSeatHold } from '@/lib/seatHoldApi';

const subscribe = (notify) => onlineManager.subscribe(notify);
const isOnline = () => onlineManager.isOnline();

function errorMessage(error) {
  switch (error.code) {
    case 'SEAT_TAKEN':
    case 'SEAT_NOT_FOUND':
      return 'Ghế vừa thay đổi. Vui lòng kiểm tra lại sơ đồ.';
    case 'LONE_SEAT_VIOLATION':
      return 'Lựa chọn này để lại ghế trống riêng lẻ. Vui lòng đổi vị trí.';
    case 'SHOWTIME_NOT_ON_SALE':
    case 'SHOWTIME_NOT_FOUND':
      return 'Suất chiếu đã ngừng bán. Vui lòng chọn suất khác.';
    case 'ACTIVE_HOLD_EXISTS':
    case 'HOLD_NOT_CURRENT':
    case 'HOLD_REQUEST_CLOSED':
      return 'Lượt giữ đã kết thúc. Vui lòng kiểm tra lại ghế trước khi tiếp tục.';
    case 'HOLD_SESSION_CHANGED':
      return 'Phiên đặt vé đã thay đổi. Vui lòng kiểm tra lại lựa chọn.';
    case 'GUEST_TOKEN_EXPIRED':
    case 'GUEST_TOKEN_INVALID':
      return 'Phiên khách đã hết hạn. Vui lòng thử lại.';
    case 'RATE_LIMITED':
      return 'Có quá nhiều yêu cầu. Vui lòng chờ trước khi thử lại.';
    case 'REQUEST_IN_PROGRESS':
      return 'Yêu cầu đang được xử lý. Vui lòng thử lại sau ít giây.';
    default:
      return 'Chưa thể xác nhận giữ ghế. Vui lòng thử lại.';
  }
}

export function useSeatHold(showtimeId, startsAt) {
  const auth = useOptionalAuth();
  const { state, dispatch, trackGuestHold } = useBooking();
  const client = useQueryClient();
  const navigate = useNavigate();
  const online = useSyncExternalStore(subscribe, isOnline);
  const attempt = useRef(null);
  const [check, setCheck] = useState(0);
  const busy = useRef(false);
  const { selectedSeats, hold } = state;
  // The first GET active can finish before the server commits a delayed POST.
  const recheckHeld = useCallback(
    (seats) => {
      const current = attempt.current;
      if (!current?.uncertain || current.seats !== selectedSeats) return false;
      if (!seats.some((s) => s.status === 'held' && selectedSeats.some((item) => item.id === s.id)))
        return false;
      current.uncertain = false;
      setCheck((value) => value + 1);
      return true;
    },
    [selectedSeats],
  );
  const cancelPoll = () =>
    client.cancelQueries({ queryKey: ['showtimes', showtimeId, 'seats'], exact: true });
  const mutation = useMutation({
    networkMode: 'always',
    retry: false,
    mutationFn: async ({ submit, tracked }) => {
      if (tracked) return tracked;
      await cancelPoll();
      return submit(auth);
    },
  });

  // Only leave SeatMap after Checkout's reducer accepts the same hold.
  useEffect(() => {
    if (hold && mutation.data?.holdId === hold.holdId && hold.showtimeId === showtimeId) {
      navigate(`/showtimes/${showtimeId}/checkout`);
    }
  }, [hold, mutation.data, navigate, showtimeId]);

  const pending = mutation.isPending;
  const locked = pending || Boolean(hold);
  const allowed = auth && !auth.isInitializing && (!auth.user || auth.user.role === ROLES.CUSTOMER);
  const failed = mutation.isError && mutation.variables.seats === selectedSeats;
  const stopped = ['SHOWTIME_NOT_ON_SALE', 'SHOWTIME_NOT_FOUND'].includes(mutation.error?.code);
  const disabled = locked || !allowed || !online || stopped || state.showtimeId !== showtimeId;
  let message;
  if (!online) message = 'Bạn đang ngoại tuyến. Hãy kết nối lại để giữ ghế.';
  else if (auth?.user && !allowed) message = 'Chỉ khách hàng và khách vãng lai có thể đặt vé.';
  else if (failed || stopped) message = errorMessage(mutation.error);

  function submit() {
    if (disabled || busy.current || Date.parse(startsAt) <= Date.now()) return;
    const previous = attempt.current;
    if (!previous || previous.seats !== selectedSeats || previous.userId !== auth.user?.id) {
      attempt.current = {
        userId: auth.user?.id,
        seats: selectedSeats,
        submit: prepareSeatHold({ showtimeId, seatIds: selectedSeats.map((seat) => seat.id) }),
      };
    }
    const current = attempt.current;
    let variables = current;
    if (!auth.user && trackGuestHold) {
      const tracked = current.submit(auth, {
        trackGuestHold,
        selectedSeats,
        beforePost: cancelPoll,
      });
      if (!tracked) return;
      variables = { ...current, tracked };
    }
    busy.current = true;
    mutation.mutate(variables, {
      onSuccess: (data) => dispatch({ type: 'SET_HOLD', payload: data }),
      onError(error) {
        // A fast conflict can settle before React renders the pending state.
        if (['SEAT_TAKEN', 'SEAT_NOT_FOUND', 'LONE_SEAT_VIOLATION'].includes(error.code)) {
          client.invalidateQueries({ queryKey: ['showtimes', showtimeId, 'seats'], exact: true });
        }
        const closed = [
          'HOLD_NOT_CURRENT',
          'HOLD_REQUEST_CLOSED',
          'HOLD_SESSION_CHANGED',
          'HOLD_NOT_SENT',
        ].includes(error.code);
        const uncertain =
          !closed &&
          (!error.status ||
            error.status === 408 ||
            error.status >= 500 ||
            error.code === 'REQUEST_IN_PROGRESS');
        if (!uncertain && error.status !== 429) attempt.current = null;
        if (uncertain) attempt.current.uncertain = true;
        // Verify ownership before a resumed poll can remove our own seats.
        if (
          uncertain ||
          closed ||
          error.code === 'ACTIVE_HOLD_EXISTS' ||
          error.code?.startsWith('GUEST_TOKEN_')
        ) {
          setCheck((value) => value + 1);
        }
      },
      onSettled: () => {
        busy.current = false;
      },
    });
  }

  function resetGuestAttempt() {
    attempt.current = null;
    mutation.reset();
  }

  return {
    locked,
    pending,
    disabled,
    submit,
    message,
    check,
    recheckHeld,
    error: mutation.error,
    resetGuestAttempt,
  };
}
