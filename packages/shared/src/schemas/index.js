import { z } from 'zod';
import { MAX_PAGE_SIZE, ROLES } from '../constants.js';

export * from './catalog.js';
export * from './seat-hold.js';
export * from './showtime.js';
export * from './seat.js';
export * from './masterdata.js';
export * from './seats.js';
export * from './pricing-combos.js';
export * from './booking.js';

export const vietnamPhoneSchema = z
  .string()
  .trim()
  .regex(/^(0|\+84)[0-9]{9,10}$/, 'Số điện thoại Việt Nam không hợp lệ');

export const passwordSchema = z
  .string()
  .min(8, 'Mật khẩu tối thiểu 8 ký tự')
  .max(72)
  .regex(/[A-Z]/, 'Mật khẩu cần ít nhất 1 chữ hoa')
  .regex(/[0-9]/, 'Mật khẩu cần ít nhất 1 chữ số');

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(20),
});

export const registerSchema = z.object({
  fullName: z.string().trim().min(2, 'Họ tên tối thiểu 2 ký tự').max(100),
  email: z.string().trim().email('Email không hợp lệ').toLowerCase(),
  phone: vietnamPhoneSchema,
  password: passwordSchema,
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

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Email không hợp lệ').toLowerCase(),
});

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(16, 'Token đặt lại mật khẩu không hợp lệ').max(256),
  newPassword: passwordSchema,
});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Vui lòng nhập mật khẩu hiện tại').max(72),
    newPassword: passwordSchema,
  })
  .refine((data) => data.currentPassword !== data.newPassword, {
    message: 'Mật khẩu mới phải khác mật khẩu hiện tại',
    path: ['newPassword'],
  });

export const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2, 'Họ tên tối thiểu 2 ký tự').max(100),
  phone: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
    vietnamPhoneSchema.nullable().optional(),
  ),
});

const assignableRoleSchema = z.enum([ROLES.CUSTOMER, ROLES.STAFF, ROLES.MANAGER, ROLES.ADMIN]);

export const adminUserIdParamsSchema = z.object({
  id: z.string().uuid('ID người dùng không hợp lệ'),
});

export const adminUsersQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(100).optional(),
  role: assignableRoleSchema.optional(),
  isActive: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
});

export const adminCreateUserSchema = z.object({
  fullName: z.string().trim().min(2, 'Họ tên tối thiểu 2 ký tự').max(100),
  email: z.string().trim().email('Email không hợp lệ').toLowerCase(),
  phone: vietnamPhoneSchema.nullable().optional(),
  password: passwordSchema,
  role: assignableRoleSchema.default(ROLES.STAFF),
  isActive: z.boolean().default(true),
  emailVerified: z.boolean().default(true),
  cinemaIds: z
    .array(z.string().uuid('ID cụm rạp không hợp lệ'))
    .max(50)
    .refine((ids) => new Set(ids).size === ids.length, 'Danh sách rạp không được trùng')
    .default([]),
});

export const adminUpdateUserSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Họ tên tối thiểu 2 ký tự').max(100).optional(),
    phone: vietnamPhoneSchema.nullable().optional(),
    role: assignableRoleSchema.optional(),
    isActive: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Cần ít nhất một trường để cập nhật',
  });

export const adminAssignCinemasSchema = z.object({
  cinemaIds: z
    .array(z.string().uuid('ID cụm rạp không hợp lệ'))
    .max(50)
    .refine((ids) => new Set(ids).size === ids.length, 'Danh sách rạp không được trùng'),
});

export const paymentWebhookSchema = z.object({
  eventId: z.string().trim().min(1).max(128),
  type: z.enum(['payment.succeeded', 'payment.failed', 'payment.expired']),
  sessionId: z.string().trim().min(1).max(128),
  bookingRef: z.string().uuid('bookingRef phải là UUID hợp lệ'),
  amount: z.number().int().positive(),
  currency: z.literal('VND').optional(),
  occurredAt: z.string().datetime({ offset: true }),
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
