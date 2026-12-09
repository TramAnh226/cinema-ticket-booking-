import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, CalendarDays, Clock } from 'lucide-react';
import { Link, useLocation, useParams } from 'react-router';
import { formatDateVN } from '@cinema/shared';
import { MoviePoster } from '@/components/MoviePoster';
import { TrailerButton } from '@/components/catalog/TrailerButton';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { movieDetailOptions } from '@/lib/catalogApi';
import { trailerEmbedUrl } from '@/lib/trailer';
import { movieStatusLabels } from '@/lib/movieFilters';

const ratingDescriptions = {
  P: 'Phim được phổ biến đến khán giả ở mọi độ tuổi.',
  K: 'Khán giả dưới 13 tuổi cần xem cùng cha, mẹ hoặc người giám hộ.',
  T13: 'Phim dành cho khán giả từ đủ 13 tuổi.',
  T16: 'Phim dành cho khán giả từ đủ 16 tuổi.',
  T18: 'Phim dành cho khán giả từ đủ 18 tuổi.',
};

const overviewGrid = 'grid items-start gap-6 sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)] sm:gap-8 lg:grid-cols-[minmax(0,17rem)_minmax(0,1fr)] lg:gap-10';
const posterFrame = 'mx-auto w-full max-w-48 sm:mx-0 sm:max-w-none';
const pageFrame = 'mx-auto grid w-full max-w-5xl gap-6 sm:gap-8';

function OverviewSkeleton() {
  return (
    <div role="status" aria-label="Đang tải thông tin phim" className={pageFrame}>
      <Skeleton className="h-11 w-36 motion-reduce:animate-none" />
      <div className={overviewGrid} aria-hidden="true">
        <div className={posterFrame}><Skeleton className="aspect-[2/3] w-full motion-reduce:animate-none" /></div>
        <div className="grid min-w-0 gap-4">
          <Skeleton className="h-6 w-24 motion-reduce:animate-none" />
          <Skeleton className="h-10 w-3/4 motion-reduce:animate-none" />
          <Skeleton className="h-5 w-1/2 motion-reduce:animate-none" />
          <Skeleton className="h-8 w-full motion-reduce:animate-none" />
          <Skeleton className="h-11 w-48 motion-reduce:animate-none" />
          <div className="grid gap-2 pt-2">
            <Skeleton className="h-6 w-32 motion-reduce:animate-none" />
            <Skeleton className="h-5 w-full motion-reduce:animate-none" />
            <Skeleton className="h-5 w-4/5 motion-reduce:animate-none" />
          </div>
          <div className="grid gap-3 border-t border-border pt-4">
            {[0, 1, 2].map((row) => <div key={row} className="grid grid-cols-[5rem_minmax(0,1fr)] gap-3 sm:grid-cols-[6rem_minmax(0,1fr)]">
              <Skeleton className="h-5 w-16 motion-reduce:animate-none" />
              <Skeleton className="h-5 w-full motion-reduce:animate-none" />
            </div>)}
          </div>
        </div>
      </div>
      <div aria-hidden="true" className="grid gap-3 border-t border-border pt-6">
        <Skeleton className="h-8 w-32 motion-reduce:animate-none" />
        <Skeleton className="h-5 w-3/4 motion-reduce:animate-none" />
      </div>
    </div>
  );
}

export default function MovieOverviewPage() {
  const { slug } = useParams();
  const query = useQuery(movieDetailOptions(slug));
  const movie = query.data?.data;
  const { hash, key } = useLocation();
  const scheduleRef = useRef(null);
  const movieId = movie?.id;
  useEffect(() => {
    if (hash === '#lich-chieu' && movieId && scheduleRef.current) {
      scheduleRef.current.focus({ preventScroll: true });
      scheduleRef.current.scrollIntoView({ block: 'start' });
    }
  }, [hash, key, movieId]);
  if (query.isPending) return <OverviewSkeleton />;
  if (query.isError || !movie) return (
    <div role="alert" className="space-y-4 py-12 text-center">
      <h1 className="text-2xl font-bold">{query.error?.status === 404 ? 'Không tìm thấy phim' : 'Không tải được thông tin phim'}</h1>
      <div className="flex flex-wrap justify-center gap-2">
        <Button asChild variant="outline"><Link to="/movies">Về danh sách phim</Link></Button>
        {query.error?.status !== 404 && <Button onClick={() => query.refetch()}>Thử lại</Button>}
      </div>
    </div>
  );
  const genres = movie.genres.map((genre) => genre.name).join(' · ');
  const ratingDescription = ratingDescriptions[movie.ageRating];
  const hasTrailer = Boolean(trailerEmbedUrl(movie.trailerUrl));
  return (
    <article className={pageFrame}>
      <Link to="/movies" className="inline-flex min-h-11 w-fit items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground hover:underline"><ArrowLeft className="size-4" aria-hidden="true" /> Danh sách phim</Link>
      <section aria-labelledby="movie-title" className={overviewGrid}>
        <div className={posterFrame}>
          <MoviePoster priority title={movie.title} posterUrl={movie.posterUrl} className="rounded-xl" />
        </div>
        <div className="grid min-w-0 content-start gap-6 sm:gap-8">
          <header className="grid justify-items-start gap-3">
            <Badge variant="secondary" className="h-auto min-h-6 px-3 py-1">{movieStatusLabels[movie.status]}</Badge>
            <div className="grid min-w-0 max-w-full gap-1">
              <h1 id="movie-title" className="text-3xl leading-tight font-bold tracking-tight break-words lg:text-4xl">{movie.title}</h1>
              {movie.originalTitle && movie.originalTitle !== movie.title && <p className="text-base break-words text-muted-foreground">{movie.originalTitle}</p>}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
              <span className="inline-flex items-center gap-1.5"><Clock className="size-4 shrink-0" aria-hidden="true" />{movie.durationMinutes} phút</span>
              {movie.releaseDate && <span className="inline-flex items-center gap-1.5"><CalendarDays className="size-4 shrink-0" aria-hidden="true" /><span>Khởi chiếu <time dateTime={movie.releaseDate}>{formatDateVN(movie.releaseDate)}</time></span></span>}
            </div>
            {genres && <p className="text-sm leading-relaxed break-words text-muted-foreground">{genres}</p>}
            {movie.ageRating && <div className="flex max-w-full items-start gap-2 text-sm leading-6">
              <Badge variant="outline" className="h-auto min-h-6 shrink-0 rounded-md border-input px-2 py-1 text-foreground">{movie.ageRating}</Badge>
              {ratingDescription && <span className="min-w-0 text-muted-foreground">{ratingDescription}</span>}
            </div>}
            {hasTrailer && <div className="pt-1">
              <TrailerButton movie={movie} className="min-h-11" />
            </div>}
          </header>
          <section aria-labelledby="synopsis-title" className="grid gap-3">
            <h2 id="synopsis-title" className="text-lg font-semibold tracking-tight">Nội dung phim</h2>
            <p className="max-w-prose text-base leading-7 break-words whitespace-pre-line text-foreground">{movie.description || 'Nội dung đang được cập nhật.'}</p>
            <dl aria-label="Thông tin sản xuất" className="mt-2 grid gap-3 border-t border-border pt-4 text-sm leading-6">
              <div className="grid min-w-0 grid-cols-[5rem_minmax(0,1fr)] items-start gap-3 sm:grid-cols-[6rem_minmax(0,1fr)]">
                <dt className="text-muted-foreground">Đạo diễn</dt>
                <dd className="min-w-0 break-words font-medium">{movie.director || 'Chưa cập nhật'}</dd>
              </div>
              <div className="grid min-w-0 grid-cols-[5rem_minmax(0,1fr)] items-start gap-3 sm:grid-cols-[6rem_minmax(0,1fr)]">
                <dt className="text-muted-foreground">Diễn viên</dt>
                <dd className="min-w-0 break-words">{movie.castMembers || 'Chưa cập nhật'}</dd>
              </div>
              <div className="grid min-w-0 grid-cols-[5rem_minmax(0,1fr)] items-start gap-3 sm:grid-cols-[6rem_minmax(0,1fr)]">
                <dt className="text-muted-foreground">Quốc gia</dt>
                <dd className="min-w-0 break-words">{movie.country || 'Chưa cập nhật'}</dd>
              </div>
            </dl>
          </section>
        </div>
      </section>
      {/* The showtime module can render its real schedule here; no synthetic schedules. */}
      <section ref={scheduleRef} id="lich-chieu" tabIndex={-1} aria-labelledby="schedule-title" className="scroll-mt-6 space-y-3 border-t border-border pt-6">
        <h2 id="schedule-title" className="text-2xl font-bold">Lịch chiếu</h2>
        <p className="text-sm text-muted-foreground">{movie.status === 'ended' ? 'Phim đã kết thúc đợt chiếu.' : movie.status === 'coming_soon' && movie.releaseDate ? `Khởi chiếu ${formatDateVN(movie.releaseDate)}. Thông tin suất chiếu đang được cập nhật.` : 'Thông tin suất chiếu đang được cập nhật.'}</p>
      </section>
    </article>
  );
}
