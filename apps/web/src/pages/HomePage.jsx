import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, ChevronLeft, ChevronRight, Clock, Ticket } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { MovieSearch } from '@/components/catalog/MovieSearch';
import { MovieGrid } from '@/components/catalog/MovieGrid';
import { MoviePoster } from '@/components/MoviePoster';
import { TrailerButton } from '@/components/catalog/TrailerButton';
import { movieListOptions } from '@/lib/catalogApi';
import { writeMovieFilters } from '@/lib/movieFilters';
import { cn } from '@/lib/utils';

const stageOutline = 'border-cinema-stage-muted bg-transparent text-cinema-stage-foreground hover:bg-cinema-stage-foreground/10 hover:text-cinema-stage-foreground dark:border-cinema-stage-muted dark:bg-transparent dark:hover:bg-cinema-stage-foreground/10';
const heroLayout = 'relative grid min-w-0 sm:min-h-[26rem] sm:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)] lg:min-h-[28rem]';
const copyLayout = 'relative z-10 flex min-w-0 flex-col justify-center gap-4 p-5 sm:p-8 lg:p-12';

function FeaturedMovie({ query }) {
  const [index, setIndex] = useState(0);
  const movies = query.data?.data.slice(0, 4) ?? [];
  const active = movies.length ? index % movies.length : 0;
  const movie = movies[active];
  if (query.isPending) return <section role="status" aria-label="Đang tải phim nổi bật" className={`overflow-hidden rounded-2xl bg-muted ${heroLayout}`}>
    <Skeleton className="h-40 rounded-none sm:order-2 sm:h-full" />
    <div className={`${copyLayout} sm:order-1`}><Skeleton className="h-4 w-28" /><Skeleton className="h-12 w-4/5" /><Skeleton className="h-5 w-2/3" /><Skeleton className="h-12 w-full" /><Skeleton className="h-11 w-48" /><Skeleton className="h-11 w-44" /></div>
  </section>;
  if (!movie) return <section aria-label="Phim nổi bật" className="rounded-2xl bg-muted p-6 sm:p-8">
    <h2 className="text-2xl font-bold">Khám phá phim tại rạp</h2>
    <p role={query.isError ? 'alert' : 'status'} className="mt-2 text-sm text-muted-foreground">{query.isError ? 'Không tải được phim nổi bật.' : 'Phim nổi bật sẽ được cập nhật.'}</p>
    {query.isError && <Button variant="outline" className="mt-4" onClick={() => query.refetch()}>Thử lại</Button>}
  </section>;
  const path = `/movies/${encodeURIComponent(movie.slug)}`;
  return <section aria-label="Phim nổi bật" className="cinema-stage relative isolate overflow-hidden rounded-2xl bg-cinema-stage text-cinema-stage-foreground">
    <div className={heroLayout}>
      <Link to={path} className="cinema-hero-art relative block h-40 min-w-0 overflow-hidden sm:order-2 sm:h-full" aria-label={`Chi tiết phim nổi bật ${movie.title}`}>
        <MoviePoster title={movie.title} posterUrl={movie.posterUrl} priority className="absolute inset-0 h-full w-full aspect-auto rounded-none object-cover" />
        <span aria-hidden="true" className="cinema-hero-shade pointer-events-none absolute inset-0" />
      </Link>
      <div className={`${copyLayout} sm:order-1`}>
        <div className="flex items-center gap-3 text-xs font-semibold tracking-[0.16em] text-cinema-stage-muted uppercase"><span className="h-0.5 w-8 shrink-0 rounded-full bg-cinema-stage-accent" aria-hidden="true" /> Phim nổi bật</div>
        <div className="space-y-2">
          <h2 className="text-3xl leading-[1.08] font-extrabold tracking-tight wrap-break-word sm:text-4xl lg:text-6xl">{movie.title}</h2>
          {movie.originalTitle && movie.originalTitle !== movie.title && <p className="text-sm text-cinema-stage-muted sm:text-base">{movie.originalTitle}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-cinema-stage-muted">
          {movie.ageRating && <Badge variant="outline" className="border-cinema-stage-muted bg-cinema-stage text-cinema-stage-foreground">{movie.ageRating}</Badge>}
          <span className="inline-flex items-center gap-1.5"><Clock className="size-4 shrink-0" aria-hidden="true" />{movie.durationMinutes} phút</span>
          <span>{movie.genres.map((genre) => genre.name).join(' · ')}</span>
        </div>
        {movie.description && <p className="line-clamp-3 max-w-lg text-sm leading-relaxed text-cinema-stage-muted sm:text-base">{movie.description}</p>}
        <div className="flex flex-wrap gap-2">
          <Button asChild className="h-12"><Link to={`${path}#lich-chieu`}><Ticket className="size-4" aria-hidden="true" /> Chọn suất chiếu</Link></Button>
          <TrailerButton key={movie.id} movie={movie} className={`h-12 ${stageOutline}`} />
        </div>
        {movies.length > 1 && <div className="flex items-center gap-1 pt-1" role="group" aria-label="Chuyển phim nổi bật">
          <Button size="icon" variant="outline" className={`size-11 rounded-full ${stageOutline}`} aria-label="Phim nổi bật trước" onClick={() => setIndex((active + movies.length - 1) % movies.length)}><ChevronLeft aria-hidden="true" /></Button>
          {movies.map((item, i) => <button key={item.id} type="button" aria-label={`Hiển thị ${item.title}`} aria-pressed={i === active} onClick={() => setIndex(i)} className="grid h-11 w-6 place-items-center rounded-md"><span aria-hidden="true" className={cn('h-1.5 rounded-full bg-cinema-stage-foreground', i === active ? 'w-5' : 'w-1.5 opacity-60')} /></button>)}
          <Button size="icon" variant="outline" className={`size-11 rounded-full ${stageOutline}`} aria-label="Phim nổi bật tiếp theo" onClick={() => setIndex((active + 1) % movies.length)}><ChevronRight aria-hidden="true" /></Button>
          <span aria-live="polite" className="sr-only">{movie.title}, phim {active + 1} trên {movies.length}</span>
        </div>}
      </div>
    </div>
  </section>;
}

function MovieSection({ id, title, status, query, layout }) {
  return <section aria-labelledby={id} className="grid gap-5">
    <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <div className="min-w-0">
        {layout === 'upcoming' && <p className="mb-1 text-xs font-semibold tracking-widest text-muted-foreground uppercase">Lịch phát hành</p>}
        <h2 id={id} className="text-2xl font-extrabold tracking-tight sm:text-3xl">{title}</h2>
        {layout === 'featured' && <span aria-hidden="true" className="mt-2 block h-0.5 w-10 rounded-full bg-primary" />}
      </div>
      <Button variant="link" asChild className="px-0 text-foreground"><Link to={`/movies?status=${status}`} aria-label={`Xem tất cả phim ${title.toLowerCase()}`}>Xem tất cả <ArrowRight className="size-4" aria-hidden="true" /></Link></Button>
    </header>
    <MovieGrid skeletonCount={4} query={query} layout={layout} emptyMessage="Danh sách phim sẽ được cập nhật." />
  </section>;
}

export default function HomePage() {
  const navigate = useNavigate();
  const showing = useQuery(movieListOptions({ status: 'now_showing', page: 1, pageSize: 4 }));
  const upcoming = useQuery(movieListOptions({ status: 'coming_soon', sort: 'release_asc', page: 1, pageSize: 4 }));
  function search(q) {
    const params = writeMovieFilters(q ? { q, status: 'all' } : {});
    navigate(params.size ? `/movies?${params}` : '/movies');
  }
  return (
    <div className="mx-auto grid w-full max-w-5xl gap-8 sm:gap-10 lg:gap-12">
      <h1 className="sr-only">Khám phá phim</h1>
      <div className="grid min-w-0 gap-4 sm:gap-5 lg:gap-6">
        <FeaturedMovie query={showing} />
        <div className="relative z-20 w-full min-w-0 max-w-xl">
          <MovieSearch filters={{ status: 'all' }} onSearch={search} onSelectMovie={(movie) => navigate(`/movies/${encodeURIComponent(movie.slug)}`)} />
        </div>
      </div>
      <MovieSection id="home-now-showing" title="Đang chiếu" layout="featured" status="now_showing" query={showing} />
      <MovieSection id="home-coming-soon" title="Sắp chiếu" layout="upcoming" status="coming_soon" query={upcoming} />
    </div>
  );
}
