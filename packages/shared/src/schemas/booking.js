import { z } from 'zod';
import { BOOKING_STATUSES } from '../constants.js';

export const bookingIdParamsSchema = z
  .object({
    id: z.uuid('ID đặt vé không hợp lệ'),
  })
  .strict();

export const bookingGuestSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Họ tên tối thiểu 2 ký tự').max(100),
    email: z.string().trim().email('Email nhận vé không hợp lệ').toLowerCase(),
    phone: z
      .string()
      .trim()
      .regex(/^(0|\+84)[0-9]{9,10}$/, 'Số điện thoại không hợp lệ'),
  })
  .strict();

export const bookingComboInputSchema = z
  .object({
    comboId: z.uuid('ID combo không hợp lệ'),
    quantity: z
      .number()
      .int('Số lượng combo phải là số nguyên')
      .min(1, 'Số lượng combo tối thiểu 1')
      .max(20, 'Số lượng mỗi combo tối đa 20'),
  })
  .strict();

export const createBookingSchema = z
  .object({
    holdId: z.uuid('ID lượt giữ ghế không hợp lệ'),
    guest: bookingGuestSchema.optional(),
    combos: z
      .array(bookingComboInputSchema)
      .max(50, 'Tối đa 50 loại combo mỗi đơn')
      .default([])
      .refine(
        (items) => new Set(items.map((item) => item.comboId)).size === items.length,
        'Mỗi combo chỉ được xuất hiện một lần',
      ),
    expectedTotalAmount: z
      .number()
      .int('Tổng tiền dự kiến phải là số nguyên VNĐ')
      .min(0, 'Tổng tiền dự kiến không được âm'),
  })
  .strict();

export const createBookingPaymentSessionSchema = z
  .object({
    contact: z
      .string()
      .trim()
      .min(4, 'Vui lòng nhập email hoặc số điện thoại')
      .max(255)
      .optional(),
  })
  .strict();

export const bookingCreatedDataSchema = z
  .object({
    bookingId: z.uuid(),
    bookingCode: z.string().regex(/^[A-Z0-9]{8,16}$/),
    status: z.enum(Object.values(BOOKING_STATUSES)),
    seatSubtotal: z.number().int().min(0),
    comboSubtotal: z.number().int().min(0),
    totalAmount: z.number().int().min(0),
    paymentUrl: z.string().url().nullable(),
    paymentExpiresAt: z.string().nullable(),
  })
  .strict();

export const bookingPaymentSessionDataSchema = z
  .object({
    bookingId: z.uuid(),
    paymentUrl: z.string().url(),
    paymentExpiresAt: z.string(),
  })
  .strict();
