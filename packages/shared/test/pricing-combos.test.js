import { describe, expect, it } from 'vitest';
import {
  comboListQuerySchema,
  comboResponseSchema,
  createComboSchema,
  createPricingRuleSchema,
  pricingRuleResponseSchema,
  updateComboSchema,
  updatePricingRuleSchema,
} from '../src/index.js';

const validPricingRule = {
  format: '2D',
  dayType: 'weekday',
  basePrice: 75000,
};

const validCombo = {
  name: 'Combo Solo',
  slug: 'combo-solo',
  price: 65000,
};

describe('Vietnamese form messages', () => {
  it.each([
    ['basePrice', NaN, 'Vui lòng nhập số tiền hợp lệ'],
    ['formatSurcharge', NaN, 'Vui lòng nhập số tiền hợp lệ'],
    ['vipMultiplier', NaN, 'Vui lòng nhập hệ số hợp lệ'],
    ['coupleMultiplier', NaN, 'Vui lòng nhập hệ số hợp lệ'],
    ['format', undefined, 'Vui lòng chọn định dạng phim'],
    ['dayType', '', 'Vui lòng chọn loại ngày'],
  ])('reports invalid %s beside its field', (key, value, message) => {
    const result = createPricingRuleSchema.safeParse({ ...validPricingRule, [key]: value });
    expect(result.error.issues[0]).toMatchObject({ path: [key], message });
  });

  it('localizes an oversized combo slug', () => {
    const result = createComboSchema.safeParse({ ...validCombo, slug: 'a'.repeat(141) });
    expect(result.error.issues[0].message).toBe('Slug tối đa 140 ký tự');
  });

  it.each([createComboSchema, updateComboSchema])('localizes empty combo prices', (schema) => {
    const result = schema.safeParse({ ...validCombo, price: NaN });
    expect(result.error.issues[0]).toMatchObject({
      path: ['price'], message: 'Vui lòng nhập số tiền hợp lệ',
    });
  });
});

describe('Pricing rule schemas', () => {
  it('accepts valid createPricingRuleSchema payload and applies defaults', () => {
    expect(createPricingRuleSchema.parse(validPricingRule)).toEqual({
      format: '2D',
      dayType: 'weekday',
      basePrice: 75000,
      formatSurcharge: 0,
      vipMultiplier: 1.25,
      coupleMultiplier: 2.1,
    });
  });

  it('rejects invalid createPricingRuleSchema inputs', () => {
    const invalidCases = [
      { ...validPricingRule, format: '4DX' },
      { ...validPricingRule, dayType: 'holiday' },
      { format: '2D', dayType: 'weekday' },
      { ...validPricingRule, basePrice: -1 },
      { ...validPricingRule, basePrice: 10000001 },
      { ...validPricingRule, basePrice: 75000.5 },
      { ...validPricingRule, formatSurcharge: 0.5 },
      { ...validPricingRule, basePrice: 75000.123 },
      { ...validPricingRule, basePrice: '75000' },
      { ...validPricingRule, vipMultiplier: 0 },
      { ...validPricingRule, coupleMultiplier: 100 },
      { ...validPricingRule, extra: true },
    ];
    for (const payload of invalidCases) {
      expect(createPricingRuleSchema.safeParse(payload).success).toBe(false);
    }
  });

  it('validates updatePricingRuleSchema and rejects immutable/unknown/negative fields', () => {
    expect(updatePricingRuleSchema.parse({ basePrice: 90000 })).toEqual({ basePrice: 90000 });
    for (const badPatch of [
      {},
      { format: '3D' },
      { dayType: 'weekend' },
      { extra: 1 },
      { basePrice: -100 },
      { basePrice: 90000.5 },
      { formatSurcharge: 0.5 },
    ]) {
      expect(updatePricingRuleSchema.safeParse(badPatch).success).toBe(false);
    }
  });

  it('validates pricingRuleResponseSchema and rejects timestamps or string numbers', () => {
    const validDto = {
      id: '00000000-0000-4000-8000-000000000001',
      format: '2D',
      dayType: 'weekday',
      basePrice: 75000,
      formatSurcharge: 0,
      vipMultiplier: 1.25,
      coupleMultiplier: 2.1,
    };
    expect(pricingRuleResponseSchema.safeParse(validDto).success).toBe(true);
    expect(
      pricingRuleResponseSchema.safeParse({ ...validDto, created_at: '2026-01-01' }).success,
    ).toBe(false);
    expect(
      pricingRuleResponseSchema.safeParse({ ...validDto, createdAt: '2026-01-01' }).success,
    ).toBe(false);
    expect(pricingRuleResponseSchema.safeParse({ ...validDto, basePrice: '75000' }).success).toBe(
      false,
    );
  });
});

describe('Combo schemas', () => {
  it('accepts valid createComboSchema with optional description and null/valid imageUrl', () => {
    expect(createComboSchema.parse(validCombo)).toMatchObject(validCombo);
    expect(
      createComboSchema.parse({
        ...validCombo,
        description: '1 bắp + 1 nước',
        imageUrl: 'https://cdn.cinevn.local/combo.png',
      }),
    ).toMatchObject(validCombo);
    expect(createComboSchema.parse({ ...validCombo, imageUrl: null }).imageUrl).toBeNull();
  });

  it('rejects invalid createComboSchema inputs', () => {
    const invalidCases = [
      { ...validCombo, name: '   ' },
      { ...validCombo, slug: 'BAD SLUG' },
      { ...validCombo, price: -10 },
      { ...validCombo, price: 65000.5 },
      { ...validCombo, price: 0.5 },
      { ...validCombo, price: 10000001 },
      { ...validCombo, imageUrl: 'ftp://example.com/a.png' },
      { ...validCombo, imageUrl: `https://example.com/${'a'.repeat(2040)}` },
      { ...validCombo, extra: 1 },
    ];
    for (const payload of invalidCases) {
      expect(createComboSchema.safeParse(payload).success).toBe(false);
    }
  });

  it('validates updateComboSchema and comboResponseSchema', () => {
    expect(updateComboSchema.parse({ price: 70000 })).toEqual({ price: 70000 });
    expect(updateComboSchema.safeParse({ price: 65000.5 }).success).toBe(false);
    expect(updateComboSchema.safeParse({}).success).toBe(false);
    expect(updateComboSchema.safeParse({ extra: 1 }).success).toBe(false);

    const validDto = {
      id: '00000000-0000-4000-8000-000000000002',
      name: 'Combo Solo',
      slug: 'combo-solo',
      description: null,
      price: 65000,
      imageUrl: null,
      isActive: true,
    };
    expect(comboResponseSchema.safeParse(validDto).success).toBe(true);
    expect(comboResponseSchema.safeParse({ ...validDto, createdAt: '2026-01-01' }).success).toBe(
      false,
    );
    expect(comboResponseSchema.safeParse({ ...validDto, price: '65000' }).success).toBe(false);
  });
});

describe('Combo list query schema', () => {
  it('applies paging defaults, coerces strings and rejects out-of-range or unknown params', () => {
    expect(comboListQuerySchema.parse({})).toMatchObject({ page: 1, pageSize: 20 });
    expect(comboListQuerySchema.parse({ page: '2', pageSize: '100' })).toMatchObject({
      page: 2,
      pageSize: 100,
    });
    for (const query of [{ page: '0' }, { pageSize: '101' }, { sort: 'price' }]) {
      expect(comboListQuerySchema.safeParse(query).success).toBe(false);
    }
  });
});
