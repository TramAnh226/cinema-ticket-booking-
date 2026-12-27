import { z } from 'zod';
import { BOOKING_STATUSES, MAX_PAGE_SIZE, SEAT_TYPES, SHOWTIME_FORMATS } from '../constants.js';

export const bookingIdParamsSchema = z
  .object({
    id: z.uuid('ID đặt vé không hợp lệ').toLowerCase(),
  })
  .strict();

export const bookingGuestSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Họ tên tối thiểu 2 ký tự').max(100, 'Họ tên tối đa 100 ký tự'),
    email: z.string().trim().email('Email nhận vé không hợp lệ').toLowerCase(),
    phone: z
      .string()
      .trim()
      .regex(/^(0|\+84)[0-9]{9,10}$/, 'Số điện thoại không hợp lệ'),
  })
  .strict();

export const bookingComboInputSchema = z
  .object({
    comboId: z.uuid('ID combo không hợp lệ').toLowerCase(),
    quantity: z
      .number()
      .int('Số lượng combo phải là số nguyên')
      .min(1, 'Số lượng combo tối thiểu 1')
      .max(20, 'Số lượng mỗi combo tối đa 20'),
  })
  .strict();

export const createBookingSchema = z
  .object({
    holdId: z.uuid('ID lượt giữ ghế không hợp lệ').toLowerCase(),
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

const bookingContactSchema = z
  .string()
  .trim()
  .min(4, 'Vui lòng nhập email hoặc số điện thoại')
  .max(255, 'Email hoặc số điện thoại tối đa 255 ký tự')
  .optional();

export const createBookingPaymentSessionSchema = z
  .object({
    contact: bookingContactSchema,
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

export const bookingLookupRequestSchema = z
  .object({
    bookingCode: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9]{8,16}$/, 'Mã đặt chỗ không hợp lệ'),
    contact: bookingContactSchema,
  })
  .strict();

export const staffCheckInRequestSchema = z
  .object({
    bookingCode: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9]{8,16}$/, 'Mã đặt chỗ không hợp lệ'),
  })
  .strict();

export const staffShowtimeParamsSchema = z
  .object({ showtimeId: z.uuid('ID suất chiếu không hợp lệ').toLowerCase() })
  .strict();

export const cancelBookingRequestSchema = z
  .object({
    contact: bookingContactSchema,
    reason: z.string().trim().max(255, 'Lý do hủy vé tối đa 255 ký tự').optional(),
  })
  .strict();

export const myBookingsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(10),
    status: z.enum(Object.values(BOOKING_STATUSES)).optional(),
  })
  .strict();

export const bookingSeatDetailSchema = z
  .object({
    id: z.uuid(),
    rowLabel: z.string(),
    colNumber: z.number().int().positive(),
    seatType: z.enum(Object.values(SEAT_TYPES)),
    seatPrice: z.number().int().min(0),
  })
  .strict();

export const bookingComboDetailSchema = z
  .object({
    comboId: z.uuid(),
    name: z.string(),
    quantity: z.number().int().positive(),
    unitPrice: z.number().int().min(0),
  })
  .strict();

export const bookingDetailDataSchema = z
  .object({
    bookingId: z.uuid(),
    bookingCode: z.string().regex(/^[A-Z0-9]{8,16}$/),
    status: z.enum(Object.values(BOOKING_STATUSES)),
    seatSubtotal: z.number().int().min(0),
    comboSubtotal: z.number().int().min(0),
    totalAmount: z.number().int().min(0),
    paymentUrl: z.string().url().nullable(),
    paymentExpiresAt: z.string().nullable(),
    expiresAt: z.string().nullable(),
    cancelledAt: z.string().nullable(),
    checkedInAt: z.string().nullable(),
    createdAt: z.string(),
    canCancel: z.boolean(),
    cancelPolicyReason: z.string().nullable(),
    qrPayload: z.string().nullable(),
    showtime: z
      .object({
        id: z.uuid(),
        movieId: z.uuid(),
        movieTitle: z.string(),
        posterUrl: z.string().nullable(),
        cinemaId: z.uuid(),
        cinemaName: z.string(),
        cinemaAddress: z.string(),
        screenId: z.uuid(),
        screenName: z.string(),
        startsAt: z.string(),
        endsAt: z.string(),
        format: z.enum(Object.values(SHOWTIME_FORMATS)),
      })
      .strict(),
    customer: z
      .object({
        fullName: z.string(),
        email: z.string(),
        phone: z.string(),
      })
      .strict(),
    seats: z.array(bookingSeatDetailSchema),
    combos: z.array(bookingComboDetailSchema),
  })
  .strict();

export const bookingHistoryItemSchema = z
  .object({
    bookingId: z.uuid(),
    bookingCode: z.string().regex(/^[A-Z0-9]{8,16}$/),
    status: z.enum(Object.values(BOOKING_STATUSES)),
    totalAmount: z.number().int().min(0),
    createdAt: z.string(),
    expiresAt: z.string().nullable(),
    canCancel: z.boolean(),
    seatCount: z.number().int().min(0),
    seatLabels: z.array(z.string()),
    showtime: z
      .object({
        id: z.uuid(),
        movieTitle: z.string(),
        posterUrl: z.string().nullable(),
        cinemaName: z.string(),
        screenName: z.string(),
        startsAt: z.string(),
        format: z.enum(Object.values(SHOWTIME_FORMATS)),
      })
      .strict(),
  })
  .strict();

export const PAYMENT_SESSION_STATUSES = ['pending', 'succeeded', 'failed', 'expired'];

function isValidCalendarDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export const adminBookingsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(10),
    status: z.enum(Object.values(BOOKING_STATUSES)).optional(),
    cinemaId: z.uuid('ID cụm rạp không hợp lệ').toLowerCase().optional(),
    showtimeId: z.uuid('ID suất chiếu không hợp lệ').toLowerCase().optional(),
    q: z.string().trim().max(100, 'Từ khóa tìm kiếm tối đa 100 ký tự').optional(),
    from: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày bắt đầu phải có định dạng YYYY-MM-DD')
      .refine(isValidCalendarDate, 'Ngày bắt đầu không hợp lệ')
      .optional(),
    to: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày kết thúc phải có định dạng YYYY-MM-DD')
      .refine(isValidCalendarDate, 'Ngày kết thúc không hợp lệ')
      .optional(),
  })
  .strict()
  .refine(({ from, to }) => !from || !to || from <= to, {
    message: 'Ngày bắt đầu không được lớn hơn ngày kết thúc',
    path: ['to'],
  });

export const adminCancelBookingRequestSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .min(3, 'Lý do hủy đơn tối thiểu 3 ký tự')
      .max(255, 'Lý do hủy đơn tối đa 255 ký tự'),
  })
  .strict();

export const adminBookingShowtimeSummarySchema = z
  .object({
    id: z.uuid(),
    movieId: z.uuid(),
    movieTitle: z.string(),
    cinemaId: z.uuid(),
    cinemaName: z.string(),
    screenId: z.uuid(),
    screenName: z.string(),
    startsAt: z.string(),
    format: z.enum(Object.values(SHOWTIME_FORMATS)),
  })
  .strict();

export const adminBookingCustomerSchema = z
  .object({
    fullName: z.string(),
    email: z.string(),
    phone: z.string(),
  })
  .strict();

export const adminBookingListItemSchema = z
  .object({
    bookingId: z.uuid(),
    bookingCode: z.string().regex(/^[A-Z0-9]{8,16}$/),
    status: z.enum(Object.values(BOOKING_STATUSES)),
    paymentSessionStatus: z.enum(PAYMENT_SESSION_STATUSES).nullable(),
    totalAmount: z.number().int().min(0),
    createdAt: z.string(),
    expiresAt: z.string().nullable(),
    cancelledAt: z.string().nullable(),
    checkedInAt: z.string().nullable(),
    canAdminCancel: z.boolean(),
    seatCount: z.number().int().min(0),
    seatLabels: z.array(z.string()),
    customer: adminBookingCustomerSchema,
    showtime: adminBookingShowtimeSummarySchema,
  })
  .strict();

export const adminBookingDetailSchema = adminBookingListItemSchema
  .extend({
    seatSubtotal: z.number().int().min(0),
    comboSubtotal: z.number().int().min(0),
    adminCancelReason: z.string().nullable().optional(),
    seats: z.array(bookingSeatDetailSchema),
    combos: z.array(bookingComboDetailSchema),
  })
  .strict();
