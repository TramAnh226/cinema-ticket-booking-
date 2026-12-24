import { useEffect, useState, useReducer } from 'react';
import { Link, useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { formatTimeVN, ROLES } from '@cinema/shared';
import { useBooking } from '@/contexts/BookingContext';
import { useOptionalAuth } from '@/contexts/AuthContext';
import { activeSeatHoldOptions } from '@/lib/seatHoldApi';
import { ownerOf, readHeldSeats, sameHold } from '@/lib/checkoutHoldApi';
import { matchesHold } from '@/contexts/bookingReducer';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useReleaseHold } from './useReleaseHold';
import { ReleaseDialog } from './ReleaseDialog';

function Panel({ title, children }) {
  return (
    <Card className="mx-auto max-w-lg items-center gap-4 p-6 text-center sm:p-8">
      <h1 role="status" className="text-xl font-bold">
        {title}
      </h1>
      {children}
    </Card>
  );
}

function Retry({ onRetry, seconds }) {
  const [ready, setReady] = useState(!seconds);
  useEffect(() => {
    if (!seconds) return;
    const timer = setTimeout(() => setReady(true), seconds * 1000);
    return () => clearTimeout(timer);
  }, [seconds]);
  return (
    <Button disabled={!ready} onClick={onRetry}>
      {ready ? 'Thử lại' : 'Vui lòng chờ để thử lại'}
    </Button>
  );
}

function TransferPanel() {
  const { transfer, state } = useBooking();
  const navigate = useNavigate();
  const active = transfer.accountHold;
  if (transfer.status === 'pending') return <Panel title="Đang kiểm tra lượt giữ ghế…" />;
  if (!active)
    return (
      <Panel title="Chưa xác nhận được lượt giữ ghế">
        <p>Kiểm tra kết nối rồi thử lại. Thời gian giữ ghế vẫn đang chạy.</p>
        <Retry onRetry={transfer.retry} seconds={transfer.retryAfter} />
      </Panel>
    );
  return (
    <Panel title="Tài khoản đã có lượt giữ ghế">
      <p>
        Tài khoản đang giữ {active.seatIds.length} ghế đến {formatTimeVN(active.expiresAt)}. Bạn
        muốn tiếp tục lượt nào?
      </p>
      <Button
        onClick={() => {
          transfer.useAccountHold();
          navigate('/showtimes/' + active.showtimeId + '/checkout', { replace: true });
        }}
      >
        Dùng lượt của tài khoản
      </Button>
      <ReleaseDialog
        label="Dùng lượt của khách"
        title="Nhả ghế của tài khoản?"
        onConfirm={transfer.releaseAccount}
      >
        Ghế của tài khoản có thể được người khác chọn. Lượt khách chỉ được chuyển nếu còn hạn.
      </ReleaseDialog>
      <p className="text-sm text-muted-foreground">
        Lượt khách giữ ghế {state.selectedSeats.map((seat) => seat.label).join(', ')} đến{' '}
        {formatTimeVN(state.hold.expiresAt)}.
      </p>
    </Panel>
  );
}

function RecoverHold({ auth, showtimeId, retry, onVerified }) {
  const { state, dispatch } = useBooking();
  const navigate = useNavigate();
  const options = activeSeatHoldOptions(auth);
  const active = useQuery({
    ...options,
    enabled: options.enabled,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    networkMode: 'always',
    queryFn: async ({ signal }) => {
      const data = await options.queryFn({
        signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
      });
      return data && Date.parse(data.expiresAt) > Date.now() ? data : null;
    },
  });
  const hold = active.isFetchedAfterMount && !active.isError ? active.data : null;
  const change = useReleaseHold(hold?.holdId, () =>
    navigate('/showtimes/' + showtimeId + '/seats', { replace: true }),
  );
  const different = hold && hold.showtimeId !== showtimeId;
  const reusable = sameHold(state.hold, hold) && matchesHold(hold, showtimeId, state.selectedSeats);
  const seats = useQuery({
    queryKey: ['checkout', 'restore', options.queryKey[2], hold?.holdId],
    queryFn: ({ signal }) =>
      readHeldSeats(hold, AbortSignal.any([signal, AbortSignal.timeout(12000)])),
    enabled: !!hold && !different && !reusable && !active.isFetching,
    retry: false,
    gcTime: 0,
    networkMode: 'always',
    refetchOnWindowFocus: false,
  });

  useEffect(() => {
    if (active.isFetching || !active.isFetchedAfterMount || !active.isSuccess) return;
    if (state.hold && state.hold.holdId !== hold?.holdId) {
      dispatch({ type: 'CLEAR_HOLD', payload: { holdId: state.hold.holdId } });
    }
    if (!hold || different || Date.parse(hold.expiresAt) <= Date.now()) return;
    if (!reusable) {
      if (!seats.isSuccess || seats.isFetching) return;
      dispatch({ type: 'RESTORE_HOLD', payload: { hold, selectedSeats: seats.data } });
    }
    onVerified(true);
  }, [
    active.isFetching,
    active.isFetchedAfterMount,
    active.isSuccess,
    different,
    dispatch,
    hold,
    state.hold,
    reusable,
    onVerified,
    seats.data,
    seats.isFetching,
    seats.isSuccess,
  ]);

  useEffect(() => {
    if (!hold) return;
    const timer = setTimeout(retry, Math.max(0, Date.parse(hold.expiresAt) - Date.now()));
    return () => clearTimeout(timer);
  }, [hold, retry]);
  if (active.isFetching || seats.isFetching || change.busy)
    return <Panel title={change.busy ? 'Đang nhả ghế…' : 'Đang kiểm tra lượt giữ ghế…'} />;
  const error = active.error ?? seats.error;
  if (error && !error.code?.startsWith('GUEST_TOKEN_'))
    return (
      <Panel title="Chưa thể kiểm tra lượt giữ ghế">
        <Retry
          key={active.errorUpdatedAt + seats.errorUpdatedAt}
          seconds={error.retryAfter}
          onRetry={retry}
        />
      </Panel>
    );
  if (!hold)
    return (
      <Panel title="Không còn lượt giữ ghế cho phiên này">
        <Button asChild>
          <Link replace to={'/showtimes/' + showtimeId + '/seats'}>
            Chọn lại ghế
          </Link>
        </Button>
      </Panel>
    );
  if (different)
    return (
      <Panel title="Bạn đang giữ ghế ở suất khác">
        <p>
          {hold.seatIds.length} ghế được giữ đến {formatTimeVN(hold.expiresAt)}.
        </p>
        <Button asChild>
          <Link replace to={'/showtimes/' + hold.showtimeId + '/checkout'}>
            Tiếp tục suất đang giữ
          </Link>
        </Button>
        <ReleaseDialog
          label="Chọn suất này"
          title="Nhả ghế ở suất trước?"
          disabled={change.disabled}
          onConfirm={change.release}
        >
          Bạn có thể mất ghế đã chọn ở suất trước.
        </ReleaseDialog>
        {change.error && <p role="alert">{change.error}</p>}
      </Panel>
    );
  return <Panel title="Đang khôi phục ghế…" />;
}

function CheckoutSession({ auth, owner, showtimeId, children }) {
  const { state, dispatch } = useBooking();
  const [attempt, retry] = useReducer((n) => n + 1, 0);
  // Trust a fresh SeatMap handoff once. A later visit may follow a release in another tab.
  const [entered, setEntered] = useState(
    () => state.checkoutOwner !== owner && matchesHold(state.hold, showtimeId, state.selectedSeats),
  );
  const holdId = state.hold?.holdId;
  useEffect(() => {
    if (entered && holdId) dispatch({ type: 'ENTER_CHECKOUT', payload: { holdId, owner } });
  }, [dispatch, entered, holdId, owner]);
  return entered ? (
    children
  ) : (
    <RecoverHold
      key={attempt}
      auth={auth}
      showtimeId={showtimeId}
      retry={retry}
      onVerified={setEntered}
    />
  );
}

export function CheckoutHoldBoundary({ showtimeId, children }) {
  const auth = useOptionalAuth();
  const { state } = useBooking();
  if (auth?.isInitializing) return <Panel title="Đang tải thông tin tài khoản…" />;
  if (auth?.user && auth.user.role !== ROLES.CUSTOMER)
    return <Panel title="Vui lòng dùng tài khoản khách hàng để đặt vé." />;
  if (state.holdTransfer !== 'idle') return <TransferPanel />;
  const owner = ownerOf(auth);
  if (auth && !owner && state.hold)
    return (
      <Panel title="Cần kiểm tra lại phiên giữ ghế">
        <Button asChild>
          <Link replace to={'/showtimes/' + showtimeId + '/seats'}>
            Chọn lại ghế
          </Link>
        </Button>
      </Panel>
    );
  if (!owner) return children;
  return (
    <CheckoutSession key={owner + showtimeId} owner={owner} showtimeId={showtimeId} auth={auth}>
      {children}
    </CheckoutSession>
  );
}
