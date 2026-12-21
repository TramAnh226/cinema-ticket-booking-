import { useEffect } from 'react';
import { useCatalogDialog } from '@/components/admin/catalog/useCatalogDialog';
import { useQuery } from '@tanstack/react-query';
import { Link, useLocation, useSearchParams } from 'react-router';
import { Plus, RotateCcw } from 'lucide-react';
import { MovieSearch } from '@/components/catalog/MovieSearch';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import CatalogPagination from '@/components/admin/catalog/CatalogPagination';
import DeleteCatalogDialog from '@/components/admin/catalog/DeleteCatalogDialog';
import MovieTable from '@/components/admin/catalog/MovieTable';
import { genreListOptions, movieListOptions } from '@/lib/catalogApi';
import { readMovieFilters, writeMovieFilters, movieStatusLabels } from '@/lib/movieFilters';

const sortLabels = {
  release_desc: 'Mới nhất',
  release_asc: 'Cũ nhất',
  title_asc: 'Tên A–Z',
  title_desc: 'Tên Z–A',
};

function Filter({ label, id, value, options, onChange }) {
  return (
    <div className="grid min-w-0 gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value || 'all'} onValueChange={onChange}>
        <SelectTrigger id={id} className="h-11! w-full min-w-0 bg-background dark:bg-background/75">
          <SelectValue />
        </SelectTrigger>
        <SelectContent position="popper" align="start">
          {Object.entries(options).map(([key, name]) => (
            <SelectItem key={key} value={key}>
              {name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export default function AdminMoviesPage() {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const { dialog: deleting, openDialog, addRef, dialogProps } = useCatalogDialog();
  useEffect(() => {
    document.scrollingElement?.scrollTo(0, 0);
  }, []);
  const { qError, ...parsed } = readMovieFilters(params);
  const filters = { status: 'all', sort: 'release_desc', ...parsed, pageSize: 10 };
  const { page, pageSize, status, genreId, ageRating, sort, q } = filters;
  const hasFilters = q || genreId || ageRating || status !== 'all' || sort !== 'release_desc';
  const genres = useQuery(genreListOptions());
  const movies = useQuery({ ...movieListOptions(filters), enabled: !qError });
  const rows = movies.data?.data;
  const pagination = movies.data?.pagination;
  const genreOptions = {
    all: 'Tất cả',
    ...Object.fromEntries((genres.data ?? []).map((g) => [g.id, g.name])),
  };
  if (genreId && !genreOptions[genreId])
    genreOptions[genreId] = genres.isPending ? 'Đang tải…' : 'Không có dữ liệu';

  function change(patch) {
    setParams(writeMovieFilters({ ...filters, page: 1, ...patch }));
  }
  return (
    <section className="min-w-0 space-y-5 text-foreground" aria-labelledby="admin-movies-title">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 id="admin-movies-title" className="text-2xl font-bold tracking-tight sm:text-3xl">
          Quản lý phim
        </h1>
        <Button asChild>
          <Link ref={addRef} to={{ pathname: '/admin/movies/new', search: location.search }}>
            <Plus aria-hidden="true" />
            Thêm phim
          </Link>
        </Button>
      </header>
      <div className="grid gap-4 rounded-xl border border-border/60 bg-card p-4 text-card-foreground shadow-sm sm:p-5">
        <div className="relative flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <MovieSearch
              label="Tìm theo tên phim"
              initialValue={q}
              resetCount={location.key}
              filters={{ status, genreId, ageRating }}
              onSearch={(value) => change({ q: value || undefined })}
            />
          </div>
          {hasFilters && (
            <Button
              variant="ghost"
              className="max-sm:absolute max-sm:right-0 max-sm:-top-2 max-sm:h-8 max-sm:px-1 max-sm:text-brand"
              onClick={() => {
                setParams({});
                document.getElementById('admin-status')?.focus();
              }}
            >
              <RotateCcw aria-hidden="true" />
              <span>
                Đặt lại<span className="max-sm:sr-only"> bộ lọc</span>
              </span>
            </Button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Filter
            label="Trạng thái"
            id="admin-status"
            value={status}
            options={{ all: 'Tất cả', ...movieStatusLabels }}
            onChange={(status) => change({ status })}
          />
          <Filter
            label="Thể loại"
            id="admin-genre"
            value={genreId}
            options={genreOptions}
            onChange={(value) => change({ genreId: value === 'all' ? undefined : value })}
          />
          <Filter
            label="Phân loại tuổi"
            id="admin-age"
            value={ageRating}
            options={{ all: 'Tất cả', P: 'P', K: 'K', T13: 'T13', T16: 'T16', T18: 'T18' }}
            onChange={(value) => change({ ageRating: value === 'all' ? undefined : value })}
          />
          <Filter
            label="Sắp xếp"
            id="admin-sort"
            value={sort}
            options={sortLabels}
            onChange={(sort) => change({ sort })}
          />
        </div>
        {genres.isError && (
          <div role="alert" className="text-sm">
            Không tải được thể loại.{' '}
            <Button variant="link" onClick={() => genres.refetch()}>
              Tải lại thể loại
            </Button>
          </div>
        )}
      </div>
      {!qError && (
        <div className="overflow-hidden rounded-xl border border-border/60 bg-card text-card-foreground shadow-sm">
          {movies.isPending ? (
            <div role="status" aria-label="Đang tải phim" className="space-y-4 p-5">
              {[1, 2, 3].map((n) => (
                <Skeleton key={n} className="h-20 dark:bg-accent" />
              ))}
            </div>
          ) : movies.isError ? (
            <div className="space-y-3 p-6 text-center">
              <p role="alert">Không tải được danh sách phim.</p>
              <Button variant="outline" onClick={() => movies.refetch()}>
                Thử lại
              </Button>
            </div>
          ) : !rows.length ? (
            <div className="space-y-3 p-8 text-center">
              <p>{page > 1 ? 'Trang này không còn phim.' : 'Không có phim phù hợp.'}</p>
              {page > 1 && (
                <Button
                  variant="outline"
                  onClick={() => change({ page: pagination.totalPages || 1 })}
                >
                  Về trang {pagination.totalPages || 1}
                </Button>
              )}
            </div>
          ) : (
            <>
              <MovieTable movies={rows} onDelete={openDialog} />
              <CatalogPagination
                label="phim"
                page={page}
                pageSize={pageSize}
                count={rows.length}
                total={pagination.total}
                totalPages={pagination.totalPages}
                goTo={(page) => change({ page })}
              />
            </>
          )}
        </div>
      )}
      {deleting && <DeleteCatalogDialog resource="movies" item={deleting} {...dialogProps} />}
    </section>
  );
}
