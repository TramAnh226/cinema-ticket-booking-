import { useEffect, useRef, useState } from 'react';
import { Armchair, CircleAlert, ArrowLeft, ArrowRight, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { SeatLegend } from './SeatLegend';

// The caller supplies the seat layout. Reserve space for the pinned label on focus.
export function SeatRow({ label, children }) {
  return (
    <div
      role="group"
      aria-label={`Hàng ${label}`}
      className="flex items-stretch gap-1 [&_button]:scroll-ms-12"
    >
      <span
        aria-hidden="true"
        className="sticky left-0 z-10 grid w-[var(--row-width,2rem)] shrink-0 place-items-center bg-card text-xs font-semibold text-muted-foreground"
      >
        {label}
      </span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

function ScrollableRows({ children }) {
  const viewport = useRef(null);
  const [range, setRange] = useState(null);
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return;
    const element = viewport.current;
    function updateRange() {
      const grid = element.querySelector('[data-columns]');
      if (!grid || element.scrollWidth <= element.clientWidth) {
        setRange(null);
        return;
      }
      // The sticky row label covers the same width as the grid's initial inset.
      const total = Number(grid.dataset.columns);
      const bounds = grid.getBoundingClientRect();
      const cell = bounds.width / total;
      const left = Math.max(0, element.scrollLeft);
      const right = Math.min(bounds.width, element.getBoundingClientRect().right - bounds.left);
      const first = Math.ceil(left / cell) + 1;
      const last = Math.floor(right / cell);
      setRange({
        first,
        last,
        total,
        offset: left / bounds.width,
        width: (right - left) / bounds.width,
      });
    }
    const observer = new ResizeObserver(updateRange);
    observer.observe(element);
    if (element.firstElementChild) observer.observe(element.firstElementChild);
    element.addEventListener('scroll', updateRange);
    return () => {
      observer.disconnect();
      element.removeEventListener('scroll', updateRange);
    };
  }, []);

  return (
    <>
      <div ref={viewport} className="mx-2 overflow-x-auto pt-2 pr-1 pb-4 sm:mx-5 sm:pb-7">
        {children}
      </div>
      {range && (
        <div className="mx-auto max-w-xs space-y-2 px-5 pb-4">
          <div
            aria-hidden="true"
            className="h-1 overflow-hidden rounded-full bg-muted-foreground/20"
          >
            <div
              className="h-full rounded-full bg-brand"
              style={{ marginLeft: `${range.offset * 100}%`, width: `${range.width * 100}%` }}
            />
          </div>
          <p className="flex items-center justify-center gap-2 text-xs text-muted-foreground tabular-nums">
            {range.first > 1 && <ArrowLeft aria-hidden="true" className="size-4" />}
            Cột {range.first}–{range.last} / {range.total} · Cuộn ngang
            {range.last < range.total && <ArrowRight aria-hidden="true" className="size-4" />}
          </p>
        </div>
      )}
    </>
  );
}

export function SeatMap({ children, loading = false, error = false, onRetry, summary, notice }) {
  return (
    <section
      aria-label="Sơ đồ ghế"
      className="overflow-hidden rounded-2xl border border-border/60 bg-card text-card-foreground shadow-sm"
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
          <div className="relative mx-auto mt-5 h-14 w-4/5 max-w-xl text-center sm:mt-6 sm:mb-2">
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
                strokeWidth="2.5"
                className="drop-shadow-[0_2px_6px_currentColor]"
                strokeLinecap="round"
              />
              <path
                d="M4 17 Q200 -8 396 17 L370 50H30Z"
                fill="currentColor"
                className="opacity-10 mask-b-from-0% dark:opacity-20"
              />
            </svg>
            <p className="pt-5 text-xs font-semibold tracking-[0.22em] text-muted-foreground uppercase">
              Màn hình
            </p>
          </div>
          <ScrollableRows>{children}</ScrollableRows>
          {summary}
        </>
      )}
      {notice}
      {!loading && !error && children && <SeatLegend />}
    </section>
  );
}
