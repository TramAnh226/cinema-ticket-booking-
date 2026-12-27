import { describe, expect, it } from 'vitest';
import { createSeatsSchema, seatResponseSchema, updateSeatSchema } from '../src/index.js';

const validSeatPayload = {
  rows: [
    { rowLabel: 'A', seatCount: 8, seatType: 'normal' },
    { rowLabel: 'B', seatCount: 6, seatType: 'vip' },
    { rowLabel: 'C', seatCount: 4, seatType: 'couple' },
  ],
};

describe('Seats write schemas', () => {
  it('accepts valid batch seat creation and update payloads', () => {
    expect(createSeatsSchema.parse(validSeatPayload)).toEqual(validSeatPayload);
    expect(updateSeatSchema.parse({ seatType: 'vip' })).toEqual({ seatType: 'vip' });
    expect(updateSeatSchema.parse({ isActive: false })).toEqual({ isActive: false });
  });

  it('rejects unknown fields in createSeatsSchema and updateSeatSchema', () => {
    expect(createSeatsSchema.safeParse({ ...validSeatPayload, extra: true }).success).toBe(false);
    expect(
      createSeatsSchema.safeParse({
        rows: [{ rowLabel: 'A', seatCount: 5, seatType: 'normal', extra: 1 }],
      }).success,
    ).toBe(false);
    expect(updateSeatSchema.safeParse({ rowLabel: 'A' }).success).toBe(false);
    expect(
      updateSeatSchema.safeParse({ screenId: '00000000-0000-4000-8000-000000000001' }).success,
    ).toBe(false);
  });

  it('rejects empty rows or more than 26 rows in createSeatsSchema', () => {
    expect(createSeatsSchema.safeParse({ rows: [] }).success).toBe(false);
    const twentySevenRows = Array.from({ length: 27 }, (_, idx) => ({
      rowLabel: `${String.fromCharCode(65 + Math.floor(idx / 26))}${String.fromCharCode(65 + (idx % 26))}`,
      seatCount: 5,
      seatType: 'normal',
    }));
    expect(createSeatsSchema.safeParse({ rows: twentySevenRows }).success).toBe(false);
  });

  it('rejects invalid or duplicate rowLabel values', () => {
    for (const badLabel of ['a', '', 'ABCD', 'A1']) {
      expect(
        createSeatsSchema.safeParse({
          rows: [{ rowLabel: badLabel, seatCount: 5, seatType: 'normal' }],
        }).success,
      ).toBe(false);
    }
    expect(
      createSeatsSchema.safeParse({
        rows: [
          { rowLabel: 'A', seatCount: 5, seatType: 'normal' },
          { rowLabel: 'A', seatCount: 4, seatType: 'vip' },
        ],
      }).success,
    ).toBe(false);
  });

  it('rejects invalid seatCount and seatType values', () => {
    for (const [seatCount, message] of [
      [0, 'Số ghế mỗi hàng tối thiểu 1'],
      [31, 'Số ghế mỗi hàng tối đa 30'],
      [NaN, 'Vui lòng nhập số ghế hợp lệ'],
      [2.5, 'Số ghế phải là số nguyên'],
    ]) {
      const result = createSeatsSchema.safeParse({
        rows: [{ rowLabel: 'A', seatCount, seatType: 'normal' }],
      });
      expect(result.error.issues[0]).toMatchObject({ path: ['rows', 0, 'seatCount'], message });
    }
    expect(
      createSeatsSchema.safeParse({
        rows: [{ rowLabel: 'A', seatCount: 5, seatType: 'recliner' }],
      }).success,
    ).toBe(false);
    expect(updateSeatSchema.safeParse({ seatType: 'recliner' }).success).toBe(false);
  });

  it('rejects empty updateSeatSchema payloads', () => {
    expect(updateSeatSchema.safeParse({}).success).toBe(false);
  });
});

describe('Seats response schema', () => {
  it('accepts valid seat DTO and rejects missing screenId', () => {
    const validDto = {
      id: '00000000-0000-4000-8000-000000000010',
      screenId: '00000000-0000-4000-8000-000000000002',
      rowLabel: 'A',
      colNumber: 1,
      seatType: 'normal',
      isActive: true,
    };
    expect(seatResponseSchema.safeParse(validDto).success).toBe(true);
    const { screenId: _omitted, ...missingScreen } = validDto;
    expect(seatResponseSchema.safeParse(missingScreen).success).toBe(false);
  });
});

describe('Seats write schema limits', () => {
  it('accepts 26 rows, 30 seats per row and a three-letter row label', () => {
    const rows = Array.from({ length: 26 }, (_, idx) => ({
      rowLabel: `AA${String.fromCharCode(65 + idx)}`,
      seatCount: 30,
      seatType: 'normal',
    }));
    expect(createSeatsSchema.safeParse({ rows }).success).toBe(true);
  });
});
