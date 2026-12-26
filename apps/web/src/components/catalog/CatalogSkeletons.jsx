import { Skeleton } from '@/components/ui/skeleton';
import { MOVIE_PAGE_SIZE } from '@/lib/movieConstants';
import { MovieGridSkeleton } from './MovieGridSkeleton';

export function MovieListSkeleton() {
  return (
    <div role="status" aria-label="Đang tải danh sách phim" className="mx-auto grid max-w-5xl gap-6 sm:gap-8 motion-reduce:[&_*]:animate-none">
      <Skeleton className="h-9 w-52 sm:h-10" />
      <div aria-hidden="true" className="grid gap-4 sm:gap-5">
        <div className="grid items-end gap-3 md:grid-cols-2 md:gap-6">
          <Skeleton className="h-11" />
          <div className="space-y-2">
            <Skeleton className="h-3.5 w-32" />
            <Skeleton className="h-12" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4">
          {['genre', 'rating', 'sort'].map((field) => (
            <div key={field} className={field === 'sort' ? 'col-span-2 md:col-span-1' : undefined}>
              <Skeleton className="mb-1.5 h-3.5 w-20" />
              <Skeleton className="h-12" />
            </div>
          ))}
        </div>
        <div className="min-h-11 border-b border-border py-2">
          <Skeleton className="h-5 w-32" />
        </div>
      </div>
      <div aria-hidden="true"><MovieGridSkeleton count={MOVIE_PAGE_SIZE} /></div>
    </div>
  );
}

export const overviewGrid = 'grid items-start gap-6 sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)] sm:gap-8 lg:grid-cols-[minmax(0,17rem)_minmax(0,1fr)] lg:gap-10';
export const posterFrame = 'mx-auto w-full max-w-48 sm:mx-0 sm:max-w-none';
export const pageFrame = 'mx-auto grid w-full max-w-5xl gap-6 sm:gap-8';

export function OverviewSkeleton() {
  return (
    <div role="status" aria-label="Đang tải thông tin phim" className={pageFrame}>
      <Skeleton className="h-11 w-36 motion-reduce:animate-none" />
      <div className={overviewGrid} aria-hidden="true">
        <div className={posterFrame}><Skeleton className="aspect-[2/3] w-full motion-reduce:animate-none" /></div>
        <div className="grid min-w-0 gap-4">
          <Skeleton className="h-6 w-24 motion-reduce:animate-none" />
          <Skeleton className="h-10 w-3/4 motion-reduce:animate-none" />
          <Skeleton className="h-5 w-1/2 motion-reduce:animate-none" />
          <Skeleton className="h-8 w-full motion-reduce:animate-none" />
          <Skeleton className="h-11 w-48 motion-reduce:animate-none" />
          <div className="grid gap-2 pt-2">
            <Skeleton className="h-6 w-32 motion-reduce:animate-none" />
            <Skeleton className="h-5 w-full motion-reduce:animate-none" />
            <Skeleton className="h-5 w-4/5 motion-reduce:animate-none" />
          </div>
          <div className="grid gap-3 border-t border-border pt-4">
            {[0, 1, 2].map((row) => <div key={row} className="grid grid-cols-[5rem_minmax(0,1fr)] gap-3 sm:grid-cols-[6rem_minmax(0,1fr)]">
              <Skeleton className="h-5 w-16 motion-reduce:animate-none" />
              <Skeleton className="h-5 w-full motion-reduce:animate-none" />
            </div>)}
          </div>
        </div>
      </div>
      <div aria-hidden="true" className="space-y-5 border-t border-border pt-6 motion-reduce:[&_*]:animate-none">
        <div className="space-y-1">
          <Skeleton className="h-8 w-32" />
          <Skeleton className="h-5 w-3/4" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {['date', 'cinema', 'format', 'time'].map((filter) => (
            <div key={filter} className="space-y-2">
              <Skeleton className="h-5 w-24" />
              <Skeleton className="h-11" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
