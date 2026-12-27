import { describe, expect, it } from 'vitest';
import {
  BOOKING_STATUSES,
  bookingComboInputSchema,
  bookingCreatedDataSchema,
  bookingDetailDataSchema,
  bookingGuestSchema,
  bookingHistoryItemSchema,
  bookingIdParamsSchema,
  bookingLookupRequestSchema,
  bookingPaymentSessionDataSchema,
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

const VALID_UUID_1 = 'a1b2c3d4-e5f6-4111-8a1b-1111111111ab';
const VALID_UUID_2 = 'b2c3d4e5-f6a7-4222-9b2c-2222222222cd';
const VALID_UUID_3 = '33333333-3333-4333-8333-333333333333';
const VALID_UUID_4 = '44444444-4444-4444-8444-444444444444';
const VALID_UUID_5 = '55555555-5555-4555-8555-555555555555';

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
    // Accepts Date instance directly
    expect(getVietnamDayType(new Date('2026-12-19T05:00:00.000Z'))).toBe('weekend');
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

    // Unknown seat type falls back to multiplier 1
    expect(calculateSeatPrice({ seatType: 'unknown', basePrice: 80000, formatSurcharge: 5000 })).toBe(
      85000,
    );
  });

  it('matches the V22 contract example (2 normal seats + 2 Combo Solo = 280.000) and handles edge inputs', () => {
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

    expect(
      calculateBookingTotal({
        seats: [],
        combos: [{ quantity: -2, unitPrice: 50000 }],
        basePrice: 75000,
      }),
    ).toEqual({
      seatSubtotal: 0,
      comboSubtotal: 0,
      totalAmount: 0,
    });
  });
});

describe('Booking request schemas', () => {
  it('validates bookingIdParamsSchema and normalizes uppercase UUIDs', () => {
    expect(bookingIdParamsSchema.parse({ id: VALID_UUID_1.toUpperCase() })).toEqual({
      id: VALID_UUID_1,
    });

    for (const invalid of [{}, { id: 'not-a-uuid' }, { id: VALID_UUID_1, extra: 'x' }]) {
      expect(bookingIdParamsSchema.safeParse(invalid).success).toBe(false);
    }
  });

  it('validates bookingGuestSchema with VN phones, trims fields, and rejects invalid inputs', () => {
    expect(
      bookingGuestSchema.parse({
        fullName: '  Nguyễn Văn An  ',
        email: '  AN@EXAMPLE.COM  ',
        phone: '  0901234567  ',
      }),
    ).toEqual({
      fullName: 'Nguyễn Văn An',
      email: 'an@example.com',
      phone: '0901234567',
    });

    expect(
      bookingGuestSchema.parse({
        fullName: 'Trần Bình',
        email: 'binh@example.com',
        phone: '+84901234567',
      }).phone,
    ).toBe('+84901234567');

    for (const invalid of [
      { fullName: 'A', email: 'an@example.com', phone: '0901234567' },
      { fullName: 'A'.repeat(101), email: 'an@example.com', phone: '0901234567' },
      { fullName: 'Nguyễn An', email: 'invalid-email', phone: '0901234567' },
      { fullName: 'Nguyễn An', email: 'an@example.com', phone: '84901234567' },
      { fullName: 'Nguyễn An', email: 'an@example.com', phone: '09012345' },
      { fullName: 'Nguyễn An', email: 'an@example.com', phone: '090123456789' },
      { fullName: 'Nguyễn An', email: 'an@example.com', phone: '0901234567', extra: true },
    ]) {
      expect(bookingGuestSchema.safeParse(invalid).success).toBe(false);
    }
  });

  it('validates bookingComboInputSchema quantity bounds and strict keys', () => {
    expect(bookingComboInputSchema.parse({ comboId: VALID_UUID_2.toUpperCase(), quantity: 1 })).toEqual({
      comboId: VALID_UUID_2,
      quantity: 1,
    });
    expect(bookingComboInputSchema.parse({ comboId: VALID_UUID_2, quantity: 20 }).quantity).toBe(20);

    for (const invalid of [
      { comboId: 'bad-id', quantity: 1 },
      { comboId: VALID_UUID_2, quantity: 0 },
      { comboId: VALID_UUID_2, quantity: 21 },
      { comboId: VALID_UUID_2, quantity: 1.5 },
      { comboId: VALID_UUID_2, quantity: 1, price: 50000 },
    ]) {
      expect(bookingComboInputSchema.safeParse(invalid).success).toBe(false);
    }
  });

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
      expectedTotalAmount: 0,
    });
    expect(parsedCustomer.combos).toEqual([]);
    expect(parsedCustomer.guest).toBeUndefined();
    expect(parsedCustomer.expectedTotalAmount).toBe(0);
  });

  it('rejects duplicate comboIds, >50 combos, invalid expectedTotalAmount, and unknown keys in createBookingSchema', () => {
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

    const fiftyOneCombos = Array.from({ length: 51 }, (_, index) => ({
      comboId: `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
      quantity: 1,
    }));
    expect(
      createBookingSchema.safeParse({
        holdId: VALID_UUID_1,
        combos: fiftyOneCombos,
        expectedTotalAmount: 100000,
      }).success,
    ).toBe(false);

    for (const invalid of [
      { holdId: VALID_UUID_1, expectedTotalAmount: -1 },
      { holdId: VALID_UUID_1, expectedTotalAmount: 100000.5 },
      { holdId: VALID_UUID_1, expectedTotalAmount: 100000, seatIds: [VALID_UUID_2] },
    ]) {
      expect(createBookingSchema.safeParse(invalid).success).toBe(false);
    }
  });

  it('validates createBookingPaymentSessionSchema contact bounds and strict mode', () => {
    expect(createBookingPaymentSessionSchema.parse({})).toEqual({});
    expect(createBookingPaymentSessionSchema.parse({ contact: '  an@example.com  ' })).toEqual({
      contact: 'an@example.com',
    });

    for (const invalid of [
      { contact: 'abc' },
      { contact: 'a'.repeat(256) },
      { contact: 'an@example.com', extra: 1 },
    ]) {
      expect(createBookingPaymentSessionSchema.safeParse(invalid).success).toBe(false);
    }
  });

  it('validates bookingLookupRequestSchema code normalization, boundaries, and optional contact', () => {
    expect(bookingLookupRequestSchema.parse({ bookingCode: ' k7m4q9xt2p ' })).toEqual({
      bookingCode: 'K7M4Q9XT2P',
    });
    expect(
      bookingLookupRequestSchema.parse({
        bookingCode: 'abcd1234',
        contact: ' 0901234567 ',
      }),
    ).toEqual({
      bookingCode: 'ABCD1234',
      contact: '0901234567',
    });
    expect(
      bookingLookupRequestSchema.parse({ bookingCode: 'A'.repeat(16) }).bookingCode,
    ).toHaveLength(16);

    for (const invalid of [
      {},
      { bookingCode: 'SHORT77' },
      { bookingCode: 'A'.repeat(17) },
      { bookingCode: 'K7M4-Q9XT' },
      { bookingCode: 'VÉ123456' },
      { bookingCode: 'K7M4Q9XT2P', contact: '123' },
      { bookingCode: 'K7M4Q9XT2P', extra: true },
    ]) {
      expect(bookingLookupRequestSchema.safeParse(invalid).success).toBe(false);
    }
  });

  it('validates cancelBookingRequestSchema optional contact and reason', () => {
    expect(cancelBookingRequestSchema.parse({})).toEqual({});
    expect(
      cancelBookingRequestSchema.parse({
        contact: '  an@example.com  ',
        reason: '  Đổi lịch  ',
      }),
    ).toEqual({
      contact: 'an@example.com',
      reason: 'Đổi lịch',
    });

    for (const invalid of [
      { contact: '123' },
      { contact: 'a'.repeat(256) },
      { reason: 'r'.repeat(256) },
      { reason: 'Đổi lịch', force: true },
    ]) {
      expect(cancelBookingRequestSchema.safeParse(invalid).success).toBe(false);
    }
  });

  it('validates myBookingsQuerySchema defaults, coercion, statuses, and limits', () => {
    expect(myBookingsQuerySchema.parse({})).toEqual({ page: 1, pageSize: 10 });
    expect(myBookingsQuerySchema.parse({ page: '2', pageSize: '100', status: 'confirmed' })).toEqual({
      page: 2,
      pageSize: 100,
      status: 'confirmed',
    });

    for (const status of Object.values(BOOKING_STATUSES)) {
      expect(myBookingsQuerySchema.safeParse({ status }).success).toBe(true);
    }

    for (const invalid of [
      { page: '0' },
      { page: '1.5' },
      { pageSize: '0' },
      { pageSize: '101' },
      { status: 'refunded' },
      { page: '1', sort: 'newest' },
    ]) {
      expect(myBookingsQuerySchema.safeParse(invalid).success).toBe(false);
    }
  });
});

describe('Booking response schemas & PII masking', () => {
  it('validates bookingCreatedDataSchema and bookingPaymentSessionDataSchema', () => {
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

    expect(
      bookingPaymentSessionDataSchema.safeParse({
        bookingId: VALID_UUID_1,
        paymentUrl: 'http://localhost:4001/pay/sess-123',
        paymentExpiresAt: '2026-12-20T10:10:00.000Z',
      }).success,
    ).toBe(true);

    expect(
      bookingPaymentSessionDataSchema.safeParse({
        bookingId: VALID_UUID_1,
        paymentUrl: 'not-a-url',
        paymentExpiresAt: '2026-12-20T10:10:00.000Z',
      }).success,
    ).toBe(false);

    expect(
      bookingCreatedDataSchema.safeParse({
        bookingId: VALID_UUID_1,
        bookingCode: 'K7M4Q9XT2P',
        status: 'pending_payment',
        seatSubtotal: -100,
        comboSubtotal: 0,
        totalAmount: 0,
        paymentUrl: null,
        paymentExpiresAt: null,
      }).success,
    ).toBe(false);
  });

  it('validates bookingDetailDataSchema and bookingHistoryItemSchema contracts', () => {
    const validDetail = {
      bookingId: VALID_UUID_1,
      bookingCode: 'K7M4Q9XT2P',
      status: 'confirmed',
      seatSubtotal: 150000,
      comboSubtotal: 65000,
      totalAmount: 215000,
      paymentUrl: null,
      paymentExpiresAt: null,
      expiresAt: null,
      cancelledAt: null,
      checkedInAt: null,
      createdAt: '2026-12-20T08:00:00.000Z',
      canCancel: true,
      cancelPolicyReason: null,
      qrPayload: 'K7M4Q9XT2P',
      showtime: {
        id: VALID_UUID_2,
        movieId: VALID_UUID_3,
        movieTitle: 'Đào, Phở và Piano',
        posterUrl: 'https://example.com/poster.jpg',
        cinemaId: VALID_UUID_4,
        cinemaName: 'Cinema Quận 1',
        cinemaAddress: '123 Lê Lợi, Q1',
        screenId: VALID_UUID_5,
        screenName: 'Phòng 1',
        startsAt: '2026-12-25T13:00:00.000Z',
        endsAt: '2026-12-25T15:00:00.000Z',
        format: '2D',
      },
      customer: {
        fullName: 'Ng*** A*',
        email: 'ng***@example.com',
        phone: '090***4567',
      },
      seats: [
        {
          id: VALID_UUID_1,
          rowLabel: 'A',
          colNumber: 1,
          seatType: 'normal',
          seatPrice: 75000,
        },
        {
          id: VALID_UUID_2,
          rowLabel: 'A',
          colNumber: 2,
          seatType: 'normal',
          seatPrice: 75000,
        },
      ],
      combos: [
        {
          comboId: VALID_UUID_2,
          name: 'Combo Solo',
          quantity: 1,
          unitPrice: 65000,
        },
      ],
    };

    expect(bookingDetailDataSchema.safeParse(validDetail).success).toBe(true);
    expect(bookingDetailDataSchema.safeParse({ ...validDetail, extra: true }).success).toBe(false);
    expect(
      bookingDetailDataSchema.safeParse({
        ...validDetail,
        seats: [{ ...validDetail.seats[0], colNumber: 0 }],
      }).success,
    ).toBe(false);

    const validHistoryItem = {
      bookingId: VALID_UUID_1,
      bookingCode: 'K7M4Q9XT2P',
      status: 'confirmed',
      totalAmount: 215000,
      createdAt: '2026-12-20T08:00:00.000Z',
      expiresAt: null,
      canCancel: true,
      seatCount: 2,
      seatLabels: ['A1', 'A2'],
      showtime: {
        id: VALID_UUID_2,
        movieTitle: 'Đào, Phở và Piano',
        posterUrl: null,
        cinemaName: 'Cinema Quận 1',
        screenName: 'Phòng 1',
        startsAt: '2026-12-25T13:00:00.000Z',
        format: 'IMAX',
      },
    };

    expect(bookingHistoryItemSchema.safeParse(validHistoryItem).success).toBe(true);
    expect(
      bookingHistoryItemSchema.safeParse({
        ...validHistoryItem,
        showtime: { ...validHistoryItem.showtime, format: '4DX' },
      }).success,
    ).toBe(false);
  });

  it('masks email, phone, and fullName safely across standard and edge inputs', () => {
    expect(maskEmail('nguyenan@example.com')).toBe('ng***@example.com');
    expect(maskEmail('a@example.com')).toBe('a***@example.com');
    expect(maskEmail('invalid-email')).toBe('');
    expect(maskEmail('')).toBe('');

    expect(maskPhone('0901234567')).toBe('090***4567');
    expect(maskPhone('123456')).toBe('12***56');
    expect(maskPhone('1234')).toBe('****');
    expect(maskPhone('')).toBe('');

    expect(maskFullName('Nguyễn An')).toBe('Ng*** A*');
    expect(maskFullName('Trần Thị Bình')).toBe('Tr*** Th*** B***');
    expect(maskFullName('An')).toBe('An***');
    expect(maskFullName('A')).toBe('*');
    expect(maskFullName('')).toBe('');
  });
});
