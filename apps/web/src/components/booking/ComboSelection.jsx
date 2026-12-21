import { useState } from 'react';
import { formatVND } from '@cinema/shared';
import { ChevronLeft, ChevronRight, Minus, Plus, Popcorn } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useBooking } from '@/contexts/BookingContext';
import { cn } from '@/lib/utils';

// Match SET_COMBO_QTY and the booking contract.
const MAX_QUANTITY = 20;

function ComboImage({ src }) {
  const [failed, setFailed] = useState(false);
  return src && !failed ? (
    <img
      src={src}
      loading="lazy"
      width={80}
      height={80}
      alt=""
      onError={() => setFailed(true)}
      className="size-16 rounded-lg object-cover sm:size-20"
    />
  ) : (
    <span className="grid size-16 place-items-center rounded-lg bg-brand/10 text-brand sm:size-20">
      <Popcorn aria-hidden="true" className="size-8 sm:size-10" />
    </span>
  );
}

function ComboItem({ combo, quantity, onChange }) {
  const { name, description, imageUrl, price } = combo;
  return (
    <li
      className={cn(
        'grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-xl border p-3 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:gap-4 sm:p-4',
        quantity > 0 && 'border-brand bg-brand/5',
      )}
    >
      <ComboImage key={imageUrl} src={imageUrl} />
      <div className="wrap-anywhere">
        <h3 className="text-base font-bold">{name}</h3>
        {description && <p className="mt-1 text-muted-foreground">{description}</p>}
      </div>
      <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 sm:col-span-1 sm:flex-col sm:items-end">
        {price === null ? (
          <p className="text-destructive">Chưa có giá</p>
        ) : (
          <strong className="text-base tabular-nums">{formatVND(price)}</strong>
        )}
        <div className="flex items-center">
          <Button
            type="button"
            size="icon"
            variant="outline"
            aria-label={`Giảm số lượng ${name}`}
            disabled={quantity === 0 || price === null}
            onClick={() => onChange(quantity - 1)}
          >
            <Minus aria-hidden="true" />
          </Button>
          <output
            aria-label={`Số lượng ${name}`}
            className="w-10 text-center text-base font-bold tabular-nums"
          >
            {quantity}
          </output>
          <Button
            type="button"
            size="icon"
            variant="outline"
            aria-label={`Tăng số lượng ${name}`}
            disabled={quantity >= MAX_QUANTITY || price === null}
            onClick={() => onChange(quantity + 1)}
          >
            <Plus aria-hidden="true" />
          </Button>
        </div>
      </div>
    </li>
  );
}

function ComboPagination({ list }) {
  const { page, totalPages = 0, onPageChange } = list;
  if (page === 1 && totalPages <= 1) return null;
  return (
    <nav aria-label="Phân trang bắp nước" className="flex shrink-0 items-center gap-3">
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label="Trang bắp nước trước"
        disabled={page === 1}
        onClick={() => onPageChange(page - 1)}
      >
        <ChevronLeft aria-hidden="true" />
      </Button>
      <span role="status" className="text-sm text-muted-foreground">
        Trang {page}
        {totalPages >= page && ` / ${totalPages}`}
      </span>
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label="Trang bắp nước sau"
        disabled={page >= totalPages}
        onClick={() => onPageChange(page + 1)}
      >
        <ChevronRight aria-hidden="true" />
      </Button>
    </nav>
  );
}

export function ComboSelection({ options, list, unavailable = [], onRemove }) {
  const { state, dispatch } = useBooking();
  const available = options.filter((item) => item.isActive);
  let hint = 'Bạn có thể bỏ qua bước này.';
  if (!available.length && !list?.loading && !list?.error) {
    hint =
      list?.page > 1
        ? 'Trang này không còn món. Vui lòng quay lại trang trước.'
        : 'Hiện chưa có bắp nước đang bán. Bạn có thể tiếp tục.';
  }
  return (
    <Card className="gap-4 p-4 sm:p-6">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-2xl font-bold tracking-tight">Bắp nước</h2>
          {list && <ComboPagination list={list} />}
        </div>
        {unavailable.length ? (
          <p role="alert" className="mt-1 text-destructive">
            Bỏ các món ngừng bán khỏi đơn để tiếp tục. Tạm tính không gồm các món này.
          </p>
        ) : (
          <p className="mt-1 text-muted-foreground">{hint}</p>
        )}
      </div>
      {unavailable.map(({ id, name, quantity }) => (
        <div key={id} className="flex flex-col items-start gap-2 rounded-xl border p-4">
          <div className="wrap-anywhere">
            <h3 className="text-base font-bold">
              {quantity} × {name}
            </h3>
            <p className="text-destructive">Ngừng bán</p>
          </div>
          <Button
            type="button"
            variant="ghost"
            aria-label={'Bỏ khỏi đơn: ' + name}
            onClick={() => onRemove(id)}
          >
            Bỏ khỏi đơn
          </Button>
        </div>
      ))}
      {list?.loading ? (
        <p role="status" className="py-4 text-center text-muted-foreground">
          Đang tải bắp nước…
        </p>
      ) : list?.error ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-destructive">Không tải được danh sách bắp nước.</p>
          <Button type="button" variant="outline" onClick={list.onRetry}>
            Thử lại
          </Button>
        </div>
      ) : (
        available.length > 0 && (
          <ul className="space-y-3" aria-label="Danh sách bắp nước">
            {available.map((combo) => (
              <ComboItem
                key={combo.id}
                combo={combo}
                quantity={state.combos[combo.id]?.quantity ?? 0}
                onChange={(quantity) =>
                  dispatch({
                    type: 'SET_COMBO_QTY',
                    payload: {
                      id: combo.id,
                      name: combo.name,
                      unitPrice: state.combos[combo.id]?.unitPrice ?? combo.price,
                      quantity,
                    },
                  })
                }
              />
            ))}
          </ul>
        )
      )}
    </Card>
  );
}
