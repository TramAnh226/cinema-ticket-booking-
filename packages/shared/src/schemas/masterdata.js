import { z } from 'zod';
import { MAX_PAGE_SIZE } from '../constants.js';

export const slugField = (max) =>
  z
    .string()
    .max(max, 'Slug tối đa ' + max + ' ký tự')
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Slug không hợp lệ');

export const booleanQueryField = z.preprocess((val) => {
  if (val === undefined) return true;
  if (typeof val === 'boolean') return val;
  if (val === 'true') return true;
  if (val === 'false') return false;
  return val;
}, z.boolean());

const cinemaFields = {
  name: z.string().trim().min(1, 'Tên cụm rạp không được rỗng').max(120, 'Tên cụm rạp tối đa 120 ký tự'),
  slug: slugField(140),
  address: z.string().trim().min(1, 'Địa chỉ không được rỗng').max(255, 'Địa chỉ tối đa 255 ký tự'),
  city: z.string().trim().min(1, 'Thành phố không được rỗng').max(80, 'Thành phố tối đa 80 ký tự'),
  phone: z
    .string()
    .trim()
    .min(1, 'Số điện thoại không được rỗng')
    .max(20, 'Số điện thoại tối đa 20 ký tự')
    .nullable()
    .optional(),
  isActive: z.boolean().optional(),
};

export const createCinemaSchema = z.object(cinemaFields).strict();

export const updateCinemaSchema = z
  .object(cinemaFields)
  .partial()
  .strict()
  .refine((data) => Object.keys(data).length > 0, 'Cần ít nhất một trường để cập nhật');

export const cinemaListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(20),
    city: z.string().trim().min(1, 'Thành phố không được rỗng').max(80, 'Thành phố tối đa 80 ký tự').optional(),
    isActive: booleanQueryField,
  })
  .strict();

export const cinemaResponseSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  slug: z.string(),
  address: z.string(),
  city: z.string(),
  phone: z.string().nullable(),
  isActive: z.boolean(),
});

export const createScreenSchema = z
  .object({
    cinemaId: z.uuid('ID cụm rạp không hợp lệ'),
    name: z.string().trim().min(1, 'Tên phòng chiếu không được rỗng').max(80, 'Tên phòng chiếu tối đa 80 ký tự'),
    isActive: z.boolean().optional(),
  })
  .strict();

export const updateScreenSchema = z
  .object({
    name: z.string().trim().min(1, 'Tên phòng chiếu không được rỗng').max(80, 'Tên phòng chiếu tối đa 80 ký tự'),
    isActive: z.boolean(),
  })
  .partial()
  .strict()
  .refine((data) => Object.keys(data).length > 0, 'Cần ít nhất một trường để cập nhật');

export const screenListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(20),
    cinemaId: z.uuid('ID cụm rạp không hợp lệ').optional(),
    isActive: booleanQueryField,
  })
  .strict();

export const screenResponseSchema = z.object({
  id: z.uuid(),
  cinemaId: z.uuid(),
  name: z.string(),
  isActive: z.boolean(),
});
