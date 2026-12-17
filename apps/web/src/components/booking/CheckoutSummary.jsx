import { formatDateVN, formatTimeVN, formatVND, SEAT_TYPES } from '@cinema/shared';
import { Armchair, CalendarDays, MapPin, Minus, Ticket } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

export function CheckoutSummary({ showtime, seats, combos, totals, onDecrementCombo, children }) {
  const normal = seats.every((seat) => seat.type === SEAT_TYPES.NORMAL);

  return (
    <aside
      aria-label="Tóm tắt đơn vé"
      className="contents lg:sticky lg:top-5 lg:col-start-2 lg:row-start-1 lg:block"
    >
      <Card className="order-first gap-4 px-5 py-5 sm:px-6 lg:rounded-b-none">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <Ticket className="size-5 text-brand" aria-hidden="true" />
          Tóm tắt đơn vé
        </h2>
        <div className="flex items-start justify-between gap-3 border-t pt-4">
          <p className="text-xl font-bold tracking-tight wrap-anywhere">{showtime.movieTitle}</p>
          <Badge variant="secondary" className="mt-1">
            {showtime.format}
          </Badge>
        </div>
        <p className="flex items-start gap-2 text-muted-foreground">
          <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {showtime.cinemaName} · {showtime.screenName}
        </p>
        <p className="flex items-center gap-2">
          <CalendarDays aria-hidden="true" className="size-4 text-muted-foreground" />
          <time dateTime={showtime.startsAt}>
            <strong>{formatTimeVN(showtime.startsAt)}</strong> · {formatDateVN(showtime.startsAt)}
          </time>
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex items-center gap-2 text-muted-foreground">
            <Armchair aria-hidden="true" className="size-4" /> Ghế đã chọn
          </span>
          <ul aria-label="Ghế đã chọn" className="flex flex-wrap gap-2">
            {seats.map(({ id, label }) => (
              <li key={id}>
                <Badge className="h-7 rounded-md bg-brand/10 text-sm font-bold text-brand">
                  {label}
                </Badge>
              </li>
            ))}
          </ul>
        </div>
      </Card>
      <Card className="order-last gap-3 px-5 py-5 sm:px-6 lg:rounded-t-none lg:border-t lg:border-dashed">
        {totals ? (
          <>
            <dl className="space-y-3 tabular-nums">
              <div className="flex flex-wrap justify-between gap-2">
                <dt className="text-muted-foreground">
                  {seats.length} vé{normal && ' thường'}
                </dt>
                <dd>{formatVND(totals.seatSubtotal)}</dd>
              </div>
              {combos.length ? (
                combos.map(({ id, name, quantity, unitPrice }) => (
                  <div key={id} className="flex items-center justify-between gap-2">
                    <dt className="flex min-w-0 items-center gap-2 text-muted-foreground">
                      {onDecrementCombo && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="rounded-full hover:bg-transparent dark:hover:bg-transparent"
                          aria-label={`Giảm một phần ${name}`}
                          onClick={() => onDecrementCombo(id)}
                        >
                          <span
                            aria-hidden="true"
                            className="flex size-7 items-center justify-center rounded-full border border-input bg-muted text-muted-foreground group-hover/button:bg-accent group-hover/button:text-foreground dark:border-muted-foreground/65"
                          >
                            <Minus />
                          </span>
                        </Button>
                      )}
                      <span className="wrap-anywhere">
                        {quantity} × {name}
                      </span>
                    </dt>
                    <dd className="shrink-0">{formatVND(quantity * unitPrice)}</dd>
                  </div>
                ))
              ) : (
                <div className="flex flex-wrap justify-between gap-2">
                  <dt className="text-muted-foreground">Bắp nước</dt>
                  <dd>{formatVND(totals.comboSubtotal)}</dd>
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4 font-bold">
                <dt className="text-base">Tạm tính</dt>
                <dd aria-live="polite" aria-atomic="true" className="text-2xl text-brand">
                  {formatVND(totals.totalAmount)}
                </dd>
              </div>
            </dl>
            {children}
          </>
        ) : (
          <p role="status">Chưa có giá vé cho suất chiếu này.</p>
        )}
      </Card>
    </aside>
  );
}
