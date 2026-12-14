import { formatDateVN } from '@cinema/shared';
import { Eye, Pencil, Trash2 } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { MoviePoster } from '@/components/MoviePoster';
import { TrailerButton } from '@/components/catalog/TrailerButton';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
} from '@/components/ui/dialog';
import { movieStatusLabels } from '@/lib/movieFilters';

const colors = {
  now_showing: 'bg-success/10 text-success',
  coming_soon: 'bg-warning/10 text-warning',
  ended: 'bg-muted text-muted-foreground dark:bg-accent',
};
function Status({ status }) {
  return (
    <Badge variant="secondary" className={colors[status]}>
      {movieStatusLabels[status]}
    </Badge>
  );
}

function MovieDetails({ movie, genres, release }) {
  const fields = [
    ['Tên gốc', movie.originalTitle],
    ['Thể loại', genres],
    ['Khởi chiếu', release],
    ['Đạo diễn', movie.director],
    ['Diễn viên', movie.castMembers],
    ['Quốc gia', movie.country],
    ['Ngôn ngữ', movie.language],
    ['Slug', movie.slug],
  ];
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button
          size="icon"
          variant="ghost"
          aria-label={`Xem chi tiết ${movie.title}`}
          title="Xem chi tiết"
        >
          <Eye aria-hidden="true" className="size-[18px]" />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto border border-border/50 sm:max-w-2xl">
        <div className="grid gap-5 sm:grid-cols-[9rem_minmax(0,1fr)]">
          <div className="mx-auto w-28 sm:w-full">
            <MoviePoster title={movie.title} posterUrl={movie.posterUrl} />
          </div>
          <div className="min-w-0 space-y-3 [overflow-wrap:anywhere]">
            <DialogTitle className="pr-6 text-xl font-semibold leading-tight">
              {movie.title}
            </DialogTitle>
            <DialogDescription>
              {movie.durationMinutes} phút · {movie.ageRating ?? 'Chưa phân loại'}
            </DialogDescription>
            <Status status={movie.status} />
            <dl className="grid grid-cols-[6rem_minmax(0,1fr)] gap-y-2 text-sm">
              {fields.map(([name, value]) => (
                <div key={name} className="contents">
                  <dt className="text-muted-foreground">{name}</dt>
                  <dd>{value || '—'}</dd>
                </div>
              ))}
            </dl>
            <TrailerButton movie={movie} />
          </div>
        </div>
        {movie.description && (
          <p className="whitespace-pre-line text-sm leading-relaxed [overflow-wrap:anywhere]">
            {movie.description}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}

export default function MovieTable({ movies, onDelete }) {
  const { search } = useLocation();
  return (
    <table className="w-full table-fixed text-left text-sm">
      <caption className="sr-only">Danh sách phim</caption>
      <thead className="border-b border-border/50 bg-muted dark:bg-accent/80">
        <tr>
          <th scope="col" className="px-4 py-3.5 max-sm:pl-3">
            Phim
          </th>
          <th scope="col" className="hidden w-[21%] px-3 lg:table-cell">
            Thể loại
          </th>
          <th scope="col" className="hidden w-32 px-3 md:table-cell">
            Khởi chiếu
          </th>
          <th scope="col" className="hidden w-32 px-3 sm:table-cell">
            Trạng thái
          </th>
          <th scope="col" className="w-14 text-center text-xs sm:w-36 sm:text-sm">
            Thao tác
          </th>
        </tr>
      </thead>
      <tbody className="divide-y divide-border/40">
        {movies.map((movie) => {
          const genres = movie.genres.map((g) => g.name).join(', ');
          const release = movie.releaseDate ? formatDateVN(movie.releaseDate) : 'Chưa có lịch';
          return (
            <tr
              key={movie.id}
              className="transition-colors hover:bg-accent/50 focus-within:bg-accent/50"
            >
              <th scope="row" className="py-3 pr-1.5 pl-3 text-left font-normal sm:px-4">
                <div className="flex items-center gap-2.5 sm:gap-3">
                  <div className="w-12 shrink-0" aria-hidden="true">
                    <MoviePoster
                      posterUrl={movie.posterUrl}
                      title={movie.title}
                      className="rounded-md p-0! [&_span]:hidden [&_svg]:size-5"
                    />
                  </div>
                  <div className="min-w-0 space-y-1 [overflow-wrap:anywhere]">
                    <p className="text-[15px] font-semibold">{movie.title}</p>
                    <p className="flex flex-wrap items-center gap-2 text-muted-foreground">
                      {movie.ageRating && <Badge variant="outline">{movie.ageRating}</Badge>}
                      {movie.durationMinutes} phút
                    </p>
                    <p className="text-muted-foreground lg:hidden">{genres}</p>
                    <p className="text-muted-foreground md:hidden">{release}</p>
                    <div className="sm:hidden">
                      <Status status={movie.status} />
                    </div>
                  </div>
                </div>
              </th>
              <td className="hidden px-3 text-muted-foreground [overflow-wrap:anywhere] lg:table-cell">
                {genres}
              </td>
              <td className="hidden px-3 tabular-nums md:table-cell">{release}</td>
              <td className="hidden px-3 sm:table-cell">
                <Status status={movie.status} />
              </td>
              <td>
                <div className="flex flex-col items-center justify-center sm:flex-row">
                  <MovieDetails movie={movie} genres={genres} release={release} />
                  <Button asChild variant="ghost" size="icon">
                    <Link
                      to={{ pathname: `/admin/movies/${movie.id}/edit`, search }}
                      title="Sửa phim"
                      aria-label={`Sửa ${movie.title}`}
                    >
                      <Pencil aria-hidden="true" className="size-[18px]" />
                    </Link>
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                    title="Xóa phim"
                    aria-label={`Xóa ${movie.title}`}
                    onClick={(event) => onDelete(movie, event.currentTarget)}
                  >
                    <Trash2 aria-hidden="true" className="size-[18px]" />
                  </Button>
                </div>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
