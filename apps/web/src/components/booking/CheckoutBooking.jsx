import { useEffect, useId, useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckoutPayment } from './CheckoutPayment';
import { useBooking } from '@/contexts/BookingContext';
import { useOptionalAuth } from '@/contexts/AuthContext';
import { ownerOf } from '@/lib/checkoutHoldApi';
import { bookingFailure, postBooking, prepareBooking } from '@/lib/checkoutBookingApi';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

function BookingResult({ order, retry }) {
  const [now, setNow] = useState(Date.now);
  const until = order.retryAt;
  useEffect(() => {
    if (!until || until <= now) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.min(1000, until - now));
    return () => clearTimeout(timer);
  }, [until, now]);
  const remaining = until ? Math.ceil((until - now) / 1000) : 0;
  const stopped = order.status === 'stopped';

  const closed = order.code === 'SHOWTIME_NOT_ON_SALE';
  return (
    <Card className="mx-auto max-w-lg items-center gap-4 p-6 text-center sm:p-8">
      {stopped ? (
        <>
          <h1 role="alert" className="text-xl font-bold">
            {closed
              ? 'Suất chiếu hiện không mở bán.'
              : order.code === 'HOLD_EXPIRED'
                ? 'Đã hết thời gian giữ ghế'
                : 'Lượt giữ ghế không còn hiệu lực.'}
          </h1>
          <Button asChild>
            <Link replace to={closed ? '/movies' : '/showtimes/' + order.showtimeId + '/seats'}>
              {closed ? 'Chọn suất khác' : 'Chọn lại ghế'}
            </Link>
          </Button>
        </>
      ) : order.status === 'pending' ? (
        <p role="status">Đang chờ kết quả đặt vé…</p>
      ) : (
        <>
          <h1 role="alert" className="text-xl font-bold">
            {order.limited ? 'Bạn thao tác quá nhanh.' : 'Chưa xác định được kết quả đặt vé.'}
          </h1>
          {order.status === 'unverified' ? (
            <p>
              Không thể xác minh đơn trong phiên này. Vui lòng kiểm tra lại trước khi đặt vé khác.
            </p>
          ) : (
            <>
              <p>Thử lại yêu cầu vừa gửi để kiểm tra kết quả. Vui lòng không đặt đơn khác.</p>
              <Button disabled={remaining > 0} onClick={retry}>
                {remaining > 0 ? 'Thử lại sau ' + remaining + ' giây' : 'Kiểm tra lại đơn'}
              </Button>
            </>
          )}
        </>
      )}
    </Card>
  );
}

// The route may disappear while the POST is in flight. Its outcome belongs to
// the original owner and request, not to whichever hold is currently displayed.
export function CheckoutBooking({ showtimeId, children, onRedirectToPayment }) {
  const auth = useOptionalAuth();
  const { state, dispatch } = useBooking();
  const client = useQueryClient();
  const view = useId();
  const owner = ownerOf(auth);
  const order =
    state.order?.owner === owner && state.order.showtimeId === showtimeId ? state.order : null;
  const { mutateAsync, reset } = useMutation({
    mutationFn: (attempt) => postBooking(auth, attempt),
    retry: false,
    networkMode: 'always',
    gcTime: 0,
  });

  async function submit(input, replay = false) {
    let attempt;
    try {
      attempt = replay ? order.attempt : prepareBooking(auth, state.hold, input);
    } catch {
      throw Object.assign(new Error('Vui lòng kiểm tra lại thông tin đặt vé.'), { status: 422 });
    }
    dispatch({ type: 'BOOKING_SENT', payload: { attempt, view: replay ? null : view } });
    try {
      const result = await mutateAsync(attempt);
      dispatch({
        type: 'BOOKING_SETTLED',
        payload: {
          key: attempt.key,
          outcome: {
            status: 'created',
            receipt: result.data,
            paymentView: view,
            replayed: replay,
            contact: JSON.parse(attempt.body).guest?.email,
          },
        },
      });
      client.removeQueries({ queryKey: ['seat-holds', 'active', attempt.owner] });
      return result;
    } catch (error) {
      const outcome = bookingFailure(error, replay);
      if (outcome.code === 'PRICE_CHANGED') {
        const { combos, expectedTotalAmount } = JSON.parse(attempt.body);
        outcome.rejectedQuote = { combos, expectedTotalAmount };
      }
      dispatch({ type: 'BOOKING_SETTLED', payload: { key: attempt.key, outcome } });
      if (!replay) throw error;
    } finally {
      reset();
    }
  }

  if (order?.status === 'created')
    return (
      <CheckoutPayment
        key={order.receipt.bookingId}
        order={order}
        view={view}
        onRedirectToPayment={onRedirectToPayment}
      />
    );
  if (order && order.status !== 'rejected' && !(order.status === 'pending' && order.view === view))
    return <BookingResult key={order.status} order={order} retry={() => submit(null, true)} />;
  return children(owner ? submit : undefined);
}
