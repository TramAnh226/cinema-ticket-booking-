import { describe, expect, it } from 'vitest';
import {
  bookingCreatedDataSchema,
  bookingLookupRequestSchema,
  calculateBookingTotal,
  calculateSeatPrice,
  cancelBookingRequestSchema,
  createBookingPaymentSessionSchema,
  createBookingSchema,
  getVietnamDayType,
  maskEmail,
  maskFullName,
  maskPhone,
  myBookingsQuerySchema,
} from '../src/index.js';

const VALID_UUID_1 = '11111111-1111-4111-8111-111111111111';
const VALID_UUID_2 = '22222222-2222-4222-8222-222222222222';

describe('Vietnam day type & E3 pricing calculation', () => {
  it('detects weekday vs weekend using Asia/Ho_Chi_Minh timezone', () => {
    // 2026-12-17 is Thursday in Vietnam
    expect(getVietnamDayType('2026-12-17T13:00:00.000Z')).toBe('weekday');
    // 2026-12-18T17:30:00Z is 2026-12-19 00:30+07:00 (Saturday in Vietnam)
    expect(getVietnamDayType('2026-12-18T17:30:00.000Z')).toBe('weekend');
    // 2026-12-20T16:59:59Z is 2026-12-20 23:59:59+07:00 (Sunday in Vietnam)
    expect(getVietnamDayType('2026-12-20T16:59:59.000Z')).toBe('weekend');
    // 2026-12-20T17:00:00Z is 2026-12-21 00:00:00+07:00 (Monday in Vietnam)
    expect(getVietnamDayType('2026-12-20T17:00:00.000Z')).toBe('weekday');
  });

  it('calculates per-seat price using Math.round(basePrice * multiplier + formatSurcharge)', () => {
    expect(
      calculateSeatPrice({
        seatType: 'normal',
        basePrice: 75000,
        formatSurcharge: 0,
        vipMultiplier: 1.25,
        coupleMultiplier: 2.1,
      }),
    ).toBe(75000);

    expect(
      calculateSeatPrice({
        seatType: 'vip',
        basePrice: 75000,
        formatSurcharge: 20000,
        vipMultiplier: 1.25,
        coupleMultiplier: 2.1,
      }),
    ).toBe(113750);

    expect(
      calculateSeatPrice({
        seatType: 'couple',
        basePrice: 75000,
        formatSurcharge: 40000,
        vipMultiplier: 1.25,
        coupleMultiplier: 2.1,
      }),
    ).toBe(197500);

    // Numeric string coercion + rounding
    expect(
      calculateSeatPrice({
        seatType: 'vip',
        basePrice: '75001',
        formatSurcharge: '0',
        vipMultiplier: '1.25',
      }),
    ).toBe(93751);
  });

  it('matches the V22 contract example (2 normal seats + 2 Combo Solo = 280.000)', () => {
    const totals = calculateBookingTotal({
      seats: [{ type: 'normal' }, { type: 'normal' }],
      combos: [{ quantity: 2, unitPrice: 65000 }],
      basePrice: 75000,
      formatSurcharge: 0,
    });

    expect(totals).toEqual({
      seatSubtotal: 150000,
      comboSubtotal: 130000,
      totalAmount: 280000,
    });
  });
});

describe('Booking schemas', () => {
  it('validates createBookingSchema for guest and customer payloads', () => {
    const guestPayload = {
      holdId: VALID_UUID_1,
      guest: {
        fullName: 'Nguyễn An',
        email: 'AN@EXAMPLE.COM',
        phone: '0901234567',
      },
      combos: [{ comboId: VALID_UUID_2, quantity: 2 }],
      expectedTotalAmount: 280000,
    };

    const parsedGuest = createBookingSchema.parse(guestPayload);
    expect(parsedGuest.guest?.email).toBe('an@example.com');
    expect(parsedGuest.combos).toHaveLength(1);

    const parsedCustomer = createBookingSchema.parse({
      holdId: VALID_UUID_1,
      expectedTotalAmount: 150000,
    });
    expect(parsedCustomer.combos).toEqual([]);
    expect(parsedCustomer.guest).toBeUndefined();
  });

  it('rejects duplicate comboIds (including mixed-case UUIDs), out-of-range quantity, non-integer expectedTotalAmount, and unknown keys', () => {
    const normalized = createBookingSchema.parse({
      holdId: VALID_UUID_1.toUpperCase(),
      combos: [{ comboId: VALID_UUID_2.toUpperCase(), quantity: 1 }],
      expectedTotalAmount: 100000,
    });
    expect(normalized.holdId).toBe(VALID_UUID_1);
    expect(normalized.combos[0].comboId).toBe(VALID_UUID_2);

    expect(
      createBookingSchema.safeParse({
        holdId: VALID_UUID_1,
        combos: [
          { comboId: VALID_UUID_2, quantity: 1 },
          { comboId: VALID_UUID_2, quantity: 2 },
        ],
        expectedTotalAmount: 100000,
      }).success,
    ).toBe(false);

    expect(
      createBookingSchema.safeParse({
        holdId: VALID_UUID_1,
        combos: [
          { comboId: VALID_UUID_2.toLowerCase(), quantity: 1 },
          { comboId: VALID_UUID_2.toUpperCase(), quantity: 2 },
        ],
        expectedTotalAmount: 100000,
      }).success,
    ).toBe(false);

    expect(
      createBookingSchema.safeParse({
        holdId: VALID_UUID_1,
        combos: [{ comboId: VALID_UUID_2, quantity: 21 }],
        expectedTotalAmount: 100000,
      }).success,
    ).toBe(false);

    expect(
      createBookingSchema.safeParse({
        holdId: VALID_UUID_1,
        expectedTotalAmount: 100000.5,
      }).success,
    ).toBe(false);

    expect(
      createBookingSchema.safeParse({
        holdId: VALID_UUID_1,
        expectedTotalAmount: 100000,
        seatIds: [VALID_UUID_2],
      }).success,
    ).toBe(false);
  });

  it('validates createBookingPaymentSessionSchema and bookingCreatedDataSchema', () => {
    expect(createBookingPaymentSessionSchema.parse({})).toEqual({});
    expect(createBookingPaymentSessionSchema.parse({ contact: 'an@example.com' })).toEqual({
      contact: 'an@example.com',
    });
    expect(createBookingPaymentSessionSchema.safeParse({ contact: 'a', extra: 1 }).success).toBe(
      false,
    );

    expect(
      bookingCreatedDataSchema.safeParse({
        bookingId: VALID_UUID_1,
        bookingCode: 'K7M4Q9XT2P',
        status: 'pending_payment',
        seatSubtotal: 150000,
        comboSubtotal: 130000,
        totalAmount: 280000,
        paymentUrl: null,
        paymentExpiresAt: null,
      }).success,
    ).toBe(true);
  });

  it('validates lookup, cancel, pagination query schemas and masks PII safely', () => {
    expect(bookingLookupRequestSchema.parse({ bookingCode: ' k7m4q9xt2p ' })).toEqual({
      bookingCode: 'K7M4Q9XT2P',
    });
    expect(bookingLookupRequestSchema.safeParse({ bookingCode: 'BAD' }).success).toBe(false);
    expect(cancelBookingRequestSchema.parse({ reason: 'Đổi lịch' })).toEqual({
      reason: 'Đổi lịch',
    });
    expect(myBookingsQuerySchema.parse({ page: '2', status: 'confirmed' })).toEqual({
      page: 2,
      pageSize: 10,
      status: 'confirmed',
    });

    expect(maskEmail('nguyenan@example.com')).toBe('ng***@example.com');
    expect(maskPhone('0901234567')).toBe('090***4567');
    expect(maskFullName('Nguyễn An')).toBe('Ng*** A*');
  });
});
