import { Skeleton } from '@/components/ui/skeleton';
import { movieGridLayouts } from './movieGridLayouts';

export function MovieGridSkeleton({ count = 6, showStatus = false, layout = 'catalog' }) {
  const compact = layout === 'upcoming';
  return (
    <div role="status" aria-label="Đang tải phim" className={movieGridLayouts[layout]}>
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
