import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useQueries, useQuery } from '@tanstack/react-query';
import { showtimeDetailParamsSchema, updatePricingRuleSchema } from '@cinema/shared';
import { CalendarX2 } from 'lucide-react';
import { useBooking } from '@/contexts/BookingContext';
import { CheckoutBooking } from '@/components/booking/CheckoutBooking';
import { CheckoutHoldBoundary } from '@/components/booking/CheckoutHoldBoundary';
import { comboListOptions, readSelectedCombo } from '@/lib/catalogApi';
import { apiFetch } from '@/lib/apiClient';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { CheckoutPage } from './CheckoutPage';

function CheckoutNotice({ children, retryQuery, seatsFor }) {
  return (
    <Card className="mx-auto max-w-lg items-center gap-4 p-6 text-center sm:p-8">
      <CalendarX2 aria-hidden="true" className="size-9 text-brand" />
      <h1 className="text-xl font-bold">Chưa thể tiếp tục đặt vé</h1>
      <p role="alert" className="text-muted-foreground">
        {children}
      </p>
      <div className="flex flex-wrap justify-center gap-3">
        {seatsFor && (
          <Button asChild>
            <Link replace to={'/showtimes/' + seatsFor + '/seats'}>
              Chọn lại ghế
            </Link>
          </Button>
        )}
        {retryQuery && (
          <Button disabled={retryQuery.isFetching} onClick={() => retryQuery.refetch()}>
            {retryQuery.isFetching ? 'Đang tải…' : 'Thử lại'}
          </Button>
        )}
        <Button asChild variant={retryQuery || seatsFor ? 'outline' : 'default'}>
          <Link to="/movies">Chọn suất khác</Link>
        </Button>
      </div>
    </Card>
  );
}

function CheckoutWithCombos({ showtime, stopNotice, retryNotice, onConfirm }) {
  const { state } = useBooking();
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const [savedIds] = useState(() => Object.keys(state.combos));
  const blocked = Boolean(stopNotice || retryNotice);
  const combos = useQuery({ ...comboListOptions(page), enabled: !blocked && !!state.hold });
  const checks = useQueries({
    queries: savedIds
      .filter((id) => state.combos[id])
      .map((id) => ({
        queryKey: ['catalog', 'combo', id],
        queryFn: ({ signal }) => readSelectedCombo(id, signal),
        staleTime: 0,
        gcTime: 0,
        retry: false,
        enabled: !blocked && !!state.hold,
      })),
  });
  return (
    <CheckoutPage
      onReleased={() => navigate('/showtimes/' + showtime.id + '/seats', { replace: true })}
      comboChecks={checks}
      onConfirm={onConfirm}
      stopNotice={stopNotice}
      retryNotice={retryNotice}
      showtime={showtime}
      pricing={showtime.pricing}
      comboOptions={combos.data?.data}
      comboList={{
        page,
        updatedAt: combos.dataUpdatedAt,
        totalPages: combos.data?.pagination.totalPages,
        onPageChange: setPage,
        loading: combos.isPending || (combos.isError && combos.isFetching),
        error: combos.isError,
        onRetry: () => combos.refetch(),
      }}
    />
  );
}

function ShowtimeCheckout({ showtime, stopNotice, retryNotice, onConfirm }) {
  const { state } = useBooking();
  const start = Date.parse(showtime.startsAt);
  const [startedAt, setStartedAt] = useState(() => (start <= Date.now() ? start : null));

  useEffect(() => {
    let timer;
    function checkStart() {
      clearTimeout(timer);
      const remaining = start - Date.now();
      // Browser timeouts are limited to a signed 32-bit delay.
      if (remaining > 0) timer = setTimeout(checkStart, Math.min(remaining, 2147483647));
      else setStartedAt(start);
    }
    checkStart();
    window.addEventListener('pageshow', checkStart);
    document.addEventListener('visibilitychange', checkStart);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pageshow', checkStart);
      document.removeEventListener('visibilitychange', checkStart);
    };
  }, [start]);

  const stop =
    stopNotice ??
    (startedAt === start ? <CheckoutNotice>Suất chiếu đã bắt đầu.</CheckoutNotice> : null);
  if (
    state.showtimeId?.toLowerCase() !== showtime.id.toLowerCase() ||
    !state.selectedSeats.length
  ) {
    return (
      stop ?? (
        <CheckoutNotice seatsFor={showtime.id}>
          Vui lòng chọn ghế cho suất chiếu này trước khi tiếp tục.
        </CheckoutNotice>
      )
    );
  }
  return (
    <CheckoutWithCombos
      onConfirm={onConfirm}
      showtime={showtime}
      stopNotice={stop}
      retryNotice={retryNotice}
    />
  );
}

export default function CheckoutShowtimePage({ onConfirm, onRedirectToPayment }) {
  const showtimeId = useParams().showtimeId?.toLowerCase();
  const { state } = useBooking();
  const valid = showtimeDetailParamsSchema.safeParse({ id: showtimeId }).success;
  if (!valid) return <CheckoutNotice>Không tìm thấy suất chiếu.</CheckoutNotice>;
  return (
    <CheckoutBooking
      onRedirectToPayment={onRedirectToPayment}
      key={showtimeId}
      showtimeId={showtimeId}
    >
      {(submit) => (
        <CheckoutHoldBoundary showtimeId={showtimeId}>
          <ShowtimeData
            key={state.quoteRevision}
            showtimeId={showtimeId}
            onConfirm={onConfirm ?? submit}
          />
        </CheckoutHoldBoundary>
      )}
    </CheckoutBooking>
  );
}

function ShowtimeData({ showtimeId, onConfirm }) {
  const { state } = useBooking();
  const [resuming] = useState(() => Boolean(state.acceptedPricing));
  const detail = useQuery({
    queryKey: ['showtimes', showtimeId],
    queryFn: ({ signal }) => apiFetch(`/showtimes/${showtimeId}`, { signal }),
    refetchOnMount: resuming ? 'always' : true,
    retry: false,
  });

  return (
    <CheckoutDetail
      onConfirm={onConfirm}
      key={showtimeId}
      showtimeId={showtimeId}
      detail={detail}
      checkingPrice={resuming && !detail.isFetchedAfterMount && detail.isFetching}
    />
  );
}

function CheckoutDetail({ showtimeId, detail, onConfirm, checkingPrice }) {
  const [lastValid, setLastValid] = useState(null);
  const current = detail.data?.data;
  const matches = current?.id?.toLowerCase() === showtimeId;
  const stopNotice = [400, 404].includes(detail.error?.status) ? (
    <CheckoutNotice>Không tìm thấy suất chiếu.</CheckoutNotice>
  ) : matches && current.status !== 'on_sale' ? (
    <CheckoutNotice>Suất chiếu hiện không mở bán.</CheckoutNotice>
  ) : null;

  let notice;
  if (!matches || !Number.isFinite(Date.parse(current.startsAt)) || detail.isRefetchError) {
    notice = 'Không tải được thông tin suất chiếu.';
  } else if (
    current.pricing?.basePrice == null ||
    !updatePricingRuleSchema.safeParse(current.pricing).success
  ) {
    notice = 'Chưa có giá vé cho suất chiếu này.';
  }

  // Keep the same checkout across refetches so a submitted booking can settle.
  const retryNotice =
    detail.isPending || checkingPrice ? (
      <p role="status">Đang tải thông tin suất chiếu…</p>
    ) : notice ? (
      <CheckoutNotice retryQuery={detail}>{notice}</CheckoutNotice>
    ) : null;
  if (!stopNotice && !retryNotice && current !== lastValid) setLastValid(current);
  const showtime = stopNotice || retryNotice ? lastValid : current;
  if (!showtime)
    return (
      <CheckoutPage showtimeId={showtimeId} stopNotice={stopNotice} retryNotice={retryNotice} />
    );
  return (
    <ShowtimeCheckout
      showtime={showtime}
      onConfirm={onConfirm}
      stopNotice={stopNotice}
      retryNotice={retryNotice}
    />
  );
}
