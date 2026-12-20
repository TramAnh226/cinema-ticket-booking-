import {
  calculateBookingTotal,
  formatVND,
  MAX_SEATS_PER_BOOKING,
  SEAT_TYPES,
  validateSeatSelection,
} from '@cinema/shared';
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
      type={seat.type}
      state={status === 'available' && selected ? 'selected' : status}
      disabled={atLimit && !selected}
      onSelect={() => dispatch({ type: 'TOGGLE_SEAT', payload: seat })}
    />
  );
}

function TicketSubtotal({ seats, pricing }) {
  const seatMultipliers = {
    [SEAT_TYPES.NORMAL]: 1,
    [SEAT_TYPES.VIP]: pricing?.vipMultiplier,
    [SEAT_TYPES.COUPLE]: pricing?.coupleMultiplier,
  };
  if (
    !Number.isFinite(pricing?.basePrice) ||
    !Number.isFinite(pricing?.formatSurcharge) ||
    seats.some(({ type }) => !Number.isFinite(seatMultipliers[type]))
  ) {
    return <p className="text-warning">Chưa có giá vé cho lựa chọn này.</p>;
  }
  const { seatSubtotal } = calculateBookingTotal({
    seats,
    basePrice: pricing.basePrice,
    formatSurcharge: pricing.formatSurcharge,
    seatMultipliers,
  });
  return (
    <p className="flex w-full items-baseline justify-between gap-3 sm:ml-auto sm:w-auto">
      <span className="text-muted-foreground">Tạm tính vé</span>
      <strong className="text-lg font-bold tabular-nums text-brand">
        {formatVND(seatSubtotal)}
      </strong>
    </p>
  );
}

export function SeatSelectionSummary({ pricing, seats }) {
  const {
    state: { selectedSeats },
  } = useBooking();
  const count = selectedSeats.length;
  const atLimit = count >= MAX_SEATS_PER_BOOKING;
  const validation =
    count && seats
      ? validateSeatSelection(
          seats,
          selectedSeats.map(({ id }) => id),
        )
      : null;
  const orphan = validation?.orphanCol != null ? validation.row + validation.orphanCol : null;

  return (
    <div
      role="status"
      aria-atomic="true"
      className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-border/40 px-4 py-3 text-sm sm:justify-center sm:py-4"
    >
      <p className="flex items-center gap-2 font-semibold">
        <Armchair aria-hidden="true" className="size-5 text-brand" />
        Ghế đang chọn
        <span className="tabular-nums text-muted-foreground">
          {count}/{MAX_SEATS_PER_BOOKING}
        </span>
      </p>
      {count === 0 ? (
        <p className="text-muted-foreground">
          {seats && !seats.some((seat) => seat.status === 'available')
            ? 'Suất chiếu này hiện không còn ghế trống.'
            : 'Chọn ghế còn trống trên sơ đồ.'}
        </p>
      ) : (
        <ul aria-label="Ghế đang chọn" className="flex flex-wrap gap-2">
          {selectedSeats.map(({ id, label }) => (
            <li key={id}>
              <Badge className="h-7 min-w-10 rounded-md text-sm font-semibold">{label}</Badge>
            </li>
          ))}
        </ul>
      )}
      {count > 0 && <TicketSubtotal seats={selectedSeats} pricing={pricing} />}
      {validation && !validation.valid && (
        <p className="w-full text-warning">
          {orphan
            ? `Lựa chọn này sẽ để trống riêng ghế ${orphan}. ` +
              (atLimit
                ? 'Vui lòng đổi vị trí ghế đã chọn.'
                : `Vui lòng chọn thêm ${orphan} hoặc đổi vị trí khác.`)
            : validation.reason}
        </p>
      )}
      {atLimit && !orphan && (
        <p className="w-full text-warning">Đã đạt giới hạn. Bỏ chọn một ghế để chọn ghế khác.</p>
      )}
    </div>
  );
}
