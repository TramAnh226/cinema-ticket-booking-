import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';
import { ArrowRight, Clock3, RotateCcw } from 'lucide-react';
import { formatTimeVN } from '@cinema/shared';
import { Button } from '@/components/ui/button';
import { useOptionalAuth } from '@/contexts/AuthContext';
import { useBooking } from '@/contexts/BookingContext';
import { activeSeatHoldOptions } from '@/lib/seatHoldApi';
import { clearInMemoryGuestToken } from '@/lib/apiClient';

function Notice({ title, children, action, isError = false }) {
  const notice = useRef(null);
  useEffect(() => {
    if (isError) notice.current?.focus();
  }, [isError, title]);

  return (
    <section className="flex flex-col gap-4 rounded-2xl border bg-card p-5 sm:flex-row sm:items-center sm:p-6">
      <div
        ref={notice}
        className="flex flex-1 items-start gap-3"
        role={isError ? 'alert' : 'status'}
        tabIndex={isError ? -1 : undefined}
      >
        <Clock3 aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-brand" />
        <div className="space-y-1">
          <h2 className="font-semibold">{title}</h2>
          {children && <p className="text-sm text-muted-foreground">{children}</p>}
        </div>
      </div>
      {action}
    </section>
  );
}

function ResumeHold({ active, showtimeId, refetch, checking }) {
  const { state, dispatch } = useBooking();
  const navigate = useNavigate();
  const [requested, setRequested] = useState(false);
  const sameShow = active.showtimeId === showtimeId;
  const matches =
    state.showtimeId === active.showtimeId &&
    state.selectedSeats.length === active.seatIds.length &&
    state.selectedSeats.every(({ id }) => active.seatIds.includes(id));
  const accepted = state.hold?.holdId === active.holdId;
  const canRestore = state.holdTransfer === 'idle';
  const expires = Date.parse(active.expiresAt);

  useEffect(() => {
    const timer = setTimeout(() => refetch(), Math.max(0, expires - Date.now()));
    return () => clearTimeout(timer);
  }, [expires, refetch]);

  useEffect(() => {
    if (checking || expires <= Date.now()) return;
    // Keep a verified Guest hold in Context even if login happens before Continue.
    if (matches && !accepted) {
      dispatch({ type: 'SET_HOLD', payload: active });
    } else if (requested && (accepted || canRestore)) {
      navigate('/showtimes/' + active.showtimeId + '/checkout');
    }
  }, [requested, checking, expires, matches, accepted, canRestore, active, dispatch, navigate]);

  const ready = matches || canRestore;
  return (
    <Notice
      title={sameShow ? 'Bạn đang giữ ghế cho suất này' : 'Bạn đang giữ ghế ở suất khác'}
      action={
        ready && (
          <Button
            className="min-h-11"
            disabled={checking || requested}
            onClick={async () => {
              const result = await refetch();
              if (result.isSuccess && result.data?.holdId === active.holdId) setRequested(true);
            }}
          >
            {checking ? 'Đang kiểm tra…' : sameShow ? 'Tiếp tục đặt vé' : 'Về suất đang giữ'}
            <ArrowRight aria-hidden="true" />
          </Button>
        )
      }
    >
      {matches
        ? 'Ghế ' + state.selectedSeats.map((s) => s.label).join(', ')
        : active.seatIds.length + ' ghế'}
      {' · Giữ đến '}
      <time dateTime={active.expiresAt}>{formatTimeVN(active.expiresAt)}</time>
      {canRestore
        ? '. Bạn có thể đổi ghế ở bước tiếp theo.'
        : ready
          ? '.'
          : '. Vui lòng quay lại suất đã chọn khi lượt giữ kết thúc.'}
    </Notice>
  );
}

function ReleasedSeats({ children }) {
  const { state, dispatch } = useBooking();
  // A later successful POST belongs to a new selection. Never clear it with an earlier GET.
  const [previous] = useState(state.hold?.holdId);
  useEffect(() => {
    if (previous) dispatch({ type: 'CLEAR_HOLD', payload: { holdId: previous } });
  }, [previous, dispatch]);
  return previous && previous === state.hold?.holdId ? null : children;
}

function VerifyHold({ options, showtimeId, checkout, children }) {
  const { data, error, isFetchedAfterMount, isFetching, isPaused, refetch, errorUpdatedAt } =
    useQuery({
      ...options,
      queryFn: async ({ signal }) => {
        const hold = await options.queryFn({
          signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
        });
        return hold && Date.parse(hold.expiresAt) > Date.now() ? hold : null;
      },
      refetchOnMount: 'always',
      refetchOnWindowFocus: (query) => Boolean(query.state.data) && !query.state.error,
      refetchOnReconnect: false,
    });
  const [retryAt, setRetryAt] = useState(0);
  const delay = error?.status === 429 ? (Number(error.retryAfter) || 5) * 1000 : 0;
  useEffect(() => {
    if (!delay) return;
    const until = errorUpdatedAt + delay;
    const timer = setTimeout(() => setRetryAt(until), Math.max(0, until - Date.now()));
    return () => clearTimeout(timer);
  }, [delay, errorUpdatedAt]);

  const [renewed, setRenewed] = useState(false);
  const empty = renewed || (isFetchedAfterMount && !error && data === null);
  const expiredGuest =
    !renewed &&
    (error?.code?.startsWith('GUEST_TOKEN_') ||
      (empty && checkout.error?.code?.startsWith('GUEST_TOKEN_')));
  if (expiredGuest) {
    return (
      <Notice
        isError
        title="Phiên khách đã hết hạn"
        action={
          <Button
            onClick={() => {
              clearInMemoryGuestToken();
              checkout.resetGuestAttempt();
              setRenewed(true);
            }}
          >
            Chọn lại ghế
          </Button>
        }
      >
        Vui lòng bắt đầu phiên mới để giữ ghế.
      </Notice>
    );
  }
  if (empty) return <ReleasedSeats>{children}</ReleasedSeats>;
  if (isPaused || (error && !isFetching)) {
    const limited = delay > 0 && retryAt < errorUpdatedAt + delay;
    return (
      <Notice
        isError
        title="Chưa thể kiểm tra lượt giữ"
        action={
          <Button disabled={isPaused || limited} onClick={() => refetch()}>
            <RotateCcw aria-hidden="true" /> Thử lại
          </Button>
        }
      >
        {limited
          ? 'Vui lòng chờ trước khi thử lại.'
          : 'Kiểm tra kết nối rồi thử lại để tránh đặt trùng ghế.'}
      </Notice>
    );
  }
  if (!isFetchedAfterMount || !data) return <Notice title="Đang kiểm tra lượt giữ…" />;
  return (
    <ResumeHold
      key={data.holdId}
      active={data}
      showtimeId={showtimeId}
      checking={isFetching}
      refetch={refetch}
    />
  );
}

export function SeatHoldBoundary({ showtimeId, checkout, children }) {
  const auth = useOptionalAuth();
  const { state } = useBooking();
  const transfer = state.holdTransfer;
  // A new Guest gets a token during POST. Only look it up on re-entry or after an uncertain result.
  const [verify] = useState(
    () =>
      state.hold !== undefined &&
      auth &&
      !auth.isInitializing &&
      (!transfer || transfer === 'idle') &&
      activeSeatHoldOptions(auth).enabled,
  );
  if (transfer === 'pending') return <Notice title="Đang chuyển lượt giữ sang tài khoản…" />;
  if (transfer === 'conflict')
    return (
      <Notice
        title="Cần xác nhận lượt giữ"
        action={
          <Button asChild>
            <Link to={'/showtimes/' + (state.hold?.showtimeId ?? showtimeId) + '/checkout'}>
              Kiểm tra lượt giữ
            </Link>
          </Button>
        }
      >
        Quay lại bước đặt vé để chọn lượt giữ bạn muốn tiếp tục.
      </Notice>
    );
  if (auth?.isInitializing && state.hold) return <Notice title="Đang kiểm tra phiên đặt vé…" />;
  if (!verify) return <ReleasedSeats>{children}</ReleasedSeats>;
  return (
    <VerifyHold options={activeSeatHoldOptions(auth)} checkout={checkout} showtimeId={showtimeId}>
      {children}
    </VerifyHold>
  );
}
