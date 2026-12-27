import { formatDateVN } from '@cinema/shared';
import { Link } from 'react-router';
import { MoviePoster } from '@/components/MoviePoster';
import { Badge } from '@/components/ui/badge';
import { movieStatusLabels } from '@/lib/movieFilters';
import { cn } from '@/lib/utils';

export function MovieCard({ movie, showStatus = false, compact = false, catalog = false }) {
  const path = `/movies/${encodeURIComponent(movie.slug)}`;
  const metadataClass = cn('text-xs leading-5 text-muted-foreground', catalog ? 'mt-auto pt-1' : 'mt-1');

  return (
    <article className="min-w-0">
      <Link
        to={path}
        className={cn('group/card h-full min-w-0 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring', compact ? 'grid grid-cols-[5rem_minmax(0,1fr)] items-center gap-4 py-3 sm:grid-cols-[6rem_minmax(0,1fr)]' : catalog ? 'flex flex-col' : 'block')}
      >
        <div className="relative overflow-hidden rounded-lg bg-muted motion-safe:transition-shadow group-hover/card:shadow-md">
          <div aria-hidden="true" className="contents">
            <MoviePoster posterUrl={movie.posterUrl} title={movie.title} className="motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover/card:scale-[1.025]" />
          </div>
          {movie.ageRating && !compact && <Badge variant="outline" className="absolute top-2 left-2 border-cinema-stage-muted bg-cinema-stage px-2 text-cinema-stage-foreground">{movie.ageRating}</Badge>}
          {showStatus && !compact && movieStatusLabels[movie.status] && (
            <Badge variant="outline" className="absolute bottom-2 left-2 max-w-[calc(100%-1rem)] whitespace-normal border-cinema-stage-muted bg-cinema-stage px-2 py-1 text-cinema-stage-foreground">{movieStatusLabels[movie.status]}</Badge>
          )}
        </div>
        <div className={cn('min-w-0', !compact && 'mt-3', catalog && 'flex flex-1 flex-col')}>
          {compact && movie.status === 'coming_soon' && movie.releaseDate && <p className="mb-1 text-sm font-medium leading-5 text-muted-foreground">Khởi chiếu <time dateTime={movie.releaseDate}>{formatDateVN(movie.releaseDate)}</time></p>}
          <h3 className="wrap-break-word text-sm font-semibold leading-5 tracking-tight group-hover/card:underline group-focus-visible/card:underline sm:text-base sm:leading-6">{movie.title}</h3>
          {!compact && movie.status === 'coming_soon' && movie.releaseDate ? <p className={metadataClass}>Khởi chiếu <time dateTime={movie.releaseDate}>{formatDateVN(movie.releaseDate)}</time></p> : movie.status !== 'coming_soon' && movie.durationMinutes > 0 && <p className={metadataClass}>{movie.durationMinutes} phút</p>}
          {compact && movie.ageRating && <Badge variant="outline" className="mt-2">{movie.ageRating}</Badge>}
          {showStatus && compact && movieStatusLabels[movie.status] && <p className="mt-1 text-xs leading-5 text-muted-foreground">{movieStatusLabels[movie.status]}</p>}
        </div>
      </Link>
    </article>
  );
}
