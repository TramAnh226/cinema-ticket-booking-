import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, CalendarDays, MapPin } from 'lucide-react';
import { formatDateVN, formatTimeVN, seatStatusParamsSchema } from '@cinema/shared';
import { apiFetch } from '@/lib/apiClient';
import { MoviePoster } from '@/components/MoviePoster';
import { SeatMap, SeatRow } from '@/components/booking/SeatMap';
import { ShowtimeSkeleton } from '@/components/booking/SeatSkeleton';
import { BookingSeat, SeatSelectionSummary } from '@/components/booking/SeatSelection';
import { Button } from '@/components/ui/button';
import { useBooking } from '@/contexts/BookingContext';
import { useSeatHold } from '@/components/booking/useSeatHold';
import { SeatHoldBoundary } from '@/components/booking/SeatHoldBoundary';
import { useOptionalAuth } from '@/contexts/AuthContext';

function selectSeats({ data }) {
  return data.map(({ id, rowLabel: row, colNumber: col, seatType: type, status }) => ({
    id,
    row,
    col,
    type,
    status,
    label: row + col,
  }));
}

function SeatRows({ seats, locked }) {
  const rows = new Map();
  let columns = 0;
  let rowLength = 1;
  for (const seat of seats) {
    const { row, col } = seat;
    if (!rows.has(row)) rows.set(row, []);
    rows.get(row).push(seat);
    columns = Math.max(columns, col);
    rowLength = Math.max(rowLength, row.length);
  }

  // All rows share the original column numbers, including gaps for aisles and inactive seats.
  return (
    <div
      className="mx-auto w-max pr-1 [--cell:2.875rem] sm:pr-9 sm:[--cell:3.25rem]"
      style={
        rowLength > 1
          ? { '--cell': rowLength === 2 ? '3.75rem' : '4.5rem', '--row-width': '2.5rem' }
          : undefined
      }
    >
      {Array.from(rows, ([row, items]) => (
        <SeatRow key={row} label={row}>
          <div
            data-columns={columns}
            className="grid"
            style={{ gridTemplateColumns: `repeat(${columns}, var(--cell))` }}
          >
            {items.map(({ status, ...seat }) => (
              <div key={seat.id} style={{ gridColumn: seat.col, gridRow: 1 }}>
                <BookingSeat seat={seat} status={status} locked={locked} />
              </div>
            ))}
          </div>
        </SeatRow>
      ))}
    </div>
  );
}

function ShowtimeInfo({ showtime }) {
  const { movieTitle, posterUrl, cinemaName, screenName, startsAt, format } = showtime;
  return (
    <div className="flex items-center gap-3 pb-1 sm:gap-4">
      <MoviePoster
        posterUrl={posterUrl}
        title={movieTitle}
        className="w-12 shrink-0 shadow-sm sm:w-14 [&>span]:sr-only"
      />
      <div className="grid min-w-0 flex-1 gap-1.5 text-sm wrap-anywhere md:grid-cols-[1fr_auto] md:items-center md:gap-x-6">
        <h2 className="text-lg leading-tight font-bold tracking-tight sm:text-xl">{movieTitle}</h2>
        <p className="flex items-center gap-2 text-muted-foreground md:col-start-1">
          <MapPin aria-hidden="true" className="size-4 shrink-0" />
          {cinemaName} · {screenName}
        </p>
        <p className="flex flex-wrap items-center gap-2 md:col-start-2 md:row-span-2 md:row-start-1 md:border-l md:pl-6 md:text-base">
          <CalendarDays aria-hidden="true" className="size-4 text-brand" />
          <time dateTime={startsAt} className="font-semibold">
            {formatTimeVN(startsAt)} · {formatDateVN(startsAt)}
          </time>
          <span className="rounded border border-brand/30 bg-brand/10 px-1.5 py-0.5 text-xs font-bold text-brand">
            {format}
          </span>
        </p>
      </div>
    </div>
  );
}

const SEAT_POLL_MS = 5000;

function retryDelay(error) {
  return error?.status === 429 ? (Number(error.retryAfter) || 5) * 1000 : 0;
}

function canRefresh({ state }) {
  return (
    state.error?.status !== 404 && Date.now() >= state.errorUpdatedAt + retryDelay(state.error)
  );
}

function SeatSession({ showtime }) {
  const checkout = useSeatHold(showtime.id, showtime.startsAt);
  return (
    <SeatHoldBoundary key={checkout.check} showtimeId={showtime.id} checkout={checkout}>
      <SeatPicker showtimeId={showtime.id} pricing={showtime.pricing} checkout={checkout} />
    </SeatHoldBoundary>
  );
}

function SeatPicker({ showtimeId, pricing, checkout }) {
  const { state, dispatch } = useBooking();
  const { locked, recheckHeld } = checkout;
  const seats = useQuery({
    queryKey: ['showtimes', showtimeId, 'seats'],
    enabled: !locked,
    queryFn: ({ signal }) => apiFetch(`/showtimes/${showtimeId}/seats`, { signal }),
    select: selectSeats,
    staleTime: 0,
    retry: false,
    refetchInterval: ({ state }) =>
      state.error?.status === 404 ? false : Math.max(SEAT_POLL_MS, retryDelay(state.error)),
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: canRefresh,
    refetchOnReconnect: canRefresh,
    refetchOnMount: canRefresh,
    retryOnMount: false,
  });

  useEffect(() => {
    if (state.showtimeId !== showtimeId) {
      dispatch({ type: 'INIT_SHOWTIME', payload: { showtimeId } });
    }
  }, [dispatch, state.showtimeId, showtimeId]);

  const { data, isSuccess, isFetchedAfterMount } = seats;
  useEffect(() => {
    // A cached snapshot from a previous visit may already be out of date.
    if (!locked && isSuccess && isFetchedAfterMount && !recheckHeld(data)) {
      dispatch({ type: 'SYNC_SEAT_AVAILABILITY', payload: { showtimeId, seats: data } });
    }
  }, [dispatch, showtimeId, data, isSuccess, isFetchedAfterMount, locked, recheckHeld]);

  if (seats.error?.status === 404) {
    return <p role="alert">Không tìm thấy suất chiếu. Vui lòng chọn suất khác.</p>;
  }
  const ready = data?.length > 0 && state.showtimeId === showtimeId;
  const paused = seats.fetchStatus === 'paused';
  const limited = seats.error?.status === 429;
  const removed = state.showtimeId === showtimeId && state.removedSeatLabels.length > 0;
  const hasAvailable = data?.some((seat) => seat.status === 'available');
  const available = new Set(
    data?.filter((seat) => seat.status === 'available').map((seat) => seat.id),
  );
  const canSubmit =
    isSuccess &&
    isFetchedAfterMount &&
    !paused &&
    state.selectedSeats.every(({ id }) => available.has(id));
  return (
    <SeatMap
      loading={(seats.isPending && !paused) || state.showtimeId !== showtimeId}
      error={!data && (seats.isError || paused)}
      onRetry={limited || paused ? undefined : () => seats.refetch()}
      notice={
        <>
          {(seats.isError || paused) && (
            <p role="status" className="px-4 pb-3 text-center text-sm text-warning">
              {limited ? 'Đang chờ cập nhật sơ đồ ghế.' : 'Chưa thể cập nhật sơ đồ ghế.'}
              {data && ' Trạng thái ghế có thể đã thay đổi.'} Hệ thống sẽ tự thử lại.
            </p>
          )}
          {removed && (
            <p role="status" className="px-4 pb-3 text-center text-sm text-warning">
              Ghế {state.removedSeatLabels.join(', ')} đã được bỏ khỏi lựa chọn vì không còn trống.
              {hasAvailable && ' Vui lòng chọn ghế khác.'}
            </p>
          )}
        </>
      }
      summary={
        ready && (
          <SeatSelectionSummary
            pricing={pricing}
            seats={data}
            checkout={
              state.hold === undefined
                ? null
                : {
                    ...checkout,
                    disabled: checkout.disabled || !canSubmit,
                  }
            }
          />
        )
      }
    >
      {ready ? <SeatRows seats={data} locked={locked} /> : null}
    </SeatMap>
  );
}

function ShowtimeSeats({ showtime }) {
  const auth = useOptionalAuth();
  const { state } = useBooking();
  const start = Date.parse(showtime.startsAt);
  const [started, setStarted] = useState(() => start <= Date.now());
  useEffect(() => {
    // Recheck long delays before the browser's maximum timeout.
    let timer;
    function checkStart() {
      const remaining = start - Date.now();
      if (remaining > 0) timer = setTimeout(checkStart, Math.min(remaining, 2147483647));
      else setStarted(true);
    }
    checkStart();
    return () => clearTimeout(timer);
  }, [start]);

  return (
    <>
      <ShowtimeInfo showtime={showtime} />
      {started || showtime.status !== 'on_sale' ? (
        <p role="status">Suất chiếu đã bắt đầu hoặc ngừng bán. Vui lòng chọn suất khác.</p>
      ) : (
        <SeatSession
          key={JSON.stringify([auth?.isInitializing, auth?.user?.id, state.holdTransfer])}
          showtime={showtime}
        />
      )}
    </>
  );
}

export default function SeatMapPage() {
  const { showtimeId } = useParams();
  useEffect(() => {
    const main = document.getElementById('main-content');
    main?.focus({ preventScroll: true });
    if (main) window.scrollTo(0, 0);
  }, [showtimeId]);
  const slug = useLocation().state?.movieSlug;
  const valid = seatStatusParamsSchema.safeParse({ showtimeId }).success;
  const detail = useQuery({
    queryKey: ['showtimes', showtimeId],
    queryFn: ({ signal }) => apiFetch(`/showtimes/${showtimeId}`, { signal }),
    enabled: valid,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  let content;
  if (!valid || [400, 404].includes(detail.error?.status)) {
    content = <p role="alert">Không tìm thấy suất chiếu. Vui lòng chọn suất khác.</p>;
  } else if (detail.isPending) {
    content = <ShowtimeSkeleton />;
  } else if (detail.isError || !detail.data?.data) {
    content = (
      <div role="alert" className="space-y-3">
        <p>Không tải được thông tin suất chiếu.</p>
        <Button onClick={() => detail.refetch()}>Thử lại</Button>
      </div>
    );
  } else {
    const showtime = detail.data.data;
    content = <ShowtimeSeats key={showtime.id + showtime.startsAt} showtime={showtime} />;
  }

  return (
    <div className="mx-auto max-w-5xl space-y-3 sm:space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Chọn ghế</h1>
        <Button asChild variant="outline">
          <Link to={slug ? `/movies/${slug}#lich-chieu` : '/movies'}>
            <ArrowLeft aria-hidden="true" />
            {slug ? 'Đổi suất' : 'Danh sách phim'}
          </Link>
        </Button>
      </div>
      {content}
    </div>
  );
}
