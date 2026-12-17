import { z } from 'zod';
import { MAX_PAGE_SIZE } from '../constants.js';

export * from './catalog.js';
export * from './seat-hold.js';
export * from './showtime.js';
export * from './seat.js';
export * from './masterdata.js';
export * from './seats.js';
export * from './pricing-combos.js';
export * from './booking.js';

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(20),
});

export const registerSchema = z.object({
  fullName: z.string().trim().min(2, 'Họ tên tối thiểu 2 ký tự').max(100),
  email: z.string().trim().email('Email không hợp lệ').toLowerCase(),
  phone: z
    .string()
    .trim()
    .regex(/^(0|\+84)[0-9]{9,10}$/, 'Số điện thoại Việt Nam không hợp lệ'),
  password: z
    .string()
    .min(8, 'Mật khẩu tối thiểu 8 ký tự')
    .max(72)
    .regex(/[A-Z]/, 'Mật khẩu cần ít nhất 1 chữ hoa')
    .regex(/[0-9]/, 'Mật khẩu cần ít nhất 1 chữ số'),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Email không hợp lệ').toLowerCase(),
  password: z.string().min(1, 'Vui lòng nhập mật khẩu').max(72),
});

export const verifyEmailSchema = z.object({
  token: z.string().trim().min(16, 'Token xác thực không hợp lệ').max(256),
});

export const resendVerificationSchema = z.object({
  email: z.string().trim().email('Email không hợp lệ').toLowerCase(),
});

export const guestCheckoutInfoSchema = z.object({
  fullName: z.string().trim().min(2, 'Họ tên tối thiểu 2 ký tự').max(100),
  email: z.string().trim().email('Email nhận vé không hợp lệ').toLowerCase(),
  phone: z
    .string()
    .trim()
    .regex(/^(0|\+84)[0-9]{9,10}$/, 'Số điện thoại không hợp lệ'),
});

export const bookingLookupSchema = z.object({
  bookingCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{8,16}$/, 'Mã đặt chỗ không hợp lệ'),
  contact: z.string().trim().min(4, 'Vui lòng nhập email hoặc số điện thoại'),
});
