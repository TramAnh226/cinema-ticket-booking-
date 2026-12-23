import { useCatalogDialog } from '@/components/admin/catalog/useCatalogDialog';
import { genreListQuerySchema } from '@cinema/shared';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import GenreFormDialog from '@/components/admin/catalog/GenreFormDialog';
import CatalogPagination from '@/components/admin/catalog/CatalogPagination';
import DeleteCatalogDialog from '@/components/admin/catalog/DeleteCatalogDialog';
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
                  onClick={(event) => onAction({ type: 'edit', genre }, event.currentTarget)}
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
                  onClick={(event) => onAction({ type: 'delete', genre }, event.currentTarget)}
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
  const { dialog, openDialog, addRef, dialogProps } = useCatalogDialog();
  const { data, isPending, error, refetch } = useQuery(genrePageOptions(page, pageSize));
  const offset = (page - 1) * pageSize;
  const { total, totalPages } = data?.pagination ?? {};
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
        <Button
          ref={addRef}
          className="rounded-lg shadow-sm"
          onClick={(event) => openDialog({ type: 'create' }, event.currentTarget)}
        >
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
            <GenreTable genres={data.data} offset={offset} onAction={openDialog} />
            <CatalogPagination
              label="thể loại"
              page={page}
              pageSize={pageSize}
              count={data.data.length}
              total={total}
              totalPages={totalPages}
              goTo={goTo}
            />
          </>
        )}
      </div>
      {dialog &&
        (dialog.type === 'delete' ? (
          <DeleteCatalogDialog resource="genres" item={dialog.genre} {...dialogProps} />
        ) : (
          <GenreFormDialog genre={dialog.genre} {...dialogProps} />
        ))}
    </section>
  );
}
