import { describe, expect, it } from 'vitest';
import { calculateBookingTotal, calculateSeatPrice, SEAT_TYPES } from '../src/index.js';

describe('calculateSeatPrice', () => {
  it('adds a nonzero database surcharge numerically after applying the seat multiplier', () => {
    const price = calculateSeatPrice({
      seatType: SEAT_TYPES.VIP,
      basePrice: '80000',
      vipMultiplier: '1.30',
      formatSurcharge: '15000',
    });
    expect(price).toBe(119000);
  });
});

describe('calculateBookingTotal', () => {
  it('uses the showtime multipliers for VIP and couple seats without snacks', () => {
    const total = calculateBookingTotal({
      basePrice: 80000,
      formatSurcharge: 10000,
      seatMultipliers: { [SEAT_TYPES.VIP]: 1.5, [SEAT_TYPES.COUPLE]: 2.25 },
      seats: [{ type: SEAT_TYPES.VIP }, { type: SEAT_TYPES.COUPLE }],
    });
    expect(total).toEqual({ seatSubtotal: 320000, comboSubtotal: 0, totalAmount: 320000 });
  });

  it('rounds each ticket to whole VND before summing the seats', () => {
    const total = calculateBookingTotal({
      basePrice: 75001,
      seatMultipliers: { [SEAT_TYPES.VIP]: 1.5 },
      seats: [{ type: SEAT_TYPES.VIP }, { type: SEAT_TYPES.VIP }],
    });
    // Each ticket costs 112501.5 VND before rounding.
    expect(total.seatSubtotal).toBe(225004);
  });

  it('prices each combo separately and applies the surcharge only to tickets', () => {
    const total = calculateBookingTotal({
      basePrice: 75000,
      formatSurcharge: 10000,
      seats: [{ type: SEAT_TYPES.NORMAL }],
      combos: [
        { unitPrice: 65000, quantity: 2 },
        { unitPrice: 25000, quantity: 3 },
      ],
    });
    expect(total).toEqual({ seatSubtotal: 85000, comboSubtotal: 205000, totalAmount: 290000 });
  });

  it('matches the checkout subtotal to the sum of individually priced booking tickets', () => {
    const pricing = {
      basePrice: 75001,
      formatSurcharge: 10000,
      vipMultiplier: 1.5,
      coupleMultiplier: 2.25,
    };
    const types = [SEAT_TYPES.NORMAL, SEAT_TYPES.VIP, SEAT_TYPES.VIP, SEAT_TYPES.COUPLE];
    const checkout = calculateBookingTotal({
      seats: types.map((type) => ({ type })),
      basePrice: pricing.basePrice,
      formatSurcharge: pricing.formatSurcharge,
      seatMultipliers: {
        [SEAT_TYPES.NORMAL]: 1,
        [SEAT_TYPES.VIP]: pricing.vipMultiplier,
        [SEAT_TYPES.COUPLE]: pricing.coupleMultiplier,
      },
    });
    const tickets = types.map((seatType) => calculateSeatPrice({ ...pricing, seatType }));
    expect(tickets).toEqual([85001, 122502, 122502, 178752]);
    expect(checkout.seatSubtotal).toBe(tickets.reduce((sum, price) => sum + price, 0));
  });
});
