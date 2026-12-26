import { z } from 'zod';
import { MAX_PAGE_SIZE, SHOWTIME_FORMATS } from '../constants.js';
import { booleanQueryField, slugField } from './masterdata.js';

const twoDecimals = (val) => Number.isFinite(val) && Math.round(val * 100) / 100 === val;

const priceNumberField = z
  .number({ error: 'Vui lòng nhập số tiền hợp lệ' })
  .int('Giá phải là số nguyên VNĐ')
  .min(0, 'Giá không được âm')
  .max(10000000, 'Giá tối đa 10.000.000');

const multiplierField = z
  .number({ error: 'Vui lòng nhập hệ số hợp lệ' })
  .finite('Hệ số phải là số hợp lệ')
  .gt(0, 'Hệ số phải lớn hơn 0')
  .max(99.99, 'Hệ số tối đa 99.99')
  .refine(twoDecimals, 'Hệ số tối đa 2 chữ số thập phân');

const formatEnum = z.enum(Object.values(SHOWTIME_FORMATS), { error: 'Vui lòng chọn định dạng phim' });
const dayTypeEnum = z.enum(['weekday', 'weekend'], { error: 'Vui lòng chọn loại ngày' });

const pricingRuleUpdatableFields = {
  basePrice: priceNumberField,
  formatSurcharge: priceNumberField,
  vipMultiplier: multiplierField,
  coupleMultiplier: multiplierField,
};

export const createPricingRuleSchema = z
  .object({
    format: formatEnum,
    dayType: dayTypeEnum,
    basePrice: priceNumberField,
    formatSurcharge: priceNumberField.default(0),
    vipMultiplier: multiplierField.default(1.25),
    coupleMultiplier: multiplierField.default(2.1),
  })
  .strict();

export const updatePricingRuleSchema = z
  .object(pricingRuleUpdatableFields)
  .partial()
  .strict()
  .refine((data) => Object.keys(data).length > 0, 'Cần ít nhất một trường để cập nhật');

export const pricingRuleResponseSchema = z
  .object({
    id: z.uuid(),
    format: formatEnum,
    dayType: dayTypeEnum,
    basePrice: z.number().int(),
    formatSurcharge: z.number().int(),
    vipMultiplier: z.number(),
    coupleMultiplier: z.number(),
  })
  .strict();

const httpUrlSchema = z
  .string()
  .max(2048, 'URL ảnh tối đa 2048 ký tự')
  .url('URL ảnh không hợp lệ')
  .refine((val) => {
    try {
      const parsed = new URL(val);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  }, 'URL ảnh phải dùng giao thức http hoặc https');

const comboFields = {
  name: z.string().trim().min(1, 'Tên combo không được rỗng').max(120, 'Tên combo tối đa 120 ký tự'),
  slug: slugField(140),
  description: z.string().trim().max(1000, 'Mô tả tối đa 1.000 ký tự').nullable().optional(),
  price: priceNumberField,
  imageUrl: httpUrlSchema.nullable().optional(),
  isActive: z.boolean().optional(),
};

export const createComboSchema = z.object(comboFields).strict();

export const updateComboSchema = z
  .object(comboFields)
  .partial()
  .strict()
  .refine((data) => Object.keys(data).length > 0, 'Cần ít nhất một trường để cập nhật');

export const comboListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(20),
    isActive: booleanQueryField,
  })
  .strict();

export const comboResponseSchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    slug: z.string(),
    description: z.string().nullable(),
    price: z.number().int(),
    imageUrl: z.string().nullable(),
    isActive: z.boolean(),
  })
  .strict();
