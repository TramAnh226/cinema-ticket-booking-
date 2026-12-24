import { describe, expect, it } from 'vitest';
import { staffCheckInRequestSchema, staffShowtimeParamsSchema } from '../src/schemas/booking.js';

describe('Staff check-in schemas unit', () => {
  it.each([8, 16])('accepts a booking code of length %i', (length) => expect(staffCheckInRequestSchema.parse({ bookingCode: 'A'.repeat(length) }).bookingCode).toHaveLength(length));
  it('trims and uppercases a scanned booking code', () => expect(staffCheckInRequestSchema.parse({ bookingCode: ' book1234 ' })).toEqual({ bookingCode: 'BOOK1234' }));
  it.each(['A'.repeat(7), 'A'.repeat(17), 'BOOK 1234', 'BOOK-1234', 'VÉ123456', ''])('rejects invalid code %s', (bookingCode) => expect(staffCheckInRequestSchema.safeParse({ bookingCode }).success).toBe(false));
  it('requires bookingCode', () => expect(staffCheckInRequestSchema.safeParse({}).success).toBe(false));
  it('rejects unknown request fields', () => expect(staffCheckInRequestSchema.safeParse({ bookingCode: 'BOOK1234', cinemaId: 'extra' }).success).toBe(false));
  it('normalizes the showtime UUID', () => expect(staffShowtimeParamsSchema.parse({ showtimeId: '550E8400-E29B-41D4-A716-446655440000' }).showtimeId).toBe('550e8400-e29b-41d4-a716-446655440000'));
  it.each([{}, { showtimeId: 'invalid' }, { showtimeId: '550e8400-e29b-41d4-a716-446655440000', extra: true }])('rejects invalid showtime params %j', (input) => expect(staffShowtimeParamsSchema.safeParse(input).success).toBe(false));
});
