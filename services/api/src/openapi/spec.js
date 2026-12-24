import './extendZod.js';
import { OpenAPIRegistry, OpenApiGeneratorV31 } from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';
import {
  adminAssignCinemasSchema,
  adminCreateUserSchema,
  adminUpdateUserSchema,
  adminUserIdParamsSchema,
  adminUsersQuerySchema,
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  paymentWebhookSchema,
  registerSchema,
  resendVerificationSchema,
  resetPasswordSchema,
  ROLES,
  updateProfileSchema,
  verifyEmailSchema,
} from '@cinema/shared';
import { env } from '../config/env.js';
import { registerCatalogPaths } from './catalog.js';
import { registerShowtimePaths } from './showtime.js';
import { registerSeatPaths as registerShowtimeSeatPaths } from './seat.js';
import { registerSeatHoldPaths } from './seat-hold.js';
import { registerMasterDataPaths } from './masterdata.js';
import { registerSeatPaths } from './seats.js';
import { registerBookingPaths } from './booking.js';
import { registerPricingPaths } from './pricing.js';
import { registerAnalyticsPaths } from './analytics.js';

export function buildOpenApiDocument() {
  const registry = new OpenAPIRegistry();
  registerCatalogPaths(registry);
  registerShowtimePaths(registry);
  registerShowtimeSeatPaths(registry);
  registerMasterDataPaths(registry);
  registerSeatPaths(registry);
  registerBookingPaths(registry);
  registerPricingPaths(registry);
  registerAnalyticsPaths(registry);

  registry.registerComponent('securitySchemes', 'bearerAuth', {
    type: 'http',
    scheme: 'bearer',
    bearerFormat: 'JWT',
  });

  const HealthResponse = registry.register(
    'HealthResponse',
    z.object({
      status: z.enum(['ok', 'degraded']),
      service: z.string(),
      timestamp: z.string(),
    }),
  );

  const RegisterRequest = registry.register('RegisterRequest', registerSchema);
  const VerifyEmailRequest = registry.register('VerifyEmailRequest', verifyEmailSchema);
  const ResendVerificationRequest = registry.register(
    'ResendVerificationRequest',
    resendVerificationSchema,
  );
  const LoginRequest = registry.register('LoginRequest', loginSchema);
  const ForgotPasswordRequest = registry.register('ForgotPasswordRequest', forgotPasswordSchema);
  const ResetPasswordRequest = registry.register('ResetPasswordRequest', resetPasswordSchema);
  const ChangePasswordRequest = registry.register('ChangePasswordRequest', changePasswordSchema);
  const UpdateProfileRequest = registry.register('UpdateProfileRequest', updateProfileSchema);
  const AdminCreateUserRequest = registry.register('AdminCreateUserRequest', adminCreateUserSchema);
  const AdminUpdateUserRequest = registry.register('AdminUpdateUserRequest', adminUpdateUserSchema);
  const AdminAssignCinemasRequest = registry.register(
    'AdminAssignCinemasRequest',
    adminAssignCinemasSchema,
  );
  const PaymentWebhookRequest = registry.register('PaymentWebhookRequest', paymentWebhookSchema);

  const PaginationMeta = registry.register(
    'PaginationMeta',
    z.object({
      page: z.number().int(),
      pageSize: z.number().int(),
      total: z.number().int(),
      totalPages: z.number().int(),
    }),
  );

  const GuestSessionResponse = registry.register(
    'GuestSessionResponse',
    z.object({
      data: z.object({
        guestToken: z.string(),
        expiresAt: z.string(),
      }),
    }),
  );

  const PaymentWebhookResponse = registry.register(
    'PaymentWebhookResponse',
    z.object({
      received: z.boolean(),
      duplicate: z.boolean(),
    }),
  );

  const SafeUserResponse = registry.register(
    'SafeUser',
    z.object({
      id: z.string().uuid(),
      fullName: z.string(),
      email: z.string().email(),
      phone: z.string().nullable(),
      role: z.enum([ROLES.CUSTOMER, ROLES.STAFF, ROLES.MANAGER, ROLES.ADMIN]),
      isActive: z.boolean(),
      emailVerifiedAt: z.string().nullable(),
      cinemaIds: z.array(z.string().uuid()),
    }),
  );

  const AuthSessionResponse = registry.register(
    'AuthSessionResponse',
    z.object({
      accessToken: z.string(),
      user: SafeUserResponse,
    }),
  );

  const MessageResponse = registry.register(
    'MessageResponse',
    z.object({
      message: z.string(),
    }),
  );

  const PingResponse = registry.register(
    'PingResponse',
    z.object({
      ok: z.boolean(),
      version: z.string(),
    }),
  );
  registry.registerPath({
    method: 'get',
    path: '/health',
    operationId: 'getHealth',
    tags: ['System'],
    summary: 'Kiểm tra trạng thái dịch vụ Core API',
    security: [],
    responses: {
      200: {
        description: 'Dịch vụ đang hoạt động',
        content: { 'application/json': { schema: HealthResponse } },
      },
      400: { description: 'Tham số truy vấn không hợp lệ' },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/ping',
    operationId: 'pingV1',
    tags: ['System'],
    summary: 'Kiểm tra kết nối nhanh tới API v1',
    security: [],
    responses: {
      200: {
        description: 'API v1 phản hồi thành công',
        content: { 'application/json': { schema: PingResponse } },
      },
      429: { description: 'Vượt giới hạn yêu cầu' },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/register',
    operationId: 'registerCustomer',
    tags: ['Auth'],
    summary: 'Đăng ký tài khoản khách hàng',
    security: [],
    request: {
      body: { content: { 'application/json': { schema: RegisterRequest } } },
    },
    responses: {
      201: {
        description: 'Đăng ký thành công, chờ xác thực email',
        content: {
          'application/json': {
            schema: z.object({ message: z.string(), user: SafeUserResponse }),
          },
        },
      },
      400: { description: 'JSON không đúng cú pháp' },
      409: { description: 'Email đã tồn tại' },
      422: { description: 'Dữ liệu đầu vào không hợp lệ' },
      429: { description: 'Vượt quá giới hạn thao tác' },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/verify-email',
    operationId: 'verifyEmail',
    tags: ['Auth'],
    summary: 'Xác thực email tài khoản bằng token',
    security: [],
    request: {
      body: { content: { 'application/json': { schema: VerifyEmailRequest } } },
    },
    responses: {
      200: {
        description: 'Xác thực email thành công',
        content: { 'application/json': { schema: MessageResponse } },
      },
      400: { description: 'Token xác thực không hợp lệ hoặc hết hạn' },
      422: { description: 'Dữ liệu đầu vào không hợp lệ' },
      429: { description: 'Vượt quá giới hạn thao tác' },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/resend-verification',
    operationId: 'resendVerificationEmail',
    tags: ['Auth'],
    summary: 'Gửi lại email xác thực tài khoản',
    security: [],
    request: {
      body: { content: { 'application/json': { schema: ResendVerificationRequest } } },
    },
    responses: {
      200: {
        description: 'Yêu cầu gửi lại email xác thực đã được tiếp nhận',
        content: { 'application/json': { schema: MessageResponse } },
      },
      400: { description: 'JSON không đúng cú pháp' },
      422: { description: 'Email không hợp lệ' },
      429: { description: 'Vượt quá giới hạn thao tác' },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/login',
    operationId: 'loginUser',
    tags: ['Auth'],
    summary: 'Đăng nhập nhận Access Token (memory) và Refresh Token cookie',
    security: [],
    request: {
      body: { content: { 'application/json': { schema: LoginRequest } } },
    },
    responses: {
      200: {
        description: 'Đăng nhập thành công',
        content: { 'application/json': { schema: AuthSessionResponse } },
      },
      400: { description: 'JSON không đúng cú pháp' },
      401: { description: 'Sai thông tin đăng nhập' },
      403: { description: 'Tài khoản chưa xác thực email hoặc đã bị khóa' },
      422: { description: 'Dữ liệu đầu vào không hợp lệ' },
      429: { description: 'Vượt quá giới hạn đăng nhập' },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/refresh',
    operationId: 'refreshAccessToken',
    tags: ['Auth'],
    summary: 'Xoay vòng Refresh Token cookie để cấp Access Token mới',
    security: [],
    responses: {
      200: {
        description: 'Cấp lại Access Token và xoay vòng Refresh Token thành công',
        content: { 'application/json': { schema: AuthSessionResponse } },
      },
      401: { description: 'Refresh token thiếu, hết hạn hoặc bị tái sử dụng' },
      403: { description: 'Origin hoặc Referer không hợp lệ' },
      429: { description: 'Vượt quá giới hạn thao tác' },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/logout',
    operationId: 'logoutUser',
    tags: ['Auth'],
    summary: 'Đăng xuất và thu hồi họ Refresh Token hiện tại',
    security: [],
    responses: {
      200: {
        description: 'Đăng xuất thành công',
        content: { 'application/json': { schema: MessageResponse } },
      },
      403: { description: 'Origin hoặc Referer không hợp lệ' },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/auth/me',
    operationId: 'getCurrentUser',
    tags: ['Auth'],
    summary: 'Lấy thông tin người dùng hiện tại',
    security: [{ bearerAuth: [] }],
    responses: {
      200: {
        description: 'Thông tin người dùng đang đăng nhập',
        content: {
          'application/json': {
            schema: z.object({ user: SafeUserResponse }),
          },
        },
      },
      401: { description: 'Access token không hợp lệ hoặc hết hạn' },
    },
  });

  registry.registerPath({
    method: 'patch',
    path: '/api/v1/auth/me',
    operationId: 'updateCurrentUserProfile',
    tags: ['Auth'],
    summary: 'Cập nhật họ tên và số điện thoại hồ sơ cá nhân',
    security: [{ bearerAuth: [] }],
    request: {
      body: { content: { 'application/json': { schema: UpdateProfileRequest } } },
    },
    responses: {
      200: {
        description: 'Cập nhật hồ sơ thành công',
        content: { 'application/json': { schema: z.object({ user: SafeUserResponse }) } },
      },
      401: { description: 'Access token không hợp lệ hoặc hết hạn' },
      422: { description: 'Dữ liệu đầu vào không hợp lệ' },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/forgot-password',
    operationId: 'forgotPassword',
    tags: ['Auth'],
    summary: 'Yêu cầu gửi liên kết đặt lại mật khẩu qua email',
    security: [],
    request: {
      body: { content: { 'application/json': { schema: ForgotPasswordRequest } } },
    },
    responses: {
      200: {
        description: 'Yêu cầu đã được tiếp nhận (không lộ thông tin email)',
        content: { 'application/json': { schema: MessageResponse } },
      },
      422: { description: 'Email không hợp lệ' },
      429: { description: 'Vượt quá giới hạn thao tác' },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/reset-password',
    operationId: 'resetPassword',
    tags: ['Auth'],
    summary: 'Đặt lại mật khẩu bằng token và thu hồi toàn bộ họ refresh token',
    security: [],
    request: {
      body: { content: { 'application/json': { schema: ResetPasswordRequest } } },
    },
    responses: {
      200: {
        description: 'Đặt lại mật khẩu thành công',
        content: { 'application/json': { schema: MessageResponse } },
      },
      400: { description: 'Token đặt lại mật khẩu không hợp lệ hoặc đã hết hạn' },
      422: { description: 'Dữ liệu đầu vào không hợp lệ' },
      429: { description: 'Vượt quá giới hạn thao tác' },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/change-password',
    operationId: 'changePassword',
    tags: ['Auth'],
    summary: 'Đổi mật khẩu tài khoản đang đăng nhập và thu hồi toàn bộ họ refresh token',
    security: [{ bearerAuth: [] }],
    request: {
      body: { content: { 'application/json': { schema: ChangePasswordRequest } } },
    },
    responses: {
      200: {
        description: 'Đổi mật khẩu thành công',
        content: { 'application/json': { schema: MessageResponse } },
      },
      401: { description: 'Mật khẩu hiện tại sai hoặc token không hợp lệ' },
      422: { description: 'Dữ liệu đầu vào không hợp lệ' },
      429: { description: 'Vượt quá giới hạn thao tác' },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/guest-sessions',
    operationId: 'createGuestSession',
    tags: ['Guest'],
    summary: 'Cấp Guest token (hạn 30 phút) để khách vãng lai giữ ghế',
    security: [],
    responses: {
      201: {
        description: 'Tạo phiên khách vãng lai thành công (Cache-Control: no-store)',
        content: { 'application/json': { schema: GuestSessionResponse } },
      },
      429: { description: 'Vượt quá giới hạn yêu cầu theo IP' },
    },
  });

  registerSeatHoldPaths(registry);
  registry.registerPath({
    method: 'get',
    path: '/api/v1/admin/users',
    operationId: 'listAdminUsers',
    tags: ['Admin Users'],
    summary: 'Danh sách người dùng có tìm kiếm, lọc và phân trang — chỉ Admin',
    security: [{ bearerAuth: [] }],
    request: { query: adminUsersQuerySchema },
    responses: {
      200: {
        description: 'Danh sách người dùng',
        content: {
          'application/json': {
            schema: z.object({ data: z.array(SafeUserResponse), pagination: PaginationMeta }),
          },
        },
      },
      400: { description: 'Tham số truy vấn không hợp lệ' },
      401: { description: 'Chưa xác thực' },
      403: { description: 'Chỉ Admin được truy cập' },
      429: { description: 'Vượt quá giới hạn yêu cầu' },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/admin/users',
    operationId: 'createAdminUser',
    tags: ['Admin Users'],
    summary: 'Admin tạo tài khoản người dùng (kèm phân công rạp cho Staff/Manager)',
    security: [{ bearerAuth: [] }],
    request: { body: { content: { 'application/json': { schema: AdminCreateUserRequest } } } },
    responses: {
      201: {
        description: 'Tạo người dùng thành công',
        headers: {
          Location: {
            description: 'Đường dẫn tài nguyên vừa tạo',
            schema: { type: 'string' },
          },
        },
        content: { 'application/json': { schema: z.object({ data: SafeUserResponse }) } },
      },
      400: { description: 'JSON không đúng cú pháp' },
      401: { description: 'Chưa xác thực' },
      403: { description: 'Chỉ Admin được truy cập' },
      409: { description: 'Email đã tồn tại' },
      413: { description: 'Payload vượt giới hạn 100 KB' },
      422: { description: 'Dữ liệu hoặc cụm rạp không hợp lệ' },
      429: { description: 'Vượt quá giới hạn yêu cầu' },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/admin/users/{id}',
    operationId: 'getAdminUser',
    tags: ['Admin Users'],
    summary: 'Chi tiết người dùng theo ID — chỉ Admin',
    security: [{ bearerAuth: [] }],
    request: { params: adminUserIdParamsSchema },
    responses: {
      200: {
        description: 'Chi tiết người dùng',
        content: { 'application/json': { schema: z.object({ data: SafeUserResponse }) } },
      },
      400: { description: 'ID không hợp lệ' },
      401: { description: 'Chưa xác thực' },
      403: { description: 'Chỉ Admin được truy cập' },
      404: { description: 'Không tìm thấy người dùng' },
      429: { description: 'Vượt quá giới hạn yêu cầu' },
    },
  });

  registry.registerPath({
    method: 'patch',
    path: '/api/v1/admin/users/{id}',
    operationId: 'updateAdminUser',
    tags: ['Admin Users'],
    summary: 'Cập nhật vai trò, trạng thái khóa hoặc thông tin người dùng — chỉ Admin',
    security: [{ bearerAuth: [] }],
    request: {
      params: adminUserIdParamsSchema,
      body: { content: { 'application/json': { schema: AdminUpdateUserRequest } } },
    },
    responses: {
      200: {
        description: 'Cập nhật thành công',
        content: { 'application/json': { schema: z.object({ data: SafeUserResponse }) } },
      },
      400: { description: 'JSON hoặc ID không hợp lệ' },
      401: { description: 'Chưa xác thực' },
      403: { description: 'Chỉ Admin được truy cập' },
      404: { description: 'Không tìm thấy người dùng' },
      409: { description: 'Không thể tự khóa hoặc tự hạ quyền Admin hiện tại' },
      413: { description: 'Payload vượt giới hạn 100 KB' },
      422: { description: 'Dữ liệu đầu vào không hợp lệ' },
      429: { description: 'Vượt quá giới hạn yêu cầu' },
    },
  });

  registry.registerPath({
    method: 'put',
    path: '/api/v1/admin/users/{id}/cinemas',
    operationId: 'assignAdminUserCinemas',
    tags: ['Admin Users'],
    summary: 'Gán danh sách cụm rạp cho tài khoản Staff hoặc Manager — chỉ Admin',
    security: [{ bearerAuth: [] }],
    request: {
      params: adminUserIdParamsSchema,
      body: { content: { 'application/json': { schema: AdminAssignCinemasRequest } } },
    },
    responses: {
      200: {
        description: 'Cập nhật phân công rạp thành công (hiệu lực khi JWT làm mới)',
        content: { 'application/json': { schema: z.object({ data: SafeUserResponse }) } },
      },
      400: { description: 'JSON hoặc ID không hợp lệ' },
      401: { description: 'Chưa xác thực' },
      403: { description: 'Chỉ Admin được truy cập' },
      404: { description: 'Không tìm thấy người dùng' },
      413: { description: 'Payload vượt giới hạn 100 KB' },
      422: { description: 'Vai trò không hợp lệ hoặc cụm rạp không tồn tại' },
      429: { description: 'Vượt quá giới hạn yêu cầu' },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/webhooks/payment',
    operationId: 'receivePaymentWebhook',
    tags: ['Webhooks'],
    summary: 'Nhận webhook HMAC-SHA256 từ Payment Service (miễn global rate limit)',
    description:
      'Hợp đồng liên dịch vụ trả object trực tiếp { received, duplicate }. Chữ ký HMAC-SHA256 tính trên raw bytes `${timestamp}.${eventId}.${rawBody}`, lệch timestamp tối đa 5 phút. Payment retry tối đa 5 lần (1s, 5s, 30s, 2m, 10m) chỉ khi lỗi mạng, 429 hoặc 5xx.',
    security: [],
    request: {
      headers: z.object({
        'X-Event-Id': z.string(),
        'X-Timestamp': z.string(),
        'X-Signature': z.string(),
      }),
      body: { content: { 'application/json': { schema: PaymentWebhookRequest } } },
    },
    responses: {
      200: {
        description: 'Đã xử lý hoặc phát hiện eventId trùng lặp',
        content: { 'application/json': { schema: PaymentWebhookResponse } },
      },
      400: { description: 'JSON sai cú pháp' },
      401: { description: 'Thiếu header, sai chữ ký HMAC hoặc timestamp lệch quá 5 phút' },
      404: { description: 'Không tìm thấy đơn đặt vé' },
      413: { description: 'Payload vượt giới hạn 100 KB' },
      422: { description: 'Sai schema, lệch eventId, lệch số tiền/tiền tệ hoặc lệch sessionId' },
      500: { description: 'Lỗi hệ thống (Payment sẽ retry)' },
    },
  });

  const generator = new OpenApiGeneratorV31(registry.definitions);
  return generator.generateDocument({
    openapi: '3.1.0',
    info: {
      title: 'Cinema Ticket Booking — Core API',
      version: '1.0.0',
      description: 'Đặc tả RESTful API sinh tự động từ Zod schema.',
      license: {
        name: 'MIT',
        identifier: 'MIT',
      },
    },
    servers: [
      {
        url: env.PUBLIC_API_URL,
        description: 'Core API Server',
      },
    ],
  });
}
