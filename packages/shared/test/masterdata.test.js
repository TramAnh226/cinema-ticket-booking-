import { describe, expect, it } from 'vitest';
import {
  cinemaListQuerySchema,
  cinemaResponseSchema,
  createCinemaSchema,
  createScreenSchema,
  screenListQuerySchema,
  screenResponseSchema,
  updateCinemaSchema,
  updateScreenSchema,
} from '../src/index.js';

const validCinema = {
  name: 'CineVN Quận 1',
  slug: 'cinevn-quan-1',
  address: '123 Lê Lợi',
  city: 'Ho Chi Minh City',
};

const validScreen = {
  cinemaId: '00000000-0000-4000-8000-000000000001',
  name: 'Screen 1',
};

describe('MasterData write schemas', () => {
  it('accepts valid cinema and screen payloads and preserves optional fields', () => {
    expect(createCinemaSchema.parse(validCinema)).toMatchObject(validCinema);
    expect(createScreenSchema.parse(validScreen)).toMatchObject(validScreen);
    expect(updateCinemaSchema.parse({ phone: null })).toEqual({ phone: null });
    expect(updateScreenSchema.parse({ isActive: false })).toEqual({ isActive: false });
  });

  it('rejects unknown fields in create and update schemas', () => {
    expect(createCinemaSchema.safeParse({ ...validCinema, extra: 1 }).success).toBe(false);
    expect(createScreenSchema.safeParse({ ...validScreen, extra: 1 }).success).toBe(false);
    expect(updateScreenSchema.safeParse({ cinemaId: validScreen.cinemaId }).success).toBe(false);
  });

  it('rejects invalid slugs and empty names', () => {
    expect(createCinemaSchema.safeParse({ ...validCinema, slug: 'BAD SLUG' }).success).toBe(false);
    expect(createCinemaSchema.safeParse({ ...validCinema, name: '   ' }).success).toBe(false);
    expect(createScreenSchema.safeParse({ ...validScreen, name: '' }).success).toBe(false);
  });

  it('rejects empty update payloads', () => {
    expect(updateCinemaSchema.safeParse({}).success).toBe(false);
    expect(updateScreenSchema.safeParse({}).success).toBe(false);
  });

  it('rejects non-uuid cinemaId in createScreenSchema', () => {
    expect(
      createScreenSchema.safeParse({ ...validScreen, cinemaId: 'not-a-uuid' }).success,
    ).toBe(false);
  });
});

describe('MasterData read & response schemas', () => {
  it('applies default pagination and isActive=true on list queries', () => {
    expect(cinemaListQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20, isActive: true });
    expect(screenListQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20, isActive: true });
  });

  it('rejects pageSize > 100 and non-boolean isActive', () => {
    expect(cinemaListQuerySchema.safeParse({ pageSize: '101' }).success).toBe(false);
    expect(screenListQuerySchema.safeParse({ pageSize: '101' }).success).toBe(false);
    expect(cinemaListQuerySchema.safeParse({ isActive: 'not-bool' }).success).toBe(false);
    expect(screenListQuerySchema.safeParse({ isActive: '123' }).success).toBe(false);
  });

  it('rejects non-uuid cinemaId in screenListQuerySchema and validates response DTOs', () => {
    expect(screenListQuerySchema.safeParse({ cinemaId: 'bad-id' }).success).toBe(false);
    expect(
      cinemaResponseSchema.safeParse({
        id: '00000000-0000-4000-8000-000000000001',
        ...validCinema,
        phone: null,
        isActive: true,
      }).success,
    ).toBe(true);
    expect(
      screenResponseSchema.safeParse({
        id: '00000000-0000-4000-8000-000000000002',
        ...validScreen,
        isActive: true,
      }).success,
    ).toBe(true);
  });
});
