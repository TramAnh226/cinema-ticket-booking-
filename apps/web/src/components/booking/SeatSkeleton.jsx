import { Skeleton } from '@/components/ui/skeleton';

export function SeatGridSkeleton() {
  return (
    <div role="status" className="dark:[&_[data-slot=skeleton]]:bg-secondary motion-reduce:[&_*]:animate-none">
      <p className="flex h-14 items-center justify-center mt-5 sm:mt-6 sm:mb-2">
        Đang tải sơ đồ ghế…
      </p>
      <div aria-hidden="true" className="mx-auto max-w-xl px-5 pt-2 pb-4 sm:pb-7">
        {Array.from({ length: 5 }, (_, row) => (
          <div key={row} className="flex h-11 items-center gap-2 sm:h-12">
            <Skeleton className="size-5 shrink-0" />
            <Skeleton className="h-8 flex-1" />
          </div>
        ))}
      </div>
      <div aria-hidden="true" className="grid justify-items-center gap-4 border-t border-border/40 p-4">
        <Skeleton className="h-5 w-3/4 max-w-sm" />
        <Skeleton className="h-11 w-full sm:w-64" />
      </div>
      <div aria-hidden="true" className="grid gap-4 bg-background/40 p-4 sm:justify-items-center lg:grid-cols-2">
        <Skeleton className="h-12 w-full max-w-xs sm:h-6 lg:h-12" />
        <Skeleton className="h-20 w-full max-w-sm sm:h-6 lg:h-12" />
      </div>
    </div>
  );
}

export function ShowtimeSkeleton() {
  return (
    <div role="status" aria-label="Đang tải thông tin suất chiếu" className="space-y-3 sm:space-y-4 motion-reduce:[&_*]:animate-none">
      <div aria-hidden="true" className="flex items-center gap-3 pb-1 sm:gap-4">
        <Skeleton className="aspect-[2/3] w-12 shrink-0 sm:w-14" />
        <div className="grid flex-1 gap-1.5">
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-5 w-3/4" />
          <Skeleton className="h-5 w-1/2 md:hidden" />
        </div>
      </div>
      <div aria-hidden="true" className="rounded-2xl border border-border/60 bg-card text-card-foreground">
        <SeatGridSkeleton />
      </div>
    </div>
  );
}

export function SeatPageSkeleton() {
  return (
    <div className="mx-auto max-w-5xl space-y-3 sm:space-y-4">
      <div aria-hidden="true" className="flex justify-between gap-3">
        <Skeleton className="h-9 w-32" />
        <Skeleton className="h-9 w-36" />
      </div>
      <ShowtimeSkeleton />
    </div>
  );
}
