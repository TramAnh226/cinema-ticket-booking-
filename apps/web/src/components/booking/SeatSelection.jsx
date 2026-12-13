import { MAX_SEATS_PER_BOOKING } from '@cinema/shared';
import { Armchair } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { useBooking } from '@/contexts/BookingContext';
import { SeatButton } from './SeatButton';

export function BookingSeat({ seat, status }) {
  const {
    state: { selectedSeats },
    dispatch,
  } = useBooking();
  const selected = selectedSeats.some((item) => item.id === seat.id);
  const atLimit = selectedSeats.length >= MAX_SEATS_PER_BOOKING;

  return (
    <SeatButton
      label={seat.label}
      number={seat.number}
      type={seat.type}
      state={status === 'available' && selected ? 'selected' : status}
      disabled={atLimit && !selected}
      onSelect={() => dispatch({ type: 'TOGGLE_SEAT', payload: seat })}
    />
  );
}

export function SeatSelectionSummary() {
  const {
    state: { selectedSeats },
  } = useBooking();
  const count = selectedSeats.length;

  return (
    <div
      role="status"
      aria-atomic="true"
      className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border bg-card px-4 py-3 text-sm text-card-foreground"
    >
      <p className="flex items-center gap-2 font-semibold">
        <Armchair aria-hidden="true" className="size-5 text-brand" />
        Ghế đang chọn
        <span className="tabular-nums text-muted-foreground">
          {count}/{MAX_SEATS_PER_BOOKING}
        </span>
      </p>
      {count === 0 ? (
        <p className="text-muted-foreground">Chọn ghế còn trống trên sơ đồ.</p>
      ) : (
        <ul aria-label="Ghế đang chọn" className="flex flex-wrap gap-2">
          {selectedSeats.map(({ id, label }) => (
            <li key={id}>
              <Badge className="h-7 min-w-10 rounded-md text-sm font-semibold">{label}</Badge>
            </li>
          ))}
        </ul>
      )}
      {count >= MAX_SEATS_PER_BOOKING && (
        <p className="w-full text-warning">Đã đạt giới hạn. Bỏ chọn một ghế để chọn ghế khác.</p>
      )}
    </div>
  );
}
