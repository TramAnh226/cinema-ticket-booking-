import { describe, expect, it } from 'vitest';
import {
  adminBookingDetailSchema,
  adminBookingListItemSchema,
  adminBookingsQuerySchema,
  adminCancelBookingRequestSchema,
} from '../src/index.js';

const UUID_1 = '11111111-1111-4111-8111-1111111111aa';
const UUID_2 = '22222222-2222-4222-8222-2222222222bb';
const UUID_3 = '33333333-3333-4333-8333-3333333333cc';
const UUID_4 = '44444444-4444-4444-8444-4444444444dd';
const UUID_5 = '55555555-5555-4555-8555-5555555555ee';

const validListItem = {
  bookingId: UUID_1,
  bookingCode: 'CINE2026AB',
  status: 'confirmed',
  paymentSessionStatus: 'succeeded',
  totalAmount: 150000,
  createdAt: '2026-12-26T10:00:00.000Z',
  expiresAt: '2026-12-26T10:15:00.000Z',
  cancelledAt: null,
  checkedInAt: null,
  canAdminCancel: true,
  seatCount: 2,
  seatLabels: ['A1', 'A2'],
  customer: {
    fullName: 'Nguyễn Văn A',
    email: 'a@example.com',
    phone: '0901234567',
  },
  showtime: {
    id: UUID_2,
    movieId: UUID_3,
    movieTitle: 'Đào, Phở và Piano',
    cinemaId: UUID_4,
    cinemaName: 'CineVN Quận 1',
    screenId: UUID_5,
    screenName: 'Phòng 1',
    startsAt: '2026-12-28T12:00:00.000Z',
    format: '2D',
  },
};

describe('Admin Bookings Zod schemas', () => {
  it('applies default pagination and normalizes UUIDs and q in adminBookingsQuerySchema', () => {
    const parsed = adminBookingsQuerySchema.parse({
      cinemaId: UUID_4.toUpperCase(),
      showtimeId: UUID_2.toUpperCase(),
      q: '  CINE2026AB  ',
      from: '2026-12-01',
      to: '2026-12-26',
      status: 'confirmed',
    });

    expect(parsed).toEqual({
      page: 1,
      pageSize: 10,
      cinemaId: UUID_4,
      showtimeId: UUID_2,
      q: 'CINE2026AB',
      from: '2026-12-01',
      to: '2026-12-26',
      status: 'confirmed',
    });
  });

  it('rejects reversed from/to dates, invalid calendar dates, and oversized pageSize', () => {
    expect(
      adminBookingsQuerySchema.safeParse({ from: '2026-12-27', to: '2026-12-26' }).success,
    ).toBe(false);
    expect(adminBookingsQuerySchema.safeParse({ from: '2026-02-30' }).success).toBe(false);
    expect(adminBookingsQuerySchema.safeParse({ pageSize: 101 }).success).toBe(false);
    expect(adminBookingsQuerySchema.safeParse({ q: 'a'.repeat(101) }).success).toBe(false);
    expect(adminBookingsQuerySchema.safeParse({ extraField: '1' }).success).toBe(false);
  });

  it('validates adminCancelBookingRequestSchema reason bounds (3-255 chars trimmed)', () => {
    expect(adminCancelBookingRequestSchema.parse({ reason: '  Suất chiếu bị sự cố kỹ thuật  ' })).toEqual({
      reason: 'Suất chiếu bị sự cố kỹ thuật',
    });
    expect(adminCancelBookingRequestSchema.safeParse({ reason: '  ab  ' }).success).toBe(false);
    expect(adminCancelBookingRequestSchema.safeParse({ reason: 'x'.repeat(256) }).success).toBe(
      false,
    );
    expect(adminCancelBookingRequestSchema.safeParse({}).success).toBe(false);
  });

  it('rejects paymentUrl and qrPayload in strict admin booking list/detail DTO schemas', () => {
    expect(adminBookingListItemSchema.parse(validListItem)).toEqual(validListItem);
    expect(
      adminBookingListItemSchema.safeParse({ ...validListItem, paymentUrl: 'https://pay.test/1' })
        .success,
    ).toBe(false);
    expect(
      adminBookingListItemSchema.safeParse({ ...validListItem, qrPayload: 'CINE2026AB' }).success,
    ).toBe(false);

    const validDetail = {
      ...validListItem,
      seatSubtotal: 150000,
      comboSubtotal: 0,
      adminCancelReason: null,
      seats: [
        { id: UUID_1, rowLabel: 'A', colNumber: 1, seatType: 'normal', seatPrice: 75000 },
        { id: UUID_2, rowLabel: 'A', colNumber: 2, seatType: 'normal', seatPrice: 75000 },
      ],
      combos: [],
    };
    expect(adminBookingDetailSchema.parse(validDetail)).toEqual(validDetail);
    expect(
      adminBookingDetailSchema.safeParse({ ...validDetail, qrPayload: 'CINE2026AB' }).success,
    ).toBe(false);
  });
});
