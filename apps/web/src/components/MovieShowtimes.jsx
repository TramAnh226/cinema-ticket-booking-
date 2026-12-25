
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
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
const MAX_SHOWTIME_PAGES = 20;

function parseTotalPages(response) {
  const raw = Number(response?.pagination?.totalPages ?? 1);
  if (!Number.isFinite(raw) || raw < 1) return 1;
  return Math.min(Math.floor(raw), MAX_SHOWTIME_PAGES);
}

async function fetchAllMovieShowtimes({ date, movieId, timeSlot, signal }) {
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

  const firstResponse = await apiFetch(buildUrl(1), { signal });
  let totalPages = parseTotalPages(firstResponse);

  if (totalPages <= 1) {
    return firstResponse;
  }

  const responses = [firstResponse];
  for (let page = 2; page <= totalPages; page += 1) {
    const nextResponse = await apiFetch(buildUrl(page), { signal });
    responses.push(nextResponse);
    totalPages = Math.max(totalPages, parseTotalPages(nextResponse));
  }

  const merged = [];
  const seenIds = new Set();
  for (const response of responses) {
    const items = Array.isArray(response?.data) ? response.data : [];
    for (const item of items) {
      if (item?.id) {
        if (seenIds.has(item.id)) continue;
        seenIds.add(item.id);
      }
      merged.push(item);
    }
  }

  return {
    ...firstResponse,
    data: merged,
    pagination: {
      ...firstResponse.pagination,
      page: 1,
      pageSize: merged.length,
      total: firstResponse.pagination?.total ?? merged.length,
      totalPages: 1,
    },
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

  const showtimeQuery = useQuery({
    queryKey: ['movie-showtimes', movie?.id ?? null, date, timeSlot],
    queryFn: ({ signal }) =>
      fetchAllMovieShowtimes({
        date,
        movieId: movie.id,
        timeSlot,
        signal,
      }),
    enabled: isQueryEnabled,
  });

  // Ở TanStack Query v5, isPending vẫn là true khi enabled=false; dùng isLoading để tránh kẹt trạng thái tải.
  const isLoadingShowtimes = isQueryEnabled && showtimeQuery.isLoading;

  const allShowtimes = useMemo(() => {
    if (!isQueryEnabled) return [];
    return (showtimeQuery.data?.data ?? []).filter(
      (showtime) => !showtime.movieId || showtime.movieId === movie?.id,
    );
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

      {isQueryEnabled && showtimeQuery.isError && (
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
        !showtimeQuery.isError &&
        groupedShowtimes.length === 0 && (
          <p className="py-8 text-center text-sm text-muted-foreground">
            Thông tin suất chiếu đang được cập nhật.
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
    </section>
  );
}
