import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function CatalogPagination({
  label,
  page,
  pageSize,
  count,
  total,
  totalPages,
  goTo,
}) {
  const offset = (page - 1) * pageSize;
  return (
    <nav
      aria-label={`Phân trang ${label}`}
      className="flex flex-wrap items-center justify-between gap-3 border-t border-border/50 bg-muted/60 px-5 py-3 text-sm tabular-nums dark:bg-background/40"
    >
      <span aria-live="polite">
        {offset + 1}–{offset + count} trên {total} {label}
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
  );
}
