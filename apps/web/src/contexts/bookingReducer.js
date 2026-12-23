import { MAX_SEATS_PER_BOOKING } from '@cinema/shared/constants';

export const initialBookingState = {
  showtimeId: null,
  selectedSeats: [],
  removedSeatLabels: [],
  combos: {}, // { [comboId]: { id, name, unitPrice, quantity } }
  customerInfo: null,
  holdExpiresAt: null,
  step: 'seats', // 'seats' | 'combos' | 'checkout' | 'confirmed'
};

export function bookingReducer(state, action) {
  switch (action.type) {
    case 'INIT_SHOWTIME':
      return {
        ...initialBookingState,
        showtimeId: action.payload.showtimeId,
      };

    case 'SYNC_SEAT_AVAILABILITY': {
      const { showtimeId, seats } = action.payload;
      if (state.hold || state.showtimeId !== showtimeId) return state;
      if (!state.selectedSeats.length && !state.removedSeatLabels.length) return state;
      const freeSeats = seats.filter((s) => s.status === 'available');
      const available = new Set(freeSeats.map((s) => s.id));
      const removed = state.selectedSeats.filter((s) => !available.has(s.id));
      if (!removed.length) {
        const labels = state.removedSeatLabels.filter(
          (label) => !freeSeats.some((s) => s.label === label),
        );
        return labels.length === state.removedSeatLabels.length
          ? state
          : { ...state, removedSeatLabels: labels };
      }
      return {
        ...state,
        selectedSeats: state.selectedSeats.filter((s) => available.has(s.id)),
        removedSeatLabels: removed.map((s) => s.label),
      };
    }

    case 'TOGGLE_SEAT': {
      const seat = action.payload;
      const exists = state.selectedSeats.some((s) => s.id === seat.id);
      if (exists) {
        return {
          ...state,
          selectedSeats: state.selectedSeats.filter((s) => s.id !== seat.id),
          removedSeatLabels: [],
        };
      }
      if (state.selectedSeats.length >= MAX_SEATS_PER_BOOKING) {
        return state;
      }
      return {
        ...state,
        selectedSeats: [...state.selectedSeats, seat],
        removedSeatLabels: [],
      };
    }

    case 'SET_HOLD_EXPIRY':
      return {
        ...state,
        holdExpiresAt: action.payload,
      };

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
