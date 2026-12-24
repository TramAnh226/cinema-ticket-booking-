import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useIsMutating, useMutation } from '@tanstack/react-query';
import { Link } from 'react-router';
import { formatVND } from '@cinema/shared';
import { useBooking } from '@/contexts/BookingContext';
import { useOptionalAuth } from '@/contexts/AuthContext';
import { ownerOf } from '@/lib/checkoutHoldApi';
import { createBookingPaymentSession } from '@/lib/bookingApi';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { validatePaymentUrl } from './bookingStatus';

const messages = {
  BOOKING_EXPIRED: 'Đơn đã hết hạn thanh toán.',
  BOOKING_NOT_PAYABLE: 'Đơn không còn chờ thanh toán. Vui lòng tra cứu trạng thái vé.',
  SHOWTIME_NOT_ON_SALE: 'Suất chiếu đã ngừng bán hoặc đã bắt đầu.',
  BOOKING_NOT_FOUND: 'Không tìm thấy đơn trong phiên này. Vui lòng tra cứu lại.',
};

function paymentLink(session, bookingId) {
  if (session?.bookingId !== bookingId || !(Date.parse(session.paymentExpiresAt) > Date.now()))
    return null;
  const checked = validatePaymentUrl(session.paymentUrl);
  return checked.valid ? checked.url : null;
}

function redirect(url) {
  window.location.assign(url);
}

export function CheckoutPayment({ order, view, onRedirectToPayment = redirect }) {
  const { dispatch } = useBooking();
  const auth = useOptionalAuth();
  const { receipt, owner, contact, paymentView, paymentError, retryAt } = order;
  const { bookingId, bookingCode, totalAmount } = receipt;
  const currentAuth = useRef(auth);
  const busy = useRef(false);
  const [now, setNow] = useState(Date.now);
  const waiting = retryAt > now;
  const terminal = Object.hasOwn(messages, paymentError);
  const mutationKey = ['checkout', 'payment', owner, bookingId];
  const pending = useIsMutating({ mutationKey }) > 0;
  const { mutateAsync } = useMutation({
    mutationKey,
    retry: false,
    gcTime: 0,
    networkMode: 'always',
    mutationFn: async () => {
      if (ownerOf(currentAuth.current) !== owner) throw new Error('Phiên đã thay đổi.');
      return createBookingPaymentSession({
        bookingId,
        contact,
        omitAuth: !currentAuth.current.user,
      });
    },
  });

  useLayoutEffect(() => {
    currentAuth.current = auth;
    return () => {
      currentAuth.current = null;
    };
  }, [auth]);

  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.min(1000, retryAt - now));
    return () => clearTimeout(timer);
  }, [waiting, retryAt, now]);

  const proceed = useCallback(
    async (fresh = false) => {
      if (busy.current || pending || terminal || waiting || ownerOf(currentAuth.current) !== owner)
        return;
      busy.current = true;
      dispatch({ type: 'PAYMENT_STARTED', payload: { bookingId } });
      try {
        // Only the first visit following a new POST can trust its initial link.
        // A replay or Back may point to a failed session, even before its deadline.
        let url = fresh && paymentLink(receipt, bookingId);
        if (!url) url = paymentLink(await mutateAsync(), bookingId);
        if (ownerOf(currentAuth.current) !== owner) return;
        if (!url) throw new Error('Chưa có phiên thanh toán hợp lệ.');
        onRedirectToPayment(url);
      } catch (error) {
        if (ownerOf(currentAuth.current) !== owner) return;
        const limited = error.status === 429;
        dispatch({
          type: 'PAYMENT_FAILED',
          payload: {
            bookingId,
            code: limited ? 'RATE_LIMITED' : error.code || 'PAYMENT_SERVICE_UNAVAILABLE',
            retryAt: limited ? Date.now() + (Number(error.retryAfter) || 5) * 1000 : null,
          },
        });
        setNow(Date.now());
      } finally {
        busy.current = false;
      }
    },
    [
      bookingId,
      dispatch,
      mutateAsync,
      onRedirectToPayment,
      owner,
      pending,
      receipt,
      terminal,
      waiting,
    ],
  );

  useEffect(() => {
    if (paymentView !== view) return;
    // Cancel the automatic start when the user leaves before the next turn.
    const timer = setTimeout(() => proceed(!order.replayed), 0);
    return () => clearTimeout(timer);
  }, [order.replayed, paymentView, proceed, view]);

  return (
    <Card className="mx-auto max-w-lg items-center gap-4 p-6 text-center sm:p-8">
      <h1 role="status" className="text-xl font-bold">
        {terminal ? 'Thông tin đơn vé' : 'Đã tạo đơn vé. Đang chờ thanh toán.'}
      </h1>
      <p>
        Mã đặt chỗ <strong className="tracking-wide">{bookingCode}</strong>
      </p>
      <p>Tổng tiền {formatVND(totalAmount)}</p>
      {paymentError && (
        <p role="alert" className="text-destructive">
          {terminal
            ? messages[paymentError]
            : paymentError === 'RATE_LIMITED'
              ? 'Bạn thao tác quá nhanh. Vui lòng chờ để thử lại.'
              : 'Chưa mở được trang thanh toán. Bạn có thể thử lại với đơn này.'}
        </p>
      )}
      {!terminal && (
        <Button
          className="min-h-11"
          disabled={pending || waiting || paymentView === view}
          onClick={() => proceed()}
        >
          {pending || paymentView === view
            ? 'Đang mở trang thanh toán…'
            : waiting
              ? 'Thử lại sau ' + Math.ceil((retryAt - now) / 1000) + ' giây'
              : paymentError
                ? 'Thử lại thanh toán'
                : 'Tiếp tục thanh toán'}
        </Button>
      )}
      <Button asChild className="min-h-11" variant={terminal ? 'default' : 'outline'}>
        <Link to={'/lookup?bookingCode=' + encodeURIComponent(bookingCode)}>Tra cứu vé</Link>
      </Button>
    </Card>
  );
}
