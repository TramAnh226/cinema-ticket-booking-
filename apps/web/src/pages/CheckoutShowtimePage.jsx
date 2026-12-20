import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { showtimeDetailParamsSchema, updatePricingRuleSchema } from '@cinema/shared';
import { CalendarX2 } from 'lucide-react';
import { useBooking } from '@/contexts/BookingContext';
import { comboListOptions } from '@/lib/catalogApi';
import { apiFetch } from '@/lib/apiClient';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { CheckoutPage } from './CheckoutPage';

function CheckoutNotice({ children, retryQuery }) {
  return (
    <Card className="mx-auto max-w-lg items-center gap-4 p-6 text-center sm:p-8">
      <CalendarX2 aria-hidden="true" className="size-9 text-brand" />
      <h1 className="text-xl font-bold">Chưa thể tiếp tục đặt vé</h1>
      <p role="alert" className="text-muted-foreground">
        {children}
      </p>
      <div className="flex flex-wrap justify-center gap-3">
        {retryQuery && (
          <Button disabled={retryQuery.isFetching} onClick={() => retryQuery.refetch()}>
            {retryQuery.isFetching ? 'Đang tải…' : 'Thử lại'}
          </Button>
        )}
        <Button asChild variant={retryQuery ? 'outline' : 'default'}>
          <Link to="/movies">Chọn suất khác</Link>
        </Button>
      </div>
    </Card>
  );
}

function CheckoutWithCombos({ showtime, blocked }) {
  const [page, setPage] = useState(1);
  const combos = useQuery({ ...comboListOptions(page), enabled: !blocked });
  return (
    <CheckoutPage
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

function ShowtimeCheckout({ showtime, retryQuery, notice }) {
  const { state } = useBooking();
  const start = Date.parse(showtime.startsAt);
  const [started, setStarted] = useState(() => start <= Date.now());

  useEffect(() => {
    let timer;
    function checkStart() {
      const remaining = start - Date.now();
      // Browser timeouts are limited to a signed 32-bit delay.
      if (remaining > 0) timer = setTimeout(checkStart, Math.min(remaining, 2147483647));
      else setStarted(true);
    }
    checkStart();
    return () => clearTimeout(timer);
  }, [start]);

  if (started) return <CheckoutNotice>Suất chiếu đã bắt đầu.</CheckoutNotice>;
  if (
    state.showtimeId?.toLowerCase() !== showtime.id.toLowerCase() ||
    !state.selectedSeats.length
  ) {
    return (
      <CheckoutNotice>Vui lòng chọn ghế cho suất chiếu này trước khi tiếp tục.</CheckoutNotice>
    );
  }
  // Keep the form mounted during a failed refetch, but prevent interaction with stale data.
  const blocked = Boolean(retryQuery);
  return (
    <>
      {blocked && <CheckoutNotice retryQuery={retryQuery}>{notice}</CheckoutNotice>}
      <fieldset hidden={blocked} disabled={blocked} className="min-w-0">
        <CheckoutWithCombos showtime={showtime} blocked={blocked} />
      </fieldset>
    </>
  );
}

export default function CheckoutShowtimePage() {
  const showtimeId = useParams().showtimeId?.toLowerCase();
  const valid = showtimeDetailParamsSchema.safeParse({ id: showtimeId }).success;
  const detail = useQuery({
    queryKey: ['showtimes', showtimeId],
    queryFn: ({ signal }) => apiFetch(`/showtimes/${showtimeId}`, { signal }),
    enabled: valid,
    retry: false,
  });

  if (!valid || [400, 404].includes(detail.error?.status)) {
    return <CheckoutNotice>Không tìm thấy suất chiếu.</CheckoutNotice>;
  }
  if (detail.isPending) return <p role="status">Đang tải thông tin suất chiếu…</p>;
  return <CheckoutDetail key={showtimeId} showtimeId={showtimeId} detail={detail} />;
}

function CheckoutDetail({ showtimeId, detail }) {
  const [lastValid, setLastValid] = useState(null);
  const current = detail.data?.data;
  const matches = current?.id?.toLowerCase() === showtimeId;
  if (matches && current.status !== 'on_sale') {
    return <CheckoutNotice>Suất chiếu hiện không mở bán.</CheckoutNotice>;
  }

  let notice;
  if (!matches || !Number.isFinite(Date.parse(current.startsAt)) || detail.isRefetchError) {
    notice = 'Không tải được thông tin suất chiếu.';
  } else if (
    current.pricing?.basePrice == null ||
    !updatePricingRuleSchema.safeParse(current.pricing).success
  ) {
    notice = 'Chưa có giá vé cho suất chiếu này.';
  }

  // Only keep the previous checkout mounted behind a disabled fieldset.
  // An incomplete first response must never initialize a quote.
  if (!notice && current !== lastValid) setLastValid(current);
  const showtime = notice ? lastValid : current;
  if (!showtime) return <CheckoutNotice retryQuery={detail}>{notice}</CheckoutNotice>;

  return (
    <ShowtimeCheckout
      key={Date.parse(showtime.startsAt)}
      showtime={showtime}
      retryQuery={notice ? detail : null}
      notice={notice}
    />
  );
}
