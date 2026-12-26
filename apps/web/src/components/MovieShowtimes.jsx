
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useInfiniteQuery } from '@tanstack/react-query';
import { CalendarDays, Clock, MapPin } from 'lucide-react';
import { formatTimeVN } from '@cinema/shared';
import { apiFetch } from '@/lib/apiClient';

const TIME_SLOT_OPTIONS = [
  { value: '', label: 'Tất cả khung giờ' },
  { value: 'morning', label: 'Sáng (06:00 - 12:00)' },
  { value: 'afternoon', label: 'Chiều (12:00 - 18:00)' },
  { value: 'evening', label: 'Tối (18:00 - 24:00)' },
  { value: 'night', label: 'Khuya (00:00 - 06:00)' },
];

const SHOWTIME_PAGE_SIZE = 100;
const MAX_SHOWTIME_PAGES_PER_BATCH = 20;

function parseTotalPages(response) {
  const raw = Number(response?.pagination?.totalPages ?? 1);
  if (!Number.isFinite(raw) || raw < 1) return 1;
  return Math.floor(raw);
}

function parseTotalCount(response) {
  const raw = Number(response?.pagination?.total);
  if (!Number.isFinite(raw) || raw < 0) return null;
  return Math.floor(raw);
}

async function fetchShowtimeBatch({
  date,
  movieId,
  timeSlot,
  startPage = 1,
  signal,
}) {
  const buildUrl = (page) => {
    const params = new URLSearchParams({
      date,
      movieId,
      pageSize: String(SHOWTIME_PAGE_SIZE),
    });
    if (page > 1) {
      params.set('page', String(page));
    }
    if (timeSlot) {
      params.set('timeSlot', timeSlot);
    }
    return `/showtimes?${params.toString()}`;
  };

  const firstResponse = await apiFetch(buildUrl(startPage), { signal });
  let totalPages = parseTotalPages(firstResponse);
  let total = parseTotalCount(firstResponse);
  const maxPageInBatch = startPage + MAX_SHOWTIME_PAGES_PER_BATCH - 1;

  const responses = [firstResponse];
  let lastLoadedPage = startPage;

  for (
    let page = startPage + 1;
    page <= Math.min(totalPages, maxPageInBatch);
    page += 1
  ) {
    const nextResponse = await apiFetch(buildUrl(page), { signal });
    responses.push(nextResponse);
    lastLoadedPage = page;
    totalPages = Math.max(totalPages, parseTotalPages(nextResponse));
    const nextTotal = parseTotalCount(nextResponse);
    if (nextTotal !== null) {
      total = nextTotal;
    }
  }

  const items = [];
  for (const response of responses) {
    if (Array.isArray(response?.data)) {
      items.push(...response.data);
    }
  }

  return {
    items,
    lastLoadedPage,
    totalPages,
    total,
  };
}

function getTodayVN() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());

  const values = Object.fromEntries(
    parts.map((part) => [part.type, part.value]),
  );

  return `${values.year}-${values.month}-${values.day}`;
}

export function MovieShowtimes({ movie }) {
  const [date, setDate] = useState(getTodayVN());
  const [cinemaId, setCinemaId] = useState('');
  const [format, setFormat] = useState('');
  const [timeSlot, setTimeSlot] = useState('');

  const isQueryEnabled = Boolean(date && movie?.id);

  const showtimeQuery = useInfiniteQuery({
    queryKey: ['movie-showtimes', movie?.id ?? null, date, timeSlot],
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) =>
      fetchShowtimeBatch({
        date,
        movieId: movie.id,
        timeSlot,
        startPage: pageParam,
        signal,
      }),
    getNextPageParam: (lastBatch) =>
      lastBatch.lastLoadedPage < lastBatch.totalPages
        ? lastBatch.lastLoadedPage + 1
        : undefined,
    enabled: isQueryEnabled,
  });

  // Ở TanStack Query v5, isPending vẫn là true khi enabled=false; dùng isLoading để tránh kẹt trạng thái tải.
  const isLoadingShowtimes = isQueryEnabled && showtimeQuery.isLoading;
  const isInitialError =
    isQueryEnabled && showtimeQuery.isError && !showtimeQuery.data;
  const isLoadMoreError = isQueryEnabled && showtimeQuery.isFetchNextPageError;

  const latestBatch = showtimeQuery.data?.pages.at(-1) ?? null;

  const allShowtimes = useMemo(() => {
    if (!isQueryEnabled) return [];
    const pages = showtimeQuery.data?.pages ?? [];
    const merged = [];
    const seenIds = new Set();

    for (const batch of pages) {
      const items = Array.isArray(batch?.items) ? batch.items : [];
      for (const showtime of items) {
        if (showtime?.movieId && showtime.movieId !== movie?.id) continue;
        if (showtime?.id) {
          if (seenIds.has(showtime.id)) continue;
          seenIds.add(showtime.id);
        }
        merged.push(showtime);
      }
    }

    return merged;
  }, [isQueryEnabled, showtimeQuery.data, movie?.id]);

  const cinemas = useMemo(() => {
    const unique = new Map();

    allShowtimes.forEach((showtime) => {
      unique.set(showtime.cinemaId, {
        id: showtime.cinemaId,
        name: showtime.cinemaName,
      });
    });

    return [...unique.values()];
  }, [allShowtimes]);

  const filteredShowtimes = useMemo(
    () =>
      allShowtimes.filter((showtime) => {
        const matchesCinema =
          !cinemaId || showtime.cinemaId === cinemaId;
        const matchesFormat =
          !format || showtime.format === format;

        return matchesCinema && matchesFormat;
      }),
    [allShowtimes, cinemaId, format],
  );

  const groupedShowtimes = useMemo(() => {
    const groups = new Map();

    filteredShowtimes.forEach((showtime) => {
      if (!groups.has(showtime.cinemaId)) {
        groups.set(showtime.cinemaId, {
          name: showtime.cinemaName,
          address: showtime.cinemaAddress,
          city: showtime.cinemaCity,
          sessions: [],
        });
      }

      groups.get(showtime.cinemaId).sessions.push(showtime);
    });

    return [...groups.entries()];
  }, [filteredShowtimes]);

  return (
    <section className="scroll-mt-6 space-y-5 border-t border-border pt-6">
      <div>
        <h2 className="text-2xl font-bold">Lịch chiếu</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Chọn ngày, rạp, định dạng và khung giờ để xem các suất chiếu.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="space-y-2 text-sm">
          <span className="font-medium">
            <CalendarDays className="mr-1 inline size-4" />
            Ngày chiếu
          </span>
          <input
            type="date"
            value={date}
            min={getTodayVN()}
            onChange={(event) => {
              setDate(event.target.value);
              setCinemaId('');
            }}
            className="h-11 w-full rounded-md border border-input bg-background px-3"
          />
        </label>

        <label className="space-y-2 text-sm">
          <span className="font-medium">
            <MapPin className="mr-1 inline size-4" />
            Rạp chiếu
          </span>
          <select
            value={cinemaId}
            onChange={(event) => setCinemaId(event.target.value)}
            className="h-11 w-full rounded-md border border-input bg-background px-3"
          >
            <option value="">Tất cả rạp</option>
            {cinemas.map((cinema) => (
              <option key={cinema.id} value={cinema.id}>
                {cinema.name}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-2 text-sm">
          <span className="font-medium">Định dạng</span>
          <select
            value={format}
            onChange={(event) => setFormat(event.target.value)}
            className="h-11 w-full rounded-md border border-input bg-background px-3"
          >
            <option value="">Tất cả định dạng</option>
            <option value="2D">2D</option>
            <option value="3D">3D</option>
            <option value="IMAX">IMAX</option>
          </select>
        </label>

        <label className="space-y-2 text-sm">
          <span className="font-medium">
            <Clock className="mr-1 inline size-4" />
            Khung giờ
          </span>
          <select
            value={timeSlot}
            onChange={(event) => {
              setTimeSlot(event.target.value);
              setCinemaId('');
            }}
            className="h-11 w-full rounded-md border border-input bg-background px-3"
          >
            {TIME_SLOT_OPTIONS.map((option) => (
              <option key={option.value || 'all'} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {!date && (
        <p className="py-8 text-center text-sm text-muted-foreground">
          Vui lòng chọn ngày chiếu để xem lịch chiếu.
        </p>
      )}

      {isLoadingShowtimes && (
        <p className="py-8 text-center text-sm text-muted-foreground">
          Đang tải suất chiếu...
        </p>
      )}

      {isInitialError && (
        <div role="alert" className="py-8 text-center text-sm">
          <p>Không tải được lịch chiếu.</p>
          <button
            type="button"
            onClick={() => showtimeQuery.refetch()}
            className="mt-2 underline"
          >
            Thử lại
          </button>
        </div>
      )}

      {isQueryEnabled &&
        !isLoadingShowtimes &&
        !isInitialError &&
        groupedShowtimes.length === 0 && (
          <p className="py-8 text-center text-sm text-muted-foreground">
            {showtimeQuery.hasNextPage
              ? 'Chưa có suất chiếu phù hợp trong các trang đã tải. Hãy tải thêm suất chiếu.'
              : 'Thông tin suất chiếu đang được cập nhật.'}
          </p>
        )}

      <div className="space-y-4">
        {groupedShowtimes.map(([id, cinema]) => (
          <article
            key={id}
            className="rounded-xl border border-border bg-card p-5"
          >
            <h3 className="font-semibold">{cinema.name}</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              {cinema.address}
              {cinema.city ? `, ${cinema.city}` : ''}
            </p>

            <div className="mt-4 flex flex-wrap gap-3">
              {cinema.sessions.map((session) => (
                <Link
                  key={session.id}
                  to={`/showtimes/${session.id}/seats`}
                  state={{ movieSlug: movie.slug }}
                  aria-label={`Chọn ghế lúc ${formatTimeVN(session.startsAt)}, ${session.format}, ${session.screenName}, ${cinema.name}`}
                  className="min-w-28 rounded-lg border border-border p-3 text-center hover:border-brand hover:bg-brand/5 focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <p className="text-lg font-bold text-brand">
                    {formatTimeVN(session.startsAt)}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {session.format} · {session.screenName}
                  </p>
                </Link>
              ))}
            </div>
          </article>
        ))}
      </div>

      {isQueryEnabled &&
        !isLoadingShowtimes &&
        !isInitialError &&
        (showtimeQuery.hasNextPage || isLoadMoreError) && (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-border bg-muted/30 p-4 text-center text-sm">
            {isLoadMoreError ? (
              <p role="alert" className="text-destructive">
                Không tải được các suất chiếu tiếp theo.
              </p>
            ) : (
              <p className="text-muted-foreground">
                {typeof latestBatch?.total === 'number' &&
                latestBatch.total >= allShowtimes.length
                  ? `Đã tải ${allShowtimes.length.toLocaleString('vi-VN')} / ${latestBatch.total.toLocaleString('vi-VN')} suất chiếu (trang ${latestBatch.lastLoadedPage}/${latestBatch.totalPages}).`
                  : `Đã tải ${latestBatch?.lastLoadedPage ?? 0}/${latestBatch?.totalPages ?? 0} trang lịch chiếu.`}
              </p>
            )}
            <button
              type="button"
              onClick={() => showtimeQuery.fetchNextPage()}
              disabled={showtimeQuery.isFetchingNextPage}
              className="rounded-md border border-border bg-background px-4 py-2 font-medium text-foreground hover:border-brand hover:text-brand focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60"
            >
              {showtimeQuery.isFetchingNextPage
                ? 'Đang tải thêm suất chiếu...'
                : isLoadMoreError
                  ? 'Thử lại tải thêm'
                  : 'Tải thêm suất chiếu'}
            </button>
          </div>
        )}
    </section>
  );
}
