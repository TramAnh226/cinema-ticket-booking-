import { holdAction, holdId, showId, seatId } from './holdFixture';
import { describe, expect, it } from 'vitest';
import { bookingReducer, initialBookingState } from '../contexts/bookingReducer';

describe('bookingReducer (Flux state >= 8 cases)', () => {
  it('keeps seats from an accepted hold when an older poll reports them held', () => {
    const state = {
      ...initialBookingState,
      showtimeId: 'current',
      selectedSeats: [{ id: 'C3', label: 'C3' }],
      hold: { holdId: 'hold', showtimeId: 'current', seatIds: ['C3'] },
    };
    expect(
      bookingReducer(state, {
        type: 'SYNC_SEAT_AVAILABILITY',
        payload: { showtimeId: 'current', seats: [{ id: 'C3', status: 'held' }] },
      }),
    ).toBe(state);
  });

  it('ignores late availability updates and preserves checkout data when seats disappear', () => {
    const state = {
      ...initialBookingState,
      showtimeId: 'current',
      selectedSeats: ['A1', 'A2', 'A3', 'A4'].map((id) => ({ id, label: id })),
      combos: { popcorn: { quantity: 1 } },
      customerInfo: { name: 'An' },
    };
    const seats = [
      { id: 'A1', status: 'booked' },
      { id: 'A2', status: 'available' },
      { id: 'A3', status: 'held' },
    ];
    const sync = (showtimeId) => ({
      type: 'SYNC_SEAT_AVAILABILITY',
      payload: { showtimeId, seats },
    });
    expect(bookingReducer(state, sync('previous'))).toBe(state);
    const next = bookingReducer(state, sync('current'));
    expect(next).toEqual({
      ...state,
      selectedSeats: [state.selectedSeats[1]],
      removedSeatLabels: ['A1', 'A3', 'A4'],
    });
    expect(bookingReducer(next, sync('current'))).toBe(next);
  });

  it('1. initializes showtime and resets previous state', () => {
    const dirty = { ...initialBookingState, selectedSeats: [{ id: 'A1' }], step: 'combos' };
    const next = bookingReducer(dirty, { type: 'INIT_SHOWTIME', payload: { showtimeId: 'st-1' } });
    expect(next.showtimeId).toBe('st-1');
    expect(next.selectedSeats).toEqual([]);
    expect(next.step).toBe('seats');
  });

  it('2. adds a seat when toggled on', () => {
    const next = bookingReducer(initialBookingState, {
      type: 'TOGGLE_SEAT',
      payload: { id: 'A1', type: 'normal' },
    });
    expect(next.selectedSeats).toHaveLength(1);
  });

  it('3. removes a seat when toggled off', () => {
    const withSeat = { ...initialBookingState, selectedSeats: [{ id: 'A1', type: 'normal' }] };
    const next = bookingReducer(withSeat, { type: 'TOGGLE_SEAT', payload: { id: 'A1' } });
    expect(next.selectedSeats).toHaveLength(0);
  });

  it('4. enforces MAX_SEATS_PER_BOOKING limit (8 seats)', () => {
    let state = initialBookingState;
    for (let i = 1; i <= 10; i += 1) {
      state = bookingReducer(state, { type: 'TOGGLE_SEAT', payload: { id: `S${i}` } });
    }
    expect(state.selectedSeats).toHaveLength(8);
  });

  const selected = {
    ...initialBookingState,
    showtimeId: showId,
    selectedSeats: [{ id: seatId(0) }, { id: seatId(1) }],
  };
  const action = holdAction([...selected.selectedSeats].reverse());
  const held = bookingReducer(selected, action);
  it('5. accepts the same set in a different order without copying contact or seat details', () => {
    expect(held.hold).toEqual(action.payload);
    expect(held.selectedSeats).toBe(selected.selectedSeats);
  });

  it.each([
    { showtimeId: holdId },
    { seatIds: [seatId(0)] },
    { seatIds: [seatId(0), seatId(0)] },
    { seatIds: [seatId(0), seatId(2)] },
    { holdId: 'bad' },
    { expiresAt: 'invalid' },
  ])('rejects inconsistent hold %j', (patch) => {
    expect(bookingReducer(selected, { ...action, payload: { ...action.payload, ...patch } })).toBe(
      selected,
    );
  });
  it('ignores stale releases and locks selection until the matching hold is cleared', () => {
    expect(bookingReducer(held, { type: 'CLEAR_HOLD', payload: { holdId: showId } })).toBe(held);
    expect(bookingReducer(held, { type: 'TOGGLE_SEAT', payload: selected.selectedSeats[0] })).toBe(
      held,
    );
    expect(bookingReducer(held, { type: 'CLEAR_HOLD', payload: { holdId } })).toEqual({
      ...selected,
      step: 'combos',
    });
  });

  it('preserves the current step only when receiving the same hold again', () => {
    const contact = { ...held, step: 'checkout' };
    expect(bookingReducer(contact, action).step).toBe('checkout');
    expect(
      bookingReducer(contact, holdAction(contact.selectedSeats, { holdId: showId })).step,
    ).toBe('combos');
  });
  it('6. adds and updates combo quantities', () => {
    const next = bookingReducer(initialBookingState, {
      type: 'SET_COMBO_QTY',
      payload: { id: 'c1', name: 'Combo 1', unitPrice: 65000, quantity: 2 },
    });
    expect(next.combos.c1.quantity).toBe(2);
  });

  it('7. removes combo when quantity reaches 0', () => {
    const withCombo = {
      ...initialBookingState,
      combos: { c1: { id: 'c1', name: 'Combo 1', unitPrice: 65000, quantity: 2 } },
    };
    const next = bookingReducer(withCombo, {
      type: 'SET_COMBO_QTY',
      payload: { id: 'c1', name: 'Combo 1', unitPrice: 65000, quantity: 0 },
    });
    expect(next.combos.c1).toBeUndefined();
  });

  it('8. sets customer info and advances step', () => {
    const s1 = bookingReducer(initialBookingState, {
      type: 'SET_CUSTOMER_INFO',
      payload: { fullName: 'Anh Thư', email: 'th@example.com', phone: '0901234567' },
    });
    const s2 = bookingReducer(s1, { type: 'SET_STEP', payload: 'checkout' });
    expect(s2.customerInfo.fullName).toBe('Anh Thư');
    expect(s2.step).toBe('checkout');
  });

  it('9. resets booking cleanly', () => {
    const dirty = { ...initialBookingState, showtimeId: 'st-1', step: 'checkout' };
    expect(bookingReducer(dirty, { type: 'RESET_BOOKING' })).toEqual(initialBookingState);
  });
});
