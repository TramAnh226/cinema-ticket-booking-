import { z } from 'zod';
import {
  adminBookingDetailSchema,
  adminBookingListItemSchema,
  adminBookingsQuerySchema,
  adminCancelBookingRequestSchema,
  bookingCreatedDataSchema,
  bookingDetailDataSchema,
  bookingHistoryItemSchema,
  bookingIdParamsSchema,
  bookingLookupRequestSchema,
  bookingPaymentSessionDataSchema,
  cancelBookingRequestSchema,
  catalogPaginationSchema,
  createBookingPaymentSessionSchema,
  createBookingSchema,
  myBookingsQuerySchema,
  staffCheckInRequestSchema,
  staffShowtimeParamsSchema,
} from '@cinema/shared';

const apiErrorResponse = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
    requestId: z.string(),
  }),
});

const retryAfterHeader = {
  'Retry-After': {
    description: 'Số giây cần chờ trước khi thử lại',
    schema: { type: 'integer', minimum: 1 },
  },
};

function errorResponse(description, headers) {
  return {
    description,
    ...(headers ? { headers } : {}),
    content: {
      'application/json': {
        schema: apiErrorResponse,
      },
    },
  };
}

export function registerBookingPaths(registry) {
  const BookingCreatedData = registry.register('BookingCreatedData', bookingCreatedDataSchema);
  const BookingPaymentSessionData = registry.register(
    'BookingPaymentSessionData',
    bookingPaymentSessionDataSchema,
  );
  const BookingDetailData = registry.register('BookingDetailData', bookingDetailDataSchema);
  const BookingHistoryItem = registry.register('BookingHistoryItem', bookingHistoryItemSchema);
  const BookingHistoryPagination = registry.register(
    'BookingHistoryPagination',
    catalogPaginationSchema,
  );
  const StaffCheckInData = z.object({
    bookingId: z.uuid(),
    bookingCode: z.string(),
    status: z.literal('checked_in'),
    checkedInAt: z.string(),
    qrPayload: z.string(),
    seats: z.array(z.string()),
    showtime: z.object({
      id: z.uuid(),
      movieId: z.uuid(),
      movieTitle: z.string(),
      posterUrl: z.string().nullable(),
      cinemaId: z.uuid(),
      cinemaName: z.string(),
      cinemaAddress: z.string().nullable(),
      screenId: z.uuid(),
      screenName: z.string(),
      startsAt: z.string(),
      endsAt: z.string(),
      format: z.string(),
    }),
  });
  const StaffAudienceData = z.object({
    showtime: z.object({
      id: z.uuid(),
      movieTitle: z.string(),
      cinemaName: z.string(),
      screenName: z.string(),
      startsAt: z.string(),
      format: z.string(),
    }),
    audience: z.array(z.object({
      bookingId: z.uuid(),
      bookingCode: z.string(),
      customerName: z.string().nullable(),
      status: z.enum(['confirmed', 'checked_in']),
      checkedInAt: z.string().nullable(),
      seats: z.array(z.string()),
    })),
  });
  const StaffShowtimeData = z.object({
    id: z.uuid(),
    movieTitle: z.string(),
    cinemaId: z.uuid(),
    cinemaName: z.string(),
    screenName: z.string(),
    startsAt: z.string(),
    format: z.enum(['2D', '3D', 'IMAX']),
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/staff/showtimes',
    operationId: 'listStaffShowtimes',
    tags: ['Staff'],
    summary: 'Suất chiếu sắp tới thuộc cụm rạp nhân viên được gán',
    security: [{ bearerAuth: [] }],
    responses: {
      200: { description: 'Các suất đang mở bán', content: { 'application/json': { schema: z.object({ data: z.array(StaffShowtimeData) }) } } },
      401: errorResponse('Access token không hợp lệ'),
      403: errorResponse('Vai trò không được phép'),
      429: errorResponse('Vượt giới hạn yêu cầu', retryAfterHeader),
      500: errorResponse('Lỗi hệ thống; không trả chi tiết SQL'),
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/staff/bookings/check-in',
    operationId: 'checkInBooking',
    tags: ['Staff'],
    summary: 'Soát vé theo mã đặt chỗ hoặc nội dung QR',
    description: 'Chỉ đơn confirmed được chuyển sang checked_in. Cụm rạp lấy từ suất chiếu và được đối chiếu với phân công cụm rạp hiện tại trong cơ sở dữ liệu; thay đổi phân công có hiệu lực ngay. Đơn thuộc cụm khác trả 404.',
    security: [{ bearerAuth: [] }],
    request: {
      body: { required: true, content: { 'application/json': { schema: staffCheckInRequestSchema } } },
    },
    responses: {
      200: { description: 'Đã soát vé', content: { 'application/json': { schema: z.object({ data: StaffCheckInData }) } } },
      400: errorResponse('JSON không đúng cú pháp hoặc tham số không hợp lệ'),
      401: errorResponse('Access token không hợp lệ'),
      403: errorResponse('Vai trò không được phép soát vé'),
      404: errorResponse('Không tìm thấy đơn hoặc đơn thuộc cụm rạp khác'),
      409: errorResponse('Đơn chưa confirmed hoặc đã được xử lý'),
      422: errorResponse('Mã đặt chỗ không hợp lệ'),
      429: errorResponse(
        'Vượt giới hạn tần suất soát vé (kèm header Retry-After)',
        retryAfterHeader,
      ),
      500: errorResponse('Lỗi hệ thống; không trả chi tiết SQL'),
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/staff/showtimes/{showtimeId}/audience',
    operationId: 'listShowtimeAudienceForStaff',
    tags: ['Staff'],
    summary: 'Danh sách khán giả của suất chiếu trong cụm rạp được gán',
    description: 'Chỉ trả các đơn confirmed/checked_in. Cụm rạp được lấy từ suất chiếu và được đối chiếu với phân công cụm rạp hiện tại trong cơ sở dữ liệu; thay đổi phân công có hiệu lực ngay. Yêu cầu ngoài phạm vi trả 404.',
    security: [{ bearerAuth: [] }],
    request: { params: staffShowtimeParamsSchema },
    responses: {
      200: { description: 'Danh sách khán giả', content: { 'application/json': { schema: z.object({ data: StaffAudienceData }) } } },
      400: errorResponse('ID suất chiếu không hợp lệ'),
      401: errorResponse('Access token không hợp lệ'),
      403: errorResponse('Vai trò không được phép xem danh sách'),
      404: errorResponse('Không tìm thấy suất chiếu hoặc suất thuộc cụm rạp khác'),
      429: errorResponse('Vượt giới hạn yêu cầu', retryAfterHeader),
      500: errorResponse('Lỗi hệ thống; không trả chi tiết SQL'),
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/bookings',
    operationId: 'createBooking',
    tags: ['Bookings'],
    summary: 'Tạo đơn đặt vé từ lượt giữ ghế (Customer JWT hoặc Guest X-Guest-Token)',
    security: [{ bearerAuth: [] }, { guestToken: [] }],
    request: {
      headers: z.object({
        'Idempotency-Key': z.string().uuid().openapi({
          description: 'UUID chống tạo đơn trùng khi retry (bắt buộc)',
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
      400: errorResponse('JSON sai cú pháp hoặc thiếu/sai Idempotency-Key'),
      401: errorResponse('Thiếu hoặc sai JWT / Guest token'),
      403: errorResponse('Vai trò không được phép đặt vé'),
      404: errorResponse('Không tìm thấy lượt giữ ghế hợp lệ'),
      409: errorResponse(
        'Xung đột trạng thái (HOLD_EXPIRED, SHOWTIME_NOT_ON_SALE, PRICE_CHANGED, COMBO_UNAVAILABLE, PRICE_UNAVAILABLE, REQUEST_IN_PROGRESS)',
      ),
      413: errorResponse('Payload vượt giới hạn 100 KB'),
      422: errorResponse(
        'Dữ liệu body sai schema hoặc dùng lại Idempotency-Key cho nội dung khác',
      ),
      429: errorResponse('Vượt giới hạn yêu cầu đặt vé (kèm header Retry-After)', retryAfterHeader),
      500: errorResponse('Lỗi hệ thống; không trả chi tiết SQL'),
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/bookings/{id}/payment-sessions',
    operationId: 'createOrReuseBookingPaymentSession',
    tags: ['Bookings'],
    summary: 'Tạo mới hoặc lấy lại phiên thanh toán cho đơn pending_payment còn hạn',
    security: [{ bearerAuth: [] }, {}],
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
      400: errorResponse('ID đơn đặt vé hoặc JSON không hợp lệ'),
      401: errorResponse('Access token không hợp lệ hoặc đã hết hạn (khi gửi header Authorization)'),
      403: errorResponse('Vai trò không được phép (chỉ Customer hoặc Guest)'),
      404: errorResponse('Không tìm thấy đơn hoặc sai thông tin chủ đơn'),
      409: errorResponse('Đơn đã hết hạn (BOOKING_EXPIRED) hoặc không còn chờ thanh toán'),
      413: errorResponse('Payload vượt giới hạn 100 KB'),
      422: errorResponse('Body không hợp lệ'),
      429: errorResponse(
        'Vượt giới hạn yêu cầu tạo phiên thanh toán (kèm header Retry-After)',
        retryAfterHeader,
      ),
      500: errorResponse('Lỗi hệ thống; không trả chi tiết SQL'),
      502: errorResponse('Không kết nối được Payment Service'),
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/bookings/lookup',
    operationId: 'lookupBooking',
    tags: ['Bookings'],
    summary: 'Tra cứu vé theo mã đặt chỗ (Customer JWT hoặc Guest email/SĐT, che PII khi Guest)',
    security: [{ bearerAuth: [] }, {}],
    request: {
      body: {
        required: true,
        content: {
          'application/json': { schema: bookingLookupRequestSchema },
        },
      },
    },
    responses: {
      200: {
        description: 'Tra cứu thành công (Cache-Control: no-store)',
        content: {
          'application/json': { schema: z.object({ data: BookingDetailData }) },
        },
      },
      400: errorResponse('JSON sai cú pháp'),
      401: errorResponse('Access token không hợp lệ hoặc đã hết hạn (khi gửi header Authorization)'),
      403: errorResponse('Vai trò không được phép (chỉ Customer hoặc Guest)'),
      404: errorResponse('Không tìm thấy đơn hoặc sai thông tin xác thực'),
      413: errorResponse('Payload vượt giới hạn 100 KB'),
      422: errorResponse('Mã đặt chỗ hoặc thông tin liên hệ không hợp lệ'),
      429: errorResponse('Vượt giới hạn tra cứu (kèm header Retry-After)', retryAfterHeader),
      500: errorResponse('Lỗi hệ thống; không trả chi tiết SQL'),
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/bookings/me',
    operationId: 'listMyBookings',
    tags: ['Bookings'],
    summary: 'Lịch sử đặt vé của Customer đang đăng nhập',
    security: [{ bearerAuth: [] }],
    request: { query: myBookingsQuerySchema },
    responses: {
      200: {
        description: 'Danh sách đơn đặt vé có phân trang',
        content: {
          'application/json': {
            schema: z.object({
              data: z.array(BookingHistoryItem),
              pagination: BookingHistoryPagination,
            }),
          },
        },
      },
      400: errorResponse('Tham số phân trang/trạng thái không hợp lệ'),
      401: errorResponse('Chưa xác thực hoặc token không hợp lệ'),
      403: errorResponse('Chỉ Customer được xem lịch sử đặt vé cá nhân'),
      429: errorResponse('Vượt giới hạn yêu cầu (kèm header Retry-After)', retryAfterHeader),
      500: errorResponse('Lỗi hệ thống; không trả chi tiết SQL'),
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/bookings/{id}',
    operationId: 'getMyBookingById',
    tags: ['Bookings'],
    summary: 'Chi tiết đơn đặt vé và vé điện tử QR của Customer chủ đơn',
    security: [{ bearerAuth: [] }],
    request: { params: bookingIdParamsSchema },
    responses: {
      200: {
        description: 'Chi tiết đơn đặt vé',
        content: {
          'application/json': { schema: z.object({ data: BookingDetailData }) },
        },
      },
      400: errorResponse('ID đơn đặt vé không hợp lệ'),
      401: errorResponse('Chưa xác thực hoặc token không hợp lệ'),
      403: errorResponse('Chỉ Customer được xem chi tiết đơn đặt vé cá nhân'),
      404: errorResponse('Không tìm thấy đơn đặt vé'),
      429: errorResponse('Vượt giới hạn yêu cầu (kèm header Retry-After)', retryAfterHeader),
      500: errorResponse('Lỗi hệ thống; không trả chi tiết SQL'),
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/bookings/{id}/cancel',
    operationId: 'cancelBooking',
    tags: ['Bookings'],
    summary: 'Hủy đơn đặt vé theo chính sách (trước giờ chiếu tối thiểu 2 giờ)',
    security: [{ bearerAuth: [] }, {}],
    request: {
      params: bookingIdParamsSchema,
      body: {
        required: false,
        content: {
          'application/json': { schema: cancelBookingRequestSchema },
        },
      },
    },
    responses: {
      200: {
        description: 'Hủy vé thành công và nhả ghế',
        content: {
          'application/json': { schema: z.object({ data: BookingDetailData }) },
        },
      },
      400: errorResponse('ID đơn đặt vé hoặc JSON không hợp lệ'),
      401: errorResponse('Access token không hợp lệ hoặc đã hết hạn (khi gửi header Authorization)'),
      403: errorResponse('Vai trò không được phép (chỉ Customer hoặc Guest)'),
      404: errorResponse('Không tìm thấy đơn hoặc sai thông tin chủ đơn'),
      409: errorResponse(
        'Không thể hủy (BOOKING_ALREADY_CANCELLED, BOOKING_NOT_CANCELLABLE, CANCEL_WINDOW_CLOSED)',
      ),
      413: errorResponse('Payload vượt giới hạn 100 KB'),
      422: errorResponse('Thiếu hoặc sai định dạng dữ liệu đầu vào'),
      429: errorResponse('Vượt giới hạn yêu cầu hủy vé (kèm header Retry-After)', retryAfterHeader),
      500: errorResponse('Lỗi hệ thống; không trả chi tiết SQL'),
    },
  });

  const AdminBookingListItem = registry.register(
    'AdminBookingListItem',
    adminBookingListItemSchema,
  );
  const AdminBookingDetail = registry.register('AdminBookingDetail', adminBookingDetailSchema);

  registry.registerPath({
    method: 'get',
    path: '/api/v1/admin/bookings',
    operationId: 'listAdminBookings',
    tags: ['Admin Bookings'],
    summary: 'Danh sách đơn đặt chỗ phân trang cho Admin (toàn hệ thống) và Manager (theo cụm rạp được gán)',
    description:
      'Gắn Cache-Control: no-store. Lọc from/to theo ngày tạo đơn (created_at) múi giờ Asia/Ho_Chi_Minh. Manager bị ép phạm vi cụm rạp req.user.cinemaIds ở cả truy vấn danh sách và count. Không trả paymentUrl và qrPayload.',
    security: [{ bearerAuth: [] }],
    request: { query: adminBookingsQuerySchema },
    responses: {
      200: {
        description: 'Danh sách đơn đặt chỗ có phân trang',
        content: {
          'application/json': {
            schema: z.object({
              data: z.array(AdminBookingListItem),
              pagination: BookingHistoryPagination,
            }),
          },
        },
      },
      400: errorResponse('Tham số truy vấn không hợp lệ'),
      401: errorResponse('Chưa xác thực'),
      403: errorResponse('Chỉ Admin hoặc Manager được truy cập'),
      429: errorResponse('Vượt giới hạn yêu cầu (kèm header Retry-After)', retryAfterHeader),
      500: errorResponse('Lỗi hệ thống; không trả chi tiết SQL'),
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/admin/bookings/{id}',
    operationId: 'getAdminBookingById',
    tags: ['Admin Bookings'],
    summary: 'Xem chi tiết đơn đặt chỗ cho Admin/Manager (không trả paymentUrl và qrPayload)',
    description:
      'Gắn Cache-Control: no-store. Với Manager, cụm rạp được tra từ suất chiếu của đơn và đối chiếu qua scopeToCinema; đơn ngoài phạm vi trả 404.',
    security: [{ bearerAuth: [] }],
    request: { params: bookingIdParamsSchema },
    responses: {
      200: {
        description: 'Chi tiết đơn đặt chỗ quản trị',
        content: {
          'application/json': { schema: z.object({ data: AdminBookingDetail }) },
        },
      },
      400: errorResponse('ID đơn đặt vé không hợp lệ'),
      401: errorResponse('Chưa xác thực'),
      403: errorResponse('Chỉ Admin hoặc Manager được truy cập'),
      404: errorResponse('Không tìm thấy đơn hoặc đơn thuộc cụm rạp khác'),
      429: errorResponse('Vượt giới hạn yêu cầu (kèm header Retry-After)', retryAfterHeader),
      500: errorResponse('Lỗi hệ thống; không trả chi tiết SQL'),
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/admin/bookings/{id}/cancel',
    operationId: 'adminCancelBooking',
    tags: ['Admin Bookings'],
    summary: 'Admin hủy đơn đặt chỗ sự cố (bắt buộc lý do, giải phóng ghế nguyên tử, không tự động hoàn tiền)',
    description:
      'Chỉ dành cho vai trò ADMIN (MANAGER/STAFF nhận 403). Bỏ qua ngưỡng 2 giờ nhưng vẫn chặn khi suất chiếu đã bắt đầu (SHOWTIME_ALREADY_STARTED), đang có/khởi tạo phiên thanh toán (PAYMENT_SESSION_ACTIVE), hoặc trạng thái không hợp lệ (BOOKING_NOT_CANCELLABLE). Ghi audit log và chỉ gửi email thông báo hủy nếu đơn trước đó ở trạng thái confirmed.',
    security: [{ bearerAuth: [] }],
    request: {
      params: bookingIdParamsSchema,
      body: {
        required: true,
        content: {
          'application/json': { schema: adminCancelBookingRequestSchema },
        },
      },
    },
    responses: {
      200: {
        description: 'Hủy đơn thành công và giải phóng ghế (không tự động hoàn tiền)',
        content: {
          'application/json': { schema: z.object({ data: AdminBookingDetail }) },
        },
      },
      400: errorResponse('ID đơn đặt vé hoặc JSON không hợp lệ'),
      401: errorResponse('Chưa xác thực'),
      403: errorResponse('Chỉ Admin mới được phép hủy đơn quản trị'),
      404: errorResponse('Không tìm thấy đơn đặt vé'),
      409: errorResponse(
        'Xung đột trạng thái (PAYMENT_SESSION_ACTIVE, SHOWTIME_ALREADY_STARTED, BOOKING_NOT_CANCELLABLE)',
      ),
      413: errorResponse('Payload vượt giới hạn 100 KB'),
      422: errorResponse('Thiếu hoặc sai định dạng lý do hủy (3–255 ký tự)'),
      429: errorResponse('Vượt giới hạn yêu cầu (kèm header Retry-After)', retryAfterHeader),
      500: errorResponse('Lỗi hệ thống; không trả chi tiết SQL'),
    },
  });
}
