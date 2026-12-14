import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { CalendarDays, Clock3, Film, MapPin } from 'lucide-react';
import { formatDateVN, formatTimeVN } from '@cinema/shared';
import { apiFetch } from '@/lib/apiClient';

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

export default function MovieDetailPage() {
  const { slug } = useParams();
  const [date, setDate] = useState(getTodayVN());
  const [cinemaId, setCinemaId] = useState('');
  const [format, setFormat] = useState('');

  const movieQuery = useQuery({
    queryKey: ['movie-detail', slug],
    queryFn: () => apiFetch(`/movies/by-slug/${encodeURIComponent(slug)}`),
    enabled: Boolean(slug),
  });

  const showtimeQuery = useQuery({
    queryKey: ['movie-showtimes', date],
    queryFn: () =>
      apiFetch(`/showtimes?${new URLSearchParams({ date })}`),
    enabled: Boolean(date),
  });

  const movie = movieQuery.data?.data;

  const allShowtimes = useMemo(
    () =>
      (showtimeQuery.data?.data ?? []).filter(
        (showtime) => showtime.movie_id === movie?.id,
      ),
    [showtimeQuery.data, movie?.id],
  );

  const cinemas = useMemo(() => {
    const unique = new Map();

    allShowtimes.forEach((showtime) => {
      unique.set(showtime.cinema_id, {
        id: showtime.cinema_id,
        name: showtime.cinema_name,
        address: showtime.cinema_address,
        city: showtime.cinema_city,
      });
    });

    return [...unique.values()];
  }, [allShowtimes]);

  const selectedCinemaId = cinemas.some(
    (cinema) => cinema.id === cinemaId,
  )
    ? cinemaId
    : '';

  const filteredShowtimes = useMemo(
    () =>
      allShowtimes.filter((showtime) => {
        const matchesCinema =
          !selectedCinemaId || showtime.cinema_id === selectedCinemaId;
        const matchesFormat =
          !format || showtime.format === format;

        return matchesCinema && matchesFormat;
      }),
    [allShowtimes, selectedCinemaId, format],
  );

  const groupedShowtimes = useMemo(() => {
    const groups = new Map();

    filteredShowtimes.forEach((showtime) => {
      if (!groups.has(showtime.cinema_id)) {
        groups.set(showtime.cinema_id, {
          name: showtime.cinema_name,
          address: showtime.cinema_address,
          city: showtime.cinema_city,
          sessions: [],
        });
      }

      groups.get(showtime.cinema_id).sessions.push(showtime);
    });

    return [...groups.entries()];
  }, [filteredShowtimes]);

  if (movieQuery.isPending) {
    return <p className="py-12 text-center">Đang tải thông tin phim...</p>;
  }

  if (movieQuery.isError) {
    return (
      <section className="mx-auto max-w-xl py-12 text-center">
        <h1 className="text-xl font-bold">Không thể tải thông tin phim</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {movieQuery.error.message}
        </p>
        <Link className="mt-4 inline-block text-brand underline" to="/">
          Về trang chủ
        </Link>
      </section>
    );
  }

  if (!movie) {
    return <p className="py-12 text-center">Không tìm thấy phim.</p>;
  }

  return (
    <section className="space-y-8">
      <Link
        to="/"
        className="inline-flex min-h-10 items-center text-sm text-muted-foreground hover:text-brand"
      >
        ← Quay lại trang chủ
      </Link>

      <div className="grid gap-6 md:grid-cols-[240px_1fr]">
        <div className="overflow-hidden rounded-2xl border border-border bg-muted">
          {movie.posterUrl ? (
            <img
              src={movie.posterUrl}
              alt={`Poster phim ${movie.title}`}
              className="aspect-[2/3] w-full object-cover"
            />
          ) : (
            <div className="flex aspect-[2/3] items-center justify-center">
              <Film className="size-16 text-muted-foreground" />
            </div>
          )}
        </div>

        <div className="space-y-4">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-brand">
              {movie.status === 'now_showing'
                ? 'Đang chiếu'
                : movie.status === 'coming_soon'
                  ? 'Sắp chiếu'
                  : 'Đã kết thúc'}
            </span>
            <h1 className="mt-2 text-3xl font-bold">{movie.title}</h1>
            {movie.originalTitle && (
              <p className="mt-1 text-sm text-muted-foreground">
                {movie.originalTitle}
              </p>
            )}
          </div>

          <div className="flex flex-wrap gap-2 text-sm">
            <span className="rounded-md bg-muted px-3 py-1">
              <Clock3 className="mr-1 inline size-4" />
              {movie.durationMinutes} phút
            </span>
            {movie.ageRating && (
              <span className="rounded-md bg-muted px-3 py-1">
                {movie.ageRating}
              </span>
            )}
            {movie.genres?.map((genre) => (
              <span
                key={genre.id}
                className="rounded-md bg-muted px-3 py-1"
              >
                {genre.name}
              </span>
            ))}
          </div>

          <div className="space-y-2 text-sm">
            {movie.director && (
              <p><strong>Đạo diễn:</strong> {movie.director}</p>
            )}
            {movie.castMembers && (
              <p><strong>Diễn viên:</strong> {movie.castMembers}</p>
            )}
            {movie.country && (
              <p><strong>Quốc gia:</strong> {movie.country}</p>
            )}
            {movie.language && (
              <p><strong>Ngôn ngữ:</strong> {movie.language}</p>
            )}
            {movie.releaseDate && (
              <p><strong>Ngày phát hành:</strong> {formatDateVN(movie.releaseDate)}</p>
            )}
          </div>

          {movie.description && (
            <div>
              <h2 className="font-semibold">Nội dung phim</h2>
              <p className="mt-2 whitespace-pre-line text-sm leading-7 text-muted-foreground">
                {movie.description}
              </p>
            </div>
          )}

          {movie.trailerUrl && (
            <a
              href={movie.trailerUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-block text-sm font-medium text-brand underline"
            >
              Xem trailer
            </a>
          )}
        </div>
      </div>

      <section
        id="movie-showtimes"
        aria-labelledby="showtimes-title"
        className="space-y-5 border-t border-border pt-6"
      >
        <div>
          <h2 id="showtimes-title" className="text-2xl font-bold">Lịch chiếu</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Chọn ngày, rạp và định dạng để xem các suất chiếu.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <label className="space-y-2 text-sm">
            <span className="font-medium">
              <CalendarDays className="mr-1 inline size-4" />
              Ngày chiếu
            </span>
            <input
              type="date"
              value={date}
              min={getTodayVN()}
              onChange={(event) => setDate(event.target.value)}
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
        </div>

        {showtimeQuery.isPending && (
          <p className="py-8 text-center text-sm text-muted-foreground">
            Đang tải lịch chiếu...
          </p>
        )}

        {showtimeQuery.isError && (
          <p className="rounded-lg border border-destructive p-4 text-sm text-destructive">
            Không thể tải lịch chiếu: {showtimeQuery.error.message}
          </p>
        )}

        {showtimeQuery.isSuccess && groupedShowtimes.length === 0 && (
          <div className="rounded-xl border border-dashed border-border p-8 text-center">
            <Film className="mx-auto size-8 text-muted-foreground" />
            <p className="mt-3 font-medium">Chưa có suất chiếu phù hợp</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Ngày {formatDateVN(`${date}T00:00:00+07:00`)} chưa có suất chiếu
              theo bộ lọc đã chọn.
            </p>
          </div>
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
                  <div
                    key={session.id}
                    className="min-w-28 rounded-lg border border-border p-3 text-center"
                  >
                    <p className="text-lg font-bold text-brand">
                      {formatTimeVN(session.starts_at)}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {session.format} · {session.screen_name}
                    </p>
                  </div>
                ))}
              </div>
            </article>
          ))}
        </div>
      </section>
    </section>
  );
}
