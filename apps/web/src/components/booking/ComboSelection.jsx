import { useState } from 'react';
import { formatVND } from '@cinema/shared';
import { Minus, Plus, Popcorn } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useBooking } from '@/contexts/BookingContext';
import { cn } from '@/lib/utils';

// Match the current SET_COMBO_QTY cap while the booking API is pending.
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
        <strong className="text-base tabular-nums">{formatVND(price)}</strong>
        <div className="flex items-center">
          <Button
            type="button"
            size="icon"
            variant="outline"
            aria-label={`Giảm số lượng ${name}`}
            disabled={quantity === 0}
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
            disabled={quantity >= MAX_QUANTITY}
            onClick={() => onChange(quantity + 1)}
          >
            <Plus aria-hidden="true" />
          </Button>
        </div>
      </div>
    </li>
  );
}

export function ComboSelection({ options, unavailable = [], onRemove }) {
  const { state, dispatch } = useBooking();
  const available = options.filter((item) => item.isActive);
  return (
    <Card className="gap-4 p-4 sm:p-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Bắp nước</h2>
        {unavailable.length ? (
          <p role="alert" className="mt-1 text-destructive">
            Vui lòng gỡ món ngừng bán để tiếp tục. Tạm tính đã trừ các món này.
          </p>
        ) : (
          <p className="mt-1 text-muted-foreground">
            {available.length
              ? 'Bạn có thể bỏ qua bước này.'
              : 'Hiện chưa có bắp nước đang bán. Bạn có thể tiếp tục.'}
          </p>
        )}
      </div>
      {unavailable.map(({ id, name, quantity }) => (
        <div
          key={id}
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/50 p-4"
        >
          <div className="wrap-anywhere">
            <h3 className="text-base font-bold">
              {quantity} × {name}
            </h3>
            <p className="text-destructive">Ngừng bán</p>
          </div>
          <Button
            type="button"
            variant="outline"
            aria-label={'Gỡ món ' + name}
            onClick={() => onRemove(id)}
          >
            Gỡ món
          </Button>
        </div>
      ))}
      {available.length > 0 && (
        <ul className="space-y-3" aria-label="Danh sách bắp nước">
          {available.map((combo) => (
            <ComboItem
              key={combo.id}
              combo={combo}
              quantity={state.combos[combo.id]?.quantity ?? 0}
              onChange={(quantity) =>
                dispatch({
                  type: 'SET_COMBO_QTY',
                  payload: { id: combo.id, name: combo.name, unitPrice: combo.price, quantity },
                })
              }
            />
          ))}
        </ul>
      )}
    </Card>
  );
}
