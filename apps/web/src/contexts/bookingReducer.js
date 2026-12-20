import {
  createSeatHoldSchema,
  MAX_SEATS_PER_BOOKING,
  seatHoldIdParamsSchema,
} from '@cinema/shared';
import { z } from 'zod';

const holdSchema = createSeatHoldSchema.extend({
  holdId: seatHoldIdParamsSchema.shape.id,
  expiresAt: z.iso.datetime({ offset: true }),
});

export function matchesHold(hold, showtimeId, seats) {
  if (!hold || hold.showtimeId.toLowerCase() !== showtimeId?.toLowerCase()) return false;
  const selected = new Set(seats.map((seat) => seat.id.toLowerCase()));
  return (
    selected.size === seats.length &&
    selected.size === hold.seatIds.length &&
    hold.seatIds.every((id) => selected.has(id))
  );
}

export const initialBookingState = {
  showtimeId: null,
  selectedSeats: [],
  combos: {}, // { [comboId]: { id, name, unitPrice, quantity } }
  customerInfo: null,
  hold: null,
  step: 'seats', // 'seats' | 'combos' | 'checkout'
};

export function bookingReducer(state, action) {
  switch (action.type) {
    case 'INIT_SHOWTIME':
      return {
        ...initialBookingState,
        showtimeId: action.payload.showtimeId,
      };

    case 'TOGGLE_SEAT': {
      if (state.hold) return state;
      const seat = action.payload;
      const exists = state.selectedSeats.some((s) => s.id === seat.id);
      if (exists) {
        return {
          ...state,
          selectedSeats: state.selectedSeats.filter((s) => s.id !== seat.id),
        };
      }
      if (state.selectedSeats.length >= MAX_SEATS_PER_BOOKING) {
        return state;
      }
      return {
        ...state,
        selectedSeats: [...state.selectedSeats, seat],
      };
    }

    case 'SET_HOLD': {
      const parsed = holdSchema.safeParse(action.payload);
      if (!parsed.success || !matchesHold(parsed.data, state.showtimeId, state.selectedSeats))
        return state;
      const hold = parsed.data;
      return { ...state, hold, step: state.hold?.holdId === hold.holdId ? state.step : 'combos' };
    }

    case 'CLEAR_HOLD':
      if (!state.hold || state.hold.holdId !== action.payload?.holdId) return state;
      return { ...state, hold: null };

    case 'SET_COMBO_QTY': {
      const { id, name, unitPrice, quantity } = action.payload;
      const nextQty = Math.max(0, Math.min(20, Number(quantity) || 0));
      const nextCombos = { ...state.combos };
      if (nextQty === 0) {
        delete nextCombos[id];
      } else {
        nextCombos[id] = { id, name, unitPrice, quantity: nextQty };
      }
      return {
        ...state,
        combos: nextCombos,
      };
    }

    case 'SET_CUSTOMER_INFO':
      return {
        ...state,
        customerInfo: action.payload,
      };

    case 'SET_STEP':
      return {
        ...state,
        step: action.payload,
      };

    case 'RESET_BOOKING':
      return initialBookingState;

    default:
      return state;
  }
}
