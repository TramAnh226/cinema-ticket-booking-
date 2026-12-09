import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { MovieCard } from './MovieCard';

const layouts = {
  catalog: 'grid grid-cols-2 gap-x-4 gap-y-9 md:grid-cols-3 md:gap-x-6 md:gap-y-12 xl:grid-cols-4',
  featured: 'grid grid-cols-2 gap-x-4 gap-y-6 md:grid-cols-4 md:gap-x-6',
  upcoming: 'grid grid-cols-1 gap-x-8 md:grid-cols-2 [&>article]:border-b [&>article]:border-border',
};

export function MovieGridSkeleton({ count = 6, showStatus = false, layout = 'catalog' }) {
  const compact = layout === 'upcoming';
  return (
    <div role="status" aria-label="Đang tải phim" className={layouts[layout]}>
      {Array.from({ length: count }, (_, index) => (
        <article key={index} className={compact ? 'grid grid-cols-[5rem_minmax(0,1fr)] items-center gap-4 py-3 sm:grid-cols-[6rem_minmax(0,1fr)]' : 'min-w-0'} aria-hidden="true">
          <div className="relative">
            <Skeleton className="aspect-[2/3] w-full rounded-lg" />
            {showStatus && !compact && <Skeleton className="absolute bottom-2 left-2 h-6 w-20 max-w-[calc(100%-1rem)] rounded-full" />}
          </div>
          <div className={compact ? 'space-y-2' : 'mt-3 space-y-1'}>
            {compact && <Skeleton className="h-5 w-3/5" />}
            <Skeleton className={layout === 'catalog' ? 'h-10 w-4/5 sm:h-12' : 'h-5 w-4/5 sm:h-6'} />
            <Skeleton className="h-5 w-2/5" />
            {showStatus && compact && <Skeleton className="h-5 w-20 max-w-full" />}
          </div>
        </article>
      ))}
    </div>
  );
}

export function MovieGrid({ query, emptyMessage = 'Không có phim phù hợp.', skeletonCount = 6, showStatus = false, layout = 'catalog' }) {
  if (query.isPending) return <MovieGridSkeleton count={skeletonCount} showStatus={showStatus} layout={layout} />;
  if (query.isError) {
    return (
      <div role="alert" className="space-y-3 rounded-xl border border-border bg-card p-5">
        <p className="font-medium text-destructive">Không tải được danh sách phim.</p>
        <p className="text-sm text-muted-foreground">Vui lòng kiểm tra kết nối và thử lại.</p>
        <Button variant="outline" onClick={() => query.refetch()}>Thử lại</Button>
      </div>
    );
  }
  if (!query.data?.data.length) {
    return <p role="status" className="rounded-xl border border-dashed border-border p-6 text-center text-muted-foreground">{emptyMessage}</p>;
  }
  return (
    <div className={layouts[layout]}>
      {query.data.data.map((movie) => <MovieCard key={movie.id} movie={movie} showStatus={showStatus} compact={layout === 'upcoming'} catalog={layout === 'catalog'} />)}
    </div>
  );
}
