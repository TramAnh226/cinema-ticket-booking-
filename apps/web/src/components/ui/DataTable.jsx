import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

const ALIGN_CLASSES = {
  left: 'text-left',
  center: 'text-center',
  right: 'text-right',
};

const SKELETON_ROW_COUNT = 4;

function getCellValue(row, col, rowIndex) {
  if (typeof col.cell === 'function') {
    return col.cell(row, rowIndex);
  }
  const raw =
    typeof col.accessor === 'function'
      ? col.accessor(row)
      : col.accessor
        ? row[col.accessor]
        : row[col.key];
  if (raw === null || raw === undefined) {
    return '—';
  }
  return raw;
}

function getAriaSort(col, sortBy, sortOrder) {
  if (sortBy !== col.key) return 'none';
  return sortOrder === 'desc' ? 'descending' : 'ascending';
}

function SortIcon({ active, sortOrder }) {
  if (!active) {
    return <ArrowUpDown className="size-3.5 text-muted-foreground" aria-hidden="true" />;
  }
  return sortOrder === 'desc' ? (
    <ArrowDown className="size-3.5" aria-hidden="true" />
  ) : (
    <ArrowUp className="size-3.5" aria-hidden="true" />
  );
}

export function DataTable({
  columns = [],
  data = [],
  rowKey = 'id',
  isLoading = false,
  error = null,
  onRetry,
  emptyMessage = 'Không có dữ liệu.',
  searchValue = '',
  onSearchChange,
  searchPlaceholder = 'Tìm kiếm...',
  sortBy,
  sortOrder = 'asc',
  onSortChange,
  pagination,
  onPageChange,
  ariaLabel,
  className,
}) {
  const errorMessage = error
    ? typeof error === 'string'
      ? error
      : error?.message || 'Đã xảy ra lỗi.'
    : null;

  function handleSort(columnKey) {
    if (!onSortChange) return;
    const nextOrder = sortBy === columnKey && sortOrder === 'asc' ? 'desc' : 'asc';
    onSortChange(columnKey, nextOrder);
  }

  return (
    <div className={cn('space-y-4', className)}>
      {onSearchChange && (
        <div className="max-w-sm">
          <Input
            type="search"
            value={searchValue ?? ''}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
          />
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          <span>{errorMessage}</span>
          {onRetry && (
            <Button type="button" variant="outline" size="sm" onClick={onRetry}>
              Thử lại
            </Button>
          )}
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-border bg-card text-card-foreground">
        <table
          aria-label={ariaLabel}
          aria-busy={isLoading ? 'true' : undefined}
          className="w-full border-collapse text-sm"
        >
          <thead>
            <tr className="border-b border-border bg-muted/50">
              {columns.map((col) => {
                const isSortable = Boolean(col.sortable && onSortChange);
                const alignClass = ALIGN_CLASSES[col.align] || 'text-left';
                const ariaSort = isSortable ? getAriaSort(col, sortBy, sortOrder) : undefined;

                return (
                  <th
                    key={col.key}
                    scope="col"
                    aria-sort={ariaSort}
                    className={cn(
                      'px-4 py-3 font-medium text-muted-foreground',
                      alignClass,
                      col.headerClassName,
                    )}
                  >
                    {isSortable ? (
                      <button
                        type="button"
                        onClick={() => handleSort(col.key)}
                        className="inline-flex items-center gap-1.5 font-medium text-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
                      >
                        <span>{col.header}</span>
                        <SortIcon active={sortBy === col.key} sortOrder={sortOrder} />
                      </button>
                    ) : (
                      col.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody>
            {isLoading ? (
              Array.from({ length: SKELETON_ROW_COUNT }, (_, rowIdx) => (
                <tr key={`skeleton-${rowIdx}`} className="border-b border-border last:border-b-0">
                  {columns.map((col) => (
                    <td key={col.key} className={cn('px-4 py-3', col.cellClassName)}>
                      <Skeleton className="h-4 w-full max-w-[160px]" />
                    </td>
                  ))}
                </tr>
              ))
            ) : !errorMessage && data.length === 0 ? (
              <tr>
                <td
                  colSpan={Math.max(columns.length, 1)}
                  className="px-4 py-8 text-center text-muted-foreground"
                >
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              data.map((row, rowIndex) => {
                const key = typeof rowKey === 'function' ? rowKey(row, rowIndex) : row[rowKey];
                return (
                  <tr
                    key={key}
                    className="border-b border-border transition-colors last:border-b-0 hover:bg-muted/30"
                  >
                    {columns.map((col) => {
                      const alignClass = ALIGN_CLASSES[col.align] || 'text-left';
                      return (
                        <td
                          key={col.key}
                          className={cn('px-4 py-3', alignClass, col.cellClassName)}
                        >
                          {getCellValue(row, col, rowIndex)}
                        </td>
                      );
                    })}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {pagination && onPageChange && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
          <span>
            Trang {pagination.page} / {pagination.totalPages}
          </span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={pagination.page <= 1}
              onClick={() => onPageChange(pagination.page - 1)}
            >
              Trang trước
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => onPageChange(pagination.page + 1)}
            >
              Trang sau
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
