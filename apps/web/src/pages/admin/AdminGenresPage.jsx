import { useState } from 'react';
import { genreListQuerySchema } from '@cinema/shared';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { ChevronLeft, ChevronRight, Pencil, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import GenreFormDialog from '@/components/admin/catalog/GenreFormDialog';
import DeleteGenreDialog from '@/components/admin/catalog/DeleteGenreDialog';
import { genrePageOptions, genreError } from '@/lib/adminCatalogApi';

function GenreTable({ genres, offset, onAction }) {
  return (
    <table className="w-full table-fixed text-left text-sm">
      <caption className="sr-only">Danh sách thể loại phim</caption>
      <thead className="border-b border-border/50 bg-muted text-foreground dark:bg-accent/80">
        <tr>
          <th scope="col" className="hidden w-20 px-5 py-3.5 text-center md:table-cell">
            STT
          </th>
          <th scope="col" className="px-4 py-3">
            Tên thể loại
          </th>
          <th scope="col" className="hidden px-4 py-3 sm:table-cell">
            Slug
          </th>
          <th scope="col" className="w-28 py-3 text-center sm:w-32 lg:w-48">
            Thao tác
          </th>
        </tr>
      </thead>
      <tbody className="divide-y divide-border/40">
        {genres.map((genre, index) => (
          <tr
            key={genre.id}
            className="transition-colors hover:bg-accent/50 focus-within:bg-accent/50"
          >
            <td className="hidden px-5 py-3 text-center tabular-nums text-muted-foreground md:table-cell">
              {offset + index + 1}
            </td>
            <th
              scope="row"
              className="px-4 py-3 text-[15px] font-semibold [overflow-wrap:anywhere]"
            >
              {genre.name}
              <span className="block font-mono text-sm font-normal text-muted-foreground sm:hidden">
                {genre.slug}
              </span>
            </th>
            <td className="hidden px-4 py-3 font-mono text-[15px] text-muted-foreground [overflow-wrap:anywhere] sm:table-cell">
              {genre.slug}
            </td>
            <td className="py-1.5">
              <div className="flex items-center justify-center gap-1">
                <Button
                  variant="ghost"
                  className="px-3 hover:bg-accent [&_svg]:size-[18px]"
                  title={`Sửa ${genre.name}`}
                  aria-label={`Sửa ${genre.name}`}
                  onClick={() => onAction({ type: 'edit', genre })}
                >
                  <Pencil aria-hidden="true" />
                  <span className="hidden lg:inline">Sửa</span>
                </Button>
                <span aria-hidden="true" className="h-4 w-px bg-border/60" />
                <Button
                  variant="ghost"
                  className="px-3 text-destructive hover:bg-destructive/10 hover:text-destructive [&_svg]:size-[18px]"
                  title={`Xóa ${genre.name}`}
                  aria-label={`Xóa ${genre.name}`}
                  onClick={() => onAction({ type: 'delete', genre })}
                >
                  <Trash2 aria-hidden="true" />
                  <span className="hidden lg:inline">Xóa</span>
                </Button>
              </div>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function AdminGenresPage() {
  const [params, setParams] = useSearchParams();
  const page = genreListQuerySchema.shape.page.catch(1).parse(params.get('page'));
  const pageSize = genreListQuerySchema.shape.pageSize.catch(10).parse(params.get('pageSize'));
  const [dialog, setDialog] = useState(null);
  const { data, isPending, error, refetch } = useQuery(genrePageOptions(page, pageSize));
  const offset = (page - 1) * pageSize;
  const { total, totalPages } = data?.pagination ?? {};
  const close = () => setDialog(null);
  function goTo(nextPage, replace = false) {
    const next = new URLSearchParams(params);
    next.set('page', String(nextPage));
    setParams(next, { replace });
  }

  return (
    <section aria-labelledby="genres-title" className="min-w-0 space-y-5 text-foreground">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 id="genres-title" className="text-2xl font-bold tracking-tight sm:text-3xl">
          Quản lý thể loại
        </h1>
        <Button className="rounded-lg shadow-sm" onClick={() => setDialog({ type: 'create' })}>
          <Plus aria-hidden="true" />
          Thêm thể loại
        </Button>
      </header>
      <div className="overflow-hidden rounded-xl border border-border/60 bg-card text-card-foreground shadow-sm">
        {isPending ? (
          <div role="status" className="space-y-4 p-5">
            <span className="sr-only">Đang tải thể loại…</span>
            {[1, 2, 3].map((n) => (
              <Skeleton key={n} className="h-9 w-full" />
            ))}
          </div>
        ) : error ? (
          <div className="space-y-3 p-6 text-center">
            <p role="alert">{genreError(error)}</p>
            <Button variant="outline" onClick={() => refetch()}>
              Thử lại
            </Button>
          </div>
        ) : data.data.length === 0 ? (
          <div className="space-y-3 p-8 text-center">
            <p>{total ? 'Trang này không còn thể loại.' : 'Chưa có thể loại nào.'}</p>
            {page > 1 && (
              <Button variant="outline" onClick={() => goTo(totalPages || 1, true)}>
                Về trang {totalPages || 1}
              </Button>
            )}
          </div>
        ) : (
          <>
            <GenreTable genres={data.data} offset={offset} onAction={setDialog} />
            <nav
              aria-label="Phân trang thể loại"
              className="flex flex-wrap items-center justify-between gap-3 border-t border-border/50 bg-muted/60 px-5 py-3 text-sm tabular-nums dark:bg-background/40"
            >
              <span aria-live="polite">
                {offset + 1}–{offset + data.data.length} trên {total} thể loại
              </span>
              <div className="flex items-center gap-3">
                <Button
                  size="icon"
                  variant="outline"
                  aria-label="Trang trước"
                  disabled={page === 1}
                  onClick={() => goTo(page - 1)}
                >
                  <ChevronLeft />
                </Button>
                <span>
                  Trang {page} / {totalPages}
                </span>
                <Button
                  size="icon"
                  variant="outline"
                  aria-label="Trang sau"
                  disabled={page >= totalPages}
                  onClick={() => goTo(page + 1)}
                >
                  <ChevronRight />
                </Button>
              </div>
            </nav>
          </>
        )}
      </div>
      {dialog &&
        (dialog.type === 'delete' ? (
          <DeleteGenreDialog genre={dialog.genre} onClose={close} />
        ) : (
          <GenreFormDialog genre={dialog.genre} onClose={close} />
        ))}
    </section>
  );
}
