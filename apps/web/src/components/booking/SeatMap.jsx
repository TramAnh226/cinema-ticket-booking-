import { Armchair, CircleAlert, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { SeatLegend } from './SeatLegend';

export function SeatMap({ children, loading = false, error = false, onRetry }) {
  return (
    <section
      aria-label="Sơ đồ ghế"
      className="overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-sm"
    >
      {loading ? (
        <div role="status" className="mx-auto max-w-lg space-y-4 px-6 py-16 text-center">
          <p>Đang tải sơ đồ ghế…</p>
          <Skeleton className="h-36" />
        </div>
      ) : error ? (
        <div role="alert" className="grid justify-items-center gap-4 px-4 py-16">
          <CircleAlert aria-hidden="true" className="text-brand" />
          <p>Không tải được sơ đồ ghế.</p>
          {onRetry && (
            <Button onClick={onRetry} type="button">
              <RotateCcw />
              Thử lại
            </Button>
          )}
        </div>
      ) : !children ? (
        <div role="status" className="grid justify-items-center gap-4 px-4 py-16">
          <Armchair aria-hidden="true" />
          <p>Chưa có sơ đồ ghế cho suất chiếu này.</p>
        </div>
      ) : (
        <>
          <div className="relative mx-auto mt-6 mb-3 h-14 w-4/5 max-w-xl text-center sm:mt-8 sm:mb-6">
            <svg
              viewBox="0 0 400 50"
              preserveAspectRatio="none"
              aria-hidden="true"
              className="absolute inset-0 size-full text-brand"
            >
              <path
                d="M4 15 Q200 -10 396 15"
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
              />
              <path
                d="M4 17 Q200 -8 396 17 L370 50H30Z"
                fill="currentColor"
                className="opacity-10 mask-b-from-0%"
              />
            </svg>
            <p className="pt-5 text-xs font-semibold tracking-[0.22em] text-muted-foreground uppercase">
              Màn hình
            </p>
          </div>
          <div className="overflow-x-auto px-2 pt-2 pb-6 sm:px-6 sm:pb-9">{children}</div>
          <SeatLegend />
        </>
      )}
    </section>
  );
}
