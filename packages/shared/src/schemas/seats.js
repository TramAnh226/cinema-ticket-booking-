import { z } from 'zod';
import { SEAT_TYPES } from '../constants.js';

const seatTypeEnum = z.enum(Object.values(SEAT_TYPES));

const seatRowSchema = z
  .object({
    rowLabel: z
      .string()
      .regex(/^[A-Z]{1,3}$/, 'Nhãn hàng ghế chỉ gồm 1 đến 3 chữ cái in hoa'),
    seatCount: z
      .number({ error: 'Vui lòng nhập số ghế hợp lệ' })
      .int('Số ghế phải là số nguyên')
      .min(1, 'Số ghế mỗi hàng tối thiểu 1')
      .max(30, 'Số ghế mỗi hàng tối đa 30'),
    seatType: seatTypeEnum,
  })
  .strict();

export const createSeatsSchema = z
  .object({
    rows: z
      .array(seatRowSchema)
      .min(1, 'Cần ít nhất một hàng ghế')
      .max(26, 'Tối đa 26 hàng ghế mỗi lần tạo')
      .refine(
        (rows) => new Set(rows.map((r) => r.rowLabel)).size === rows.length,
        'Nhãn hàng ghế không được trùng nhau',
      ),
  })
  .strict();

export const updateSeatSchema = z
  .object({
    seatType: seatTypeEnum,
    isActive: z.boolean(),
  })
  .partial()
  .strict()
  .refine((data) => Object.keys(data).length > 0, 'Cần ít nhất một trường để cập nhật');

export const seatResponseSchema = z.object({
  id: z.uuid(),
  screenId: z.uuid(),
  rowLabel: z.string(),
  colNumber: z.number().int().positive(),
  seatType: seatTypeEnum,
  isActive: z.boolean(),
});
