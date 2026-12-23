import { Button } from '@/components/ui/button';
import { MovieCard } from './MovieCard';
import { movieGridLayouts } from './movieGridLayouts';
import { MovieGridSkeleton } from './MovieGridSkeleton';

export { MovieGridSkeleton };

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
    <div className={movieGridLayouts[layout]}>
      {query.data.data.map((movie) => <MovieCard key={movie.id} movie={movie} showStatus={showStatus} compact={layout === 'upcoming'} catalog={layout === 'catalog'} />)}
    </div>
  );
}
