import './extendZod.js';
import { OpenAPIRegistry, OpenApiGeneratorV31 } from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';
import { loginSchema, registerSchema } from '@cinema/shared';
import { env } from '../config/env.js';

export function buildOpenApiDocument() {
  const registry = new OpenAPIRegistry();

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
  const LoginRequest = registry.register('LoginRequest', loginSchema);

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
      201: { description: 'Đăng ký thành công, chờ xác thực email' },
      400: { description: 'Dữ liệu đầu vào không hợp lệ' },
      409: { description: 'Email đã tồn tại' },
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
      200: { description: 'Đăng nhập thành công' },
      401: { description: 'Sai thông tin đăng nhập' },
      429: { description: 'Vượt quá giới hạn đăng nhập' },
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
      200: { description: 'Thông tin người dùng đang đăng nhập' },
      401: { description: 'Access token không hợp lệ hoặc hết hạn' },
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
