import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useLocation, useNavigate, useNavigationType, useSearchParams } from 'react-router';
import { MovieSearch } from '@/components/catalog/MovieSearch';
import { MovieStatusTabs } from '@/components/catalog/MovieStatusTabs';
import { MovieGrid } from '@/components/catalog/MovieGrid';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { genreListOptions, movieListOptions } from '@/lib/catalogApi';
import { defaultMovieSort, resolveMovieListFilters, writeMovieFilters } from '@/lib/movieFilters';

const statusOptions = [
  ['now_showing', 'Đang chiếu'],
  ['coming_soon', 'Sắp chiếu'],
  ['all', 'Tất cả phim'],
];
const ALL_VALUES = '__all__';

function FilterSelect({ id, label, value, onChange, children }) {
  return (
    <div className="min-w-0 space-y-1.5">
      <Label htmlFor={id} className="text-sm font-medium">{label}</Label>
      <Select value={value || ALL_VALUES} onValueChange={(next) => onChange(next === ALL_VALUES ? '' : next)}>
        <SelectTrigger id={id} className="h-12! w-full min-w-0 border-control-border bg-background px-3 shadow-none dark:bg-background dark:hover:bg-muted/50">
          <SelectValue />
        </SelectTrigger>
        <SelectContent position="popper" align="start" className="max-w-[calc(100vw-2rem)]">
          {children}
        </SelectContent>
      </Select>
    </div>
  );
}

export default function MovieListPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { key: locationKey } = useLocation();
  const navigationType = useNavigationType();
  const [previousLocationKey, setPreviousLocationKey] = useState(locationKey);
  const [resetCount, setResetCount] = useState(0);
  if (previousLocationKey !== locationKey) {
    setPreviousLocationKey(locationKey);
    if (navigationType === 'POP') setResetCount((count) => count + 1);
  }
  const { qError, ...filters } = resolveMovieListFilters(params);
  const defaultSort = defaultMovieSort(filters.status);
  const movies = useQuery({
    ...movieListOptions({ ...filters, sort: filters.sort ?? defaultSort }),
    enabled: !qError,
  });
  const genres = useQuery(genreListOptions());
  const pagination = movies.data?.pagination;
  const suggestionFilters = { status: filters.status, genreId: filters.genreId, ageRating: filters.ageRating };
  const hasFilters = filters.q !== undefined || Boolean(filters.genreId || filters.ageRating || filters.sort);

  function updateFilters(changes) {
    setParams(writeMovieFilters({ ...filters, page: 1, ...changes }));
  }

  return (
    <section className="mx-auto grid w-full min-w-0 max-w-5xl gap-6 sm:gap-8" aria-labelledby="movie-list-title">
      <header>
        <h1 id="movie-list-title" className="text-3xl font-extrabold tracking-tight sm:text-4xl">Danh sách phim</h1>
      </header>
      <div className="grid min-w-0 gap-4 sm:gap-5">
        <div className="grid min-w-0 items-end gap-3 md:grid-cols-[auto_minmax(0,1fr)] md:gap-6">
          <MovieStatusTabs options={statusOptions} value={filters.status} onChange={(status) => {
            if (status !== filters.status) updateFilters({ status });
          }} />
          <div className="relative z-10 w-full min-w-0 md:max-w-lg md:justify-self-end">
            <MovieSearch initialValue={filters.q} resetCount={resetCount} filters={suggestionFilters}
              onSearch={(q) => updateFilters({ q: q || undefined })} onSelectMovie={(movie) => navigate(`/movies/${encodeURIComponent(movie.slug)}`)} />
          </div>
        </div>
        <div className="grid min-w-0 grid-cols-2 gap-3 md:grid-cols-3 md:gap-4">
          <FilterSelect id="movie-genre" label="Thể loại" value={filters.genreId ?? ''} onChange={(genreId) => updateFilters({ genreId })}>
            <SelectItem value={ALL_VALUES}>Tất cả</SelectItem>
            {filters.genreId && !genres.data?.some((genre) => genre.id === filters.genreId) && <SelectItem value={filters.genreId}>Thể loại đã chọn</SelectItem>}
            {genres.data?.map((genre) => <SelectItem key={genre.id} value={genre.id}>{genre.name}</SelectItem>)}
          </FilterSelect>
          <FilterSelect id="movie-rating" label="Phân loại tuổi" value={filters.ageRating ?? ''} onChange={(ageRating) => updateFilters({ ageRating })}>
            <SelectItem value={ALL_VALUES}>Tất cả</SelectItem>
            {['P', 'K', 'T13', 'T16', 'T18'].map((rating) => <SelectItem key={rating} value={rating}>{rating}</SelectItem>)}
          </FilterSelect>
          <div className="col-span-2 min-w-0 md:col-span-1">
            <FilterSelect id="movie-sort" label="Sắp xếp" value={filters.sort ?? defaultSort} onChange={(sort) => updateFilters({ sort: sort === defaultSort ? undefined : sort })}>
              <SelectItem value="release_desc">Khởi chiếu: mới → cũ</SelectItem>
              <SelectItem value="release_asc">Khởi chiếu: cũ → mới</SelectItem>
              <SelectItem value="title_asc">Tên A–Z</SelectItem>
              <SelectItem value="title_desc">Tên Z–A</SelectItem>
            </FilterSelect>
          </div>
        </div>
        {genres.isError && <p role="alert" className="text-sm text-destructive">Không tải được thể loại. <Button variant="link" onClick={() => genres.refetch()}>Thử lại</Button></p>}
        <div className="flex min-h-11 flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
          {!qError && <p aria-live="polite" className="text-sm text-muted-foreground">{movies.isError ? 'Không tải được danh sách' : movies.isPending ? 'Đang tải danh sách…' : pagination ? `${pagination.total} phim phù hợp` : 'Chưa có kết quả'}</p>}
          {hasFilters && <Button variant="ghost" className="min-h-11" onClick={() => {
            setParams(writeMovieFilters({ status: filters.status }));
            setResetCount((count) => count + 1);
          }}><X className="size-4" aria-hidden="true" /> Xóa bộ lọc</Button>}
        </div>
      </div>
      {!qError && <MovieGrid skeletonCount={filters.pageSize} query={movies} showStatus={filters.status === 'all'} emptyMessage="Không tìm thấy phim. Hãy thử đổi từ khóa hoặc bộ lọc." />}
      {!qError && pagination && (pagination.totalPages > 1 || filters.page > 1) && (
        <nav aria-label="Phân trang phim" className="flex flex-wrap items-center justify-center gap-3">
          <Button variant="outline" disabled={filters.page <= 1} onClick={() => updateFilters({ page: Math.max(1, filters.page - 1) })}><ChevronLeft className="size-4" aria-hidden="true" /> Trang trước</Button>
          <span className="text-sm text-muted-foreground">Trang {filters.page} / {Math.max(1, pagination.totalPages)}</span>
          <Button variant="outline" disabled={filters.page >= pagination.totalPages} onClick={() => updateFilters({ page: filters.page + 1 })}>Trang sau <ChevronRight className="size-4" aria-hidden="true" /></Button>
          {filters.page > Math.max(1, pagination.totalPages) && <Button variant="link" onClick={() => updateFilters({ page: 1 })}>Về trang đầu</Button>}
        </nav>
      )}
    </section>
  );
}
