import { z } from 'zod';
import {
  bookingCreatedDataSchema,
  bookingIdParamsSchema,
  bookingPaymentSessionDataSchema,
  createBookingPaymentSessionSchema,
  createBookingSchema,
} from '@cinema/shared';

export function registerBookingPaths(registry) {
  const BookingCreatedData = registry.register('BookingCreatedData', bookingCreatedDataSchema);
  const BookingPaymentSessionData = registry.register(
    'BookingPaymentSessionData',
    bookingPaymentSessionDataSchema,
  );

  registry.registerPath({
    method: 'post',
    path: '/api/v1/bookings',
    operationId: 'createBooking',
    tags: ['Bookings'],
    summary: 'Tạo đơn đặt vé từ lượt giữ ghế (Customer JWT hoặc Guest X-Guest-Token)',
    security: [{ bearerAuth: [] }],
    request: {
      headers: z.object({
        'Idempotency-Key': z.string().uuid().openapi({
          description: 'UUID chống tạo đơn trùng khi retry (bắt buộc)',
        }),
        'X-Guest-Token': z.string().optional().openapi({
          description: 'Token phiên khách vãng lai nếu chưa đăng nhập',
        }),
      }),
      body: {
        required: true,
        content: {
          'application/json': { schema: createBookingSchema },
        },
      },
    },
    responses: {
      201: {
        description: 'Tạo đơn đặt vé thành công (trạng thái pending_payment)',
        headers: {
          Location: {
            description: 'Đường dẫn chi tiết đơn đặt vé',
            schema: { type: 'string' },
          },
        },
        content: {
          'application/json': { schema: z.object({ data: BookingCreatedData }) },
        },
      },
      400: { description: 'JSON sai cú pháp hoặc thiếu/sai Idempotency-Key' },
      401: { description: 'Thiếu hoặc sai JWT / Guest token' },
      403: { description: 'Vai trò không được phép đặt vé' },
      404: { description: 'Không tìm thấy lượt giữ ghế hợp lệ' },
      409: {
        description:
          'Xung đột trạng thái (HOLD_EXPIRED, SHOWTIME_NOT_ON_SALE, PRICE_CHANGED, COMBO_UNAVAILABLE, PRICE_UNAVAILABLE, REQUEST_IN_PROGRESS)',
      },
      422: { description: 'Dữ liệu body sai schema hoặc dùng lại Idempotency-Key cho nội dung khác' },
      429: { description: 'Vượt giới hạn yêu cầu' },
      500: { description: 'Lỗi hệ thống; không trả chi tiết SQL' },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/bookings/{id}/payment-sessions',
    operationId: 'createOrReuseBookingPaymentSession',
    tags: ['Bookings'],
    summary: 'Tạo mới hoặc lấy lại phiên thanh toán cho đơn pending_payment còn hạn',
    security: [],
    request: {
      params: bookingIdParamsSchema,
      body: {
        required: false,
        content: {
          'application/json': { schema: createBookingPaymentSessionSchema },
        },
      },
    },
    responses: {
      200: {
        description: 'Trả lại phiên thanh toán đang còn hạn',
        content: {
          'application/json': { schema: z.object({ data: BookingPaymentSessionData }) },
        },
      },
      201: {
        description: 'Khởi tạo phiên thanh toán mới thành công',
        content: {
          'application/json': { schema: z.object({ data: BookingPaymentSessionData }) },
        },
      },
      400: { description: 'ID đơn đặt vé không hợp lệ' },
      401: { description: 'JWT không hợp lệ' },
      403: { description: 'Vai trò không được phép' },
      404: { description: 'Không tìm thấy đơn hoặc sai thông tin chủ đơn' },
      409: { description: 'Đơn đã hết hạn (BOOKING_EXPIRED) hoặc không còn chờ thanh toán' },
      422: { description: 'Body không hợp lệ' },
      502: { description: 'Không kết nối được Payment Service' },
    },
  });
}
