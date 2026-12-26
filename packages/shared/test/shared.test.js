import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createEnvLoader } from '../src/env.js';
import {
  calculateBookingTotal,
  formatDateTimeVN,
  formatDateVN,
  formatTimeVN,
  formatVND,
  loginSchema,
  registerSchema,
  resendVerificationSchema,
  SEAT_TYPES,
  validateRowSingleSeatRule,
  validateSeatSelection,
  verifyEmailSchema,
} from '../src/index.js';

describe('formatters (Intl + Asia/Ho_Chi_Minh)', () => {
  it('formats the Vietnam calendar day across midnight for tickets and daily charts', () => {
    expect(formatDateTimeVN('2026-12-31T17:05:00Z')).toBe('01/01/2027 00:05');
    expect(formatDateVN('2026-12-24')).toBe('24/12/2026');
  });

  it('formats VND currency cleanly', () => {
    expect(formatVND(95000)).toMatch(/95\.000\s*₫/);
    expect(formatVND(0)).toMatch(/0\s*₫/);
  });

  it('formats Vietnam date and time in Asia/Ho_Chi_Minh', () => {
    const iso = '2026-12-20T12:30:00.000Z'; // 19:30 UTC+7
    expect(formatDateVN(iso)).toBe('20/12/2026');
    expect(formatTimeVN(iso)).toBe('19:30');
  });
});

describe('validateRowSingleSeatRule (quy tắc ghế lẻ >= 8 cases)', () => {
  const makeRow = (statuses) =>
    statuses.map((status, idx) => ({
      id: `A${idx + 1}`,
      row: 'A',
      col: idx + 1,
      status,
    }));

  it('1. allows empty selection', () => {
    const row = makeRow(['available', 'available', 'available']);
    expect(validateRowSingleSeatRule(row, [])).toEqual({ valid: true });
  });

  it('2. allows adjacent seats from the edge', () => {
    const row = makeRow(['available', 'available', 'available', 'available']);
    expect(validateRowSingleSeatRule(row, ['A1', 'A2'])).toEqual({ valid: true });
  });

  it('3. rejects leaving 1 orphan seat at the left edge', () => {
    const row = makeRow(['available', 'available', 'available', 'available']);
    const result = validateRowSingleSeatRule(row, ['A2']);
    expect(result.valid).toBe(false);
    expect(result.orphanCol).toBe(1);
  });

  it('4. rejects leaving 1 orphan seat at the right edge', () => {
    const row = makeRow(['available', 'available', 'available', 'available']);
    const result = validateRowSingleSeatRule(row, ['A3']);
    expect(result.valid).toBe(false);
    expect(result.orphanCol).toBe(4);
  });

  it('5. rejects leaving 1 orphan seat between two selected seats', () => {
    const row = makeRow(['available', 'available', 'available', 'available']);
    const result = validateRowSingleSeatRule(row, ['A1', 'A3']);
    expect(result.valid).toBe(false);
    expect(result.orphanCol).toBe(2);
  });

  it('6. rejects leaving 1 orphan seat next to an already booked seat', () => {
    const row = makeRow(['booked', 'available', 'available', 'available']);
    const result = validateRowSingleSeatRule(row, ['A3']);
    expect(result.valid).toBe(false);
    expect(result.orphanCol).toBe(2);
  });

  it('7. allows filling the gap next to booked seat without leaving orphan', () => {
    const row = makeRow(['booked', 'available', 'available', 'available', 'available']);
    expect(validateRowSingleSeatRule(row, ['A2', 'A3'])).toEqual({ valid: true });
  });

  it('8. allows selecting the last remaining single seat in a row', () => {
    const row = makeRow(['booked', 'available', 'booked']);
    expect(validateRowSingleSeatRule(row, ['A2'])).toEqual({ valid: true });
  });

  it('9. rejects exceeding max seats per booking', () => {
    const seats = makeRow(Array(10).fill('available'));
    const result = validateSeatSelection(
      seats,
      Array.from({ length: 9 }, (_, i) => `A${i + 1}`),
    );
    expect(result.valid).toBe(false);
  });

  describe('row with an aisle at column 4', () => {
    const seats = makeRow(Array(6).fill('available')).filter((seat) => seat.col !== 4);

    it('rejects leaving A3 alone before the aisle', () => {
      expect(validateSeatSelection(seats, ['A1', 'A2'])).toMatchObject({
        valid: false,
        row: 'A',
        orphanCol: 3,
      });
    });

    it('allows selecting the entire block before the aisle', () => {
      expect(validateSeatSelection(seats, ['A1', 'A2', 'A3'])).toEqual({ valid: true });
    });

    it('reports A6 when selecting A3 and A5 on opposite sides of the aisle', () => {
      expect(validateSeatSelection(seats, ['A3', 'A5'])).toMatchObject({
        valid: false,
        row: 'A',
        orphanCol: 6,
      });
    });
  });
});

describe('calculateBookingTotal', () => {
  it('computes normal, VIP, couple seats and combos accurately', () => {
    const total = calculateBookingTotal({
      basePrice: 80000,
      formatSurcharge: 20000,
      seats: [{ type: SEAT_TYPES.NORMAL }, { type: SEAT_TYPES.VIP }, { type: SEAT_TYPES.COUPLE }],
      combos: [{ unitPrice: 65000, quantity: 2 }],
    });
    expect(total.seatSubtotal).toBe(100000 + 120000 + 188000);
    expect(total.comboSubtotal).toBe(130000);
    expect(total.totalAmount).toBe(538000);
  });
});

describe('Zod schemas', () => {
  it('validates registerSchema and rejects weak passwords', () => {
    expect(
      registerSchema.safeParse({
        fullName: 'Nguyễn Trâm Anh',
        email: 'tramanh@example.com',
        phone: '0901234567',
        password: 'Password1',
      }).success,
    ).toBe(true);

    expect(
      registerSchema.safeParse({
        fullName: 'A',
        email: 'bad-email',
        phone: '123',
        password: 'weak',
      }).success,
    ).toBe(false);
  });

  it('validates loginSchema', () => {
    expect(loginSchema.safeParse({ email: 'TEST@MAIL.COM', password: '123' }).data.email).toBe(
      'test@mail.com',
    );
  });

  it('validates verifyEmailSchema and resendVerificationSchema', () => {
    expect(verifyEmailSchema.safeParse({ token: 'a'.repeat(32) }).success).toBe(true);
    expect(verifyEmailSchema.safeParse({ token: 'short' }).success).toBe(false);
    expect(
      resendVerificationSchema.safeParse({ email: 'USER@EXAMPLE.COM' }).data.email,
    ).toBe('user@example.com');
  });
});

describe('createEnvLoader (production secret enforcement)', () => {
  const loadTestEnv = createEnvLoader({
    serviceName: '@cinema/test',
    schema: z.object({
      NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
      SECRET_KEY: z.string().min(16),
      DATABASE_URL: z.string().min(1),
    }),
    devDefaults: {
      SECRET_KEY: 'dev_only_secret_key_for_local',
      DATABASE_URL: 'postgresql://dev:dev@localhost:5432/dev_db',
    },
  });

  it('uses dev defaults when NODE_ENV is development or test', () => {
    expect(loadTestEnv({ NODE_ENV: 'development' })).toEqual({
      NODE_ENV: 'development',
      SECRET_KEY: 'dev_only_secret_key_for_local',
      DATABASE_URL: 'postgresql://dev:dev@localhost:5432/dev_db',
    });
    expect(loadTestEnv({ NODE_ENV: 'test', SECRET_KEY: '' }).SECRET_KEY).toBe(
      'dev_only_secret_key_for_local',
    );
  });

  it('throws in production when required secrets are missing or reuse dev defaults', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(() => loadTestEnv({ NODE_ENV: 'production' })).toThrow(
        /Environment validation failed/,
      );
      expect(() =>
        loadTestEnv({
          NODE_ENV: 'production',
          SECRET_KEY: 'dev_only_secret_key_for_local',
          DATABASE_URL: 'postgresql://prod:strong@db:5432/prod_db',
        }),
      ).toThrow(/Insecure production environment/);
    } finally {
      errSpy.mockRestore();
    }
  });

  it('accepts valid non-default secrets in production', () => {
    const parsed = loadTestEnv({
      NODE_ENV: 'production',
      SECRET_KEY: 'prod_secret_key_very_strong_12345',
      DATABASE_URL: 'postgresql://prod:strong@db:5432/prod_db',
    });
    expect(parsed.NODE_ENV).toBe('production');
    expect(parsed.SECRET_KEY).toBe('prod_secret_key_very_strong_12345');
  });
});
