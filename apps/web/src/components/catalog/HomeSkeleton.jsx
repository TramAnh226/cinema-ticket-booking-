import { Skeleton } from '@/components/ui/skeleton';
import { MovieGridSkeleton } from './MovieGridSkeleton';

export const homeLayout = 'mx-auto grid w-full max-w-5xl gap-8 sm:gap-10 lg:gap-12';
export const introLayout = 'grid min-w-0 gap-4 sm:gap-5 lg:gap-6';
export const heroLayout = 'relative grid min-w-0 sm:min-h-[26rem] sm:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)] lg:min-h-[28rem]';
export const copyLayout = 'relative z-10 flex min-w-0 flex-col justify-center gap-4 p-5 sm:p-8 lg:p-12';

export function FeaturedMovieSkeleton() {
  return (
    <section
      role="status"
      aria-label="Đang tải phim nổi bật"
      className={`${heroLayout} overflow-hidden rounded-2xl bg-muted motion-reduce:[&_*]:animate-none`}
    >
      <Skeleton className="h-40 rounded-none bg-foreground/10 sm:order-2 sm:h-full" />
      <div className={`${copyLayout} sm:order-1`}>
        <Skeleton className="h-4 w-32 bg-foreground/15" />
        <Skeleton className="h-8 w-4/5 bg-foreground/15 sm:h-10 lg:h-16" />
        <Skeleton className="h-5 w-2/3 bg-foreground/10" />
        <div className="space-y-2 py-1">
          <Skeleton className="h-4 w-full bg-foreground/10" />
          <Skeleton className="h-4 w-3/4 bg-foreground/10" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-12 w-40 bg-foreground/15" />
          <Skeleton className="h-12 w-28 bg-foreground/10" />
        </div>
        <div className="flex items-center gap-4">
          <Skeleton className="size-11 rounded-full bg-foreground/10" />
          <Skeleton className="h-2 w-20 bg-foreground/10" />
          <Skeleton className="size-11 rounded-full bg-foreground/10" />
        </div>
      </div>
    </section>
  );
}

export function HomeSkeleton() {
  return (
    <div role="status" aria-label="Đang tải trang chủ">
      <div aria-hidden="true" className={`${homeLayout} motion-reduce:[&_*]:animate-none`}>
        <div className={introLayout}>
          <FeaturedMovieSkeleton />
          <div className="max-w-xl space-y-2">
            <Skeleton className="h-3.5 w-36" />
            <div className="flex gap-2">
              <Skeleton className="h-12 flex-1" />
              <Skeleton className="h-12 w-24 sm:w-28" />
            </div>
          </div>
        </div>
        {['featured', 'upcoming'].map((layout) => (
          <div key={layout} className="grid gap-5">
            <div className="flex h-11 items-center justify-between">
              <Skeleton className="h-8 w-40" />
              <Skeleton className="h-5 w-24" />
            </div>
            <MovieGridSkeleton count={4} layout={layout} />
          </div>
        ))}
      </div>
    </div>
  );
}
