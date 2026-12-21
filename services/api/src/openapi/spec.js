import './extendZod.js';
import { OpenAPIRegistry, OpenApiGeneratorV31 } from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';
import {
  loginSchema,
  registerSchema,
  resendVerificationSchema,
  ROLES,
  verifyEmailSchema,
} from '@cinema/shared';
import { env } from '../config/env.js';
import { registerCatalogPaths } from './catalog.js';
import { registerShowtimePaths } from './showtime.js';
import { registerSeatPaths as registerShowtimeSeatPaths } from './seat.js';
import { registerMasterDataPaths } from './masterdata.js';
import { registerSeatPaths } from './seats.js';
import { registerPricingPaths } from './pricing.js';
import { registerBookingPaths } from './booking.js';

export function buildOpenApiDocument() {
  const registry = new OpenAPIRegistry();
  registerCatalogPaths(registry);
  registerShowtimePaths(registry);
  registerShowtimeSeatPaths(registry);
  registerMasterDataPaths(registry);
  registerSeatPaths(registry);
  registerPricingPaths(registry);
  registerBookingPaths(registry);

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

  const GuestSessionResponse = registry.register(
    'GuestSessionResponse',
    z.object({
      data: z.object({
        guestToken: z.string(),
        expiresAt: z.string(),
      }),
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
