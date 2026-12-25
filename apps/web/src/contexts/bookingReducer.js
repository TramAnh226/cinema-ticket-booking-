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

// A replay or a trip back through SeatMap cannot renew the same hold.
function keepDeadline(current, next) {
  return current?.holdId === next.holdId &&
    Date.parse(current.expiresAt) < Date.parse(next.expiresAt)
    ? { ...next, expiresAt: current.expiresAt }
    : next;
}

export const initialBookingState = {
  showtimeId: null,
  selectedSeats: [],
  removedSeatLabels: [],
  combos: {}, // { [comboId]: { id, name, unitPrice, quantity } }
  customerInfo: null,
  acceptedPricing: null,
  checkoutOwner: null,
  order: null,
  quoteRevision: 0,
  holdTransfer: 'idle',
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
      if (state.hold) return state;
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

    case 'RESTORE_HOLD': {
      const parsed = holdSchema.safeParse(action.payload?.hold);
      const seats = action.payload?.selectedSeats;
      if (
        !parsed.success ||
        !Array.isArray(seats) ||
        !seats.every((seat) => typeof seat?.id === 'string') ||
        !matchesHold(parsed.data, parsed.data.showtimeId, seats)
      )
        return state;
      const hold = keepDeadline(state.hold, parsed.data);
      const sameShow = state.showtimeId === hold.showtimeId;
      return {
        ...(sameShow ? state : initialBookingState),
        showtimeId: hold.showtimeId,
        selectedSeats: seats,
        order: state.order?.holdId === hold.holdId ? state.order : null,
        checkoutOwner: state.hold?.holdId === hold.holdId ? state.checkoutOwner : null,
        hold,
        step: state.hold?.holdId === hold.holdId ? state.step : 'combos',
      };
    }
    case 'BOOKING_SENT': {
      const { attempt, view } = action.payload;
      if (view && state.hold?.holdId !== attempt.holdId) return state;
      if (!view && state.order?.attempt?.key !== attempt.key) return state;
      const { owner, showtimeId, holdId } = attempt;
      return { ...state, order: { status: 'pending', owner, showtimeId, holdId, attempt, view } };
    }
    case 'BOOKING_SETTLED': {
      const { key, outcome } = action.payload;
      if (state.order?.status !== 'pending' || state.order.attempt.key !== key) return state;
      const { owner, showtimeId, holdId, attempt } = state.order;
      const order = { owner, showtimeId, holdId, ...outcome };
      if (outcome.status === 'uncertain') return { ...state, order: { ...order, attempt } };
      if (outcome.status === 'created') return { ...initialBookingState, showtimeId, order };
      if (outcome.status === 'stopped') return { ...state, order, hold: null, checkoutOwner: null };
      const refresh = ['PRICE_CHANGED', 'PRICE_UNAVAILABLE'].includes(outcome.code);
      return { ...state, order, quoteRevision: state.quoteRevision + (refresh ? 1 : 0) };
    }
    case 'PAYMENT_STARTED':
    case 'PAYMENT_FAILED': {
      if (state.order?.receipt?.bookingId !== action.payload.bookingId) return state;
      const { code, retryAt } = action.payload;
      return {
        ...state,
        order: { ...state.order, paymentView: null, paymentError: code, retryAt },
      };
    }
    case 'RECHECK_PRICE':
      return state.order?.status === 'rejected'
        ? { ...state, quoteRevision: state.quoteRevision + 1 }
        : state;
    case 'CLEAR_BOOKING_REQUEST':
      return { ...state, order: null };
    case 'RESET_GUEST_DRAFT':
      return {
        ...state,
        order: null,
        customerInfo: null,
        combos: {},
        acceptedPricing: null,
        step: state.hold ? 'combos' : 'seats',
      };
    case 'ENTER_CHECKOUT':
      return state.hold?.holdId === action.payload.holdId &&
        state.checkoutOwner !== action.payload.owner
        ? { ...state, checkoutOwner: action.payload.owner }
        : state;
    case 'ACCEPT_PRICING':
      return state.hold?.holdId === action.payload.holdId
        ? { ...state, acceptedPricing: action.payload.pricing }
        : state;
    case 'SET_HOLD': {
      const parsed = holdSchema.safeParse(action.payload);
      if (!parsed.success || !matchesHold(parsed.data, state.showtimeId, state.selectedSeats))
        return state;
      const hold = keepDeadline(state.hold, parsed.data);
      const same = state.hold?.holdId === hold.holdId;
      return {
        ...state,
        hold,
        order: state.order?.holdId === hold.holdId ? state.order : null,
        checkoutOwner: same ? state.checkoutOwner : null,
        step: same ? state.step : 'combos',
      };
    }

    case 'CLEAR_HOLD':
      if (!state.hold || state.hold.holdId !== action.payload?.holdId) return state;
      return { ...state, hold: null, checkoutOwner: null };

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
